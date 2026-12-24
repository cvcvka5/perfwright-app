// Writes the lists of files in docs/architecture.md. Each file's job is taken from its own first line.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { APP } from '../src/ui/app/order.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const LAYERS = {
  Basics: [
    'util',
    'names',
    'doc',
    'mounts',
    'notes',
    'pinout',
    'measured',
    'dims',
    'breadboard',
    'copper',
    'wirepath',
    'probe',
    'cause',
    'layout',
    'project',
    'appstate',
    'backup',
    'search',
  ],
  Design: [
    'smart',
    'hookup',
    'recipes',
    'demos',
    'place',
    'optimise',
    'route',
    'strip',
    'breadlayout',
    'breadmove',
    'parts',
    'group',
    'leads',
    'enclosure',
    'arrange',
    'kicad',
    'kicadsch',
    'wokwi',
    'zip',
  ],
  Judge: ['checks', 'decoupling', 'limits', 'review', 'explain', 'flow'],
  'Build and test': ['guide', 'breadguide', 'soldering', 'cutlist', 'measure', 'bench', 'tolerance', 'photo'],
  'Show and export': [
    'art',
    'draw',
    'scene',
    'camera',
    'gltf',
    'footprint',
    'report',
    'schematic',
    'sheet',
    'sheetwires',
    'bom',
    'stock',
    'exports',
    'pcb',
    'guidebook',
    'roles',
    'sketch',
    'pystarter',
    'share',
  ],
  Simulate: [
    'sim',
    'chips',
    'boards',
    'board',
    'runner',
    'mcu',
    'arduino',
    'compile',
    'cparse',
    'library',
    'drivers',
    'font',
    'gfx',
    'i2c',
    'sensors',
    'expanders',
    'converters',
    'listeners',
    'onewire',
    'lcd',
    'screens',
    'stepdrivers',
    'tft',
    'modules',
    'signals',
    'regulators',
    'plot',
    'serial',
    'compare',
  ],
  Python: [
    'pyparse',
    'pycompile',
    'pyvalues',
    'pytext',
    'pyrun',
    'pybuiltins',
    'pymodules',
    'pyfiles',
    'pyregex',
    'machine',
    'pylibraries',
    'pyzero',
    'pysensors',
    'pystandard',
    'python',
    'complete',
    'codehelp',
  ],
};
const job = file => {
  const line = fs.readFileSync(root + file, 'utf8').split('\n')[0];
  return line.slice(3).split('. ')[0].replace(/\.$/, '');
};
const table = (names, path) =>
  ['| File | Its job |', '|---|---|', ...names.map(name => `| \`${name}\` | ${job(path(name))} |`)].join('\n');
const core = Object.entries(LAYERS)
  .map(([layer, names]) => `**${layer}**\n\n${table(names, name => `src/core/${name}.mjs`)}`)
  .join('\n\n');
const page = table(APP, name => `src/ui/app/${name}.js`);

const file = root + 'docs/architecture.md';
const fill = (text, name, body) =>
  text.replace(new RegExp(`(<!-- ${name} -->\\n)[\\s\\S]*?(\\n<!-- end -->)`), (_, open, end) => open + body + end);
fs.writeFileSync(file, fill(fill(fs.readFileSync(file, 'utf8'), 'core files', core), 'page files', page));
console.log('docs/architecture.md is up to date');
