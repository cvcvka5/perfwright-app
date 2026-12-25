import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lvs } from '../src/core/checks.mjs';
import { withRoutes } from '../src/core/doc.mjs';
import { route, compareRouters, minimizeJumpers } from '../src/core/route.mjs';
import { cat, gen } from './helpers.mjs';

test('router never shorts: every generated circuit passes LVS', () => {
  for (const q of ['led from 5v', '5 v regulator', '3.3v regulator', 'divider 9 to 3.3', 'low pass 1 khz']) {
    const g = gen(q);
    const r = route(g.doc, cat);
    const d = withRoutes(g.doc, r.routes);
    assert.equal(r.failed.length, 0, q);
    assert.ok(lvs(d, cat).ok, q);
  }
});
test('router comparison returns every profile with real stats; jumper minimizer never adds wires', () => {
  const g = gen('555 blinker 1 Hz');
  const c = compareRouters(g.doc, cat);
  assert.equal(c.length, 6);
  assert.ok(c.every(x => x.bridges > 0));
  const base = route(g.doc, cat, { profile: 'balanced' }).stats.wires;
  const m = minimizeJumpers(g.doc, cat);
  assert.ok(m.after.wires <= base, `${m.after.wires} > ${base}`);
});
