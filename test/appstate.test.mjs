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
  addVersion,
  removeVersion,
  MAX_VERSIONS,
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

test('a named version keeps its own copy of the board', () => {
  const doc = { parts: [{ ref: 'R1' }] };
  const item = addVersion({ name: 'Clock', doc }, 'before stripboard', doc, 7);
  doc.parts.push({ ref: 'R2' });
  assert.equal(item.versions[0].name, 'before stripboard');
  assert.equal(item.versions[0].at, 7);
  assert.equal(item.versions[0].doc.parts.length, 1);
  assert.equal(addVersion(item, '  ', doc, 8).versions[1].name, 'Version 2');
});
test('old versions fall off the end and one can be removed', () => {
  let item = { name: 'Clock' };
  for (let n = 1; n <= MAX_VERSIONS + 2; n++) item = addVersion(item, '', { parts: [] }, n);
  assert.equal(item.versions.length, MAX_VERSIONS);
  assert.equal(item.versions[0].at, 3);
  assert.equal(new Set(item.versions.map(v => v.name)).size, MAX_VERSIONS, 'no two share a name');
  assert.equal(removeVersion(item, 0).versions[0].at, 4);
});

test('a command is also found by its other words', () => {
  const c = [{ group: 'View', title: 'Solder side', words: 'mirror flip' }];
  assert.equal(findCommands(c, 'mirror').length, 1);
});
