// Draws the README's charts from the part catalogue, so the numbers in them cannot go stale.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isSimulated, makeCatalog } from '../src/core/index.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = file => JSON.parse(fs.readFileSync(root + file, 'utf8'));
const GROUPS = {
  Connectors: ['connector', 'adapter'],
  'Logic and interface': ['logic', 'ic', 'timer', 'memory', 'rtc', 'interface'],
  Sensors: ['sensor'],
  'Boards and modules': ['mcu', 'board', 'module'],
  'R, C, diodes, LEDs': ['passive', 'diode', 'led'],
  'Transistors and analog': ['transistor', 'mosfet', 'analog', 'adc', 'opto'],
  Power: ['power', 'regulator', 'protection'],
  Displays: ['display', 'display-driver'],
  'Switches, motion, sound': ['switch', 'motor', 'sound', 'relay', 'driver'],
};
const CHECKS = {
  'Pinout matches KiCad or the maker': ['agrees-with-kicad', 'official-pinout'],
  'Matches or comes from another catalogue': ['cross-checked', 'imported', 'imported-approx-footprint'],
  'Passed rule checks only': ['invariants', 'package-only'],
  'Varies by seller': ['varies-by-seller'],
};

const esc = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = (height, label, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="${height}" viewBox="0 0 880 ${height}" role="img" aria-label="${esc(label)}" font-family="system-ui, -apple-system, Segoe UI, sans-serif">
<rect width="880" height="${height}" rx="12" fill="#0f1420"/>
${body}
</svg>
`;
// one series, so one colour, and every bar carries its own number
function bars(title, rows) {
  const top = Math.max(...rows.map(r => r[1]));
  const lines = rows.map(([name, n], i) => {
    const y = 62 + i * 30,
      w = Math.max(4, (n / top) * 470);
    return `<text x="320" y="${y + 13}" text-anchor="end" font-size="13" fill="#b8c3d6">${esc(name)}</text>
<path d="M332 ${y}h${w - 4}a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4h${4 - w}z" fill="#e3b341"/>
<text x="${340 + w}" y="${y + 13}" font-size="13" fill="#eef2f8">${n}</text>`;
  });
  const label = `${title}: ${rows.map(r => r.join(' ')).join(', ')}`;
  return svg(
    74 + rows.length * 30,
    label,
    `<text x="24" y="34" font-size="17" font-weight="600" fill="#eef2f8">${esc(title)}</text>\n${lines.join('\n')}`,
  );
}
function tiles(rows) {
  const label = rows.map(r => `${r[0]} ${r[1]}`).join(', ');
  return svg(
    128,
    label,
    rows
      .map(([n, name], i) => {
        const x = 110 + i * 220;
        return `<text x="${x}" y="66" text-anchor="middle" font-size="38" font-weight="700" fill="#e3b341">${n}</text>
<text x="${x}" y="96" text-anchor="middle" font-size="13" fill="#b8c3d6">${esc(name)}</text>`;
      })
      .join('\n'),
  );
}

export function charts() {
  const catalog = read('src/catalog/catalog.json'),
    { parts } = catalog,
    cat = makeCatalog(catalog),
    unsized = new Set(read('src/catalog/sizes.json').flatMap(s => (s.unverified ? s.ids : [])));
  const grouped = (table, key) =>
    Object.entries(table).map(([name, values]) => [name, parts.filter(p => values.includes(p[key])).length]);
  return {
    'stats.svg': tiles([
      [parts.length, 'parts built in'],
      [parts.filter(p => isSimulated(cat, p.id)).length, 'work in the simulator'],
      [parts.length - parts.filter(p => unsized.has(p.id)).length, 'with a sourced body size'],
      [3, 'board types'],
    ]),
    'parts-by-kind.svg': bars(
      'Parts by kind',
      grouped(GROUPS, 'cat').sort((a, b) => b[1] - a[1]),
    ),
    'parts-checked.svg': bars('How each part was checked', grouped(CHECKS, 'verified')),
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, text] of Object.entries(charts())) fs.writeFileSync(root + 'docs/images/' + name, text);
  console.log('Charts written to docs/images');
}
