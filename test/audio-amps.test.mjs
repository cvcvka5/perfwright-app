// LM386 and AD620: gain blocks with their gain set by what is wired to them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { cat, load } from './helpers.mjs';

// parts: [id, value]; nets: name -> ['ref index'.'pin name' or 'R1.1']
function circuit(parts, nets) {
  let doc = newDoc(90, 60);
  parts.forEach(([id, value], i) => (doc = addPart(doc, cat, id, 3 + 20 * (i % 4), 3 + 20 * (i >> 2), 0, value)));
  const pin = text => {
    const [i, name] = text.split(':'),
      part = doc.parts[i];
    return `${part.ref}.${cat.get(part.id).pins.find(q => q.name === name || String(q.n) === name).n}`;
  };
  doc.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins: pins.map(pin) }));
  const { net, sim, v } = load(doc);
  for (let i = 0; i < 200; i++) sim.step(1e-3);
  return { net, v };
}
const near = (a, b, off) => assert.ok(Math.abs(a - b) <= off, `${a} is not close to ${b}`);
// an LM386 on 9 V with 10 mV on its input from a divider
const amp = (extra, nets = {}) =>
  circuit([['lm386'], ['res-quarter', '899k'], ['res-quarter', '1k'], ['battery-9v'], ...extra], {
    GND: ['0:GND', '2:2', '3:-', '0:IN-'],
    VS: ['0:VS', '3:+', '1:1'],
    IN: ['1:2', '2:1', '0:IN+'],
    OUT: ['0:OUT'],
    ...nets,
  });

test('an LM386 rests at half its supply and amplifies twenty times', () => {
  const { v } = amp([]);
  near(v('IN'), 0.01, 0.001);
  near(v('OUT'), 4.5 + 20 * v('IN'), 0.05);
});
test('a capacitor from pin 1 to pin 8 makes it two hundred, with 1.2 k in series fifty', () => {
  const straight = amp([['cap-elec-6v3', '10u']], { G1: ['0:GAIN1', '4:1'], G2: ['0:GAIN2', '4:2'] });
  near(straight.v('OUT'), 4.5 + 200 * straight.v('IN'), 0.2);
  const series = amp(
    [
      ['cap-elec-6v3', '10u'],
      ['res-quarter', '1.2k'],
    ],
    { G1: ['0:GAIN1', '4:1'], M: ['4:2', '5:1'], G2: ['0:GAIN2', '5:2'] },
  );
  near(series.v('OUT'), 4.5 + 50 * series.v('IN'), 0.1);
});
test('an AD620 gives the difference of its inputs, times the gain of its resistor', () => {
  // 499 ohm gives a gain of 100; 10 mV between the inputs
  const { v } = circuit(
    [['ad620'], ['res-quarter', '499'], ['battery-9v'], ['battery-9v'], ['res-quarter', '899k'], ['res-quarter', '1k']],
    {
      GND: ['0:REF', '2:-', '3:+', '5:2', '0:IN-'],
      P: ['0:V+', '2:+', '4:1'],
      N: ['0:V-', '3:-'],
      IN: ['4:2', '5:1', '0:IN+'],
      A: ['0:RG1', '1:1'],
      B: ['0:RG2', '1:2'],
      OUT: ['0:OUT'],
    },
  );
  near(v('OUT'), 100 * v('IN'), 0.02);
  near(v('OUT'), 1, 0.02);
});
