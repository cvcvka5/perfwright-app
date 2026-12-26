//! Small transient circuit simulator: modified nodal analysis, implicit Euler, Newton iteration.
//! Netlist is one element per line; node 0 is ground. See `Sim::load` for the letters.
mod wasm;

const VT: f64 = 0.02585;
const GMIN: f64 = 1e-9;
const R_OUT: f64 = 40.0;
/// how firmly a regulator holds its output: 1 A moves it by 50 mV
const REG_G: f64 = 20.0;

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
    /// With a gain: nodes 5 is the reference, and the output is the reference plus gain times the difference.
    Amp { open_drain: bool, region: i8, start: i8, ohms: f64, gain: f64 },
    Timer { q: bool },
    Counter { count: usize, clk: bool },
    Shift { reg: u8, latch: u8, srclk: bool, rclk: bool },
    /// A digital function. Nodes: supply, ground, inputs, outputs. `flip` marks inputs and outputs that are inverted.
    Chip { f: Function, ins: usize, flip: Vec<bool>, was: Vec<bool>, state: u64, out: u64, on: bool },
    /// An analog switch. Nodes: a, b, control, ground, supply.
    Gateway { ohms: f64, on: bool },
    /// A voltage regulator. Nodes: input, output, reference. The output is held `volts` from the reference as long as the
    /// input is `drop` further away, and gives up to `amps`, which come from the input.
    /// `region`: 0 gives nothing, 1 holds the voltage, 2 has too little input, 3 is at its limit.
    Regulator { volts: f64, drop: f64, amps: f64, region: u8 },
    /// Nodes: coil, coil, common, normally open, normally closed.
    Relay { ohms: f64, pull: f64, hold: f64, on: bool },
}

/// What a logic chip is made of. Inputs in this order, outputs as in `Function::run`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Function {
    /// clock, set, reset, data -> q, not q
    FlipFlop,
    /// enable, data -> q
    Latch,
    /// clock, reset -> one output per bit
    Count,
    /// up, down, load, reset, four data -> four bits, carry, borrow
    UpDown,
    /// clock, reset, data, data -> eight bits, the newest first
    Shift,
    /// load, clock, hold, serial, eight data -> the last bit, inverted
    Collect,
    /// clock, data, strobe -> eight bits behind the strobe, the last bit, the last bit half a clock later
    Store,
    /// off, select lines, then two to the power of them data -> the chosen one, inverted
    Choose(u8),
    /// any number of offs, select lines -> one output high
    Decode(u8),
    /// two enables, data -> data, or nothing at all
    Buffer,
    /// test, blank, hold, a b c d -> segments a to g
    Digit,
}

