// Layout tools leave room for everything a part is drawn as, not only the strip under its pins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomRect } from '../src/core/art.mjs';
import { addPart, newDoc, overlap } from '../src/core/doc.mjs';
import { optimise } from '../src/core/optimise.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { complete } from '../src/core/smart.mjs';
import { cat } from './helpers.mjs';

const stacked = doc =>
  doc.parts.flatMap((a, i) =>
    doc.parts
      .slice(i + 1)
      .filter(b => overlap(roomRect(a, cat), roomRect(b, cat)))
      .map(b => `${a.ref}/${b.ref}`),
  );
function board(ids) {
  return ids.reduce((doc, id, i) => addPart(doc, cat, id, 3 + ((i * 3) % 30), 12 + (i % 4)), newDoc(40, 30));
}
const crowd = [
  'hc-sr04',
  'hc-sr04',
  'arduino-nano',
  'hx711',
  'res-quarter',
  'res-quarter',
  'led-5mm',
  'cap-disc',
  'tact-6x6',
];

test('a part is drawn larger than the strip under its pins', () => {
  const [module, resistor] = board(['hx711', 'res-quarter']).parts;
  assert.ok(roomRect(module, cat).y1 - roomRect(module, cat).y0 > 3);
  assert.ok(roomRect(resistor, cat).y1 - roomRect(resistor, cat).y0 < 2);
});
test('Auto-place puts no part on another', () => {
  for (const seed of [1, 7, 23]) assert.deepEqual(stacked(autoPlace(board(crowd), cat, { seed })), [], `seed ${seed}`);
});
test('Find a better layout puts no part on another', () => {
  for (const seed of [1, 2]) {
    const found = optimise(board(crowd), cat, { seed, effort: 0.1 });
    assert.ok(found.improved);
    assert.deepEqual(stacked(found.doc), [], `seed ${seed}`);
  }
});
test('the support parts Auto adds stay out from under a module', () => {
  const doc = addPart(addPart(newDoc(60, 40), cat, 'arduino-nano', 2, 2), cat, 'hc-sr04', 30, 20),
    made = complete(doc, cat, doc.parts[1].ref).doc;
  assert.deepEqual(stacked(made), []);
});
