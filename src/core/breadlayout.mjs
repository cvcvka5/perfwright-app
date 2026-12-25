// Places parts on a breadboard and joins their nets with jumper wires.
import { allPins, bodyRect, keepManual, netMap, pinHoles } from './doc.mjs';
import { BREAD, RAILS, covers, groupOf, holeExists, isRail } from './breadboard.mjs';
import { routeStats } from './copper.mjs';
import { REACH, supplyPin } from './decoupling.mjs';
import { isGround, isSupply, railVolts } from './names.mjs';
import { roomRect } from './art.mjs';
import { clone, key, mulberry32 } from './util.mjs';

// The rail a net goes by: ground the upper - rail, the first supply the upper + rail, the second the lower one.
export function railsOf(nets) {
  const rails = new Map(),
    plus = [...RAILS.plus];
  for (const n of nets) {
    if (isGround(n.name)) {
      if (![...rails.values()].includes(RAILS.minus[0])) rails.set(n.name, RAILS.minus[0]);
    } else if (isSupply(n.name) && !n.name.startsWith('-') && railVolts(n.name) !== 0 && plus.length)
      rails.set(n.name, plus.shift());
  }
  return rails;
}

export function breadRoute(doc, cat) {
  const nm = netMap(doc),
    pins = allPins(doc, cat),
    hand = keepManual(doc.routes),
    wires = [...hand.wires],
    traces = hand.traces,
    failed = [],
    bodies = doc.parts.filter(p => !p.onCase).map(p => bodyRect(p, cat)),
    taken = new Set([...pins.map(p => key(p.x, p.y)), ...wires.flatMap(w => [key(...w.a), key(...w.b)])]),
    rails = railsOf(doc.nets);
  // what jumpers laid by hand already join
  const join = new Map(),
    head = g => (join.has(g) ? head(join.get(g)) : g),
    unite = (a, b) => head(a) !== head(b) && join.set(head(a), head(b));
  for (const w of hand.wires) if (groupOf(...w.a) && groupOf(...w.b)) unite(groupOf(...w.a), groupOf(...w.b));
  const open = new Map(); // group -> its free holes
  const freeIn = group => {
    let list = open.get(group);
    if (!list) {
      const holes = [],
        rail = group[0] === 'r',
        from = group[0] === 't' ? 3 : 10;
      if (rail) for (let x = 0; x < doc.board.cols; x++) holes.push([x, +group.slice(1)]);
      else for (let k = 0; k < 5; k++) holes.push([+group.slice(1), from + k]);
      open.set(group, (list = holes.filter(([x, y]) => !bodies.some(b => covers(b, x, y)))));
    }
    return list.filter(q => !taken.has(key(...q)));
  };
  const span = net => {
    const xs = pins.filter(p => nm.get(p.id) === net).map(p => p.x);
    return Math.max(...xs) - Math.min(...xs);
  };
  const order = doc.nets
    .filter(n => n.pins.length > 1)
    .sort((a, b) => span(a.name) - span(b.name) || a.name.localeCompare(b.name));
  for (const n of order) {
    const on = [...new Set(pins.filter(p => nm.get(p.id) === n.name).map(p => groupOf(p.x, p.y)))].filter(Boolean);
    if (new Set(on.map(head)).size < 2) continue;
    const terminals = rails.has(n.name) ? ['r' + rails.get(n.name), ...on] : on;
    const connected = new Set([terminals[0]]);
    const members = () => {
      const heads = new Set([...connected].map(head));
      for (const g of terminals) if (heads.has(head(g))) connected.add(g);
      return heads;
    };
    for (;;) {
      const heads = members(),
        rest = terminals.filter(g => !heads.has(head(g)));
      if (!rest.length) break;
      let best = null;
      for (const g of connected)
        for (const a of freeIn(g))
          for (const h of rest)
            for (const b of freeIn(h)) {
              const dx = Math.abs(a[0] - b[0]),
                dy = Math.abs(a[1] - b[1]),
                cost = dx + dy + (dx && dy ? 0.5 : 0);
              if (!best || cost < best.cost) best = { cost, a, b, g, h };
            }
      if (!best) {
        failed.push(n.name);
        break;
      }
      wires.push({ net: n.name, a: best.a, b: best.b });
      taken.add(key(...best.a));
      taken.add(key(...best.b));
      unite(best.g, best.h);
      connected.add(best.h);
    }
  }
  const routes = { traces, wires };
  return { routes, failed, stats: routeStats(routes, failed) };
}

// The legs and body of a part in each quarter turn, relative to pin 1
const shapes = (part, cat, rect = roomRect) =>
  [0, 1, 2, 3].map(rot => {
    const at = { ...part, x: 0, y: 0, rot };
    // all of the part as it is drawn, so nothing is laid out under it, where there is room for that
    return { rot, pins: pinHoles(at, cat), body: rect(at, cat) };
  });
