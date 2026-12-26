// The way each jumper lies on the board: straight if nothing is in the way, else round other pins and parts.
// Only the drawing and the cut length follow it; what a jumper connects is still just its two ends.
import { bodyRect, pinHoles } from './doc.mjs';

// what it costs to run over a pin, over a part's body, along another jumper, and to bend
const COST = { pin: 14, body: 1.5, wire: 2, bend: 0.6, trace: 1 };
const WAYS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

// the holes a path runs over, in order
export function passes(path) {
  const out = new Map();
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i],
      steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 4));
    for (let s = 0; s <= steps; s++) {
      const x = ax + ((bx - ax) * s) / steps,
        y = ay + ((by - ay) * s) / steps,
        hole = [Math.round(x), Math.round(y)];
      if (Math.hypot(x - hole[0], y - hole[1]) < 0.45) out.set(String(hole), hole);
    }
  }
  return [...out.values()];
}
export const pathLength = path =>
  path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);

function obstacles(doc, cat) {
  const cost = new Map();
  for (const part of doc.parts) {
    if (!cat.get(part.id) || part.onCase) continue;
    const r = bodyRect(part, cat);
    for (let x = Math.ceil(r.x0); x <= Math.floor(r.x1 - 1); x++)
      for (let y = Math.ceil(r.y0); y <= Math.floor(r.y1 - 1); y++) cost.set(x + ',' + y, COST.body);
    for (const h of pinHoles(part, cat)) cost.set(h.x + ',' + h.y, COST.pin);
  }
  return cost;
}

// cheapest way over the holes from a to b, turns counted: a small A* search
function search(board, a, b, price) {
  const { cols, rows } = board,
    id = (x, y, way) => (y * cols + x) * 9 + way,
    left = (x, y) => Math.hypot(x - b[0], y - b[1]),
    best = new Float64Array(cols * rows * 9).fill(Infinity),
    from = new Int32Array(cols * rows * 9).fill(-1),
    open = [[left(...a), 0, a[0], a[1], 8]];
  best[id(a[0], a[1], 8)] = 0;
  const push = item => {
    let i = open.push(item) - 1;
    for (let up = (i - 1) >> 1; i && open[up][0] > item[0]; i = up, up = (i - 1) >> 1) open[i] = open[up];
    open[i] = item;
  };
  const pop = () => {
    const top = open[0],
      last = open.pop();
    if (open.length) {
      let i = 0;
      for (let next = 1; next < open.length; next = 2 * i + 1) {
        if (next + 1 < open.length && open[next + 1][0] < open[next][0]) next++;
        if (open[next][0] >= last[0]) break;
        open[i] = open[next];
        i = next;
      }
      open[i] = last;
    }
    return top;
  };
  while (open.length) {
    const [, cost, x, y, way] = pop();
    if (cost > best[id(x, y, way)]) continue;
    if (x === b[0] && y === b[1]) {
      const path = [];
      for (let s = id(x, y, way); s >= 0; s = from[s]) {
        const hole = Math.floor(s / 9);
        path.push([hole % cols, Math.floor(hole / cols)]);
      }
      return { cost, path: path.reverse() };
    }
    for (let w = 0; w < 8; w++) {
      const nx = x + WAYS[w][0],
        ny = y + WAYS[w][1];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const step = w % 2 ? Math.SQRT2 : 1,
        // a corner in a hole that is taken looks like a joint there, so it costs more than passing over
        next = cost + step + (way !== 8 && way !== w ? COST.bend + price(x, y) : 0) + price(nx, ny),
        key = id(nx, ny, w);
      if (next >= best[key]) continue;
      best[key] = next;
      from[key] = id(x, y, way);
      push([next + left(nx, ny), next, nx, ny, w]);
    }
  }
  return null;
}

const corners = path =>
  path.filter((p, i) => {
    const a = path[i - 1],
      b = path[i + 1];
    return !a || !b || p[0] - a[0] !== b[0] - p[0] || p[1] - a[1] !== b[1] - p[1];
  });

let made = { key: '', paths: [] };
// one path per jumper of doc.routes.wires, as corner points in holes
export function wirePaths(doc, cat) {
  const wires = doc.routes.wires,
    // the jumpers of a breadboard arch over everything, so they stay as they are
    straight = () => wires.map(w => [w.a, ...(w.via || []), w.b].map(p => [...p]));
  if (doc.board.bread || !wires.length) return straight();
  const cost = obstacles(doc, cat),
    // the solder traces of the other nets: a jumper is better not laid along them
    soldered = new Map(doc.routes.traces.flatMap(t => t.cells.map(c => [String(c), t.net]))),
    key = JSON.stringify([
      doc.board.cols,
      doc.board.rows,
      [...cost],
      [...soldered],
      wires.map(w => [w.a, w.via, w.b, w.net]),
    ]);
  if (made.key === key) return made.paths;
  const taken = new Set();
  const paths = straight().map((line, i) => {
    // a jumper that was led by hand lies as it was drawn
    if (line.length > 2) {
      for (const hole of passes(line)) taken.add(String(hole));
      return line;
    }
    const [a, b] = line,
      ends = [String(a), String(b)],
      price = (x, y) => {
        const hole = x + ',' + y;
        if (ends.includes(hole)) return 0;
        const other = soldered.has(hole) && soldered.get(hole) !== wires[i].net;
        return (cost.get(hole) || 0) + (taken.has(hole) ? COST.wire : 0) + (other ? COST.trace : 0);
      },
      direct = pathLength(line) + passes(line).reduce((sum, h) => sum + price(...h), 0),
      found = direct > pathLength(line) && search(doc.board, a, b, price),
      // a straight wire unless going round is clearly better
      path = found && found.cost < direct - 1 ? corners(found.path) : line;
    for (const hole of passes(path)) taken.add(String(hole));
    return path;
  });
  made = { key, paths };
  return paths;
}
