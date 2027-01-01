// The board in three dimensions: solids in millimetres for the board, every part, the solder and the jumpers.
// x runs along the columns, z down the rows, y up from the component side. Faces turn anticlockwise seen from outside.
// A part body stays inside its footprint rectangle and the height the checks use; leads may leave it.
import { bands, kindOf, ledColour, pcbColour, EPOXY, METAL } from './art.mjs';
import { segments } from './copper.mjs';
import { wireColour } from './cutlist.mjs';
import { dimsOf } from './dims.mjs';
import { PITCH, partDef, pinHoles } from './doc.mjs';
import { MOUNT, mountsOf } from './mounts.mjs';
import { wirePaths } from './wirepath.mjs';

export const BOARD_MM = 1.6;
let thick = BOARD_MM; // of the scene being built
const GOLD = '#e7c15a',
  LEAD = '#aab3bd',
  SOLDER = '#d3dae1',
  HOLE = '#10171a',
  BLACK = '#15181d',
  WHITE = '#e8edf2',
  PIN_MARK = '#f2c14e',
  SEGMENT = '#ff4b3e';

// ---- meshes ----
// A node collects one mesh per colour and role, so a whole board stays a handful of meshes.
function node(name, kind) {
  const meshes = [],
    byKey = new Map();
  const mesh = (colour, role = 'body') => {
    const key = role + colour;
    let m = byKey.get(key);
    if (!m) {
      m = { colour, role, positions: [], normals: [], indices: [] };
      byKey.set(key, m);
      meshes.push(m);
    }
    return m;
  };
  return { name, kind, meshes, mesh };
}
const vertex = (m, p, n) => {
  m.positions.push(p[0], p[1], p[2]);
  m.normals.push(n[0], n[1], n[2]);
  return m.positions.length / 3 - 1;
};
// a flat convex face, its corners anticlockwise seen from the side of the normal
function face(m, corners, normal) {
  const at = corners.map(p => vertex(m, p, normal));
  for (let i = 2; i < at.length; i++) m.indices.push(at[0], at[i - 1], at[i]);
}
// a convex outline [[x, z], ...] pulled up from y0 to y1
function prism(m, outline, y0, y1) {
  let area = 0;
  outline.forEach(([x, z], i) => {
    const [u, w] = outline[(i + 1) % outline.length];
    area += u * z - x * w;
  });
  const ring = area < 0 ? [...outline].reverse() : outline;
  face(
    m,
    ring.map(([x, z]) => [x, y1, z]),
    [0, 1, 0],
  );
  face(
    m,
    [...ring].reverse().map(([x, z]) => [x, y0, z]),
    [0, -1, 0],
  );
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length],
      long = Math.hypot(bx - ax, bz - az);
    if (long < 1e-9) return;
    face(
      m,
      [
        [ax, y0, az],
        [bx, y0, bz],
        [bx, y1, bz],
        [ax, y1, az],
      ],
      [-(bz - az) / long, 0, (bx - ax) / long],
    );
  });
}
const box = (m, x0, y0, z0, x1, y1, z1) =>
  prism(
    m,
    [
      [x0, z0],
      [x0, z1],
      [x1, z1],
      [x1, z0],
    ],
    y0,
    y1,
  );
const oval = (cx, cz, rx, rz, n = 20, from = 0, sweep = 2 * Math.PI) =>
  Array.from({ length: sweep < 2 * Math.PI ? n + 1 : n }, (_, i) => {
    const a = from + (sweep * i) / n;
    return [cx + rx * Math.cos(a), cz + rz * Math.sin(a)];
  });
