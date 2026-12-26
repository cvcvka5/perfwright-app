// Makes a layout smaller: moves, turns and swaps parts so that less wire and fewer jumpers are needed.
import { roomRect } from './art.mjs';
import { bodyRect, overlap, netMap, pinHoles, keepManual, withRoutes } from './doc.mjs';
import { bodyMeetsScrew, mountsOf, resized, underScrew } from './mounts.mjs';
import { drc, erc, lvs } from './checks.mjs';
import { routeStats } from './copper.mjs';
import { route } from './route.mjs';
import { isSupply } from './names.mjs';
import { clone, key, mulberry32 } from './util.mjs';

// What a board costs: the holes of copper to lay (bridges and jumpers) and the jumpers to cut.
// area: the holes of the rectangle the parts and the copper fill.
export function layoutStats(doc, cat) {
  const st = routeStats(doc.routes),
    box = extent(doc, cat),
    found = [...drc(doc, cat), ...erc(doc, cat)];
  return {
    wire: st.bridges + st.wireLen,
    jumpers: st.wires,
    cuts: st.cuts,
    cols: box.x1 - box.x0 + 1,
    rows: box.y1 - box.y0 + 1,
    area: (box.x1 - box.x0 + 1) * (box.y1 - box.y0 + 1),
    errors: found.filter(x => x.sev === 'error').length,
    warnings: found.filter(x => x.sev === 'warning').length,
    open: lvs(doc, cat).opens.length,
  };
}
// the holes that parts and copper reach: { x0, y0, x1, y1 }
function extent(doc, cat) {
  const xs = [],
    ys = [];
  const add = (x, y) => (xs.push(x), ys.push(y));
  for (const p of doc.parts) {
    for (const h of pinHoles(p, cat)) add(h.x, h.y);
    const b = bodyRect(p, cat);
    add(Math.ceil(b.x0), Math.ceil(b.y0));
    add(Math.floor(b.x1), Math.floor(b.y1));
  }
  for (const c of [
    ...doc.routes.traces.flatMap(t => t.cells),
    ...doc.routes.wires.flatMap(w => [w.a, ...(w.via || []), w.b]),
  ])
    add(...c);
  if (!xs.length) return { x0: 0, y0: 0, x1: -1, y1: -1 };
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// The same layout in the top left corner of a board just large enough. null when something must stay where it is.
export function trimBoard(doc, cat) {
  const held = [
    ...doc.parts.filter(p => p.fixed || p.onCase), // pads stay put
    ...doc.routes.traces.filter(t => t.manual),
    ...doc.routes.wires.filter(w => w.manual),
    ...(doc.routes.cuts || []).filter(c => c.manual),
    ...mountsOf(doc.board),
  ];
  if (held.length || !doc.parts.length || doc.board.bread) return null;
  const box = extent(doc, cat),
    dx = box.x0 - 1,
    dy = box.y0 - 1,
    move = ([x, y]) => [x - dx, y - dy],
    d = clone(doc);
  d.board.cols = Math.max(6, box.x1 - box.x0 + 3);
  d.board.rows = Math.max(6, box.y1 - box.y0 + 3);
  if (d.board.cols >= doc.board.cols && d.board.rows >= doc.board.rows) return null;
  d.board.cols = Math.min(d.board.cols, doc.board.cols);
  d.board.rows = Math.min(d.board.rows, doc.board.rows);
  // a board that is already narrow keeps its place in that direction
  const sx = d.board.cols === doc.board.cols ? 0 : dx,
    sy = d.board.rows === doc.board.rows ? 0 : dy,
    shift = ([x, y]) => [x - sx, y - sy];
  for (const p of d.parts) [p.x, p.y] = shift([p.x, p.y]);
  for (const t of d.routes.traces) t.cells = t.cells.map(sx === dx && sy === dy ? move : shift);
  for (const w of d.routes.wires) {
    [w.a, w.b] = [shift(w.a), shift(w.b)];
    if (w.via) w.via = w.via.map(shift);
  }
  if (d.routes.cuts) d.routes.cuts = d.routes.cuts.map(c => ({ ...c, x: c.x - sx, y: c.y - sy }));
  delete d.done;
  return d;
}

// The smallest board that holds the layout as it is, asked for by hand: everything moves together, mounting screws
// keep their distance from the corners. null when there is nothing to fit or nothing to gain.
export function shrinkBoard(doc, cat) {
  if (!doc.parts.length || doc.board.bread) return null;
  const box = extent({ ...doc, parts: doc.parts.filter(p => !p.onCase) }, cat),
    others = [
      ...doc.parts.filter(p => p.onCase).flatMap(p => pinHoles(p, cat).map(h => [h.x, h.y])),
      ...(doc.routes.cuts || []).map(c => [c.x, c.y]),
      ...(doc.notes || []).map(n => [Math.round(n.x), Math.round(n.y)]),
    ];
  for (const [x, y] of others) {
    if (box.x1 < box.x0) Object.assign(box, { x0: x, y0: y, x1: x, y1: y });
    box.x0 = Math.min(box.x0, x);
    box.y0 = Math.min(box.y0, y);
    box.x1 = Math.max(box.x1, x);
    box.y1 = Math.max(box.y1, y);
  }
  // a screw head needs three holes of its own at each edge
  const margin = mountsOf(doc.board).length ? 3 : 1,
    cols = Math.max(6, box.x1 - box.x0 + 1 + 2 * margin),
    rows = Math.max(6, box.y1 - box.y0 + 1 + 2 * margin);
  if (cols >= doc.board.cols && rows >= doc.board.rows) return null;
  const sx = cols >= doc.board.cols ? 0 : box.x0 - margin,
    sy = rows >= doc.board.rows ? 0 : box.y0 - margin,
    shift = ([x, y]) => [x - sx, y - sy],
    d = clone(doc);
  d.board = resized(d.board, Math.min(cols, doc.board.cols), Math.min(rows, doc.board.rows));
  for (const p of d.parts) {
    if (!p.onCase) [p.x, p.y] = shift([p.x, p.y]);
    else for (const pin of Object.keys(p.leads)) p.leads[pin] = shift(p.leads[pin]);
  }
  for (const t of d.routes.traces) t.cells = t.cells.map(shift);
  for (const w of d.routes.wires) {
    [w.a, w.b] = [shift(w.a), shift(w.b)];
    if (w.via) w.via = w.via.map(shift);
  }
  if (d.routes.cuts) d.routes.cuts = d.routes.cuts.map(c => ({ ...c, x: c.x - sx, y: c.y - sy }));
  if (d.notes) d.notes = d.notes.map(n => ({ ...n, x: n.x - sx, y: n.y - sy }));
  delete d.done;
  return d;
}

// The pins and body of a part in each quarter turn, relative to pin 1. A part on the case has only its pads, which
// stay where they are: they are given as they stand on the board, and there is no body.
function shapes(part, cat) {
  if (part.onCase) {
    const pads = { pins: pinHoles(part, cat).map(h => ({ x: h.x, y: h.y, id: h.id })), body: null };
    return [pads, pads, pads, pads];
  }
  return [0, 1, 2, 3].map(rot => {
    const at = { ...part, x: 0, y: 0, rot };
    const pins = pinHoles(at, cat).map(h => ({ x: h.x, y: h.y, id: h.id }));
    return { pins, body: bodyRect(at, cat), room: roomRect(at, cat) };
  });
}
const inside = (r, x, y) => !!r && x > r.x0 - 0.4 && x < r.x1 + 0.4 && y > r.y0 - 0.4 && y < r.y1 + 0.4;

// Everything about the circuit that does not change while parts move
function model(doc, cat) {
  const nm = netMap(doc),
    hand = keepManual(doc.routes),
    onHand = new Set(
      [...hand.traces.flatMap(t => t.cells), ...hand.wires.flatMap(w => [w.a, w.b])].map(q => key(...q)),
    ),
    cutHoles = new Set((hand.cuts || []).filter(c => !c.between).map(c => key(c.x, c.y)));
  const parts = doc.parts.map(p => ({
    shape: shapes(p, cat),
    held: !!p.fixed || !!p.onCase || pinHoles(p, cat).some(h => onHand.has(key(h.x, h.y))),
    nets: [],
  }));
  const where = new Map(); // pin id -> [part, pin]
  doc.parts.forEach((p, i) => pinHoles(p, cat).forEach((h, k) => where.set(h.id, [i, k])));
  const nets = doc.nets.map(n => n.pins.map(id => where.get(id)).filter(Boolean)).filter(n => n.length > 1);
  nets.forEach((n, k) => {
    for (const [i] of n) if (!parts[i].nets.includes(k)) parts[i].nets.push(k);
  });
  const netOf = parts.map((p, i) => p.shape[0].pins.map(q => nm.get(q.id) || '#' + i + '.' + q.id));
  // a supply pin of a chip and the capacitors on its rail belong close together
  const near = [];
  for (const [i, p] of doc.parts.entries()) {
    const def = cat.get(p.id);
    if (def.pins.length < 4) continue;
    for (const h of pinHoles(p, cat)) {
      const net = h.role === 'power' && nm.get(h.id);
      if (!net || !isSupply(net)) continue;
      const caps = doc.nets
        .find(n => n.name === net)
        .pins.map(id => where.get(id))
        .filter(w => w && /^cap-/.test(doc.parts[w[0]].id));
      if (caps.length) near.push({ pin: [i, where.get(h.id)[1]], caps });
    }
  }
  return { board: doc.board, strip: !!doc.board.strip, parts, nets, netOf, near, onHand, cutHoles };
}

// Where the parts are: { x, y, r } per part, and the pins and bodies that follow from it
const at = (m, s, i) => {
  const { x, y, r } = s[i],
    { pins, body, room = body } = m.parts[i].shape[r],
    moved = b => b && { x0: b.x0 + x, y0: b.y0 + y, x1: b.x1 + x, y1: b.y1 + y };
  return {
    pins: pins.map(p => [p.x + x, p.y + y]),
    body: moved(body),
    room: moved(m.tight ? body : room),
  };
};
// May part i be where `g` puts it, with the others where `geo` puts them?
function legal(m, geo, i, g) {
  const { cols, rows } = m.board,
    b = g.body;
  if (b.x0 < -0.51 || b.y0 < -0.51 || b.x1 > cols - 0.49 || b.y1 > rows - 0.49) return false;
  if (bodyMeetsScrew(m.board, b)) return false;
  for (const [x, y] of g.pins) {
    if (x < 0 || y < 0 || x >= cols || y >= rows || underScrew(m.board, x, y)) return false;
    if (m.onHand.has(key(x, y)) || m.cutHoles.has(key(x, y))) return false;
  }
  for (let j = 0; j < geo.length; j++) {
    if (j === i || !geo[j]) continue;
    const o = geo[j],
      r = g.room,
      c = o.room;
    // bodies that share no more than an edge are fine
    if (c && r && overlap(r, c)) return false;
    if (g.pins.some(([x, y]) => inside(c, x, y)) || o.pins.some(([x, y]) => inside(r, x, y))) return false;
    for (let a = 0; a < g.pins.length; a++)
      for (let k = 0; k < o.pins.length; k++) {
        const [x, y] = g.pins[a],
          [ox, oy] = o.pins[k];
        if (y !== oy) continue;
        if (x === ox) return false;
        // on a strip two pins side by side need a knife cut, which is better avoided
        if (m.strip && Math.abs(x - ox) === 1 && m.netOf[i][a] !== m.netOf[j][k]) return false;
      }
  }
  return true;
}

// A quick guess of the copper a layout needs, without routing it: a shortest tree per net, the size, and the capacitors.
function guess(m, geo) {
  let sum = 0;
  for (const net of m.nets) {
    const pts = net.map(([i, k]) => geo[i].pins[k]),
      dist = pts.map(() => 1e9),
      used = pts.map(() => false);
    dist[0] = 0;
    for (let round = 0; round < pts.length; round++) {
      let a = -1;
      for (let j = 0; j < pts.length; j++) if (!used[j] && (a < 0 || dist[j] < dist[a])) a = j;
      used[a] = true;
      sum += dist[a];
      for (let j = 0; j < pts.length; j++) {
        if (used[j]) continue;
        const dx = Math.abs(pts[a][0] - pts[j][0]),
          dy = Math.abs(pts[a][1] - pts[j][1]);
        // on a strip a row costs nothing to follow, and another row needs a jumper
        const d = m.strip ? (dy ? dy + 1 + dx * 2 : dx * 0.3) : dx + dy + (dx && dy ? 0.3 : 0);
        if (d < dist[j]) dist[j] = d;
      }
    }
  }
  return sum;
}
function extra(m, geo) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const g of geo) {
    if (!g.body) continue;
    x0 = Math.min(x0, g.body.x0);
    y0 = Math.min(y0, g.body.y0);
    x1 = Math.max(x1, g.body.x1);
    y1 = Math.max(y1, g.body.y1);
  }
  let s = (x1 - x0) * (y1 - y0) * 0.03 + (x1 - x0 + (y1 - y0)) * 0.1;
  for (const { pin, caps } of m.near) {
    const [x, y] = geo[pin[0]].pins[pin[1]],
      d = Math.min(...caps.map(([i, k]) => Math.hypot(geo[i].pins[k][0] - x, geo[i].pins[k][1] - y)));
    s += Math.max(0, d - 6) * 4;
  }
  return s;
}

