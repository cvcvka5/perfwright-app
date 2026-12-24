import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc, pinHoles } from '../src/core/doc.mjs';
import { shrinkBoard } from '../src/core/optimise.mjs';
import { cat } from './helpers.mjs';

test('fit shrinks the board round everything, also copper drawn by hand', () => {
  let d = addPart(newDoc(60, 40), cat, 'res-quarter', 30, 20);
  d.routes.wires.push({ net: '', a: [30, 24], b: [36, 24], manual: true });
  const small = shrinkBoard(d, cat);
  assert.ok(small.board.cols < 14 && small.board.rows < 12, JSON.stringify(small.board));
  const pins = pinHoles(small.parts[0], cat),
    [wire] = small.routes.wires;
  assert.equal(wire.a[1] - pins[0].y, 4);
  assert.ok([...pins.flatMap(p => [p.x, p.y]), ...wire.a, ...wire.b].every(v => v >= 1));
  assert.equal(shrinkBoard(small, cat), null);
  assert.equal(shrinkBoard(newDoc(30, 20), cat), null);
});
