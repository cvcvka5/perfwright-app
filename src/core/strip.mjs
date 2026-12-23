// Stripboard: every row is one copper strip from left to right, broken where a track is cut.
// Joining needs jumpers between strips; separating needs a cut hole between two pins of the same row.
import { allPins, partDef, netMap, pinHoles, bodyRect } from './doc.mjs';
import { routeStats } from './copper.mjs';
import { clone, mulberry32 } from './util.mjs';
import { layoutPenalty } from './layout.mjs';
import { holesUnderScrews, mountsOf, resized, underScrew, wireMeetsScrew } from './mounts.mjs';

import { segments } from './copper.mjs';
import { key as at } from './util.mjs';
// unconnected pins must stay on their own piece too, so each counts as a net of its own
const ownNet = (nm, p) => nm.get(p.id) || '#' + p.id;

// pins that share copper although they should not: [{ a, b, y }]
export function stripShorts(doc, cat) {
  const nm = netMap(doc),
    pins = allPins(doc, cat),
    out = [];
  for (const s of segments(doc)) {
    const on = pins.filter(p => p.y === s.y && p.x >= s.x0 && p.x <= s.x1).sort((a, b) => a.x - b.x);
    for (let i = 1; i < on.length; i++)
      if (ownNet(nm, on[i - 1]) !== ownNet(nm, on[i])) out.push({ a: on[i - 1], b: on[i], y: s.y });
  }
  return out;
}

export function stripRoute(doc, cat) {
  const nm = netMap(doc),
    pins = allPins(doc, cat),
    hand = (doc.routes.cuts || []).filter(c => c.manual),
    wires = doc.routes.wires.filter(w => w.manual),
    traces = doc.routes.traces.filter(t => t.manual);
  const taken = new Set([
      ...holesUnderScrews(doc.board),
      ...pins.map(p => at(p.x, p.y)),
      ...wires.flatMap(w => [at(...w.a), at(...w.b)]),
    ]),
    cuts = [...hand],
    isCut = new Set([
      ...hand.filter(c => !c.between).map(c => at(c.x, c.y)),
      ...mountsOf(doc.board).map(c => at(...c)),
    ]),
    failed = new Set(),
    rows = new Map();
  for (const p of pins) (rows.get(p.y) || rows.set(p.y, []).get(p.y)).push(p);
  // 1. cuts: between neighbours on a row that must not touch, leaving each side room for a jumper
  for (const [y, list] of rows) {
    list.sort((a, b) => a.x - b.x);
    let room = list[0].x; // free holes to the left of the current pin on its own piece
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1],
        b = list[i],
        gap = b.x - a.x - 1;
      if (ownNet(nm, a) === ownNet(nm, b)) {
        room += gap;
        continue;
      }
      const free = [];
      let done = false;
      for (let x = a.x + 1; x < b.x; x++) {
        if (isCut.has(at(x, y))) done = true;
        else if (!taken.has(at(x, y))) free.push(x);
      }
      if (hand.some(c => c.between && c.y === y && c.x >= a.x && c.x < b.x)) {
        room = gap;
        continue;
      }
      if (done) {
        room = 0;
        for (let x = b.x - 1; x > a.x && !isCut.has(at(x, y)); x--) room++;
        continue;
      }
      // no hole to spare: cut the copper between the two instead
      if (!free.length) {
        cuts.push({ x: a.x, y, between: true });
        room = gap;
        continue;
      }
      const nextGap = i + 1 < list.length ? list[i + 1].x - b.x - 1 : doc.board.cols - 1 - b.x,
        needsLeft = nm.has(a.id) && !room,
        needsRight = nm.has(b.id) && nextGap < 2;
      const x = needsLeft && !needsRight ? free.at(-1) : needsRight && !needsLeft ? free[0] : free[free.length >> 1];
      cuts.push({ x, y });
      isCut.add(at(x, y));
      room = b.x - x - 1;
    }
  }
  // 2. jumpers: join the pieces of each net, shortest first; nets with the least room choose first
  const board = { ...doc, routes: { traces, wires, cuts } },
    segs = segments(board, isCut),
    byRow = new Map();
  for (const s of segs) (byRow.get(s.y) || byRow.set(s.y, []).get(s.y)).push(s);
  const segAt = (x, y) => byRow.get(y)?.find(s => x >= s.x0 && x <= s.x1),
    holes = s => {
      const out = [];
      for (let x = s.x0; x <= s.x1; x++) if (!taken.has(at(x, s.y))) out.push(x);
      return out;
    };
  const jobs = doc.nets
    .filter(n => n.pins.length > 1)
    .map(n => {
      const on = new Set(
        pins
          .filter(p => nm.get(p.id) === n.name)
          .map(p => segAt(p.x, p.y))
          .filter(Boolean),
      );
      return { n, on: [...on], room: Math.min(...[...on].map(s => holes(s).length)) };
    })
    .filter(j => j.on.length > 1)
    .sort((a, b) => a.room - b.room || a.on.length - b.on.length || a.n.name.localeCompare(b.n.name));
  for (const { n, on } of jobs) {
    const groups = on.map(s => new Set([s])),
      merge = (a, b) => {
        const p = groups.find(g => g.has(a)),
          q = groups.find(g => g.has(b));
        if (p && q && p !== q) {
          for (const s of q) p.add(s);
          groups.splice(groups.indexOf(q), 1);
        }
      };
    for (const w of wires)
      if (w.manual) {
        const a = segAt(...w.a),
          b = segAt(...w.b);
        if (a && b) merge(a, b);
      }
    while (groups.length > 1) {
      let best = null;
      const first = groups[0];
      for (const g of groups.slice(1))
        for (const a of first)
          for (const b of g) {
            const ha = holes(a),
              hb = holes(b);
            let j = 0;
            for (const xa of ha) {
              while (j + 1 < hb.length && Math.abs(hb[j + 1] - xa) <= Math.abs(hb[j] - xa)) j++;
              if (!hb.length) break;
              const dx = Math.abs(hb[j] - xa),
                cost = Math.abs(a.y - b.y) + dx * 1.5 + (dx ? 1 : 0);
              if ((!best || cost < best.cost) && !wireMeetsScrew(doc.board, [xa, a.y], [hb[j], b.y]))
                best = { cost, a: [xa, a.y], b: [hb[j], b.y], from: a, to: b };
            }
          }
      if (!best) {
        failed.add(n.name);
        break;
      }
      wires.push({ net: n.name, a: best.a, b: best.b });
      taken.add(at(...best.a));
      taken.add(at(...best.b));
      merge(best.from, best.to);
    }
  }
  const routes = { traces, wires, cuts };
  return { routes, failed: [...failed], stats: routeStats(routes, [...failed]) };
}

