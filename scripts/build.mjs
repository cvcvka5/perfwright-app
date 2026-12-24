// Joins everything into one page, dist/index.html, that works offline.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { APP } from '../src/ui/app/order.mjs';
import { writeWeb } from './web.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = file => fs.readFileSync(root + file, 'utf8').replaceAll('\r\n', '\n');
const base64 = file => fs.readFileSync(root + file).toString('base64');
const { version } = JSON.parse(read('package.json'));

// ---- code ----
const core = buildSync({
  entryPoints: [root + 'src/core/index.mjs'],
  bundle: true,
  minifySyntax: true,
  minifyWhitespace: true,
  charset: 'utf8',
  format: 'iife',
  globalName: 'CORE',
  mainFields: ['module', 'main'],
  write: false,
}).outputFiles[0].text;
const coreNames = Object.keys(await import('../src/core/index.mjs'));
const app = APP.map(name => read(`src/ui/app/${name}.js`)).join('\n');
const page = read('src/ui/index.html');

// the layout search runs in a worker, which gets its code from the page as text
const worker = buildSync({
  entryPoints: [root + 'src/ui/worker/optimise.mjs'],
  bundle: true,
  minifySyntax: true,
  minifyWhitespace: true,
  charset: 'utf8',
  format: 'iife',
  write: false,
}).outputFiles[0].text;

// ---- data the page carries ----
const catalogFields = ['id', 'name', 'cat', 'desc', 'fp', 'flag', 'g', 'verified', 'sheet'];
const pick = (from, fields) => Object.fromEntries(fields.map(field => [field, from[field]]));
const catalog = JSON.parse(read('src/catalog/catalog.json')).parts.map(part => ({
  ...pick(part, catalogFields),
  pins: part.pins.map(pin => pick(pin, ['n', 'name', 'role'])),
}));

// every quoted word that is the name of a Lucide icon brings that icon along
const iconFile = name => `node_modules/lucide-static/icons/${name}.svg`;
const words = new Set(
  [...(page + app + read('src/core/demos.mjs')).matchAll(/['"]([a-z][a-z0-9-]*)['"]/g)].map(match => match[1]),
);
const iconNames = [...words].filter(name => fs.existsSync(root + iconFile(name)));
const insideSvg = svg => /<svg[\s\S]*?>([\s\S]*)<\/svg>/.exec(svg)[1].replace(/\s+/g, ' ').trim();
const icons = Object.fromEntries(iconNames.map(name => [name, insideSvg(read(iconFile(name)))]));

const data = {
  ICONS: icons,
  CATALOG: { parts: catalog },
  SIMWASM: base64('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'),
  PINWALK: read('firmware/pinwalk.hex'),
  OPTWORKER: worker,
};
// "</script>" inside a string would end the script
const literal = value => JSON.stringify(value).replaceAll('</', '<\\/');
const dataCode = Object.entries(data).map(([name, value]) => `const ${name} = ${literal(value)};`);

// ---- styles ----
const font = (family, file, weight) =>
  `@font-face{font-family:'${family}';font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${base64(
    `node_modules/@fontsource/${file}/files/${file}-latin-${weight}-normal.woff2`,
  )}) format('woff2')}`;
const fonts = [
  ...[400, 500, 600].map(weight => font('Plex Sans', 'ibm-plex-sans', weight)),
  font('Plex Mono', 'ibm-plex-mono', 500),
];

// ---- the page ----
const notice =
  `<!-- Perfwright ${version}. Apache-2.0. Part data partly from Perfboard Studio (Apache-2.0). ` +
  'Embeds IBM Plex (OFL-1.1) and Lucide icons (ISC). See THIRD_PARTY_NOTICES.md. -->';
const code = [...dataCode, core, `const { ${coreNames.join(', ')} } = CORE;`, app].join('\n');
const html = page
  .replace('<head>', () => '<head>' + notice)
  .replace('/*STYLES*/', () => [...fonts, read('src/ui/app.css')].join('\n'))
  .replace('/*APP*/', () => code)
  .replaceAll('__VERSION__', version);

// dist/app is what the desktop app embeds
for (const dir of ['dist/', 'dist/app/']) {
  fs.mkdirSync(root + dir, { recursive: true });
  fs.writeFileSync(root + dir + 'index.html', html);
}
writeWeb(root, html, version);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB, ${iconNames.length} icons`);
