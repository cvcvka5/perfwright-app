// Automatic layouts keep every body on the board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMOS, sentenceDemo, autoPlace, fitBoard } from '../src/core/index.mjs';
import { stickingOut } from '../src/core/layout.mjs';
import { cat } from './helpers.mjs';

for (const [name] of DEMOS.filter(([n]) => !n.startsWith('__')))
  test(`${name}: auto-place and the smallest board keep every part on the board`, () => {
    const doc = sentenceDemo(name, cat);
    assert.equal(stickingOut(autoPlace(doc, cat), cat), 0);
    const found = fitBoard(doc, cat).at(-1);
    assert.ok(found.doc, 'some board holds it');
    assert.equal(stickingOut(found.doc, cat), 0);
  });