// quarter turns that keep the pins of a part off each other's strips; the best one closest to `rot`
export function stripRot(def, rot = 0) {
  const cost = r => {
    const p = pinHoles({ ref: '?', id: def.id, x: 0, y: 0, rot: r }, { get: () => def });
    let c = 0;
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++) if (p[i].y === p[j].y) c += Math.abs(p[i].x - p[j].x) === 1 ? 100 : 1;
    return c;
  };
  return [0, 1, 2, 3].map(k => (rot + k) % 4).reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

// simulated annealing on the real result: how many jumpers, cuts and failures a layout gives
export function stripPlace(doc, cat, { seed = 7, iters = 0 } = {}) {
  const d = clone(doc),
    rnd = mulberry32(seed),
    n = d.parts.length;
  d.routes = { traces: [], wires: [], cuts: [] };
  let cx = 1,
    cy = 1,
    high = 0;
  const free = d.parts.filter(p => !p.fixed),
    pick = () => free[Math.floor(rnd() * free.length)];
  for (const p of [...free].sort((a, b) => cat.get(b.id).pins.length - cat.get(a.id).pins.length)) {
    p.rot = stripRot(partDef(p, cat));
    p.x = p.y = 0;
    const r = bodyRect(p, cat),
      h = pinHoles(p, cat),
      x0 = Math.min(r.x0, ...h.map(q => q.x)),
      y0 = Math.min(r.y0, ...h.map(q => q.y)),
      w = Math.max(r.x1, ...h.map(q => q.x)) - x0,
      t = Math.max(r.y1, ...h.map(q => q.y)) - y0;
    if (cx + w + 1 > d.board.cols && cx > 1) {
      cx = 1;
      cy += high;
      high = 0;
    }
    p.x = Math.ceil(cx - x0);
    p.y = Math.ceil(cy - y0);
    cx += Math.ceil(w) + 2;
    high = Math.max(high, Math.ceil(t) + 1);
  }
  // decoupling capacitors want to sit beside a supply pin of a chip; everything else just wants to be close
  const nm = netMap(d),
    isPower = new Set(
      d.parts
        .filter(p => cat.get(p.id).pins.length > 3)
        .flatMap(p =>
          cat
            .get(p.id)
            .pins.filter(q => q.role === 'power')
            .map(q => p.ref + '.' + q.n),
        ),
    );
  const caps = d.parts
    .filter(p => /^cap-(disc|mlcc)/.test(p.id))
    .map(p => {
      const leg = [1, 2]
        .map(k => p.ref + '.' + k)
        .find(id => d.nets.some(q => q.name === nm.get(id) && q.pins.some(x => isPower.has(x))));
      return leg && { leg, to: d.nets.find(q => q.name === nm.get(leg)).pins.filter(x => isPower.has(x)) };
    })
    .filter(Boolean);
  const reach = () => {
    const at = new Map(allPins(d, cat).map(p => [p.id, p]));
    let s = 0;
    for (const c of caps) {
      const a = at.get(c.leg),
        far = Math.min(
          ...c.to.map(id => {
            const b = at.get(id);
            return Math.hypot(a.x - b.x, a.y - b.y);
          }),
        );
      s += Math.max(0, far - 5) * 3;
    }
    for (const n of d.nets) {
      const xs = n.pins.map(p => at.get(p)).filter(Boolean);
      if (xs.length > 1) s += (Math.max(...xs.map(p => p.x)) - Math.min(...xs.map(p => p.x))) * 0.12;
    }
    return s;
  };
  const cost = () => {
    const r = stripRoute(d, cat);
    return (
      reach() +
      r.failed.length * 40 +
      r.stats.wires * 4 +
      r.stats.wireLen * 0.35 +
      r.routes.cuts.length * 0.6 +
      r.routes.cuts.filter(c => c.between).length * 3 +
      8 * layoutPenalty(d, cat)
    );
  };
  let cur = cost(),
    best = clone(d),
    low = cur,
    T = 8;
  const steps = iters || Math.max(500, Math.min(5000, Math.round(30000 / Math.max(4, n))));
  for (let k = 0; k < steps && n > 1 && free.length; k++, T = Math.max(0.05, T * (1 - 4 / steps))) {
    const p = pick(),
      old = { x: p.x, y: p.y, rot: p.rot },
      move = rnd();
    let q = null,
      oq;
    if (move < 0.6) {
      p.x += Math.round((rnd() - 0.5) * 8);
      p.y += Math.round((rnd() - 0.5) * 8);
    } else if (move < 0.75) p.rot = (p.rot + 2) % 4;
    else if (move < 0.9) {
      q = pick();
      oq = { x: q.x, y: q.y };
      [p.x, q.x] = [q.x, p.x];
      [p.y, q.y] = [q.y, p.y];
    } else {
      const net = d.nets[Math.floor(rnd() * d.nets.length)],
        o = net && d.parts.find(z => z.ref === net.pins[Math.floor(rnd() * net.pins.length)].split('.')[0]);
      if (o && o !== p) {
        p.x = o.x + Math.round((rnd() - 0.5) * 8);
        p.y = o.y + Math.round((rnd() - 0.5) * 4);
      }
    }
    const c = cost();
    if (c <= cur || rnd() < Math.exp((cur - c) / T)) {
      cur = c;
      if (c < low) {
        low = c;
        best = clone(d);
      }
    } else {
      Object.assign(p, old);
      if (q) {
        Object.assign(q, oq);
        if (q === p) Object.assign(p, old);
      }
    }
  }
  best.routes = { traces: [], wires: [], cuts: [] };
  return best;
}

