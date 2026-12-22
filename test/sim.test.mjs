// Builds documents, converts them with src/core/sim.mjs and runs them in the real WebAssembly simulator.
import fs from 'node:fs';
import assert from 'node:assert';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { parseValue } from '../src/core/names.mjs';

const read = f => fs.readFileSync(new URL(f, import.meta.url));
const { instance } = await WebAssembly.instantiate(
  read('../sim/target/wasm32-unknown-unknown/release/perfsim.wasm'),
  {},
);
const x = instance.exports;

function run(net, seconds = 0.02) {
  const bytes = new TextEncoder().encode(net.text),
    at = x.sim_buffer(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0, 'netlist loads:\n' + net.text);
  assert.equal(x.sim_step(Math.round(seconds / 1e-4), 1e-4), 0, 'simulation runs');
  const v = new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
    i = new Float64Array(x.memory.buffer, x.sim_currents(), 600);
  return { volts: name => v[net.nodes[name]], amps: ref => i[net.items.find(q => q.ref === ref).index] };
}
// build(['battery-9v', 'res-quarter:330'], {GND: ['BT1.2']}) with pins written as ref.number
function build(parts, nets) {
  let d = newDoc(30, 20);
  parts.forEach((spec, k) => {
    const [id, value] = spec.split(':');
    d = addPart(d, cat, id, 1 + (k % 4) * 7, 1 + Math.floor(k / 4) * 9);
    if (value) d.parts.at(-1).value = value;
  });
  for (const [name, pins] of Object.entries(nets)) d = { ...d, nets: [...d.nets, { name, pins }] };
  return d;
}

let n = 0;
const test = (name, fn) => {
  fn();
  n++;
  console.log('ok  ', name);
};

test('values: 330, 4k7, 10u, 2.2M, junk falls back', () => {
  for (const [s, want] of [
    ['330', 330],
    ['4k7', 4700],
    ['10u', 1e-5],
    ['2.2M', 2.2e6],
    ['100 nF', 1e-7],
    ['', 5],
    ['abc', 5],
  ])
    assert.ok(Math.abs(parseValue(s, 5) - want) <= want * 1e-9, s);
});

test('LED and resistor on a 9 V battery draw about 7 V / 1 k', () => {
  const d = build(['battery-9v', 'res-quarter:1k', 'led-5mm'], {});
  const [bt, r, led] = d.parts.map(p => p.ref);
  d.nets = [
    { name: 'VCC', pins: [bt + '.1', r + '.1'] },
    { name: 'A', pins: [r + '.2', led + '.1'] },
    { name: 'GND', pins: [led + '.2', bt + '.2'] },
  ];
  const s = run(simNetlist(d, cat));
  assert.ok(Math.abs(s.amps(led) - 0.0069) < 0.0008, 'got ' + s.amps(led));
});

test('a button switches the LED, and unsupported parts are listed', () => {
  const d = build(['battery-9v', 'tact-6x6', 'res-quarter:1k', 'led-5mm', 'arduino-nano'], {});
  const [bt, sw, r, led, mcu] = d.parts.map(p => p.ref);
  d.nets = [
    { name: 'VCC', pins: [bt + '.1', sw + '.1'] },
    { name: 'S', pins: [sw + '.2', r + '.1'] },
    { name: 'A', pins: [r + '.2', led + '.1'] },
    { name: 'GND', pins: [led + '.2', bt + '.2'] },
  ];
  assert.ok(run(simNetlist(d, cat)).amps(led) < 1e-5);
  const on = simNetlist(d, cat, { [sw]: true });
  assert.ok(run(on).amps(led) > 0.005);
  assert.deepEqual(on.skipped, [mcu]);
});

console.log(n + ' tests passed');
