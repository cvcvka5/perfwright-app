import test from 'node:test';
import assert from 'node:assert/strict';
import { mentions, addParts, generate, lvs, sentenceDemo } from '../src/core/index.mjs';
import { cat } from './helpers.mjs';

test('a sentence names boards and parts by whole words', () => {
  assert.deepEqual(mentions('Pico 2 W with OLED and distance sensor'), {
    boards: ['rpi-pico-2-w'],
    parts: ['sh1106-oled', 'hc-sr04'],
  });
  assert.deepEqual(mentions('add two buttons and a red led').parts, ['tact-6x6', 'tact-6x6', 'led-5mm']);
  assert.deepEqual(mentions('a power source').parts, []);
});
test('"source" is not an RC filter', () => assert.equal(generate('power source for my project', cat).ok, false));
test('parts join the open design and keep what was there', () => {
  const doc = sentenceDemo('servo with Pico', cat);
  const made = addParts(doc, 'add a buzzer and a button', cat);
  assert.ok(made.ok);
  for (const p of doc.parts) assert.ok(made.doc.parts.some(q => q.ref === p.ref && q.id === p.id));
  assert.equal(made.doc.parts.filter(p => p.id === 'rpi-pico').length, 1);
  assert.ok(made.doc.parts.some(p => p.id === 'buzzer-active'));
  assert.ok(lvs(made.doc, cat).ok, 'what was added is wired');
});
