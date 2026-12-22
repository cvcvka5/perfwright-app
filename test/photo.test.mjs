import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { perspective, through, spans, straighten, lookAt } from '../src/core/photo.mjs';

test('a tilted photo is straightened', () => {
  const plan = [
      [0, 0],
      [100, 0],
      [100, 60],
      [0, 60],
    ],
    photo = [
      [12, 9],
      [180, 30],
      [160, 130],
      [25, 110],
    ],
    h = perspective(plan, photo),
    back = perspective(photo, plan);
  plan.forEach((p, i) => through(h, ...p).forEach((v, k) => assert.ok(Math.abs(v - photo[i][k]) < 1e-9)));
  const [x, y] = through(back, ...through(h, 33, 44));
  assert.ok(Math.abs(x - 33) < 1e-9 && Math.abs(y - 44) < 1e-9);
  // a dot painted at a known place of the plan comes back to that place
  const [u, v] = through(h, 40, 20),
    src = { width: 200, height: 150, data: new Uint8ClampedArray(200 * 150 * 4) };
  for (let j = -3; j <= 3; j++)
    for (let i = -3; i <= 3; i++) src.data[((Math.round(v) + j) * 200 + Math.round(u) + i) * 4] = 255;
  const out = straighten(src, h, 100, 60);
  assert.ok(out[(20 * 100 + 40) * 4] > 200);
  assert.equal(out[(20 * 100 + 60) * 4], 0);
  assert.equal(out[(20 * 100 + 40) * 4 + 3], 255);
});
test('corners in a line or crossed over are noticed', () => {
  assert.equal(
    perspective(
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ),
    null,
  );
  assert.ok(
    spans([
      [0, 0],
      [9, 1],
      [8, 9],
      [1, 8],
    ]),
  );
  assert.ok(
    spans([
      [1, 8],
      [8, 9],
      [9, 1],
      [0, 0],
    ]),
  );
  assert.ok(
    !spans([
      [0, 0],
      [9, 9],
      [9, 0],
      [0, 9],
    ]),
  );
});
test('the list has every bridge, and the places that must stay apart come first', () => {
  const { doc } = generate('555 blinker 2 Hz', cat),
    list = lookAt(doc, cat);
  assert.equal(list.filter(l => l.kind === 'join').length, doc.routes.traces.length);
  assert.equal(list[0].kind, 'apart');
  assert.match(list[0].text, /must not touch/);
  assert.ok(list.every(l => l.cells.length));
});
