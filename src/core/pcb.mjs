// The board as a printed circuit: a fresh two-layer routing of the nets, written for KiCad or as Gerber files.
import { bodyRect, netMap, pinHoles } from './doc.mjs';
import { dimsOf, boardSize } from './dims.mjs';
import { letterColumn } from './font.mjs';
import { MOUNT, mountsOf } from './mounts.mjs';

// mm. Sized so that a track or via in the next grid node always keeps 0.15 mm from a pad.
const PAD = 1.6,
  DRILL = 1.0,
  TRACK = 0.4,
  VIA = 0.6,
  VIA_DRILL = 0.3,
  MASK = 0.05,
  HEAD = 3.0; // room for an M3 screw head
export const PCB_RULES = { pad: PAD, drill: DRILL, track: TRACK, via: VIA, viaDrill: VIA_DRILL, clearance: 0.15 };
const LAYERS = ['F', 'B'];
const n3 = v => +v.toFixed(3);

function padsOf(doc, cat) {
  const nets = netMap(doc),
    { pitch, border } = dimsOf(doc.board);
  return doc.parts.flatMap(part =>
    pinHoles(part, cat).map(h => ({
      ref: part.ref,
      pin: h.pin,
      gx: h.x * 2,
      gy: h.y * 2,
      x: n3(border + h.x * pitch),
      y: n3(border + h.y * pitch),
      net: nets.get(h.id) || '',
    })),
  );
}

// The grid has a node at every hole and half way between holes. `owner` says whose copper a node may carry.
function makeGrid(doc, pads) {
  const w = doc.board.cols * 2 - 1,
    h = doc.board.rows * 2 - 1,
    half = dimsOf(doc.board).pitch / 2,
    owner = [new Int32Array(w * h), new Int32Array(w * h)];
  for (const [mx, my] of mountsOf(doc.board))
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (Math.hypot(x - mx * 2, y - my * 2) * half < HEAD) owner[0][y * w + x] = owner[1][y * w + x] = -1;
  const ids = new Map();
  pads.forEach((p, i) => {
    if (p.net && !ids.has(p.net)) ids.set(p.net, ids.size + 1);
    // a pad of no net is in the way of every net
    const id = p.net ? ids.get(p.net) : -2 - i;
    owner[0][p.gy * w + p.gx] = owner[1][p.gy * w + p.gx] = id;
  });
  return { w, h, owner, ids };
}

// cheapest way from any node of the tree to the target: along the grain of a layer 2, across it 3, a via 10
function search({ w, h, owner }, id, tree, target, padAt) {
  const size = w * h,
    cost = new Int32Array(size * 2).fill(-1),
    from = new Int32Array(size * 2).fill(-1),
    queue = [[]],
    reach = (node, c, prev) => {
      if (cost[node] !== -1 && cost[node] <= c) return;
      cost[node] = c;
      from[node] = prev;
      (queue[c] ||= []).push(node);
    },
    free = node => {
      const o = owner[node < size ? 0 : 1][node % size];
      return o === 0 || o === id;
    };
  for (const node of tree) reach(node, 0, -1);
  for (let c = 0; c < queue.length; c++)
    for (const node of queue[c] || []) {
      if (cost[node] !== c) continue;
      const at = node % size,
        layer = node < size ? 0 : 1;
      if (at === target) {
        const path = [];
        for (let n = node; n !== -1; n = from[n]) path.push(n);
        return path.reverse();
      }
      const x = at % w,
        y = (at - x) / w;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx,
          ny = y + dy,
          next = node + dy * w + dx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !free(next)) continue;
        // front runs up and down, back runs left and right
        reach(next, c + ((layer === 0) === (dy !== 0) ? 2 : 3), node);
      }
      // a through-hole pad joins the two layers by itself; elsewhere a via needs both free
      const other = layer ? node - size : node + size;
      if (free(other)) reach(other, c + (padAt.has(at) ? 0 : 10), node);
    }
  return null;
}

