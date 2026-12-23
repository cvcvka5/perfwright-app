import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, readBackup, isBackup } from '../src/core/backup.mjs';
import { catalogFile } from './helpers.mjs';
import { addOwn, addPart, freeOwnId, makeCatalog, makeOwn, newDoc } from '../src/core/index.mjs';

// a fresh catalogue each time: restoring adds parts of your own to it
const parts = () => makeCatalog(structuredClone(catalogFile));
const spec = name => ({
  name,
  rows: 1,
  count: 2,
  spacing: 0,
  look: 'module',
  width: 10,
  length: 6,
  height: 4,
  pins: [{ name: 'A' }, { name: 'B' }],
});
const nothing = () => ({ store: { current: 'p1', items: {} }, blocks: [], stock: [], measured: {}, pins: {} });
function browser() {
  const cat = parts();
  addOwn(cat, makeOwn(spec('Buzzer board'), freeOwnId(cat)));
  const doc = addPart(newDoc(20, 14), cat, 'own-1', 2, 2);
  const have = {
    ...nothing(),
    store: {
      current: 'p1',
      items: { p1: { name: 'Alarm', updated: 4, doc, versions: [{ name: 'first', at: 3, doc }] } },
    },
    blocks: [{ name: 'Beeper', doc }],
    stock: [{ id: 'res-quarter', value: '1k', count: 7 }],
  };
  return { cat, doc, have };
}

test('a backup brings everything back into an empty browser', () => {
  const { cat, have } = browser(),
    file = makeBackup(have, cat);
  assert.ok(isBackup(file));
  assert.ok(!isBackup('{"board":{}}') && !isBackup('* netlist'));
  const fresh = parts(),
    back = readBackup(file, nothing(), fresh);
  const [p] = Object.values(back.store.items);
  assert.equal(p.name, 'Alarm');
  assert.equal(p.versions[0].name, 'first');
  assert.equal(fresh.get('own-1').name, 'Buzzer board');
  assert.equal(back.blocks.length, 1);
  assert.deepEqual(back.stock, have.stock);
  assert.deepEqual(back.added, { projects: 1, parts: 1, blocks: 1, drawer: 1, skipped: 0 });
});
test('restoring twice adds nothing, and what is already here is never overwritten', () => {
  const { cat, have } = browser(),
    file = makeBackup(have, cat);
  const same = readBackup(file, have, cat);
  assert.deepEqual(same.added, { projects: 0, parts: 0, blocks: 0, drawer: 0, skipped: 0 });
  assert.equal(Object.keys(same.store.items).length, 1);
  have.store.items.p1.doc = newDoc(20, 14);
  have.stock = [{ id: 'res-quarter', value: '1k', count: 1 }];
  const both = readBackup(file, have, cat);
  assert.deepEqual(
    Object.values(both.store.items).map(p => p.name),
    ['Alarm', 'Alarm 2'],
  );
  assert.equal(both.store.items.p1.doc.parts.length, 0);
  assert.equal(both.stock[0].count, 1);
});
test('a part of your own that took the same number gets a new one', () => {
  const { cat, have } = browser(),
    file = makeBackup(have, cat);
  const other = parts();
  addOwn(other, makeOwn(spec('Relay board'), 'own-1'));
  const back = readBackup(file, nothing(), other);
  const [p] = Object.values(back.store.items);
  assert.equal(p.doc.parts[0].id, 'own-2');
  assert.equal(p.versions[0].doc.parts[0].id, 'own-2');
  assert.equal(other.get('own-1').name, 'Relay board');
  assert.equal(other.get('own-2').name, 'Buzzer board');
});
test('a damaged backup is refused or its bad entries are counted', () => {
  const cat = parts();
  assert.throws(() => readBackup('{"perfwright":"backup"', nothing(), cat), /backup/);
  const back = readBackup(
    JSON.stringify({
      perfwright: 'backup',
      projects: [{ name: 'x', doc: { board: {} } }, null],
      own: [{ id: 'own-1' }, { id: '__proto__', ...spec('x') }],
      blocks: 'no',
      stock: [{ id: 'nothing', count: 2 }],
    }),
    nothing(),
    cat,
  );
  assert.deepEqual(back.added, { projects: 0, parts: 0, blocks: 0, drawer: 0, skipped: 4 });
});
