import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from '../src/core/measure.mjs';

const sampled = (wave, seconds, step) => {
  const times = Array.from({ length: Math.round(seconds / step) }, (_, k) => k * step);
  return measure(times.map(wave), times);
};
test('a square wave: levels, frequency and duty', () => {
  const read = sampled(t => ((t * 50) % 1 < 0.25 ? 5 : 0), 0.5, 1e-4);
  assert.equal(read.min, 0);
  assert.equal(read.max, 5);
  assert.ok(Math.abs(1 / read.period - 50) < 0.1, String(read.period));
  assert.ok(Math.abs(read.duty - 0.25) < 0.01, String(read.duty));
  assert.ok(Math.abs(read.mean - 1.25) < 0.01);
});
test('ripple on a wave is not counted as turns, and a steady voltage has no period', () => {
  const wave = sampled(
    t => 2.5 + 2.5 * Math.sin(2 * Math.PI * 10 * t) + 0.2 * Math.sin(2 * Math.PI * 900 * t),
    1,
    1e-4,
  );
  assert.ok(Math.abs(1 / wave.period - 10) < 0.1, String(1 / wave.period));
  assert.ok(Math.abs(wave.duty - 0.5) < 0.03);
  assert.deepEqual(sampled(() => 3.3, 0.1, 1e-3).period, 0);
  assert.equal(sampled(t => (t < 0.05 ? 0 : 5), 0.1, 1e-3).period, 0, 'one step is not a frequency');
});
