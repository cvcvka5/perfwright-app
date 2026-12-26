// MAX485, MAX232 and MCP2551: what goes out on the line and what is heard from it.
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
