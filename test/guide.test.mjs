import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRoutes, addPart, newDoc } from '../src/core/doc.mjs';
import { bridgeLine, guide, spoken } from '../src/core/guide.mjs';
import { named } from '../src/core/names.mjs';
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
test('steps read well aloud', () => {
  const say = text => spoken({ text });
  assert.equal(
    say('Insert R1 (Resistor, 330) from the top: pin 1 at hole (5,11).'),
    'Insert R 1 Resistor, 330 from the top: pin 1 at hole 5, 11.',
  );
  assert.equal(
    say('Net A: bridge the pads (9,11) -> (9,10) -> (9,9) with solder.'),
    'Net A: bridge the pads hole 9, 11, then hole 9, 10, then hole 9, 9 with solder.',
  );
  assert.equal(say('cut 19 mm of red wire, strip 3 mm'), 'cut 19 millimetres of red wire, strip 3 millimetres');
  assert.equal(say('between R1.2, U3.14'), 'between R 1 pin 2, U 3 pin 14');
});

test('a bridge is told as straight lines between its corners, not pad by pad', () => {
  const run = n => Array.from({ length: n }, (_, i) => i);
  assert.equal(bridgeLine([[1, 4], ...run(6).map(i => [1 + i + 1, 4])]), 'in a straight line from (1,4) to (7,4)');
  assert.equal(
    bridgeLine([
      [17, 1],
      [17, 0],
      [16, 0],
      [15, 0],
      [15, 1],
      [15, 2],
    ]),
    'in 3 straight lines: (17,1) → (17,0) → (15,0) → (15,2)',
  );
  assert.equal(
    bridgeLine([
      [1, 1],
      [2, 1],
    ]),
    'from (1,1) to (2,1)',
  );
});

test('a pin whose name is its number is not named twice', () => {
  assert.equal(named({ pin: 1, name: '1' }), '');
  assert.equal(named({ pin: 1, name: 'VCC' }), ' (VCC)');
});
