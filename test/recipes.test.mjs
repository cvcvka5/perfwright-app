import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drc, lvs, erc } from '../src/core/checks.mjs';
import { addPart, withRoutes } from '../src/core/doc.mjs';
import { expected, makeRunner } from '../src/core/bench.mjs';
import { RECIPES, generate } from '../src/core/recipes.mjs';
import { route } from '../src/core/route.mjs';
import { cat, gen, read } from './helpers.mjs';

test('555 generator: 2 Hz lands within 10 %, passes DRC with no errors, routes fully', () => {
  const g = gen('555 blinker 2 Hz');
  const f = +/built ([\d.]+) Hz/.exec(g.notes[0])[1];
  assert.ok(Math.abs(f - 2) / 2 < 0.1, 'f=' + f);
  assert.equal(drc(g.doc, cat).filter(x => x.sev === 'error').length, 0, JSON.stringify(drc(g.doc, cat)));
  const r = route(g.doc, cat);
  assert.equal(r.failed.length, 0, 'failed ' + r.failed);
  const d = withRoutes(g.doc, r.routes);
  const l = lvs(d, cat);
  assert.ok(l.ok, JSON.stringify(l));
  assert.equal(drc(d, cat).filter(x => x.sev === 'error').length, 0);
});
test('text-built circuits pass their own checks without warnings', () => {
  for (const p of ['555 blinker 2 Hz', 'LED from 5 V 10 mA', '5 V regulator']) {
    const d = generate(p, cat).doc;
    assert.deepEqual(erc(d, cat), [], p);
    assert.deepEqual(drc(withRoutes(d, route(d, cat, {}).routes), cat), [], p);
  }
});
test('text to circuit: traffic light on an Arduino Nano', () => {
  const g = generate('traffic light', cat);
  assert.ok(g.ok);
  assert.equal(g.doc.parts.length, 7);
  assert.deepEqual(erc(g.doc, cat), []);
  const d = withRoutes(g.doc, route(g.doc, cat, {}).routes);
  assert.ok(lvs(d, cat).ok);
  assert.deepEqual(drc(d, cat), []);
});

test('every recipe answers its own example, routes, and passes all checks', () => {
  for (const { kind, say } of RECIPES) {
    const made = gen(say);
    assert.equal(made.kind, kind, say);
    const { failed, routes } = route(made.doc, cat),
      doc = withRoutes(made.doc, routes);
    assert.deepEqual(failed, [], say);
    assert.ok(lvs(doc, cat).ok, say);
    assert.deepEqual(
      [...drc(doc, cat), ...erc(doc, cat)].filter(x => x.sev !== 'info'),
      [],
      say,
    );
  }
});

const { instance } = await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {});
const run = makeRunner(instance.exports);
const volts = doc => {
  const { volts: all } = expected(doc, cat, run);
  return Object.fromEntries(Object.entries(all).map(([net, { mean }]) => [net, mean]));
};
const rename = (doc, from, to) => doc.nets.forEach(net => net.name === from && (net.name = to));
const near = (a, b, off) => assert.ok(Math.abs(a - b) < off, `${a} is not close to ${b}`);

test('MOSFET switch: 5 V on SIG pulls the load down, nothing on SIG leaves it off', () => {
  const doc = addPart(gen('MOSFET switch for a 12 V motor').doc, cat, 'motor-dc', 1, 1),
    motor = doc.parts.at(-1).ref;
  doc.nets.find(n => n.name === '12V').pins.push(motor + '.1');
  doc.nets.find(n => n.name === 'LOAD').pins.push(motor + '.2');
  near(volts(doc).LOAD, 12, 0.1);
  rename(doc, 'SIG', '5V');
  assert.ok(volts(doc).LOAD < 1.5, String(volts(doc).LOAD)); // the simulated MOSFET keeps about 2 ohm
});
test('op amp: the output is the input times the gain', () => {
  const { doc } = gen('op amp gain 11');
  rename(doc, 'IN', '0V3');
  near(volts(doc).OUT, 3.3, 0.05);
});
test('night light: lit in the dark, off in daylight', () => {
  const { doc } = gen('night light'),
    ldr = doc.parts.find(p => p.id.startsWith('ldr'));
  const led = value => {
    ldr.value = value;
    const v = volts(doc);
    return (v['5V'] - v.LEDA) / 330; // the current through its resistor
  };
  assert.ok(led('1M') > 0.006, String(led('1M')));
  assert.ok(led('1k') < 1e-4, String(led('1k')));
});
test('LED strings: as many in a row as the supply allows, near the current asked for', () => {
  const { doc } = gen('6 white LEDs on 12 V 15 mA');
  assert.equal(doc.parts.filter(p => p.id === 'led-5mm').length, 6);
  const v = volts(doc);
  for (const first of ['S1A', 'S2A']) near((v['12V'] - v[first]) / 220, 0.0135, 0.001);
  assert.match(generate('4 white LEDs on 3 V', cat).error, /too low/);
});
test('LM317: the output is within 3 % of the wish, also between the usual values', () => {
  for (const wish of [1.25, 1.8, 7, 7.5, 13.5, 24])
    near(volts(gen(`LM317 ${wish} V`).doc)[wish + 'V'], wish, wish * 0.03);
  assert.equal(gen('7 V regulator').kind, 'adjustable supply');
  assert.equal(gen('5 V regulator').kind, 'linear supply');
  assert.match(generate('supply 60 V', cat).error, /37 V/);
});
test('LEDs in a row: one resistor is enough, none is reported', () => {
  const { doc } = gen('3 red LEDs on 9 V');
  const resistor = doc.parts.find(p => p.id.startsWith('res-')).ref;
  doc.parts = doc.parts.filter(p => p.ref !== resistor);
  const first = doc.nets.find(n => n.name === 'S1A'),
    rail = doc.nets.find(n => n.name === '9V');
  rail.pins = [...rail.pins, ...first.pins].filter(p => !p.startsWith(resistor + '.'));
  doc.nets = doc.nets.filter(n => n !== first);
  assert.ok(erc(doc, cat).some(x => x.code === 'led-without-resistor'));
});