const column = (m, cx, cz, r, y0, y1, n = 20) => prism(m, oval(cx, cz, r, r, n), y0, y1);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
// a round bar from one point to another, closed at both ends
function bar(m, from, to, r, n = 8) {
  const d = unit(sub(to, from)),
    u = unit(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)),
    v = cross(d, u);
  const dirs = Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [0, 1, 2].map(k => u[k] * Math.cos(a) + v[k] * Math.sin(a));
  });
  const at = (p, dir) => [p[0] + r * dir[0], p[1] + r * dir[1], p[2] + r * dir[2]];
  const sides = dirs.map(dir => [vertex(m, at(from, dir), dir), vertex(m, at(to, dir), dir)]);
  sides.forEach(([a0, a1], i) => {
    const [b0, b1] = sides[(i + 1) % n];
    m.indices.push(a0, b0, b1, a0, b1, a1);
  });
  face(
    m,
    dirs.map(dir => at(to, dir)),
    d,
  );
  face(
    m,
    [...dirs].reverse().map(dir => at(from, dir)),
    [-d[0], -d[1], -d[2]],
  );
}
// the upper half of a ball, stretched to the height it needs
function dome(m, cx, y, cz, r, high, n = 20, steps = 5) {
  const rows = Array.from({ length: steps + 1 }, (_, j) => {
    const up = ((Math.PI / 2) * j) / steps;
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n,
        x = Math.cos(up) * Math.cos(a),
        z = Math.cos(up) * Math.sin(a),
        s = Math.sin(up);
      return vertex(m, [cx + r * x, y + high * s, cz + r * z], unit([x / r, s / high, z / r]));
    });
  });
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      m.indices.push(rows[j][i], rows[j + 1][i], rows[j + 1][next], rows[j][i], rows[j + 1][next], rows[j][next]);
    }
}
// a flat circle or ring lying on a face of the board
function ring(m, cx, y, cz, outer, inner, up, n = 8) {
  const at = (r, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), y, cz + r * Math.sin((2 * Math.PI * i) / n)];
  const turn = corners => face(m, up ? [...corners].reverse() : corners, [0, up ? 1 : -1, 0]);
  if (!inner) return turn(Array.from({ length: n }, (_, i) => at(outer, i)));
  for (let i = 0; i < n; i++) turn([at(outer, i), at(outer, i + 1), at(inner, i + 1), at(inner, i)]);
}

