// Board dimensions a project sets for itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIMS, boardSize, dimsOf, setDim } from '../src/core/dims.mjs';
import { addPart, bodyRect, newDoc, pinHoles } from '../src/core/doc.mjs';
import { setMeasured, useParts } from '../src/core/measured.mjs';
import { parseProject } from '../src/core/project.mjs';
import { buildScene } from '../src/core/scene.mjs';
import { cat, gen } from './helpers.mjs';
import { drc } from '../src/core/checks.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { route } from '../src/core/route.mjs';
import { toStrip } from '../src/core/strip.mjs';

const doc = () => addPart(newDoc(30, 20), cat, 'pot-panel', 5, 5);
const size = d => {
  useParts(cat, d);
  const r = bodyRect(d.parts[0], cat);
  return [r.x1 - r.x0, r.y1 - r.y0];
};

test('the usual board is 2.54 mm between holes, half that to the edge and 1.6 mm thick', () => {
  assert.deepEqual(dimsOf(newDoc().board), { pitch: 2.54, border: 1.27, thickness: 1.6 });
  assert.deepEqual(boardSize(newDoc(30, 20).board), [76.2, 50.8]);
  assert.deepEqual(
    DIMS.map(d => d.key),
    ['pitch', 'border', 'thickness'],
  );
});

test('a part keeps its size in mm, so wider holes mean it covers fewer of them', () => {
  const d = doc(),
    [w, h] = size(d),
    [w2, h2] = size(setDim(d, 'pitch', 5.08));
  assert.ok(Math.abs(w2 - w / 2) < 1e-9 && Math.abs(h2 - h / 2) < 1e-9);
  assert.deepEqual(size(d), [w, h]);
});

test('pins stay in their holes when the spacing changes', () => {
  const d = doc(),
    wide = setDim(d, 'pitch', 5);
  useParts(cat, wide);
  const at = pinHoles(wide.parts[0], cat);
  useParts(cat, d);
  assert.deepEqual(at, pinHoles(d.parts[0], cat));
});

test('your own measurement is in mm on any spacing', () => {
  const d = setDim(doc(), 'pitch', 5),
    sized = setMeasured(d, cat, 'pot-panel', { width: 20, length: 30, height: 10 });
  const [w, h] = size(sized);
  assert.ok(Math.abs(w * 5 - 20) < 1e-9 && Math.abs(h * 5 - 30) < 1e-9);
});

test('a value out of range is refused and the usual value is not stored', () => {
  assert.throws(() => setDim(doc(), 'pitch', 0.2), /between 1 and 10 mm/);
  assert.throws(() => setDim(doc(), 'thickness', Number.NaN), /between/);
  assert.equal(setDim(setDim(doc(), 'pitch', 2), 'pitch', 2.54).board.pitch, undefined);
});

test('the dimensions are saved with the project and reach the 3D view', () => {
  let d = setDim(setDim(setDim(doc(), 'pitch', 2), 'border', 4), 'thickness', 3);
  const back = parseProject(JSON.stringify(d), cat);
  assert.deepEqual(dimsOf(back.board), { pitch: 2, border: 4, thickness: 3 });
  useParts(cat, back);
  assert.equal(buildScene(back, cat).centre[1], -1.5);
  useParts(cat, newDoc());
});

test('a breadboard keeps its own spacing', () => {
  assert.equal(dimsOf({ cols: 63, rows: 14, bread: true, pitch: 5 }).pitch, 2.54);
});

test('a wider edge leaves room for a body that would otherwise stick out', () => {
  const d = addPart(newDoc(20, 10), cat, 'cap-elec-16', 0, 3),
    over = x => drc(x, cat).some(f => f.code === 'body-overhang');
  useParts(cat, d);
  assert.ok(over(d));
  assert.ok(!over(setDim(d, 'border', 15)));
  useParts(cat, newDoc());
});

test('a stripboard layout keeps every body on the board', () => {
  for (const text of ['555 blinker 2 Hz', '3.7v regulator', 'nano 4 leds shift register']) {
    const d = toStrip(gen(text).doc, true, cat, { autoPlace, route }).doc,
      out = drc(d, cat).filter(f => f.code === 'body-overhang');
    assert.deepEqual(out, [], text);
  }
});
