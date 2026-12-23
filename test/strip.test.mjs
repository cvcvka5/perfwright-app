import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, addPart, withRoutes } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { route } from '../src/core/route.mjs';
import { autoPlace, fitBoard } from '../src/core/place.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { svg } from '../src/core/draw.mjs';
import { guide } from '../src/core/guide.mjs';
import { parseProject } from '../src/core/project.mjs';
import { addConductor, removeConductor } from '../src/core/copper.mjs';
import { dropGrow, withBoard } from '../src/core/smart.mjs';
import { segments } from '../src/core/copper.mjs';
import { stripShorts, stripRot, toStrip, toggleCut } from '../src/core/strip.mjs';
const tools = { autoPlace, route };
const sound = (d, what) => {
  assert.deepEqual(
    drc(d, cat)
      .filter(x => x.sev === 'error')
      .map(x => x.msg),
    [],
    what,
  );
  assert.ok(lvs(d, cat).ok, what + JSON.stringify(lvs(d, cat)));
  assert.deepEqual(stripShorts(d, cat), [], what);
};

test('a cut divides a strip; without cuts a row is one piece', () => {
  const d = newDoc(10, 6);
  d.board.strip = true;
  assert.equal(segments(d).length, 6);
  d.routes.cuts = [{ x: 4, y: 2 }];
  assert.deepEqual(
    segments(d).filter(s => s.y === 2),
    [
      { y: 2, x0: 0, x1: 3 },
      { y: 2, x0: 5, x1: 9 },
    ],
  );
});
test('two pins on one strip are joined, and a cut separates them', () => {
  let d = newDoc(20, 10);
  d.board.strip = true;
  d = addPart(d, cat, 'res-quarter', 5, 3);
  assert.equal(stripShorts(d, cat).length, 1);
  assert.ok(drc(d, cat).some(x => x.code === 'strip-short'));
  d = toggleCut(d, cat, 7, 3);
  assert.equal(stripShorts(d, cat).length, 0);
  assert.equal(toggleCut(d, cat, 5, 3), null, 'not on a pin');
  assert.equal(toggleCut(d, cat, 7, 3).routes.cuts.length, 0);
  assert.equal(removeConductor(d, cat, 'cut', 0).routes.cuts.length, 0);
});
test('rows of pins are turned across the strips', () => {
  assert.equal(stripRot(cat.get('hdr-1x4')) % 2, 1);
  assert.equal(stripRot(cat.get('ne555')) % 2, 0);
  assert.equal(stripRot(cat.get('2n3904')) % 2, 1);
});
test('every recipe and a Nano with a module become a working stripboard', () => {
  for (const t of [
    '555 blinker 2 Hz',
    'LED from 5 V 10 mA',
    '5 V regulator',
    'divider 9 to 3.3',
    'low pass 1 kHz',
    'traffic light',
    'HC-SR04 with Arduino',
  ]) {
    const src = (withBoard(t, cat) || generate(t, cat)).doc,
      r = toStrip(src, true, cat, tools);
    assert.deepEqual(r.failed, [], t);
    sound(r.doc, t);
    assert.deepEqual(
      erc(r.doc, cat).filter(x => x.sev === 'error' || x.code === 'decoupling-far'),
      [],
      t,
    );
    assert.ok(!/NaN|undefined/.test(svg(r.doc, cat, { view: 'bottom' }) + svg(r.doc, cat)));
    const back = parseProject(JSON.stringify(r.doc), cat);
    assert.deepEqual(back.routes.cuts, r.doc.routes.cuts);
    assert.equal(back.board.strip, true);
    assert.equal(
      guide(r.doc, cat)
        .steps.filter(s => s.phase === 'Track cuts')
        .flatMap(s => s.holes).length,
      r.doc.routes.cuts.length,
    );
    const perf = toStrip(r.doc, false, cat, tools);
    assert.deepEqual(perf.failed, []);
    assert.equal(perf.doc.board.strip, undefined);
    assert.equal(perf.doc.routes.cuts, undefined);
  }
});
test('dropping parts with Auto works on stripboard too', () => {
  let d = newDoc(40, 30);
  d.board.strip = true;
  for (const [id, x, y] of [
    ['ne555', 14, 8],
    ['led-5mm', 26, 8],
    ['74hc00', 14, 18],
  ]) {
    const r = dropGrow(d, cat, id, x, y);
    assert.ok(!r.error, r.error);
    assert.deepEqual(r.failed, [], id);
    d = r.doc;
  }
  sound(d, 'drops');
});
test('hand cuts and wires survive routing', () => {
  const r = toStrip(generate('LED from 5 V 10 mA', cat).doc, true, cat, tools).doc,
    free = segments(r).find(s => s.x1 - s.x0 > 5 && !r.routes.wires.some(w => w.a[1] === s.y || w.b[1] === s.y)),
    d = toggleCut(r, cat, free.x1, free.y);
  assert.ok(withRoutes(d, route(d, cat).routes).routes.cuts.some(c => c.manual && c.x === free.x1 && c.y === free.y));
  const w = addConductor(r, cat, 'wire', [
    [0, 0],
    [0, 1],
  ]);
  assert.ok(route(w, cat).routes.wires.some(q => q.manual));
});
test('damaged cuts in a file are refused', () => {
  const d = newDoc();
  d.board.strip = true;
  for (const cuts of [[{ x: -1, y: 0 }], [null], 'no', [{ x: 1.5, y: 1 }]])
    assert.throws(() => parseProject(JSON.stringify({ ...d, routes: { ...d.routes, cuts } }), cat));
});