// One change to try: returns [[part, {x, y, r}], ...] or null
function change(m, s, geo, free, rnd, reach) {
  const pick = list => list[Math.floor(rnd() * list.length)],
    jitter = n => Math.round((rnd() - 0.5) * 2 * n);
  const i = pick(free),
    p = s[i],
    kind = rnd();
  if (kind < 0.35) return [[i, { x: p.x + jitter(reach), y: p.y + jitter(reach), r: p.r }]];
  if (kind < 0.45) return [[i, { x: p.x + jitter(1), y: p.y + jitter(1), r: (p.r + 1 + jitter(1) + 4) % 4 }]];
  if (kind < 0.57 && free.length > 1) {
    const j = pick(free);
    if (j === i) return null;
    return [
      [i, { x: s[j].x, y: s[j].y, r: rnd() < 0.5 ? p.r : s[j].r }],
      [j, { x: p.x, y: p.y, r: rnd() < 0.5 ? s[j].r : p.r }],
    ];
  }
  // put one of its pins next to a pin it must join
  if (!m.parts[i].nets.length) return null;
  const net = m.nets[pick(m.parts[i].nets)],
    mine = pick(net.filter(([k]) => k === i)),
    others = net.filter(([k]) => k !== i);
  if (!others.length) return null;
  const [j, k] = pick(others),
    [tx, ty] = geo[j].pins[k],
    r = rnd() < 0.6 ? p.r : Math.floor(rnd() * 4),
    own = m.parts[i].shape[r].pins[mine[1]],
    by = m.strip
      ? [jitter(3), jitter(2)]
      : pick([
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [jitter(3), jitter(3)],
        ]);
  return [[i, { x: tx + by[0] - own.x, y: ty + by[1] - own.y, r }]];
}
// Makes the change if every moved part has room. Returns what undoes it, or null.
function apply(m, s, geo, moves) {
  const before = moves.map(([i]) => [i, s[i], geo[i]]);
  for (const [i] of moves) geo[i] = null;
  for (const [i, to] of moves) {
    s[i] = to;
    const g = at(m, s, i);
    if (!legal(m, geo, i, g)) {
      undo(s, geo, before);
      return null;
    }
    geo[i] = g;
  }
  return before;
}
function undo(s, geo, before) {
  for (const [i, p, g] of before) ((s[i] = p), (geo[i] = g));
}