// ---- parts ----
// Each drawing works in the part's own frame, pin 1 at the origin, and gets:
// x0 x1 z0 z1 h: the room the body may take, in mm; pins: [x, z] of every pin; mesh(colour, role)
function axial(s, kind, def, value) {
  const [a, z] = [s.pins[0], s.pins.at(-1)];
  const alongX = Math.abs(z[0] - a[0]) >= Math.abs(z[1] - a[1]);
  const long = alongX ? s.w : s.d,
    r = Math.min(alongX ? s.d : s.w, s.h) / 2,
    y = s.h - r;
  const length = long * (kind === 'fuse' ? 1 : 0.94),
    start = (alongX ? s.cx : s.cz) - length / 2;
  const point = t => (alongX ? [start + t, y, s.cz] : [s.cx, y, start + t]);
  const piece = (colour, from, to, radius) => bar(s.mesh(colour), point(from * length), point(to * length), radius, 16);
  const ends = [a, z].sort((p, q) => (alongX ? p[0] - q[0] : p[1] - q[1]));
  ends.forEach((p, i) => {
    const up = [p[0], y, p[1]];
    bar(s.mesh(LEAD, 'lead'), [p[0], -thick - 1.2, p[1]], up, 0.3);
    bar(s.mesh(LEAD, 'lead'), up, point(i ? length : 0), 0.3);
  });
  const paint = {
    resistor: '#d9b98a',
    diode: /4148|914|bzx|zener/i.test(def.id) ? '#e0652f' : '#2b2f36',
    inductor: '#5f9d7a',
    ferrite: '#3a3f47',
    fuse: '#bfe3f2',
    film: '#c23b3b',
  }[kind];
  // the body a little inside the radius, so that bands show around it
  piece(paint, 0, 1, r * 0.93);
  if (kind === 'resistor' || kind === 'inductor')
    [...(kind === 'resistor' ? bands(value) : ['#7a4a1e', '#111', '#d8342c'])].forEach((colour, i) =>
      piece(colour, 0.14 + i * 0.17, 0.23 + i * 0.17, r),
    );
  if (kind === 'resistor') piece('#c9a23c', 0.76, 0.85, r);
  if (kind === 'diode') {
    // the ring marks the cathode
    const cathode = /^A$/i.test(def.pins[0].name) ? z : a;
    const at = cathode === ends[0] ? 0.12 : 0.76;
    piece(/4148|914|bzx|zener/i.test(def.id) ? BLACK : '#d7dce2', at, at + 0.12, r);
  }
  if (kind === 'fuse') {
    piece(METAL, 0, 0.17, r);
    piece(METAL, 0.83, 1, r);
  }
}
// a resistor or diode on end: the body stands on pin 1, the other lead comes over the top into pin 2
function standing(s, def, value) {
  const [a, z] = [s.pins[0], s.pins.at(-1)],
    r = -def.g.body.x * PITCH,
    diode = def.cat === 'diode',
    top = s.h - 0.8;
  column(s.mesh(diode ? '#2b2f36' : '#d9b98a'), a[0], a[1], r * 0.93, 1, top);
  const height = top - 1,
    stripe = (colour, f) => column(s.mesh(colour), a[0], a[1], r, 1 + height * f, 1 + height * (f + 0.09));
  if (diode) stripe('#d7dce2', 0.72);
  else [...bands(value), '#c9a23c'].forEach((colour, i) => stripe(colour, 0.68 - i * 0.17));
  column(s.mesh(LEAD), a[0], a[1], 0.35, top, s.h);
  const over = s.h - 0.35;
  bar(s.mesh(LEAD, 'lead'), [a[0], over, a[1]], [z[0], over, z[1]], 0.3);
  bar(s.mesh(LEAD, 'lead'), [z[0], over, z[1]], [z[0], -thick - 1.2, z[1]], 0.3);
}
const legs = (s, y) => s.pins.forEach(([x, z]) => bar(s.mesh(LEAD, 'lead'), [x, -thick - 1.2, z], [x, y, z], 0.3, 6));
function ledLamp(s, def, value) {
  const r = Math.min(s.w, s.d) * 0.46,
    bend = Math.min(r, s.h * 0.45);
  legs(s, 1);
  const colour = def.pins.length > 2 ? WHITE : ledColour(def, value);
  column(s.mesh(colour), s.cx, s.cz, Math.min(s.w, s.d) / 2, 0.6, 1.6);
  column(s.mesh(colour), s.cx, s.cz, r, 1.6, s.h - bend);
  dome(s.mesh(colour), s.cx, s.h - bend, s.cz, r, bend);
}
function electrolytic(s, def) {
  const r = Math.min(s.w, s.d) / 2,
    minus = def.pins.findIndex(p => p.name === '-'),
    to = s.pins[minus < 0 ? s.pins.length - 1 : minus],
    angle = Math.atan2(to[1] - s.cz, to[0] - s.cx);
  legs(s, 1);
  column(s.mesh(/super/.test(def.id) ? '#3b3f46' : '#1d3a63'), s.cx, s.cz, r * 0.96, 0.5, s.h - 0.15);
  // the stripe marks the negative lead
  prism(s.mesh('#dfe6ee'), [[s.cx, s.cz], ...oval(s.cx, s.cz, r, r, 6, angle - 0.45, 0.9)], 0.8, s.h - 0.3);
  column(s.mesh(METAL), s.cx, s.cz, r * 0.78, s.h - 0.3, s.h);
}
// DIP chips, DIP switches, sockets and adapter boards
function dip(s, kind) {
  const xs = s.pins.map(p => p[0]),
    mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  for (const [x, z] of s.pins) {
    const toward = x < mid ? s.x0 + 0.2 : s.x1 - 0.2;
    box(s.mesh(LEAD, 'lead'), Math.min(x, toward), 1.6, z - 0.3, Math.max(x, toward), 2, z + 0.3);
    box(s.mesh(LEAD, 'lead'), x - 0.25, -thick - 1.2, z - 0.3, x + 0.25, 2, z + 0.3);
  }
  const top = s.h - 0.12,
    z = s.z0 + 0.15;
  const body = { socket: '#30363f', adapter: '#1c6b45', dipsw: '#c0392f' }[kind] || EPOXY;
  box(s.mesh(body), s.x0, 0.7, s.z0, s.x1, kind === 'adapter' ? 2.3 : top, s.z1);
  if (kind === 'adapter')
    return box(s.mesh(EPOXY), s.cx - s.w * 0.22, 2.3, s.cz - s.d * 0.2, s.cx + s.w * 0.22, s.h, s.cz + s.d * 0.2);
  if (kind === 'dipsw') {
    for (let i = 0; i < s.pins.length / 2; i++) {
      const at = s.pins[i][1];
      box(
        s.mesh('#f4f1ea'),
        s.cx - s.w * (i % 2 ? 0.02 : 0.3),
        top,
        at - 0.5,
        s.cx + s.w * (i % 2 ? 0.3 : 0.02),
        s.h,
        at + 0.5,
      );
    }
    return;
  }
  // the notch and the dot at the end where pin 1 is
  prism(s.mesh(BLACK), oval(s.cx, z, 0.8, 0.8, 8, 0, Math.PI), top, top + 0.04);
  column(s.mesh(PIN_MARK), s.x0 + 0.75, z + 0.9, 0.4, top, s.h, 10);
  if (kind === 'socket')
    box(s.mesh(BLACK), s.cx - s.w * 0.28, top, s.cz - s.d * 0.38, s.cx + s.w * 0.28, top + 0.08, s.cz + s.d * 0.38);
}
function to92(s) {
  legs(s, 1.5);
  // a half round with its flat face toward the pins' own row
  const rx = s.w / 2,
    flat = s.z1;
  prism(
    s.mesh(EPOXY),
    oval(s.cx, flat - s.d * 0.35, rx, s.d * 0.65, 14, Math.PI, Math.PI).concat([
      [s.cx + rx, flat],
      [s.cx - rx, flat],
    ]),
    1,
    s.h,
  );
}
function tab(s) {
  legs(s, 2);
  const back = s.z0 + Math.min(1.3, s.d * 0.3),
    front = s.z0 + Math.min(4.6, s.d * 0.75),
    top = s.h,
    neck = s.h * 0.6;
  box(s.mesh(EPOXY), s.x0 + 0.2, 1.5, s.z0, s.x1 - 0.2, neck, front);
  box(s.mesh(METAL), s.x0 + 0.2, neck, s.z0, s.x1 - 0.2, top, back);
  bar(
    s.mesh('#4a535d'),
    [s.cx, (neck + top) / 2, s.z0 + 0.05],
    [s.cx, (neck + top) / 2, back + 0.05],
    Math.min(1.8, (top - neck) * 0.3),
    10,
  );
}
// pin headers, sockets, shrouded headers and the other plugs
function header(s, kind) {
  const post = (x, z, top, colour = GOLD) => {
    const inside = x - 0.32 >= s.x0 && x + 0.32 <= s.x1 && z - 0.32 >= s.z0 && z + 0.32 <= s.z1;
    box(s.mesh(colour, inside ? 'body' : 'lead'), x - 0.32, 0, z - 0.32, x + 0.32, top, z + 0.32);
    box(s.mesh(colour, 'lead'), x - 0.32, -thick - 1.2, z - 0.32, x + 0.32, 0, z + 0.32);
  };
  const strip = Math.min(2.5, s.h * 0.35);
  if (kind === 'femhdr') {
    box(s.mesh('#20242b'), s.x0, 0, s.z0, s.x1, s.h - 0.1, s.z1);
    for (const [x, z] of s.pins) {
      box(s.mesh(BLACK), x - 0.7, s.h - 0.1, z - 0.7, x + 0.7, s.h, z + 0.7);
      box(s.mesh(GOLD, 'lead'), x - 0.32, -thick - 1.2, z - 0.32, x + 0.32, 0, z + 0.32);
    }
    return;
  }
  if (kind === 'boxhdr') {
    const t = Math.min(1, s.w / 6, s.d / 6);
    box(s.mesh('#4b535f'), s.x0, 0, s.z0, s.x1, strip, s.z1);
    box(s.mesh('#4b535f'), s.x0, strip, s.z0, s.x1, s.h, s.z0 + t);
    box(s.mesh('#4b535f'), s.x0, strip, s.z1 - t, s.x1, s.h, s.z1);
    box(s.mesh('#4b535f'), s.x0, strip, s.z0 + t, s.x0 + t, s.h, s.z1 - t);
    box(s.mesh('#4b535f'), s.x1 - t, strip, s.z0 + t, s.x1, s.h, s.z1 - t);
    for (const [x, z] of s.pins) post(x, z, s.h * 0.8);
    return;
  }
  if (kind === 'jst') {
    box(s.mesh('#efe9d8'), s.x0, 0, s.z0, s.x1, strip, s.z1);
    box(s.mesh('#efe9d8'), s.x0, strip, s.z0, s.x1, s.h, s.z0 + s.d * 0.25);
    for (const [x, z] of s.pins) post(x, z, s.h * 0.7, LEAD);
    return;
  }
  box(s.mesh('#1a1d23'), s.x0 + 0.05, 0, s.z0 + 0.05, s.x1 - 0.05, strip, s.z1 - 0.05);
  s.pins.forEach(([x, z]) => post(x, z, s.h));
}
function resistorNet(s) {
  legs(s, 1);
  box(s.mesh('#1f1f24'), s.x0, 0.8, s.z0 + s.d * 0.1, s.x1, s.h, s.z1 - s.d * 0.1);
  column(s.mesh(WHITE), s.pins[0][0], s.z1 - s.d * 0.1 - 0.1, 0.1, 1.5, 2.2, 6);
}
function terminal(s) {
  const shoulder = s.h * 0.72;
  box(s.mesh('#1f8a5b'), s.x0, 0, s.z0, s.x1, shoulder, s.z1);
  box(s.mesh('#1f8a5b'), s.x0, shoulder, s.z0, s.x1, s.h - 0.3, s.cz);
  for (const [x, z] of s.pins) {
    const r = Math.min(1.6, s.d * 0.22);
    column(s.mesh(METAL), x, s.cz + s.d * 0.22, r, shoulder, shoulder + 0.5, 12);
    box(
      s.mesh('#55606c'),
      x - r * 0.8,
      shoulder + 0.5,
      s.cz + s.d * 0.22 - 0.2,
      x + r * 0.8,
      shoulder + 0.6,
      s.cz + s.d * 0.22 + 0.2,
    );
    bar(s.mesh(LEAD, 'lead'), [x, -thick - 1.2, z], [x, 0, z], 0.4, 6);
  }
  column(s.mesh('#14603f'), s.cx, s.cz - s.d * 0.25, Math.min(0.8, s.d * 0.15), s.h - 0.3, s.h, 8);
}
// Things that are mostly one block with something on top
function lump(s, kind, def) {
  const { x0, x1, z0, z1, cx, cz, w, d, h, mesh } = s,
    least = Math.min(w, d);
  if (kind !== 'module') legs(s, 0.8);
  if (kind === 'tact') {
    const base = Math.min(3.5, h * 0.8);
    box(mesh('#3a414b'), x0, 0.3, z0, x1, base, z1);
    column(mesh(/12x12/.test(def.id) ? '#e8b923' : '#e2574c'), cx, cz, least * 0.28, base, h);
  } else if (kind === 'slide') {
    box(mesh(METAL), x0, 0.3, z0, x1, h * 0.6, z1);
    box(mesh('#1a1d22'), cx - w * 0.3, h * 0.6, cz - d * 0.2, cx - w * 0.05, h, cz + d * 0.2);
  } else if (kind === 'pot') {
    if (/3296|trimmer/.test(def.id)) {
      box(mesh('#2463b5'), x0, 0.3, z0, x1, h - 0.6, z1);
      column(mesh(GOLD), x0 + Math.min(1.5, w / 2), cz, Math.min(1.1, least / 2), h - 0.6, h, 12);
    } else {
      column(mesh('#2f6fbd'), cx, cz, least / 2, 0.3, h * 0.5);
      column(mesh('#cdd5de'), cx, cz, least * 0.28, h * 0.5, h);
      box(mesh('#2a3038'), cx - 0.25, h - 0.05, cz - least * 0.26, cx + 0.25, h, cz);
    }
  } else if (kind === 'buzzer') {
    column(mesh(/piezo/.test(def.id) ? '#c9a23c' : '#1b1e24'), cx, cz, least / 2, 0.2, h - 0.2);
    ring(mesh('#4b5563'), cx, h - 0.1, cz, least * 0.34, least * 0.28, true, 20);
    column(mesh(BLACK), cx, cz, least * 0.1, h - 0.2, h, 10);
  } else if (kind === 'crystal') {
    prism(
      mesh(METAL),
      /osc/.test(def.id)
        ? [
            [x0, z0],
            [x0, z1],
            [x1, z1],
            [x1, z0],
          ]
        : oval(cx, cz, w / 2, d / 2),
      0.8,
      h,
    );
  } else if (kind === 'ldr') {
    column(mesh('#e9d5a8'), cx, cz, least / 2, h - 2, h - 0.1);
    for (const at of [-0.2, 0, 0.2])
      box(
        mesh('#b4461f'),
        cx - least * 0.3,
        h - 0.1,
        cz + least * at - 0.15,
        cx + least * 0.3,
        h,
        cz + least * at + 0.15,
      );
  } else if (kind === 'disc' || kind === 'tant') {
    const colour =
      kind === 'tant'
        ? '#e8b923'
        : /ntc|ptc|therm/.test(def.id)
          ? '#3d4652'
          : /varistor/.test(def.id)
            ? '#2563a8'
            : '#e39b2d';
    prism(mesh(colour), oval(cx, cz, w / 2, d / 2), 1, h - Math.min(1, h * 0.3));
    dome(mesh(colour), cx, h - Math.min(1, h * 0.3), cz, least / 2, Math.min(1, h * 0.3));
  } else if (kind === 'relay') {
    box(mesh('#2866c4'), x0, 0.3, z0, x1, h, z1);
  } else if (kind === 'battery') {
    box(mesh('#2c3139'), x0, 0, z0, x1, h * 0.45, z1);
    const along = w >= d,
      r = Math.min(Math.min(w, d) * 0.42, h * 0.45);
    const ends = along
      ? [
          [x0 + 1, h - r, cz],
          [x1 - 1, h - r, cz],
        ]
      : [
          [cx, h - r, z0 + 1],
          [cx, h - r, z1 - 1],
        ];
    if (/coin/.test(def.id)) column(mesh('#8d97a3'), cx, cz, least * 0.42, h * 0.45, h);
    else bar(mesh('#e0a526'), ...ends, r, 16);
    if (!/coin/.test(def.id)) box(mesh('#2c3139'), cx - 0.3, h - 0.02, cz - 0.3, cx + 0.3, h, cz + 0.3);
  } else if (kind === 'sevenseg') {
    box(mesh('#15171c'), x0, 0.3, z0, x1, h - 0.1, z1);
    // the digits read along the longer side
    const along = w >= d,
      digits = /4d|56-12|tm1637/.test(def.id) ? 4 : 1,
      step = (along ? w : d) / digits,
      tall = (along ? d : w) * 0.62,
      wide = Math.min(step * 0.55, tall * 0.6);
    for (let i = 0; i < digits; i++) {
      const at = (along ? x0 : z0) + step * (i + 0.5);
      for (const [u, v, long, thick] of [
        [0, -0.5, 0.8, 0.09],
        [0, 0, 0.8, 0.09],
        [0, 0.5, 0.8, 0.09],
        [-0.45, -0.25, 0.09, 0.4],
        [0.45, -0.25, 0.09, 0.4],
        [-0.45, 0.25, 0.09, 0.4],
        [0.45, 0.25, 0.09, 0.4],
      ]) {
        const a = at + u * wide,
          b = v * tall,
          la = (long * wide) / 2,
          lb = (thick * tall) / 2;
        if (along) box(mesh(SEGMENT), a - la, h - 0.1, cz + b - lb, a + la, h, cz + b + lb);
        else box(mesh(SEGMENT), cx - b - lb, h - 0.1, a - la, cx - b + lb, h, a + la);
      }
    }
  } else if (kind === 'port') {
    box(mesh(METAL), x0, 0.2, z0, x1, h, z1);
    box(mesh('#2a3038'), x0 + w * 0.12, h * 0.25, z0, x1 - w * 0.12, h * 0.75, z0 + 0.05);
  } else module3d(s, def);
}
// Modules and boards: pin spacers, the circuit board, then what stands on it, up to the stated height
function module3d(s, def) {
  const { x0, x1, z0, z1, cx, cz, w, d, h, mesh } = s;
  const lift = Math.min(2.5, h * 0.3),
    thick = Math.min(1.6, h * 0.25),
    top = lift + thick;
  for (const [x, z] of s.pins) {
    box(mesh('#1a1d23', 'lead'), x - 1.2, 0, z - 1.2, x + 1.2, lift, z + 1.2);
    bar(mesh(GOLD, 'lead'), [x, -thick - 1.2, z], [x, top + 0.02, z], 0.35, 6);
    ring(mesh(GOLD, 'lead'), x, top + 0.03, z, 0.8, 0, true);
  }
  box(mesh(pcbColour(def)), x0, lift, z0, x1, top, z1);
  const part = (colour, fx, fz, fw, fd, up) =>
    box(mesh(colour), x0 + w * fx, top, z0 + d * fz, x0 + w * (fx + fw), top + (h - top) * up, z0 + d * (fz + fd));
  const id = def.id,
    board = def.cat === 'board' || /devkit|d1-mini|xiao|nodemcu|esp32-cam/.test(id);
  if (s.kind === 'screen') part('#06121f', 0.06, 0.18, 0.88, 0.72, 1);
  else if (s.kind === 'matrix') {
    part('#14181e', 0, 0, 1, 1, 0.9);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        column(
          mesh('#8d2b2b'),
          x0 + (w * (i + 0.5)) / 4,
          z0 + (d * (j + 0.5)) / 4,
          Math.min(w, d) * 0.08,
          h - 0.5,
          h,
          8,
        );
  } else if (s.kind === 'keypad')
    for (let i = 0; i < 16; i++)
      part(i % 4 === 3 ? '#c0392f' : '#3d82f6', 0.06 + (i % 4) * 0.23, 0.06 + (i >> 2) * 0.23, 0.19, 0.19, 1);
  else if (s.kind === 'sonar' || s.kind === 'pir' || s.kind === 'motor' || s.kind === 'knob') {
    const colour = { sonar: METAL, pir: '#eef1f4', motor: METAL, knob: '#3a414b' }[s.kind],
      two = s.kind === 'sonar',
      r = Math.min(two ? w * 0.22 : w * 0.4, d * 0.45);
    for (const at of two ? [0.26, 0.74] : [0.5]) {
      column(mesh(colour), x0 + w * at, cz, r, top, h - (s.kind === 'pir' ? (h - top) * 0.5 : 0.2));
      if (s.kind === 'pir') dome(mesh(colour), cx, h - (h - top) * 0.5, cz, r, (h - top) * 0.5);
      else column(mesh('#23282f'), x0 + w * at, cz, r * 0.6, h - 0.2, h);
    }
  } else if (board) {
    part(METAL, 0.32, 0, 0.36, 0.14, 1); // the USB socket
    part(EPOXY, 0.3, 0.42, 0.4, 0.2, 0.4);
    if (/esp|wemos|pico-w|nodemcu/.test(id)) part(METAL, 0.22, 0.68, 0.56, 0.24, 0.6);
  } else {
    part(def.cat === 'sensor' ? METAL : EPOXY, 0.32, 0.3, 0.36, 0.4, 1);
    part('#c2a15a', 0.1, 0.72, 0.14, 0.14, 0.3);
    part('#2b2f36', 0.74, 0.14, 0.14, 0.14, 0.3);
  }
}

