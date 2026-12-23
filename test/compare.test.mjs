import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareOutput } from '../src/core/compare.mjs';

test('the same output is the same, also with the other line ending and small differences in numbers', () => {
  const found = compareOutput('start\ntemp: 20.0\nraw 512\n', 'start\r\ntemp: 20.4\r\nraw 500\r\n');
  assert.equal(found.differing, 0);
  assert.deepEqual(
    found.lines.map(l => l.same),
    [true, true, true],
  );
});

test('other numbers and other words are marked', () => {
  const found = compareOutput('ready\ntemp: 20\nbutton off\n', 'ready\ntemp: 31\nbutton on\n');
  assert.deepEqual(
    found.lines.map(l => l.same),
    [true, false, false],
  );
  assert.equal(found.differing, 2);
  assert.deepEqual(found.names, ['temp']);
  assert.deepEqual(found.rows, [{ sim: [20], real: [31], differ: true }]);
});

test('a line that only one side has so far is not a difference, nor is an unfinished one', () => {
  const found = compareOutput('1\n2\n3\n4', '1\n2\n9');
  assert.deepEqual(
    found.lines.map(l => [l.sim, l.real, l.same]),
    [
      ['1', '1', true],
      ['2', '2', true],
      ['3', null, null],
    ],
  );
  assert.equal(found.differing, 0);
});

test('long runs stay lined up from the start', () => {
  const sim = Array.from({ length: 1000 }, (_, i) => `n: ${i}\n`).join('');
  const found = compareOutput(sim, sim);
  assert.equal(found.rows.length, 1000);
  assert.equal(found.differing, 0);
});
