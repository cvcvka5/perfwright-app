// Chips built up from the simulator's blocks: transceivers, the voltage inverter, the bar driver and the CD4060.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { cat, load } from './helpers.mjs';

// one chip on 5 V; to: pin name -> '5V' or 'GND'; more: resistors between two pins
function chip(id, to, more = []) {
  let doc = addPart(newDoc(60, 40), cat, id, 5, 5);
  for (const [, , value] of more) doc = addPart(doc, cat, 'res-quarter', 30, 5 + doc.parts.length * 4, 0, value);
  const [part, ...resistors] = doc.parts,
    pin = name => `${part.ref}.${cat.get(id).pins.find(q => q.name === name).n}`,
    nets = { '5V': [], GND: [] };
  for (const { name, n } of cat.get(id).pins) {
    const net = /^(VCC|VDD)$/.test(name) ? '5V' : /^(GND|VSS)$/.test(name) ? 'GND' : (to[name] ?? name);
    (nets[net] ||= []).push(`${part.ref}.${n}`);
  }
  more.forEach(([a, b], i) => {
    const [na, nb] = [a, b].map(x => Object.keys(nets).find(k => nets[k].includes(pin(x))));
    nets[na].push(`${resistors[i].ref}.1`);
    nets[nb].push(`${resistors[i].ref}.2`);
  });
  doc.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins }));
  const { sim, v } = load(doc);
  for (let i = 0; i < 100; i++) sim.step(1e-5);
  return name => v(Object.keys(nets).find(k => nets[k].includes(pin(name))));
}

test('MAX485 drives its pair while DE is high', () => {
  const high = chip('max485', { DI: '5V', DE: '5V', nRE: '5V' }, [['A', 'B', '120']]);
  assert.ok(high('A') - high('B') > 2.5);
  const low = chip('max485', { DI: 'GND', DE: '5V', nRE: '5V' }, [['A', 'B', '120']]);
  assert.ok(low('A') - low('B') < -2.5);
});
test('MAX485 reports the pair while RE is low', () => {
  assert.ok(chip('max485', { DE: 'GND', nRE: 'GND', A: '5V', B: 'GND' })('RO') > 4.5);
  assert.ok(chip('max485', { DE: 'GND', nRE: 'GND', A: 'GND', B: '5V' })('RO') < 0.5);
  assert.ok(chip('max485-module', { DE: 'GND', RE: 'GND' })('RO') > 4.5, 'an idle line reads high');
});
test('MAX232 turns logic levels into plus and minus and back', () => {
  const low = chip('max232', { T1IN: 'GND', R1IN: '5V' }, [['T1OUT', 'GND', '5k']]);
  assert.ok(low('T1OUT') > 6, String(low('T1OUT')));
  assert.ok(low('R1OUT') < 0.5);
  const high = chip('max232', { T1IN: '5V' }, [['T1OUT', 'GND', '5k']]);
  assert.ok(high('T1OUT') < -6, String(high('T1OUT')));
  assert.ok(high('R1OUT') > 4.5, 'an open input reads as idle');
});
test('MCP2551 pulls its bus apart for a low TXD and hears it', () => {
  const idle = chip('mcp2551', { TXD: '5V' }, [['CANH', 'CANL', '60']]);
  assert.ok(Math.abs(idle('CANH') - idle('CANL')) < 0.1);
  assert.ok(idle('RXD') > 4.5, String(idle('RXD')));
  const sends = chip('mcp2551', { TXD: 'GND' }, [['CANH', 'CANL', '60']]);
  assert.ok(
    Math.abs(sends('CANH') - 3.5) < 0.2 && Math.abs(sends('CANL') - 1.5) < 0.2,
    `${sends('CANH')} ${sends('CANL')}`,
  );
  assert.ok(sends('RXD') < 0.5);
});

