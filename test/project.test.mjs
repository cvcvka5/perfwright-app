import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lvs, drc, erc } from '../src/core/checks.mjs';
import { addConductor } from '../src/core/copper.mjs';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { parseProject } from '../src/core/project.mjs';
import { cat } from './helpers.mjs';

const two = () => {
  let d = newDoc(20, 12);
  d = addPart(d, cat, 'res-quarter', 2, 2, 0, '1k');
  d = addPart(d, cat, 'res-quarter', 2, 6, 0, '1k');
  return d;
}; // R1 pins (2,2)(6,2), R2 (2,6)(6,6)
test('project file: round trip, hostile strings stripped, junk rejected', () => {
  const d = addConductor(two(), cat, 'trace', [
    [2, 2],
    [2, 6],
  ]);
  assert.deepEqual(parseProject(JSON.stringify(d), cat), { ...d, format: 1 });
  const bad = JSON.parse(JSON.stringify(d));
  bad.parts[0].value = '<img src=x onerror=alert(1)>';
  bad.nets[0].name = '"><script>';
  const p = parseProject(JSON.stringify(bad), cat);
  assert.ok(!/[<>"]/.test(p.parts[0].value + p.nets[0].name));
  for (const junk of [
    'nope',
    '{}',
    '{"board":{"cols":1e9,"rows":2},"parts":[],"nets":[]}',
    JSON.stringify({ ...d, parts: [{ ref: 'R1', id: 'no-such', x: 0, y: 0 }] }),
  ])
    assert.throws(() => parseProject(junk, cat), junk);
});
test('every example project opens, is fully wired and has no errors', () => {
  const dir = new URL('../examples/', import.meta.url),
    files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const d = parseProject(fs.readFileSync(new URL(f, dir), 'utf8'), cat);
    assert.ok(lvs(d, cat).ok, f);
    assert.deepEqual(
      [...drc(d, cat), ...erc(d, cat)].filter(x => x.sev === 'error').map(x => x.msg),
      [],
      f,
    );
  }
});
test('empty entries in a damaged file give the app’s own message', () => {
  const board = { cols: 20, rows: 10 };
  for (const bad of [
    { board, parts: [null], nets: [] },
    { board, parts: [], nets: [null] },
    { board, parts: [], nets: [], routes: { traces: [null] } },
    { board, parts: [], nets: [], routes: { wires: [null] } },
  ])
    assert.throws(() => parseProject(JSON.stringify(bad), cat), /Not a valid Perfwright project/);
});

test('a name that is not text is dropped instead of breaking the reader', () => {
  const board = { cols: 20, rows: 10 };
  const doc = parseProject({ board, parts: [], nets: [], name: { toString: 1, valueOf: 1 } }, cat);
  assert.equal(doc.name, '');
});
