import test from 'node:test';
import assert from 'node:assert/strict';
import { findingKey, ignore, restore, notIgnored, parseProject } from '../src/core/index.mjs';
import { cat } from './helpers.mjs';

const found = msg => ({ code: 'i2c-no-pullup', sev: 'warning', msg, refs: [] });
const doc = parseProject({ board: { cols: 20, rows: 20 }, parts: [], nets: [] }, cat);

test('one finding or a whole kind can be ignored and restored', () => {
  const list = [found('net SDA'), found('net SCL')];
  assert.equal(notIgnored(ignore(doc, findingKey(list[0])), list).length, 1);
  assert.equal(notIgnored(ignore(doc, 'i2c-no-pullup'), list).length, 0);
  assert.equal(restore(ignore(doc, 'i2c-no-pullup'), 'i2c-no-pullup').ignored, undefined);
});
test('a finding stays ignored when the part moves', () =>
  assert.equal(findingKey(found('pin at (3,4) is open')), findingKey(found('pin at (9,1) is open'))));
test('the list is saved with the project, strings only', () => {
  const saved = JSON.stringify({ ...doc, ignored: ['a', 7, 'x'.repeat(400)] });
  assert.deepEqual(parseProject(saved, cat).ignored, ['a']);
});
