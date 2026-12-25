import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { packShare, readShare, isShare, shareAddress, SHARE_ADDRESS, SHARE_LIMITS } from '../src/core/share.mjs';
import { parseWithOwn, ownParts } from '../src/core/parts.mjs';
import { makeCatalog, newDoc, addPart } from '../src/core/doc.mjs';
import { cat, catalogFile, read } from './helpers.mjs';

const fresh = () => makeCatalog(structuredClone(catalogFile));
const linkOf = value =>
  '#share=1.' + gzipSync(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const examples = fs.readdirSync(new URL('../examples/', import.meta.url)).filter(f => f.endsWith('.json'));
const board = { cols: 20, rows: 12 };

test('every example project survives the trip through a link', async () => {
  assert.ok(examples.length >= 5);
  for (const file of examples) {
    const text = String(read('examples/' + file)),
      link = await packShare(text);
    assert.match(link, /^#share=1\.[\w-]+$/, file);
    assert.ok(isShare(link), file);
    assert.deepEqual((await readShare(link, fresh())).doc, parseWithOwn(text, fresh()).doc, file);
  }
});

test('the program and the user’s own parts travel in the link', async () => {
  const spec = { id: 'own-1', name: 'Thing', rows: 1, count: 3, width: 12, length: 6, height: 5, pins: [{}, {}, {}] },
    project = { board, parts: [{ ref: 'U1', id: 'own-1', x: 2, y: 2 }], nets: [], own: [spec], sketch: 'print("ä €")' };
  const c = fresh(),
    { doc, added } = await readShare(await packShare(JSON.stringify(project)), c);
  assert.deepEqual(doc.programs, { '': 'print("ä €")' });
  assert.equal(added.length, 1);
  assert.equal(ownParts(c).length, 1);
});

test('only a share link is taken for one', () => {
  for (const hash of ['', '#', '#top', '?share=1.abc', '#shared']) assert.equal(isShare(hash), false, hash);
});

test('a damaged link gets a plain message', async () => {
  const good = await packShare(JSON.stringify(addPart(newDoc(20, 12), cat, 'res-quarter', 2, 2, 0, '1k')));
  const middle = good.length >> 1;
  for (const bad of [
    good.slice(0, middle),
    good.slice(0, middle) + (good[middle] === 'A' ? 'B' : 'A') + good.slice(middle + 1),
    '#share=1.',
    '#share=1.!!!!',
    '#share=1.AAAA',
    '#share=9.' + good.slice(9),
    linkOf('not json'),
    linkOf('null'),
    linkOf('[1]'),
    linkOf({ board, parts: [{ ref: 'R1', id: 'no-such-part', x: 0, y: 0 }], nets: [] }),
    linkOf({ board: { cols: 1e9, rows: 2 }, parts: [], nets: [] }),
  ])
    await assert.rejects(
      readShare(bad, fresh()),
      /^Error: (This link|Not a valid Perfwright project)/,
      bad.slice(0, 80),
    );
});

test('an oversized link is refused, also one that only grows when unpacked', async () => {
  await assert.rejects(readShare('#share=1.' + 'A'.repeat(SHARE_LIMITS.link), fresh()), /too large/);
  const bomb = linkOf('{"board":{"cols":20,"rows":12},"parts":[],"nets":[],"x":"' + ' '.repeat(20e6) + '"}');
  assert.ok(bomb.length < SHARE_LIMITS.link, 'small as a link');
  await assert.rejects(readShare(bomb, fresh()), /too large/);
  await assert.rejects(packShare(' '.repeat(SHARE_LIMITS.text + 1)), /too large for a link/);
});

test('names and values from a link come out without markup', async () => {
  const evil = '"><img src=x onerror=alert(1)>',
    { doc, added } = await readShare(
      linkOf({
        name: evil,
        board,
        parts: [{ ref: 'R1', id: 'res-quarter', x: 2, y: 2, value: evil }],
        nets: [{ name: evil, pins: ['R1.1'] }],
        routes: { traces: [{ net: evil, cells: [[2, 2]] }] },
        own: [{ id: 'own-1', name: evil, rows: 1, count: 1, width: 5, length: 5, height: 5, pins: [{ name: evil }] }],
      }),
      fresh(),
    );
  assert.doesNotMatch(JSON.stringify([doc, added]), /[<>]/);
});

test('a link is made for the page it came from, or for the hosted one', () => {
  assert.equal(SHARE_ADDRESS, 'https://cvcvka5.github.io/perfwright-app/');
  assert.deepEqual(shareAddress('http://localhost:5173/?a=1#share=1.x', false), {
    base: 'http://localhost:5173/',
    hosted: true,
  });
  assert.deepEqual(shareAddress('file:///home/me/index.html', false), { base: SHARE_ADDRESS, hosted: false });
  assert.deepEqual(shareAddress('http://tauri.localhost/', true), { base: SHARE_ADDRESS, hosted: false });
});
