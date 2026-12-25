import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { isSimulated } from '../src/core/sim.mjs';
import { cat, load } from './helpers.mjs';

// a part on its own, its pins on the nets named after them; extra: more parts and what is on each net
function bench(id, nets, extra = []) {
  let doc = addPart(newDoc(60, 40), cat, id, 2, 2);
  extra.forEach(([other, value], i) => (doc = addPart(doc, cat, other, 30, 2 + 5 * i, 0, value)));
  const ref = doc.parts[0].ref,
    pin = text => (text.includes('.') ? text : ref + '.' + cat.get(id).pins.find(p => p.name === text).n);
  doc.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins: pins.map(pin) }));
  return doc;
}
const settled = doc => {
  const s = load(doc);
  for (let i = 0; i < 500; i++) s.sim.step(0.0001);
  return s;
};

test('the plain modules all have a model', () => {
  for (const id of [
    ...['adafruit-max4466', 'adafruit-max9814', 'sparkfun-acs712', 'sparkfun-ad8232', 'tsop38238', 'tcrt5000'],
    ...['6n137', 'moc3021', 'piezo-disc-7bb', 'fan-3pin', 'tl431', 'lm2596-mod', 'lm2596-module', 'mp1584-mod'],
    ...['mt3608-mod', 'mt3608-boost', 'xl6009-boost', 'sparkfun-logic-level-converter', 'ky-051-level-shifter'],
    ...['soic-adapter-8', 'soic-adapter-28'],
  ]) {
    assert.ok(isSimulated(cat, id), id);
    // on its own it still loads: no pin it asks for is missing
    assert.doesNotThrow(() => settled(bench(id, {})), id);
  }
});

test('a buck module gives 5 V from 12 V, a boost module 12 V from 5 V, and neither anything without input', () => {
  for (const [id, fed, out] of [
    ['lm2596-mod', '12V', 5],
    ['mt3608-mod', '+5V', 12],
  ]) {
    const nets = { [fed]: ['IN+'], GND: ['IN-', 'OUT-'], OUT: ['OUT+'] };
    const given = settled(bench(id, nets)).v('OUT');
    assert.ok(Math.abs(given - out) < 0.1, `${id} gives ${given}`);
    const idle = settled(bench(id, { IN: ['IN+'], GND: ['IN-', 'OUT-'], OUT: ['OUT+'] })).v('OUT');
    assert.ok(idle < 0.1, `${id} unfed gives ${idle}`);
  }
});

test('a TL431 holds its cathode at 2.5 V', () => {
  const doc = bench('tl431', { '+9V': ['R1.1'], K: ['R1.2', 'K', 'REF'], GND: ['A'] }, [['res-quarter', '1k']]);
  assert.ok(Math.abs(settled(doc).v('K') - 2.5) < 0.1);
});

test('a level converter carries a low from one side to the other and pulls each side to its own supply', () => {
  const nets = { '+5V': ['HV'], '3V3': ['LV'], GND: ['GND'], H: ['HV1'], L: ['LV1'] };
  const idle = settled(bench('sparkfun-logic-level-converter', nets));
  assert.ok(Math.abs(idle.v('H') - 5) < 0.2 && Math.abs(idle.v('L') - 3.3) < 0.2);
  const low = settled(bench('sparkfun-logic-level-converter', { ...nets, GND: ['GND', 'LV1'], L: [] }));
  assert.ok(low.v('H') < 0.8);
});