const moved = (shape, x, y) => ({
  rot: shape.rot,
  x,
  y,
  pins: shape.pins.map(p => ({ id: p.id, x: p.x + x, y: p.y + y })),
  body: { x0: shape.body.x0 + x, y0: shape.body.y0 + y, x1: shape.body.x1 + x, y1: shape.body.y1 + y },
});
// every place on an empty board where all legs have a hole
function seats(part, cat, board, rect) {
  const out = [];
  for (const shape of shapes(part, cat, rect))
    for (let y = -20; y < BREAD.rows + 20; y++) {
      if (!shape.pins.every(p => holeExists(board, p.x - Math.min(...shape.pins.map(q => q.x)), p.y + y))) continue;
      for (let x = -40; x < board.cols + 40; x++)
        if (shape.pins.every(p => !isRail(p.y + y) && holeExists(board, p.x + x, p.y + y)))
          out.push(moved(shape, x, y));
    }
  return out;
}
// legs of different nets must not share a row of five
function apart(seat, own) {
  const used = new Map();
  for (const p of seat.pins) {
    const g = groupOf(p.x, p.y);
    if (used.has(g) && used.get(g) !== own(p.id)) return false;
    used.set(g, own(p.id));
  }
  return true;
}
// Why a part cannot go on a breadboard at all, in words, or '' when it can
export function breadProblem(part, cat, doc) {
  if (part.onCase) return ''; // only its leads plug in
  const nm = netMap(doc),
    own = id => nm.get(id) || id,
    any = seats(part, cat, { cols: BREAD.sizes[1] });
  if (!any.length) return 'its legs do not reach the holes, or it is too large';
  return any.some(seat => apart(seat, own)) ? '' : 'two of its legs would always share a row of five, which joins them';
}

// One try: the parts in this order, each in its best free seat. Returns { seats } or { stuck: part index }.
function lay(order, doc, cat, choices, held) {
  const nm = netMap(doc),
    own = id => nm.get(id) || id,
    rails = railsOf(doc.nets),
    size = new Map(doc.nets.map(n => [n.name, n.pins.length])),
    seated = new Map(held),
    wired = keepManual(doc.routes).wires.flatMap(w => [w.a, w.b]),
    supplies = new Set(doc.parts.map(p => supplyPin(p, cat)).filter(Boolean));
  // how far a capacitor in this seat is beyond reach of the chip supply pins it could serve
  const beyond = (seat, i) => {
    if (!/^cap-/.test(doc.parts[i].id)) return 0;
    const chips = [...seated.values()].flatMap(s => s.pins).filter(q => supplies.has(q.id));
    const ways = seat.pins.flatMap(p =>
      chips.filter(q => nm.get(q.id) === nm.get(p.id)).map(q => Math.hypot(p.x - q.x, p.y - q.y)),
    );
    return ways.length ? Math.max(0, Math.min(...ways) - REACH) : 0;
  };
  const fits = seat => {
    for (const other of seated.values()) {
      const a = seat.body,
        b = other.body;
      if (a.x0 < b.x1 - 0.05 && b.x0 < a.x1 - 0.05 && a.y0 < b.y1 - 0.05 && b.y0 < a.y1 - 0.05) return false;
      if (seat.pins.some(p => covers(b, p.x, p.y)) || other.pins.some(p => covers(a, p.x, p.y))) return false;
      for (const p of seat.pins)
        for (const q of other.pins)
          if ((p.x === q.x && p.y === q.y) || (groupOf(p.x, p.y) === groupOf(q.x, q.y) && own(p.id) !== own(q.id)))
            return false;
    }
    return !wired.some(([x, y]) => covers(seat.body, x, y));
  };
  // free holes left in the rows of five that still need a jumper
  const room = seat => {
    const all = [...seated.values(), seat],
      pins = all.flatMap(s => s.pins),
      need = new Map();
    for (const p of pins) {
      const net = nm.get(p.id);
      if (!net) continue;
      const g = groupOf(p.x, p.y);
      if (pins.filter(q => nm.get(q.id) === net && groupOf(q.x, q.y) === g).length < size.get(net)) need.set(g, p);
    }
    let tight = 0;
    for (const [, p] of need) {
      const from = p.y < 8 ? 3 : 10;
      let free = 0;
      for (let y = from; y < from + 5; y++)
        if (!pins.some(q => q.x === p.x && q.y === y) && !all.some(s => covers(s.body, p.x, y))) free++;
      if (!free) return null;
      if (free < 2) tight++;
    }
    return tight;
  };
  const price = seat => {
    let cost = 0;
    const others = [...seated.values()].flatMap(s => s.pins);
    for (const p of seat.pins) {
      const net = nm.get(p.id);
      if (!net) continue;
      if (rails.has(net)) {
        cost += Math.abs(p.y - rails.get(net)) * 0.6;
        continue;
      }
      const mates = others.filter(q => nm.get(q.id) === net);
      if (mates.length)
        cost += Math.min(
          ...mates.map(q => (groupOf(p.x, p.y) === groupOf(q.x, q.y) ? -1 : Math.abs(p.x - q.x) + Math.abs(p.y - q.y))),
        );
    }
    // towards the left, with a column to spare between neighbours
    cost += seat.body.x1 * 0.25 + Math.max(0, -seat.body.y0) + Math.max(0, seat.body.y1 - BREAD.rows);
    for (const other of seated.values())
      if (seat.body.x0 < other.body.x1 + 0.6 && other.body.x0 < seat.body.x1 + 0.6) {
        const a = seat.body,
          b = other.body;
        if (a.y0 < b.y1 + 0.6 && b.y0 < a.y1 + 0.6) cost += 1.5;
      }
    return cost;
  };
  for (const i of order) {
    if (seated.has(i)) continue;
    let best = null,
      low = Infinity;
    for (const seat of choices[i]) {
      if (!fits(seat)) continue;
      const far = beyond(seat, i),
        cost = price(seat) + (far && 10 + far);
      if (cost >= low) continue;
      const tight = room(seat);
      if (tight === null || cost + tight * 2 >= low) continue;
      best = seat;
      low = cost + tight * 2;
    }
    if (!best) return { stuck: i };
    seated.set(i, best);
  }
  return { seats: seated };
}