// Parts that have no room where they are are moved to the nearest place that has. null when there is none.
function settle(m, s) {
  const geo = s.map(() => null);
  const order = s.map((_, i) => i).sort((a, b) => m.parts[b].held - m.parts[a].held);
  for (const i of order) {
    let g = at(m, s, i);
    if (m.parts[i].held || legal(m, geo, i, g)) {
      geo[i] = g;
      continue;
    }
    const from = s[i];
    let found = false;
    for (let d = 1; d < m.board.cols + m.board.rows && !found; d++)
      for (let dx = -d; dx <= d && !found; dx++)
        for (const dy of [d - Math.abs(dx), Math.abs(dx) - d])
          for (let turn = 0; turn < 4 && !found; turn++) {
            s[i] = { x: from.x + dx, y: from.y + dy, r: (from.r + turn) % 4 };
            g = at(m, s, i);
            if (legal(m, geo, i, g)) found = true;
          }
    if (!found) return null;
    geo[i] = g;
  }
  return geo;
}

const placedDoc = (doc, s) => {
  const d = clone(doc);
  d.parts.forEach((p, i) => p.onCase || Object.assign(p, { x: s[i].x, y: s[i].y, rot: s[i].r }));
  d.routes = keepManual(doc.routes);
  delete d.done;
  return d;
};

