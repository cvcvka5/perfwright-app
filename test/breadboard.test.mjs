import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addConductor } from '../src/core/copper.mjs';
import { addPart, allPins, bodyRect, netMap, newDoc, pinHoles, toggleFixed, withRoutes } from '../src/core/doc.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { route } from '../src/core/route.mjs';
import { toBread, fromBread } from '../src/core/breadmove.mjs';
import { groupOf, holeExists, holeName } from '../src/core/breadboard.mjs';
import { cornerMounts, resized, toggleMount } from '../src/core/mounts.mjs';
import { dropGrow } from '../src/core/smart.mjs';
import { insertBlock, extract } from '../src/core/group.mjs';
import { guide, marksOf, spoken } from '../src/core/guide.mjs';
import { testPlan } from '../src/core/bench.mjs';
import { progress } from '../src/core/flow.mjs';
import { parseProject } from '../src/core/project.mjs';
import { svg } from '../src/core/draw.mjs';
import { optimise } from '../src/core/optimise.mjs';
import { circuits } from '../scripts/layout-set.mjs';
import { cat, gen, read } from './helpers.mjs';

const bread = () => ({ ...newDoc(30, 18), board: { cols: 30, rows: 18, maxH: 0, bread: true } });
const errors = d => [...drc(d, cat), ...erc(d, cat)].filter(x => x.sev === 'error');
const codes = d => drc(d, cat).map(x => x.code);
const blinker = () => toBread(gen('555 blinker 2 Hz').doc, cat).doc;
const circuit = d => ({ parts: d.parts.map(p => [p.ref, p.id, p.value || '']), nets: d.nets });

test('five holes of a column are joined, the gap is not, and a rail runs the whole length', () => {
  assert.equal(groupOf(4, 3), groupOf(4, 7));
  assert.equal(groupOf(4, 10), groupOf(4, 14));
  assert.notEqual(groupOf(4, 7), groupOf(4, 10));
  assert.notEqual(groupOf(4, 3), groupOf(5, 3));
  assert.equal(groupOf(0, 1), groupOf(29, 1));
  assert.notEqual(groupOf(0, 0), groupOf(0, 1));
  for (const y of [2, 8, 9, 15]) assert.ok(!holeExists(bread().board, 3, y), String(y));
  assert.equal(holeName(0, 3), 'a1');
  assert.equal(holeName(11, 14), 'j12');
  assert.equal(holeName(4, 1), '- rail 5');
  assert.equal(holeName(4, 16), 'lower + rail 5');
});

test('the checks follow the copper of the breadboard', () => {
  let doc = addPart(addPart(bread(), cat, 'res-quarter', 2, 4), cat, 'res-quarter', 6, 5);
  doc.nets = [{ name: 'A', pins: ['R1.2', 'R2.1'] }];
  assert.deepEqual([pinHoles(doc.parts[0], cat)[1].x, pinHoles(doc.parts[1], cat)[0].x], [6, 6]);
  assert.ok(lvs(doc, cat).ok, 'same column, same half');
  assert.equal(errors(doc).length, 0);
  doc.parts[1].y = 11;
  assert.equal(lvs(doc, cat).opens.length, 1, 'the gap keeps them apart');
  doc.parts[1].y = 5;
  doc.nets = [];
  assert.ok(codes(doc).includes('bread-short'));
});

test('a leg or a jumper where there is no hole, or in a taken one, is an error', () => {
  const doc = addPart(bread(), cat, 'res-quarter', 2, 8);
  assert.ok(codes(doc).includes('no-hole'));
  const ok = addPart(bread(), cat, 'res-quarter', 2, 4);
  const jumper = (a, b) => withRoutes(ok, { traces: [], wires: [{ net: '', a, b, manual: true }] });
  assert.ok(codes(jumper([2, 4], [10, 4])).includes('hole-taken'));
  assert.ok(codes(jumper([10, 8], [12, 4])).includes('no-hole'));
  assert.ok(codes(jumper([4, 4], [12, 4])).includes('wire-under-part'));
  const trace = withRoutes(ok, {
    traces: [
      {
        net: '',
        cells: [
          [12, 4],
          [13, 4],
        ],
        manual: true,
      },
    ],
    wires: [],
  });
  assert.ok(codes(trace).includes('solder-on-breadboard'));
});

test('every recipe builds on a breadboard, or says which part cannot go on one', () => {
  for (const { say, doc } of circuits(cat)) {
    const made = toBread(doc, cat);
    if (made.error) {
      assert.ok(made.refs.length && made.error.includes(made.refs[0]), `${say}: ${made.error}`);
      continue;
    }
    assert.deepEqual(made.failed, [], say);
    assert.ok(lvs(made.doc, cat).ok, say);
    assert.deepEqual(errors(made.doc), [], say);
    assert.deepEqual(
      codes(made.doc).filter(c => /wire-under-part|hole|bread/.test(c)),
      [],
      say,
    );
    assert.equal(made.doc.routes.traces.length, 0, say);
    assert.deepEqual(circuit(made.doc), circuit(doc), say);
  }
});

test('a part whose pins would short is named', () => {
  const doc = addPart(newDoc(40, 24), cat, 'hdr-2x5', 4, 4),
    made = toBread(doc, cat);
  assert.match(made.error, /J1/);
  assert.match(made.error, /breadboard/);
  assert.deepEqual(made.refs, ['J1']);
});

test('the examples move to a breadboard and back with their parts and nets', () => {
  for (const name of ['555-blinker', '5-volt-supply', 'traffic-light', 'distance-sensor', 'weather-pico']) {
    const doc = parseProject(String(read(`examples/${name}.json`)), cat),
      there = toBread(doc, cat);
    assert.ok(there.doc, `${name}: ${there.error}`);
    assert.ok(lvs(there.doc, cat).ok, name);
    const back = fromBread(there.doc, cat);
    assert.ok(!back.doc.board.bread);
    assert.ok(lvs(back.doc, cat).ok, name);
    assert.deepEqual(errors(back.doc), [], name);
    assert.deepEqual(circuit(back.doc), circuit(doc), name);
  }
});

