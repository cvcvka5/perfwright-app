// Parts the user describes: pins, row spacing and body size. Kept apart from the checked catalogue.
import { UNIT } from './doc.mjs';
import { cleanText } from './util.mjs';
import { parseProject } from './project.mjs';

export const PIN_ROLES = ['power', 'ground', 'in', 'out', 'io', 'passive', 'nc'];
export function guessRole(name) {
  const n = String(name).trim();
  if (/^(VCC|VDD|VIN|AVCC|V\+|VBUS|\+?\d+V\d*|\+?\d\.\dV)$/i.test(n)) return 'power';
  if (/^(GND|AGND|DGND|VSS|0V|G)$/i.test(n)) return 'ground';
  if (/^(NC|N\/C|-)$/i.test(n)) return 'nc';
  if (/^(IN\d*|EN|CS|CLK|SCK|SCLK|MOSI|DIN|RX|TRIG|RST|RESET)$/i.test(n)) return 'in';
  if (/^(OUT\d*|DOUT|MISO|TX|ECHO|INT|IRQ)$/i.test(n)) return 'out';
  if (/^(SDA|IO\d*|D\d+|GPIO?\d+)$/i.test(n)) return 'io';
  return 'passive';
}
const fail = what => {
  throw new Error(what);
};
const range = (v, lo, hi, what) =>
  Number.isFinite(+v) && +v >= lo && +v <= hi ? +v : fail(`${what} must be between ${lo} and ${hi}`);
const whole = (v, lo, hi, what) =>
  Number.isInteger(+v) ? range(v, lo, hi, what) : fail(`${what} must be a whole number`);

// The values of a part of your own that can be changed while it is simulated: each drives one pin with a voltage that
// runs from `low` at `min` to `high` at `max`.
function readings(list, pins) {
  if (!Array.isArray(list) || !list.length) return [];
  if (!pins.some(p => p.role === 'ground')) fail('A part with values needs a GND pin');
  return list.slice(0, 4).map(r => {
    if (!r || typeof r !== 'object') fail('Give each value a name');
    const name = cleanText(r.name).slice(0, 20) || fail('Give each value a name'),
      min = range(r.min, -1e6, 1e6, `The smallest ${name}`),
      max = range(r.max, -1e6, 1e6, `The largest ${name}`),
      pin = whole(r.pin, 1, 80, `The pin of ${name}`);
    if (max <= min) fail(`The largest ${name} must be larger than the smallest`);
    if (!pins[pin - 1] || ['power', 'ground', 'nc'].includes(pins[pin - 1].role)) fail(`${name} needs a signal pin`);
    return {
      name,
      unit: cleanText(r.unit).slice(0, 8),
      min,
      max,
      usual: Math.min(max, Math.max(min, +r.usual || min)),
      pin,
      low: range(r.low, 0, 24, `The voltage of the smallest ${name}`),
      high: range(r.high, 0, 24, `The voltage of the largest ${name}`),
    };
  });
}

