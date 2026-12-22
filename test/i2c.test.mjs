import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { Nano, readHex } from '../src/core/mcu.mjs';
const read = f => fs.readFileSync(new URL(f, import.meta.url));
const x = (await WebAssembly.instantiate(read('../sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {}))
  .instance.exports;
const PARTS = [
  'arduino-nano',
  'ssd1306-i2c-gnd-vcc',
  'lcd-1602-i2c',
  'ds3231-rtc',
  'bh1750',
  'servo-sg90',
  'buzzer-passive',
];
function board(skipPower = '') {
  let d = newDoc(110, 60);
  PARTS.forEach((id, k) => {
    d = addPart(d, cat, id, 4 + k * 14, 20);
  });
  const refs = d.parts.map(p => p.ref),
    nets = { GND: [], '5V': [], SDA: [], SCL: [], SERVO: [], TONE: [] };
  d.parts.forEach((p, k) => {
    const pins = cat.get(p.id).pins,
      add = (net, test) => {
        const q = pins.find(test);
        if (q) nets[net].push(p.ref + '.' + q.n);
      };
    if (!k) {
      for (const [net, n] of [
        ['GND', 'GND'],
        ['5V', '5V'],
        ['SDA', 'A4'],
        ['SCL', 'A5'],
        ['SERVO', 'D5'],
        ['TONE', 'D6'],
      ])
        add(net, q => q.name === n);
      return;
    }
    if (p.id === 'buzzer-passive') {
      nets.TONE.push(p.ref + '.1');
      nets.GND.push(p.ref + '.2');
      return;
    }
    add('GND', q => q.role === 'ground');
    if (p.id !== skipPower) add('5V', q => /^(VCC|VIN|VDD)$/.test(q.name));
    add('SDA', q => /^SDA/.test(q.name));
    add('SCL', q => /^SCL/.test(q.name));
    if (k === 5) add('SERVO', q => q.name === 'SIG');
  });
  d.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins }));
  return { d, refs };
}
function boot(d) {
  const net = simNetlist(d, cat, {}, { mcu: true }),
    b = new TextEncoder().encode(net.text),
    at = x.sim_buffer(b.length);
  new Uint8Array(x.memory.buffer, at, b.length).set(b);
  assert.equal(x.sim_load(), 0);
  let out = '';
  for (const i of net.mcu.i2c) {
    i.now = () => new Date(2026, 11, 22, 14, 35, 9).getTime();
    i.lux = () => 500;
  }
  const nano = new Nano(
    readHex(String(read('../firmware/i2ctest.hex'))).program,
    {
      step: s => assert.equal(x.sim_step(1, s), 0),
      pin: (e, v, o) => x.sim_pin(e, v, o),
      volts: () => new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
    },
    net.mcu,
    c => {
      out += String.fromCharCode(c);
    },
  );
  return { net, nano, serial: () => out, dev: k => nano.devices.find(q => q.kind === k).device };
}
test('displays, clock, light sensor, servo and buzzer all answer', () => {
  const { d } = board(),
    b = boot(d);
  assert.deepEqual(b.net.skipped, []);
  b.nano.run(0.5);
  const [scan, time, light] = b.serial().split('\n');
  assert.equal(scan, '35 39 60 104 ');
  assert.equal(time, '09 35 14 03 22 12 26 ');
  assert.equal(light, '600');
  const o = b.dev('oled');
  assert.ok(o.lit(0, 0) && o.lit(127, 7) && o.lit(127, 63));
  assert.ok(!o.lit(0, 8) && !o.lit(126, 63));
  assert.deepEqual(b.dev('lcd').lines(), ['Hello           ', '21°C            ']);
  assert.ok(b.dev('lcd').light);
  assert.ok(Math.abs(b.nano.servos[0].angle - 90) < 1.5, String(b.nano.servos[0].angle));
  const hz = b.nano.pitch(b.nano.tones[0]);
  assert.ok(hz > 950 && hz < 1010, String(hz));
});
test('a device without power stays silent', () => {
  const b = boot(board('lcd-1602-i2c').d);
  b.nano.run(0.1);
  assert.equal(b.serial().split('\n')[0], '35 60 104 ');
});
test('a device on the wrong pins stays silent', () => {
  const { d } = board();
  const [a, c] = ['SDA', 'SCL'].map(n => d.nets.find(q => q.name === n).pins),
    i = a.findIndex(p => p.startsWith('M2.')),
    j = c.findIndex(p => p.startsWith('M2.'));
  [a[i], c[j]] = [c[j], a[i]];
  const b = boot(d);
  b.nano.run(0.1);
  assert.equal(b.serial().split('\n')[0], '35 39 104 ');
});
