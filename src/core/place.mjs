// Automatic placement, and the smallest stock board a circuit fits on.
import { stripPlace } from './strip.mjs';
import { breadPlace } from './breadlayout.mjs';
import { drc } from './checks.mjs';
import { clone, mulberry32 } from './util.mjs';
import { bodyRect, withRoutes } from './doc.mjs';
import { hpwl, layoutPenalty, stickingOut } from './layout.mjs';
import { resized } from './mounts.mjs';
import { aroundCase } from './leads.mjs';
import { route } from './route.mjs';

export function autoPlace(doc, cat, opts = {}) {
  return aroundCase(doc, cat, board => placeBoard(board, cat, opts));
}
function placeBoard(doc, cat, opts) {
  // parts that do not fit a breadboard stay where they are, and the checks say so
  if (doc.board.bread) return breadPlace(doc, cat, { seed: opts.seed }) || clone(doc);
  if (doc.board.strip) return stripPlace(doc, cat, { seed: opts.seed, iters: opts.iters });
  let best = null,
    bestE = 1e9;
  const seed0 = opts.seed ?? 7;
  for (let k = 0; k < 6; k++) {
    const d = autoPlace1(doc, cat, { ...opts, seed: seed0 + k * 101 });
    const e = drc(d, cat).filter(x => x.sev === 'error').length * 1000 + stickingOut(d, cat);
    if (e < bestE) {
      best = d;
      bestE = e;
    }
    if (!e) break;
  }
  return best;
}
function autoPlace1(doc, cat, { seed = 7, iters = 0, margin = 1 } = {}) {
  const d = clone(doc);
  d.routes = { traces: [], wires: [] };
  const rnd = mulberry32(seed);
  const order = d.parts
    .map((p, i) => i)
    .filter(i => !d.parts[i].fixed)
    .sort((a, b) => {
      const ra = bodyRect(d.parts[a], cat),
        rb = bodyRect(d.parts[b], cat);
      return (rb.x1 - rb.x0) * (rb.y1 - rb.y0) - (ra.x1 - ra.x0) * (ra.y1 - ra.y0);
    });
  let cx = margin,
    cy = margin,
    rowH = 0;
  for (const i of order) {
    const p = d.parts[i];
    p.rot = 0;
    const r = bodyRect(p, cat);
    const w = r.x1 - r.x0 + 1,
      h = r.y1 - r.y0 + 1;
    if (cx + w > d.board.cols - margin) {
      cx = margin;
      cy += rowH;
      rowH = 0;
    }
    p.x += Math.round(cx - r.x0);
    p.y += Math.round(cy - r.y0);
    cx += w;
    rowH = Math.max(rowH, h);
  }
  const n = iters || Math.min(30000, 600 * d.parts.length + 1500);
  const cost = x => hpwl(x, cat) + 6 * layoutPenalty(x, cat);
  let cur = cost(d),
    best = clone(d),
    bestC = cur,
    T = 6;
  const free = d.parts.flatMap((p, i) => (p.fixed ? [] : [i])),
    pick = () => free[Math.floor(rnd() * free.length)];
  for (let it = 0; it < n && d.parts.length > 1 && free.length; it++, T = Math.max(0.02, T * (1 - 4 / n))) {
    const i = pick(),
      p = d.parts[i],
      old = { x: p.x, y: p.y, rot: p.rot };
    let j = -1,
      oj;
    const mv = rnd();
    if (mv < 0.55) {
      p.x += Math.round((rnd() - 0.5) * 6);
      p.y += Math.round((rnd() - 0.5) * 6);
    } else if (mv < 0.7) p.rot = (p.rot + 1) % 4;
    else if (mv < 0.9) {
      j = pick();
      if (j === i) continue;
      const q = d.parts[j];
      oj = { x: q.x, y: q.y };
      [p.x, q.x] = [q.x, p.x];
      [p.y, q.y] = [q.y, p.y];
    } else {
      const k = d.nets[Math.floor(rnd() * d.nets.length)];
      if (k) {
        const o = d.parts.find(z => z.ref === k.pins[Math.floor(rnd() * k.pins.length)].split('.')[0]);
        if (o && o !== p) {
          p.x = o.x + Math.round((rnd() - 0.5) * 8);
          p.y = o.y + Math.round((rnd() - 0.5) * 8);
        }
      }
    }
    const c = cost(d);
    if (c <= cur || rnd() < Math.exp((cur - c) / T)) {
      cur = c;
      if (c < bestC) {
        bestC = c;
        best = clone(d);
      }
    } else {
      Object.assign(p, old);
      if (j >= 0) Object.assign(d.parts[j], oj);
    }
  }
  return best;
}
export function fitBoard(doc, cat, sizes) {
  sizes = sizes || [
    [20, 14],
    [24, 18],
    [30, 20],
    [36, 24],
    [40, 30],
    [50, 30],
    [60, 40],
    [74, 52],
    [90, 60],
  ];
  const rows = [];
  for (const [cols, r] of sizes) {
    const d = clone(doc);
    d.board = resized(d.board, cols, r);
    const placed = autoPlace(d, cat, { iters: 1500 });
    const rt = route(placed, cat, { profile: 'balanced' });
    // stripboard has shorts until the cuts are in, so the checks look at the routed board
    if (stickingOut(placed, cat) || drc(withRoutes(placed, rt.routes), cat).some(x => x.sev === 'error')) {
      rows.push({ cols, rows: r, fits: false });
      continue;
    }
    rows.push({
      cols,
      rows: r,
      fits: !rt.failed.length,
      wires: rt.stats.wires,
      bridges: rt.stats.bridges,
      doc: !rt.failed.length ? withRoutes(placed, rt.routes) : null,
    });
    if (!rt.failed.length) break;
  }
  return rows;
}
