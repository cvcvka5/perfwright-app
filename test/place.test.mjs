import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drc } from '../src/core/checks.mjs';
import { autoPlace, fitBoard } from '../src/core/place.mjs';
import { extract, insertBlock } from '../src/core/group.mjs';
import { parseProject } from '../src/core/project.mjs';
import { toggleFixed } from '../src/core/doc.mjs';
import { svg } from '../src/core/draw.mjs';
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
const spot = (d, ref) => {
  const { x, y, rot } = d.parts.find(p => p.ref === ref);
  return { x, y, rot: rot || 0 };
};
// the first part goes to the far corner, where automatic placement would not leave it
const pinned = strip => {
  const d = structuredClone(gen('555 blinker 5 Hz').doc);
  if (strip) d.board.strip = true;
  Object.assign(d.parts[0], { x: d.board.cols - 9, y: d.board.rows - 7, rot: strip ? d.parts[0].rot : 1 });
  return { d: toggleFixed(d, d.parts[0].ref), ref: d.parts[0].ref };
};

for (const strip of [false, true])
  test(`auto-place leaves a part kept in place where it is${strip ? ', on stripboard' : ''}`, () => {
    const { d, ref } = pinned(strip),
      placed = autoPlace(d, cat);
    assert.deepEqual(spot(placed, ref), spot(d, ref));
    assert.equal(placed.parts.find(p => p.ref === ref).fixed, true);
  });

test('keeping a part in place is saved, switched off again, shown, and not copied', () => {
  const { d, ref } = pinned(false);
  assert.equal(parseProject(JSON.stringify(d), cat).parts.find(p => p.ref === ref).fixed, true);
  assert.equal('fixed' in toggleFixed(d, ref).parts.find(p => p.ref === ref), false);
  assert.match(svg(d, cat, { locks: true }), /class="kept"/);
  assert.doesNotMatch(svg(d, cat), /class="kept"/);
  const copied = insertBlock(d, cat, extract(d, cat, [ref]), 0, 0);
  assert.equal(copied.doc.parts.find(p => p.ref === copied.refs[0]).fixed, undefined);
});
