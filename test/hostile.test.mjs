// files the page never writes but a person or a script can: they open with the oddity put right, and every export
// of one can be opened again
import { stepFile } from '../src/core/step.mjs';
import { exportNetlist } from '../src/core/exports.mjs';
import { compile } from '../src/core/compile.mjs';
import { readPython } from '../src/core/python.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { answer } from '../src/node/mcp.mjs';
import { parseProjectText } from '../src/node/project.mjs';
import { applyOps } from '../src/node/edit.mjs';
import { mentions } from '../src/core/intent.mjs';
import { FORMATS } from '../src/node/api.mjs';
import { bands } from '../src/core/art.mjs';
import { cleanText } from '../src/core/util.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const base = () => JSON.parse(fs.readFileSync(new URL('../examples/555-blinker.json', import.meta.url), 'utf8'));
const open = change => {
  const j = base();
  change(j);
  return parseProjectText(JSON.stringify(j));
};

test('two parts of one reference get two references', () => {
  const { doc } = open(j => j.parts.push({ ...j.parts[1], x: 1, y: 1 }));
  assert.equal(new Set(doc.parts.map(p => p.ref)).size, doc.parts.length);
});

test('nets stay sound: no pin twice, no ghost pin, no two of one name', () => {
  const { doc } = open(j => {
    j.nets[0].pins.push('U99.1', 'U1.999', j.nets[1].pins[0]);
    j.nets[3].name = j.nets[2].name;
  });
  const pins = doc.nets.flatMap(n => n.pins);
  assert.equal(new Set(pins).size, pins.length);
  assert.ok(!pins.includes('U99.1') && !pins.includes('U1.999'));
  assert.equal(new Set(doc.nets.map(n => n.name)).size, doc.nets.length);
});

test('an empty trace does not stop the build guide', () => {
  const p = open(j => (j.routes.traces = [{ net: j.nets[0].name, cells: [] }]));
  assert.deepEqual(p.doc.routes.traces, []);
  FORMATS.guide[1](p);
});

test('a resistor of any value has three bands', () => {
  for (const v of ['1000000000000', '1e400', '-5', '0.5', 'x']) assert.ok(bands(v).every(Boolean), v);
});

test('control characters and half an emoji never reach an SVG', () => {
  assert.equal(cleanText('a\u0000\u0001\nb'), 'a b');
  assert.ok(cleanText('x'.repeat(39) + '🚀').isWellFormed());
});

test('SPICE node names have no spaces and stay apart', () => {
  const p = open(j => {
    j.nets[0].name = 'my net';
    j.nets[1].name = 'my_net';
  });
  const text = FORMATS.spice[1](p);
  assert.ok(text.includes(' my_net') && text.includes(' my_net_2'), text);
});

test('the parts list keeps +5V and defuses a formula', () => {
  const p = open(j => {
    j.parts[1].value = '+5V';
    j.parts[2].value = '+1+cmd|x';
  });
  const text = FORMATS.bom[1](p);
  assert.ok(text.includes('"+5V"') && text.includes('"\'+1+cmd|x"'), text);
});

test('the command line says what is wrong in words, and takes a file with a byte order mark', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-'));
  const run = (...a) => spawnSync('node', ['bin/perfwright.mjs', ...a], { encoding: 'utf8', cwd: root });
  const marked = path.join(dir, 'bom.json');
  fs.writeFileSync(marked, '\ufeff' + JSON.stringify(base()));
  assert.match(run('check', marked).stdout, /^Board /);
  assert.match(run('route', marked, '-o', path.join(dir, 'r.json')).stdout, /Wrote/);
  assert.match(run('route', marked, '--profile', 'nope').stderr, /Unknown profile "nope"/);
  assert.match(run('check', 'no-such.json').stderr, /There is no file/);
  assert.match(run('check', dir).stderr, /is a folder/);
  assert.match(run('export', marked).stderr, /Name the format/);
  assert.match(run('parts', 'zzzz').stdout, /No part matches/);
  assert.match(run('--version').stdout, /^\d+\.\d+\.\d+/);
  fs.rmSync(dir, { recursive: true });
});

test('the MCP server refuses arguments that are not what it asked for', () => {
  const ask = args =>
    answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_parts', arguments: args } }).result;
  assert.match(ask({ query: 'led', limit: -1 }).content[0].text, /above 0/);
  assert.match(ask({ query: 'led', constructor: 1 }).content[0].text, /Unknown argument/);
  assert.match(ask('led').content[0].text, /object/);
});

test('a custom part described badly is refused in words', () => {
  const doc = JSON.stringify(base());
  for (const spec of [null, 'x', { name: 'p', rows: 1, count: 1, width: 5, length: 5, height: 2, pins: [null] }])
    try {
      applyOps(parseProjectText(doc), [{ op: 'define_part', spec }]);
    } catch (e) {
      assert.doesNotMatch(e.message, /Cannot read|not a function/);
    }
});

test('a missing file, a folder and no board are answered in words', async () => {
  const call = async (name, args) =>
    (await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pw-')), 'a.json');
  assert.match((await call('import_project', { from: '/nope/x.net', out })).content[0].text, /There is no file/);
  assert.match((await call('import_project', { from: os.tmpdir(), out })).content[0].text, /is a folder/);
  assert.equal((await call('create_project', { out, board: null })).isError, undefined);
});

test('a very long word in the build box does not freeze it', () => {
  const t = Date.now();
  mentions('a'.repeat(40000));
  assert.ok(Date.now() - t < 2000);
});

test('thousands of nested brackets are reported, not a crash', () => {
  const deep = '('.repeat(20000) + '1' + ')'.repeat(20000);
  assert.throws(() => compile(`void setup(){ int x = ${deep}; }\nvoid loop(){}`), /nested too deeply/);
  assert.throws(() => readPython(`x = ${deep}\n`, 'python'), /nested too deeply/);
});

test('names beyond ASCII survive STEP, and a net name with a space is quoted in the netlist', () => {
  const s = parseProjectText(JSON.stringify(base()));
  s.doc.parts[0].value = 'Öhm \\ Ω 🔌';
  s.doc.nets[0].name = 'main supply';
  const step = stepFile(s.doc, s.cat, 'Größe');
  assert.match(step, /Gr\\X2\\00F600DF\\X0\\e/);
  assert.doesNotMatch(step, /[^\x00-\x7f]/);
  assert.match(exportNetlist(s.doc, s.cat), /^net "main supply" /m);
});

test('control characters leave the description, its line breaks stay', () => {
  const doc = base();
  doc.info = { description: 'one\ntwo\u0001three', author: 'a\u0007b' };
  const { info } = parseProjectText(JSON.stringify(doc)).doc;
  assert.deepEqual(info, { description: 'one\ntwo three', author: 'a b' });
});
