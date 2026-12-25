import test from 'node:test';
import assert from 'node:assert/strict';
import { datasheet, writePdf, sentenceDemo, parseProject } from '../src/core/index.mjs';
import { cat } from './helpers.mjs';

const doc = sentenceDemo('555 blinker 2 Hz', cat);
const info = { name: 'Blinker <1>', author: 'A', version: '2', date: '2026-01-01' };

test('the datasheet has a cover, parts, schematic, both sides and the steps, on light paper', () => {
  const pages = datasheet(doc, cat, info);
  assert.ok(pages.length >= 7);
  assert.match(pages[0], /Blinker &lt;1&gt;/);
  assert.ok(pages.every(p => p.includes('github.com/cvcvka5/perfwright-app')));
  assert.doesNotMatch(pages.join(''), /#17503a|#0f1620/);
});
test('true size keeps millimetres and adds a ruler', () =>
  assert.ok(datasheet(doc, cat, info, { real: true }).some(p => p.includes('50 mm.'))));
test('a PDF holds one page for each picture', () => {
  const page = {
    jpeg: new Uint8Array([255, 216, 255, 217]),
    width: 1,
    height: 1,
    link: { url: 'https://x', box: [1, 2, 3, 4] },
  };
  const out = new TextDecoder('latin1').decode(writePdf([page, page]));
  assert.match(out, /^%PDF-1\.4/);
  assert.match(out, /\/Count 2/);
  assert.match(out, /%%EOF\n$/);
});
test('project details from a file are bounded', () => {
  const saved = JSON.stringify({ ...doc, info: { name: 'x'.repeat(200), author: 7, other: 'no' } });
  assert.deepEqual(Object.keys(parseProject(saved, cat).info), ['name']);
});