// spec: { name, rows: 1|2, count (pins per row), spacing (holes between rows), look: 'module'|'chip', edge: 'centre'|'above'|'below',
//         width, length, height (mm), pins: [{ name, role }] }. Pin 1 is top left; two rows count down the left and up the right.
export function makeOwn(spec, id) {
  if (!spec || typeof spec !== 'object') fail('Describe the part: name, pins and sizes');
  const name = cleanText(spec.name) || fail('Give the part a name'),
    rows = whole(spec.rows, 1, 2, 'Rows'),
    count = whole(spec.count, 1, 40, 'Pins per row');
  const spacing = rows === 2 ? whole(spec.spacing, 1, 40, 'Row spacing') : 0,
    total = rows * count;
  const w = range(spec.width, 1, 150, 'Width') / UNIT,
    h = range(spec.length, 1, 150, 'Length') / UNIT,
    tall = range(spec.height, 0.5, 100, 'Height');
  if (!Array.isArray(spec.pins) || spec.pins.length !== total) fail(`This part needs ${total} pins`);
  const pins = spec.pins.map((p, i) => ({
    n: i + 1,
    name: cleanText(p?.name).slice(0, 14) || String(i + 1),
    role: PIN_ROLES.includes(p?.role) ? p.role : guessRole(p?.name),
  }));
  const reads = readings(spec.readings, pins);
  const link = String(spec.link ?? '').trim();
  if (link && !/^https?:\/\/[^\s"'<>`\\]{3,300}$/.test(link)) fail('The datasheet link must start with https://');
  const at =
    rows === 1 ? pins.map((_, i) => [i, 0]) : pins.map((_, i) => (i < count ? [0, i] : [spacing, total - 1 - i]));
  const [sx, sy] = rows === 1 ? [count - 1, 0] : [spacing, count - 1];
  if (w < sx || h < sy)
    fail(
      `The body is smaller than the pins: at least ${(sx * UNIT + 0.1).toFixed(1)} x ${(sy * UNIT + 0.1).toFixed(1)} mm`,
    );
  const edge = rows === 1 && ['above', 'below'].includes(spec.edge) ? spec.edge : 'centre',
    r = v => Math.round(v * 1000) / 1000;
  const y = edge === 'above' ? 0.5 - h : edge === 'below' ? -0.5 : sy / 2 - h / 2;
  return {
    id,
    name,
    cat: 'own',
    desc: 'Your own part',
    fp: spec.look === 'chip' && rows === 2 ? 'dip' + total : 'own',
    flag: 'own',
    ...(link ? { sheet: { url: link } } : {}),
    verified: 'your-own-part',
    pins,
    ...(reads.length ? { reads } : {}),
    g: { pins: at, body: { x: r(sx / 2 - w / 2), y: r(y), w: r(w), h: r(h) }, h: tall, dims: 'own' },
    spec: {
      name,
      rows,
      count,
      spacing,
      look: spec.look === 'chip' ? 'chip' : 'module',
      edge,
      width: +spec.width,
      length: +spec.length,
      height: tall,
      ...(link ? { link } : {}),
      ...(reads.length ? { readings: reads } : {}),
      pins: pins.map(({ name, role }) => ({ name, role })),
    },
  };
}
export function addOwn(cat, def) {
  const i = cat.parts.findIndex(p => p.id === def.id);
  if (i < 0) cat.parts.push(def);
  else cat.parts[i] = def;
  cat.byId.set(def.id, def);
}
export function dropOwn(cat, id) {
  const i = cat.parts.findIndex(p => p.id === id);
  if (i >= 0) cat.parts.splice(i, 1);
  cat.byId.delete(id);
}
export function freeOwnId(cat) {
  let n = 1;
  while (cat.get('own-' + n)) n++;
  return 'own-' + n;
}
export const ownParts = cat => cat.parts.filter(p => p.cat === 'own');
export const ownUsed = (doc, cat) =>
  ownParts(cat)
    .filter(p => doc.parts.some(q => q.id === p.id))
    .map(p => ({ id: p.id, ...p.spec }));

// Reads a project file that may carry its own parts. A part that clashes with a different one of yours gets a new id.
// Returns { doc, added } and adds the new parts to the catalogue only when the whole file is valid.
export function parseWithOwn(text, cat) {
  let j;
  try {
    j = JSON.parse(text.replace(/^\ufeff/, '')); // some Windows editors put a mark in front
  } catch {
    throw new Error('Not a valid Perfwright project: the file is cut off or not JSON');
  }
  const ids = new Map(),
    added = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  try {
    if (j?.own != null) {
      if (!Array.isArray(j.own) || j.own.length > 200) throw new Error('Not a valid Perfwright project: own parts');
      for (const s of j.own) {
        if (!/^own-\d{1,6}$/.test(s?.id)) throw new Error('Not a valid Perfwright project: own part id');
        const def = makeOwn(s, s.id),
          mine = ownParts(cat).find(p => same(p.spec, def.spec));
        if (mine) {
          ids.set(s.id, mine.id);
          continue;
        }
        def.id = cat.get(s.id) ? freeOwnId(cat) : s.id;
        ids.set(s.id, def.id);
        addOwn(cat, def);
        added.push(def);
      }
      if (Array.isArray(j.parts)) j.parts = j.parts.map(p => (ids.has(p?.id) ? { ...p, id: ids.get(p.id) } : p));
    }
    return { doc: parseProject(j, cat), added };
  } catch (e) {
    for (const d of added) dropOwn(cat, d.id);
    throw e;
  }
}
