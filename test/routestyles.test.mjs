// Jumpers lie on the component side, so the router keeps them off parts where it can.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMOS, sentenceDemo, route, bodyRect, lvs, withRoutes } from '../src/core/index.mjs';
import { ROUTE_PROFILES } from '../src/core/route.mjs';
import { cat } from './helpers.mjs';

const docs = DEMOS.filter(([n]) => !n.startsWith('__')).map(([n]) => sentenceDemo(n, cat));
const bare = d => ({ ...d, routes: { traces: [], wires: [] } });
// holes of parts that jumpers cross, over all demos
const crossed = profile =>
  docs.reduce((total, d) => {
    const bodies = d.parts.map(p => bodyRect(p, cat));
    for (const { a, b } of route(bare(d), cat, { profile }).routes.wires) {
      const length = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      for (let i = 1; i < length; i++) {
        const x = a[0] + ((b[0] - a[0]) * i) / length,
          y = a[1] + ((b[1] - a[1]) * i) / length;
        total += bodies.some(r => x > r.x0 + 0.05 && x < r.x1 - 0.05 && y > r.y0 + 0.05 && y < r.y1 - 0.05);
      }
    }
    return total;
  }, 0);

test('every style wires every demo exactly as its nets say', () => {
  for (const profile of Object.keys(ROUTE_PROFILES))
    for (const d of docs) {
      const r = route(bare(d), cat, { profile });
      assert.deepEqual(r.failed, [], profile);
      assert.ok(lvs(withRoutes(d, r.routes), cat).ok, profile);
    }
});
test('jumpers stay off parts', () => {
  assert.ok(crossed('balanced') < 60);
  assert.ok(crossed('clear') < 10);
});
