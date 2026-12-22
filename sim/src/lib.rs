//! Small transient circuit simulator: modified nodal analysis, implicit Euler, Newton iteration.
//! Netlist is one element per line; node 0 is ground. See `Sim::load` for the letters.
mod wasm;

const VT: f64 = 0.02585;
const GMIN: f64 = 1e-9;
const R_OUT: f64 = 40.0;

#[derive(Clone, Debug)]
pub enum Kind {
    Res { r: f64 },
    Cap { c: f64, v: f64 },
    Ind { l: f64, i: f64 },
    Src { v: f64 },
    Diode { is: f64, n: f64, last: f64 },
    Bjt { s: f64, vbe: f64, vbc: f64 },
    Mos { s: f64, vth: f64 },
    Switch { closed: bool },
    /// A microcontroller pin: a voltage behind a resistance, both set from outside.
    Pin { volts: f64, ohms: f64 },
    Gate { op: Gate, high: bool },
    Amp { open_drain: bool, region: i8, start: i8, ohms: f64 },
    Timer { q: bool },
    Counter { count: usize, clk: bool },
    Shift { reg: u8, latch: u8, srclk: bool, rclk: bool },
    /// Nodes: coil, coil, common, normally open, normally closed.
    Relay { ohms: f64, pull: f64, hold: f64, on: bool },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Gate { Not, And, Nand, Or, Nor, Xor, SchmittNot, SchmittNand }

#[derive(Clone, Debug)]
pub struct Element {
    pub kind: Kind,
    pub nodes: Vec<usize>,
}

#[derive(Default)]
pub struct Sim {
    pub elements: Vec<Element>,
    pub v: Vec<f64>,
    /// Current through each element (amps), first node to second.
    pub i: Vec<f64>,
    pub time: f64,
}

impl Sim {
    /// R a b ohms | C a b farads | L a b henry | V plus minus volts
    /// D anode cathode forward_volts_at_10mA | Q c b e polarity | M d g s polarity vth
    /// S a b closed | G op vdd gnd out in.. | A out in+ in- vneg vpos open_drain [ohms]
    /// T gnd trig out reset ctrl thr dis vcc | J vdd gnd clk inh rst co q0..q9
    /// P pin gnd [volts ohms] (starts floating without them, see `set_pin`)
    /// Y coil coil common no nc coil_ohms pull_in_volts drop_out_volts
    /// H vcc gnd ser srclk rclk noe nclr qa..qh qs
    pub fn load(text: &str) -> Result<Sim, String> {
        let mut sim = Sim::default();
        let mut max_node = 0;
        for (row, line) in text.lines().enumerate() {
            let mut f = line.split_whitespace();
            let Some(tag) = f.next() else { continue };
            let rest: Vec<&str> = f.collect();
            let bad = || format!("line {}: cannot read '{}'", row + 1, line);
            let node = |k: usize| rest.get(k).and_then(|s| s.parse::<usize>().ok()).filter(|n| *n < 600).ok_or_else(bad);
            let num = |k: usize| rest.get(k).and_then(|s| s.parse::<f64>().ok()).filter(|x| x.is_finite()).ok_or_else(bad);
            let positive = |k: usize| num(k).and_then(|x| if x > 0.0 { Ok(x) } else { Err(bad()) });
            let nodes = |a: usize, b: usize| (a..b).map(node).collect::<Result<Vec<_>, _>>();
            let (kind, nodes) = match tag {
                "R" => (Kind::Res { r: positive(2)? }, nodes(0, 2)?),
                "C" => (Kind::Cap { c: positive(2)?, v: 0.0 }, nodes(0, 2)?),
                "L" => (Kind::Ind { l: positive(2)?, i: 0.0 }, nodes(0, 2)?),
                "V" => (Kind::Src { v: num(2)? }, nodes(0, 2)?),
                "D" => {
                    let vf = positive(2)?;
                    let n = if vf > 1.0 { 3.0 } else { 1.8 };
                    (Kind::Diode { is: 0.01 / ((vf / (n * VT)).exp() - 1.0), n, last: 0.0 }, nodes(0, 2)?)
                }
                "Q" => (Kind::Bjt { s: num(3)?.signum(), vbe: 0.0, vbc: 0.0 }, nodes(0, 3)?),
                "M" => (Kind::Mos { s: num(3)?.signum(), vth: num(4)?.abs() }, nodes(0, 3)?),
                "P" if rest.len() > 2 => (Kind::Pin { volts: num(2)?, ohms: positive(3)? }, nodes(0, 2)?),
                "P" => (Kind::Pin { volts: 0.0, ohms: 1e9 }, nodes(0, 2)?),
                "Y" => (Kind::Relay { ohms: positive(5)?, pull: positive(6)?, hold: positive(7)?, on: false }, nodes(0, 5)?),
                "S" => (Kind::Switch { closed: num(2)? != 0.0 }, nodes(0, 2)?),
                "G" => {
                    let op = match rest.first().copied() {
                        Some("not") => Gate::Not, Some("and") => Gate::And, Some("nand") => Gate::Nand,
                        Some("or") => Gate::Or, Some("nor") => Gate::Nor, Some("xor") => Gate::Xor,
                        Some("snot") => Gate::SchmittNot, Some("snand") => Gate::SchmittNand,
                        _ => return Err(bad()),
                    };
                    let n = nodes(1, rest.len())?;
                    if n.len() < 4 { return Err(bad()); }
                    (Kind::Gate { op, high: false }, n)
                }
                "A" => (Kind::Amp { open_drain: num(5)? != 0.0, region: 1, start: 1, ohms: if rest.len() > 6 { positive(6)? } else { R_OUT } }, nodes(0, 5)?),
                "T" => (Kind::Timer { q: false }, nodes(0, 8)?),
                "J" => (Kind::Counter { count: 0, clk: false }, nodes(0, 16)?),
                "H" => (Kind::Shift { reg: 0, latch: 0, srclk: false, rclk: false }, nodes(0, 16)?),
                _ => return Err(bad()),
            };
            max_node = nodes.iter().copied().fold(max_node, usize::max);
            sim.elements.push(Element { kind, nodes });
        }
        sim.v = vec![0.0; max_node + 1];
        sim.i = vec![0.0; sim.elements.len()];
        Ok(sim)
    }

