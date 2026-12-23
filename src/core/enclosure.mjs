// The case: stock boxes, where the parts and the board sit in it, what collides, and the drill template.
import { PITCH, partDef } from './doc.mjs';
import { boardSize, dimsOf } from './dims.mjs';
import { clone, esc } from './util.mjs';

// All sizes are in mm. Box sizes and hole diameters are read from the manufacturer's drawing named beside them.
// l, w, h: outside, lid on. il, iw, ih: the room inside. floor: thickness of the face opposite the lid.
const HAMMOND = 'https://www.hammfg.com/files/parts/pdf/';
const box = (id, maker, [l, w, h], [il, iw, ih], floor, source) => ({ id, maker, l, w, h, il, iw, ih, floor, source });
export const BOXES = [
  box('1590A', 'Hammond', [92.6, 38.5, 31], [87.8, 33.7, 27], 1.6, HAMMOND + '1590A.pdf'),
  box('1590B', 'Hammond', [112.4, 60.5, 31], [107.05, 55.45, 27], 2, HAMMOND + '1590B.pdf'),
  box(
    '125B',
    'Tayda',
    [122.1, 67, 39.3],
    [115.4, 60.3, 33],
    2.3,
    'https://www.taydaelectronics.com/datasheets/files/TAYDA-A-5165.pdf',
  ),
  box('1590N1', 'Hammond', [121.2, 65.5, 39.8], [115.91, 60.21, 35.3], 1.6, HAMMOND + '1590N1.pdf'),
  box('1590BB', 'Hammond', [119.5, 94, 34], [112.66, 87.16, 29.75], 2.25, HAMMOND + '1590BB.pdf'),
  box('1591B', 'Hammond ABS', [112, 62, 30.8], [105.78, 55.78, 26.9], 2, HAMMOND + '1591BBK.pdf'),
  box('1591C', 'Hammond ABS', [120, 65, 39.8], [113.53, 58.53, 35.9], 2, HAMMOND + '1591CBK.pdf'),
  box('1591D', 'Hammond ABS', [150, 80, 50], [143.61, 73.61, 46.1], 2, HAMMOND + '1591DBK.pdf'),
];
// What a part needs in the panel: the hole, and where a drawing shows it, the room of the body behind the panel
// as [left, top, right, bottom] around the hole and its depth.
const E_SWITCH = 'https://configured-product-images.s3.amazonaws.com/Datasheets/100.pdf';
const VCC = 'https://www.newark.com/pdfs/techarticles/vcc/VCC2007Catalog.pdf';
export const PANEL = {
  'pot-panel': {
    d: 7.1,
    as: 'Alpha RV16AF-20, M7 bushing (the bore of its washer)',
    source: 'https://www.taydaelectronics.com/datasheets/files/RV16AF-20-15R-A.pdf',
    body: [-8.5, -8.5, 8.5, 12.5],
    depth: 9.1,
  },
  'dc-jack-panel': {
    d: 8,
    as: 'Switchcraft 721A',
    source: 'https://www.switchcraft.com/assets/1/24/721A_CD.PDF',
    body: [-5.5, -5.5, 5.5, 5.5],
    depth: 15.34,
  },
  'toggle-spdt': {
    d: 6.35,
    as: 'E-Switch 100 series, 1/4 inch bushing',
    source: E_SWITCH,
    body: [-3.43, -6.35, 3.43, 6.35],
    depth: 8.89,
  },
  'led-5mm': { d: 6.35, as: 'VCC CLIPMOUNT holder for 5 mm LEDs', source: VCC },
  'led-3mm': { d: 4.34, as: 'VCC mount for 3 mm LEDs', source: VCC },
};

export const FACES = ['top', 'lid', 'front', 'back', 'left', 'right'];
export const FACE_NAMES = {
  top: 'Top (closed face of the box)',
  lid: 'Lid',
  front: 'Front side',
  back: 'Back side',
  left: 'Left end',
  right: 'Right end',
};
// Under the board: room for the solder joints. The board is taken as 1.6 mm thick.
const STANDOFF = 3;
const SLACK = 30; // mm of lead on top of the shortest way, for bends and both joints
const UNKNOWN_DEPTH = 10; // how far behind the panel to aim a lead at a part with no drawing

