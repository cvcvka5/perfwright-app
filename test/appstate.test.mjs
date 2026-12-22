import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readStore,
  emptyStore,
  newId,
  projectList,
  freeName,
  duplicateProject,
  removeProject,
  findCommands,
} from '../src/core/appstate.mjs';

const store = {
  current: 'p1',
  items: { p1: { name: 'Clock', updated: 1, doc: {} }, p2: { name: 'Clock copy', updated: 5, doc: {} } },
};

test('a damaged store is replaced, a good one is read back', () => {
  for (const bad of [null, '', '{', '[]', '{"items":{}}']) assert.deepEqual(readStore(bad), emptyStore());
  assert.deepEqual(readStore(JSON.stringify(store)), store);
});
test('projects list newest first and names stay unique', () => {
  assert.deepEqual(
    projectList(store).map(p => p.id),
    ['p2', 'p1'],
  );
  assert.equal(newId(store), 'p3');
  assert.equal(freeName(store, 'Clock'), 'Clock 2');
  const d = duplicateProject(store, 'p1', 9);
  assert.equal(d.items.p3.name, 'Clock copy 2');
  assert.deepEqual(Object.keys(removeProject(d, 'p1').items), ['p2', 'p3']);
  assert.equal(Object.keys(store.items).length, 2, 'the input is not changed');
});
test('command search needs every word and puts title matches first', () => {
  const c = [
    { group: 'Export', title: 'Export Board SVG' },
    { group: 'Board', title: 'Route board' },
    { group: 'View', title: 'Schematic' },
  ];
  assert.deepEqual(
    findCommands(c, 'board').map(x => x.title),
    ['Export Board SVG', 'Route board'],
  );
  assert.deepEqual(
    findCommands(c, 'route').map(x => x.title),
    ['Route board'],
  );
  assert.deepEqual(
    findCommands(c, 'svg export').map(x => x.title),
    ['Export Board SVG'],
  );
  assert.equal(findCommands(c, 'nothing here').length, 0);
  assert.equal(findCommands(c, '  ').length, 3);
});