// parts: [id, value]; nets: name -> ['part index:pin name or number']
function circuit(parts, nets) {
  let doc = newDoc(120, 80);
  parts.forEach(([id, value], i) => (doc = addPart(doc, cat, id, 3 + 24 * (i % 5), 3 + 24 * (i >> 2), 0, value)));
  const pin = text => {
    const [i, name] = text.split(':'),
      part = doc.parts[i];
    return `${part.ref}.${cat.get(part.id).pins.find(q => q.name === name || String(q.n) === name).n}`;
  };
  doc.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins: pins.map(pin) }));
  return load(doc);
}
const run = (sim, steps, dt = 1e-4) => {
  for (let i = 0; i < steps; i++) sim.step(dt);
};

test('ICL7660 makes minus its supply, only with its capacitor', () => {
  for (const [capacitor, wanted] of [
    [true, -5],
    [false, 0],
  ]) {
    const { sim, v } = circuit([['icl7660'], ['cap-elec-6v3', '10u'], ['res-quarter', '10k']], {
      GND: ['0:GND', '2:2'],
      '5V': ['0:V+'],
      P: ['0:CAP+', ...(capacitor ? ['1:1'] : [])],
      N: ['0:CAP-', ...(capacitor ? ['1:2'] : [])],
      OUT: ['0:VOUT', '2:1'],
    });
    run(sim, 50);
    assert.ok(Math.abs(v('OUT') - wanted) < 0.2, `${v('OUT')}`);
  }
});
test('LM3914 lights as far as its signal reaches: a bar, or one dot', () => {
  for (const [mode, wanted] of [
    ['5V', [1, 1, 1, 0]],
    ['open', [0, 0, 1, 0]],
  ]) {
    // 0.45 V on the input of a 1.25 V scale is between the fourth... taps at 0.125 V each
    const { sim, v } = circuit(
      [
        ['lm3914'],
        ['res-quarter', '1.2k'],
        ['res-quarter', '117k'],
        ['res-quarter', '11.6k'],
        ...Array(4).fill(['res-quarter', '1k']),
      ],
      {
        GND: ['0:V-', '0:RLO', '0:REFADJ', '1:2', '3:2'],
        '5V': ['0:V+', '2:1', ...(mode === '5V' ? ['0:MODE'] : []), '4:1', '5:1', '6:1', '7:1'],
        REF: ['0:REFOUT', '0:RHI', '1:1'],
        SIG: ['0:SIG', '2:2', '3:1'],
        A: ['0:L1', '4:2'],
        B: ['0:L2', '5:2'],
        C: ['0:L3', '6:2'],
        D: ['0:L4', '7:2'],
      },
    );
    run(sim, 100);
    assert.ok(v('SIG') > 0.39 && v('SIG') < 0.49, `${v('SIG')}`);
    assert.deepEqual(
      ['A', 'B', 'C', 'D'].map(n => (v(n) < 4 ? 1 : 0)),
      wanted,
      mode,
    );
  }
});
test('CD4060 oscillates with its resistor and capacitor and divides by sixteen at Q4', () => {
  // 100k and 10 nF: about 450 Hz at the oscillator, 28 Hz at Q4
  const { sim, v } = circuit([['cd4060'], ['res-quarter', '100k'], ['cap-film-5', '10n'], ['res-quarter', '1M']], {
    GND: ['0:VSS', '0:RESET'],
    '5V': ['0:VDD'],
    PHI: ['0:PHI', '3:1'],
    RS: ['3:2', '1:1', '2:1'],
    PHO: ['0:PHO', '2:2'],
    NOT: ['0:~PHO', '1:2'],
    Q4: ['0:Q4'],
  });
  let edges = 0,
    was = false;
  for (let i = 0; i < 100000; i++) {
    sim.step(1e-5);
    const high = v('Q4') > 2.5;
    if (high && !was) edges++;
    was = high;
  }
  assert.ok(edges >= 24 && edges <= 32, `${edges} pulses in a second`);
});
