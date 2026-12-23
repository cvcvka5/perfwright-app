import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, addPart, pinHoles, canStand } from '../src/core/doc.mjs';
import { drc } from '../src/core/checks.mjs';
import { svg } from '../src/core/draw.mjs';
import { guide } from '../src/core/guide.mjs';
import { parseProject } from '../src/core/project.mjs';
import { exportSpice } from '../src/core/exports.mjs';
import { stripPlace } from '../src/core/strip.mjs';
import { cat } from './helpers.mjs';

const standing = (id, rot = 0) => {
  const d = addPart(newDoc(20, 12), cat, id, 5, 5, rot, '330');
  d.parts[0].up = true;
  return d;
};

test('a resistor or axial diode can stand on end over two neighbouring holes', () => {
  for (const id of ['res-eighth', 'res-quarter', 'res-2w', '1n4148', '1n5408']) {
    assert.ok(canStand(cat.get(id)), id);
    assert.deepEqual(
      pinHoles(standing(id).parts[0], cat).map(p => [p.x, p.y]),
      [
        [5, 5],
        [6, 5],
      ],
      id,
    );
  }
  for (const id of ['led-5mm', 'ne555', 'cap-mlcc', 'res-array-sip9']) assert.ok(!canStand(cat.get(id)), id);
});
test('a standing part takes less room, is taller, and says so', () => {
  const flat = addPart(standing('res-quarter'), cat, 'res-quarter', 7, 5);
  assert.deepEqual(
    drc(flat, cat).filter(x => x.sev === 'error'),
    [],
    'the next part can start in the hole after it',
  );
  const low = standing('res-quarter');
  low.board.maxH = 5;
  assert.ok(drc(low, cat).some(x => x.code === 'too-tall'));
  const step = guide(standing('res-quarter'), cat).steps.find(s => s.ref === 'R1');
  assert.match(step.text, /Stand .* on end/);
  assert.ok(svg(standing('res-quarter'), cat).includes('class="standing"'));
});
test('standing is kept in the file and changes nothing electrically', () => {
  const d = standing('res-quarter', 1);
  assert.equal(parseProject(JSON.stringify(d), cat).parts[0].up, true);
  const led = addPart(newDoc(), cat, 'led-5mm', 4, 4);
  led.parts[0].up = true;
  assert.equal(parseProject(JSON.stringify(led), cat).parts[0].up, undefined);
  const flat = JSON.parse(JSON.stringify(d));
  delete flat.parts[0].up;
  assert.equal(exportSpice(d, cat), exportSpice(flat, cat));
});
test('on stripboard Auto turns a standing part across the strips', () => {
  const d = standing('res-quarter');
  d.board.strip = true;
  const placed = stripPlace(d, cat),
    [a, b] = pinHoles(placed.parts[0], cat);
  assert.equal(placed.parts[0].up, true);
  assert.equal(a.x, b.x);
});
