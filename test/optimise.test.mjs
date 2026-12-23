import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addConductor } from '../src/core/copper.mjs';
import { allPins, bodyRect, overlap, toggleFixed, withRoutes, newDoc, addPart } from '../src/core/doc.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { route } from '../src/core/route.mjs';
import { toStrip } from '../src/core/strip.mjs';
import { cornerMounts, holesUnderScrews } from '../src/core/mounts.mjs';
import { key } from '../src/core/util.mjs';
import { layoutStats, optimise, optimiseSteps, trimBoard } from '../src/core/optimise.mjs';
import { circuits, measureLayout, median } from '../scripts/layout-set.mjs';
import { cat, gen } from './helpers.mjs';

const routed = doc => {
  const placed = autoPlace(doc, cat);
  return withRoutes(placed, route(placed, cat).routes);
};
const errors = d => [...drc(d, cat), ...erc(d, cat)].filter(x => x.sev === 'error').length;
const blinker = () => routed(gen('555 blinker 2 Hz').doc);
const spots = d => d.parts.map(p => [p.ref, p.x, p.y, p.rot || 0]);

test('wire plus jumpers is 20 % lower over the fixed circuits, and none gains a check error', () => {
  const before = [],
    after = [];
  for (const { say, doc } of circuits(cat)) {
    const start = routed(doc),
      made = optimise(start, cat);
    const a = measureLayout(start, cat),
      b = measureLayout(made.doc, cat);
    before.push(a.wire + a.jumpers);
    after.push(b.wire + b.jumpers);
    assert.ok(b.errors <= a.errors, say);
    assert.ok(lvs(made.doc, cat).ok, say);
    assert.ok(b.wire + b.jumpers <= a.wire + a.jumpers, say);
    assert.equal(made.after.wire, b.wire, say);
    assert.equal(made.after.jumpers, b.jumpers, say);
  }
  assert.ok(median(after) <= 0.8 * median(before), `${median(before)} to ${median(after)}`);
});

test('the same seed gives the same board, and the start is left alone', () => {
  const doc = blinker(),
    copy = structuredClone(doc);
  const a = optimise(doc, cat, { seed: 3, effort: 0.3 }),
    b = optimise(doc, cat, { seed: 3, effort: 0.3 });
  assert.deepEqual(a.doc, b.doc);
  assert.deepEqual(doc, copy);
});

test('it reports progress and hands out the best board so far', () => {
  const steps = [];
  const work = optimiseSteps(blinker(), cat, { effort: 0.3 });
  let step = work.next();
  for (; !step.done; step = work.next()) steps.push(step.value);
  assert.ok(steps.length > 5);
  assert.ok(steps.every((s, i) => s.done <= s.total && (!i || s.done >= steps[i - 1].done)));
  const half = steps.findLast(s => s.best);
  assert.ok(half.best.doc.parts.length === 9 && half.best.after.wire > 0);
});

test('parts kept in place do not move', () => {
  let doc = blinker();
  doc = toggleFixed(toggleFixed(doc, 'U1'), 'J1');
  const made = optimise(doc, cat, { effort: 0.3 });
  for (const ref of ['U1', 'J1']) {
    const was = doc.parts.find(p => p.ref === ref),
      now = made.doc.parts.find(p => p.ref === ref);
    assert.deepEqual([now.x, now.y, now.rot], [was.x, was.y, was.rot], ref);
  }
});

test('copper laid by hand stays, and the parts on it stay with it', () => {
  let doc = blinker();
  doc.routes = { traces: [], wires: [] };
  const [a, b] = doc.nets[0].pins.map(id => allPins(doc, cat).find(p => p.id === id));
  doc = addConductor(doc, cat, 'wire', [
    [a.x, a.y],
    [b.x, b.y],
  ]);
  const made = optimise(doc, cat, { effort: 0.3 });
  assert.deepEqual(
    made.doc.routes.wires.filter(w => w.manual),
    doc.routes.wires,
  );
  for (const ref of [a.ref, b.ref])
    assert.deepEqual(
      spots(made.doc).find(s => s[0] === ref),
      spots(doc).find(s => s[0] === ref),
    );
});

test('mounting holes stay free', () => {
  const doc = routed(cornerMounts(gen('555 blinker 2 Hz').doc, cat).doc),
    made = optimise(doc, cat, { effort: 0.3 }),
    screws = holesUnderScrews(made.doc.board);
  assert.deepEqual(made.doc.board, doc.board);
  for (const p of allPins(made.doc, cat)) assert.ok(!screws.has(key(p.x, p.y)), p.id);
  assert.equal(errors(made.doc), 0);
});

test('a stripboard layout gets better too', () => {
  const start = toStrip(gen('555 blinker 2 Hz').doc, true, cat, { autoPlace, route }).doc,
    made = optimise(start, cat);
  assert.ok(made.improved);
  assert.ok(made.doc.board.strip);
  assert.ok(lvs(made.doc, cat).ok);
  assert.ok(errors(made.doc) <= errors(start));
  assert.ok(made.after.wire + made.after.jumpers < made.before.wire + made.before.jumpers);
});

test('parts that overlap at the start are pulled apart', () => {
  let doc = newDoc(30, 20);
  doc = addPart(addPart(doc, cat, 'res-quarter', 5, 5), cat, 'res-quarter', 5, 5);
  doc.nets = [{ name: 'A', pins: ['R1.2', 'R2.1'] }];
  const made = optimise(doc, cat, { effort: 0.3 }),
    [a, b] = made.doc.parts;
  assert.ok(!overlap(bodyRect(a, cat), bodyRect(b, cat)));
  assert.equal(errors(made.doc), 0);
});

test('nothing to do is said, not made up', () => {
  const made = optimise(newDoc(30, 20), cat);
  assert.equal(made.improved, false);
  assert.deepEqual(made.doc, newDoc(30, 20));
});

test('the board can be cut down to the layout', () => {
  const made = optimise(blinker(), cat, { effort: 0.3 }),
    small = trimBoard(made.doc, cat);
  assert.ok(small.board.cols * small.board.rows < made.doc.board.cols * made.doc.board.rows);
  assert.equal(errors(small), 0);
  assert.ok(lvs(small, cat).ok);
  assert.equal(layoutStats(small, cat).wire, made.after.wire);
  const drilled = cornerMounts(made.doc, cat).doc;
  assert.equal(trimBoard(drilled, cat), null);
});