export function boxOf(enclosure) {
  if (!enclosure) return null;
  if (enclosure.box !== 'custom') return BOXES.find(b => b.id === enclosure.box) || null;
  const { l, w, h, wall } = enclosure.size;
  return { id: 'custom', maker: '', l, w, h, il: l - 2 * wall, iw: w - 2 * wall, ih: h - 2 * wall, floor: wall };
}
// The face as it is drawn, seen from outside: [width, height].
export function faceSize(box, face) {
  if (face === 'top' || face === 'lid') return [box.l, box.w];
  return face === 'front' || face === 'back' ? [box.l, box.h] : [box.w, box.h];
}
// A point of a face, `deep` mm behind its outside, in the space of the box: X along the length, Y along the width,
// Z from the outside of the top towards the lid. x and y are from the middle of the face, seen from outside.
function inSpace(box, face, x, y, deep) {
  const z = box.h / 2 + y;
  if (face === 'top') return [x, y, deep];
  if (face === 'lid') return [-x, y, box.h - deep];
  if (face === 'front') return [x, box.w / 2 - deep, z];
  if (face === 'back') return [-x, deep - box.w / 2, z];
  if (face === 'left') return [deep - box.l / 2, x, z];
  return [box.l / 2 - deep, -x, z];
}
// how thick the wall behind a face is
const wallOf = (box, face) => {
  if (face === 'top') return box.floor;
  if (face === 'lid') return box.h - box.floor - box.ih;
  return face === 'front' || face === 'back' ? (box.w - box.iw) / 2 : (box.l - box.il) / 2;
};
const room = (a, b) => ({ min: a.map((v, i) => Math.min(v, b[i])), max: a.map((v, i) => Math.max(v, b[i])) });
const meet = (a, b) => a.min.every((v, i) => v < b.max[i] - 0.1 && b.min[i] < a.max[i] - 0.1);
const within = (a, b) => a.min.every((v, i) => v > b.min[i] - 0.1 && a.max[i] < b.max[i] + 0.1);
const cavity = b => ({ min: [-b.il / 2, -b.iw / 2, b.floor], max: [b.il / 2, b.iw / 2, b.floor + b.ih] });

const places = doc => doc.enclosure?.place || {};
const onCase = doc => doc.parts.filter(p => p.onCase);
export function holeOf(doc, part) {
  const own = places(doc)[part.ref]?.d;
  if (own) return { d: own, source: '' };
  const known = PANEL[part.id];
  return known ? { d: known.d, source: known.source } : null;
}
// the room the body of a placed part takes inside, or null when no drawing gives it
function bodyRoom(b, part, place) {
  const known = PANEL[part.id];
  if (!known?.body) return null;
  const [x0, y0, x1, y1] = known.body,
    wall = wallOf(b, place.face);
  return room(
    inSpace(b, place.face, place.x + x0, place.y + y0, wall),
    inSpace(b, place.face, place.x + x1, place.y + y1, wall + known.depth),
  );
}

const tallest = (doc, cat) =>
  Math.max(0, ...doc.parts.filter(p => !p.onCase && cat.get(p.id)).map(p => partDef(p, cat).g.h));
export { boardSize };
const boardPlace = doc => ({ face: 'lid', x: 0, y: 0, ...doc.enclosure?.board });
// A point of the board, given in holes, in the space of the box. The components look away from the face the board
// is fixed to, so seen from that side of the box the board is the right way round.
function boardPoint(doc, b, [hx, hy], above) {
  const at = boardPlace(doc),
    [cx, cy] = inSpace(b, at.face, at.x, at.y, 0);
  let u = (hx - (doc.board.cols - 1) / 2) * PITCH,
    v = (hy - (doc.board.rows - 1) / 2) * PITCH;
  if (at.turn) [u, v] = [-v, u];
  const deep = wallOf(b, at.face) + above;
  return [at.face === 'lid' ? cx + u : cx - u, cy + v, at.face === 'lid' ? b.h - deep : deep];
}
function boardRoom(doc, cat, b) {
  const [w, h] = boardSize(doc.board),
    edge = dimsOf(doc.board).border / PITCH,
    last = [doc.board.cols - 1 + edge, doc.board.rows - 1 + edge],
    height = STANDOFF + dimsOf(doc.board).thickness + tallest(doc, cat);
  return { ...room(boardPoint(doc, b, [-edge, -edge], 0), boardPoint(doc, b, last, height)), w, h, height };
}

// How long the lead from a part to its pad should be, to the next 10 mm. 0 while the part has no place in a box.
export function leadLength(doc, part, pad) {
  const b = boxOf(doc.enclosure),
    place = places(doc)[part.ref];
  if (!b || !place) return 0;
  const depth = PANEL[part.id]?.depth ?? UNKNOWN_DEPTH,
    from = inSpace(b, place.face, place.x, place.y, wallOf(b, place.face) + depth),
    to = boardPoint(doc, b, pad, STANDOFF + dimsOf(doc.board).thickness),
    way = from.reduce((sum, v, i) => sum + Math.abs(v - to[i]), 0); // leads follow the walls, not the diagonal
  return Math.ceil((way + SLACK) / 10) * 10;
}