test('neighbours on one strip are parted by a knife cut between their holes', () => {
  let d = newDoc(30, 20);
  d.board.strip = true;
  d = addPart(d, cat, 'hdr-2x3', 10, 8);
  d = withRoutes(d, route(d, cat).routes);
  const knife = d.routes.cuts.filter(c => c.between);
  assert.equal(knife.length, 3);
  assert.deepEqual(stripShorts(d, cat), []);
  const row = segments(d).filter(s => s.y === knife[0].y);
  assert.deepEqual(
    row.map(s => [s.x0, s.x1]),
    [
      [0, knife[0].x],
      [knife[0].x + 1, 29],
    ],
  );
  assert.deepEqual(parseProject(JSON.stringify(d), cat).routes.cuts, d.routes.cuts);
  assert.match(guide(d, cat).steps.find(s => s.phase === 'Track cuts').text, /knife/);
  assert.ok(svg(d, cat, { view: 'bottom' }).includes('class="knife"'));
});

test('a knife cut can be made and undone by hand, and Route keeps it', () => {
  let d = newDoc(20, 10);
  d.board.strip = true;
  d = addPart(d, cat, 'res-quarter', 5, 3);
  const cut = toggleCut(d, cat, 5, 3, true);
  assert.deepEqual(cut.routes.cuts, [{ x: 5, y: 3, between: true, manual: true }]);
  assert.deepEqual(stripShorts(cut, cat), []);
  assert.deepEqual(route(cut, cat).routes.cuts, cut.routes.cuts);
  assert.equal(toggleCut(cut, cat, 5, 3, true).routes.cuts.length, 0);
  assert.equal(toggleCut(d, cat, 19, 3, true), null, 'nothing to the right of the last hole');
});

test('Smallest board finds a size on stripboard too', () => {
  const d = toStrip(generate('555 blinker 2 Hz', cat).doc, true, cat, tools).doc,
    best = fitBoard(d, cat).at(-1);
  assert.ok(best.fits, `${best.cols} × ${best.rows}`);
  assert.deepEqual(stripShorts(best.doc, cat), []);
  assert.ok(best.cols * best.rows <= d.board.cols * d.board.rows);
});

test('a click beside the board cuts nothing', () => {
  const d = { ...newDoc(10, 6), board: { cols: 10, rows: 6, strip: true } };
  for (const [x, y] of [
    [-1, 2],
    [10, 2],
    [3, -1],
    [3, 6],
  ])
    assert.equal(toggleCut(d, cat, x, y), null, `${x},${y}`);
});
