// Parts on the solder side: the same holes seen from the other side, mirrored on the component side's grid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCatalog, newDoc, addPart, bodyRect, connect, pinHoles, PITCH } from '../src/core/doc.mjs';
import { drc } from '../src/core/checks.mjs';
import { parseProject } from '../src/core/project.mjs';
import { svg } from '../src/core/draw.mjs';
import { guide } from '../src/core/guide.mjs';
import { fits, snap, settle, drop, follow } from '../src/core/smart.mjs';
import { partNode, buildScene } from '../src/core/scene.mjs';
import { catalog, projectText } from '../src/node/project.mjs';

const cat = makeCatalog(JSON.parse(fs.readFileSync(new URL('../src/catalog/catalog.json', import.meta.url), 'utf8')));

test('project file: side survives saving, and only "bottom" is accepted', () => {
  const d = addPart(newDoc(20, 12), cat, 'hdr-1x2', 5, 5, 0, undefined, 'bottom'),
    back = parseProject(JSON.stringify(d), cat);
  assert.equal(back.parts[0].side, 'bottom');
  assert.deepEqual(back, { ...d, format: 1 });
  assert.equal(JSON.parse(projectText({ cat: catalog(), doc: back, name: 'b' })).parts[0].side, 'bottom');
  for (const side of ['top', 'Bottom', 1, true, null])
    assert.equal(
      parseProject(JSON.stringify({ ...d, parts: [{ ...d.parts[0], side }] }), cat).parts[0].side,
      undefined,
      String(side),
    );
});

test('pinHoles and bodyRect mirror a bottom part in x, at every turn', () => {
  for (const rot of [0, 1, 2, 3]) {
    const top = { ref: 'U1', id: 'ne555', x: 10, y: 10, rot },
      bottom = { ...top, side: 'bottom' };
    assert.deepEqual(
      pinHoles(bottom, cat).map(h => [h.x, h.y]),
      pinHoles(top, cat).map(h => [2 * top.x - h.x, h.y]),
      'pins at turn ' + rot,
    );
    const [a, b] = [bodyRect(top, cat), bodyRect(bottom, cat)];
    for (const [got, want] of [
      [b.x0, 2 * top.x - a.x1],
      [b.x1, 2 * top.x - a.x0],
      [b.y0, a.y0],
      [b.y1, a.y1],
    ])
      assert.ok(Math.abs(got - want) < 1e-9, `body at turn ${rot}: ${got} is not ${want}`);
  }
});

test('DRC: bodies clash only on the same side, pins still clash in one hole', () => {
  const codes = d => drc(d, cat).map(x => x.code);
  // the two bodies overlap in the middle, but their pins are in different holes
  const apart = addPart(addPart(newDoc(30, 20), cat, 'ne555', 10, 10), cat, 'ne555', 11, 10, 0, undefined, 'bottom');
  assert.ok(!codes(apart).includes('body-overlap'), codes(apart).join());
  const sameTop = addPart(addPart(newDoc(30, 20), cat, 'ne555', 10, 10), cat, 'ne555', 11, 10);
  assert.ok(codes(sameTop).includes('body-overlap'));
  const sameBottom = addPart(
    addPart(newDoc(30, 20), cat, 'ne555', 10, 10, 0, undefined, 'bottom'),
    cat,
    'ne555',
    11,
    10,
    0,
    undefined,
    'bottom',
  );
  assert.ok(codes(sameBottom).includes('body-overlap'));
  // two pins in one hole, one on each side
  const shared = addPart(addPart(newDoc(20, 12), cat, 'hdr-1x2', 5, 5), cat, 'hdr-1x2', 6, 5, 0, undefined, 'bottom'),
    holes = drc(shared, cat).filter(x => x.code === 'shared-hole');
  assert.equal(holes.length, 2);
  assert.ok(holes.every(x => /use the same hole/.test(x.msg)));
});

test('DRC: a warm part does not warn about a sensor on the other side', () => {
  const warns = side => {
    let d = addPart(newDoc(30, 12), cat, '7805', 1, 3);
    d = addPart(d, cat, 'lm35', 6, 3, 0, undefined, side);
    return drc(d, cat).filter(x => x.code === 'hot-neighbour').length;
  };
  assert.equal(warns('bottom'), 0);
  assert.equal(warns(), 1);
});