function attempt(doc, pads, order) {
  const grid = makeGrid(doc, pads),
    { w, h, owner, ids } = grid,
    size = w * h,
    padAt = new Set(pads.map(p => p.gy * w + p.gx)),
    paths = [],
    failed = [];
  for (const [name, list] of order) {
    const id = ids.get(name),
      nodes = list.map(p => p.gy * w + p.gx),
      tree = new Set([nodes[0], nodes[0] + size]),
      left = new Set(nodes.slice(1));
    while (left.size) {
      // the pin nearest to the first one next: short joints first leave more room
      const target = [...left].sort((a, b) => dist(a, nodes[0], w) - dist(b, nodes[0], w))[0];
      left.delete(target);
      if (tree.has(target)) continue;
      const path = search(grid, id, tree, target, padAt);
      if (!path) {
        failed.push(name);
        break;
      }
      for (const node of path) {
        tree.add(node);
        owner[node < size ? 0 : 1][node % size] = id;
      }
      tree.add(target).add(target + size);
      paths.push({ net: name, path });
    }
  }
  return { grid, paths, failed };
}
const dist = (a, b, w) => Math.abs((a % w) - (b % w)) + Math.abs(Math.floor(a / w) - Math.floor(b / w));

// Routes every net. A net that finds no way goes first on the next try.
export function routePcb(doc, cat) {
  const { pitch, border } = dimsOf(doc.board);
  if (pitch < 2) throw new Error('A PCB needs holes at least 2 mm apart. Change the hole spacing in Board settings.');
  if (border < PAD / 2 + 0.2)
    throw new Error(`A PCB needs at least ${PAD / 2 + 0.2} mm of edge beyond the outer holes. See Board settings.`);
  const pads = padsOf(doc, cat),
    byNet = new Map();
  for (const p of pads) if (p.net) (byNet.get(p.net) || byNet.set(p.net, []).get(p.net)).push(p);
  const span = list =>
    Math.max(...list.map(p => p.x)) -
    Math.min(...list.map(p => p.x)) +
    Math.max(...list.map(p => p.y)) -
    Math.min(...list.map(p => p.y));
  let order = [...byNet].filter(([, list]) => list.length > 1).sort((a, b) => span(a[1]) - span(b[1])),
    best = null;
  for (let tries = 0; tries < 30; tries++) {
    const result = attempt(doc, pads, order);
    if (!best || result.failed.length < best.failed.length) best = result;
    if (!result.failed.length) break;
    order = [...order.filter(([n]) => result.failed.includes(n)), ...order.filter(([n]) => !result.failed.includes(n))];
  }

  // straight runs of the paths as tracks, changes of layer as vias
  const { w, h } = best.grid,
    size = w * h,
    half = pitch / 2,
    at = node => [n3(border + (node % w) * half), n3(border + Math.floor((node % size) / w) * half)],
    padAt = new Set(pads.map(p => p.gy * w + p.gx)),
    tracks = [],
    vias = new Map();
  for (const { net, path } of best.paths) {
    let start = 0;
    for (let i = 1; i < path.length; i++) {
      const layerChange = path[i] % size === path[i - 1] % size;
      if (layerChange && !padAt.has(path[i] % size)) vias.set(path[i] % size, { net, at: at(path[i]) });
      const turns = i + 1 >= path.length || path[i + 1] - path[i] !== path[i] - path[i - 1] || layerChange;
      if (!turns) continue;
      if (!layerChange) tracks.push({ net, layer: LAYERS[path[i] < size ? 0 : 1], a: at(path[start]), b: at(path[i]) });
      start = i;
    }
  }
  const [width, height] = boardSize(doc.board);
  return {
    width,
    height,
    pads,
    tracks,
    vias: [...vias.values()],
    holes: mountsOf(doc.board).map(([x, y]) => [n3(border + x * pitch), n3(border + y * pitch)]),
    nets: [...byNet.keys()],
    failed: best.failed,
  };
}

// the outline of each part, in mm, held inside the board
function outlines(doc, cat, pcb) {
  const { pitch, border } = dimsOf(doc.board),
    mm = (v, max) => n3(Math.max(0.1, Math.min(max - 0.1, border + v * pitch)));
  return doc.parts
    .filter(p => !p.onCase)
    .map(p => {
      const r = bodyRect(p, cat);
      return {
        ref: p.ref,
        x0: mm(r.x0, pcb.width),
        y0: mm(r.y0, pcb.height),
        x1: mm(r.x1, pcb.width),
        y1: mm(r.y1, pcb.height),
      };
    });
}
const quoted = s => `"${String(s).replace(/["\\]/g, '\\$&').replace(/\s+/g, ' ')}"`;

