// Regulators: the input they need, the current they give, and what is said about both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { regulatorOf, regulatorState } from '../src/core/regulators.mjs';
import { cat, engine, gen, load } from './helpers.mjs';

const near = (a, b, by = 0.03) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
// parts: [id, value]; nets: { name: ['U1.1'] }. The state of the regulator U1, and the voltages after 20 ms.
function run(parts, nets) {
  const doc = parts.reduce(
    (d, [id, value], i) => addPart(d, cat, id, 3 + (i % 4) * 14, 3 + 10 * Math.floor(i / 4), 0, value),
    newDoc(60, 40),
  );
  doc.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins }));
  return solve(doc);
}
function solve(doc) {
  const { net, sim, v } = load(doc);
  for (let i = 0; i < 200; i++) sim.step(1e-4);
  const amps = i => new Float64Array(engine.memory.buffer, engine.sim_currents(), i + 1)[i],
    { index, id, input, out } = net.items.find(({ kind }) => kind === 'regulator'),
    volts = sim.volts();
  return { v, net, amps: amps(index), ...regulatorState(regulatorOf(id), volts[input], volts[out], amps(index)) };
}
const supply = (id, input, ohms) =>
  run([[id], ['res-quarter', ohms]], {
    [input]: ['U1.1'],
    GND: ['U1.2', 'R1.2'],
    OUT: ['U1.3', 'R1.1'],
  });

test('a 7805 gives 5 V from 9 V, less from 6 V, and takes the current from its input', () => {
  const good = supply('7805', '9V', '100');
  near(good.v('OUT'), 5);
  near(good.amps, 0.05, 0.001);
  assert.deepEqual([good.text, good.bad], ['5 V, 50 mA, 0.2 W of heat', false]);
  assert.ok(!good.net.notes.some(note => note.includes('U1')));
  const low = supply('7805', '6V', '100');
  near(low.v('OUT'), 4);
  assert.match(low.text, /input of 6 V is too low, it must be 2 V above/);
});
test('a 7905 stands 25 V at its input, the larger ones 35 V', () => {
  assert.match(regulatorState(regulatorOf('7905'), -30, -5, 0).text, /too much, 25 V/);
  assert.equal(regulatorState(regulatorOf('7912'), -30, -12, 0).bad, false);
});

test('heat, the current limit and an input that is too high are pointed out', () => {
  // 7 V at half an ampere is 3.5 W
  assert.match(supply('7805', '12V', '10').text, /3\.5 W of heat: needs a heat sink/);
  const short = supply('7805', '9V', '1');
  near(short.v('OUT'), 2.4);
  assert.match(short.text, /at its current limit/);
  const small = run([['mcp1700-3302']], { '9V': ['U1.2'], GND: ['U1.1'], OUT: ['U1.3'] });
  assert.match(small.text, /9 V at the input is too much, 6 V is the limit/);
});
test('nothing comes out when nothing goes in, and a plug gets a supply that is high enough', () => {
  const open = run([['7805'], ['res-quarter', '1k']], { IN: ['U1.1'], GND: ['U1.2', 'R1.2'], OUT: ['U1.3', 'R1.1'] });
  near(open.v('OUT'), 0);
  assert.equal(open.text, 'no input voltage');
  assert.ok(open.net.notes.some(note => note.startsWith('U1 gets no input voltage')));
  // from the plug through a diode
  const plug = run([['7805'], ['1n5819'], ['hdr-1x2']], {
    RAW: ['J1.1', 'D1.1'],
    IN: ['D1.2', 'U1.1'],
    GND: ['J1.2', 'U1.2'],
    OUT: ['U1.3'],
  });
  near(plug.v('OUT'), 5);
  assert.ok(
    plug.net.notes.some(note => note.startsWith('9 V is assumed on net RAW')),
    plug.net.notes.join(),
  );
});
test('the supplies made from a sentence still give their voltage', () => {
  for (const [text, net, volts] of [
    ['5 V regulator', '5V', 5],
    ['3.3 V regulator', '3V3', 3.3],
    ['LM317 7.5 V', '7.5V', 7.5],
  ])
    near(solve(gen(text).doc).v(net), volts, 0.05);
});
test('one regulator behind another, and a negative adjustable one', () => {
  const chain = run([['7812'], ['7805'], ['res-quarter', '100']], {
    '15V': ['U1.1'],
    MID: ['U1.3', 'U2.1'],
    OUT: ['U2.3', 'R1.1'],
    GND: ['U1.2', 'U2.2', 'R1.2'],
  });
  near(chain.v('MID'), 12);
  near(chain.v('OUT'), 5);
  // the current for the load and what the second one takes itself
  near(chain.amps, 0.05 + (0.005 * 12) / 7, 0.001);
  const below = run([['lm337t'], ['res-quarter', '120'], ['res-quarter', '360']], {
    '-12V': ['U1.2'],
    OUT: ['U1.3', 'R1.1'],
    ADJ: ['U1.1', 'R1.2', 'R2.1'],
    GND: ['R2.2'],
  });
  near(below.v('OUT'), -5, 0.05);
});
test('USB feeds the Nano when its regulator has no input', () => {
  const at = name => `M1.${cat.get('arduino-nano').pins.find(q => q.name === name).n}`,
    nano = input =>
      run([['arduino-nano'], ['7805']], { [input]: ['U1.1'], '5V': ['U1.3', at('5V')], GND: ['U1.2', at('GND')] });
  near(nano('9V').v('5V'), 5);
  near(nano('NOTHING').v('5V'), 4.8, 0.25);
});