const edit = (doc, change) => {
  const d = clone(doc);
  change(d);
  return d;
};
export const setBox = (doc, id, size) =>
  edit(doc, d => {
    if (!id) return delete d.enclosure;
    d.enclosure = { ...d.enclosure, box: id, place: d.enclosure?.place || {} };
    if (id === 'custom') d.enclosure.size = size || d.enclosure.size || { l: 120, w: 80, h: 40, wall: 2 };
    else delete d.enclosure.size;
  });
const tidy = v => Math.round(v * 10) / 10;
// Sets where a part sits: any of face, x, y (mm from the middle of the face) and d (its hole).
export const placePart = (doc, ref, at) =>
  edit(doc, d => {
    const next = { face: 'top', x: 0, y: 0, ...d.enclosure.place[ref], ...at };
    next.x = tidy(next.x);
    next.y = tidy(next.y);
    if (!next.d) delete next.d;
    d.enclosure.place[ref] = next;
  });
export const placeBoard = (doc, at) =>
  edit(doc, d => {
    d.enclosure.board = { ...boardPlace(d), ...at };
    if (!d.enclosure.board.turn) delete d.enclosure.board.turn;
  });

const GAP = 3; // mm kept free between bodies when parts are placed for you, for knobs and fingers
const size = part => {
  const [x0, y0, x1, y1] = PANEL[part.id]?.body || [-6, -6, 6, 6];
  return [x1 - x0, y1 - y0];
};
// Gives every case part that has no place one: controls on the top, jacks on the sides.
export function arrangeCase(doc, cat) {
  const b = boxOf(doc.enclosure);
  if (!b) return doc;
  let d = doc;
  const solid = [];
  const taken = ([ref, at]) => {
    const part = d.parts.find(p => p.ref === ref);
    return part && bodyRoom(b, part, at);
  };
  for (const part of onCase(doc)) {
    if (places(d)[part.ref]) continue;
    const def = cat.get(part.id),
      jack = def.cat === 'connector' || def.cat === 'power',
      faces = jack ? ['right', 'left', 'back', 'front', 'top'] : ['top', 'front', 'back', 'left', 'right'],
      [w, h] = size(part);
    let spot = null;
    for (const face of faces) {
      const [fw, fh] = faceSize(b, face),
        xs = [...Array(Math.ceil(fw)).keys()].map(i => i - Math.floor(fw / 2)),
        ys = [...Array(Math.ceil(fh)).keys()].map(i => i - Math.floor(fh / 2)),
        // controls line up in the upper half of a face, jacks in the middle of a side
        row = jack ? 0 : -fh / 5,
        spots = xs.flatMap(x => ys.map(y => [x, y])).sort((p, q) => score(p, row) - score(q, row));
      for (const [x, y] of spots) {
        if (Math.abs(x) + w / 2 + 2 > fw / 2 || Math.abs(y) + h / 2 > fh / 2) continue;
        const at = { face, x, y },
          body = bodyRoom(b, part, at) || room(inSpace(b, face, x - 4, y - 4, 2), inSpace(b, face, x + 4, y + 4, 8)),
          wide = { min: body.min.map(v => v - GAP), max: body.max.map(v => v + GAP) };
        if (!within(body, cavity(b))) continue;
        const others = [...Object.entries(places(d)).map(taken), ...solid].filter(Boolean);
        if (others.some(o => meet(wide, o))) continue;
        spot = at;
        solid.push(body);
        break;
      }
      if (spot) break;
    }
    d = placePart(d, part.ref, spot || { face: faces[0], x: 0, y: 0 });
  }
  return d;
}
const score = ([x, y], row) => Math.abs(y - row) * 4 + Math.abs(x);

