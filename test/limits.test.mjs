import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erc } from '../src/core/checks.mjs';
import { powerBudget } from '../src/core/review.mjs';
import { dropGrow } from '../src/core/smart.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';

// parts: [ref, id, value]; nets: { name: 'M1.GP2 R1.1' }, with pin names or numbers
function build(parts, nets) {
  const id = Object.fromEntries(parts);
  return {
    ...newDoc(60, 40),
    parts: parts.map(([ref, id, value], i) => ({ ref, id, value, x: 2, y: 2 + 3 * i, rot: 0 })),
    nets: Object.entries(nets).map(([name, pins]) => ({
      name,
      pins: pins.split(' ').map(text => {
        const [ref, name] = text.split('.'),
          pin = cat.get(id[ref]).pins.find(p => p.name === name || String(p.n) === name);
        assert.ok(pin, text);
        return `${ref}.${pin.n}`;
      }),
    })),
  };
}
const about = (parts, nets, code) =>
  erc(build(parts, nets), cat)
    .filter(issue => issue.code === code)
    .map(({ sev, msg }) => `${sev}: ${msg}`);

test('5 V on a 3.3 V pin is found: on the net, through a button, a potentiometer and a pull-up', () => {
  const volts = (parts, nets, board = 'rpi-pico') => about([['M1', board], ...parts], nets, 'pin-overvoltage');
  assert.match(volts([], { '5V': 'M1.VBUS M1.GP2' })[0], /^error: M1 GP2 can get 5 V, but stands 3\.3 V/);
  assert.match(
    volts([['SW1', 'tact-6x6']], { VCC: 'M1.VBUS SW1.A1', KEY: 'SW1.B1 M1.GP2' })[0],
    /^error: .*SW1 connects it to VCC when pressed\. Use 3V3/,
  );
  assert.match(
    volts([['RV1', 'pot-9mm', '10k']], { '5V': 'RV1.1', GND: 'RV1.3 M1.GND', X: 'RV1.W M1.GP26' })[0],
    /^error/,
  );
  assert.match(
    volts([['R1', 'res-quarter', '4.7k']], { '5V': 'R1.1', SDA: 'R1.2 M1.GP4' })[0],
    /^warning: .*R1 pulls it up/,
  );
  // the pull-up on the Raspberry Pi itself holds it lower, not low enough
  assert.match(
    volts([['R1', 'res-quarter', '2.2k']], { '5V': 'R1.1', SDA: 'R1.2 M1.GP2' }, 'rpi-5')[0],
    /can get 4\.1 V/,
  );
});
test('what is safe on a 3.3 V pin is left alone', () => {
  const none = (parts, nets, board = 'rpi-pico') =>
    assert.deepEqual(about([['M1', board], ...parts], nets, 'pin-overvoltage'), []);
  const divider = [
    ['R1', 'res-quarter', '10k'],
    ['R2', 'res-quarter', '20k'],
  ];
  none(divider, { '5V': 'R1.1', ECHO: 'R1.2 R2.1 M1.GP2', GND: 'R2.2 M1.GND' });
  none([['SW1', 'tact-6x6']], { '3V3': 'M1.3V3 SW1.A1', KEY: 'SW1.B1 M1.GP2' });
  none(
    [
      ['RV1', 'pot-9mm', '10k'],
      ['R1', 'res-quarter', '10k'],
    ],
    {
      '5V': 'R1.1',
      TOP: 'R1.2 RV1.1',
      GND: 'RV1.3 M1.GND',
      X: 'RV1.W M1.GP26',
    },
  );
  none([['R1', 'res-quarter', '4.7k']], { '5V': 'R1.1 M1.5V', SDA: 'R1.2 M1.A4' }, 'arduino-nano');
  // the RP2350 stands 5 V on its digital pins, not on those that measure
  const button = pin => ({ VCC: 'M1.VBUS SW1.A1', KEY: `SW1.B1 M1.${pin}` });
  none([['SW1', 'tact-6x6']], button('GP2'), 'rpi-pico-2');
  assert.equal(
    about(
      [
        ['M1', 'rpi-pico-2'],
        ['SW1', 'tact-6x6'],
      ],
      button('GP26'),
      'pin-overvoltage',
    ).length,
    1,
  );
});
test('12 V on an Arduino pin is found, a divider for it is fine', () => {
  const at = value =>
    about(
      [
        ['M1', 'arduino-nano'],
        ['R1', 'res-quarter', '10k'],
        ['R2', 'res-quarter', value],
      ],
      { '12V': 'R1.1', A: 'R1.2 R2.1 M1.A0', GND: 'R2.2 M1.GND' },
      'pin-overvoltage',
    );
  assert.equal(at('10k').length, 1);
  assert.deepEqual(at('4.7k'), []);
});
test('a load that is too much for one pin is found, with what to do about it', () => {
  const load = (board, parts, nets) => about([['M1', board], ...parts], nets, 'pin-overload');
  const led = value => [
    ['D1', 'led-5mm', 'red'],
    ['R1', 'res-quarter', value],
  ];
  const lit = { X: 'M1.GP2 R1.1', L: 'R1.2 D1.A', GND: 'D1.K M1.GND' };
  assert.match(
    load('rpi-pico', [['D1', 'led-5mm', 'red']], { X: 'M1.GP2 D1.A', GND: 'D1.K M1.GND' })[0],
    /M1 GP2 is wired to D1 without a resistor.*Put 180 ohm in between; one pin is good for 12 mA/,
  );
  assert.match(load('rpi-pico', led('47'), lit)[0], /gives about 15 mA to D1\. Use larger resistors, about 180 ohm/);
  assert.deepEqual(load('rpi-pico', led('330'), lit), []);
  // lit by a low pin, and the wrong way round for a high one
  const low = { X: 'M1.D2 D1.K', L: 'D1.A R1.1', '5V': 'R1.2 M1.5V' };
  assert.match(load('arduino-nano', led('100'), low)[0], /24 mA/);
  assert.deepEqual(load('arduino-nano', led('220'), low), []);
  assert.match(load('rpi-5', [['M2', 'motor-dc']], { X: 'M1.GP17 M2.1', GND: 'M2.2 M1.GND' })[0], /drive M2 by itself/);
  assert.match(
    load('arduino-nano', [['K1', 'srd-05vdc-sl-c']], { X: 'M1.D2 K1.2', GND: 'K1.5 M1.GND' })[0],
    /drive K1 by itself/,
  );
  const base = { X: 'M1.GP2 Q1.B', GND: 'Q1.E M1.GND' };
  assert.match(load('rpi-pico', [['Q1', '2n3904']], base)[0], /Put 1k in between/);
  // a shunt on an input is no load
  assert.deepEqual(load('rpi-pico', [['R1', 'res-quarter', '100']], { X: 'M1.GP26 R1.1', GND: 'R1.2 M1.GND' }), []);
});
test('all pins together: ten bright LEDs are too much for a Pico and fine for a Pico 2', () => {
  const parts = [],
    nets = { GND: 'M1.GND' };
  for (let i = 0; i < 10; i++) {
    parts.push([`D${i}`, 'led-5mm', 'red'], [`R${i}`, 'res-quarter', '150']);
    nets['P' + i] = `M1.GP${i} R${i}.1`;
    nets['L' + i] = `R${i}.2 D${i}.A`;
    nets.GND += ` D${i}.K`;
  }
  const all = board => about([['M1', board], ...parts], nets, 'pins-overload');
  assert.match(all('rpi-pico')[0], /about 68 mA .* good for 50 mA/);
  assert.deepEqual(all('rpi-pico-2'), []);
});
test('Auto never wires a part so that a pin is overloaded or gets too much', () => {
  for (const board of ['arduino-nano', 'rpi-pico', 'rpi-5'])
    for (const id of [
      'led-5mm',
      'pot-9mm',
      'tact-6x6',
      'hc-sr04',
      'hc-sr501',
      'lcd-1602',
      'bme280',
      '2n3904',
      'rgb-led-cc',
      'relay-module-1ch',
    ]) {
      const made = dropGrow(addPart(newDoc(44, 30), cat, board, 2, 2), cat, id, 16, 3),
        bad = erc(made.doc, cat).filter(({ code }) => /^pins?-over|level/.test(code));
      assert.deepEqual(bad, [], `${id} on ${board}`);
    }
});
test('the power budget knows what the 3.3 V pin of a board can give', () => {
  const rail = board =>
    powerBudget(
      build(
        [
          ['M1', board],
          ['M2', 'esp32-devkitc'],
        ],
        { '3V3': 'M1.3V3 M2.3V3' },
      ),
      cat,
    )[0];
  assert.deepEqual([rail('arduino-nano').limitMa, rail('arduino-nano').status], [50, 'OVERLOADED']);
  assert.deepEqual([rail('rpi-pico').limitMa, rail('rpi-pico').status], [300, 'ok']);
});