    pub fn set_switch(&mut self, element: usize, closed: bool) {
        if let Some(Element { kind: Kind::Switch { closed: c }, .. }) = self.elements.get_mut(element) {
            *c = closed;
        }
    }

    pub fn set_pin(&mut self, element: usize, new_volts: f64, new_ohms: f64) {
        if let Some(Element { kind: Kind::Pin { volts, ohms }, .. }) = self.elements.get_mut(element) {
            if new_ohms > 0.0 && new_volts.is_finite() { *volts = new_volts; *ohms = new_ohms; }
        }
    }

    /// Changes a resistor while the circuit keeps running (potentiometers, sensors).
    pub fn set_resistance(&mut self, element: usize, ohms: f64) {
        if let Some(Element { kind: Kind::Res { r }, .. }) = self.elements.get_mut(element) {
            if ohms > 0.0 { *r = ohms; }
        }
    }

    pub fn step(&mut self, steps: usize, dt: f64) -> Result<(), String> {
        for _ in 0..steps {
            self.update_logic();
            self.solve(dt)?;
            self.commit(dt);
            self.time += dt;
        }
        Ok(())
    }

    /// Digital parts change state from the previous step's voltages, which gives them a one-step delay.
    fn update_logic(&mut self) {
        let v = &self.v;
        for e in &mut self.elements {
            let n = &e.nodes;
            match &mut e.kind {
                Kind::Gate { op, high } => {
                    let (vdd, gnd) = (v[n[0]], v[n[1]]);
                    let span = vdd - gnd;
                    if span < 1.0 { *high = false; continue; }
                    let schmitt = matches!(op, Gate::SchmittNot | Gate::SchmittNand);
                    // A Schmitt input keeps its last reading between the two thresholds.
                    let read = |node: usize| {
                        let x = (v[node] - gnd) / span;
                        if !schmitt { x > 0.5 } else if x > 0.6 { true } else if x < 0.4 { false } else { !*high }
                    };
                    let mut inputs = n[3..].iter().map(|&k| read(k));
                    *high = match op {
                        Gate::Not | Gate::SchmittNot => !inputs.next().unwrap_or(false),
                        Gate::And => inputs.all(|x| x),
                        Gate::Nand | Gate::SchmittNand => !inputs.all(|x| x),
                        Gate::Or => inputs.any(|x| x),
                        Gate::Nor => !inputs.any(|x| x),
                        Gate::Xor => inputs.fold(false, |a, b| a ^ b),
                    };
                }
                Kind::Timer { q } => {
                    let g = v[n[0]];
                    let (trig, reset, ctrl, thr, vcc) = (v[n[1]] - g, v[n[3]] - g, v[n[4]] - g, v[n[5]] - g, v[n[7]] - g);
                    if vcc < 2.0 || reset < 0.7 { *q = false; }
                    else if trig < ctrl / 2.0 { *q = true; }
                    else if thr > ctrl { *q = false; }
                }
                Kind::Counter { count, clk } => {
                    let (vdd, gnd) = (v[n[0]], v[n[1]]);
                    let high = |k: usize| v[n[k]] - gnd > (vdd - gnd) / 2.0 && vdd - gnd > 1.0;
                    let now = high(2);
                    if high(4) { *count = 0; } else if now && !*clk && !high(3) { *count = (*count + 1) % 10; }
                    *clk = now;
                }
                Kind::Shift { reg, latch, srclk, rclk } => {
                    let (vcc, gnd) = (v[n[0]], v[n[1]]);
                    let high = |k: usize| v[n[k]] - gnd > (vcc - gnd) / 2.0 && vcc - gnd > 1.0;
                    let (sc, rc) = (high(3), high(4));
                    let old = *reg;
                    if !high(6) { *reg = 0; } else if sc && !*srclk { *reg = (*reg << 1) | high(2) as u8; }
                    if rc && !*rclk { *latch = old; }
                    *srclk = sc;
                    *rclk = rc;
                }
                Kind::Relay { pull, hold, on, .. } => {
                    let coil = (v[n[0]] - v[n[1]]).abs();
                    *on = coil > if *on { *hold } else { *pull };
                }
                _ => {}
            }
        }
    }

