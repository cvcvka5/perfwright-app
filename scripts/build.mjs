// Joins everything into one page, dist/index.html, that works offline.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
const here = fileURLToPath(new URL('..', import.meta.url)), deps = here + 'node_modules/';
const read = f => fs.readFileSync(f, 'utf8').replaceAll('\r\n', '\n');
const strip = s => s.replace(/^import .*$/gm, '').replace(/^export /gm, '');
const art = `const { artBody, artBox, thumb, kindOf, bandNames, ledColour, screenBox } = (() => {\n${strip(read(here + 'src/core/art.mjs'))}\nreturn { artBody, artBox, thumb, kindOf, bandNames, ledColour, screenBox };\n})();\n`;
const eng = strip(read(here + 'src/core/engine.mjs')) + '/*STRIP*/' + `const { schematic, printSheet } = (() => {\n${strip(read(here + 'src/core/schematic.mjs'))}\nreturn { schematic, printSheet };\n})();\n` + `const { FIXABLE, applyFix, fits, snap, links, drop, dropGrow, rewire, removeWithHelpers, withBoard } = (() => {\n${strip(read(here + 'src/core/smart.mjs'))}\nreturn { FIXABLE, applyFix, fits, snap, links, drop, dropGrow, rewire, removeWithHelpers, withBoard };\n})();\n`;
// each feature module keeps its helpers to itself; only its exports are visible to the page
const mod = file => { const src = read(here + 'src/core/' + file), names = [...src.matchAll(/^export (?:async )?(?:function\*?|const) (\w+)/gm)].map(m => m[1]); return `const { ${names.join(', ')} } = (() => {\n${strip(src)}\nreturn { ${names.join(', ')} };\n})();\n`; };
const strips = mod('strip.mjs');
const modes = mod('i2c.mjs') + strip(read(here + 'src/core/sim.mjs')) + mod('bench.mjs') + mod('flow.mjs') + mod('explain.mjs') + mod('photo.mjs') + mod('parts.mjs') + mod('kicad.mjs') + mod('group.mjs') + mod('sketch.mjs') + read(here + 'src/ui/modes.js').replace('/*SIMWASM*/', () => fs.readFileSync(here + 'sim/target/wasm32-unknown-unknown/release/perfsim.wasm').toString('base64'));
const slim = JSON.stringify(JSON.parse(read(here + 'src/catalog/catalog.json')).parts.map(p => ({ id: p.id, name: p.name, cat: p.cat, desc: p.desc, fp: p.fp, flag: p.flag, pins: p.pins.map(q => ({ n: q.n, name: q.name, role: q.role })), g: p.g, verified: p.verified })));
const font = (fam, file, w) => `@font-face{font-family:'${fam}';font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(deps + '@fontsource/' + file + '-latin-' + w + '-normal.woff2').toString('base64')}) format('woff2')}`;
const fonts = [font('Plex Sans', 'ibm-plex-sans/files/ibm-plex-sans', 400), font('Plex Sans', 'ibm-plex-sans/files/ibm-plex-sans', 500), font('Plex Sans', 'ibm-plex-sans/files/ibm-plex-sans', 600), font('Plex Mono', 'ibm-plex-mono/files/ibm-plex-mono', 500)].join('\n');
const shell = strip(read(here + 'src/core/appstate.mjs')) + read(here + 'src/ui/lab.js') + read(here + 'src/ui/connect.js') + read(here + 'src/ui/code.js') + read(here + 'src/ui/photo.js') + read(here + 'src/ui/shell.js');
// the Arduino emulator is the one module with a dependency (avr8js), so it goes through a bundler
const mcu = buildSync({ entryPoints: [here + 'src/core/mcu.mjs'], bundle: true, minify: true, format: 'iife', globalName: 'MCU', mainFields: ['module', 'main'], write: false }).outputFiles[0].text;
let html = read(here + 'src/ui/index.html').replace('/*MODES*/', () => modes).replace('/*SHELL*/', () => shell).replace('/*MCU*/', () => mcu).replace('/*PINWALK*/', () => JSON.stringify(read(here + 'firmware/pinwalk.hex')));
const names = [...new Set([...html.matchAll(/['"]([a-z][a-z0-9-]*)['"]/g)].map(m => m[1]).filter(n => fs.existsSync(deps + 'lucide-static/icons/' + n + '.svg')))];
const icons = Object.fromEntries(names.map(n => [n, read(deps + 'lucide-static/icons/' + n + '.svg').replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[\s\S]*?>/, '').replace(/<\/svg>\s*$/, '').replace(/\s+/g, ' ').trim()]));
html = html.replace('<head>', '<head><!-- Perfwright ' + JSON.parse(read(here + 'package.json')).version + '. Apache-2.0. Part data partly from Perfboard Studio (Apache-2.0). Embeds IBM Plex (OFL-1.1) and Lucide icons (ISC). See THIRD_PARTY_NOTICES.md. -->').replace('/*FONTS*/', () => fonts).replace('/*ICONS*/', () => JSON.stringify(icons)).replace('/*ART*/', () => art).replace('/*ENGINE*/', () => eng.replace('/*STRIP*/', () => strips)).replace('/*CATALOG*/', () => '{"parts":' + slim + '}');
html = html.replaceAll('__VERSION__', JSON.parse(read(here + 'package.json')).version);
for (const dir of ['dist/', 'dist/app/']) { fs.mkdirSync(here + dir, { recursive: true }); fs.writeFileSync(here + dir + 'index.html', html); } // dist/app is what the desktop app embeds
 console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB,', names.length, 'icons');
