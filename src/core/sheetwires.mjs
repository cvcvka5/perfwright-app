// Finds the way of each wire on the schematic: straight pieces on a grid, round symbols and apart from other nets.

const STEP = 10,
  WAYS = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ],
  MARGIN = 12; // grid steps a wire may stray outside the rectangle of its two ends
const COST = { step: 1, shared: 0.6, turn: 3, body: 60, pin: 40, label: 14, along: 30, cross: 2 };

// smallest first
function queue() {
  const items = [];
  return {
    get size() {
      return items.length;
    },
    push(cost, value) {
      let i = items.length;
      items.push([cost, value]);
      while (i) {
        const up = (i - 1) >> 1;
        if (items[up][0] <= cost) break;
        items[i] = items[up];
        i = up;
      }
      items[i] = [cost, value];
    },
    pop() {
      const top = items[0],
        last = items.pop();
      if (items.length) {
        let i = 0;
        for (;;) {
          let next = 2 * i + 1;
          if (next >= items.length) break;
          if (next + 1 < items.length && items[next + 1][0] < items[next][0]) next++;
          if (items[next][0] >= last[0]) break;
          items[i] = items[next];
          i = next;
        }
        items[i] = last;
      }
      return top[1];
    },
  };
}
const way = ([dx, dy]) => WAYS.findIndex(([x, y]) => x === dx && y === dy);
// numbers as keys, which is many times faster than text. A sheet is under WIDE steps high.
const WIDE = 1 << 15,
  cell = (x, y) => (x + MARGIN) * WIDE + y + MARGIN;
const edge = (x, y, nx, ny) => cell(Math.min(x, nx), Math.min(y, ny)) * 2 + (x === nx ? 1 : 0);
const areas = rects => {
  const found = new Set();
  for (const { x0, y0, x1, y1 } of rects)
    for (let x = Math.ceil(x0 / STEP); x <= Math.floor(x1 / STEP); x++)
      for (let y = Math.ceil(y0 / STEP); y <= Math.floor(y1 / STEP); y++) found.add(cell(x, y));
  return found;
};

// wires: [{ a, b, net }] with ends { x, y, out: [dx, dy] } on the grid.
// bodies and labels: rectangles to stay out of. pins: [{ x, y }].
// Returns { paths: [[[x, y], ...]], dots: [[x, y]] }.
export function routeWires(wires, { bodies = [], labels = [], pins = [] }) {
  const solid = areas(bodies),
    written = areas(labels),
    taken = new Set(pins.map(p => cell(p.x / STEP, p.y / STEP))),
    edges = new Map(), // edge -> net
    nodes = new Map(); // cell -> { net, ways: Set }

  const find = ({ a, b, net }) => {
    const ax = a.x / STEP,
      ay = a.y / STEP,
      bx = b.x / STEP,
      by = b.y / STEP,
      // not past the top or left edge of the sheet, where a wire would be cut off
      minX = Math.max(1, Math.min(ax, bx) - MARGIN),
      maxX = Math.max(ax, bx) + MARGIN,
      minY = Math.max(1, Math.min(ay, by) - MARGIN),
      maxY = Math.max(ay, by) + MARGIN,
      enter = way([-b.out[0], -b.out[1]]),
      open = queue(),
      best = new Map(),
      from = new Map(),
      start = { x: ax, y: ay, dir: way(a.out), cost: 0, id: cell(ax, ay) * 4 + way(a.out) };
    best.set(start.id, 0);
    open.push(0, start);
    let visits = 0;
    while (open.size && visits++ < 20000) {
      const at = open.pop(),
        { x, y, dir } = at;
      if (at.cost > best.get(at.id)) continue;
      if (x === bx && y === by) {
        const path = [];
        for (let s = at; s; s = from.get(s.id)) path.push([s.x, s.y]);
        return path.reverse();
      }
      for (let d = 0; d < 4; d++) {
        if (d === (dir + 2) % 4) continue; // no doubling back
        const nx = x + WAYS[d][0],
          ny = y + WAYS[d][1];
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        const key = cell(nx, ny),
          used = edges.get(edge(x, y, nx, ny)),
          end = nx === bx && ny === by;
        let cost = at.cost + (used === net ? COST.shared : COST.step);
        if (d !== dir) cost += COST.turn;
        if (used !== undefined && used !== net) cost += COST.along;
        const there = nodes.get(key);
        if (there && there.net !== net) cost += COST.cross;
        if (solid.has(key)) cost += COST.body;
        if (written.has(key)) cost += COST.label;
        if (!end && taken.has(key)) cost += COST.pin;
        if (end && d !== enter) cost += COST.turn;
        const id = key * 4 + d;
        if (best.get(id) <= cost) continue;
        best.set(id, cost);
        from.set(id, at);
        const dx = Math.abs(nx - bx),
          dy = Math.abs(ny - by);
        // what is left to go, and the turn it takes when the end is neither level nor straight above
        open.push(cost + dx + dy + (dx && dy ? COST.turn : 0), { x: nx, y: ny, dir: d, cost, id });
      }
    }
    return null;
  };

  const paths = wires.map(wire => {
    const cells = find(wire) || [
      [wire.a.x / STEP, wire.a.y / STEP],
      [wire.b.x / STEP, wire.a.y / STEP],
      [wire.b.x / STEP, wire.b.y / STEP],
    ];
    const at = ([x, y]) => {
      const key = cell(x, y);
      return nodes.get(key) || nodes.set(key, { net: wire.net, ways: new Set(), at: [x * STEP, y * STEP] }).get(key);
    };
    for (let i = 1; i < cells.length; i++) {
      const [x, y] = cells[i - 1],
        [nx, ny] = cells[i];
      edges.set(edge(x, y, nx, ny), wire.net);
      if (at(cells[i - 1]).net === wire.net) at(cells[i - 1]).ways.add(cell(nx, ny));
      if (at(cells[i]).net === wire.net) at(cells[i]).ways.add(cell(x, y));
    }
    // only the corners are kept
    return cells
      .filter((p, i) => {
        const a = cells[i - 1],
          b = cells[i + 1];
        return !a || !b || !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
      })
      .map(([x, y]) => [x * STEP, y * STEP]);
  });
  // where wires of one net meet: three or more ways lead on
  const dots = [...nodes.values()].filter(node => node.ways.size > 2).map(node => node.at);
  return { paths, dots };
}
