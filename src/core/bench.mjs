// At the bench: what each net should read, and which fault explains readings that differ.
import { allPins, netMap } from './doc.mjs';
import { isGround, isSupply, isResistor } from './names.mjs';
import { simNetlist } from './sim.mjs';
import { segments } from './copper.mjs';

// Wraps one simulator instance. run() returns { mean, min, max, period } per node, or null when it cannot be solved.
export function makeRunner(x) {
  return (text, nodeCount, { dt = 1e-4, seconds = 2.5 } = {}) => {
    const bytes = new TextEncoder().encode(text),
      at = x.sim_buffer(bytes.length);
    new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
    if (x.sim_load()) return null;
    const steps = Math.round(seconds / dt),
      skip = Math.floor(steps * 0.45),
      n = nodeCount + 1;
    if (x.sim_step(skip, dt)) return null;
    const sum = new Float64Array(n),
      min = new Float64Array(n).fill(1e9),
      max = new Float64Array(n).fill(-1e9),
      keep = [];
    const stride = Math.max(1, Math.floor((steps - skip) / 2500));
    let count = 0;
    for (let k = skip; k < steps; k += stride) {
      if (x.sim_step(stride, dt)) return null;
      const v = new Float64Array(x.memory.buffer, x.sim_voltages(), n);
      keep.push(v.slice());
      count++;
      for (let i = 0; i < n; i++) {
        sum[i] += v[i];
        if (v[i] < min[i]) min[i] = v[i];
        if (v[i] > max[i]) max[i] = v[i];
      }
    }
    return Array.from({ length: n }, (_, i) => {
      const mean = sum[i] / count,
        lo = min[i],
        hi = max[i];
      if (hi - lo < 0.3) return { mean, min: lo, max: hi, period: 0 };
      // rising crossings of the middle, with a band so ripple is not counted
      const up = (lo + hi) / 2 + (hi - lo) * 0.1,
        down = (lo + hi) / 2 - (hi - lo) * 0.1;
      let low = false,
        first = -1,
        last = -1,
        turns = 0;
      keep.forEach((v, k) => {
        if (v[i] < down) low = true;
        else if (low && v[i] > up) {
          low = false;
          if (first < 0) first = k;
          else turns++;
          last = k;
        }
      });
      return { mean, min: lo, max: hi, period: turns ? ((last - first) / turns) * stride * dt : 0 };
    });
  };
}
export const nodeCount = net => Math.max(0, ...Object.values(net.nodes), ...Object.values(net.holes));

// { net: { mean, min, max, period } } for a working board, plus what the simulator had to leave out
export function expected(doc, cat, run) {
  const net = simNetlist(doc, cat);
  if (!/^V /m.test(net.text)) return null;
  const s = run(net.text, nodeCount(net));
  if (!s) return null;
  return { volts: Object.fromEntries(Object.entries(net.nodes).map(([n, k]) => [n, s[k]])), skipped: net.skipped };
}
export const sayVolts = e =>
  e.max - e.min < 0.3
    ? `${Math.abs(e.mean) < 0.005 ? '0.00' : e.mean.toFixed(2)} V`
    : e.period && e.period < 0.2
      ? `about ${e.mean.toFixed(1)} V, it switches too fast for a meter`
      : `moving between ${e.min.toFixed(1)} and ${e.max.toFixed(1)} V`;

// pairs of nets whose copper sits in neighbouring holes: where a solder blob can join them
export function neighbours(doc, cat) {
  const nm = netMap(doc),
    at = new Map(),
    out = new Map();
  const put = (x, y, n) => {
    if (n) at.set(x + ',' + y, n);
  };
  for (const t of doc.routes.traces) for (const c of t.cells) put(c[0], c[1], t.net);
  for (const w of doc.routes.wires) {
    put(...w.a, w.net);
    put(...w.b, w.net);
  }
  for (const p of allPins(doc, cat)) put(p.x, p.y, nm.get(p.id));
  if (doc.board.strip)
    for (const s of segments(doc)) {
      let net;
      for (let x = s.x0; x <= s.x1; x++) net ||= at.get(x + ',' + s.y);
      for (let x = s.x0; x <= s.x1; x++) put(x, s.y, net);
    }
  for (const [k, a] of at) {
    const [x, y] = k.split(',').map(Number);
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ]) {
      const b = at.get(x + dx + ',' + (y + dy));
      if (b && b !== a) {
        const pair = [a, b].sort().join('|');
        if (!out.has(pair))
          out.set(pair, {
            nets: pair.split('|'),
            cells: [
              [x, y],
              [x + dx, y + dy],
            ],
            spots: 0,
          });
        out.get(pair).spots++;
      }
    }
  }
  return [...out.values()].sort((a, b) => b.spots - a.spots);
}

