import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchParts } from '../src/core/search.mjs';
import { catalogFile } from './helpers.mjs';

const find = q => searchParts(catalogFile.parts, q),
  ids = q => find(q).list.map(p => p.id);

test('a resistance finds resistors and carries the value', () => {
  for (const [q, value] of [
    ['220 ohm', '220'],
    ['1k', '1k'],
    ['4.7k', '4.7k'],
    ['4k7', '4k7'],
    ['1M', '1M'],
    ['330R', '330'],
  ]) {
    assert.equal(find(q).value, value, q);
    assert.ok(ids(q).includes('res-quarter') && ids(q).every(id => id.startsWith('res-')), q);
  }
});

test('a capacitance finds capacitors, electrolytic first from 1 µF up', () => {
  assert.equal(find('10uF').value, '10u');
  assert.match(ids('10uF')[0], /^cap-elec/);
  assert.equal(find('100 nF').value, '100n');
  assert.equal(ids('100 nF')[0], 'cap-disc');
});

test('everyday names, LED colours and small typos find the part', () => {
  assert.ok(ids('button').includes('tact-6x6'));
  assert.ok(ids('push button').includes('tact-6x6'));
  assert.equal(find('red led').value, 'red');
  assert.equal(ids('red led')[0], 'led-5mm');
  assert.ok(ids('resistr').includes('res-quarter'));
  assert.ok(ids('capacitr').includes('cap-disc'));
});

test('ordinary searches are unchanged', () => {
  assert.equal(find('ne555').value, '');
  assert.ok(ids('ne555').includes('ne555'));
  assert.ok(ids('220').includes('pololu-tmc2209') || ids('220').length > 0);
  assert.deepEqual(ids('zzzzqqq'), []);
});