impl Function {
    fn parse(name: &str) -> Option<Function> {
        Some(match name {
            "flipflop" => Function::FlipFlop, "latch" => Function::Latch, "count" => Function::Count,
            "updown" => Function::UpDown, "shift" => Function::Shift, "collect" => Function::Collect,
            "store" => Function::Store, "buffer" => Function::Buffer, "digit" => Function::Digit,
            "choose1" => Function::Choose(1), "choose2" => Function::Choose(2), "choose3" => Function::Choose(3),
            "decode2" => Function::Decode(2), "decode3" => Function::Decode(3),
            _ => return None,
        })
    }
    /// `x` are the inputs now, `was` those of the step before. Returns the outputs, the first in the lowest bit,
    /// and whether they are driven.
    fn run(self, x: &[bool], was: &[bool], state: &mut u64) -> (u64, bool) {
        let rises = |k: usize| x[k] && !was[k];
        let number = |bits: &[bool]| bits.iter().enumerate().fold(0u64, |n, (k, &b)| n | (b as u64) << k);
        let out = match self {
            Function::FlipFlop => {
                if x[1] || x[2] { *state = x[1] as u64; } else if rises(0) { *state = x[3] as u64; }
                // with set and reset together both outputs are high
                *state | (((*state == 0) || (x[1] && x[2])) as u64) << 1
            }
            Function::Latch => { if x[0] { *state = x[1] as u64; } *state }
            Function::Count => { if x[1] { *state = 0; } else if rises(0) { *state = state.wrapping_add(1); } *state }
            Function::UpDown => {
                if x[3] { *state = 0; }
                else if x[2] { *state = number(&x[4..8]); }
                else if rises(0) && x[1] { *state = (*state + 1) & 15; }
                else if rises(1) && x[0] { *state = state.wrapping_sub(1) & 15; }
                *state | ((*state == 15 && !x[0]) as u64) << 4 | ((*state == 0 && !x[1]) as u64) << 5
            }
            Function::Shift => {
                if x[1] { *state = 0; } else if rises(0) { *state = (*state << 1 | (x[2] && x[3]) as u64) & 255; }
                *state
            }
            Function::Collect => {
                // the clock counts only while hold is low, and the other way round
                if x[0] { *state = number(&x[4..12]); }
                else if (x[1] && !x[2]) && !(was[1] && !was[2]) { *state = (*state << 1 | x[3] as u64) & 255; }
                let last = *state >> 7 & 1;
                last | (1 - last) << 1
            }
            Function::Store => {
                let (mut bits, mut shown, mut late) = (*state & 255, *state >> 8 & 255, *state >> 16 & 1);
                if rises(0) { bits = (bits << 1 | x[1] as u64) & 255; }
                if !x[0] && was[0] { late = bits >> 7; }
                if x[2] { shown = bits; }
                *state = bits | shown << 8 | late << 16;
                shown | (bits >> 7) << 8 | late << 9
            }
            Function::Choose(n) => {
                let n = n as usize;
                let y = !x[0] && x[1 + n + number(&x[1..1 + n]) as usize];
                y as u64 | (!y as u64) << 1
            }
            Function::Decode(n) => {
                let (offs, lines) = x.split_at(x.len() - n as usize);
                if offs.contains(&true) { 0 } else { 1 << number(lines) }
            }
            Function::Buffer => return (x[2] as u64, x[0] && x[1]),
            Function::Digit => {
                const SHAPES: [u64; 10] = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7c, 0x07, 0x7f, 0x67];
                if !x[2] { *state = number(&x[3..7]); }
                if x[0] { 127 } else if x[1] { 0 } else { SHAPES.get(*state as usize).copied().unwrap_or(0) }
            }
        };
        (out, true)
    }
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
    factor: Factor,
}

