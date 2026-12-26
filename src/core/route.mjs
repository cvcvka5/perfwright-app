// The router: joins every net with solder bridges and jumpers. compareRouters and minimizeJumpers try several routes.
import { stripRoute } from './strip.mjs';
import { breadRoute } from './breadlayout.mjs';
import { netMap, allPins, bodyRect, hanging, keepManual, withRoutes } from './doc.mjs';
import { holesUnderScrews } from './mounts.mjs';
import { key } from './util.mjs';
import { copperGroups, routeStats } from './copper.mjs';
import { score } from './review.mjs';

// wire: what a jumper costs before its length. over: what each hole of a part it has to cross adds.
export const ROUTE_PROFILES = {
  balanced: { wire: 6, bend: 0.15, maxJump: 24, over: 16 },
  traces: { wire: 40, bend: 0.05, maxJump: 24, over: 16 },
  fewbends: { wire: 12, bend: 1.2, maxJump: 20, over: 16 },
  wires: { wire: 1.2, bend: 0.1, maxJump: 30, over: 0.3 },
  clear: { wire: 3, bend: 0.15, maxJump: 40, over: 200 },
  tidy: { wire: 8, bend: 3, maxJump: 24, over: 16 },
};
// what it costs to put a jumper into a hole that already has one
const DOUBLE = 3;
class Heap {
  constructor() {
    this.a = [];
  }
  push(v, p) {
    const a = this.a;
    a.push([p, v]);
    let i = a.length - 1;
    while (i) {
      const j = (i - 1) >> 1;
      if (a[j][0] <= a[i][0]) break;
      [a[i], a[j]] = [a[j], a[i]];
      i = j;
    }
  }
  pop() {
    const a = this.a,
      t = a[0],
      l = a.pop();
    if (a.length) {
      a[0] = l;
      let i = 0;
      for (;;) {
        let m = i;
        const L = 2 * i + 1,
          R = L + 1;
        if (L < a.length && a[L][0] < a[m][0]) m = L;
        if (R < a.length && a[R][0] < a[m][0]) m = R;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return t[1];
  }
  get size() {
    return this.a.length;
  }
}
export function route(doc, cat, opts = {}) {
  if (doc.board.strip) return stripRoute(doc, cat);
  if (doc.board.bread) return breadRoute(doc, cat);
  // a net that found no way goes first the next time: it has the most need of the room
  let best = null,
    first = [];
  for (let n = 0; n < 5; n++) {
    const made = routeInOrder(doc, cat, opts, first);
    if (!best || made.failed.length < best.failed.length) best = made;
    if (!made.failed.length || made.failed.every(name => first.includes(name))) break;
    first = [...new Set([...made.failed, ...first])];
  }
  return best;
}
function routeInOrder(doc, cat, opts, first) {
  const prof = { ...ROUTE_PROFILES[opts.profile || 'balanced'], ...opts };
  const { cols, rows } = doc.board;
  const nm = netMap(doc);
  const owner = new Map(); // cell -> net name | '#' for unconnected pin holes
  const pinCells = new Map(),
    screws = holesUnderScrews(doc.board);
  for (const k of screws) owner.set(k, '#');
  for (const p of allPins(doc, cat)) {
    const k = key(p.x, p.y);
    owner.set(k, nm.get(p.id) || '#');
    pinCells.set(p.id, [p.x, p.y]);
  }
  const hand = keepManual(doc.routes),
    find = copperGroups(hand),
    group = new Map();
  for (const c of [...hand.traces, ...hand.wires])
    for (const q of c.cells || [c.a, c.b]) {
      const k = key(...q);
      if (!owner.has(k)) owner.set(k, c.net || '#');
    }
  for (const k of new Set(
    [...hand.traces.flatMap(t => t.cells), ...hand.wires.flatMap(w => [w.a, w.b])].map(q => key(...q)),
  )) {
    const g = find(k);
    (group.get(g) || group.set(g, []).get(g)).push(k);
  }
  const joined = k => group.get(find(k)) || [k]; // holes already connected to k by hand
  const traces = [...hand.traces],
    wires = [...hand.wires],
    failed = [];
  // how many jumpers are soldered into each hole: a second one is hard to get in
  const ends = new Map();
  const landed = q => ends.set(key(...q), (ends.get(key(...q)) || 0) + 1);
  for (const w of wires) [w.a, w.b].forEach(landed);
  const order = doc.nets
    .filter(n => n.pins.length > 1)
    .map(n => {
      const c = n.pins.map(p => pinCells.get(p)).filter(q => q && !hanging(doc.board, { x: q[0], y: q[1] }));
      const xs = c.map(q => q[0]),
        ys = c.map(q => q[1]);
      return { n, span: Math.max(...xs) - Math.min(...xs) + (Math.max(...ys) - Math.min(...ys)), cells: c };
    })
    .sort(
      (a, b) =>
        first.includes(b.n.name) - first.includes(a.n.name) || a.span - b.span || a.n.name.localeCompare(b.n.name),
    );
  // holes that have a part standing over them
  const under = new Set();
  for (const p of doc.parts) {
    if (p.onCase) continue;
    const r = bodyRect(p, cat);
    for (let x = Math.ceil(r.x0 + 0.05); x < r.x1 - 0.05; x++)
      for (let y = Math.ceil(r.y0 + 0.05); y < r.y1 - 0.05; y++) under.add(key(x, y));
  }
  const free = (x, y, net) =>
    x >= 0 && y >= 0 && x < cols && y < rows && (!owner.has(key(x, y)) || owner.get(key(x, y)) === net);
  const D4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const { n, cells } of order) {
    if (cells.length < 2) continue;
    const mine = new Set(joined(key(...cells[0])));
    let ok = true;
    // Connect the nearest remaining pin each round (Prim order).
    const targets = new Set(
      cells
        .slice(1)
        .flatMap(c => joined(key(...c)))
        .filter(k => !mine.has(k)),
    );
    while (targets.size) {
      const start = [...mine].map(k => k.split(',').map(Number));
      const dist = new Map(),
        prev = new Map(),
        h = new Heap();
      for (const s of start) {
        const k = key(...s);
        dist.set(k, 0);
        h.push([s[0], s[1], -1], 0);
      }
      let hit = null;
      while (h.size) {
        const [x, y, dir] = h.pop();
        const k = key(x, y),
          g = dist.get(k);
        if (targets.has(k)) {
          hit = k;
          break;
        }
        const tryTo = (nx, ny, cost, nd, mode) => {
          if (!free(nx, ny, n.name)) return;
          const nk = key(nx, ny),
            ng = g + cost;
          if (ng < (dist.get(nk) ?? 1e9)) {
            dist.set(nk, ng);
            prev.set(nk, [k, mode]);
            h.push([nx, ny, nd], ng);
          }
        };
        D4.forEach(([dx, dy], i) => tryTo(x + dx, y + dy, 1 + (dir >= 0 && dir !== i ? prof.bend : 0), i, 't'));
        if (!opts.noWire)
          D4.forEach(([dx, dy], i) => {
            for (let L = 2, crossed = 0; L <= prof.maxJump; L++) {
              const along = key(x + dx * (L - 1), y + dy * (L - 1));
              if (screws.has(along)) break; // a jumper must not lie under a screw
              if (under.has(along)) crossed++;
              const full = (ends.get(k) || 0) + (ends.get(key(x + dx * L, y + dy * L)) || 0);
              tryTo(x + dx * L, y + dy * L, prof.wire + L * 0.4 + crossed * prof.over + full * DOUBLE, i, 'w');
            }
          });
      }
      if (!hit) {
        ok = false;
        break;
      }
      let cur = hit;
      const path = [];
      while (!mine.has(cur)) {
        const [pk, mode] = prev.get(cur);
        path.push([pk, cur, mode]);
        cur = pk;
      }
      path.reverse();
      let run = null;
      for (const [a, b, mode] of path) {
        const A = a.split(',').map(Number),
          B = b.split(',').map(Number);
        if (mode === 'w') {
          run = null;
          wires.push({ net: n.name, a: A, b: B });
          [A, B].forEach(landed);
        } else {
          if (!run) {
            run = { net: n.name, cells: [A] };
            traces.push(run);
          }
          run.cells.push(B);
        }
        for (const q of [a, b]) {
          mine.add(q);
          if (!owner.has(q)) owner.set(q, n.name);
        }
      }
      for (const k of joined(hit)) {
        mine.add(k);
        targets.delete(k);
      }
    }
    if (!ok) failed.push(n.name);
  }
  return { routes: { traces, wires }, failed, stats: routeStats({ traces, wires }, failed) };
}
export function compareRouters(doc, cat) {
  return Object.keys(ROUTE_PROFILES)
    .map(profile => {
      const r = route(doc, cat, { profile });
      const d = withRoutes(doc, r.routes);
      const sc = score(d, cat);
      return { profile, ...r.stats, score: sc.total, routes: r.routes };
    })
    .sort((a, b) => a.failed - b.failed || b.score - a.score);
}
export function minimizeJumpers(doc, cat) {
  let best = route(doc, cat, { profile: 'traces' });
  const first = compareRouters(doc, cat)[0];
  const cand = [best, route(doc, cat, { profile: 'traces', noWire: true })].filter(r => !r.failed.length);
  if (!cand.length) cand.push(best);
  cand.sort((a, b) => a.stats.wires - b.stats.wires || a.stats.bridges - b.stats.bridges);
  return {
    before: first ? { wires: first.wires, bridges: first.bridges } : null,
    after: cand[0].stats,
    routes: cand[0].routes,
    failed: cand[0].failed,
  };
}
