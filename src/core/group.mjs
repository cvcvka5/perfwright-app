// Working on several parts at once: move, copy, and keep a group as a reusable block.
// A block is a small document of its own, with the parts moved to the top left.
import { shareMeasured } from './measured.mjs';
import { newDoc, nextRef, bodyRect, removePart, shifted, pinHoles } from './doc.mjs';
import { clone } from './util.mjs';
import { isGround, isSupply } from './names.mjs';
import { sharePinouts } from './pinout.mjs';
import { canGrow, resized } from './mounts.mjs';
import { fits } from './smart.mjs';

const shared = n => isGround(n) || isSupply(n); // nets a copy joins instead of duplicating

export function extract(doc, cat, refs) {
  const set = new Set(refs),
    parts = doc.parts.filter(p => set.has(p.ref));
  if (!parts.length) return null;
  const r = parts.map(p => bodyRect(p, cat)),
    x0 = Math.floor(Math.min(...r.map(b => b.x0), ...parts.map(p => p.x))),
    y0 = Math.floor(Math.min(...r.map(b => b.y0), ...parts.map(p => p.y)));
  const x1 = Math.max(...r.map(b => b.x1)),
    y1 = Math.max(...r.map(b => b.y1));
  const d = newDoc(
    Math.min(120, Math.max(6, Math.ceil(x1 - x0) + 1)),
    Math.min(80, Math.max(6, Math.ceil(y1 - y0) + 1)),
  );
  d.parts = clone(parts).map(p => {
    const q = shifted(p, -x0, -y0);
    if (q.for && !set.has(q.for)) delete q.for;
    return q;
  });
  d.nets = doc.nets
    .map(n => ({ name: n.name, pins: n.pins.filter(p => set.has(p.split('.')[0])) }))
    .filter(n => n.pins.length > 1 || (n.pins.length && shared(n.name)));
  const orders = Object.entries(doc.pinouts || {}).filter(([id]) => d.parts.some(p => p.id === id));
  if (orders.length) d.pinouts = Object.fromEntries(orders);
  const sizes = Object.entries(doc.measured || {}).filter(([id]) => d.parts.some(p => p.id === id));
  if (sizes.length) d.measured = Object.fromEntries(sizes);
  return d;
}