test('power and ground go by the rails', () => {
  const doc = blinker(),
    rows = doc.routes.wires.flatMap(w => [w.a[1], w.b[1]]);
  assert.ok(rows.includes(0), 'the + rail');
  assert.ok(rows.includes(1), 'the - rail');
});

test('a jumper laid by hand joins the nets it reaches, and is kept', () => {
  let doc = addPart(addPart(bread(), cat, 'res-quarter', 2, 4), cat, 'res-quarter', 12, 4);
  doc = addConductor(doc, cat, 'wire', [
    [6, 6],
    [12, 6],
  ]);
  assert.deepEqual(doc.nets, [{ name: 'N1', pins: ['R1.2', 'R2.1'] }]);
  assert.ok(lvs(doc, cat).ok);
  assert.deepEqual(route(doc, cat).routes.wires, doc.routes.wires);
});

test('Auto-place leaves kept parts where they are', () => {
  const doc = toggleFixed(blinker(), 'U1'),
    placed = autoPlace(doc, cat),
    u = d => d.parts.find(p => p.ref === 'U1');
  assert.deepEqual(u(placed), u(doc));
  const routed = withRoutes(placed, route(placed, cat).routes);
  assert.ok(lvs(routed, cat).ok);
  assert.deepEqual(errors(routed), []);
});

test('a dropped part finds holes of its own, and the breadboard grows only to the long one', () => {
  let doc = bread();
  const refs = [];
  for (let i = 0; i < 20; i++) {
    const r = dropGrow(doc, cat, 'ne555', 1 + 4 * i, 7, 0, { auto: false });
    if (r.error) break;
    doc = r.doc;
    refs.push(r.ref);
  }
  assert.equal(doc.board.cols, 63);
  assert.equal(doc.board.rows, 18);
  const groups = allPins(doc, cat).map(p => groupOf(p.x, p.y));
  assert.equal(new Set(groups).size, groups.length);
  assert.ok(!groups.includes(null));
  const block = extract(doc, cat, refs);
  assert.equal(insertBlock(doc, cat, block, 1, 1), null, 'no room, and no endless search');
});

test('dropping with Auto wires the part up', () => {
  const r = dropGrow(bread(), cat, 'led-5mm', 5, 4, 0, {});
  assert.ok(!r.error);
  assert.deepEqual(r.failed, []);
  assert.ok(lvs(r.doc, cat).ok);
  assert.deepEqual(errors(r.doc), []);
});

test('a breadboard comes in two sizes and is not drilled', () => {
  const { board } = bread();
  assert.deepEqual(resized(board, 45, 30), { ...board, cols: 63 });
  assert.deepEqual(resized({ ...board, cols: 63 }, 12, 6), board);
  assert.match(toggleMount(bread(), cat, 3, 4).error, /breadboard/);
  assert.equal(cornerMounts(bread(), cat).added, 0);
});

test('the build guide has no solder in it and names holes as printed on the board', () => {
  const doc = blinker(),
    { steps } = guide(doc, cat),
    all = [...steps, ...testPlan(doc, cat, null)];
  assert.equal(steps.filter(s => s.ref).length, doc.parts.length);
  assert.equal(steps.filter(s => s.phase === 'Jumper wires').length, doc.routes.wires.length);
  for (const s of all) {
    assert.doesNotMatch(s.text + (s.tip || ''), /solder|flux|flip the board/i, s.text);
    assert.equal(s.side, 'parts', s.text);
  }
  const first = steps.find(s => s.ref),
    pin = pinHoles(
      doc.parts.find(p => p.ref === first.ref),
      cat,
    )[0];
  assert.ok(first.text.includes(holeName(pin.x, pin.y)), first.text);
  assert.equal(marksOf(first, doc, cat).points[0].text, `pin 1 ${holeName(pin.x, pin.y)}`);
  assert.ok(spoken(first).length);
  const stage = progress(doc, cat).find(s => s.key === 'build');
  assert.equal(stage.label, 'Plug in');
});

test('a project file keeps the breadboard, and refuses one that does not exist', () => {
  const doc = blinker(),
    again = parseProject(JSON.stringify(doc), cat);
  assert.equal(again.board.bread, true);
  assert.deepEqual(again.routes.wires, doc.routes.wires);
  const bad = board => () => parseProject(JSON.stringify({ ...doc, board }), cat);
  assert.throws(bad({ cols: 40, rows: 18, bread: true }), /breadboard/);
  assert.throws(bad({ cols: 30, rows: 24, bread: true }), /breadboard/);
  assert.throws(bad({ cols: 30, rows: 18, bread: true, strip: true }), /breadboard/);
  const old = parseProject(String(read('examples/555-blinker.json')), cat);
  assert.ok(!('bread' in old.board));
});

test('the board is drawn as a breadboard, with every hole there is', () => {
  const doc = blinker(),
    picture = svg(doc, cat, { cell: 18, ruler: true });
  assert.doesNotMatch(picture, /id="pad"/);
  assert.match(picture, /class="breadboard"/);
  assert.match(picture, />a</);
  assert.match(picture, />j</);
  assert.ok(netMap(doc).size && doc.parts.every(p => bodyRect(p, cat)));
});

test('the layout optimiser leaves a breadboard alone', () => {
  const doc = blinker(),
    made = optimise(doc, cat);
  assert.equal(made.improved, false);
  assert.deepEqual(made.doc, doc);
});