// What would go wrong when building it: [{ sev, msg, refs }].
export function checkEnclosure(doc, cat) {
  const b = boxOf(doc.enclosure),
    out = [];
  if (!b) return out;
  const warn = (msg, refs = []) => out.push({ sev: 'warning', msg, refs });
  const placed = onCase(doc).map(part => ({ part, at: places(doc)[part.ref] }));
  for (const { part, at } of placed) {
    if (!at) {
      warn(`${part.ref} has no place on the case yet.`, [part.ref]);
      continue;
    }
    const hole = holeOf(doc, part),
      r = (hole?.d || 0) / 2,
      body = bodyRoom(b, part, at);
    if (!hole) warn(`${part.ref}: enter the diameter of its hole, no drawing for this part is built in.`, [part.ref]);
    const [fw, fh] = faceSize(b, at.face);
    if (Math.abs(at.x) + r > fw / 2 || Math.abs(at.y) + r > fh / 2)
      warn(`${part.ref}: its hole runs off the ${at.face} face.`, [part.ref]);
    else if (
      !within(
        room(
          inSpace(b, at.face, at.x - r, at.y - r, wallOf(b, at.face)),
          inSpace(b, at.face, at.x + r, at.y + r, wallOf(b, at.face)),
        ),
        cavity(b),
      )
    )
      warn(`${part.ref}: its hole runs into a wall, the floor or the lid of the box.`, [part.ref]);
    if (body && !within(body, cavity(b)))
      warn(`${part.ref}: its body does not fit inside the box there (too near a wall, or too deep).`, [part.ref]);
  }
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const [p, q] = [placed[i], placed[j]];
      if (!p.at || !q.at) continue;
      const a = bodyRoom(b, p.part, p.at),
        c = bodyRoom(b, q.part, q.at),
        near =
          p.at.face === q.at.face &&
          Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y) <
            ((holeOf(doc, p.part)?.d || 0) + (holeOf(doc, q.part)?.d || 0)) / 2 + 1;
      if (near || (a && c && meet(a, c)))
        warn(`${p.part.ref} and ${q.part.ref} are in each other's way.`, [p.part.ref, q.part.ref]);
    }
  const board = boardRoom(doc, cat, b),
    mm = v => +v.toFixed(1);
  if (!within(board, cavity(b)))
    warn(
      `The board does not fit there: it is ${mm(board.w)} x ${mm(board.h)} mm and ${mm(board.height)} mm high with its parts, the box has ${b.il} x ${b.iw} x ${b.ih} mm inside.`,
    );
  else
    for (const { part, at } of placed) {
      const body = at && bodyRoom(b, part, at);
      if (body && meet(body, board)) warn(`${part.ref} collides with the board or a part on it.`, [part.ref]);
    }
  return out;
}

// One face as SVG inside a drawing in mm, with its top left corner at (left, top).
export function faceSvg(doc, face, left = 0, top = 0) {
  const b = boxOf(doc.enclosure),
    [w, h] = faceSize(b, face),
    cx = left + w / 2,
    cy = top + h / 2,
    n = v => +v.toFixed(2);
  // the reference above the hole and its size below, so that neighbours do not run into each other
  const label = (x, y, words) =>
    `<text x="${x}" y="${y}" font-size="2.8" text-anchor="middle" font-family="sans-serif">${words}</text>`;
  const holes = onCase(doc)
    .filter(part => places(doc)[part.ref]?.face === face)
    .map(part => {
      const at = places(doc)[part.ref],
        d = holeOf(doc, part)?.d,
        x = n(cx + at.x),
        y = n(cy + at.y),
        r = d ? d / 2 : 2;
      return `<g class="drill"><circle data-hole="${part.ref}" cx="${x}" cy="${y}" r="${n(r)}" fill="none" stroke="#000" stroke-width=".25"${d ? '' : ' stroke-dasharray="1 1"'}/><path d="M${n(x - r - 2)} ${y}h${n(2 * r + 4)}M${x} ${n(y - r - 2)}v${n(2 * r + 4)}" stroke="#000" stroke-width=".13" fill="none"/>${label(x, n(y - r - 3), part.ref)}${label(x, n(y + r + 5), d ? d + ' mm' : '?')}</g>`;
    });
  return `<rect x="${n(left)}" y="${n(top)}" width="${w}" height="${h}" fill="none" stroke="#000" stroke-width=".3"/><path d="M${n(cx)} ${n(top)}v${h}M${n(left)} ${n(cy)}h${w}" stroke="#000" stroke-width=".1" stroke-dasharray="3 1 .5 1" fill="none"/>${holes.join('')}`;
}
const drilled = doc => FACES.filter(face => onCase(doc).some(p => places(doc)[p.ref]?.face === face));
const CHECK = y =>
  `<path d="M10 ${y}h50M10 ${y - 1.5}v3M60 ${y - 1.5}v3" stroke="#000" stroke-width=".3" fill="none"/><text x="62" y="${y + 1}" font-size="3" font-family="sans-serif">This line must measure 50 mm.</text>`;