// Turns a board into stripboard or back. The parts are arranged again, because the rules are different.
export function toStrip(doc, on, cat, { autoPlace, route }) {
  const d = clone(doc);
  d.done = undefined;
  delete d.done;
  if (on) d.board.strip = true;
  else delete d.board.strip;
  d.routes = { traces: [], wires: [] };
  let best = null;
  for (let grow = 0; grow < 4; grow++) {
    if (grow) {
      d.board = resized(d.board, Math.min(120, d.board.cols + 8), Math.min(80, d.board.rows + 5));
    }
    const placed = on ? autoPlace(d, cat) : clone(d),
      r = route(placed, cat);
    placed.routes = r.routes;
    if (!best || r.failed.length < best.failed.length) best = { doc: placed, failed: r.failed };
    if (!r.failed.length) break;
  }
  return best;
}
// a hand cut: adds one, or removes the one that is there. `between` is a knife cut to the right of the hole.
export function toggleCut(doc, cat, x, y, between = false) {
  // a click in the margin beside the board must not add a cut that the build steps would list
  if (x < 0 || y < 0 || x >= doc.board.cols || y >= doc.board.rows) return null;
  const drilled = () => allPins(doc, cat).some(p => p.x === x && p.y === y) || underScrew(doc.board, x, y);
  if (between ? x === doc.board.cols - 1 : drilled()) return null;
  const d = clone(doc),
    cuts = d.routes.cuts || [];
  const i = cuts.findIndex(c => c.x === x && c.y === y && !!c.between === between);
  d.routes.cuts =
    i < 0 ? [...cuts, { x, y, ...(between ? { between } : {}), manual: true }] : cuts.filter((_, k) => k !== i);
  return d;
}
