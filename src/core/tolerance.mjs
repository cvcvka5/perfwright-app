// What real parts do to a circuit: resistors, capacitors and supplies are never exactly their printed value.
import { nodeCount } from './bench.mjs';
import { MOVES } from './measure.mjs';
import { isGround } from './names.mjs';
import { simNetlist } from './sim.mjs';

// how far a part may be off, as a share of its value
export const TOLERANCE = { resistor: 0.05, capacitor: 0.2, supply: 0.05 };
const FAST = { dt: 1e-5, seconds: 0.25 }; // for circuits that switch faster than the usual steps can follow

// The values that vary: { name, line, field, by }. field is the place of the value in its line of the netlist.
function spreads(net, lines) {
  const owner = new Map(net.items.map(item => [item.index, item]));
  return lines.flatMap((text, line) => {
    const [kind, node] = text.split(' '),
      item = owner.get(line);
    if (item?.kind === 'res') return { name: item.ref, line, by: TOLERANCE.resistor };
    if (item?.kind === 'cap') return { name: item.ref, line, by: TOLERANCE.capacitor };
    if (kind !== 'V' && kind !== 'U') return [];
    const rail = Object.keys(net.nodes).find(name => net.nodes[name] === +node);
    return { name: item?.ref || rail || 'supply', line, by: TOLERANCE.supply };
  });
}
const varied = (lines, parts, signs) => {
  const out = [...lines];
  parts.forEach(({ line, by }, i) => {
    if (!signs[i]) return;
    const fields = out[line].split(' ');
    fields[3] = String(+fields[3] * (1 + signs[i] * by));
    out[line] = fields.join(' ');
  });
  return out.join('\n');
};

// Runs the circuit with each part off by its tolerance, then with all of them off in the worst direction for each net.
// A generator that yields its progress, 0 to 1. Returns { rows, skipped, runs } or { error }.
// rows: { nets, unit: 'V' | 'Hz', usual, low, high, blame: [names], stops }, the largest spread first. Nets that swing
// together share a row; a supply that only follows itself has none. unread: nets whose frequency cannot be told.
export function* tolerances(doc, cat, run) {
  const net = simNetlist(doc, cat),
    lines = net.text.split('\n'),
    parts = spreads(net, lines);
  if (!lines.some(line => line.startsWith('V '))) return { error: 'This needs a supply and a net called GND.' };
  const nets = Object.keys(net.nodes).filter(name => net.nodes[name] !== 0 && !isGround(name));
  let options = {};
  const solve = signs => run(varied(lines, parts, signs), nodeCount(net), options);
  const none = parts.map(() => 0);

  let usual = solve(none);
  if (!usual) return { error: 'This circuit cannot be simulated.' };
  const fastest = result => Math.min(...nets.map(name => result[net.nodes[name]].period || Infinity));
  if (nets.some(name => usual[net.nodes[name]].max - usual[net.nodes[name]].min >= MOVES)) {
    options = FAST;
    const close = solve(none);
    if (close && fastest(close) < 0.02) usual = close;
    else options = {};
  }

  const rows = nets.map(name => {
    const at = net.nodes[name],
      moves = usual[at].max - usual[at].min >= MOVES,
      read = moves ? result => (result[at].period ? 1 / result[at].period : null) : result => result[at].mean;
    const value = read(usual);
    return {
      net: name,
      unit: moves ? 'Hz' : 'V',
      usual: value,
      low: value,
      high: value,
      stops: false,
      read,
      effects: [],
    };
  });
  const judged = rows.filter(row => row.usual !== null);
  const note = result => {
    for (const row of judged) {
      const value = result && row.read(result);
      if (value === null) row.stops = true;
      else {
        row.low = Math.min(row.low, value);
        row.high = Math.max(row.high, value);
      }
    }
  };

  const total = parts.length + 2 * judged.length;
  for (let i = 0; i < parts.length; i++) {
    const result = solve(none.map((_, k) => (k === i ? 1 : 0)));
    note(result);
    for (const row of judged) {
      const change = (result ? (row.read(result) ?? row.usual) : row.usual) - row.usual;
      row.effects.push(Math.abs(change) > 0.002 * Math.max(0.5, Math.abs(row.usual)) ? change : 0);
    }
    yield (i + 1) / total;
  }
  const tried = new Set();
  for (const [k, row] of judged.entries()) {
    for (const way of [1, -1]) {
      const signs = row.effects.map(change => Math.sign(change) * way);
      if (!signs.some(Boolean) || tried.has(signs.join())) continue;
      tried.add(signs.join());
      note(solve(signs));
    }
    yield (parts.length + 2 * (k + 1)) / total;
  }
  const share = ({ usual: value, low, high }) => (high - low) / Math.max(0.5, Math.abs(value));
  const close = (a, b) => Math.abs(a - b) < 0.01 * Math.max(Math.abs(a), Math.abs(b));
  const out = [];
  for (const { net: name, unit, usual: value, low, high, stops, effects } of judged) {
    const blame = effects
      .map((change, i) => [Math.abs(change), parts[i].name])
      .filter(([change]) => change)
      .sort((a, b) => b[0] - a[0])
      .map(([, who]) => who);
    const same = out.find(row => unit === 'Hz' && row.unit === 'Hz' && close(row.low, low) && close(row.high, high));
    if (same) {
      same.nets.push(name);
      same.stops ||= stops;
    } else if (stops || (blame.length && blame.join() !== name))
      out.push({ nets: [name], unit, usual: value, low, high, stops, blame });
  }
  return {
    skipped: net.skipped,
    runs: 1 + parts.length + tried.size,
    unread: rows.filter(row => row.usual === null).map(row => row.net),
    rows: out.sort((a, b) => b.stops - a.stops || share(b) - share(a)),
  };
}
