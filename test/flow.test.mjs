import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, withRoutes } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { route } from '../src/core/route.mjs';
import { guide } from '../src/core/guide.mjs';
import { parseProject } from '../src/core/project.mjs';
import { drop } from '../src/core/smart.mjs';
import { progress, circuitHash } from '../src/core/flow.mjs';
import { explain } from '../src/core/explain.mjs';
const now = d => progress(d, cat).find(s => s.state === 'now' || s.state === 'bad')?.key,
  wired = t => {
    const d = generate(t, cat).doc;
    return withRoutes(d, route(d, cat).routes);
  };

test('the next step follows the state of the project', () => {
  assert.equal(now(newDoc()), 'place');
  assert.equal(now(generate('555 blinker 2 Hz', cat).doc), 'wire');
  let d = wired('555 blinker 2 Hz');
  assert.equal(now(d), 'sim');
  d = { ...d, ran: circuitHash(d) };
  assert.equal(now(d), 'build');
  const all = guide(d, cat).steps,
    solder = all.filter(s => s.phase !== 'Test').map(s => s.key);
  d = { ...d, done: solder };
  assert.equal(now(d), 'test');
  d = { ...d, done: all.map(s => s.key) };
  assert.equal(now(d), undefined);
  assert.ok(progress(d, cat).every(s => s.state === 'done'));
});
test('changing the circuit asks for a new simulation, moving a part does not, and a started build is not interrupted', () => {
  const d = wired('LED from 5 V 10 mA'),
    ran = circuitHash(d);
  d.ran = ran;
  const moved = structuredClone(d);
  moved.parts[0].x++;
  assert.equal(circuitHash(moved), ran);
  const other = structuredClone(d);
  other.parts[0].value = '1k';
  assert.equal(now(other), 'sim');
  assert.equal(now({ ...other, done: [guide(d, cat).steps[0].key] }), 'build');
  assert.equal(parseProject(JSON.stringify(d), cat).ran, ran);
});
test('every part of the recipes is explained', () => {
  const say = (d, ref) => explain(d, cat, ref);
  let d = wired('555 blinker 2 Hz');
  for (const [r, re] of [
    ['R1', /timing of U1/],
    ['R2', /timing of U1/],
    ['C1', /timing of U1/],
    ['C2', /control pin/],
    ['C3', /Smooths VCC next to U1/],
    ['R3', /through D1/],
    ['D1', /when OUT is high/],
    ['J1', /Power.*VCC/],
    ['U1', /output is OUT/],
  ])
    assert.match(String(say(d, r)), re, r);
  d = wired('divider 9 to 3.3');
  assert.match(say(d, 'R1'), /With R2 it divides the supply, so VOUT is 3\d %/);
  d = wired('5 V regulator');
  assert.match(say(d, 'U1'), /VIN into a steady 5V/);
  d = wired('low pass 1 kHz');
  assert.match(say(d, 'C1'), /Smooths OUT/);
  d = drop(newDoc(40, 30), cat, 'bme280', 10, 10).doc;
  assert.match(say(d, d.parts.find(p => p.value === '4.7k').ref), /I2C/);
});
test('explaining never fails, on any part', () => {
  for (const p of cat.parts) {
    const r = drop(newDoc(90, 60), cat, p.id, 30, 25);
    if (!r.error)
      for (const q of r.doc.parts) assert.ok(!/undefined|NaN/.test(String(explain(r.doc, cat, q.ref))), p.id);
  }
});
