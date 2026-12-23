// Mounting holes: where screws go, the room their heads need, and moving them along when the board changes size.
import { PITCH, allPins, bodyRect, overlap } from './doc.mjs';
import { clone, key } from './util.mjs';
import { BREAD, breadSize } from './breadboard.mjs';

// A hole for an M3 screw replaces one hole of the grid. board.mounts lists them as [x, y].
export const MOUNT = { screw: 'M3', drill: 3.2 }; // mm, the close fit for M3 in ISO 273
const HEAD = 5.6; // mm, an M3 pan head (ISO 7045). It covers the eight holes around the screw.
const reach = () => HEAD / 2 / PITCH;
export const mountsOf = board => board.mounts || [];
const roomOf = ([x, y]) => ({ x0: x - reach(), y0: y - reach(), x1: x + reach(), y1: y + reach() });
const covers = ([mx, my], x, y) => Math.abs(mx - x) <= 1 && Math.abs(my - y) <= 1;
// Every hole of the grid that is drilled away or lies under a screw head.
export const holesUnderScrews = board =>
  new Set(mountsOf(board).flatMap(([x, y]) => [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => key(x + dx, y + dy)))));

export const underScrew = (board, x, y) => mountsOf(board).some(mount => covers(mount, x, y));
export const bodyMeetsScrew = (board, rect) => mountsOf(board).some(mount => overlap(roomOf(mount), rect));
// Does a straight wire between two holes pass under a screw head?
export const wireMeetsScrew = (board, [ax, ay], [bx, by]) =>
  mountsOf(board).some(([x, y]) => {
    const dx = bx - ax,
      dy = by - ay,
      along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + along * dx - x, ay + along * dy - y) < reach();
  });
export const onBoard = ({ cols, rows }, [x, y]) => x >= 1 && y >= 1 && x <= cols - 2 && y <= rows - 2;

// What is in the way of a hole at [x, y], in words, or '' when it can be drilled there. Routed copper moves aside.
function obstacle(doc, cat, [x, y]) {
  if (doc.board.bread) return 'A breadboard is not drilled.';
  if (!onBoard(doc.board, [x, y])) return 'It is too close to the edge.';
  const pin = allPins(doc, cat).find(p => covers([x, y], p.x, p.y)),
    part = pin?.ref || doc.parts.find(p => !p.onCase && overlap(roomOf([x, y]), bodyRect(p, cat)))?.ref;
  if (part) return `${part} is in the way of the screw.`;
  if (mountsOf(doc.board).some(([mx, my]) => Math.abs(mx - x) < 3 && Math.abs(my - y) < 3))
    return 'Another mounting hole is too close.';
  const hand = [
    ...doc.routes.traces.flatMap(t => (t.manual ? t.cells : [])),
    ...doc.routes.wires.flatMap(w => (w.manual ? [w.a, w.b] : [])),
  ];
  return hand.some(hole => covers([x, y], ...hole)) ? 'Copper you laid by hand is in the way.' : '';
}
const withMounts = (doc, mounts) => {
  const d = clone(doc);
  if (mounts.length) d.board.mounts = mounts;
  else delete d.board.mounts;
  return d;
};
// Adds a hole at (x, y), or removes the one that is there. Returns { doc } or { error }.
export function toggleMount(doc, cat, x, y) {
  const mounts = mountsOf(doc.board),
    others = mounts.filter(mount => !covers(mount, x, y));
  if (others.length < mounts.length) return { doc: withMounts(doc, others) };
  const error = obstacle(doc, cat, [x, y]);
  return error ? { error } : { doc: withMounts(doc, [...mounts, [x, y]]) };
}
// A hole in each corner, where there is room. Returns { doc, added, blocked: [reason] }.
export function cornerMounts(doc, cat) {
  if (doc.board.bread) return { doc, added: 0, blocked: ['A breadboard is not drilled.'] };
  const { cols, rows } = doc.board,
    blocked = [];
  let d = doc,
    added = 0;
  for (const [x, y] of [
    [1, 1],
    [cols - 2, 1],
    [1, rows - 2],
    [cols - 2, rows - 2],
  ]) {
    if (mountsOf(d.board).some(mount => mount[0] === x && mount[1] === y)) continue;
    const error = obstacle(d, cat, [x, y]);
    if (error) blocked.push(`(${x},${y}): ${error}`);
    else {
      d = withMounts(d, [...mountsOf(d.board), [x, y]]);
      added++;
    }
  }
  return { doc: d, added, blocked };
}
// Can a board be made any larger?
export const canGrow = board => (board.bread ? board.cols < BREAD.sizes.at(-1) : board.cols < 120 || board.rows < 80);
// The board in another size. Each mounting hole keeps its distance to the edge it is nearest to.
export function resized(board, cols, rows) {
  // breadboards come in two sizes
  if (board.bread) return { ...board, cols: breadSize(cols), rows: BREAD.rows };
  const next = { ...board, cols, rows };
  if (board.mounts)
    next.mounts = board.mounts.map(([x, y]) => [
      x * 2 >= board.cols ? x + cols - board.cols : x,
      y * 2 >= board.rows ? y + rows - board.rows : y,
    ]);
  return next;
}
// Where the holes are for whoever drills the case: distances in mm from the first one.
export function mountPlan(board) {
  const mounts = [...mountsOf(board)].sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    [first, ...others] = mounts;
  const way = (holes, plus, minus) =>
    holes ? `${(Math.abs(holes) * PITCH).toFixed(1)} mm ${holes > 0 ? plus : minus}` : '';
  const from = others.map(([x, y]) => {
    const steps = [way(x - first[0], 'right', 'left'), way(y - first[1], 'down', 'up')].filter(Boolean);
    return `(${x},${y}) is ${steps.join(' and ')}`;
  });
  return { mounts, distances: from.length ? `From (${first}): ${from.join(', ')}.` : '' };
}
