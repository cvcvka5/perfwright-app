// Where a finding comes from, as places on the board: pins, holes and the copper that does the harm.
import { allPins, netMap } from './doc.mjs';
import { boardStrips, copperGroups } from './copper.mjs';
import { key } from './util.mjs';

// which holes each hole is joined to by one piece of copper
function neighbours(doc) {
  const out = new Map(),
    add = (a, b) => (out.get(key(...a)) ?? out.set(key(...a), []).get(key(...a))).push(b),
    join = (a, b) => (add(a, b), add(b, a));
  const chain = cells => cells.slice(1).forEach((c, i) => join(cells[i], c));
  doc.routes.traces.forEach(t => chain(t.cells));
  doc.routes.wires.forEach(w => join(w.a, w.b));
  for (const s of boardStrips(doc))
    chain(s.cells || Array.from({ length: s.x1 - s.x0 + 1 }, (_, i) => [s.x0 + i, s.y]));
  return out;
}
// the shortest way along the copper from any of `from` to any of `to`
function copperPath(doc, from, to) {
  const next = neighbours(doc),
    goal = new Set(to.map(p => key(p.x, p.y))),
    came = new Map(from.map(p => [key(p.x, p.y), null])),
    queue = from.map(p => [p.x, p.y]);
  for (const cell of queue) {
    if (goal.has(key(...cell))) {
      const path = [];
      for (let c = cell; c; c = came.get(key(...c))) path.push(c);
      return path;
    }
    for (const n of next.get(key(...cell)) ?? []) if (!came.has(key(...n))) (came.set(key(...n), cell), queue.push(n));
  }
  return [];
}
// for a net in pieces: the closest pair of pins from each further piece to what is already reached
function gaps(doc, pins) {
  const find = copperGroups(doc.routes, boardStrips(doc)),
    group = p => find(key(p.x, p.y)),
    reached = new Set([pins[0] && group(pins[0])]),
    out = [];
  for (;;) {
    let best = null;
    for (const a of pins.filter(p => reached.has(group(p))))
      for (const b of pins.filter(p => !reached.has(group(p)))) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (!best || d < best.d) best = { a, b, d };
      }
    if (!best) return out;
    reached.add(group(best.b));
    out.push([
      [best.a.x, best.a.y],
      [best.b.x, best.b.y],
    ]);
  }
}
export function causeOf(doc, cat, { code, msg, refs = [] }) {
  const all = allPins(doc, cat),
    nm = netMap(doc),
    said = word =>
      new RegExp(`(^|[^\\w.+-])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w+-]|\\.\\d)`).test(msg),
    nets = doc.nets.filter(n => said(n.name)),
    onNet = net => all.filter(p => nm.get(p.id) === net.name);
  const out = {
    refs: [...new Set([...refs, ...doc.parts.map(p => p.ref).filter(said)])],
    pins: [],
    cells: [],
    lines: [],
    gaps: [],
  };
  out.pins = all.filter(p => said(p.id));
  out.cells = [...msg.matchAll(/\((\d+), ?(\d+)\)/g)].map(m => [+m[1], +m[2]]);
  if (code === 'net-short' && nets.length > 1) {
    const path = copperPath(doc, onNet(nets[0]), onNet(nets[1]));
    if (path.length) out.lines.push(path);
    out.cells.push(...[path[0], path.at(-1)].filter(Boolean));
  } else if (code === 'unrouted' && nets.length) {
    out.pins = onNet(nets[0]);
    out.gaps = gaps(doc, out.pins);
  } else if (!out.pins.length && !out.cells.length) {
    // nothing narrower is named: the pins of the net, or else the parts themselves
    out.pins = out.refs.length ? all.filter(p => out.refs.includes(p.ref)) : nets.flatMap(onNet);
  }
  return out;
}
