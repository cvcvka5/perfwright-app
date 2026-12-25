// One program per board, and files from before that.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProject, programOf, withProgram, brainOf, brainsOf, exportSketch } from '../src/core/index.mjs';
import { cat } from './helpers.mjs';

const part = (ref, id, x) => ({ ref, id, x, y: 2, rot: 0 });
const file = extra => ({
  board: { cols: 40, rows: 24 },
  parts: [part('M1', 'arduino-nano', 2), part('M2', 'arduino-nano', 20)],
  nets: [],
  ...extra,
});

test('an old file with one sketch gives it to the first board', () => {
  const doc = parseProject(file({ sketch: 'one' }), cat);
  assert.equal(programOf(doc, 'M1'), 'one');
  assert.equal(programOf(doc, 'M2'), undefined);
});

test('every board keeps its own program through a save and a load', () => {
  let doc = parseProject(file(), cat);
  doc = withProgram(withProgram(doc, 'M1', 'one'), 'M2', 'two');
  const again = parseProject(JSON.stringify(doc), cat);
  assert.deepEqual([programOf(again, 'M1'), programOf(again, 'M2')], ['one', 'two']);
  assert.equal(programOf(withProgram(again, 'M2', ''), 'M2'), undefined);
});

test('a program written before there was a board goes to the first one', () => {
  const doc = parseProject(file({ parts: [], sketch: 'early' }), cat);
  const placed = { ...doc, parts: file().parts };
  assert.equal(programOf(placed, 'M1'), 'early');
  assert.deepEqual(withProgram(placed, 'M1', 'later').programs, { M1: 'later' });
});

test('programs from a file are bounded and named after parts', () => {
  const doc = parseProject(file({ programs: { M1: 'ok', 'M2<': 'no', M3: 'x'.repeat(100001), M4: 7 } }), cat);
  assert.deepEqual(doc.programs, { M1: 'ok' });
});

test('a board can be asked for by name', () => {
  const doc = parseProject(file(), cat);
  assert.equal(brainsOf(doc).length, 2);
  assert.equal(brainOf(doc, 'M2').ref, 'M2');
  assert.equal(brainOf(doc, 'M9').ref, 'M1');
  assert.match(exportSketch(doc, cat, 'x', 'M2').error ?? exportSketch(doc, cat, 'x', 'M2').text, /M2/);
});
