import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drc, lvs } from '../src/core/checks.mjs';
import { addConductor, segments } from '../src/core/copper.mjs';
import { addPart, allPins, newDoc, withRoutes } from '../src/core/doc.mjs';
import { svg } from '../src/core/draw.mjs';
import { guide } from '../src/core/guide.mjs';
import { cornerMounts, mountPlan, resized, toggleMount, underScrew, wireMeetsScrew } from '../src/core/mounts.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { parseProject } from '../src/core/project.mjs';
import { route } from '../src/core/route.mjs';
import { dropGrow, fits } from '../src/core/smart.mjs';
import { toStrip, toggleCut } from '../src/core/strip.mjs';
import { cat, gen } from './helpers.mjs';

const mounted = (doc, ...mounts) => ({ ...doc, board: { ...doc.board, mounts } });
const errors = doc => drc(doc, cat).filter(issue => issue.sev === 'error');

test('a hole can be added and removed, but not over a part, its pins, the edge or another hole', () => {
  const doc = addPart(newDoc(30, 20), cat, 'res-quarter', 10, 10, 0, '1k');
  const one = toggleMount(doc, cat, 5, 5).doc;
  assert.deepEqual(one.board.mounts, [[5, 5]]);
  assert.equal(doc.board.mounts, undefined);
  assert.equal(toggleMount(one, cat, 6, 5).doc.board.mounts, undefined); // anywhere on the screw head
  assert.match(toggleMount(doc, cat, 10, 11).error, /R1 is in the way/);
  assert.match(toggleMount(doc, cat, 12, 10).error, /R1 is in the way/); // the body, between the pins
  assert.match(toggleMount(doc, cat, 0, 5).error, /edge/);
  assert.match(toggleMount(one, cat, 7, 5).error, /too close/);
  const hand = addConductor(doc, cat, 'wire', [
    [3, 3],
    [3, 8],
  ]);
  assert.match(toggleMount(hand, cat, 4, 3).error, /by hand/);
});
test('the corners get a hole where there is room, and holes follow their edge when the size changes', () => {
  const doc = addPart(newDoc(30, 20), cat, 'res-quarter', 1, 1, 0, '1k'),
    r = cornerMounts(doc, cat);
  assert.equal(r.added, 3);
  assert.match(r.blocked.join(), /\(1,1\): R1/);
  assert.equal(cornerMounts(r.doc, cat).added, 0);
  assert.deepEqual(resized(r.doc.board, 40, 24).mounts, [
    [38, 1],
    [1, 22],
    [38, 22],
  ]);
  assert.equal(resized(newDoc(30, 20).board, 40, 24).mounts, undefined);
});
test('parts, copper and jumpers keep clear of the screws', () => {
  const base = gen('555 blinker 2 Hz').doc,
    doc = mounted(base, [1, 1], [base.board.cols - 2, 1], [15, 10]);
  const placed = autoPlace(doc, cat),
    { routes, failed } = route(placed, cat),
    done = withRoutes(placed, routes);
  assert.deepEqual(failed, []);
  assert.deepEqual(errors(done), []);
  assert.ok(lvs(done, cat).ok);
  assert.ok(allPins(done, cat).every(pin => !underScrew(done.board, pin.x, pin.y)));
  assert.ok(routes.traces.every(trace => trace.cells.every(cell => !underScrew(done.board, ...cell))));
  assert.ok(routes.wires.every(wire => !wireMeetsScrew(done.board, wire.a, wire.b)));
  assert.equal(fits(doc, cat, { ref: 'R9', id: 'res-quarter', x: 14, y: 11, rot: 0 }), false);
  const dropped = dropGrow(mounted(newDoc(30, 20), [5, 5]), cat, 'res-quarter', 5, 5, 0);
  assert.deepEqual(errors(dropped.doc), []);
});
test('on stripboard a hole breaks the strip, and the layout still works', () => {
  const small = { ...mounted(newDoc(20, 10), [8, 4]), board: { cols: 20, rows: 10, strip: true, mounts: [[8, 4]] } };
  assert.deepEqual(
    segments(small).filter(s => s.y === 4),
    [
      { y: 4, x0: 0, x1: 7 },
      { y: 4, x0: 9, x1: 19 },
    ],
  );
  assert.equal(toggleCut(small, cat, 9, 4), null);
  const { doc } = gen('555 blinker 2 Hz'),
    r = toStrip(cornerMounts(doc, cat).doc, true, cat, { autoPlace, route });
  assert.deepEqual(r.failed, []);
  assert.deepEqual(errors(r.doc), []);
  assert.ok(lvs(r.doc, cat).ok);
  assert.ok(r.doc.routes.wires.every(wire => !wireMeetsScrew(r.doc.board, wire.a, wire.b)));
});
test('the checks name what is in the way of a screw', () => {
  const doc = mounted(addPart(newDoc(30, 20), cat, 'res-quarter', 10, 10, 0, '1k'), [10, 10], [0, 0], [20, 10]);
  doc.routes = {
    traces: [
      {
        net: '',
        cells: [
          [20, 11],
          [20, 12],
        ],
      },
    ],
    wires: [{ net: '', a: [20, 5], b: [20, 15] }],
  };
  const codes = drc(doc, cat).map(issue => issue.code);
  for (const code of ['mount-blocked', 'mount-off-board', 'mount-copper', 'mount-wire'])
    assert.ok(codes.includes(code), code);
});
test('the guide drills first, and says how far apart the holes are', () => {
  const { doc } = cornerMounts(addPart(newDoc(30, 20), cat, 'res-quarter', 10, 10, 0, '1k'), cat),
    { steps } = guide(doc, cat);
  assert.equal(steps[1].phase, 'Mounting holes');
  assert.equal(steps[1].holes.length, 4);
  // 27 and 17 holes of 2.54 mm
  assert.match(
    steps[1].text,
    /From \(1,1\): \(28,1\) is 68\.6 mm right, \(1,18\) is 43\.2 mm down, \(28,18\) is 68\.6 mm right and 43\.2 mm down\./,
  );
  assert.equal(mountPlan(newDoc().board).distances, '');
  assert.equal(guide(newDoc(), cat).steps.length, 1);
  assert.equal(svg(doc, cat, { view: 'bottom' }).match(/class="mount"/g).length, 4);
});
test('project files: holes survive the round trip, old files stay as they were, junk is refused', () => {
  const { doc } = cornerMounts(newDoc(30, 20), cat);
  assert.deepEqual(parseProject(JSON.stringify(doc), cat), { ...doc, format: 1 });
  assert.equal('mounts' in parseProject(JSON.stringify(newDoc()), cat).board, false);
  for (const mounts of [[[1]], [['1', 2]], 'x', [[1e9, 2]]])
    assert.throws(() => parseProject(JSON.stringify({ ...doc, board: { ...doc.board, mounts } }), cat), /project/);
});
