import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PITCH } from '../src/core/doc.mjs';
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
