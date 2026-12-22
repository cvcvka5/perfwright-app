import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { Nano, readHex, NANO_PINS } from '../src/core/mcu.mjs';
const read = f => fs.readFileSync(new URL(f, import.meta.url)),
  hex = f => String(read(`../firmware/${f}.hex`));
const x = (await WebAssembly.instantiate(read('../sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {}))
  .instance.exports;
function boot(doc, file, state = {}) {
  const net = simNetlist(doc, cat, state, { mcu: true }),
    bytes = new TextEncoder().encode(net.text),
    at = x.sim_buffer(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0, net.text);
  const volts = () => new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
    sim = { step: s => assert.equal(x.sim_step(1, s), 0), pin: (e, v, o) => x.sim_pin(e, v, o), volts };
  let out = '';
  for (const s of net.mcu.sonars) s.cm = () => 42;
  const nano = new Nano(readHex(hex(file)).program, sim, net.mcu, b => {
    out += String.fromCharCode(b);
  });
  return {
    net,
    nano,
    v: n => volts()[net.nodes[n]],
    amps: i => new Float64Array(x.memory.buffer, x.sim_currents(), 600)[i],
    serial: () => out,
  };
}
const m = name => 'M1.' + cat.get('arduino-nano').pins.find(p => p.name === name).n,
  leg = (ref, id, name) => ref + '.' + cat.get(id).pins.find(p => p.name === name).n;
function bench() {
  let d = addPart(newDoc(70, 40), cat, 'arduino-nano', 2, 2);
  for (const [id, px, py, v] of [
    ['tact-6x6', 14, 2],
    ['res-quarter', 20, 2, '330'],
    ['led-5mm', 28, 2],
    ['pot-9mm', 34, 2, '10k'],
    ['res-quarter', 20, 8, '1k'],
    ['cap-elec-16', 28, 8, '100u'],
    ['74hc595', 40, 2],
  ])
    d = addPart(d, cat, id, px, py, 0, v);
  const u = n => leg('U1', '74hc595', n);
  d.nets = [
    { name: 'GND', pins: [m('GND'), 'SW1.2', 'D1.2', 'R2.3', 'C1.2', u('GND'), u('nOE')] },
    { name: '5V', pins: [m('5V'), 'R2.1', u('VCC'), u('nSRCLR')] },
    { name: 'BTN', pins: [m('D2'), 'SW1.1'] },
    { name: 'OUT', pins: [m('D3'), 'R1.1'] },
    { name: 'LED', pins: ['R1.2', 'D1.1'] },
    { name: 'WIPER', pins: [m('A0'), 'R2.2'] },
    { name: 'PWM', pins: [m('D9'), 'R3.1'] },
    { name: 'SMOOTH', pins: ['R3.2', 'C1.1'] },
    { name: 'SER', pins: [m('D11'), u('SER')] },
    { name: 'SCK', pins: [m('D13'), u('SRCLK')] },
    { name: 'LATCH', pins: [m('D10'), u('RCLK')] },
    ...[...'ABCDEFGH'].map(q => ({ name: 'Q' + q, pins: [u('Q' + q)] })),
  ];
  return d;
}

test('hex files: a good one loads, damaged ones are refused with a reason', () => {
  assert.ok(readHex(hex('pinwalk')).size > 100);
  for (const [bad, why] of [
    ['', /empty/],
    ['hello', /not a \.hex/],
    [':0100000001FF', /damaged/],
    [':0100000001FE\n', /cut off/],
    [':020000040001F9\n:0100000001FE\n:00000001FF', /too large/],
  ])
    assert.throws(() => readHex(bad), why);
});
test('button in, LED out', () => {
  const b = boot(bench(), 'iotest');
  b.nano.run(0.03);
  assert.equal(b.serial(), 'ready\n');
  assert.ok(b.v('BTN') > 4.5, 'pull-up');
  assert.ok(b.v('OUT') < 0.1);
  x.sim_switch(b.net.items.find(i => i.kind === 'button').index, 1);
  b.nano.run(0.01);
  assert.ok(b.v('BTN') < 0.1);
  assert.ok(b.v('OUT') > 4.5);
  const i = b.amps(b.net.items.find(i => i.kind === 'led').index);
  assert.ok(i > 0.005 && i < 0.012, 'LED current ' + i);
});
test('analog in, PWM out through a filter, serial both ways', () => {
  const b = boot(bench(), 'iotest', { R2: 0.4 });
  b.nano.run(0.8);
  const want = b.v('WIPER');
  assert.ok(want > 2.5 && want < 3.5, String(want));
  assert.ok(Math.abs(b.v('SMOOTH') - want) < 0.25, `${b.v('SMOOTH')} for ${want}`);
  b.nano.send('A?');
  b.nano.run(0.02);
  const [, n] = /ready\nA(\d+)\n/.exec(b.serial()) || [];
  assert.ok(Math.abs((n / 1024) * 5 - want) < 0.05, b.serial());
});
test('hardware SPI reaches a shift register on the board', () => {
  const b = boot(bench(), 'iotest');
  b.nano.run(0.02);
  assert.equal([...'HGFEDCBA'].map(q => (b.v('Q' + q) > 2.5 ? 1 : 0)).join(''), '10100101');
});
test('the demo program lights the traffic light in turn, and the Nano is no longer left out', () => {
  const b = boot(generate('traffic light', cat).doc, 'pinwalk'),
    leds = b.net.items.filter(i => i.kind === 'led');
  assert.deepEqual(b.net.skipped, []);
  const seen = [];
  for (let k = 0; k < 4; k++) {
    b.nano.run(k ? 0.3 : 0.15);
    seen.push(leds.map(i => (b.amps(i.index) > 0.003 ? 1 : 0)).join(''));
  }
  assert.deepEqual(seen, ['100', '010', '001', '000']);
  assert.match(b.serial(), /^D2 on\r\nD3 on/);
});
test('without a sketch nothing changes', () => {
  const d = withBoard('HC-SR04 with Arduino', cat).doc,
    plain = simNetlist(d, cat);
  assert.equal(plain.mcu, null);
  assert.deepEqual(plain.skipped.sort(), ['M1', 'M2']);
  assert.equal(simNetlist(d, cat, {}, { mcu: true }).mcu.sonars.length, 1);
  assert.equal(Object.keys(NANO_PINS).length, 22);
});
