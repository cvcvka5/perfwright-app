import { endsAt } from '../src/core/copper.mjs';
import { cutList } from '../src/core/cutlist.mjs';
import { wirePaths } from '../src/core/wirepath.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lvs, drc } from '../src/core/checks.mjs';
import { addConductor, removeConductor, reroute } from '../src/core/copper.mjs';
import { newDoc, addPart, connect, withRoutes, removePart, renameNet } from '../src/core/doc.mjs';
import { route } from '../src/core/route.mjs';
import { cat } from './helpers.mjs';
import { parseProject } from '../src/core/project.mjs';
import { shrinkBoard } from '../src/core/optimise.mjs';
import { buildScene } from '../src/core/scene.mjs';

const two = () => {
  let d = newDoc(20, 12);
  d = addPart(d, cat, 'res-quarter', 2, 2, 0, '1k');
  d = addPart(d, cat, 'res-quarter', 2, 6, 0, '1k');
  return d;
}; // R1 pins (2,2)(6,2), R2 (2,6)(6,6)
test('wiring: a hand trace between two pins creates their net and satisfies LVS', () => {
  const d = addConductor(two(), cat, 'trace', [
    [2, 2],
    [2, 6],
  ]);
  assert.deepEqual(
    d.nets.map(n => n.pins.slice().sort()),
    [['R1.1', 'R2.1']],
  );
  assert.equal(d.routes.traces[0].cells.length, 5);
  assert.ok(d.routes.traces[0].manual);
  assert.equal(d.routes.traces[0].net, d.nets[0].name);
  assert.ok(lvs(d, cat).ok);
});
test('wiring: a jumper joining two different nets is kept and reported as a short', () => {
  let d = connect(two(), 'R1.1', 'R1.2');
  d = connect(d, 'R2.1', 'R2.2');
  d = addConductor(d, cat, 'wire', [
    [2, 2],
    [2, 6],
  ]);
  assert.equal(d.nets.length, 2);
  assert.equal(lvs(d, cat).shorts.length, 1);
  assert.ok(drc(d, cat).some(x => x.code === 'net-short'));
});
test('wiring: hand copper survives new connections, part removal and autoroute, and is not routed twice', () => {
  let d = addConductor(two(), cat, 'wire', [
    [2, 2],
    [2, 6],
  ]);
  d = connect(d, 'R1.2', 'R2.2');
  assert.equal(d.routes.wires.length, 1);
  const r = route(d, cat);
  assert.equal(r.failed.length, 0);
  const all = withRoutes(d, r.routes);
  assert.ok(lvs(all, cat).ok);
  assert.equal(r.routes.wires.filter(w => w.manual).length, 1);
  assert.equal(
    r.routes.traces.filter(x => !x.manual && x.net === all.nets[0].name).length +
      r.routes.wires.filter(x => !x.manual && x.net === all.nets[0].name).length,
    0,
  );
  assert.equal(removePart(all, 'R2').routes.wires.length, 1);
  assert.equal(removePart(all, 'R2').routes.traces.length, 0);
});
test('wiring: erase, off-board rejection, and unique net names', () => {
  let d = addConductor(two(), cat, 'trace', [
    [2, 2],
    [2, 6],
  ]);
  d = removeConductor(d, cat, 'trace', 0);
  assert.equal(d.routes.traces.length, 0);
  assert.equal(lvs(d, cat).opens.length, 1);
  assert.equal(
    addConductor(two(), cat, 'wire', [
      [2, 2],
      [99, 2],
    ]).routes.wires.length,
    0,
  );
  assert.equal(
    addConductor(two(), cat, 'wire', [
      [2, 2],
      [2, 2],
    ]).routes.wires.length,
    0,
  );
  let c = connect(two(), 'R1.1', 'R2.1');
  c.nets[0].name = 'N2';
  c = connect(c, 'R1.2', 'R2.2');
  assert.equal(new Set(c.nets.map(n => n.name)).size, 2);
  const m = renameNet(c, c.nets[1].name, 'N2');
  assert.equal(m.nets.length, 1);
  assert.equal(m.nets[0].pins.length, 4);
});

