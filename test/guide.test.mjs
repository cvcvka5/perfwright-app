import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRoutes, addPart, newDoc } from '../src/core/doc.mjs';
import { guide } from '../src/core/guide.mjs';
import { parseProject } from '../src/core/project.mjs';
import { route } from '../src/core/route.mjs';
import { cat, gen } from './helpers.mjs';

test('guide: one step per part, traces, wires and nets, low parts first', () => {
  const g = gen('555 blinker 2 Hz');
  const d = withRoutes(g.doc, route(g.doc, cat).routes);
  const gd = guide(d, cat);
  assert.ok(gd.steps.filter(s => s.ref).length === d.parts.length);
  assert.ok(gd.steps.filter(s => s.phase === 'Test').length === d.nets.length);
  const first = gd.steps.find(s => s.ref);
  assert.ok(cat.get(d.parts.find(p => p.ref === first.ref).id).g.h <= 3.5);
});
test('guide steps: unique keys, a side for the board view, progress survives the project file', () => {
  const d = gen('555 blinker 2 Hz').doc;
  const g = guide(d, cat),
    keys = g.steps.map(s => s.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(g.steps.every(s => s.side === 'parts' || s.side === 'solder'));
  const back = parseProject(JSON.stringify({ ...d, done: keys }), cat);
  assert.deepEqual(back.done, keys);
  assert.throws(() => parseProject(JSON.stringify({ ...d, done: [1] }), cat));
});
test('resistor colour bands: in the guide, exact values only', () => {
  const step = v => guide(addPart(newDoc(20, 12), cat, 'res-quarter', 4, 4, 0, v), cat).steps.find(s => s.ref).text;
  for (const [v, b] of [
    ['330', 'orange orange brown'],
    ['4k7', 'yellow violet red'],
    ['4.7k', 'yellow violet red'],
    ['1M', 'brown black green'],
    ['4.7', 'yellow violet gold'],
  ])
    assert.ok(step(v).includes('bands ' + b), v + ' ' + step(v));
  for (const v of ['4.75k', '', undefined]) assert.ok(!step(v).includes('bands'), String(v));
});