const AXIAL = new Set(['resistor', 'diode', 'inductor', 'ferrite', 'fuse', 'film']);
function draw(s, def, value) {
  const kind = s.kind,
    twoEnds = s.pins.length === 2;
  if (def.up) return standing(s, def, value);
  if (AXIAL.has(kind) && twoEnds) return axial(s, kind, def, value);
  if (kind === 'led') return ledLamp(s, def, value);
  if (kind === 'elcap') return electrolytic(s, def);
  if (kind === 'ic' || kind === 'dipsw' || kind === 'socket' || kind === 'adapter') return dip(s, kind);
  if (kind === 'to92') return to92(s);
  if (kind === 'to220' || kind === 'to126') return tab(s);
  if (kind === 'header' || kind === 'femhdr' || kind === 'boxhdr' || kind === 'jst') return header(s, kind);
  if (kind === 'resnet') return resistorNet(s);
  if (kind === 'terminal') return terminal(s);
  lump(s, kind, def);
}

// A quarter turn maps (x, z) to (-z, x), as pin holes turn on the board.
function place(parts, rot, dx, dz) {
  for (const { positions, normals } of parts.meshes)
    for (const [list, x0, z0] of [
      [positions, dx, dz],
      [normals, 0, 0],
    ])
      for (let i = 0; i < list.length; i += 3) {
        let x = list[i],
          z = list[i + 2];
        for (let turn = 0; turn < (rot & 3); turn++) [x, z] = [-z, x];
        list[i] = x + x0;
        list[i + 2] = z + z0;
      }
}
// The solid of one part where it sits, or null when there is nothing to draw: an unknown part, or one with no place
export function partNode(part, cat) {
  const def = cat.get(part.id) && partDef(part, cat),
    b = def?.g?.body;
  if (!b || !Number.isFinite(part.x) || !Number.isFinite(part.y) || !Number.isFinite(def.g.h)) return null;
  const out = node(part.ref, 'part');
  const s = {
    x0: b.x * PITCH,
    x1: (b.x + b.w) * PITCH,
    z0: b.y * PITCH,
    z1: (b.y + b.h) * PITCH,
    h: def.g.h,
    pins: (def.g.pins || []).map(([x, y]) => [x * PITCH, y * PITCH]),
    mesh: out.mesh,
    kind: def.g.pins?.length ? kindOf(def) : 'unknown',
  };
  s.w = s.x1 - s.x0;
  s.d = s.z1 - s.z0;
  s.cx = (s.x0 + s.x1) / 2;
  s.cz = (s.z0 + s.z1) / 2;
  if (s.kind === 'unknown') box(s.mesh('#5b6572'), s.x0, 0, s.z0, s.x1, s.h, s.z1);
  else draw(s, def, part.value);
  place(out, part.rot || 0, part.x * PITCH, part.y * PITCH);
  // A part on the solder side hangs under the board, mirrored in x across its own place so that it reads normally
  // from that side. Mirroring both x and y keeps the turn of every face, so the triangle winding still holds.
  if (part.side === 'bottom')
    for (const { positions, normals } of out.meshes) {
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = 2 * part.x * PITCH - positions[i];
        positions[i + 1] = -thick - positions[i + 1];
      }
      for (let i = 0; i < normals.length; i += 3) {
        normals[i] = -normals[i];
        normals[i + 1] = -normals[i + 1];
      }
    }
  return out;
}

