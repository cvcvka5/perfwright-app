import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc, pinHoles, partMatches } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';

test('rotation keeps hole spacing', () => {
  const d = addPart(newDoc(20, 20), cat, 'ne555', 5, 5, 1);
  const h = pinHoles(d.parts[0], cat);
  assert.equal(Math.hypot(h[0].x - h[1].x, h[0].y - h[1].y), 1);
  const w = pinHoles({ ...d.parts[0], rot: 0 }, cat);
  assert.equal(w[4].x - w[0].x, 3);
});
test('search: every word must match, in any order', () => {
  const find = q => cat.parts.filter(p => partMatches(p, q)).map(p => p.id);
  assert.ok(
    find('zener 5.1').includes('1n4733a') &&
      find('5.1 ZENER').includes('1n4733a') &&
      !find('zener 5.1').includes('1n4001'),
  );
  assert.equal(find('').length, cat.parts.length);
  assert.equal(find('zener nosuchword').length, 0);
});
