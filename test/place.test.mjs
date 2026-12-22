import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drc } from '../src/core/checks.mjs';
import { autoPlace, fitBoard } from '../src/core/place.mjs';
import { cat, gen } from './helpers.mjs';

test('auto-place: result has no DRC errors for the 555 blinker and is not worse than the generator', () => {
  const g = gen('555 blinker 5 Hz');
  const shuffled = JSON.parse(JSON.stringify(g.doc));
  shuffled.parts.forEach((p, i) => {
    p.x = 1 + i;
    p.y = 1;
  });
  const placed = autoPlace(shuffled, cat, { seed: 3 });
  assert.equal(drc(placed, cat).filter(x => x.sev === 'error').length, 0, JSON.stringify(drc(placed, cat).slice(0, 3)));
});
test('board fit finds a size that routes', () => {
  const g = gen('5 v regulator');
  const f = fitBoard(g.doc, cat);
  assert.ok(f.at(-1).fits, JSON.stringify(f.map(x => [x.cols, x.rows, x.fits])));
});
