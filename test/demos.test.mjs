import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMOS, sentenceDemo } from '../src/core/demos.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { boardOf } from '../src/core/boards.mjs';
import { compile } from '../src/core/compile.mjs';
import { readFileSync } from 'node:fs';
import { cat } from './helpers.mjs';

for (const [text] of DEMOS.filter(([v]) => !v.startsWith('__')))
  test(`the "${text}" demo is wired without errors`, () => {
    const d = sentenceDemo(text, cat),
      found = [...drc(d, cat), ...erc(d, cat)],
      errors = found.filter(f => f.sev === 'error');
    assert.equal(lvs(d, cat).ok, true);
    assert.deepEqual(errors, []);
    const board = d.parts.map(p => boardOf(p.id)).find(Boolean);
    if (!board) return;
    // a demo with a board on it must not greet the reader with a warning
    assert.deepEqual(found, []);
    assert.ok(d.sketch, 'a board comes with a program');
    if (!['micropython', 'python'].includes(board.language)) compile(d.sketch);
  });

test('every icon named by a demo exists and is carried by the page', () => {
  const page = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  for (const [, , icon] of DEMOS) assert.ok(page.includes(`"${icon}":`), icon);
});