test('a jumper can be led round corners, and still connects only its ends', () => {
  const d = addConductor(
    newDoc(12, 12),
    cat,
    'wire',
    [
      [1, 1],
      [8, 1],
    ],
    [
      [1, 6],
      [8, 6],
    ],
  );
  assert.deepEqual(wirePaths(d, cat)[0], [
    [1, 1],
    [1, 6],
    [8, 6],
    [8, 1],
  ]);
  assert.equal(endsAt(d, cat, [1, 6]), false);
  assert.equal(endsAt(d, cat, [8, 1]), true);
  assert.ok(cutList(d, cat).wires[0].insulation > 35);
});

test('a jumper or trace pulled from the middle takes a new corner, and its ends stay', () => {
  let d = addConductor(newDoc(12, 12), cat, 'wire', [
    [1, 1],
    [8, 1],
  ]);
  d = reroute(d, cat, 'wire', 0, [4, 1], [4, 5]);
  assert.deepEqual(d.routes.wires[0].via, [[4, 5]]);
  assert.deepEqual(reroute(d, cat, 'wire', 0, [4, 5], [4, 1]).routes.wires[0].via, undefined);
  const t = reroute(
    addConductor(newDoc(12, 12), cat, 'trace', [
      [1, 1],
      [8, 1],
    ]),
    cat,
    'trace',
    0,
    [4, 1],
    [4, 3],
  );
  assert.deepEqual(t.routes.traces[0].cells[0], [1, 1]);
  assert.deepEqual(t.routes.traces[0].cells.at(-1), [8, 1]);
  assert.ok(t.routes.traces[0].cells.some(c => String(c) === '4,3'));
});

test('the corners of a jumper survive saving', () => {
  const d = newDoc();
  d.routes.wires = [{ net: '', a: [1, 1], b: [5, 5], via: [[5, 1]], manual: true }];
  assert.deepEqual(parseProject(JSON.stringify(d), cat).routes.wires, d.routes.wires);
});

test('fitting the board keeps the corners of a jumper on it', () => {
  const d = addPart(newDoc(30, 20), cat, 'res-quarter', 10, 10, 0, '1k');
  d.routes.wires = [
    {
      net: '',
      a: [10, 10],
      b: [14, 10],
      via: [
        [10, 2],
        [24, 2],
      ],
      manual: true,
    },
  ];
  const s = shrinkBoard(d, cat);
  assert.equal(parseProject(JSON.stringify(s), cat).routes.wires[0].via.length, 2);
  const [a, b] = s.routes.wires[0].via;
  assert.ok(a[0] >= 0 && a[1] >= 0 && b[0] < s.board.cols);
});

test('the 3D view leads a jumper round its corners', () => {
  const d = newDoc(20, 20);
  const bars = via => {
    d.routes.wires = [{ net: '', a: [2, 2], b: [8, 2], ...(via ? { via } : {}), manual: true }];
    const wire = buildScene(d, cat).nodes.find(n => n.name === 'W1');
    return Math.max(...wire.meshes.flatMap(m => m.positions.filter((_, i) => i % 3 === 2)));
  };
  assert.ok(
    bars([
      [2, 9],
      [8, 9],
    ]) > bars(),
  );
});

test('a conductor laid exactly over another is not added again', () => {
  let d = newDoc(20, 10);
  for (const ends of [
    [
      [2, 2],
      [8, 2],
    ],
    [
      [8, 2],
      [2, 2],
    ],
  ])
    for (const kind of ['trace', 'wire']) d = addConductor(d, cat, kind, ends);
  assert.equal(d.routes.traces.length, 1);
  assert.equal(d.routes.wires.length, 1);
});