// Drops a block near (x, y), at the closest place where every part fits; the board grows when there is none.
// Rails join by name, other nets get names of their own. Returns { doc, refs, grown } or null.
export function insertBlock(doc, cat, block, x, y) {
  const both = sharePinouts(doc, block, cat);
  block = both.block;
  let base = clone(shareMeasured(both.doc, block)),
    grown = false;
  for (;;) {
    const at = nearest(base, cat, block, x, y);
    if (at) return { ...build(base, cat, block, at), grown };
    if (!canGrow(base.board)) return null;
    base.board = resized(base.board, Math.min(120, base.board.cols + 10), Math.min(80, base.board.rows + 6));
    grown = true;
  }
}
function nearest(doc, cat, block, x, y) {
  let best = null,
    dist = 1e9;
  const { cols, rows } = doc.board;
  for (let oy = -2; oy < rows; oy++)
    for (let ox = -2; ox < cols; ox++) {
      const far = Math.hypot(ox - x, oy - y);
      if (far >= dist) continue;
      const ok = block.parts.every(p => {
        const q = { ...shifted(p, ox, oy), ref: '?' },
          b = bodyRect(q, cat);
        return b.x0 > -0.6 && b.y0 > -0.6 && b.x1 < cols - 0.4 && b.y1 < rows - 0.4 && fits(doc, cat, q);
      });
      if (ok) {
        best = [ox, oy];
        dist = far;
      }
    }
  return best;
}
function build(doc, cat, block, [ox, oy]) {
  const d = clone(doc),
    names = new Map();
  for (const p of block.parts) {
    const ref = nextRef(d, cat, p.id);
    names.set(p.ref, ref);
    const copy = { ...shifted(clone(p), ox, oy), ref };
    delete copy.fixed; // a copy is new and free to be placed
    d.parts.push(copy);
  }
  for (const p of d.parts) if (p.for && [...names.values()].includes(p.ref)) p.for = names.get(p.for);
  for (const n of block.nets) {
    const pins = n.pins.map(q => {
        const [r, k] = q.split('.');
        return names.get(r) + '.' + k;
      }),
      same = shared(n.name) && d.nets.find(q => q.name.toUpperCase() === n.name.toUpperCase());
    if (same) {
      same.pins.push(...pins);
      continue;
    }
    let name = n.name;
    const stem = n.name.replace(/_\d+$/, '').slice(0, 34);
    for (let k = 2; d.nets.some(q => q.name === name); k++) name = `${stem}_${k}`;
    d.nets.push({ name, pins });
  }
  d.nets = d.nets.filter(n => n.pins.length > 1);
  return { doc: d, refs: [...names.values()] };
}
// moves all of them, or returns null when one would leave the board or land on another part
export function moveGroup(doc, cat, refs, dx, dy) {
  const d = clone(doc),
    set = new Set(refs);
  d.parts = d.parts.map(p => (set.has(p.ref) ? shifted(p, dx, dy) : p));
  const moved = d.parts.filter(p => set.has(p.ref));
  // those that move together keep their places to each other, so only the board and the others can be in the way
  const others = d.parts.filter(p => !set.has(p.ref));
  return moved.every(p => fits({ ...d, parts: [...others, p] }, cat, p)) ? d : null;
}
// Turns the parts a quarter clockwise as one piece, `turns` times. When they do not fit where they are, the
// nearest place within 20 holes is taken. Returns null if there is none, or a part sits on the case.
export function turnGroup(doc, cat, refs, turns = 1) {
  const set = new Set(refs),
    moving = doc.parts.filter(p => set.has(p.ref));
  if (!moving.length || moving.some(p => p.onCase)) return null;
  const mid = key => Math.round((Math.min(...moving.map(p => p[key])) + Math.max(...moving.map(p => p[key]))) / 2),
    cx = mid('x'),
    cy = mid('y');
  let turned = clone(moving);
  for (let i = 0; i < turns % 4; i++)
    turned = turned.map(p => ({ ...p, x: cx - (p.y - cy), y: cy + (p.x - cx), rot: ((p.rot || 0) + 1) % 4 }));
  const others = doc.parts.filter(p => !set.has(p.ref)),
    offsets = [];
  for (let dy = -20; dy <= 20; dy++) for (let dx = -20; dx <= 20; dx++) offsets.push([dx, dy]);
  offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [dx, dy] of offsets) {
    const placed = turned.map(p => shifted(p, dx, dy)),
      // Turned as one piece they keep their places to each other, so only the board and the others can be in
      // the way. Strips and breadboard rows run one way, so there they are checked against each other too.
      against = p => (doc.board.strip || doc.board.bread ? [...others, ...placed] : [...others, p]);
    if (placed.every(p => fits({ ...doc, parts: against(p) }, cat, p))) {
      const byRef = new Map(placed.map(p => [p.ref, p]));
      return { ...clone(doc), parts: doc.parts.map(p => byRef.get(p.ref) || clone(p)) };
    }
  }
  return null;
}
export const removeGroup = (doc, refs) => refs.reduce((d, r) => removePart(d, r), doc);
export const partsInside = (doc, cat, a, b) => {
  const x0 = Math.min(a[0], b[0]),
    x1 = Math.max(a[0], b[0]),
    y0 = Math.min(a[1], b[1]),
    y1 = Math.max(a[1], b[1]);
  return doc.parts
    .filter(p => {
      const r = bodyRect(p, cat);
      return r.x0 < x1 + 0.5 && r.x1 > x0 - 0.5 && r.y0 < y1 + 0.5 && r.y1 > y0 - 0.5;
    })
    .map(p => p.ref);
};
// locks them all; when every one is locked already, frees them
export function lockGroup(doc, refs) {
  const d = clone(doc),
    chosen = d.parts.filter(p => refs.includes(p.ref)),
    free = chosen.every(p => p.fixed);
  for (const p of chosen)
    if (free) delete p.fixed;
    else p.fixed = true;
  return d;
}
// Puts the parts on the column ('x') or row ('y') of the first one there. Returns null when two would
// collide, or a part sits on the case.
export function alignGroup(doc, cat, refs, axis) {
  const d = clone(doc),
    chosen = d.parts.filter(p => refs.includes(p.ref));
  if (chosen.some(p => p.onCase)) return null;
  // a turned part reaches back from pin 1, so the leftmost or topmost pin is what lines up
  const edges = chosen.map(p => Math.min(...pinHoles(p, cat).map(h => h[axis]))),
    at = Math.min(...edges);
  chosen.forEach((p, i) => (p[axis] += at - edges[i]));
  return chosen.every(p => fits({ ...d, parts: d.parts.filter(q => q !== p) }, cat, p)) ? d : null;
}
// Spaces three or more parts evenly by their leftmost ('x') or topmost ('y') pins; the outer two stay.
export function spreadGroup(doc, cat, refs, axis) {
  const d = clone(doc),
    edge = p => Math.min(...pinHoles(p, cat).map(h => h[axis])),
    chosen = d.parts.filter(p => refs.includes(p.ref));
  if (chosen.length < 3 || chosen.some(p => p.onCase)) return null;
  const from = chosen.map(p => [p, edge(p)]).sort((a, b) => a[1] - b[1]),
    step = (from.at(-1)[1] - from[0][1]) / (from.length - 1);
  from.forEach(([p, at], i) => (p[axis] += Math.round(from[0][1] + i * step) - at));
  return chosen.every(p => fits({ ...d, parts: d.parts.filter(q => q !== p) }, cat, p)) ? d : null;
}
