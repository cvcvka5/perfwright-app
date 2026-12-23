// The footprint of one part as a sheet to print at true size: lay the module on it and see whether it fits.
import { PITCH } from './doc.mjs';
import { esc } from './util.mjs';

const WIDE = 210,
  HIGH = 297;
const n2 = v => Math.round(v * 100) / 100;

export function footprintSheet(def) {
  const { pins, body } = def.g,
    xs = [...pins.map(p => p[0]), body.x, body.x + body.w],
    ys = [...pins.map(p => p[1]), body.y, body.y + body.h];
  // the drawing in the middle of the upper part of the page
  const left = (WIDE - (Math.max(...xs) - Math.min(...xs)) * PITCH) / 2 - Math.min(...xs) * PITCH,
    top = 46 - Math.min(...ys) * PITCH;
  const X = x => n2(left + x * PITCH),
    Y = y => n2(top + y * PITCH);
  const text = (x, y, s, size = 3.5, more = '') =>
    `<text x="${n2(x)}" y="${n2(y)}" font-family="sans-serif" font-size="${size}" ${more}>${esc(s)}</text>`;
  const holes = pins.map(([x, y], i) => {
    const mark =
      i === 0
        ? `<rect x="${n2(X(x) - 1.1)}" y="${n2(Y(y) - 1.1)}" width="2.2" height="2.2" fill="none" stroke="#000" stroke-width=".25"/>`
        : '';
    return `${mark}<circle class="hole" cx="${X(x)}" cy="${Y(y)}" r=".5" fill="none" stroke="#000" stroke-width=".25"/>${text(X(x), Y(y) - 1.4, def.pins[i].n, 1.3, 'text-anchor="middle"')}`;
  });
  const under = Math.max(Y(Math.max(...ys)) + 14, 90),
    columns = def.pins.length > 20 ? 4 : 2,
    rows = Math.ceil(def.pins.length / columns);
  const names = def.pins.map((p, i) =>
    text(20 + Math.floor(i / rows) * (170 / columns), under + 36 + (i % rows) * 5, `${p.n} ${p.name}`, 3.2),
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}mm" height="${HIGH}mm" viewBox="0 0 ${WIDE} ${HIGH}">`,
    `<rect width="${WIDE}" height="${HIGH}" fill="#fff"/>`,
    text(20, 18, `${def.name}: footprint at true size, component side`, 5),
    text(20, 25, 'Print at 100 %, not "fit to page". The square marks pin 1.'),
    `<rect x="${X(body.x)}" y="${Y(body.y)}" width="${n2(body.w * PITCH)}" height="${n2(body.h * PITCH)}" fill="none" stroke="#000" stroke-width=".2" stroke-dasharray="2 1"/>`,
    ...holes,
    text(
      20,
      under,
      `Body ${(body.w * PITCH).toFixed(1)} x ${(body.h * PITCH).toFixed(1)} mm, ${def.g.h} mm high. Holes are ${PITCH} mm apart.`,
    ),
    `<line class="check" x1="20" y1="${under + 14}" x2="70" y2="${under + 14}" stroke="#000" stroke-width=".3"/>`,
    `<path d="M20 ${under + 11}v6M70 ${under + 11}v6" stroke="#000" stroke-width=".3"/>`,
    text(20, under + 22, 'This line is 50 mm long. Measure it before you trust the drawing.'),
    ...names,
    '</svg>',
  ].join('');
}
