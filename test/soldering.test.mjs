import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc, pinHoles, withRoutes } from '../src/core/doc.mjs';
import { guide, spoken } from '../src/core/guide.mjs';
import { guidebook } from '../src/core/guidebook.mjs';
import { route } from '../src/core/route.mjs';
import { materials, solderTip } from '../src/core/soldering.mjs';
import { cat, gen } from './helpers.mjs';

const tip = (id, rot = 0) => solderTip(cat.get(id), pinHoles({ ref: 'X1', id, x: 10, y: 10, rot }, cat));

test('the marks on a part point at the right hole, also when it is turned', () => {
  assert.match(
    tip('led-5mm'),
    /longer leg is plus and goes in \(10,10\)\. The leg at the flat edge is minus and goes in \(11,10\)/,
  );
  assert.match(tip('led-5mm', 2), /flat edge is minus and goes in \(9,10\)/);
  assert.match(tip('1n4007'), /ring marks the K end, which goes in \(14,10\)/);
  assert.match(tip('cap-elec-16'), /minus leg, which goes in \(13,10\)/);
  assert.match(tip('ne555'), /pin 1, in \(10,10\)/);
  assert.match(tip('2n3904'), /E in \(10,10\), B in \(11,10\), C in \(12,10\)/);
  assert.match(tip('bme280'), /VCC goes in \(10,10\), GND in \(11,10\)/);
});
test('a tantalum marks plus where an electrolytic marks minus', () => {
  assert.match(tip('cap-tantalum'), /\+ printed on it marks the plus leg, which goes in \(10,10\)/);
  assert.doesNotMatch(tip('cap-tantalum'), /stripe/);
});
test('no false alarm: resistors and ceramic capacitors go in either way, a resistor network does not', () => {
  for (const id of ['res-quarter', 'cap-disc', 'crystal-hc49u'])
    assert.equal(tip(id), 'It works either way round.', id);
  assert.doesNotMatch(tip('res-array-sip9'), /either way/);
  assert.equal(tip('gl5528'), '');
  assert.doesNotMatch(tip('dipsw-4'), /socket|notch/);
});
test('every part in the catalogue gets a tip that names real holes, or none', () => {
  for (const part of cat.parts) assert.doesNotMatch(tip(part.id), /undefined|NaN|null/, part.id);
});
test('the first step adds up the wire, and a finished board stays finished', () => {
  const { doc } = gen('555 blinker 2 Hz'),
    done = withRoutes(doc, route(doc, cat).routes);
  done.routes = {
    traces: [
      {
        net: 'A',
        cells: [
          [0, 0],
          [1, 0],
          [2, 0],
        ],
      },
      {
        net: 'A',
        cells: [
          [0, 1],
          [1, 1],
          [2, 1],
          [3, 1],
          [4, 1],
        ],
      },
    ],
    wires: [{ net: 'GND', a: [0, 5], b: [10, 5] }],
  };
  // 10 holes of 2.54 mm and twice 3 mm bare: 32 mm. Four steps of 2.54 mm: 10.2 mm.
  assert.match(materials(done, cat), /9 parts, 4 cm of black wire, 2 cm of bare wire for one long bridge\./);
  assert.equal(materials(newDoc(), cat), '');
  const { steps } = guide(done, cat);
  assert.equal(steps[0].key, 'prepare'); // the keys are what old projects have ticked off
  assert.equal(steps.filter(step => step.phase === 'Prepare').length, 1);
});
test('the tip is read aloud and printed', () => {
  const doc = addPart(newDoc(30, 20), cat, 'led-5mm', 10, 10),
    { steps } = guide(doc, cat),
    step = steps.find(s => s.ref);
  assert.match(spoken(step), /longer leg is plus and goes in hole 10, 10\. /);
  assert.ok(guidebook(doc, cat, steps, 'x').includes('The longer leg is plus'));
});