// The search, one bit of work at a time. Yields { done, total, best }, where best is what would be returned now,
// or null while nothing better is known. Returns { doc, before, after, improved }.
export function* optimiseSteps(doc, cat, { seed = 1, effort = 1 } = {}) {
  const rnd = mulberry32(seed),
    routed = lvs(doc, cat).ok ? doc : withRoutes(doc, route(doc, cat).routes),
    before = layoutStats(routed, cat),
    unchanged = { doc: clone(doc), before, after: before, improved: false };
  if (doc.board.bread || !doc.parts.length || doc.parts.some(p => !cat.get(p.id))) return unchanged;
  const start = doc.parts.map(p => (p.onCase ? { x: 0, y: 0, r: 0 } : { x: p.x, y: p.y, r: p.rot || 0 })),
    m = model(doc, cat),
    free = m.parts.flatMap((p, i) => (p.held ? [] : [i]));
  if (!free.length) return unchanged;
  // a board too full to keep clear of every drawing is still arranged by the bodies
  if (
    !settle(
      m,
      start.map(p => ({ ...p })),
    )
  )
    m.tight = true;
  const size = doc.parts.length;
  // few parts have few layouts worth trying, so the budget grows with their number
  const restarts = 6,
    rough = Math.round((1500 + 600 * Math.min(size, 30)) * effort),
    fine = Math.round(Math.min(750, 50 + 70 * size) * (m.strip ? 1.5 : 1) * effort),
    finalists = 3,
    total = restarts * rough + finalists * fine * 40;
  let done = 0;

  // 1. many quick searches on the guess
  const found = [];
  for (let n = 0; n < restarts; n++) {
    const s = start.map(p => ({ ...p })),
      geo = settle(m, s);
    if (!geo) return unchanged;
    const cost = () => guess(m, geo) + extra(m, geo);
    let cur = cost(),
      low = cur,
      best = s.map(p => ({ ...p })),
      heat = n ? 12 : 3;
    const cool = Math.pow(0.15 / heat, 1 / rough);
    for (let k = 0; k < rough; k++, heat *= cool) {
      if (!(k % 1000)) yield { done: done + k, total, best: null };
      const moves = change(m, s, geo, free, rnd, 1 + Math.round(heat / 2));
      const back = moves && apply(m, s, geo, moves);
      if (!back) continue;
      const c = cost();
      if (c <= cur || rnd() < Math.exp((cur - c) / heat)) {
        cur = c;
        if (c < low) ((low = c), (best = s.map(p => ({ ...p }))));
      } else undo(s, geo, back);
    }
    done += rough;
    found.push({ s: best, low });
  }

  // 2. the best of them, and the board as it is, refined with the real router
  const seen = new Map();
  const measure = (s, profile = 'balanced') => {
    const id = profile + s.map(p => `${p.x},${p.y},${p.r}`).join(';');
    let known = seen.get(id);
    if (!known) seen.set(id, (known = routeAt(s, profile)));
    return known;
  };
  const routeAt = (s, profile) => {
    const d = placedDoc(doc, s),
      r = route(d, cat, { profile });
    d.routes = r.routes;
    const geo = s.map((_, i) => at(m, s, i)),
      st = r.stats;
    const cost =
      st.bridges + st.wireLen + st.wires + st.cuts * 0.6 + r.failed.length * 200 + extra(m, geo) + st.traces * 0.01;
    return { d, cost, failed: r.failed.length };
  };
  const starts = found
    .sort((a, b) => a.low - b.low)
    .slice(0, finalists - 1)
    .map(f => f.s);
  starts.push(start.map(p => ({ ...p })));
  // better: fewer errors first, then fewer new warnings, then less wire and fewer jumpers, then less room
  const rank = (a, b) =>
    a.errors - b.errors ||
    a.open - b.open ||
    Math.max(0, a.warnings - before.warnings) - Math.max(0, b.warnings - before.warnings) ||
    a.wire + a.jumpers - (b.wire + b.jumpers) ||
    a.area - b.area;
  let best = null;
  const offer = d => {
    const after = layoutStats(d, cat);
    if (rank(after, best?.after || before) < 0) best = { doc: d, before, after, improved: true };
  };
  for (const s of starts) {
    const geo = settle(m, s);
    let cur = measure(s),
      low = cur,
      lowAt = s.map(p => ({ ...p })),
      heat = 2;
    const cool = Math.pow(0.1 / heat, 1 / fine);
    for (let k = 0; k < fine; k++, heat *= cool) {
      if (!(k % 8)) yield { done: done + k * 40, total, best };
      const moves = change(m, s, geo, free, rnd, 2);
      const back = moves && apply(m, s, geo, moves);
      if (!back) continue;
      const next = measure(s);
      if (next.cost <= cur.cost || rnd() < Math.exp((cur.cost - next.cost) / heat)) {
        cur = next;
        if (next.cost < low.cost) ((low = next), (lowAt = s.map(p => ({ ...p }))));
      } else undo(s, geo, back);
      if (k % 200 === 199) offer(low.d);
    }
    done += fine * 40;
    offer(low.d);
    // a route that avoids jumpers is sometimes shorter altogether
    if (!m.strip) offer(measure(lowAt, 'traces').d);
  }
  return best || unchanged;
}

export function optimise(doc, cat, opts) {
  const work = optimiseSteps(doc, cat, opts);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}
