import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCatalog, newDoc, addPart } from '../src/core/doc.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { svg } from '../src/core/draw.mjs';
import { drop } from '../src/core/smart.mjs';
import { thumb } from '../src/core/art.mjs';
import { makeOwn, addOwn, freeOwnId, ownUsed, parseWithOwn, guessRole } from '../src/core/parts.mjs';
const fresh = () => makeCatalog(JSON.parse(fs.readFileSync(new URL('../src/catalog/catalog.json', import.meta.url))));
const row = {
  name: 'Flow sensor',
  rows: 1,
  count: 4,
  look: 'module',
  edge: 'above',
  width: 20,
  length: 15,
  height: 8,
  pins: ['VCC', 'GND', 'OUT', 'EN'].map(name => ({ name })),
};
const chip = {
  name: 'Odd chip',
  rows: 2,
  count: 4,
  spacing: 3,
  look: 'chip',
  width: 9,
  length: 10,
  height: 4,
  pins: Array.from({ length: 8 }, (_, i) => ({ name: 'P' + i })),
};

test('roles are guessed from names', () => {
  for (const [n, r] of [
    ['VCC', 'power'],
    ['3V3', 'power'],
    ['+5V', 'power'],
    ['GND', 'ground'],
    ['SDA', 'io'],
    ['OUT', 'out'],
    ['CLK', 'in'],
    ['NC', 'nc'],
    ['A', 'passive'],
  ])
    assert.equal(guessRole(n), r, n);
});
test('one row: body reaches away from the pins; two rows: numbered like a DIP', () => {
  const a = makeOwn(row, 'own-1');
  assert.deepEqual(a.g.pins, [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
  assert.ok(a.g.body.y < -5 && a.g.body.y + a.g.body.h <= 0.51);
  const b = makeOwn(chip, 'own-2');
  assert.deepEqual(
    [b.g.pins[0], b.g.pins[3], b.g.pins[4], b.g.pins[7]],
    [
      [0, 0],
      [0, 3],
      [3, 3],
      [3, 0],
    ],
  );
});
test('impossible parts are refused with a reason', () => {
  for (const [bad, why] of [
    [{ name: ' ' }, /name/],
    [{ count: 0 }, /between/],
    [{ count: 2.5 }, /whole/],
    [{ width: 5 }, /smaller than the pins/],
    [{ width: 'x' }, /Width/],
    [{ pins: [] }, /4 pins/],
  ])
    assert.throws(() => makeOwn({ ...row, ...bad }, 'own-1'), why);
});
test('Auto powers an own part, and it draws, checks and routes like any other', () => {
  const cat = fresh();
  addOwn(cat, makeOwn(row, freeOwnId(cat)));
  const r = drop(newDoc(30, 24), cat, 'own-1', 12, 14);
  assert.ok(
    r.doc.nets.some(n => n.name === 'VCC' && n.pins.includes(r.ref + '.1')),
    JSON.stringify(r.doc.nets),
  );
  assert.deepEqual(
    drc(r.doc, cat).filter(x => x.sev === 'error'),
    [],
  );
  erc(r.doc, cat);
  assert.ok(lvs(r.doc, cat).ok);
  assert.ok(!/NaN|undefined/.test(svg(r.doc, cat) + thumb(cat.get('own-1'), 100, 60)));
});
test('a project carries its own parts to another computer, clashes get a new id, and bad files change nothing', () => {
  const a = fresh(),
    b = fresh();
  addOwn(a, makeOwn(row, 'own-1'));
  addOwn(b, makeOwn(chip, 'own-1'));
  const d = addPart(newDoc(30, 24), a, 'own-1', 12, 14),
    text = JSON.stringify({ ...d, own: ownUsed(d, a) });
  const got = parseWithOwn(text, b);
  assert.equal(got.doc.parts[0].id, 'own-2');
  assert.equal(b.get('own-2').name, 'Flow sensor');
  assert.equal(b.get('own-1').name, 'Odd chip');
  assert.equal(parseWithOwn(text, b).added.length, 0, 'the second import reuses it');
  const c = fresh(),
    n = c.parts.length,
    evil = JSON.parse(text);
  evil.own[0].name = '<img onerror=x>';
  assert.ok(!/[<>]/.test(parseWithOwn(JSON.stringify(evil), c).added[0].name));
  const e = fresh();
  evil.parts[0].x = 'no';
  assert.throws(() => parseWithOwn(JSON.stringify(evil), e));
  assert.equal(e.parts.length, n);
});