    fn solve(&mut self, dt: f64) -> Result<(), String> {
        let nodes = self.v.len() - 1;
        let sources = self.elements.iter().filter(|e| matches!(e.kind, Kind::Src { .. })).count();
        let size = nodes + sources;
        let mut x = vec![0.0; size];
        x[..nodes].copy_from_slice(&self.v[1..]);
        let nonlinear = self.elements.iter().any(|e| matches!(e.kind, Kind::Diode { .. } | Kind::Bjt { .. } | Kind::Mos { .. } | Kind::Amp { .. }));
        let mut a = vec![0.0; size * size];
        let mut b = vec![0.0; size];
        for iteration in 0..200 {
            a.iter_mut().for_each(|z| *z = 0.0);
            b.iter_mut().for_each(|z| *z = 0.0);
            let mut m = Matrix { a: &mut a, b: &mut b, size };
            for k in 0..nodes { m.a[k * size + k] += GMIN; }
            let at = |x: &[f64], node: usize| if node == 0 { 0.0 } else { x[node - 1] };
            let mut source_row = nodes;
            let mut limited = false;
            for e in &mut self.elements {
                let n = &e.nodes;
                match &mut e.kind {
                    Kind::Res { r } => m.conductance(n[0], n[1], 1.0 / *r),
                    Kind::Pin { volts, ohms } => {
                        m.conductance(n[0], n[1], 1.0 / *ohms);
                        m.inject(n[0], *volts / *ohms);
                        m.inject(n[1], -*volts / *ohms);
                    }
                    Kind::Switch { closed } => m.conductance(n[0], n[1], if *closed { 20.0 } else { GMIN }),
                    Kind::Cap { c, v } => {
                        let g = *c / dt;
                        m.conductance(n[0], n[1], g);
                        m.inject(n[0], g * *v);
                        m.inject(n[1], -g * *v);
                    }
                    Kind::Ind { l, i } => {
                        m.conductance(n[0], n[1], dt / *l);
                        m.inject(n[0], -*i);
                        m.inject(n[1], *i);
                    }
                    Kind::Src { v } => {
                        m.source(source_row, n[0], n[1], *v);
                        source_row += 1;
                    }
                    Kind::Diode { is, n: ideality, last } => {
                        let nvt = *ideality * VT;
                        let raw = at(&x, n[0]) - at(&x, n[1]);
                        let vd = limit(raw, *last, nvt, *is);
                        limited |= (vd - raw).abs() > 1e-6;
                        *last = vd;
                        let e = (vd / nvt).min(80.0).exp();
                        let g = *is * e / nvt + GMIN;
                        let cur = *is * (e - 1.0) + GMIN * vd;
                        m.conductance(n[0], n[1], g);
                        m.inject(n[0], g * vd - cur);
                        m.inject(n[1], cur - g * vd);
                    }
                    Kind::Bjt { s, vbe, vbc } => {
                        const IS: f64 = 1e-14;
                        const BF: f64 = 150.0;
                        const BR: f64 = 4.0;
                        let s = *s;
                        let (c, base, em) = (n[0], n[1], n[2]);
                        let raw_be = s * (at(&x, base) - at(&x, em));
                        let raw_bc = s * (at(&x, base) - at(&x, c));
                        let be = limit(raw_be, *vbe, VT, IS);
                        let bc = limit(raw_bc, *vbc, VT, IS);
                        limited |= (be - raw_be).abs() > 1e-6 || (bc - raw_bc).abs() > 1e-6;
                        *vbe = be;
                        *vbc = bc;
                        let (ef, er) = ((be / VT).min(80.0).exp(), (bc / VT).min(80.0).exp());
                        let (gf, gr) = (IS * ef / VT + GMIN, IS * er / VT + GMIN);
                        let ic = IS * (ef - er) - IS / BR * (er - 1.0);
                        let ib = IS / BF * (ef - 1.0) + IS / BR * (er - 1.0);
                        // partial derivatives with respect to vbe and vbc
                        let (dic_be, dic_bc) = (gf, -gr * (1.0 + 1.0 / BR));
                        let (dib_be, dib_bc) = (gf / BF, gr / BR);
                        for (node, cur, d_be, d_bc) in [(c, ic, dic_be, dic_bc), (base, ib, dib_be, dib_bc), (em, -ic - ib, -dic_be - dib_be, -dic_bc - dib_bc)] {
                            // current leaving `node` into the device is s * cur
                            m.add(node, base, d_be + d_bc);
                            m.add(node, em, -d_be);
                            m.add(node, c, -d_bc);
                            m.inject(node, s * (d_be * be + d_bc * bc - cur));
                        }
                    }
                    Kind::Mos { s, vth } => {
                        const K: f64 = 0.2;
                        let s = *s;
                        let (mut d, gate, mut src) = (n[0], n[1], n[2]);
                        if s * (at(&x, d) - at(&x, src)) < 0.0 { std::mem::swap(&mut d, &mut src); }
                        let vgs = s * (at(&x, gate) - at(&x, src));
                        let vds = s * (at(&x, d) - at(&x, src));
                        let over = vgs - *vth;
                        let (id, gm, gds) = if over <= 0.0 { (0.0, 0.0, 0.0) }
                            else if vds < over { (K * (over * vds - vds * vds / 2.0), K * vds, K * (over - vds)) }
                            else { (K / 2.0 * over * over, K * over, 0.0) };
                        let gds = gds + GMIN;
                        let id = id + GMIN * vds;
                        let ieq = id - gm * vgs - gds * vds;
                        for (node, way) in [(d, 1.0), (src, -1.0)] {
                            m.add(node, gate, way * gm);
                            m.add(node, d, way * gds);
                            m.add(node, src, -way * (gm + gds));
                            m.inject(node, -way * s * ieq);
                        }
                        // body diode, source to drain for an N channel part
                        let (anode, cathode) = if s > 0.0 { (n[2], n[0]) } else { (n[0], n[2]) };
                        if at(&x, anode) - at(&x, cathode) > 0.6 {
                            m.conductance(anode, cathode, 2.0);
                            m.inject(anode, 1.2);
                            m.inject(cathode, -1.2);
                        }
                    }
                    Kind::Gate { high, .. } => {
                        let rail = if *high { n[0] } else { n[1] };
                        m.drive(n[2], rail, 0.0, R_OUT);
                    }
                    Kind::Amp { open_drain, region, start, ohms } => {
                        let (out, p, neg, lo, hi) = (n[0], n[1], n[2], n[3], n[4]);
                        let vd = at(&x, p) - at(&x, neg);
                        const GAIN: f64 = 2000.0;
                        let floor = at(&x, lo);
                        let top = (at(&x, hi) - 1.2).max(floor);
                        let mid = (floor + top) / 2.0;
                        let want = mid + GAIN * vd;
                        if iteration == 0 { *start = *region; }
                        // Move one region at a time. Positive feedback never settles that way,
                        // so after 30 tries the part snaps to the other rail and stays there.
                        let next = if iteration > 30 { *region }
                            else if iteration == 30 { if *start > 0 { -1 } else { 1 } }
                            else if *open_drain { if vd < 0.0 { -1 } else { 1 } }
                            else {
                                match *region {
                                    1 if want < top => 0,
                                    -1 if want > floor => 0,
                                    0 if want >= top => 1,
                                    0 if want <= floor => -1,
                                    r => r,
                                }
                            };
                        limited |= next != *region;
                        *region = next;
                        let r = *ohms;
                        let g = 1.0 / r;
                        if *open_drain {
                            m.conductance(out, lo, if next < 0 { g } else { GMIN });
                        } else if next > 0 {
                            m.add(out, out, g);
                            m.inject(out, g * top);
                        } else if next < 0 {
                            m.drive(out, lo, 0.0, r);
                        } else {
                            m.add(out, out, g);
                            m.add(out, p, -g * GAIN);
                            m.add(out, neg, g * GAIN);
                            m.inject(out, g * mid);
                        }
                    }
                    Kind::Timer { q } => {
                        let (gnd, out, ctrl, dis, vcc) = (n[0], n[2], n[4], n[6], n[7]);
                        m.conductance(vcc, ctrl, 1.0 / 5000.0);
                        m.conductance(ctrl, gnd, 1.0 / 10000.0);
                        if *q {
                            // a bipolar 555 output stays about 1.4 V under the supply
                            m.drive(out, vcc, -1.4, 10.0);
                            m.conductance(dis, gnd, GMIN);
                        } else {
                            m.drive(out, gnd, 0.1, 10.0);
                            m.conductance(dis, gnd, 0.1);
                        }
                    }
                    Kind::Counter { count, .. } => {
                        m.drive(n[5], if *count < 5 { n[0] } else { n[1] }, 0.0, 500.0);
                        for k in 0..10 { m.drive(n[6 + k], if *count == k { n[0] } else { n[1] }, 0.0, 500.0); }
                    }
                    Kind::Relay { ohms, on, .. } => {
                        m.conductance(n[0], n[1], 1.0 / *ohms);
                        m.conductance(n[2], n[3], if *on { 20.0 } else { GMIN });
                        m.conductance(n[2], n[4], if *on { GMIN } else { 20.0 });
                    }
                    Kind::Shift { reg, latch, .. } => {
                        if at(&x, n[5]) - at(&x, n[1]) < (at(&x, n[0]) - at(&x, n[1])) / 2.0 {
                            for k in 0..8 { m.drive(n[7 + k], if *latch >> k & 1 == 1 { n[0] } else { n[1] }, 0.0, R_OUT); }
                        }
                        m.drive(n[15], if *reg >> 7 == 1 { n[0] } else { n[1] }, 0.0, R_OUT);
                    }
                }
            }
            let next = gauss(&mut a, &mut b, size).ok_or("the circuit has no solution: check for two supplies shorted together")?;
            let mut change = 0.0f64;
            for k in 0..size {
                let mut d = next[k] - x[k];
                if k < nodes {
                    change = change.max(d.abs());
                    // damping: large first moves are allowed, later ones shrink so Newton cannot ring
                    if nonlinear && iteration > 0 { let cap = if iteration < 60 { 5.0 } else if iteration < 120 { 0.5 } else { 0.05 }; d = d.clamp(-cap, cap); }
                }
                x[k] += d;
            }
            if !nonlinear || (iteration > 0 && !limited && change < 1e-6) { break; }
            if iteration == 199 && change > 0.05 { return Err("the simulation did not settle at this time step".into()); }
        }
        self.v[1..].copy_from_slice(&x[..nodes]);
        let mut row = nodes;
        for (k, e) in self.elements.iter().enumerate() {
            if matches!(e.kind, Kind::Src { .. }) { self.i[k] = x[row]; row += 1; }
        }
        Ok(())
    }