// Checks to do before and after applying power. `volts` comes from expected(); without it only the unpowered ones are listed.
export function testPlan(doc, cat, volts) {
  const steps = [],
    ground = doc.nets.find(n => isGround(n.name));
  if (!doc.nets.length) return steps;
  for (const n of doc.nets)
    if (ground && n !== ground && isSupply(n.name))
      steps.push({
        phase: 'Before power',
        key: 'short:' + n.name,
        side: 'solder',
        pins: [n.pins[0], ground.pins[0]],
        text: `Power off, meter on continuity: ${n.pins[0]} (${n.name}) to ${ground.pins[0]} (${ground.name}) must not stay beeping. A short chirp is a capacitor charging. A steady beep is a short, so do not connect power.`,
      });
  for (const p of neighbours(doc, cat).slice(0, 12))
    steps.push({
      phase: 'Before power',
      key: 'blob:' + p.nets.join(':'),
      side: 'solder',
      cells: p.cells,
      text: `Look for solder joining ${p.nets[0]} and ${p.nets[1]}. They are closest at (${p.cells[0]}) and (${p.cells[1]})${p.spots > 1 ? `, and touch neighbouring holes in ${p.spots} places` : ''}.`,
    });
  if (!volts || !ground) return steps;
  const live = doc.nets.filter(n => n !== ground && volts[n.name]).sort((a, b) => isSupply(b.name) - isSupply(a.name));
  for (const n of live)
    steps.push({
      phase: 'Power on',
      key: `volts:${n.name}:${volts[n.name].mean.toFixed(1)}`,
      side: 'solder',
      pins: [n.pins[0], ground.pins[0]],
      net: n.name,
      text: `Black probe on ${ground.pins[0]} (${ground.name}), red probe on ${n.pins[0]}: ${n.name} should read ${sayVolts(volts[n.name])}.${isSupply(n.name) ? ' If it is far off, disconnect power now.' : ''}`,
    });
  return steps;
}

// ---- fault finder ----
// A chip whose own supply or ground joint is open behaves unpredictably, so it is not simulated: the answer always says to check these.
export function chipSupplies(doc, cat) {
  const nm = netMap(doc);
  return doc.parts
    .filter(p => cat.get(p.id)?.pins.length > 3)
    .map(p => ({
      ref: p.ref,
      pins: cat
        .get(p.id)
        .pins.filter(q => /^(power|ground)/.test(q.role) && nm.has(p.ref + '.' + q.n))
        .map(q => `${p.ref}.${q.n} (${q.name})`),
    }))
    .filter(c => c.pins.length);
}
// Every single fault worth trying: { text, refs, doc } or { text, refs, dead: net }. The likeliest kinds come first.
export function faults(doc, cat) {
  const out = [],
    skipped = new Set(simNetlist(doc, cat).skipped),
    change = fn => {
      const d = structuredClone(doc);
      fn(d);
      return d;
    };
  for (const n of doc.nets)
    for (const pin of n.pins) {
      const ref = pin.split('.')[0],
        def = cat.get(doc.parts.find(p => p.ref === ref)?.id);
      if (
        !def ||
        skipped.has(ref) ||
        def.cat === 'connector' ||
        (def.pins.length > 3 && /^(power|ground)/.test(def.pins.find(q => q.n === +pin.split('.')[1])?.role))
      )
        continue;
      out.push({
        text: `Bad joint at ${pin} (${n.name})`,
        refs: [ref],
        doc: change(d => {
          const m = d.nets.find(q => q.name === n.name);
          m.pins = m.pins.filter(q => q !== pin);
        }),
      });
    }
  for (const p of doc.parts) {
    const def = cat.get(p.id);
    if (!def) continue;
    if ((def.cat === 'led' || def.cat === 'diode') && def.pins.length === 2) {
      const swap = { [p.ref + '.1']: p.ref + '.2', [p.ref + '.2']: p.ref + '.1' };
      out.push({
        text: `${p.ref} is in backwards`,
        refs: [p.ref],
        doc: change(d => {
          for (const n of d.nets) n.pins = n.pins.map(q => swap[q] || q);
        }),
      });
    }
  }
  for (const pair of neighbours(doc, cat)) {
    if (pair.nets.some(isSupply) && pair.nets.some(isGround)) continue; // that is the "no supply" case
    const [keep, gone] = isSupply(pair.nets[1]) || isGround(pair.nets[1]) ? [pair.nets[1], pair.nets[0]] : pair.nets;
    if (isSupply(keep) && isSupply(gone)) continue;
    out.push({
      text: `Solder joins ${keep} and ${gone}, look at (${pair.cells[0]}) and (${pair.cells[1]})`,
      refs: [],
      cells: pair.cells,
      alias: { [gone]: keep },
      doc: change(d => {
        const a = d.nets.find(q => q.name === keep),
          b = d.nets.find(q => q.name === gone);
        a.pins.push(...b.pins);
        d.nets = d.nets.filter(q => q !== b);
      }),
    });
  }
  for (const p of doc.parts)
    if (isResistor(p.id))
      for (const [k, word] of [
        [10, 'ten times too big'],
        [0.1, 'ten times too small'],
      ]) {
        const base = simNetlist({ ...doc, parts: [p] }, cat).text.split(' ')[3];
        out.push({
          text: `${p.ref} is ${word} (check its colour bands)`,
          refs: [p.ref],
          doc: change(d => {
            d.parts.find(q => q.ref === p.ref).value = String(+base * k);
          }),
        });
      }
  for (const n of doc.nets)
    if (isSupply(n.name))
      out.push({
        text: `No supply on ${n.name}: the lead is off, or ${n.name} is shorted to ground`,
        refs: [],
        dead: n.name,
      });
  return out;
}

