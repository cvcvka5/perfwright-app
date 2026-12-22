import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partList } from '../src/core/bom.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { exportShopping } from '../src/core/exports.mjs';
import { compareStock, readStock, setStock, stockOf, useUp } from '../src/core/stock.mjs';
import { cat } from './helpers.mjs';

const board = (...parts) =>
  parts.reduce(
    (doc, [id, value], i) => addPart(doc, cat, id, 2 + (i % 4) * 9, 2 + 6 * Math.floor(i / 4), 0, value),
    newDoc(60, 40),
  );
const check = (doc, stock) =>
  compareStock(partList(doc, cat), stock).lines.map(l => [l.value, l.have, l.missing, l.near?.value]);
const R = 'res-quarter';

test('the same value in another spelling counts, another package does not', () => {
  const doc = board([R, '1k'], [R, '1k'], [R, '4.7k']);
  assert.deepEqual(
    check(doc, [
      { id: R, value: '1000', count: 1 },
      { id: R, value: '4k7', count: 5 },
    ]),
    [
      ['1k', 1, 1, undefined],
      ['4.7k', 1, 0, undefined],
    ],
  );
  assert.deepEqual(check(doc, [{ id: 'res-half', value: '1k', count: 9 }])[0], ['1k', 0, 2, undefined]);
});
test('a close value is offered once, and only within 10 %', () => {
  const doc = board([R, '1k'], [R, '330']);
  assert.deepEqual(
    check(doc, [
      { id: R, value: '1.1k', count: 1 },
      { id: R, value: '470', count: 9 },
    ]),
    [
      ['1k', 0, 1, '1.1k'],
      ['330', 0, 1, undefined],
    ],
  );
  const twice = board([R, '1k'], [R, '1.05k']);
  assert.equal(check(twice, [{ id: R, value: '1.02k', count: 1 }]).filter(l => l[3]).length, 1);
});
test('a capacitor may be rated higher, never lower or unknown', () => {
  const doc = board(['cap-elec-16', '100u 25V']);
  const stock = value => check(doc, [{ id: 'cap-elec-16', value, count: 1 }])[0].slice(1);
  assert.deepEqual(stock('100u 50V'), [1, 0, undefined]);
  assert.deepEqual(stock('100u 16V'), [0, 1, undefined]);
  assert.deepEqual(stock('100u'), [0, 1, undefined]);
});
test('a part without a value takes any, after the exact wishes', () => {
  const doc = board(['led-5mm'], ['led-5mm', 'red']);
  assert.deepEqual(check(doc, [{ id: 'led-5mm', value: 'Red', count: 1 }]), [
    ['', 0, 1, undefined],
    ['red', 1, 0, undefined],
  ]);
});
test('counts can be set, used up and saved; the shopping list has what is missing', () => {
  let stock = setStock([], R, '1k', 5);
  stock = setStock(stock, 'ne555', '', 1);
  assert.equal(stockOf(stock, R, '1K '), 5);
  const doc = board([R, '1k'], [R, '1k'], ['ne555'], ['ne555']);
  assert.equal(
    exportShopping(doc, cat, stock),
    'buy,part,value,package,for\n1,"NE555","","' + cat.get('ne555').fp + '","U1 U2"',
  );
  assert.deepEqual(useUp(partList(doc, cat), stock), [{ id: R, value: '1k', count: 3 }]);
  assert.deepEqual(
    setStock(stock, R, '1k', 0).map(e => e.id),
    ['ne555'],
  );
  assert.deepEqual(
    readStock(JSON.stringify([...stock, { id: 'nope', count: 3 }, null, { id: R, value: 'x', count: -2 }]), cat),
    stock,
  );
  for (const bad of [null, '', '{', '{}', '3']) assert.deepEqual(readStock(bad, cat), []);
});
