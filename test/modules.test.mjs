import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expected, makeRunner } from '../src/core/bench.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { moduleOf } from '../src/core/modules.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { cat, read } from './helpers.mjs';

const { instance } = await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {});
const run = makeRunner(instance.exports);
// one part, each pin on a net of its own name except those given; the volts on each net
function volts(id, state = {}, extra = () => {}) {
  const doc = addPart(newDoc(60, 40), cat, id, 5, 5),
    { ref } = doc.parts[0];
  doc.nets = [
    { name: 'GND', pins: [] },
    { name: '5V', pins: [] },
  ];
  for (const { n, name, role } of cat.get(id).pins) {
    const net = role === 'ground' ? 'GND' : /^(VCC|VS|\+)$/.test(name) ? '5V' : name;
    const found = doc.nets.find(x => x.name === net);
    if (found) found.pins.push(`${ref}.${n}`);
    else doc.nets.push({ name: net, pins: [`${ref}.${n}`] });
  }
  extra(doc);
  const states = Object.fromEntries(Object.entries(state).map(([key]) => [ref, state[key]]));
  const net = simNetlist(doc, cat, states);
  assert.deepEqual(net.skipped, []);
  const all = run(net.text, Math.max(...Object.values(net.nodes), ...Object.values(net.holes)));
  return Object.fromEntries(Object.entries(net.nodes).map(([name, k]) => [name, all[k].mean]));
}
const near = (a, b, off = 0.02) => assert.ok(Math.abs(a - b) <= off, `${a} is not close to ${b}`);

test('analog modules give a share of the supply, thermometers a voltage of their own', () => {
  near(volts('soil-moisture', { at: 0.6 }).AO, 3);
  near(volts('sensor-board-4pin', { at: 0.2 }).A0, 1);
  near(volts('ss49e').VOUT, 2.5);
  near(volts('lm35', { at: 25 }).VOUT, 0.25, 0.002);
  near(volts('tmp36', { at: 25 }).VOUT, 0.75, 0.002);
});
test('a gas module pulls DO down above its threshold', () => {
  near(volts('mq-2', { at: 0.2 }).DO, 5, 0.05);
  near(volts('mq-2', { at: 0.8 }).DO, 0, 0.1);
});
test('digital modules: idle and triggered', () => {
  near(volts('hc-sr501').OUT, 0);
  near(volts('hc-sr501', { at: true }).OUT, 3.27, 0.05);
  near(volts('fc-51').OUT, 5);
  near(volts('fc-51', { at: true }).OUT, 0, 0.05);
  near(volts('ttp223-touch').SIG, 0);
  near(volts('ttp223-touch', { at: true }).SIG, 5, 0.05);
});
test('a relay switches its contacts, and a 12 V one ignores 5 V', () => {
  const wire = supply => doc => {
    const [com, coil, , , coil2] = cat.get(doc.parts[0].id).pins.map(q => `${doc.parts[0].ref}.${q.n}`);
    doc.nets = doc.nets.filter(n => n.name !== 'COM' && n.name !== 'COIL');
    doc.nets.find(n => n.name === '5V').pins.push(com);
    doc.nets.find(n => n.name === 'GND').pins.push(coil2);
    doc.nets.push({ name: supply, pins: [coil] });
  };
  const idle = volts('srd-12vdc-sl-c', {}, doc => {
    wire('12V')(doc);
    doc.nets.find(n => n.name === '12V').name = '6V';
  });
  near(idle.NC, 5);
  assert.ok(idle.NO < 4); // an open contact floats
  const pulled = volts('srd-12vdc-sl-c', {}, wire('12V'));
  assert.ok(pulled.NC < 4);
  near(pulled.NO, 5);
});
test('every module names pins its part has', () => {
  const parts = [...cat.byId.values()].filter(def => moduleOf(def.id));
  assert.ok(parts.length >= 14, String(parts.length));
  for (const def of parts) {
    const { level, trips, volts: own, click, relay } = moduleOf(def.id);
    const pins = relay
      ? []
      : [level?.pin, trips?.pin, own?.pin, click?.pin, click?.on.pin, click?.off?.pin].filter(Boolean);
    for (const pin of pins)
      assert.ok(
        def.pins.some(q => q.name === pin),
        `${def.id} ${pin}`,
      );
  }
});
test('the expected voltages of a board include its modules', () => {
  const doc = addPart(newDoc(30, 20), cat, 'tmp36', 5, 5);
  doc.nets = [
    ['GND', 'GND'],
    ['5V', 'VS'],
    ['TEMP', 'VOUT'],
  ].map(([name, pin]) => ({
    name,
    pins: [`${doc.parts[0].ref}.${cat.get('tmp36').pins.find(q => q.name === pin).n}`],
  }));
  near(expected(doc, cat, run).volts.TEMP.mean, 0.71, 0.002);
});