// ---- the board and its copper ----
function boardNode(doc) {
  const { cols, rows, strip, bread } = doc.board,
    out = node('Board', 'board'),
    under = -thick,
    edge = dimsOf(doc.board).border;
  box(
    out.mesh(bread ? '#e4e1d8' : strip ? '#c39a68' : '#17503a'),
    -edge,
    under,
    -edge,
    (cols - 1) * PITCH + edge,
    0,
    (rows - 1) * PITCH + edge,
  );
  if (strip)
    for (const s of segments(doc))
      box(
        out.mesh('#d98b52'),
        (s.x0 - 0.44) * PITCH,
        under - 0.06,
        (s.y - 0.38) * PITCH,
        (s.x1 + 0.44) * PITCH,
        under,
        (s.y + 0.38) * PITCH,
      );
  for (let x = 0; x < cols; x++)
    for (let y = 0; y < rows; y++) {
      const at = [x * PITCH, y * PITCH];
      if (!strip && !bread) {
        ring(out.mesh('#c99c3f'), at[0], 0.03, at[1], 0.95, 0.45, true);
        ring(out.mesh('#cfd5db'), at[0], under - 0.03, at[1], 0.95, 0.45, false);
      }
      ring(out.mesh(HOLE), at[0], 0.02, at[1], 0.45, 0, true, 6);
      ring(out.mesh(HOLE), at[0], under - 0.08, at[1], 0.4, 0, false, 6);
    }
  if (strip)
    for (const c of doc.routes.cuts || []) {
      const x = (c.x + (c.between ? 0.5 : 0)) * PITCH;
      if (c.between)
        box(
          out.mesh('#5a3d20'),
          x - 0.25,
          under - 0.1,
          (c.y - 0.4) * PITCH,
          x + 0.25,
          under - 0.06,
          (c.y + 0.4) * PITCH,
        );
      else ring(out.mesh('#5a3d20'), x, under - 0.09, c.y * PITCH, 1.1, 0, false, 12);
    }
  for (const [x, y] of mountsOf(doc.board)) {
    ring(out.mesh('#0a0d11'), x * PITCH, 0.05, y * PITCH, MOUNT.drill / 2, 0, true, 20);
    ring(out.mesh('#0a0d11'), x * PITCH, under - 0.12, y * PITCH, MOUNT.drill / 2, 0, false, 20);
  }
  return out;
}
// joints under every pin that is in a hole, and the solder traces
function solderNode(doc, cat) {
  const out = node('Solder', 'solder'),
    under = -thick,
    m = () => out.mesh(SOLDER);
  const { cols, rows } = doc.board;
  for (const part of doc.parts) {
    if (!cat.get(part.id) || !Number.isFinite(part.x) || !Number.isFinite(part.y)) continue;
    for (const { x, y } of pinHoles(part, cat)) {
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      column(m(), x * PITCH, y * PITCH, 0.8, under - 0.45, under, 8);
      column(m(), x * PITCH, y * PITCH, 0.45, under - 0.9, under - 0.45, 8);
    }
  }
  for (const t of doc.routes.traces) {
    const at = t.cells.map(([x, y]) => [x * PITCH, under - 0.4, y * PITCH]);
    at.forEach((p, i) => {
      column(m(), p[0], p[2], 0.6, under - 0.75, under, 8);
      if (i) bar(m(), at[i - 1], p, 0.4, 6);
    });
  }
  return out;
}
// Jumpers are soldered on the solder side, each a little deeper than the one before so crossings stay readable
// On a breadboard they plug in from the top instead, each arching a little higher.
function wireNodes(doc, cat) {
  const { bread } = doc.board,
    paths = wirePaths(doc, cat);
  return doc.routes.wires.map((w, i) => {
    const out = node(`W${i + 1}`, 'wire'),
      face = bread ? 0 : -thick,
      deep = bread ? 1.4 + (i % 4) * 0.5 : -thick - 1.4 - (i % 4) * 0.5,
      colour = wireColour(doc, w.net, w).hex;
    // the same way round other things, with the same corners, as on the flat board
    const run = paths[i].map(([x, y]) => [x * PITCH, y * PITCH]);
    for (const [x, z] of [run[0], run.at(-1)]) {
      bar(out.mesh(LEAD), [x, face, z], [x, deep, z], 0.3, 6);
      if (!bread) column(out.mesh(SOLDER), x, z, 0.8, face - 0.5, face, 8);
    }
    for (let k = 1; k < run.length; k++)
      bar(out.mesh(colour), [run[k - 1][0], deep, run[k - 1][1]], [run[k][0], deep, run[k][1]], 0.5, 8);
    return out;
  });
}

export function buildScene(doc, cat) {
  thick = dimsOf(doc.board).thickness;
  const parts = [];
  for (const part of doc.parts) {
    if (part.onCase) continue; // it hangs on the case, not on the board
    const solid = partNode(part, cat);
    if (!solid) continue;
    solid.tall = !!doc.board.maxH && partDef(part, cat).g.h > doc.board.maxH;
    parts.push(solid);
  }
  const solder = doc.board.bread ? [] : [solderNode(doc, cat)];
  const nodes = [boardNode(doc), ...parts, ...solder, ...wireNodes(doc, cat)];
  return {
    nodes: nodes.filter(n => n.meshes.length).map(({ mesh, ...rest }) => rest),
    size: { w: doc.board.cols * PITCH, d: doc.board.rows * PITCH },
    centre: [((doc.board.cols - 1) * PITCH) / 2, -thick / 2, ((doc.board.rows - 1) * PITCH) / 2],
  };
}
