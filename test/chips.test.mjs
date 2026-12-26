import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipOf } from '../src/core/chips.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { cat, read } from './helpers.mjs';

const { instance } = await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {});
const x = instance.exports;
// A chip on a bench: set({ pin: 0 or 1 }) drives inputs, get('Q0 Q1') reads outputs, z when nothing drives them.
function bench(id) {
  const doc = addPart(newDoc(40, 30), cat, id, 5, 5),
    { ref } = doc.parts[0];
  doc.nets = cat.get(id).pins.map(({ n, name }) => ({
    name: /^(VCC|VDD)$/.test(name) ? '5V' : /^(GND|VSS)$/.test(name) ? 'GND' : name,
    pins: [`${ref}.${n}`],
  }));
  const net = simNetlist(doc, cat);
  assert.deepEqual(net.skipped, []);
  // every pin gets a source that can be connected, and a weak pull to the middle to notice when it floats
  const lines = net.text.split('\n'),
    sources = {};
  for (const [name, node] of Object.entries(net.nodes))
    if (name !== '5V' && name !== 'GND') {
      sources[name] = lines.length;
      lines.push(`P ${node} 0`, `R ${node} 599 1000000`);
    }
  lines.push('V 599 0 2.5');
  const bytes = new TextEncoder().encode(lines.join('\n')),
    at = x.sim_buffer(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0);
  const volts = name => new Float64Array(x.memory.buffer, x.sim_voltages(), 600)[net.nodes[name]];
  const self = {
    set(levels) {
      for (const [name, level] of Object.entries(levels))
        level === null ? x.sim_pin(sources[name], 0, 1e9) : x.sim_pin(sources[name], level * 5, 50);
      assert.equal(x.sim_step(4, 1e-5), 0);
      return self;
    },
    pulse: name => self.set({ [name]: 1 }).set({ [name]: 0 }),
    get: names =>
      names
        .split(' ')
        .map(name => (volts(name) > 4 ? '1' : volts(name) < 1 ? '0' : 'z'))
        .join(''),
  };
  return self;
}
const bit = (n, i) => (n >> i) & 1;
const bus = (names, n) => Object.fromEntries(names.split(' ').map((name, i) => [name, bit(n, i)]));

