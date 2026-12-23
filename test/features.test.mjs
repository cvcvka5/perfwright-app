// Features that were built apart, used on the same project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toBread } from '../src/core/breadmove.mjs';
import { drc, lvs } from '../src/core/checks.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { toCase } from '../src/core/leads.mjs';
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

test('a part on the case cannot go on a breadboard', () => {
  assert.match(toBread(circuit(), cat).error, /R1.*case/);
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