export function kicadPcb(doc, cat) {
  const pcb = routePcb(doc, cat),
    OFF = 50, // clear of the corner of the sheet
    xy = ([x, y]) => `${n3(x + OFF)} ${n3(y + OFF)}`,
    netId = name => (name ? pcb.nets.indexOf(name) + 1 : 0),
    netRef = name => `(net ${netId(name)} ${quoted(name)})`,
    effects = '(effects (font (size 1 1) (thickness 0.15)))',
    text = (kind, value, y, layer) =>
      `    (fp_text ${kind} ${quoted(value)} (at 0 ${y}) (layer "${layer}") ${effects})`,
    drawn = outlines(doc, cat, pcb),
    values = new Map(doc.parts.map(p => [p.ref, p.value || cat.get(p.id)?.name || p.id]));
  const footprints = doc.parts.flatMap(part => {
    const pads = pcb.pads.filter(p => p.ref === part.ref);
    if (!pads.length) return [];
    const { x, y } = pads[0],
      box = drawn.find(o => o.ref === part.ref);
    return [
      `  (footprint ${quoted('Perfwright:' + part.id)} (layer "F.Cu")`,
      `    (at ${xy([x, y])})`,
      `    (attr through_hole)`,
      text('reference', part.ref, -2, 'F.SilkS'),
      text('value', values.get(part.ref), 2, 'F.Fab'),
      ...(box
        ? [
            `    (fp_rect (start ${n3(box.x0 - x)} ${n3(box.y0 - y)}) (end ${n3(box.x1 - x)} ${n3(box.y1 - y)}) (stroke (width 0.12) (type solid)) (fill none) (layer "F.SilkS"))`,
          ]
        : []),
      ...pads.map(
        p =>
          `    (pad "${p.pin}" thru_hole ${p.pin === 1 ? 'rect' : 'circle'} (at ${n3(p.x - x)} ${n3(p.y - y)}) (size ${PAD} ${PAD}) (drill ${DRILL}) (layers "*.Cu" "*.Mask")${p.net ? ' ' + netRef(p.net) : ''})`,
      ),
      '  )',
    ];
  });
  const holes = pcb.holes.map(
    (at, i) =>
      `  (footprint "Perfwright:${MOUNT.screw}" (layer "F.Cu") (at ${xy(at)})\n${text('reference', 'H' + (i + 1), -3, 'F.Fab')}\n${text('value', MOUNT.screw, 3, 'F.Fab')}\n    (pad "" np_thru_hole circle (at 0 0) (size ${MOUNT.drill} ${MOUNT.drill}) (drill ${MOUNT.drill}) (layers "*.Cu" "*.Mask"))\n  )`,
  );
  return {
    failed: pcb.failed,
    text:
      [
        '(kicad_pcb (version 20221018) (generator perfwright)',
        `  (general (thickness ${dimsOf(doc.board).thickness}))`,
        '  (paper "A4")',
        '  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (36 "B.SilkS" user) (37 "F.SilkS" user) (38 "B.Mask" user) (39 "F.Mask" user) (44 "Edge.Cuts" user) (49 "F.Fab" user))',
        '  (net 0 "")',
        ...pcb.nets.map(n => `  (net ${netId(n)} ${quoted(n)})`),
        ...footprints,
        ...holes,
        `  (gr_rect (start ${xy([0, 0])}) (end ${xy([pcb.width, pcb.height])}) (stroke (width 0.1) (type solid)) (fill none) (layer "Edge.Cuts"))`,
        ...pcb.tracks.map(
          t =>
            `  (segment (start ${xy(t.a)}) (end ${xy(t.b)}) (width ${TRACK}) (layer "${t.layer}.Cu") (net ${netId(t.net)}))`,
        ),
        ...pcb.vias.map(
          v =>
            `  (via (at ${xy(v.at)}) (size ${VIA}) (drill ${VIA_DRILL}) (layers "F.Cu" "B.Cu") (net ${netId(v.net)}))`,
        ),
        ')',
      ].join('\n') + '\n',
  };
}

