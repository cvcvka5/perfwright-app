// One job, one place. The design principle of this project, as far as a program can check it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { read } from './helpers.mjs';
import { APP } from '../src/ui/app/order.mjs';

const list = (dir, end) => fs.readdirSync(new URL('../' + dir, import.meta.url)).filter(file => file.endsWith(end));
const core = list('src/core', '.mjs').map(name => ({ name, text: String(read('src/core/' + name)) }));
const app = APP.map(name => ({ name: name + '.js', text: String(read(`src/ui/app/${name}.js`)) }));
const importsOf = text => [...text.matchAll(/from '\.\/([\w-]+\.mjs)'/g)].map(match => match[1]);

test('every file says in its first line what its one job is', () => {
  for (const { name, text } of [...core, ...app]) assert.match(text, /^\/\/ \S.{10,}/, name);
});

test('core modules never import each other in a circle', () => {
  const imports = new Map(core.map(({ name, text }) => [name, importsOf(text)]));
  const visit = (name, path) => {
    assert.ok(!path.includes(name), [...path, name].join(' > '));
    for (const next of imports.get(name)) visit(next, [...path, name]);
  };
  for (const name of imports.keys()) visit(name, []);
});

test('core modules know nothing about the page, the network or storage', () => {
  for (const { name, text } of core) {
    const code = text.replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\b(document|window|localStorage|fetch|XMLHttpRequest)\s*[.(]/, name);
  }
});

// Rules that many features depend on. Written twice, they drift apart.
test('shared rules are written down once', () => {
  const RULES = {
    'what counts as ground': [/\^\(GND\|0V\|VSS\)\$/, 'names.mjs'],
    'what counts as a supply': [/\^\(VCC\|VDD\|V\\\+/, 'names.mjs'],
    'what counts as a loose resistor': [/eighth\|quarter\|half/, 'names.mjs'],
    'making text safe for HTML': [/'&': '&amp;'/, 'util.mjs'],
    'the size of a hole': [/\* 2\.54\b/, 'doc.mjs'],
  };
  for (const [what, [pattern, home]] of Object.entries(RULES)) {
    const places = [...core, ...app]
      .filter(file => pattern.test(file.text) && file.name !== home)
      .map(file => file.name);
    assert.deepEqual(places, [], `${what} belongs in ${home}`);
  }
});

test('every file is on the list that builds the page, and in the documentation', () => {
  assert.deepEqual(list('src/ui/app', '.js').sort(), APP.map(name => name + '.js').sort());
  const guide = String(read('docs/architecture.md'));
  for (const { name } of [...core, ...app])
    assert.ok(guide.includes('`' + name.replace(/\.m?js$/, '') + '`'), `${name} is missing in docs/architecture.md`);
});

test('the desktop menu offers every export of the page, and nothing else', () => {
  const menu = [...String(read('src-tauri/src/main.rs')).matchAll(/"export-(\w+)"/g)].map(match => match[1]);
  const table = /const EXPORTS = \{([\s\S]*?)\n\};/.exec(String(read('src/ui/app/exports.js')))[1];
  const exports = [...table.matchAll(/^ {2}(\w+): \{/gm)].map(match => match[1]);
  assert.deepEqual([...new Set(menu)].sort(), exports.sort());
});

// docs/design-system.md: a shared colour or radius is named in :root and used by that name
test('the styles use the shared colours and radius by name', () => {
  const css = String(read('src/ui/app.css')),
    [root] = /:root \{[\s\S]*?\n\}/.exec(css),
    rest = css.replace(root, ''),
    shared = [...root.matchAll(/--[\w-]+: (#[0-9a-f]{6}|\d+px);/g)];
  for (const [, value] of shared) {
    const pattern = value.startsWith('#') ? new RegExp(value + '(?![0-9a-f])', 'i') : new RegExp(`radius: ${value};`);
    assert.doesNotMatch(rest, pattern, `${value} has a name in :root`);
  }
});

test('every corner is one of the named radii, a circle, a pill or a tiny mark', () => {
  const css = String(read('src/ui/app.css'));
  for (const [, value] of css.matchAll(/border-radius: ([^;]+);/g))
    assert.match(value, /^(var\(--r(-s|-xs|-l)?\)|0|2px|3px|50%|99px)$/, `border-radius: ${value}`);
});

test('scripts take the shared colours from the stylesheet', () => {
  const [root] = /:root \{[\s\S]*?\n\}/.exec(String(read('src/ui/app.css'))),
    shared = [...root.matchAll(/--[\w-]+: (#[0-9a-f]{6});/g)].map(m => m[1]);
  for (const file of fs.readdirSync(new URL('../src/ui/app/', import.meta.url)))
    for (const value of shared)
      assert.ok(
        !String(read('src/ui/app/' + file))
          .toLowerCase()
          .includes(value),
        `${file} writes out ${value}`,
      );
});

test('every text size follows the size the reader chose', () => {
  const css = String(read('src/ui/app.css'));
  for (const [line] of css.matchAll(/(font-size: |font:\s+(\d00 )?)\d[^;]*;/g))
    if (!css.includes('@media print') || !line.includes('10pt')) assert.match(line, /var\(--text, 1\)/, line);
});

// docs/design-system.md: the type scale is closed
test('every text size is on the scale', () => {
  const css = String(read('src/ui/app.css'));
  for (const [line, size] of css.matchAll(/(?:font-size:|font:)[^;]*?([\d.]+)px[^;]*;/g))
    assert.ok(['11', '12', '13', '14', '15', '16', '19'].includes(size), line);
});

// docs/design-system.md: two button heights; only navigation and the step controls are larger
test('every button is 28 or 34 high, or is one of the named large targets', () => {
  const css = String(read('src/ui/app.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const height = /(?<![-\w])(?:min-)?height: (\d+)px/.exec(body)?.[1];
    if (!height || height === '28' || height === '34') continue;
    for (const selector of selectors.split(',').map(s => s.trim()))
      if (/(^|[\s>])button([.:[]|$)|button\.[\w-]+$/.test(selector))
        assert.match(selector, /tabs|#modes|#activity|\.cats|\.nowcard/, `${selector} is ${height}px high`);
  }
});
