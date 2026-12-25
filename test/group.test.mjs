import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, withRoutes, pinHoles } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { drc, lvs, erc } from '../src/core/checks.mjs';
import { route } from '../src/core/route.mjs';
import { parseProject } from '../src/core/project.mjs';
import {
  extract,
  insertBlock,
  moveGroup,
  partsInside,
  removeGroup,
  turnGroup,
  lockGroup,
  alignGroup,
  spreadGroup,
} from '../src/core/group.mjs';
const blink = generate('555 blinker 2 Hz', cat).doc,
  all = blink.parts.map(p => p.ref);
const sound = d => {
  const r = route(d, cat),
    w = withRoutes(d, r.routes);
  assert.deepEqual(r.failed, []);
  assert.deepEqual(
    drc(w, cat).filter(x => x.sev === 'error'),
    [],
  );
  assert.ok(lvs(w, cat).ok);
  return w;
};

test('two copies of a circuit share supply and ground and nothing else', () => {
  const b = extract(blink, cat, all),
    one = insertBlock(newDoc(60, 40), cat, b, 0, 0),
    two = insertBlock(one.doc, cat, b, 0, 0);
  assert.equal(two.doc.parts.length, 18);
  assert.equal(new Set(two.doc.parts.map(p => p.ref)).size, 18);
  assert.equal(two.doc.nets.length, one.doc.nets.length * 2 - 2, two.doc.nets.map(n => n.name).join());
  assert.equal(
    two.doc.nets.find(n => n.name === 'GND').pins.length,
    blink.nets.find(n => n.name === 'GND').pins.length * 2,
  );
  sound(two.doc);
  assert.equal(erc(two.doc, cat).filter(x => x.sev === 'error').length, 0);
});
test('a block survives being saved and grows a board that is too small', () => {
  const b = parseProject(JSON.stringify(extract(blink, cat, all)), cat),
    r = insertBlock(newDoc(8, 8), cat, b, 0, 0);
  assert.ok(r.grown);
  assert.equal(r.refs.length, 9);
  sound(r.doc);
});
test('part of a circuit keeps only its inner nets and the rails', () => {
  const b = extract(blink, cat, ['R3', 'D1']);
  assert.deepEqual(b.nets.map(n => n.name).sort(), ['GND', 'LEDA']);
});
test('moving is all or nothing', () => {
  const xs = d => d.parts.map(p => [p.x, p.y]);
  const big = { ...blink, board: { ...blink.board, cols: 60, rows: 40 } },
    m = moveGroup(big, cat, all, 3, 2);
  assert.deepEqual(
    xs(m),
    xs(big).map(([x, y]) => [x + 3, y + 2]),
  );
  assert.equal(moveGroup(big, cat, all, -40, 0), null);
});
test('selecting by box and removing', () => {
  assert.equal(partsInside(blink, cat, [0, 0], [29, 19]).length, 9);
  assert.equal(removeGroup(blink, all).parts.length, 0);
  assert.equal(removeGroup(blink, all).nets.length, 0);
});

test('a selection turns as one piece and keeps its connections', () => {
  const big = { ...newDoc(60, 40), parts: [], nets: [] },
    d = insertBlock(big, cat, extract(blink, cat, all), 20, 10).doc,
    refs = d.parts.map(p => p.ref);
  const once = turnGroup(d, cat, refs);
  assert.deepEqual(once.nets, d.nets);
  assert.deepEqual(
    once.parts.map(p => p.rot),
    d.parts.map(p => ((p.rot || 0) + 1) % 4),
  );
  sound(once);
  let back = d;
  for (let i = 0; i < 4; i++) back = turnGroup(back, cat, refs);
  assert.deepEqual(
    back.parts.map(p => (p.rot || 0) % 4),
    d.parts.map(p => (p.rot || 0) % 4),
  );
  assert.equal(turnGroup(newDoc(10, 10), cat, ['R1']), null);
});

test('several parts are locked together, and freed when all of them already are', () => {
  const one = lockGroup(blink, [all[0]]),
    both = lockGroup(one, all.slice(0, 2));
  assert.deepEqual(
    both.parts.slice(0, 3).map(p => !!p.fixed),
    [true, true, false],
  );
  assert.deepEqual(
    lockGroup(both, all.slice(0, 2))
      .parts.slice(0, 2)
      .map(p => !!p.fixed),
    [false, false],
  );
});

test('parts line up on the leftmost or topmost, or not at all', () => {
  const d = newDoc(30, 20);
  d.parts.push({ ref: 'U1', id: 'ne555', x: 2, y: 2, rot: 0 }, { ref: 'U2', id: 'ne555', x: 12, y: 9, rot: 0 });
  assert.deepEqual(
    alignGroup(d, cat, ['U1', 'U2'], 'x').parts.map(p => [p.x, p.y]),
    [
      [2, 2],
      [2, 9],
    ],
  );
  assert.deepEqual(
    alignGroup(d, cat, ['U1', 'U2'], 'y').parts.map(p => [p.x, p.y]),
    [
      [2, 2],
      [12, 2],
    ],
  );
  d.parts[1].y = 2;
  assert.equal(alignGroup(d, cat, ['U1', 'U2'], 'x'), null);
});

test('turned parts line up by their pins, not by where pin 1 is', () => {
  const d = newDoc(30, 20);
  d.parts.push({ ref: 'U1', id: 'ne555', x: 2, y: 2, rot: 0 }, { ref: 'U2', id: 'ne555', x: 18, y: 14, rot: 2 });
  const left = alignGroup(d, cat, ['U1', 'U2'], 'x'),
    edge = ref =>
      Math.min(
        ...pinHoles(
          left.parts.find(p => p.ref === ref),
          cat,
        ).map(h => h.x),
      );
  assert.equal(edge('U1'), 2);
  assert.equal(edge('U2'), 2);
});

test('three parts are spaced evenly between the outer two', () => {
  const d = newDoc(40, 20);
  for (const [ref, x] of [
    ['U1', 2],
    ['U2', 7],
    ['U3', 30],
  ])
    d.parts.push({ ref, id: 'ne555', x, y: 2, rot: 0 });
  const out = spreadGroup(d, cat, ['U1', 'U2', 'U3'], 'x');
  assert.deepEqual(
    out.parts.map(p => p.x),
    [2, 16, 30],
  );
  assert.equal(spreadGroup(d, cat, ['U1', 'U2'], 'x'), null);
});
