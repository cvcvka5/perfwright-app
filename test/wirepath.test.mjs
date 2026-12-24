import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc, pinHoles } from '../src/core/doc.mjs';
import { passes, wirePaths } from '../src/core/wirepath.mjs';
import { cat } from './helpers.mjs';

const wire = (a, b) => ({ net: '', a, b, manual: true });
const crossed = (d, path) => {
  const pins = d.parts.flatMap(p => pinHoles(p, cat)).map(h => h.x + ',' + h.y),
    ends = [path[0], path.at(-1)].map(String);
  return passes(path).filter(c => pins.includes(String(c)) && !ends.includes(String(c)));
};

test('a jumper with nothing in its way stays straight', () => {
  const d = newDoc(30, 20);
  d.routes.wires.push(wire([2, 2], [12, 9]));
  assert.deepEqual(wirePaths(d, cat), [
    [
      [2, 2],
      [12, 9],
    ],
  ]);
});

test('a jumper goes round the pins of other parts', () => {
  const d = addPart(newDoc(40, 30), cat, 'ne555', 10, 8);
  const pins = pinHoles(d.parts[0], cat),
    y = pins[0].y + 1;
  d.routes.wires.push(wire([4, y], [24, y]));
  assert.ok(
    crossed(d, [
      [4, y],
      [24, y],
    ]).length >= 2,
  );
  const [path] = wirePaths(d, cat);
  assert.deepEqual(path[0], [4, y]);
  assert.deepEqual(path.at(-1), [24, y]);
  assert.deepEqual(crossed(d, path), []);
});

test('two jumpers do not take the same way', () => {
  const d = addPart(newDoc(40, 30), cat, 'ne555', 10, 8);
  d.routes.wires.push(wire([4, 9], [24, 9]), wire([4, 10], [24, 10]));
  const [a, b] = wirePaths(d, cat),
    inner = path => passes(path).slice(1, -1).map(String),
    shared = inner(a).filter(c => inner(b).includes(c));
  assert.ok(shared.length < 6, JSON.stringify([a, b]));
});