const svgPage = (width, height, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/>${inner}</svg>`;

// The drill template 1:1: every face that gets a hole, each to be cut out and taped to the box.
export function drillSvg(doc, cat, title = 'board') {
  const b = boxOf(doc.enclosure),
    width = 210;
  let y = 30;
  const faces = drilled(doc).map(face => {
    const [w, h] = faceSize(b, face),
      top = y + 6;
    y = top + h + 8;
    return `<text x="10" y="${top - 2}" font-size="3.5" font-weight="bold" font-family="sans-serif">${FACE_NAMES[face]}, seen from outside, ${w} x ${h} mm</text>${faceSvg(doc, face, 10, top)}`;
  });
  return svgPage(
    width,
    Math.max(60, Math.ceil(y)),
    `<text x="10" y="12" font-size="5.5" font-weight="bold" font-family="sans-serif">Drill template for ${esc(title)}, box ${esc(b.id)}</text>${CHECK(22)}${faces.join('')}`,
  );
}
// The same to print: true size, one face never split over two pages, with the holes listed and their sources.
export function drillSheet(doc, cat, title = 'board') {
  const b = boxOf(doc.enclosure);
  const faces = drilled(doc).map(face => {
    const [w, h] = faceSize(b, face);
    return `<figure><figcaption>${FACE_NAMES[face]}, seen from outside, ${w} x ${h} mm</figcaption>${svgPage(w + 2, h + 2, faceSvg(doc, face, 1, 1))}</figure>`;
  });
  const sources = new Map();
  const rows = onCase(doc)
    .filter(p => places(doc)[p.ref])
    .map(p => {
      const at = places(doc)[p.ref],
        hole = holeOf(doc, p);
      if (hole?.source) sources.set(PANEL[p.id].as, hole.source);
      return `<tr><td>${p.ref}</td><td>${at.face}</td><td>${at.x}</td><td>${at.y}</td><td>${hole ? hole.d + ' mm' : 'not set'}</td></tr>`;
    });
  if (b.source) sources.set(`${b.maker} ${b.id} box`, b.source);
  const warnings = checkEnclosure(doc, cat).map(w => `<li>${esc(w.msg)}</li>`);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}, drill template</title><style>
  body { margin: 0; padding: 8mm; color: #000; background: #fff; font: 10pt/1.4 system-ui, sans-serif }
  h1 { font-size: 16pt; margin: 0 0 3mm }
  figure { margin: 0 0 6mm; break-inside: avoid }
  figure svg, .check svg { display: block }
  table { border-collapse: collapse; margin-top: 4mm } td, th { border: 0.2mm solid #888; padding: 1mm 3mm; text-align: left }
  @page { margin: 8mm }
</style></head><body>
<h1>Drill template for ${esc(title)}, box ${esc(b.id)}</h1>
<p>Print at 100 %, not "fit to page", and measure the line below before you mark anything.</p>
<div class="check">${svgPage(120, 8, CHECK(4))}</div>
${faces.join('\n')}
${warnings.length ? `<ul>${warnings.join('')}</ul>` : ''}
<table><tr><th>Part</th><th>Face</th><th>x (mm from middle)</th><th>y (mm from middle)</th><th>Hole</th></tr>${rows.join('')}</table>
<p>Sizes come from these drawings:</p><ul>${[...sources].map(([what, url]) => `<li>${esc(what)}: ${esc(url)}</li>`).join('')}</ul>
</body></html>
`;
}

// The case as it is kept in a project file. Returns it cleaned, or calls fail.
export function readEnclosure(json, fail) {
  const bad = () => fail('the case settings');
  const num = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? v : bad());
  const object = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : bad());
  const e = object(json);
  if (e.box !== 'custom' && !BOXES.some(b => b.id === e.box)) bad();
  const out = { box: e.box, place: {} };
  if (e.box === 'custom') {
    const s = object(e.size);
    out.size = { l: num(s.l, 20, 600), w: num(s.w, 20, 600), h: num(s.h, 10, 300), wall: num(s.wall, 0.5, 8) };
  }
  if (e.board != null) {
    const at = object(e.board);
    if (at.face !== 'top' && at.face !== 'lid') bad();
    out.board = { face: at.face, x: num(at.x, -300, 300), y: num(at.y, -300, 300) };
    if (at.turn === true) out.board.turn = true;
  }
  for (const [ref, value] of Object.entries(object(e.place ?? {})).slice(0, 1000)) {
    const at = object(value);
    if (!/^[A-Za-z]{1,6}\d{1,4}$/.test(ref) || !FACES.includes(at.face)) bad();
    out.place[ref] = { face: at.face, x: num(at.x, -300, 300), y: num(at.y, -300, 300) };
    if (at.d != null) out.place[ref].d = num(at.d, 1, 60);
  }
  return out;
}
