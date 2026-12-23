import { test } from 'node:test';
import assert from 'node:assert/strict';
import { charts } from '../scripts/stats.mjs';
import { catalogFile, read } from './helpers.mjs';

test('the README charts match the catalogue', () => {
  for (const [name, text] of Object.entries(charts()))
    assert.equal(read('docs/images/' + name).toString(), text, `${name} is old: run npm run stats`);
});

test('every part is counted once in each chart', () => {
  const made = charts();
  for (const name of ['parts-by-kind.svg', 'parts-checked.svg']) {
    const total = [...made[name].matchAll(/fill="#eef2f8">(\d+)</g)].reduce((sum, m) => sum + +m[1], 0);
    assert.equal(total, catalogFile.parts.length, name);
  }
});
