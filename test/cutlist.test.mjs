import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc } from '../src/core/doc.mjs';
import { cutList, cutOf, cutSheet, wireColour } from '../src/core/cutlist.mjs';
import { guide } from '../src/core/guide.mjs';
import { exportWires } from '../src/core/exports.mjs';
import { cat } from './helpers.mjs';

const board = () => {
  const doc = newDoc(90, 20);
  doc.nets = ['GND', '5V', '3V3', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].map(name => ({ name, pins: [] }));
  doc.routes.wires = [
    { a: [0, 0], b: [3, 4], net: 'A' },
    { a: [0, 1], b: [10, 1], net: 'A' },
    { a: [0, 2], b: [2, 2], net: 'GND' },
    { a: [0, 3], b: [80, 3], net: '5V' },
  ];
  return doc;
};
test('a wire is as long as its span, plus two bare ends', () => {
  const doc = board();
  assert.deepEqual(cutOf(doc, doc.routes.wires[0]), { insulation: 13, cut: 19, colour: wireColour(doc, 'A') });
});
test('supply and ground colours are never used for a signal, and neighbours differ', () => {
  const doc = board(),
    name = net => wireColour(doc, net).name;
  assert.deepEqual(['GND', '5V', '3V3'].map(name), ['black', 'red', 'orange']);
  const signals = ['A', 'B', 'C', 'D', 'E', 'F'].map(name);
  assert.equal(new Set(signals).size, 6);
  assert.ok(!signals.some(c => ['black', 'red', 'orange'].includes(c)));
});
test('the list groups colours, longest first, and adds them up', () => {
  const { wires, totals } = cutList(board());
  assert.deepEqual(
    wires.map(w => w.label),
    ['W1', 'W2', 'W3', 'W4'],
  );
  assert.deepEqual(
    wires.map(w => w.colour.name),
    ['black', 'red', 'yellow', 'yellow'],
  );
  assert.ok(wires[2].cut > wires[3].cut);
  assert.equal(totals.find(t => t.colour === 'yellow').mm, wires[2].cut + wires[3].cut);
});
test('the sheet is drawn in millimetres, and a wire longer than the sheet says so', () => {
  const doc = board(),
    svg = cutSheet(doc, '<b>'),
    long = cutList(doc).wires.find(w => w.net === '5V');
  assert.match(svg, /width="210mm" height="297mm" viewBox="0 0 210 297"/);
  assert.ok(svg.includes('x1="32" y1="56" x2="64" y2="56"'), 'the 32 mm wire is 32 mm long');
  assert.ok(long.cut > 150 && svg.includes('Too long for this sheet'));
  assert.ok(!svg.includes('<b>'));
});
test('the build step and the jumper list name the same length and colour', () => {
  const doc = board(),
    step = guide(doc, cat).steps.find(s => s.key === 'wire:0,0;3,4');
  assert.match(step.text, /19 mm of yellow wire/);
  assert.ok(exportWires(doc).split('\n')[1].endsWith(',12.7,19,yellow'));
});
