import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeNote } from '../src/core/changes.mjs';

const doc = (parts, more = {}) => ({
  board: { cols: 40, rows: 24 },
  parts,
  nets: [],
  routes: { traces: [], wires: [] },
  ...more,
});
const r1 = { ref: 'R1', id: 'res', x: 1, y: 1, rot: 0, value: '330' };

test('says which parts came, went and moved', () => {
  assert.equal(changeNote(doc([]), doc([r1])), 'Added R1');
  assert.equal(changeNote(doc([r1]), doc([])), 'Removed R1');
  assert.equal(changeNote(doc([r1]), doc([{ ...r1, x: 2, value: '1k' }])), 'Moved R1, new value for R1');
});
test('says when the board or the copper changed', () => {
  const after = doc([r1], { board: { cols: 30, rows: 20 }, routes: { traces: [{}], wires: [] } });
  assert.equal(changeNote(doc([r1]), after), 'Board is now 30 × 20, copper: 0 pieces to 1');
});
test('says nothing when nothing on the board changed', () => {
  assert.equal(changeNote(doc([r1]), doc([r1], { name: 'x' })), '');
});
