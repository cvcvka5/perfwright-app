import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { perspective, through, spans, straighten, lookAt, compare } from '../src/core/photo.mjs';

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

// a perfboard drawn by hand: green board, a tinned joint at each pin, and solder wherever `solder` says
function drawn(solder, { cols = 8, rows = 5, k = 20, board = [30, 110, 60], tin = [200, 205, 210] } = {}) {
  const img = { width: cols * k, height: rows * k, data: new Uint8ClampedArray(cols * rows * k * k * 4) };
  const paint = (x, y, rgb) => img.data.set([...rgb, 255], (Math.round(y) * img.width + Math.round(x)) * 4);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) paint(x, y, board);
  for (const [a, b = a] of solder)
    for (let t = 0; t <= 1; t += 0.02) {
      const cx = (a[0] + (b[0] - a[0]) * t + 0.5) * k,
        cy = (a[1] + (b[1] - a[1]) * t + 0.5) * k;
      for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) paint(cx + i, cy + j, tin);
    }
  return img;
}
const pins = [
  [1, 1],
  [4, 1],
  [1, 2],
  [4, 2],
];
const list = [
  {
    kind: 'join',
    cells: [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ],
  },
  {
    kind: 'apart',
    cells: [
      [2, 1],
      [2, 2],
    ],
  },
];
const trace = [
  [
    [1, 1],
    [2, 1],
  ],
  [
    [2, 1],
    [3, 1],
  ],
  [
    [3, 1],
    [4, 1],
  ],
];
const joints = pins.map(p => [p]);

test('a board soldered as planned has nothing to mark', () => {
  const seen = compare(drawn([...joints, ...trace]), list, { cols: 8, pins });
  assert.deepEqual(seen, [[], []]);
});
test('a gap in a bridge and solder where two nets must stay apart are marked', () => {
  const img = drawn([
    ...joints,
    trace[0],
    trace[2],
    [
      [2, 1],
      [2, 2],
    ],
  ]);
  assert.deepEqual(compare(img, list, { cols: 8, pins }), [
    [
      [
        [2, 1],
        [3, 1],
      ],
    ],
    [
      [
        [2, 1],
        [2, 2],
      ],
    ],
  ]);
});
test('the solder side is read mirrored', () => {
  const flip = cells => cells.map(([x, y]) => [7 - x, y]);
  const img = drawn([...joints, trace[0], trace[2]].map(flip));
  assert.equal(compare(img, list, { cols: 8, pins, flip: true })[0].length, 1);
});
test('what a jumper covers is left to the eye', () => {
  const wires = [{ a: [2, 0], b: [3, 2] }];
  assert.deepEqual(compare(drawn([...joints, trace[0], trace[2]]), list, { cols: 8, pins, wires })[0], []);
});
test('a photo where solder and board look alike is not judged', () => {
  const img = drawn([...joints, ...trace], { tin: [40, 118, 68] });
  assert.equal(compare(img, list, { cols: 8, pins }), null);
});