// how far a prediction is from what was measured, in volts beyond meter and part tolerance
export function mismatch(readings, volts) {
  const errs = Object.entries(readings).map(([net, r]) => {
    const e = volts[net];
    if (!e) return 3;
    const slow = e.max - e.min > 0.3 && !(e.period && e.period < 0.2);
    if (r === 'moving') return slow ? 0 : 3;
    if (slow) return 1 + Math.max(0, e.min - r, r - e.max); // a steady reading where the net should be moving
    return Math.max(0, Math.abs(r - e.mean) - 0.15 - Math.abs(e.mean) * 0.06);
  });
  return Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / Math.max(1, errs.length));
}

// readings: { net: volts | 'moving' }. Yields progress, returns { healthy, found: [{ texts, refs, cells, score, volts }], next }.
export function* findFault(doc, cat, readings, run) {
  const good = expected(doc, cat, run);
  if (!good) return { error: 'The board cannot be simulated. It needs a supply and a ground net.' };
  const score = mismatch(readings, good.volts);
  if (score < 0.05) return { healthy: true, found: [], skipped: good.skipped };
  // steps short enough for the fastest signal, long enough to see the slowest one move
  const periods = Object.values(good.volts)
      .map(e => e.period)
      .filter(Boolean),
    slow = Math.max(0, ...periods),
    fast = Math.min(...periods, 1);
  const plan = periods.length
    ? { dt: Math.max(2e-5, Math.min(1e-3, fast / 80)), seconds: Math.min(4, slow * 6) }
    : { dt: 1e-3, seconds: 2 };
  if (plan.seconds / plan.dt > 6000) plan.seconds = plan.dt * 6000;
  const list = faults(doc, cat),
    groups = new Map();
  for (let i = 0; i < list.length; i++) {
    const f = list[i],
      net = simNetlist(f.doc || doc, cat);
    const text = f.dead
      ? net.text
          .split('\n')
          .map(l => (l.startsWith(`V ${net.nodes[f.dead]} 0 `) ? `R ${net.nodes[f.dead]} 0 1` : l))
          .join('\n')
      : net.text;
    const s = run(text, nodeCount(net), plan);
    if (s) {
      const volts = Object.fromEntries(Object.entries(net.nodes).map(([n, k]) => [n, s[k]]));
      for (const [gone, keep] of Object.entries(f.alias || {})) volts[gone] = volts[keep];
      for (const n of Object.keys(good.volts)) volts[n] ??= { mean: 0, min: 0, max: 0, period: 0 }; // nothing drives it any more
      const sc = mismatch(readings, volts);
      if (sc < score * 0.7) {
        // faults that would read the same everywhere are one answer
        const sig = Object.keys(good.volts)
            .map(n => (volts[n] ? `${volts[n].mean.toFixed(1)}/${(volts[n].max - volts[n].min).toFixed(0)}` : '-'))
            .join(),
          g = groups.get(sig);
        if (g) {
          g.texts.push(f.text);
          g.refs.push(...f.refs);
          g.score = Math.min(g.score, sc);
        } else groups.set(sig, { texts: [f.text], refs: [...f.refs], cells: f.cells, score: sc, volts });
      }
    }
    yield (i + 1) / list.length;
  }
  const found = [...groups.values()]
    .sort((a, b) => a.score - b.score)
    .filter((g, i, all) => g.score < all[0].score + 0.25)
    .slice(0, 5);
  return {
    healthy: false,
    found,
    chips: chipSupplies(doc, cat),
    skipped: good.skipped,
    next: nextMeasurement(found, readings, good.volts),
  };
}
// the unmeasured net that best separates the remaining answers
function nextMeasurement(found, readings, all) {
  if (found.length < 2) return null;
  let best = null;
  for (const net of Object.keys(all)) {
    if (net in readings || isGround(net)) continue;
    const v = found.map(f => f.volts[net]).filter(Boolean);
    if (v.length < 2) continue;
    const spread = Math.max(...v.map(e => e.mean)) - Math.min(...v.map(e => e.mean));
    if (spread > 0.5 && spread > (best?.spread || 0)) best = { net, spread };
  }
  return best?.net || null;
}
