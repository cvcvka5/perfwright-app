// The solderless breadboard: which holes there are, which the board joins, their names, and what goes wrong on it.
import { allPins, bodyRect, netMap, pinHoles } from './doc.mjs';
import { key } from './util.mjs';

// Rows from the top: + rail, - rail, a gap, a to e, the middle gap, f to j, a gap, + rail, - rail.
// Two rows of the grid are left for the middle gap, so a narrow DIP sits across it with its legs in e and f.
export const BREAD = { rows: 18, sizes: [30, 63] };
export const RAILS = { plus: [0, 16], minus: [1, 17] };
const RAIL_NAMES = { 0: '+ rail', 1: '- rail', 16: 'lower + rail', 17: 'lower - rail' };
const TOP = 3, // row a
  BOTTOM = 10; // row f
export const isRail = y => y in RAIL_NAMES;
const stripOf = y => (y >= TOP && y < TOP + 5 ? 'top' : y >= BOTTOM && y < BOTTOM + 5 ? 'bottom' : null);
export const holeExists = ({ cols }, x, y) => x >= 0 && x < cols && (isRail(y) || !!stripOf(y));
// the letter of a row of five, or the sign of a rail
export const rowName = y =>
  isRail(y) ? RAIL_NAMES[y] : stripOf(y) ? 'abcdefghij'[y - TOP - (y >= BOTTOM ? 2 : 0)] : '';
// as printed on the board: "e12", or "- rail 5". Columns count from 1.
export const holeName = (x, y) => (isRail(y) ? `${RAIL_NAMES[y]} ${x + 1}` : rowName(y) + (x + 1));
// holes with the same group are joined inside the board; null where there is no hole
export const groupOf = (x, y) => (isRail(y) ? 'r' + y : stripOf(y) ? stripOf(y)[0] + x : null);
export const breadSize = cols => (cols <= BREAD.sizes[0] ? BREAD.sizes[0] : BREAD.sizes[1]);

// the copper inside the board: [{ cells: [[x, y]] }]
export function breadStrips({ cols }) {
  const out = [];
  const rail = y => ({ cells: Array.from({ length: cols }, (_, x) => [x, y]) });
  for (const y of [...RAILS.plus, ...RAILS.minus]) out.push(rail(y));
  for (let x = 0; x < cols; x++)
    for (const from of [TOP, BOTTOM]) out.push({ cells: [0, 1, 2, 3, 4].map(k => [x, from + k]) });
  return out;
}

// a body covers the holes it lies over, so no jumper can be plugged in there
export const covers = (body, x, y) => x > body.x0 - 0.4 && x < body.x1 + 0.4 && y > body.y0 - 0.4 && y < body.y1 + 0.4;

// the quarter turn closest to `rot` in which no two legs of the part share a row of five, as stripRot does for strips
export function breadRot(def, rot = 0) {
  const only = { get: () => def },
    board = { cols: BREAD.sizes[1] };
  const sits = r => {
    const pins = pinHoles({ ref: '?', id: def.id, x: 30, y: 0, rot: r }, only);
    return Array.from({ length: 41 }, (_, i) => i - 20).some(dy => {
      if (!pins.every(p => !isRail(p.y + dy) && holeExists(board, p.x, p.y + dy))) return false;
      return new Set(pins.map(p => groupOf(p.x, p.y + dy))).size === pins.length;
    });
  };
  return [0, 1, 2, 3].map(k => (rot + k) % 4).find(sits) ?? rot;
}
// May this part go here? Its legs need holes, and no leg may share a row of five with another net's leg.
export function breadFits(doc, cat, part) {
  const nm = netMap(doc),
    own = id => nm.get(id) || id,
    used = new Map();
  for (const p of allPins({ parts: doc.parts.filter(q => q.ref !== part.ref) }, cat))
    used.set(groupOf(p.x, p.y), own(p.id));
  const holes = new Set(allPins({ parts: doc.parts.filter(q => q.ref !== part.ref) }, cat).map(p => key(p.x, p.y)));
  for (const p of pinHoles(part, cat)) {
    if (holes.has(key(p.x, p.y))) return false;
    holes.add(key(p.x, p.y));
    const group = !isRail(p.y) && holeExists(doc.board, p.x, p.y) && groupOf(p.x, p.y);
    if (!group || (used.has(group) && used.get(group) !== own(p.id))) return false;
    used.set(group, own(p.id));
  }
  return true;
}

// What the board rules say on top of the usual ones, as [severity, code, message, refs]
export function breadFindings(doc, cat) {
  const out = [],
    nm = netMap(doc),
    pins = allPins(doc, cat),
    taken = new Map();
  for (const p of pins) {
    const inside = p.x >= 0 && p.y >= 0 && p.x < doc.board.cols && p.y < doc.board.rows;
    if (inside && !holeExists(doc.board, p.x, p.y))
      out.push(['error', 'no-hole', `${p.id} sits where the breadboard has no hole`, [p.ref]]);
    taken.set(key(p.x, p.y), p.id);
  }
  if (doc.routes.traces.length)
    out.push(['error', 'solder-on-breadboard', 'a breadboard takes jumper wires only; remove the solder traces', []]);
  const bodies = doc.parts.map(p => ({ ref: p.ref, body: bodyRect(p, cat) }));
  for (const w of doc.routes.wires)
    for (const [x, y] of [w.a, w.b]) {
      if (!holeExists(doc.board, x, y)) {
        out.push(['error', 'no-hole', `a jumper ends at (${x},${y}), where the breadboard has no hole`, []]);
        continue;
      }
      const at = holeName(x, y),
        other = taken.get(key(x, y));
      if (other) out.push(['error', 'hole-taken', `a jumper and ${other} both need hole ${at}`, []]);
      taken.set(key(x, y), 'another jumper');
      const over = bodies.find(b => covers(b.body, x, y));
      if (over && !other)
        out.push(['warning', 'wire-under-part', `the jumper at ${at} lies under ${over.ref}`, [over.ref]]);
    }
  // legs that share a row of five are joined, so both must be meant to be
  const rows = new Map();
  for (const p of pins) {
    const g = groupOf(p.x, p.y);
    if (g) (rows.get(g) || rows.set(g, []).get(g)).push(p);
  }
  for (const on of rows.values()) {
    const loose = on.find(p => !nm.has(p.id)),
      mate = loose && on.find(p => p.id !== loose.id);
    if (mate)
      out.push([
        'error',
        'bread-short',
        `${loose.id} and ${mate.id} share a row of five, which joins them; move one part`,
        [loose.ref, mate.ref],
      ]);
  }
  return out;
}
