import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drc, lvs, erc } from '../src/core/checks.mjs';
import { withRoutes } from '../src/core/doc.mjs';
import { generate } from '../src/core/recipes.mjs';
import { route } from '../src/core/route.mjs';
import { cat, gen } from './helpers.mjs';

test('555 generator: 2 Hz lands within 10 %, passes DRC with no errors, routes fully', () => {
  const g = gen('555 blinker 2 Hz');
  const f = +/built ([\d.]+) Hz/.exec(g.notes[0])[1];
  assert.ok(Math.abs(f - 2) / 2 < 0.1, 'f=' + f);
  assert.equal(drc(g.doc, cat).filter(x => x.sev === 'error').length, 0, JSON.stringify(drc(g.doc, cat)));
  const r = route(g.doc, cat);
  assert.equal(r.failed.length, 0, 'failed ' + r.failed);
  const d = withRoutes(g.doc, r.routes);
  const l = lvs(d, cat);
  assert.ok(l.ok, JSON.stringify(l));
  assert.equal(drc(d, cat).filter(x => x.sev === 'error').length, 0);
});
test('text-built circuits pass their own checks without warnings', () => {
  for (const p of ['555 blinker 2 Hz', 'LED from 5 V 10 mA', '5 V regulator']) {
    const d = generate(p, cat).doc;
    assert.deepEqual(erc(d, cat), [], p);
    assert.deepEqual(drc(withRoutes(d, route(d, cat, {}).routes), cat), [], p);
  }
});
test('text to circuit: traffic light on an Arduino Nano', () => {
  const g = generate('traffic light', cat);
  assert.ok(g.ok);
  assert.equal(g.doc.parts.length, 7);
  assert.deepEqual(erc(g.doc, cat), []);
  const d = withRoutes(g.doc, route(g.doc, cat, {}).routes);
  assert.ok(lvs(d, cat).ok);
  assert.deepEqual(drc(d, cat), []);
});
