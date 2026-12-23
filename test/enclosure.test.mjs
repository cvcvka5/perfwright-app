// The case: box sizes and hole diameters with their drawings, placement, collisions and the drill template.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc, removePart } from '../src/core/doc.mjs';
import { leadList } from '../src/core/cutlist.mjs';
import {
  BOXES,
  FACES,
  PANEL,
  arrangeCase,
  boxOf,
  checkEnclosure,
  drillSheet,
  drillSvg,
  faceSize,
  holeOf,
  placeBoard,
  placePart,
  setBox,
} from '../src/core/enclosure.mjs';
import { toCase } from '../src/core/leads.mjs';
import { parseProject } from '../src/core/project.mjs';
import { cat } from './helpers.mjs';

function pedal() {
  let d = newDoc(16, 12);
  for (const id of ['pot-panel', 'pot-panel', 'dc-jack-panel', 'toggle-spdt']) d = addPart(d, cat, id, 2, 2);
  d = addPart(d, cat, 'res-quarter', 6, 6, 0, '10k');
  d.nets = [
    { name: 'GND', pins: ['J1.2', 'R1.1', 'R2.1', 'R3.1'] },
    { name: 'VCC', pins: ['J1.1', 'SW1.2'] },
  ];
  for (const ref of ['R1', 'R2', 'J1', 'SW1']) d = toCase(d, cat, ref);
  return d;
}
const inBox = (box = '1590BB') => arrangeCase(setBox(pedal(), box), cat);
const messages = d => checkEnclosure(d, cat).map(w => w.msg);

test('every built-in size and hole diameter names the manufacturer drawing it comes from', () => {
  for (const id of ['1590A', '1590B', '125B', '1590BB', '1591B', '1591C', '1591D']) {
    const box = BOXES.find(b => b.id === id);
    assert.ok(box, id);
    assert.match(box.source, /^https:\/\//, id);
    assert.ok(box.il < box.l && box.iw < box.w && box.ih < box.h && box.floor > 0, id);
  }
  for (const [id, part] of Object.entries(PANEL)) {
    assert.ok(cat.get(id), id);
    assert.ok(part.d > 0, id);
    assert.match(part.source, /^https:\/\//, id);
  }
});

test('faces have the outer size of the closed box', () => {
  const box = boxOf({ box: '1590B' });
  assert.deepEqual(faceSize(box, 'top'), [box.l, box.w]);
  assert.deepEqual(faceSize(box, 'front'), [box.l, box.h]);
  assert.deepEqual(faceSize(box, 'left'), [box.w, box.h]);
  assert.equal(FACES.length, 6);
  const own = boxOf({ box: 'custom', size: { l: 100, w: 60, h: 40, wall: 3 } });
  assert.deepEqual([own.il, own.iw, own.ih, own.floor], [94, 54, 34, 3]);
});

test('parts get a place on the case that fits, and the hole diameter from their drawing', () => {
  const d = inBox();
  assert.deepEqual(Object.keys(d.enclosure.place).sort(), ['J1', 'R1', 'R2', 'SW1']);
  assert.deepEqual(messages(d), []);
  assert.equal(
    holeOf(
      d,
      d.parts.find(p => p.ref === 'J1'),
    ).d,
    8,
  );
  assert.equal(
    holeOf(
      d,
      d.parts.find(p => p.ref === 'SW1'),
    ).d,
    6.35,
  );
  const own = placePart(d, 'J1', { d: 12 });
  assert.equal(
    holeOf(
      own,
      own.parts.find(p => p.ref === 'J1'),
    ).d,
    12,
  );
});

test('a part with no sourced diameter asks for one', () => {
  let d = toCase(addPart(newDoc(), cat, 'battery-9v', 4, 4), cat, 'J1');
  d = arrangeCase(setBox(d, '1590BB'), cat);
  assert.equal(holeOf(d, d.parts[0]), null);
  assert.match(messages(d).join(), /J1.*diameter/);
});

test('bodies that collide, holes off the face and a board that does not fit are warned about', () => {
  const d = inBox();
  const at = d.enclosure.place.R1;
  const crowd = placePart(d, 'R2', { face: at.face, x: at.x + 5, y: at.y });
  assert.match(messages(crowd).join(), /R1 and R2/);
  assert.match(messages(placePart(d, 'R1', { face: 'top', x: 70, y: 0 })).join(), /R1/);
  const big = structuredClone(d);
  big.board = { cols: 60, rows: 40, maxH: 0 };
  assert.match(messages(big).join(), /board does not fit/);
  const deep = placePart(setBox(d, '1590A'), 'J1', { face: 'top', x: 0, y: 0 });
  assert.ok(messages(deep).length);
});

test('lead lengths follow the placement, and a set length wins', () => {
  const d = placeBoard(inBox(), { face: 'lid', x: 0, y: 0 });
  const lengths = leadList(d, cat).map(l => l.length);
  assert.ok(lengths.every(mm => mm >= 30 && mm <= 250 && mm % 10 === 0));
  assert.ok(new Set(lengths).size > 1);
  d.parts.find(p => p.ref === 'R1').lead = 333;
  assert.ok(
    leadList(d, cat)
      .filter(l => l.ref === 'R1')
      .every(l => l.length === 333),
  );
});

test('the drill template is to scale, with every hole and a line to check the print', () => {
  const d = inBox();
  const text = drillSvg(d, cat, 'pedal');
  const [, width, unit, box] = /width="([\d.]+)(mm)" height="[\d.]+mm" viewBox="0 0 ([\d.]+) /.exec(text);
  assert.equal(width, box, `one ${unit} on paper is one unit of the drawing`);
  assert.match(text, /This line must measure 50 mm\./);
  assert.match(text, /M10 [\d.]+h50/);
  for (const ref of ['R1', 'R2', 'J1', 'SW1']) assert.ok(text.includes(`data-hole="${ref}"`), ref);
  assert.match(text, /data-hole="J1"[^>]* r="4"/);
  const sheet = drillSheet(d, cat, 'pedal');
  assert.match(sheet, /<!doctype html>/);
  assert.match(sheet, /This line must measure 50 mm\./);
  assert.match(sheet, /Switchcraft|switchcraft/);
});

test('a project keeps its case, refuses nonsense, and forgets the place of a deleted part', () => {
  const d = placeBoard(inBox(), { face: 'lid', x: 2, y: 1, turn: true });
  assert.deepEqual(parseProject(JSON.stringify(d), cat).enclosure, d.enclosure);
  assert.equal(parseProject(JSON.stringify(pedal()), cat).enclosure, undefined);
  const bad = change => {
    const x = structuredClone(d);
    change(x.enclosure);
    return () => parseProject(JSON.stringify(x), cat);
  };
  assert.throws(
    bad(e => (e.box = 'shoe')),
    /case/,
  );
  assert.throws(
    bad(e => (e.place.R1.face = 'roof')),
    /case/,
  );
  assert.throws(
    bad(e => (e.place.R1.x = 1e9)),
    /case/,
  );
  assert.equal(removePart(d, 'R1').enclosure.place.R1, undefined);
});
