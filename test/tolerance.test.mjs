import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRunner } from '../src/core/bench.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { TOLERANCE, tolerances } from '../src/core/tolerance.mjs';
import { cat, gen, read } from './helpers.mjs';

const { instance } = await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {});
const run = makeRunner(instance.exports);
function solve(doc) {
  const work = tolerances(doc, cat, run),
    progress = [];
  let step = work.next();
  for (; !step.done; step = work.next()) progress.push(step.value);
  assert.ok(progress.every((p, i) => p <= 1 && p >= (progress[i - 1] || 0)));
  return step.value;
}
const near = (a, b, share) => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${a} is not close to ${b}`);

test('divider: the worst case is the one from the formula', () => {
  let doc = newDoc(30, 20);
  doc = addPart(doc, cat, 'res-quarter', 5, 5, 0, '10k');
  doc = addPart(doc, cat, 'res-quarter', 5, 9, 0, '10k');
  doc.nets = [
    { name: '10V', pins: ['R1.1'] },
    { name: 'MID', pins: ['R1.2', 'R2.1'] },
    { name: 'GND', pins: ['R2.2'] },
  ];
  const { rows } = solve(doc),
    r = TOLERANCE.resistor,
    v = TOLERANCE.supply;
  assert.deepEqual(
    rows.map(row => row.nets),
    [['MID']],
  );
  near(rows[0].usual, 5, 0.001);
  near(rows[0].high, (10 * (1 + v) * (1 + r)) / (1 + r + 1 - r), 0.001);
  near(rows[0].low, (10 * (1 - v) * (1 - r)) / 2, 0.001);
  assert.equal(rows[0].blame[0], '10V');
});
test('555: the frequency follows 1.44 / ((R1 + 2 R2) C), and the timing capacitor matters most', () => {
  for (const text of ['555 blinker 2 Hz', '555 blinker 2000 Hz']) {
    const { rows } = solve(gen(text).doc),
      [first] = rows;
    assert.equal(first.unit, 'Hz');
    assert.deepEqual(first.nets.sort(), ['DIS', 'LEDA', 'OUT', 'THR']);
    assert.equal(first.blame[0], 'C1');
    near(first.high / first.usual, 1 / ((1 - TOLERANCE.resistor) * (1 - TOLERANCE.capacitor)), 0.03);
    near(first.low / first.usual, 1 / ((1 + TOLERANCE.resistor) * (1 + TOLERANCE.capacitor)), 0.03);
    assert.ok(!first.stops);
  }
});
test('without a supply there is nothing to say', () => {
  assert.match(solve(gen('low pass 1 kHz').doc).error, /supply/);
});