impl Sim {
    /// R a b ohms | C a b farads | L a b henry | V plus minus volts
    /// D anode cathode forward_volts_at_10mA | Q c b e polarity | M d g s polarity vth
    /// S a b closed | G op vdd gnd out in.. | A out in+ in- vneg vpos open_drain [ohms [gain ref]]
    /// T gnd trig out reset ctrl thr dis vcc | J vdd gnd clk inh rst co q0..q9
    /// P pin gnd [volts ohms] (starts floating without them, see `set_pin`)
    /// U in out volts reference drop amps
    /// Y coil coil common no nc coil_ohms pull_in_volts drop_out_volts
    /// W a b control gnd vdd ohms (analog switch)
    /// X function vdd gnd number_of_inputs inputs.. outputs.. (`!` before a node inverts it, see `Function`)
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
                "U" => (Kind::Regulator { volts: num(2)?, drop: num(4)?, amps: positive(5)?, region: 0 }, vec![node(0)?, node(1)?, node(3)?]),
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
                "A" => {
                    let mut n = nodes(0, 5)?;
                    let fixed = rest.len() > 8;
                    if fixed { n.push(nodes(8, 9)?[0]); }
                    (Kind::Amp { open_drain: num(5)? != 0.0, region: 1, start: 1, ohms: if rest.len() > 6 { positive(6)? } else { R_OUT }, gain: if fixed { positive(7)? } else { 2000.0 } }, n)
                }
                "T" => (Kind::Timer { q: false }, nodes(0, 8)?),
                "J" => (Kind::Counter { count: 0, clk: false }, nodes(0, 16)?),
                "H" => (Kind::Shift { reg: 0, latch: 0, srclk: false, rclk: false }, nodes(0, 16)?),
                "W" => (Kind::Gateway { ohms: positive(5)?, on: false }, nodes(0, 5)?),
                "X" => {
                    let f = rest.first().and_then(|name| Function::parse(name)).ok_or_else(bad)?;
                    let ins = rest.get(3).and_then(|s| s.parse::<usize>().ok()).ok_or_else(bad)?;
                    let mut n = nodes(1, 3)?;
                    let mut flip = Vec::new();
                    for word in &rest[4..] {
                        flip.push(word.starts_with('!'));
                        n.push(word.trim_start_matches('!').parse::<usize>().ok().filter(|k| *k < 600).ok_or_else(bad)?);
                    }
                    if ins < 2 || flip.len() <= ins || flip.len() - ins > 63 { return Err(bad()); }
                    (Kind::Chip { f, ins, flip, was: vec![false; ins], state: 0, out: 0, on: false }, n)
                }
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
                Kind::Chip { f, ins, flip, was, state, out, on } => {
                    let (vdd, gnd) = (v[n[0]], v[n[1]]);
                    if vdd - gnd < 1.5 { *on = false; *state = 0; continue; }
                    // between the thresholds an input keeps its last reading
                    let x: Vec<bool> = (0..*ins).map(|k| {
                        let level = (v[n[2 + k]] - gnd) / (vdd - gnd);
                        let before = was[k] != flip[k];
                        (if level > 0.55 { true } else if level < 0.45 { false } else { before }) != flip[k]
                    }).collect();
                    if !*on { was.clone_from(&x); } // switching on is not an edge
                    (*out, *on) = f.run(&x, was, state);
                    *was = x;
                }
                Kind::Gateway { on, .. } => *on = v[n[2]] - v[n[3]] > (v[n[4]] - v[n[3]]) / 2.0 && v[n[4]] - v[n[3]] > 1.5,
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
        let nonlinear = self.elements.iter().any(|e| matches!(e.kind, Kind::Diode { .. } | Kind::Bjt { .. } | Kind::Mos { .. } | Kind::Amp { .. } | Kind::Regulator { .. }));
        let mut a = vec![0.0; size * size];
        let mut b = vec![0.0; size];
        let mut full = x.clone(); // the last solution, before its step was shortened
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
                        let (e, slope) = junction(vd / nvt, *is);
                        let g = *is * slope / nvt + GMIN;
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
                    Kind::Amp { open_drain, region, start, ohms, gain } => {
                        let (out, p, neg, lo, hi) = (n[0], n[1], n[2], n[3], n[4]);
                        let vd = at(&x, p) - at(&x, neg);
                        let reference = n.get(5).copied();
                        // an op-amp of the usual kind reaches the lower rail, a gain block stays a volt off both
                        let off = if reference.is_some() { ((at(&x, hi) - at(&x, lo)) / 2.0).clamp(0.0, 1.0) } else { 0.0 };
                        let floor = at(&x, lo) + off;
                        let top = (at(&x, hi) - 1.2).max(floor);
                        let gain = *gain;
                        let mid = reference.map_or((floor + top) / 2.0, |r| at(&x, r));
                        let want = mid + gain * vd;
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
                            m.drive(out, lo, off, r);
                        } else {
                            m.add(out, out, g);
                            m.add(out, p, -g * gain);
                            m.add(out, neg, g * gain);
                            match reference {
                                Some(r) => m.add(out, r, -g),
                                None => m.inject(out, g * mid),
                            }
                        }
                    }
                    Kind::Regulator { volts, drop, amps, region } => {
                        let (input, out, reference) = (n[0], n[1], n[2]);
                        // how much is missing at the output, and how much the input could give, in the direction of `volts`
                        let s = volts.signum();
                        let (vi, vo, vr) = (s * at(&full, input), s * at(&full, out), s * at(&full, reference));
                        let (missing, room) = (volts.abs() - vo + vr, vi - vo - *drop);
                        let want = REG_G * missing.min(room);
                        let slope = if missing < room { 1 } else { 2 };
                        // Nothing and the limit are reached only from the slope that applies there, or it jumps to and fro.
                        let now = if want <= 0.0 { if *region == slope || *region == 0 { 0 } else { slope } }
                            else if want > *amps { if *region == slope || *region == 3 { 3 } else { slope } }
                            else { slope };
                        limited |= now != *region;
                        *region = now;
                        // the current is REG_G * (what limits it), as functions of input, output and reference
                        let (offset, gi, go, gr) = match now {
                            1 => (REG_G * volts.abs(), 0.0, -REG_G, REG_G),
                            2 => (-REG_G * *drop, REG_G, -REG_G, 0.0),
                            3 => (*amps, 0.0, 0.0, 0.0),
                            _ => (0.0, 0.0, 0.0, 0.0),
                        };
                        for (node, way) in [(input, 1.0), (out, -1.0)] {
                            m.add(node, input, way * gi);
                            m.add(node, out, way * go);
                            m.add(node, reference, way * gr);
                            m.inject(node, -way * s * offset);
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
                    Kind::Chip { ins, flip, out, on, .. } => {
                        for (k, &node) in n[2 + *ins..].iter().enumerate() {
                            let high = (*out >> k & 1 == 1) != flip[*ins + k];
                            if *on { m.drive(node, if high { n[0] } else { n[1] }, 0.0, R_OUT); }
                        }
                    }
                    Kind::Gateway { ohms, on } => m.conductance(n[0], n[1], if *on { 1.0 / *ohms } else { GMIN }),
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
            let next = self.factor.solve(&mut a, &mut b, size).ok_or("the circuit has no solution: check for two supplies shorted together")?;
            full.copy_from_slice(&next);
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
                Kind::Regulator { volts, drop, amps, region } => {
                    let s = volts.signum();
                    let (input, out) = (s * across + s * v[e.nodes[1]], s * v[e.nodes[1]]);
                    let to = s * v[e.nodes[2]];
                    let given = (REG_G * (volts.abs() - out + to).min(input - out - *drop)).clamp(0.0, *amps);
                    self.i[k] = if *region == 0 { 0.0 } else { s * given };
                }
                Kind::Diode { is, n, .. } => self.i[k] = *is * (junction(across / (*n * VT), *is).0 - 1.0),
                _ => {}
            }
        }
    }
}