test('2D: the side in view is solid, the other side faint and mirrored, and both keep their pins', () => {
  // a header on the solder side: pin 2 is at x - 1, the mirror of the component-side x + 1
  const only = addPart(newDoc(40, 30), cat, 'hdr-1x2', 20, 10, 0, undefined, 'bottom'),
    faint = out => (out.match(/opacity="\.28"/g) || []).length;
  const top = svg(only, cat, { view: 'top', cell: 20, pick: true }),
    bottom = svg(only, cat, { view: 'bottom', cell: 20, pick: true });
  assert.equal(faint(top), 1);
  assert.match(top, /scale\(-1 1\)/);
  assert.match(top, /data-ref="J1"/); // the hit box is there to pick the part by
  assert.match(top, /<circle data-pin="J1\.2" cx="390"/); // hole 19 on the component-side grid
  assert.equal(faint(bottom), 0);
  assert.doesNotMatch(bottom, /scale\(-1 1\)/);
  assert.match(bottom, /<circle data-pin="J1\.2" cx="410"/); // the same hole on the mirrored screen
  assert.match(bottom, /fill="#fff3c4"/); // its pins are solid and readable
  // the other way round: a component-side part is faint in the solder-side view
  const twin = addPart(newDoc(40, 30), cat, 'hdr-1x2', 20, 10);
  assert.equal(faint(svg(twin, cat, { view: 'top', cell: 20, pick: true })), 0);
  assert.equal(faint(svg(twin, cat, { view: 'bottom', cell: 20, pick: true })), 1);
  // pins and hit boxes are not kept out of a plain drawing
  const plain = svg(only, cat, { view: 'top', cell: 20 });
  assert.equal(faint(plain), 1);
  assert.doesNotMatch(plain, /data-ref=/);
});

test('guide: a bottom part is inserted from the solder side, with component-side hole numbers', () => {
  const d = addPart(newDoc(20, 12), cat, 'ne555', 8, 4, 0, undefined, 'bottom'),
    step = guide(d, cat).steps.find(s => s.ref === 'U1'),
    holes = pinHoles(d.parts[0], cat);
  assert.equal(step.side, 'solder');
  assert.match(step.text, /from the solder side/);
  assert.ok(step.text.includes(`at hole (${holes[0].x},${holes[0].y})`));
  assert.ok(step.key.endsWith(',bottom'));
  const twin = addPart(newDoc(20, 12), cat, 'ne555', 8, 4),
    up = guide(twin, cat).steps.find(s => s.ref === 'U1');
  assert.equal(up.side, 'parts');
  assert.match(up.text, /from the top/);
  assert.notEqual(up.key, step.key);
});

test('drop and settle put a part on the side asked for, and only the same side gets in its way', () => {
  const r = drop(newDoc(40, 30), cat, 'hdr-1x2', 5, 5, 0, { auto: false, side: 'bottom' });
  assert.equal(r.doc.parts[0].side, 'bottom');
  assert.deepEqual(
    pinHoles(r.doc.parts[0], cat).map(h => h.x),
    [5, 4],
  );
  // a spot under a card on the component side is free for a part on the solder side
  const top = addPart(newDoc(40, 30), cat, 'rpi-pico-2-w', 2, 2);
  const at = snap(top, cat, 'hdr-1x2', 4, 4, 0, '?', undefined, true, 'bottom');
  assert.deepEqual([at.x, at.y, at.side], [4, 4, 'bottom']);
  const same = snap(top, cat, 'hdr-1x2', 4, 4, 0, '?', undefined, true);
  assert.ok(same.x !== 4 || same.y !== 4, 'the same side has to move');
  const under = { ref: 'J9', id: 'hdr-1x2', x: 4, y: 4, rot: 0 };
  assert.ok(fits(top, cat, { ...under, side: 'bottom' }), 'the card on top is not in the way');
  assert.ok(!fits(top, cat, under), 'the same side has to make room');
  // and it stays where it was dropped, not sent away by the card above it
  const placed = drop(addPart(newDoc(40, 30), cat, 'ne555', 10, 10), cat, 'ne555', 11, 10, 0, {
    auto: false,
    aimed: true,
    join: false,
    side: 'bottom',
  });
  assert.equal(placed.doc.parts.at(-1).side, 'bottom');
  assert.deepEqual([placed.doc.parts.at(-1).x, placed.doc.parts.at(-1).y], [11, 10]);
  const there = settle(top, cat, 'hdr-1x2', 4, 4, 0, '?', true, 'bottom');
  assert.deepEqual([there.x, there.y, there.side], [4, 4, 'bottom']);
});

