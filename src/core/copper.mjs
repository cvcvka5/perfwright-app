// Copper on the board: which holes it joins, and laying or removing it by hand.
import { wirePaths } from './wirepath.mjs';
import { key, clone } from './util.mjs';
import { netMap, allPins, unusedNet } from './doc.mjs';
import { mountsOf } from './mounts.mjs';
import { breadStrips } from './breadboard.mjs';

// where strips are broken: at the track cuts, and where a mounting hole is drilled
const cutSet = doc =>
  new Set([
    ...(doc.routes.cuts || []).filter(c => !c.between).map(c => key(c.x, c.y)),
    ...mountsOf(doc.board).map(at => key(...at)),
  ]);
// unbroken pieces of copper: [{ y, x0, x1 }]
export function segments(doc, cuts = cutSet(doc)) {
  const out = [],
    // a knife cut runs between a hole and its right neighbour, and costs no hole
    knife = new Set((doc.routes.cuts || []).filter(c => c.between).map(c => key(c.x, c.y)));
  for (let y = 0; y < doc.board.rows; y++) {
    let x0 = 0;
    for (let x = 0; x <= doc.board.cols; x++)
      if (x === doc.board.cols || cuts.has(key(x, y))) {
        if (x > x0) out.push({ y, x0, x1: x - 1 });
        x0 = x + 1;
      } else if (knife.has(key(x, y))) {
        out.push({ y, x0, x1: x });
        x0 = x + 1;
      }
  }
  return out;
}
// the copper a board comes with: the strips of stripboard, or what is inside a breadboard
export const boardStrips = doc => (doc.board.strip ? segments(doc) : doc.board.bread ? breadStrips(doc.board) : []);
// Which holes are electrically joined by copper. Returns find(holeKey) -> group id.
export function copperGroups(routes, strips = []) {
  const par = new Map();
  const find = k => {
    if (!par.has(k)) par.set(k, k);
    while (par.get(k) !== k) {
      par.set(k, par.get(par.get(k)));
      k = par.get(k);
    }
    return k;
  };
  const uni = (a, b) => par.set(find(a), find(b));
  for (const t of routes.traces)
    for (let i = 1; i < t.cells.length; i++) uni(key(...t.cells[i - 1]), key(...t.cells[i]));
  for (const w of routes.wires) uni(key(...w.a), key(...w.b));
  for (const s of strips) {
    if (s.cells) for (let i = 1; i < s.cells.length; i++) uni(key(...s.cells[i - 1]), key(...s.cells[i]));
    else for (let x = s.x0 + 1; x <= s.x1; x++) uni(key(x - 1, s.y), key(x, s.y));
  }
  return find;
}
const headKey = c => key(...(c.cells ? c.cells[0] : c.a));
// Each conductor takes the name of the one net its copper reaches; '' when it reaches none or several.
export function relabel(doc, cat) {
  const d = clone(doc),
    find = copperGroups(d.routes, boardStrips(d)),
    nm = netMap(d),
    nets = new Map();
  for (const p of allPins(d, cat)) {
    const n = nm.get(p.id);
    if (!n) continue;
    const g = find(key(p.x, p.y));
    (nets.get(g) || nets.set(g, new Set()).get(g)).add(n);
  }
  for (const c of [...d.routes.traces, ...d.routes.wires]) {
    const s = nets.get(find(headKey(c)));
    if (c.manual) c.net = s?.size === 1 ? [...s][0] : '';
  }
  return d;
}
// Orthogonal pad-to-pad path, horizontal leg first.
export function lPath([x, y], [tx, ty]) {
  const out = [[x, y]];
  while (x !== tx) {
    x += Math.sign(tx - x);
    out.push([x, y]);
  }
  while (y !== ty) {
    y += Math.sign(ty - y);
    out.push([x, y]);
  }
  return out;
}
// Is there something at this hole for a wire to end on: a pin, other copper, or a strip that has one of them?
export function endsAt(doc, cat, [x, y]) {
  const find = copperGroups(doc.routes, boardStrips(doc)),
    cells = [
      ...allPins(doc, cat).map(p => [p.x, p.y]),
      ...doc.routes.traces.flatMap(t => t.cells),
      ...doc.routes.wires.flatMap(w => [w.a, w.b]),
    ];
  return cells.some(c => find(key(...c)) === find(key(x, y)));
}
// `via` are the holes a jumper is led round on its way; what it connects is still only its two ends
export function addConductor(doc, cat, kind, [a, b], via = []) {
  const { cols, rows } = doc.board;
  const inside = ([x, y]) => x >= 0 && y >= 0 && x < cols && y < rows;
  if (!inside(a) || !inside(b) || key(...a) === key(...b)) return clone(doc);
  const d = clone(doc);
  const bends = via.filter(inside).map(v => [...v]),
    c =
      kind === 'wire'
        ? { net: '', a: [...a], b: [...b], manual: true, ...(bends.length ? { via: bends } : {}) }
        : { net: '', cells: lPath(a, b), manual: true };
  const list = d.routes[kind === 'wire' ? 'wires' : 'traces'],
    way = x => (x.cells ?? [x.a, ...(x.via ?? []), x.b]).map(String),
    said = [way(c).join(), way(c).reverse().join()];
  // one laid exactly over another cannot be seen, and deleting it would seem to do nothing
  if (list.some(x => said.includes(way(x).join()))) return d;
  list.push(c);
  // Wiring pins together by hand also declares them as one net, unless that would merge two existing nets.
  const find = copperGroups(d.routes, boardStrips(d)),
    g = find(headKey(c)),
    nm = netMap(d);
  const pins = allPins(d, cat).filter(p => find(key(p.x, p.y)) === g);
  const names = [...new Set(pins.map(p => nm.get(p.id)).filter(Boolean))];
  const loose = pins.filter(p => !nm.get(p.id)).map(p => p.id);
  if (names.length === 1) d.nets.find(n => n.name === names[0]).pins.push(...loose);
  else if (!names.length && loose.length > 1) d.nets.push({ name: unusedNet(d.nets), pins: loose });
  return relabel(d, cat);
}
// how far q lies from the straight piece a-b
function away([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay,
    t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
const bendsOnly = path =>
  path
    .filter((p, i) => !i || String(p) !== String(path[i - 1]))
    .filter((p, i, all) => {
      const a = all[i - 1],
        b = all[i + 1];
      return !a || !b || (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]);
    });
// A jumper or trace taken hold of at the hole `at` and pulled to `to`. A corner there moves; anywhere else the
// pull makes a new corner. The two ends stay where they are.
export function reroute(doc, cat, kind, index, at, to) {
  const { cols, rows } = doc.board,
    old = kind === 'wire' ? wirePaths(doc, cat)[index] : bendsOnly(doc.routes.traces[index]?.cells || []);
  if (!old?.length || String(at) === String(to) || to[0] < 0 || to[1] < 0 || to[0] >= cols || to[1] >= rows) return doc;
  const path = old.map(p => [...p]),
    corner = path.findIndex(p => String(p) === String(at));
  if (corner === 0 || corner === path.length - 1) return doc;
  if (corner > 0) path[corner] = [...to];
  else {
    let near = 1;
    for (let i = 2; i < path.length; i++)
      if (away(at, path[i - 1], path[i]) < away(at, path[near - 1], path[near])) near = i;
    path.splice(near, 0, [...to]);
  }
  const d = clone(doc),
    shape = bendsOnly(path);
  if (kind === 'wire') {
    const w = d.routes.wires[index];
    Object.assign(w, { manual: true, via: shape.slice(1, -1) });
    if (!w.via.length) delete w.via;
  } else
    Object.assign(d.routes.traces[index], {
      manual: true,
      cells: shape.slice(1).flatMap((p, i) => lPath(shape[i], p).slice(i ? 1 : 0)),
    });
  return relabel(d, cat);
}
export function removeConductor(doc, cat, kind, index) {
  const d = clone(doc);
  d.routes[{ wire: 'wires', trace: 'traces', cut: 'cuts' }[kind]].splice(index, 1);
  return relabel(d, cat);
}
export function routeStats(r, failed = []) {
  const bridges = r.traces.reduce((s, t) => s + t.cells.length - 1, 0);
  const legs = w => [w.a, ...(w.via || []), w.b];
  const wireLen = r.wires.reduce(
    (sum, w) =>
      legs(w)
        .slice(1)
        .reduce((s, b, i) => s + Math.abs(legs(w)[i][0] - b[0]) + Math.abs(legs(w)[i][1] - b[1]), sum),
    0,
  );
  return {
    cuts: r.cuts?.length || 0,
    traces: r.traces.length,
    bridges,
    wires: r.wires.length,
    wireLen,
    failed: failed.length,
  };
}