    fn commit(&mut self, dt: f64) {
        let v = &self.v;
        for (k, e) in self.elements.iter_mut().enumerate() {
            let across = v[e.nodes[0]] - v[e.nodes[1]];
            match &mut e.kind {
                Kind::Res { r } => self.i[k] = across / *r,
                Kind::Relay { ohms, on, .. } => self.i[k] = if *on { across.abs() / *ohms } else { 0.0 },
                Kind::Switch { closed } => self.i[k] = if *closed { across * 20.0 } else { 0.0 },
                Kind::Cap { c, v } => { self.i[k] = *c / dt * (across - *v); *v = across; }
                Kind::Ind { l, i } => { *i += dt / *l * across; self.i[k] = *i; }
                Kind::Diode { is, n, .. } => self.i[k] = *is * ((across / (*n * VT)).min(80.0).exp() - 1.0),
                _ => {}
            }
        }
    }
}

/// SPICE-style junction voltage limiting, which keeps the exponential from overflowing Newton.
fn limit(new: f64, old: f64, nvt: f64, is: f64) -> f64 {
    let critical = nvt * (nvt / (std::f64::consts::SQRT_2 * is)).ln();
    if new > critical && (new - old).abs() > 2.0 * nvt {
        if old > 0.0 {
            let arg = 1.0 + (new - old) / nvt;
            if arg > 0.0 { old + nvt * arg.ln() } else { critical }
        } else {
            nvt * (new / nvt).ln()
        }
    } else {
        new
    }
}

struct Matrix<'a> { a: &'a mut [f64], b: &'a mut [f64], size: usize }

impl Matrix<'_> {
    fn add(&mut self, row: usize, col: usize, g: f64) {
        if row != 0 && col != 0 { self.a[(row - 1) * self.size + col - 1] += g; }
    }
    fn inject(&mut self, node: usize, current: f64) {
        if node != 0 { self.b[node - 1] += current; }
    }
    fn conductance(&mut self, p: usize, q: usize, g: f64) {
        self.add(p, p, g);
        self.add(q, q, g);
        self.add(p, q, -g);
        self.add(q, p, -g);
    }
    /// Output stage: `out` pulled to `rail` + `offset` through `r`, the current coming from the rail.
    fn drive(&mut self, out: usize, rail: usize, offset: f64, r: f64) {
        let g = 1.0 / r;
        self.conductance(out, rail, g);
        self.inject(out, g * offset);
        self.inject(rail, -g * offset);
    }
    fn source(&mut self, row: usize, p: usize, n: usize, volts: f64) {
        for (node, sign) in [(p, 1.0), (n, -1.0)] {
            if node != 0 {
                self.a[(node - 1) * self.size + row] += sign;
                self.a[row * self.size + node - 1] += sign;
            }
        }
        self.b[row] = volts;
    }
}

fn gauss(a: &mut [f64], b: &mut [f64], n: usize) -> Option<Vec<f64>> {
    for col in 0..n {
        let pivot = (col..n).max_by(|&i, &j| a[i * n + col].abs().total_cmp(&a[j * n + col].abs()))?;
        if a[pivot * n + col].abs() < 1e-14 { return None; }
        if pivot != col {
            for k in 0..n { a.swap(col * n + k, pivot * n + k); }
            b.swap(col, pivot);
        }
        for row in col + 1..n {
            let f = a[row * n + col] / a[col * n + col];
            if f == 0.0 { continue; }
            for k in col..n { a[row * n + k] -= f * a[col * n + k]; }
            b[row] -= f * b[col];
        }
    }
    let mut x = vec![0.0; n];
    for row in (0..n).rev() {
        let sum: f64 = (row + 1..n).map(|k| a[row * n + k] * x[k]).sum();
        x[row] = (b[row] - sum) / a[row * n + row];
    }
    Some(x)
}