test('a part moved to the other side takes the wires on its pins along', () => {
  let d = addPart(addPart(newDoc(30, 20), cat, 'hdr-1x2', 5, 5), cat, 'hdr-1x2', 10, 5);
  d = connect(d, 'J1.2', 'J2.1');
  d.routes.wires = [{ net: 'N1', a: [6, 5], b: [10, 5], manual: true }];
  const flipped = { ...d, parts: d.parts.map(p => (p.ref === 'J1' ? { ...p, side: 'bottom' } : p)) },
    after = follow(d, flipped, cat, { auto: false });
  assert.deepEqual(after.routes.wires[0].a, [4, 5]); // pin 2 mirrored from (6, 5) to (4, 5)
  assert.deepEqual(after.routes.wires[0].b, [10, 5]);
});

const points = node =>
  node.meshes.flatMap(m =>
    Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions.slice(3 * i, 3 * i + 3)),
  );
const range = (list, axis) => {
  let lo = Infinity,
    hi = -Infinity;
  for (const p of list) {
    if (p[axis] < lo) lo = p[axis];
    if (p[axis] > hi) hi = p[axis];
  }
  return [lo, hi];
};
// every triangle turns anticlockwise seen from the side its normals point to
function checkMesh(mesh, what) {
  const { positions: p, normals: n, indices } = mesh;
  assert.equal(p.length, n.length, what);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => p.slice(3 * indices[i + k], 3 * indices[i + k] + 3));
    const u = b.map((v, k) => v - a[k]),
      v = c.map((x, k) => x - a[k]);
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const mean = [0, 1, 2].map(k => indices.slice(i, i + 3).reduce((s, j) => s + n[3 * j + k], 0));
    const dot = face.reduce((s, f, k) => s + f * mean[k], 0);
    assert.ok(Math.hypot(...face) < 1e-9 || dot > 0, `${what}: triangle ${i / 3} faces inward`);
  }
}

test('3D: a bottom part hangs under the board, keeps its mirrored footprint, and its faces face outwards', () => {
  const part = { ref: 'U1', id: 'ne555', x: 10, y: 10, rot: 0, side: 'bottom' },
    got = partNode(part, cat),
    top = partNode({ ...part, side: undefined }, cat),
    solid = node => node.meshes.filter(m => m.role === 'body'),
    box = bodyRect(part, cat),
    [x0, x1] = range(points({ meshes: solid(got) }), 0),
    [y0, y1] = range(points({ meshes: solid(got) }), 1),
    [ty0, ty1] = range(points({ meshes: solid(top) }), 1);
  assert.ok(Math.abs(x0 - box.x0 * PITCH) < 1e-6, `x0 ${x0} is not ${box.x0 * PITCH}`);
  assert.ok(Math.abs(x1 - box.x1 * PITCH) < 1e-6, `x1 ${x1} is not ${box.x1 * PITCH}`);
  assert.ok(y1 < 0, `the body is above the board: ${y0}..${y1}`);
  assert.ok(y0 < y1 - 1, 'the body is a solid, not a line');
  assert.ok(ty0 >= -1e-9 && ty1 > 0, `the component side part moved: ${ty0}..${ty1}`);
  for (const mesh of got.meshes) checkMesh(mesh, 'bottom part');
  const scene = buildScene({ ...newDoc(30, 20), parts: [part] }, cat);
  assert.ok(scene.nodes.some(n => n.name === 'U1' && range(points(n), 1)[0] < 0));
});
