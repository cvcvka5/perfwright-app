// Features that were built apart, used on the same project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupOf, holeExists, isRail } from '../src/core/breadboard.mjs';
import { fromBread, toBread } from '../src/core/breadmove.mjs';
import { drc, lvs } from '../src/core/checks.mjs';
import { addPart, allPins, netMap, newDoc, pinHoles } from '../src/core/doc.mjs';
import { cutSheet } from '../src/core/cutlist.mjs';
import { guidebook } from '../src/core/guidebook.mjs';
import { guide } from '../src/core/guide.mjs';
import { addLead, moveLead, toCase } from '../src/core/leads.mjs';
import { optimise, trimBoard } from '../src/core/optimise.mjs';
import { route } from '../src/core/route.mjs';
import { buildScene } from '../src/core/scene.mjs';
import { cat } from './helpers.mjs';

function circuit() {
  let d = newDoc(30, 20);
  for (const [id, x, y] of [
    ['pot-panel', 3, 3],
    ['res-quarter', 3, 14],
    ['res-quarter', 18, 3],
    ['res-quarter', 18, 14],
  ])
    d = addPart(d, cat, id, x, y);
  d.nets = [
    { name: 'A', pins: ['R1.1', 'R2.1'] },
    { name: 'B', pins: ['R1.2', 'R3.1'] },
    { name: 'C', pins: ['R2.2', 'R4.1'] },
  ];
  d = toCase(d, cat, 'R1'); // the pot takes a resistor reference;
  d.routes = route(d, cat).routes;
  return d;
}
const errors = d => drc(d, cat).filter(i => i.sev === 'error');

test('optimising leaves a part on the case where it is and keeps the board valid', () => {
  const d = circuit(),
    pot = d.parts.find(p => p.ref === 'R1'),
    result = optimise(d, cat, { effort: 0.2 }),
    out = result.doc,
    after = out.parts.find(p => p.ref === 'R1');
  assert.ok(result.improved, 'the loose resistors were moved closer');
  assert.deepEqual(after, pot);
  assert.deepEqual(errors(out), []);
  assert.ok(lvs(out, cat).ok);
});

test('a board with a part on the case is not trimmed away from its pads', () => {
  assert.equal(trimBoard(circuit(), cat), null);
});

// every pad is a free hole, in a row of five that no other net uses
function padsAreSound(d) {
  const pins = allPins(d, cat),
    nm = netMap(d);
  for (const part of d.parts.filter(p => p.onCase))
    for (const pad of pinHoles(part, cat)) {
      assert.ok(holeExists(d.board, pad.x, pad.y), `${pad.id} is on a hole`);
      for (const other of pins.filter(q => q.id !== pad.id)) {
        assert.ok(other.x !== pad.x || other.y !== pad.y, `${pad.id} shares a hole with ${other.id}`);
        if (groupOf(other.x, other.y) === groupOf(pad.x, pad.y))
          assert.equal(nm.get(other.id), nm.get(pad.id) || other.id, `${pad.id} is joined to ${other.id}`);
      }
    }
}
const leads = d => Object.keys(d.parts.find(p => p.ref === 'R1').leads).length;

test('a part off the board comes along to a breadboard, joined by leads', () => {
  const made = toBread(circuit(), cat);
  assert.equal(made.error, undefined);
  assert.deepEqual(made.failed, []);
  assert.equal(leads(made.doc), 2);
  padsAreSound(made.doc);
  assert.deepEqual(errors(made.doc), []);
  assert.ok(lvs(made.doc, cat).ok);
});

test('a part can be taken off a breadboard, and go back to perfboard with its leads', () => {
  let d = toBread(newDoc(30, 20), cat).doc;
  d = toCase(addPart(d, cat, 'pot-panel', 3, 3), cat, 'R1');
  for (const pin of [1, 2, 3]) d = addLead(d, cat, 'R1', pin).doc;
  assert.equal(leads(d), 3);
  padsAreSound(d);
  for (const pad of pinHoles(d.parts.at(-1), cat)) assert.ok(!isRail(pad.y), 'an unwired pin keeps off the rails');
  const back = fromBread(toBread(circuit(), cat).doc, cat);
  assert.equal(back.doc.parts.find(p => p.ref === 'R1').onCase, true);
  assert.equal(leads(back.doc), 2);
});

test('a lead cannot be moved to a hole that is missing or joined to another net', () => {
  const d = toBread(circuit(), cat).doc,
    r2 = pinHoles(
      d.parts.find(p => p.ref === 'R2'),
      cat,
    )[1], // net C, the pot is on A and B
    free = [3, 4, 5, 6, 7, 10, 11, 12, 13, 14].find(
      y => y < 8 === r2.y < 8 && !allPins(d, cat).some(p => p.x === r2.x && p.y === y),
    );
  assert.match(moveLead(d, cat, 'R1', 1, 5, 8).error, /no hole/);
  assert.match(moveLead(d, cat, 'R1', 1, r2.x, free).error, /joined|under/);
});

test('the breadboard build guide plugs the leads in and names their holes', () => {
  const d = toBread(circuit(), cat).doc,
    texts = guide(d, cat).steps.map(s => s.text);
  assert.ok(texts.some(t => /L1.*plug one end into [a-j]\d+|L1.*plug one end into .*rail \d+/.test(t)));
  assert.ok(!texts.some(t => /Push in R1 /.test(t)));
  for (const out of [cutSheet(d, 't', cat), guidebook(d, cat, guide(d, cat).steps, 't')])
    assert.ok(!/pad \(\d/.test(out), 'holes are named, not numbered');
});

test('the 3D view draws no body on the board for a part on the case', () => {
  const nodes = buildScene(circuit(), cat).nodes.map(n => n.name);
  assert.ok(nodes.includes('R2'));
  assert.ok(!nodes.includes('R1'));
});

test('the 3D view of a breadboard has its jumpers on top and no solder', () => {
  let d = newDoc(30, 20);
  for (const [x, y] of [
    [3, 3],
    [15, 3],
  ])
    d = addPart(d, cat, 'res-quarter', x, y);
  d.nets = [{ name: 'A', pins: ['R1.2', 'R2.1'] }];
  const plugged = toBread(d, cat).doc;
  plugged.routes.wires = [{ a: [2, 4], b: [9, 4], net: 'A', manual: true }];
  const scene = buildScene(plugged, cat),
    jumper = scene.nodes.find(n => n.name === 'W1');
  assert.ok(jumper, 'there is a jumper');
  assert.ok(!scene.nodes.some(n => n.name === 'Solder'));
  const ys = jumper.meshes.flatMap(m => [...m.positions].filter((_, i) => i % 3 === 1));
  assert.ok(Math.min(...ys) > -0.5, 'the jumper stays on the component side');
});