// one Gerber layer: shapes are collected, then written with an aperture for each size
function gerber(pcb, fileFunction, draw) {
  const apertures = new Map(),
    body = [],
    num = v => Math.round(v * 1e6),
    // Gerber counts y upwards
    point = (x, y) => `X${num(x)}Y${num(pcb.height - y)}`,
    use = shape => {
      if (!apertures.has(shape)) apertures.set(shape, apertures.size + 10);
      body.push(`D${apertures.get(shape)}*`);
    };
  draw({
    round: (x, y, d) => {
      use(`C,${n3(d)}`);
      body.push(point(x, y) + 'D03*');
    },
    square: (x, y, d) => {
      use(`R,${n3(d)}X${n3(d)}`);
      body.push(point(x, y) + 'D03*');
    },
    line: (points, width) => {
      use(`C,${n3(width)}`);
      body.push(point(...points[0]) + 'D02*', ...points.slice(1).map(p => point(...p) + 'D01*'));
    },
  });
  return (
    [
      'G04 Perfwright*',
      '%FSLAX46Y46*%',
      '%MOMM*%',
      `%TF.FileFunction,${fileFunction}*%`,
      ...[...apertures].map(([shape, code]) => `%ADD${code}${shape}*%`),
      'G01*',
      ...body,
      'M02*',
    ].join('\n') + '\n'
  );
}
const drill = (pcb, hits) => {
  const sizes = [...new Set(hits.map(h => h.d))];
  return (
    [
      'M48',
      'METRIC,TZ',
      ...sizes.map((d, i) => `T${i + 1}C${d.toFixed(3)}`),
      '%',
      ...sizes.flatMap((d, i) => [
        'T' + (i + 1),
        ...hits.filter(h => h.d === d).map(h => `X${h.x.toFixed(3)}Y${(pcb.height - h.y).toFixed(3)}`),
      ]),
      'M30',
    ].join('\n') + '\n'
  );
};
// a reference in dots, so that no stroke font has to be carried along
function dots(label, cx, cy) {
  const step = 0.2,
    left = cx - ((label.length * 6 - 1) * step) / 2,
    out = [];
  [...label].forEach((ch, n) => {
    for (let i = 0; i < 5; i++) {
      const bits = letterColumn(ch.charCodeAt(0), i);
      for (let j = 0; j < 7; j++) if (bits & (1 << j)) out.push([left + (n * 6 + i) * step, cy + (j - 3) * step]);
    }
  });
  return out;
}

// The files a board house asks for, by name.
export function gerberFiles(doc, cat, name = 'board') {
  const pcb = routePcb(doc, cat),
    copper = (letter, layer, side) =>
      gerber(pcb, `Copper,L${layer},${side}`, g => {
        for (const p of pcb.pads) (p.pin === 1 ? g.square : g.round)(p.x, p.y, PAD);
        for (const t of pcb.tracks) if (t.layer === letter) g.line([t.a, t.b], TRACK);
        for (const v of pcb.vias) g.round(...v.at, VIA);
      }),
    mask = side =>
      gerber(pcb, `Soldermask,${side}`, g => {
        for (const p of pcb.pads) (p.pin === 1 ? g.square : g.round)(p.x, p.y, PAD + 2 * MASK);
        for (const [x, y] of pcb.holes) g.round(x, y, MOUNT.drill + 2 * MASK);
      }),
    clear = (x, y) => pcb.pads.every(p => Math.hypot(p.x - x, p.y - y) > PAD / 2 + 0.2),
    silk = gerber(pcb, 'Legend,Top', g => {
      for (const o of outlines(doc, cat, pcb)) {
        g.line(
          [
            [o.x0, o.y0],
            [o.x1, o.y0],
            [o.x1, o.y1],
            [o.x0, o.y1],
            [o.x0, o.y0],
          ],
          0.12,
        );
        // in the middle of the part, or just above or below it where pads leave no room there
        const places = [(o.y0 + o.y1) / 2, o.y0 - 1, o.y1 + 1].map(y => dots(o.ref, (o.x0 + o.x1) / 2, y)),
          hidden = list => list.filter(([x, y]) => !clear(x, y)).length,
          best = places.sort((a, b) => hidden(a) - hidden(b))[0];
        for (const [x, y] of best) if (clear(x, y)) g.round(x, y, 0.18);
      }
    }),
    edge = gerber(pcb, 'Profile,NP', g =>
      g.line(
        [
          [0, 0],
          [pcb.width, 0],
          [pcb.width, pcb.height],
          [0, pcb.height],
          [0, 0],
        ],
        0.1,
      ),
    ),
    files = {
      [`${name}-F_Cu.gtl`]: copper('F', 1, 'Top'),
      [`${name}-B_Cu.gbl`]: copper('B', 2, 'Bot'),
      [`${name}-F_Mask.gts`]: mask('Top'),
      [`${name}-B_Mask.gbs`]: mask('Bot'),
      [`${name}-F_Silkscreen.gto`]: silk,
      [`${name}-Edge_Cuts.gm1`]: edge,
      [`${name}-PTH.drl`]: drill(pcb, [
        ...pcb.pads.map(p => ({ ...p, d: DRILL })),
        ...pcb.vias.map(v => ({ x: v.at[0], y: v.at[1], d: VIA_DRILL })),
      ]),
    };
  if (pcb.holes.length)
    files[`${name}-NPTH.drl`] = drill(
      pcb,
      pcb.holes.map(([x, y]) => ({ x, y, d: MOUNT.drill })),
    );
  return { failed: pcb.failed, files };
}
