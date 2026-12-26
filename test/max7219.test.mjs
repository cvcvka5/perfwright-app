// The bare MAX7219: it scans a seven-segment display wired to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sketch } from '../src/core/arduino.mjs';
import { compile } from '../src/core/compile.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { cat, engine, load } from './helpers.mjs';

// a Nano, the chip, a four-digit common cathode display and the resistor on ISET
function circuit(rset) {
  let doc = newDoc(90, 60);
  for (const [id, x, y, value] of [
    ['arduino-nano', 2, 2],
    ['max7219', 30, 5],
    ['cc56-12', 30, 30],
    ['res-quarter', 60, 5, '28k'],
  ])
    doc = addPart(doc, cat, id, x, y, 0, value);
  const [nano, chip, shows, res] = doc.parts,
    pin = (p, name) => `${p.ref}.${cat.get(p.id).pins.find(q => q.name === name).n}`;
  const seg = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'DP'];
  doc.nets = [
    { name: 'GND', pins: [pin(nano, 'GND'), pin(chip, 'GND')] },
    { name: '5V', pins: [pin(nano, '5V'), pin(chip, 'V+')] },
    { name: 'DIN', pins: [pin(nano, 'D12'), pin(chip, 'DIN')] },
    { name: 'CLK', pins: [pin(nano, 'D11'), pin(chip, 'CLK')] },
    { name: 'LOAD', pins: [pin(nano, 'D10'), pin(chip, 'LOAD')] },
    ...seg.map(s => ({ name: s, pins: [pin(chip, 'SEG' + s.toUpperCase()), pin(shows, s)] })),
    ...[1, 2, 3, 4].map(n => ({ name: 'D' + n, pins: [pin(chip, 'DIG' + (n - 1)), pin(shows, 'DIG' + n)] })),
  ];
  if (rset) {
    doc.nets.find(n => n.name === '5V').pins.push(`${res.ref}.1`);
    doc.nets.push({ name: 'ISET', pins: [`${res.ref}.2`, pin(chip, 'ISET')] });
  }
  return doc;
}
const code = body => `void send(int reg, int data) {
  digitalWrite(10, LOW); shiftOut(12, 11, MSBFIRST, reg); shiftOut(12, 11, MSBFIRST, data); digitalWrite(10, HIGH);
}
void setup() { pinMode(10, OUTPUT); pinMode(11, OUTPUT); pinMode(12, OUTPUT); ${body} }
void loop() {}`;
// the average current of each LED, as the segments of the four digits
function seen(doc, source) {
  const { net, sim } = load(doc),
    sketch = new Sketch(compile(source), sim, net.mcu, () => {});
  sketch.run(0.05);
  const items = net.items.filter(it => it.kind === 'segment'),
    sum = new Float64Array(items.length),
    steps = 400;
  for (let i = 0; i < steps; i++) {
    sketch.run(0.000097);
    const amps = new Float64Array(engine.memory.buffer, engine.sim_currents(), net.text.split('\n').length);
    items.forEach((it, k) => (sum[k] += Math.max(0, amps[it.index]) / steps));
  }
  const bytes = [0, 0, 0, 0];
  items.forEach((it, k) => sum[k] > 2e-4 && (bytes[it.digit] |= 1 << it.bit));
  return { bytes, sum, sketch };
}
const SHOW =
  'send(12, 1); send(11, 3); send(10, 15); send(9, 0x0F); send(1, 1); send(2, 2); send(3, 3); send(4, 0x84);';

test('a MAX7219 lights the digits of a display wired to it', () => {
  // decoded 1, 2, 3 and 4 with its point; bit 0 is segment a here
  assert.deepEqual(seen(circuit(true), code(SHOW)).bytes, [0x06, 0x5b, 0x4f, 0xe6]);
});
test('a segment gets a quarter of its current, one digit of four at a time', () => {
  const { sum } = seen(circuit(true), code('send(12, 1); send(11, 3); send(10, 15); send(1, 0x40);'));
  const lit = Math.max(...sum);
  assert.ok(lit > 0.003 && lit < 0.007, String(lit));
});
test('a MAX7219 stays dark until woken, and without its resistor', () => {
  assert.deepEqual(seen(circuit(true), code('send(1, 0xFF);')).bytes, [0, 0, 0, 0]);
  const bare = seen(circuit(false), code(SHOW));
  assert.deepEqual(bare.bytes, [0, 0, 0, 0]);
  assert.match(bare.sketch.listeners[0].device.state().text, /ISET/);
});
