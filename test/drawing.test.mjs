import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc, PITCH } from '../src/core/doc.mjs';
import { svg } from '../src/core/draw.mjs';
import { generate } from '../src/core/recipes.mjs';
import { schematic, printSheet } from '../src/core/schematic.mjs';
import { cat, gen } from './helpers.mjs';

test('schematic: every part drawn once, net names shown, text escaped', () => {
  const d = gen('555 blinker 2 Hz').doc,
    out = schematic(d, cat);
  assert.equal((out.match(/data-ref=/g) || []).length, d.parts.length);
  assert.ok(out.includes('THR'));
  assert.ok(!schematic({ ...d, parts: [{ ...d.parts[0], value: '<x>' }] }, cat).includes('<x>'));
});
test('print sheet: true size in millimetres, both sides', () => {
  const d = gen('555 blinker 2 Hz').doc,
    out = printSheet(d, cat);
  assert.ok(out.includes(`width="${d.board.cols * PITCH + 20}mm"`));
  assert.equal((out.match(/<svg/g) || []).length, 3);
});
test('designator labels do not cover each other', () => {
  const g = generate('555 blinker 2 Hz', cat);
  const out = svg(g.doc, cat, { cell: 20 });
  const b = [
    ...out.matchAll(/class="lbl-ref"[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g),
  ].map(m => m.slice(1).map(Number));
  assert.equal(b.length, g.doc.parts.length);
  b.forEach((a, i) =>
    b
      .slice(i + 1)
      .forEach(c =>
        assert.ok(
          !(a[0] < c[0] + c[2] && c[0] < a[0] + a[2] && a[1] < c[1] + c[3] && c[1] < a[1] + a[3]),
          'labels overlap: ' + a + ' / ' + c,
        ),
      ),
  );
});
test('hole numbers count like the steps do, mirrored on the solder side, and stay out of the way', () => {
  const d = gen('555 blinker 2 Hz').doc,
    { cols, rows } = d.board;
  const numbers = (view, cell) => {
    const out = svg(d, cat, { view, cell, ruler: true }),
      marks = out.match(/<g class="ruler"[^>]*pointer-events="none"[^>]*>(.*?)<\/g>/)[1];
    return [...marks.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"[^>]*>(\d+)<\/text>/g)].map(m =>
      m.slice(1).map(Number),
    );
  };
  const top = numbers('top', 20),
    across = list => list.filter(([, y]) => y < 0),
    down = list => list.filter(([x]) => x < 0);
  assert.equal(across(top).length, cols);
  assert.equal(down(top).length, rows);
  assert.equal(across(top).find(n => n[2] === 0)[0], 10);
  assert.equal(across(numbers('bottom', 20)).find(n => n[2] === 0)[0], (cols - 0.5) * 20);
  assert.deepEqual(
    across(numbers('top', 8)).map(n => n[2]),
    [...Array(cols).keys()].filter(x => x % 5 === 0),
  );
  assert.ok(!svg(d, cat).includes('class="ruler"'), 'pictures to share stay as they were');
});

test('pin names are drawn on screen, and the solder side shows the parts faintly', () => {
  const d = addPart(newDoc(40, 40), cat, 'rpi-pico-2-w', 3, 3);
  assert.doesNotMatch(svg(d, cat, {}), /pin-names/);
  for (const view of ['top', 'bottom'])
    assert.match(svg(d, cat, { view, names: true, pick: true }), /pin-names[^]*>3V3</);
  assert.match(svg(d, cat, { view: 'bottom', pick: true }), /opacity="\.28"/);
  // a part on the other side of the board is always seen faintly through it; only the pick handles stay off prints
  assert.match(svg(d, cat, { view: 'bottom' }), /opacity="\.28"/);
  assert.doesNotMatch(svg(d, cat, { view: 'bottom' }), /data-ref=/);
});
