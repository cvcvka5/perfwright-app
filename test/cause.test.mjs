import assert from 'node:assert/strict';
import test from 'node:test';
import { newDoc } from '../src/core/doc.mjs';
import { drc } from '../src/core/checks.mjs';
import { causeOf } from '../src/core/cause.mjs';
import { cat } from './helpers.mjs';

const part = (ref, x, y) => ({ ref, id: 'res-quarter', x, y, rot: 0, value: '1k' });
const two = () => {
  const doc = newDoc(20, 12);
  doc.parts = [part('R1', 2, 2), part('R2', 2, 6)];
  doc.nets = [
    { name: 'A', pins: ['R1.1', 'R2.1'] },
    { name: 'B', pins: ['R1.2', 'R2.2'] },
  ];
  return doc;
};
const found = (doc, code) => drc(doc, cat).find(f => f.code === code);

test('a short is traced to the copper that joins the two nets', () => {
  const doc = two(),
    [a, b] = [
      causeOf(doc, cat, { code: '', msg: 'R1.1' }).pins[0],
      causeOf(doc, cat, { code: '', msg: 'R1.2' }).pins[0],
    ];
  doc.routes.wires = [{ a: [a.x, a.y], b: [b.x, b.y] }];
  const cause = causeOf(doc, cat, found(doc, 'net-short'));
  assert.equal(cause.lines.length, 1);
  assert.equal(cause.lines[0].length, 2);
});

test('an unrouted net shows its pins and the gap to close', () => {
  const doc = two(),
    cause = causeOf(doc, cat, found(doc, 'unrouted'));
  assert.deepEqual(cause.pins.map(p => p.id).sort(), ['R1.1', 'R2.1']);
  assert.equal(cause.gaps.length, 1);
});

test('holes named in the message are marked, and a part with nothing narrower is marked whole', () => {
  assert.deepEqual(causeOf(two(), cat, { code: 'x', msg: 'wiring at (3,4) is outside' }).cells, [[3, 4]]);
  assert.equal(causeOf(two(), cat, { code: 'x', msg: 'R2 is in the way', refs: ['R2'] }).pins.length, 2);
});