// Auto-place on a breadboard. The long board is taken when the short one has no room.
// Returns the placed document, or null when the parts do not fit.
export function breadPlace(doc, cat, opts = {}) {
  return layOut(doc, cat, opts, roomRect) ?? layOut(doc, cat, opts, bodyRect);
}
function layOut(doc, cat, { seed = 7, tries = 8 }, rect) {
  const sizes = BREAD.sizes.filter(cols => cols >= doc.board.cols);
  const nm = netMap(doc),
    own = id => nm.get(id) || id;
  for (const cols of sizes) {
    const d = clone(doc);
    d.board.cols = cols;
    d.routes = keepManual(doc.routes);
    const rnd = mulberry32(seed),
      held = new Map(),
      choices = d.parts.map((p, i) => {
        if (p.onCase) {
          // no body on the board, and its leads stay where they are
          const none = { x0: -99, y0: -99, x1: -99, y1: -99 };
          held.set(i, { rot: p.rot || 0, x: p.x, y: p.y, pins: pinHoles(p, cat), body: none });
        } else if (p.fixed) {
          const seat = moved(shapes(p, cat, rect)[p.rot || 0], p.x, p.y);
          if (seat.pins.every(q => holeExists(d.board, q.x, q.y))) held.set(i, seat);
        }
        return held.has(i) ? [] : seats(p, cat, d.board, rect).filter(seat => apart(seat, own));
      });
    // the large parts first, then the capacitors that have to sit by a chip, then the rest
    const supplied = new Set(d.parts.map(p => nm.get(supplyPin(p, cat))).filter(Boolean)),
      decouples = p => /^cap-/.test(p.id) && pinHoles(p, cat).some(q => supplied.has(nm.get(q.id)));
    const weight = i => pinHoles(d.parts[i], cat).length + (decouples(d.parts[i]) ? 0.5 : 0);
    const first = d.parts.map((_, i) => i).sort((a, b) => weight(b) - weight(a) || a - b);
    let order = first,
      best = null;
    for (let n = 0; n < tries; n++) {
      const made = lay(order, d, cat, choices, held);
      if (made.seats) {
        const next = clone(d);
        for (const [i, seat] of made.seats) Object.assign(next.parts[i], { x: seat.x, y: seat.y, rot: seat.rot });
        const r = breadRoute(next, cat),
          score = r.failed.length * 1000 + r.stats.wireLen + r.stats.wires;
        if (!best || score < best.score) best = { score, doc: next, failed: r.failed.length };
        order = [...first];
        for (let k = 0; k < 2 && order.length > 1; k++) {
          // nothing to swap on an empty board
          const a = Math.floor(rnd() * order.length),
            b = Math.floor(rnd() * order.length);
          [order[a], order[b]] = [order[b], order[a]];
        }
      } else order = [made.stuck, ...order.filter(i => i !== made.stuck)];
    }
    if (best && (!best.failed || cols === sizes.at(-1))) return best.doc;
  }
  return null;
}
