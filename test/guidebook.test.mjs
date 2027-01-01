import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testPlan } from '../src/core/bench.mjs';
import { partList } from '../src/core/bom.mjs';
import { cutList } from '../src/core/cutlist.mjs';
import { addPart, newDoc, withRoutes } from '../src/core/doc.mjs';
import { guide, marksOf } from '../src/core/guide.mjs';
import { guidebook } from '../src/core/guidebook.mjs';
import { route } from '../src/core/route.mjs';
import { toStrip } from '../src/core/strip.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { cat, gen } from './helpers.mjs';

const blinker = () => {
  const { doc } = gen('555 blinker 2 Hz');
  return withRoutes(doc, route(doc, cat).routes);
};
test('equal parts share a line, another value gets its own', () => {
  let doc = newDoc(30, 20);
  for (const [y, value] of [
    [2, '330'],
    [5, '330'],
    [8, '1k'],
  ])
    doc = addPart(doc, cat, 'res-quarter', 3, y, 0, value);
  assert.deepEqual(
    partList(doc, cat).map(l => [l.value, l.refs.join()]),
    [
      ['330', 'R1,R2'],
      ['1k', 'R3'],
    ],
  );
});
test('what to point at: pin 1 of a part, both ends of a bridge, the pins of a net', () => {
  const doc = blinker(),
    { steps } = guide(doc, cat);
  const part = steps.find(s => s.ref);
  assert.match(marksOf(part, doc, cat).points[0].text, /^pin 1 \(\d+,\d+\)$/);
  const bridge = steps.find(s => s.cells);
  assert.deepEqual(marksOf(bridge, doc, cat).line, bridge.cells);
  const net = steps.find(s => s.pins);
  assert.deepEqual(
    marksOf(net, doc, cat)
      .points.map(p => p.text)
      .sort(),
    [...net.pins].sort(),
  );
  assert.deepEqual(marksOf(steps[0], doc, cat).points, []);
});
test('the page has every step, each picture refers to something that is there, and ids are unique', () => {
  const perf = blinker(),
    strip = toStrip(perf, true, cat, { autoPlace, route }).doc;
  for (const doc of [perf, strip]) {
    const steps = [...guide(doc, cat).steps, ...testPlan(doc, cat)],
      page = guidebook(doc, cat, steps, 'A <b> & "lamp"');
    assert.equal(page.match(/type="checkbox"/g).length, steps.length);
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, id] of page.matchAll(/(?:href="|url\()#([\w-]+)/g)) assert.ok(ids.includes(id), id);
    assert.ok(page.includes('A &lt;b&gt; &amp; '));
    assert.ok(!/NaN|undefined|Infinity|<b> &/.test(page));
  }
});

test('the wire table gives the lengths and labels of the steps', () => {
  const doc = blinker(),
    page = guidebook(doc, cat, guide(doc, cat).steps, 't'),
    { wires } = cutList(doc, cat);
  assert.ok(wires.length);
  for (const wire of wires)
    assert.match(page, new RegExp(`<td>${wire.label}</td>(?:(?!</tr>).)*<td>${wire.cut} mm</td>`, 's'));
});