/// The diode exponential and its slope. Past 100 A it goes on as a straight line: a diode across a supply would
/// otherwise draw so much that rounding alone keeps the voltages from settling.
fn junction(x: f64, is: f64) -> (f64, f64) {
    let top = (100.0 / is).ln().min(80.0);
    let e = x.min(top).exp();
    (e * (1.0 + (x - top).max(0.0)), e)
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

// A circuit matrix is nearly all zeros, and between two steps it is mostly the same matrix: only the right side
// changes. So it is taken apart once, keeping what is not zero, and used again until an element changes it.
#[derive(Default)]
struct Factor {
    of: Vec<f64>,
    swaps: Vec<usize>,
    // for each column: the rows below with their multiplier, then the row of U to its right
    lower: Vec<(usize, f64)>,
    upper: Vec<(usize, f64)>,
    ends: Vec<(usize, usize)>,
    diagonal: Vec<f64>,
}

impl Factor {
    fn solve(&mut self, a: &mut [f64], b: &mut [f64], n: usize) -> Option<Vec<f64>> {
        if self.of[..] != a[..] {
            self.of.clear();
            self.of.extend_from_slice(a);
            if self.take_apart(a, n).is_none() {
                self.of.clear();
                return None;
            }
        }
        let mut from = 0;
        for col in 0..n {
            b.swap(col, self.swaps[col]);
            let value = b[col];
            let to = self.ends[col].0;
            if value != 0.0 {
                for &(row, f) in &self.lower[from..to] { b[row] -= f * value; }
            }
            from = to;
        }
        let mut x = vec![0.0; n];
        for row in (0..n).rev() {
            let from = if row == 0 { 0 } else { self.ends[row - 1].1 };
            let sum: f64 = self.upper[from..self.ends[row].1].iter().map(|&(k, g)| g * x[k]).sum();
            x[row] = (b[row] - sum) / self.diagonal[row];
        }
        Some(x)
    }

    fn take_apart(&mut self, a: &mut [f64], n: usize) -> Option<()> {
        self.swaps.clear();
        self.lower.clear();
        self.upper.clear();
        self.ends.clear();
        self.diagonal.clear();
        for col in 0..n {
            let pivot = (col..n).max_by(|&i, &j| a[i * n + col].abs().total_cmp(&a[j * n + col].abs()))?;
            if a[pivot * n + col].abs() < 1e-14 { return None; }
            if pivot != col {
                for k in col..n { a.swap(col * n + k, pivot * n + k); }
            }
            self.swaps.push(pivot);
            let diagonal = a[col * n + col];
            self.diagonal.push(diagonal);
            let start = self.upper.len();
            self.upper.extend((col + 1..n).filter_map(|k| (a[col * n + k] != 0.0).then(|| (k, a[col * n + k]))));
            for row in col + 1..n {
                let f = a[row * n + col] / diagonal;
                if f == 0.0 { continue; }
                self.lower.push((row, f));
                for &(k, above) in &self.upper[start..] { a[row * n + k] -= f * above; }
            }
            self.ends.push((self.lower.len(), self.upper.len()));
        }
        Some(())
    }
}
