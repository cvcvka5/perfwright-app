import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogFile, read } from './helpers.mjs';

const ref = JSON.parse(read('src/catalog/imported-catalog.json'));
test('catalogue: >= 361 parts, all original ids or names covered', () => {
  assert.ok(catalogFile.parts.length >= 361, 'count ' + catalogFile.parts.length);
  const norm = s =>
    String(s)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  const have = new Set(catalogFile.parts.flatMap(p => [norm(p.id), norm(p.name)]));
  const miss = ref.filter(r => !have.has(norm(r.id)) && !have.has(norm(r.name)));
  assert.equal(miss.length, 0, 'missing ' + miss.map(r => r.id));
  assert.ok(
    catalogFile.parts.length - ref.length >= 100,
    'only ' + (catalogFile.parts.length - ref.length) + ' more than the original',
  );
});
test('catalogue: unique ids, pin count equals geometry, unique pin holes', () => {
  const ids = new Set();
  for (const p of catalogFile.parts) {
    assert.ok(!ids.has(p.id), 'dup ' + p.id);
    ids.add(p.id);
    assert.equal(p.pins.length, p.g.pins.length, p.id);
    const h = new Set(p.g.pins.map(q => q.join()));
    assert.equal(h.size, p.pins.length, 'two pins share a hole in ' + p.id);
  }
});
test('catalogue: DIP packages follow the standard 0.1 in pitch, 0.3 / 0.6 in row spacing', () => {
  for (const p of catalogFile.parts.filter(q => /^dip\d+w?$/.test(q.fp) && q.flag !== 'imported')) {
    const n = +/\d+/.exec(p.fp)[0],
      w = /w$/.test(p.fp) ? 6 : 3;
    assert.equal(p.g.pins.length, n, p.id);
    assert.deepEqual(p.g.pins[0], [0, 0]);
    assert.deepEqual(p.g.pins[n / 2 - 1], [0, n / 2 - 1], p.id);
    assert.deepEqual(p.g.pins[n / 2], [w, n / 2 - 1], p.id);
    assert.deepEqual(p.g.pins[n - 1], [w, 0], p.id);
  }
});
test('catalogue: 74HC/CD40 supply pins on pin 14/16 and 7/8', () => {
  for (const p of catalogFile.parts.filter(q => /^(74hc|cd40)/.test(q.id) && q.pins.length >= 14)) {
    const n = p.pins.length;
    assert.match(p.pins[n - 1].name, /^(VCC|VDD)$/, p.id);
    assert.match(p.pins[n / 2 - 1].name, /^(GND|VSS)$/, p.id);
  }
});
test('catalogue: cross-checked parts agree with the original pin lists', () => {
  const by = Object.fromEntries(ref.map(r => [r.id, r]));
  let c = 0;
  for (const p of catalogFile.parts.filter(q => q.xref === 'match')) {
    const r = by[p.id];
    if (!r) continue;
    const names = Object.keys(r.pins)
      .map(Number)
      .sort((a, b) => a - b)
      .map(k => r.pins[k]);
    const nz = x =>
      String(x)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
    assert.deepEqual(
      p.pins.map(q => nz(q.name)),
      names.map(nz),
      p.id,
    );
    c++;
  }
  assert.ok(c >= 40, 'only ' + c);
});
