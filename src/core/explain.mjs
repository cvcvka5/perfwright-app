// Says in plain words what a part does in this circuit. Rules, not guesses: null when none applies.
import { netMap } from './doc.mjs';
import { parseValue, isGround, isSupply, isResistor } from './names.mjs';

const CAP = /^(cap-|supercap)/;
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
export const sayAmps = a =>
  Math.abs(a) >= 1
    ? a.toFixed(2) + ' A'
    : Math.abs(a) >= 1e-3
      ? (a * 1e3).toFixed(1) + ' mA'
      : (a * 1e6).toFixed(0) + ' µA';

export function explain(doc, cat, ref) {
  const part = doc.parts.find(p => p.ref === ref),
    def = part && cat.get(part.id);
  if (!def) return null;
  const nm = netMap(doc),
    net = k => nm.get(`${ref}.${def.pins[k].n}`);
  const on = name =>
    (doc.nets.find(n => n.name === name)?.pins || [])
      .map(id => {
        const [r, k] = id.split('.'),
          p = doc.parts.find(q => q.ref === r),
          d = p && cat.get(p.id);
        return d && r !== ref ? { ref: r, id: p.id, def: d, value: p.value, pin: d.pins.find(q => q.n === +k) } : null;
      })
      .filter(Boolean);
  if (!def.pins.some((_, k) => net(k))) return 'Not connected to anything yet.';
  const two = def.pins.length === 2,
    [a, b] = two ? [net(0), net(1)] : [],
    other = x => (x === a ? b : a),
    mid = two && !isSupply(a) && !isGround(a) ? a : two && !isSupply(b) && !isGround(b) ? b : null;
  if (two && a && a === b) return 'Both leads are on the same net, so it does nothing.';
  const near = two ? [...on(a), ...on(b)] : [];
  if (isResistor(part.id)) {
    const led = near.find(x => x.def.cat === 'led' && x.def.pins.length === 2);
    if (led) return `Limits the current through ${led.ref}, so it does not burn out.`;
    const base = near.find(x => x.def.cat === 'transistor' && x.pin.name === 'B');
    if (base) return `Limits the current into the base of ${base.ref}.`;
    const timing = near.filter(x => /^(ne555|tlc555|ne556)$/.test(x.id) && /^(DIS|THR|TRIG)/.test(x.pin.name));
    if (timing.length)
      return `Sets the timing of ${timing[0].ref}, together with its capacitor. A larger value makes it slower.`;
    if (mid && (isSupply(other(mid)) || isGround(other(mid)))) {
      const up = isSupply(other(mid)),
        pair = on(mid).find(
          x => isResistor(x.id) && (up ? isGround : isSupply)(nm.get(`${x.ref}.${x.pin.n === 1 ? 2 : 1}`)),
        );
      if (pair) {
        const [top, low] = up ? [part, pair] : [pair, part],
          k = parseValue(low.value, 1000) / (parseValue(low.value, 1000) + parseValue(top.value, 1000));
        return `With ${pair.ref} it divides the supply, so ${mid} is ${(k * 100).toFixed(0)} % of it.`;
      }
      const bus = /SDA|SCL/i.test(mid) || on(mid).some(x => /^(SDA|SCL)/i.test(x.pin.name)),
        gate = on(mid).find(x => x.def.cat === 'mosfet' && x.pin.name === 'G');
      if (bus && up) return `Pulls ${mid} up to ${other(mid)}. I2C devices can only pull the line down.`;
      if (gate && !up) return `Keeps ${gate.ref} switched off until something drives its gate.`;
      if (on(mid).length)
        return `Pulls ${mid} ${up ? 'up to ' + other(mid) : 'down to ground'}, so it never floats when nothing drives it.`;
    }
    return a && b ? `Sits between ${a} and ${b} and limits the current between them.` : null;
  }
  if (CAP.test(part.id)) {
    const c = parseValue(part.value, /elec|tant/.test(part.id) ? 1e-5 : 1e-7);
    if ((isSupply(a) && isGround(b)) || (isSupply(b) && isGround(a))) {
      const rail = isSupply(a) ? a : b,
        chips = on(rail)
          .filter(x => x.def.pins.length > 3)
          .map(x => x.ref),
        reg = on(rail).find(x => x.def.cat === 'regulator');
      return c >= 1e-6
        ? `Stores energy, so ${rail} does not dip when the load changes.`
        : reg
          ? `Keeps ${reg.ref} stable.`
          : `Smooths ${rail}${chips.length ? ` next to ${list([...new Set(chips)].slice(0, 4))}` : ''}, so switching does not upset the chips.`;
    }
    const timing = near.find(x => /^(ne555|tlc555|ne556)$/.test(x.id));
    if (timing && mid) {
      if (/^(THR|TRIG)/.test(timing.pin.name) || near.some(x => x.ref === timing.ref && /^(THR|TRIG)/.test(x.pin.name)))
        return `Charges and discharges to set the timing of ${timing.ref}. A larger value makes it slower.`;
      if (/^CTRL/.test(timing.pin.name)) return `Keeps noise away from the control pin of ${timing.ref}.`;
    }
    if (near.some(x => /^crystal|resonator/.test(x.id))) return 'Helps the crystal start and keep its frequency.';
    if (mid && isGround(other(mid))) return `Smooths ${mid}: quick changes go to ground.`;
    return a && b ? `Lets changes pass from ${a} to ${b} and blocks steady voltage.` : null;
  }
  if (def.cat === 'led' && two) {
    const drive = near.filter(x => isResistor(x.id))[0],
      far = drive && nm.get(`${drive.ref}.${drive.pin.n === 1 ? 2 : 1}`),
      src = far || a;
    return isSupply(src) && (isGround(b) || isSupply(a))
      ? 'Lights as long as there is power.'
      : isGround(b) || drive
        ? `Lights when ${src} is ${isSupply(a) || (drive && drive.pin && nm.get(ref + '.2') === nm.get(`${drive.ref}.${drive.pin.n}`)) ? 'low' : 'high'}.`
        : null;
  }
  if (def.cat === 'diode' && two) {
    const load = near.find(x => ['relay', 'motor'].includes(x.def.cat) || /relay|motor|solenoid/.test(x.id));
    if (load)
      return `Takes the voltage spike when ${load.ref} switches off, which would otherwise damage what drives it.`;
    return a && b ? `Lets current flow from ${a} to ${b} only.` : null;
  }
  if (def.cat === 'transistor' || def.cat === 'mosfet') {
    const pin = n => nm.get(`${ref}.${def.pins.find(q => q.name === n)?.n}`),
      ctl = pin(def.cat === 'mosfet' ? 'G' : 'B'),
      out = pin(def.cat === 'mosfet' ? 'D' : 'C');
    return ctl && out ? `Switches ${out} when ${ctl} changes, so a small signal controls a larger current.` : null;
  }
  if (def.cat === 'connector' || def.cat === 'power') {
    const rails = [...new Set(def.pins.map((_, k) => net(k)).filter(isSupply))],
      rest = [...new Set(def.pins.map((_, k) => net(k)).filter(n => n && !isSupply(n) && !isGround(n)))];
    return rails.length
      ? `Power comes in or goes out here: ${list(rails)}${rest.length ? `, with ${list(rest)}` : ''}.`
      : rest.length
        ? `Brings ${list(rest)} to the outside.`
        : null;
  }
  if (/^tact-|^slide|^toggle|^dipsw/.test(part.id)) {
    const nets = [...new Set(def.pins.map((_, k) => net(k)).filter(Boolean))];
    return nets.length > 1
      ? `Connects ${list(nets.slice(0, 3))} when it is ${/^tact/.test(part.id) ? 'pressed' : 'switched on'}.`
      : null;
  }
  if (def.cat === 'regulator') {
    const pin = n => nm.get(`${ref}.${def.pins.find(q => q.name === n)?.n}`);
    return pin('IN') && pin('OUT') ? `Turns ${pin('IN')} into a steady ${pin('OUT')}.` : null;
  }
  if (/^(ne555|tlc555)$/.test(part.id)) {
    const out = net(def.pins.findIndex(q => q.name === 'OUT'));
    return out ? `Timer. Its output is ${out}.` : null;
  }
  return null;
}
// what the simulator says about a two-lead part, on average: { volts, amps, watts } or null
export function working(doc, cat, ref, volts) {
  const p = doc.parts.find(q => q.ref === ref),
    nm = netMap(doc),
    [a, b] = [1, 2].map(k => volts?.[nm.get(ref + '.' + k)]);
  if (!p || cat.get(p.id)?.pins.length !== 2 || !a || !b) return null;
  const v = a.mean - b.mean,
    moving = [a, b].some(e => e.max - e.min > 0.3),
    amps = isResistor(p.id) ? v / parseValue(p.value, 1000) : null;
  return { volts: v, moving, amps, watts: amps === null ? null : Math.abs(v * amps) };
}
