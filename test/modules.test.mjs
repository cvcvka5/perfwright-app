import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expected, makeRunner } from '../src/core/bench.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { moduleOf } from '../src/core/modules.mjs';
import { isSimulated, simNetlist } from '../src/core/sim.mjs';
import { cat, load, read } from './helpers.mjs';
import { withBoard } from '../src/core/smart.mjs';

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
// the volts at the nets of a circuit: parts as [id, value], nets as name to pins, such as { OUT: ['U1.6', 'R1.2'] }
function solve(parts, nets) {
  const doc = parts.reduce(
    (d, [id, value], i) => addPart(d, cat, id, 3 + (i % 4) * 14, 3 + 10 * Math.floor(i / 4), 0, value),
    newDoc(60, 40),
  );
  doc.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins }));
  const net = simNetlist(doc, cat),
    all = run(net.text, Math.max(...Object.values(net.nodes), ...Object.values(net.holes)));
  assert.deepEqual(net.skipped, []);
  return Object.fromEntries(Object.entries(net.nodes).map(([name, k]) => [name, all[k].mean]));
}
test('a Zener diode holds its voltage backwards and is a diode forwards', () => {
  const back = solve([['res-quarter', '470'], ['bzx55c5v1']], {
    '12V': ['R1.1'],
    OUT: ['R1.2', 'D1.2'],
    GND: ['D1.1'],
  });
  near(back.OUT, 5.1, 0.1);
  const forward = solve([['res-quarter', '470'], ['1n4742a']], {
    '12V': ['R1.1'],
    OUT: ['R1.2', 'D1.1'],
    GND: ['D1.2'],
  });
  near(forward.OUT, 0.75, 0.1);
});
test('an optocoupler carries a signal between two grounds', () => {
  const opto = drive =>
    solve([['pc817'], ['res-quarter', '330'], ['res-quarter', '10k']], {
      [drive]: ['R1.1'],
      IN: ['R1.2', 'U1.1'],
      '9V': ['R2.1'],
      OUT: ['R2.2', 'U1.4'],
      GND: ['U1.2', 'U1.3'],
    });
  near(opto('5V').OUT, 0, 0.2);
  near(opto('0V1').OUT, 9, 0.1);
});
test('single op amps, a comparator with an open output, and a negative regulator', () => {
  const follower = solve([['op07']], {
    '12V': ['U1.7'],
    '-12V': ['U1.4'],
    '3V': ['U1.3'],
    OUT: ['U1.6', 'U1.2'],
    GND: [],
  });
  near(follower.OUT, 3, 0.02);
  const compare = plus =>
    solve([['lm311'], ['res-quarter', '1k']], {
      '12V': ['U1.8'],
      [plus]: ['U1.2'],
      '3V': ['U1.3'],
      '5V': ['R1.1'],
      OUT: ['R1.2', 'U1.7'],
      GND: ['U1.1', 'U1.4'],
    });
  near(compare('4V').OUT, 5, 0.05);
  near(compare('2V').OUT, 0, 0.3);
  near(solve([['7905']], { GND: ['U1.1'], VIN: ['U1.2'], OUT: ['U1.3'] }).OUT, -5);
});
test('an RGB LED is three LEDs', () => {
  const lit = solve([['rgb-led-cc'], ['res-quarter', '330']], {
    '5V': ['R1.1'],
    BLUE: ['R1.2', 'U1.4'],
    GND: ['U1.2'],
  });
  near(lit.BLUE, 3, 0.15);
});

test('parts with a model: the count in the README is right, and chips that run code have none', () => {
  const modelled = [...cat.byId.values()].filter(def => isSimulated(cat, def.id)).length;
  assert.match(String(read('README.md')), new RegExp(`${modelled} of them work in the simulator`));
  assert.ok(isSimulated(cat, 'ne555') && isSimulated(cat, 'bme280') && !isSimulated(cat, 'attiny13'));
});

test('a relay module takes its input, so the program that switches it has something to show', () => {
  const doc = addPart(newDoc(30, 20), cat, 'relay-module-1ch', 2, 2);
  doc.nets = [
    { name: '+5V', pins: ['U1.1', 'U1.3'] },
    { name: 'GND', pins: ['U1.2'] },
  ];
  const { items, skipped, text } = simNetlist(doc, cat);
  assert.deepEqual(skipped, []);
  const input = items.find(it => it.kind === 'relayin');
  assert.match(text.split('\n')[input.index], /^R \d+ 0 1000$/);
});

test('a gas sensor reaches a 3.3 V board through dividers that keep its 5 V outputs in range', () => {
  for (const board of ['Pico', 'ESP32-S3']) {
    const { doc, ok } = withBoard(`MQ-2 with ${board}`, cat);
    assert.ok(ok, board);
    const sensor = doc.parts.find(p => p.id === 'mq-2').ref,
      brain = doc.parts.find(p => cat.get(p.id).cat === 'board').ref,
      taps = doc.nets.filter(n => !/GND|VCC|3V3/.test(n.name) && n.pins.some(x => x.startsWith(brain + '.')));
    assert.equal(taps.length, 2, board);
    for (const tap of taps) assert.ok(!tap.pins.some(x => x.startsWith(sensor + '.')), `${board} ${tap.name}`);
    // the gas at both ends: the most that arrives stays under 3.3 V, and a high still reads as high
    const most = taps.map(() => 0);
    for (const at of [0.001, 0.999]) {
      const s = load(doc, { [sensor]: at });
      for (let i = 0; i < 20; i++) s.sim.step(0.001);
      taps.forEach((tap, i) => (most[i] = Math.max(most[i], s.v(tap.name))));
    }
    for (const volts of most) assert.ok(volts > 2.5 && volts < 3.4, `${board} ${volts}`);
  }
});