test('every chip names pins that exist, and uses all its signal pins', () => {
  const chips = [...cat.byId.values()].filter(def => chipOf(def.id));
  assert.ok(chips.length >= 30, String(chips.length));
  for (const def of chips) {
    const used = new Set(
      chipOf(def.id)
        .flatMap(({ inputs, outputs = [], between = [] }) => [...inputs, ...outputs, ...between])
        .map(name => name.replace('!', ''))
        .filter(name => def.pins.some(q => q.name === name) || !/^(~|high$|low$)/.test(name)),
    );
    const pins = def.pins.map(q => q.name).filter(name => !/^(VCC|VDD|GND|VSS|VEE)$/.test(name));
    assert.deepEqual([...used].sort(), [...new Set(pins)].sort(), def.id);
  }
});
test('flip-flops take the data when the clock rises, and nothing else', () => {
  const chip = bench('74hc74').set({
    '1PRE': 1,
    '1CLR': 1,
    '1CLK': 0,
    '1D': 1,
    '2PRE': 1,
    '2CLR': 1,
    '2CLK': 0,
    '2D': 0,
  });
  assert.equal(chip.set({ '1CLK': 1 }).get('1Q 1nQ'), '10');
  assert.equal(chip.set({ '1D': 0 }).get('1Q'), '1');
  assert.equal(chip.set({ '1CLK': 0 }).get('1Q'), '1');
  assert.equal(chip.set({ '1CLK': 1 }).get('1Q 1nQ'), '01');
  assert.equal(chip.set({ '1PRE': 0 }).get('1Q 1nQ'), '10');
  assert.equal(chip.set({ '1PRE': 1, '1CLR': 0 }).get('1Q 1nQ'), '01');
  const cmos = bench('cd4013').set({ '1SET': 0, '1RESET': 0, '1CLK': 0, '1D': 1 }).set({ '1CLK': 1 });
  assert.equal(cmos.get('1Q 1nQ'), '10');
  assert.equal(cmos.set({ '1RESET': 1 }).get('1Q'), '0');
});
test('registers and latches', () => {
  for (const [id, pins] of [
    ['74hc174', 6],
    ['74hc273', 8],
    ['74hc374', 8],
  ]) {
    const data = Array.from({ length: pins }, (_, i) => `D${i}`).join(' '),
      out = data.replaceAll('D', 'Q'),
      chip = bench(id).set({
        CP: 0,
        [id === '74hc374' ? 'nOE' : 'nMR']: id === '74hc374' ? 0 : 1,
        ...bus(data, 0b10110101),
      });
    assert.equal(chip.set({ CP: 1 }).get(out), '10101101'.slice(0, pins), id);
    if (id === '74hc374') assert.equal(chip.set({ nOE: 1 }).get(out), 'z'.repeat(8));
    else assert.equal(chip.set({ nMR: 0 }).get(out), '0'.repeat(pins), id);
  }
  const latch = bench('74hc373').set({ nOE: 0, LE: 1, D0: 1, D7: 1 });
  assert.equal(latch.get('Q0 Q1 Q7'), '101');
  assert.equal(latch.set({ LE: 0 }).set({ D0: 0 }).get('Q0'), '1');
  assert.equal(latch.set({ LE: 1 }).get('Q0'), '0');
  const four = bench('74hc175').set({ nMR: 1, CP: 0, D0: 1, D3: 1 }).set({ CP: 1 });
  assert.equal(four.get('Q0 Q1 Q2 Q3 nQ0 nQ1 nQ2 nQ3'), '10010110');
});
test('buffers: through, inverted, both ways, or off', () => {
  assert.equal(bench('74hc125').set({ '1nOE': 0, '1A': 1, '2nOE': 1, '2A': 1 }).get('1Y 2Y'), '1z');
  assert.equal(bench('74hc126').set({ '1OE': 1, '1A': 1, '2OE': 0, '2A': 1 }).get('1Y 2Y'), '1z');
  assert.equal(bench('74hc244').set({ '1nOE': 0, '1A1': 1, '1A2': 0, '2nOE': 1 }).get('1Y1 1Y2 2Y1'), '10z');
  assert.equal(bench('74hc240').set({ '1nOE': 0, '1A1': 1, '1A2': 0 }).get('1Y1 1Y2'), '01');
  const bridge = bench('74hc245').set({ nOE: 0, DIR: 1, A1: 1, A2: 0 });
  assert.equal(bridge.get('B1 B2'), '10');
  bridge.set({ A1: null, A2: null, nOE: 1 }).set({ DIR: 0, B1: 0, B2: 1 }).set({ nOE: 0 });
  assert.equal(bridge.get('A1 A2'), '01');
  assert.equal(bridge.set({ nOE: 1 }).get('A1 A2'), 'zz');
});
test('decoders: one output low, for every address and enable', () => {
  const chip = bench('74hc138'),
    out = 'Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7';
  for (let n = 0; n < 8; n++) {
    const want = '11111111'
      .split('')
      .map((one, i) => (i === n ? '0' : one))
      .join('');
    assert.equal(chip.set({ G1: 1, nG2A: 0, nG2B: 0, ...bus('A B C', n) }).get(out), want);
  }
  for (const off of [{ G1: 0 }, { G1: 1, nG2A: 1 }, { nG2A: 0, nG2B: 1 }])
    assert.equal(chip.set(off).get(out), '11111111');
  const half = bench('74hc139').set({ '1nG': 0, '1A': 0, '1B': 1, '2nG': 1 });
  assert.equal(half.get('1Y0 1Y1 1Y2 1Y3 2Y0 2Y1 2Y2 2Y3'), '11011111');
});
test('multiplexers pick the input with that number', () => {
  const eight = bench('74hc151').set({ nG: 0, ...bus('D0 D1 D2 D3 D4 D5 D6 D7', 0b01101001) });
  for (let n = 0; n < 8; n++) assert.equal(eight.set(bus('A B C', n)).get('Y W'), bit(0b01101001, n) ? '10' : '01');
  assert.equal(eight.set({ nG: 1 }).get('Y W'), '01');
  const four = bench('74hc153').set({ '1nG': 0, '2nG': 0, '1C2': 1, '2C2': 0, '2C1': 1 });
  assert.equal(four.set(bus('A B', 2)).get('1Y 2Y'), '10');
  assert.equal(four.set(bus('A B', 1)).get('1Y 2Y'), '01');
  const two = bench('74hc157').set({ nE: 0, SEL: 0, '1A': 1, '1B': 0 });
  assert.equal(two.get('1Y'), '1');
  assert.equal(two.set({ SEL: 1 }).get('1Y'), '0');
});
test('shift registers', () => {
  const out = bench('74hc164').set({ nCLR: 1, CLK: 0, B: 1 });
  for (const one of [1, 1, 0, 1]) out.set({ A: one }).pulse('CLK');
  assert.equal(out.get('QA QB QC QD QE'), '10110');
  assert.equal(out.set({ nCLR: 0 }).get('QA QB QC QD'), '0000');
  const back = bench('74hc165')
    .set({ nCE: 0, CP: 0, DS: 0, nPL: 0, ...bus('D0 D1 D2 D3 D4 D5 D6 D7', 0b11001010) })
    .set({ nPL: 1 });
  let got = '';
  for (let i = 0; i < 8; i++) {
    got += back.get('Q7');
    back.pulse('CP');
  }
  assert.equal(got, '11001010');
  const store = bench('cd4094').set({ OE: 1, STR: 0, CLK: 0 });
  for (const one of [1, 0, 1, 1]) store.set({ D: one }).pulse('CLK');
  assert.equal(store.get('Q1 Q2 Q3 Q4'), '0000');
  assert.equal(store.set({ STR: 1 }).get('Q1 Q2 Q3 Q4 Q5'), '11010');
  assert.equal(store.set({ OE: 0 }).get('Q1 Q2'), 'zz');
});
test('counters', () => {
  const ripple = bench('cd4040').set({ RESET: 0, CLK: 0 });
  for (let i = 0; i < 37; i++) ripple.pulse('CLK');
  assert.equal(ripple.get('Q1 Q2 Q3 Q4 Q5 Q6 Q7'), '1010010');
  assert.equal(ripple.set({ RESET: 1 }).get('Q1 Q3 Q6'), '000');
  const long = bench('cd4020').set({ RESET: 0, CLK: 0 });
  for (let i = 0; i < 24; i++) long.pulse('CLK');
  assert.equal(long.get('Q1 Q4 Q5'), '011');
  const pair = bench('74hc393').set({ '1MR': 0, '1CP': 1 });
  for (let i = 0; i < 11; i++) pair.set({ '1CP': 0 }).set({ '1CP': 1 });
  assert.equal(pair.get('1Q0 1Q1 1Q2 1Q3'), '1101');
  const updown = bench('74hc193')
    .set({ UP: 1, DOWN: 1, MR: 0, nPL: 0, ...bus('D0 D1 D2 D3', 14) })
    .set({ nPL: 1 });
  updown.set({ UP: 0 }).set({ UP: 1 });
  assert.equal(updown.get('Q0 Q1 Q2 Q3 nTCU'), '11111');
  assert.equal(updown.set({ UP: 0 }).get('nTCU'), '0');
  assert.equal(updown.set({ UP: 1 }).get('Q0 Q1 Q2 Q3 nTCU'), '00001');
  updown.set({ DOWN: 0 });
  assert.equal(updown.get('nTCD'), '0');
  assert.equal(updown.set({ DOWN: 1 }).get('Q0 Q1 Q2 Q3'), '1111');
});
test('CD4511: digits, blank above nine, lamp test and hold', () => {
  const chip = bench('cd4511').set({ nLT: 1, nBI: 1, LE: 0 }),
    show = n => chip.set(bus('A B C D', n)).get('a b c d e f g');
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(show), [
    '1111110',
    '0110000',
    '1101101',
    '1111001',
    '0110011',
    '1011011',
    '0011111',
    '1110000',
    '1111111',
    '1110011',
  ]);
  assert.equal(show(12), '0000000');
  show(3);
  assert.equal(chip.set({ LE: 1 }).set(bus('A B C D', 8)).get('a b c d e f g'), '1111001');
  assert.equal(chip.set({ nBI: 0 }).get('a b g'), '000');
  assert.equal(chip.set({ nLT: 0 }).get('a b c d e f g'), '1111111');
});
test('analog switches pass a voltage both ways, or nothing', () => {
  const four = bench('cd4066').set({ '1CTL': 1, '2CTL': 0, '1IO': 1, '2IO': 1 });
  assert.equal(four.get('1OI 2OI'), '1z');
  const eight = bench('74hc4051').set({ nE: 0, Y0: 0, Y1: 0, Y5: 1, ...bus('S0 S1 S2', 5) });
  assert.equal(eight.get('Z'), '1');
  assert.equal(eight.set(bus('S0 S1 S2', 1)).get('Z'), '0');
  assert.equal(eight.set({ nE: 1 }).get('Z'), 'z');
});
