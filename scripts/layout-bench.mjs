// Measures Auto-place plus autoroute on the fixed set of circuits. Run: node scripts/layout-bench.mjs
import fs from 'node:fs';
import { makeCatalog, withRoutes } from '../src/core/doc.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { route } from '../src/core/route.mjs';
import { circuits, measureLayout, median } from './layout-set.mjs';

const cat = makeCatalog(JSON.parse(fs.readFileSync(new URL('../src/catalog/catalog.json', import.meta.url), 'utf8')));
const rows = circuits(cat).map(({ say, doc }) => {
  let t = performance.now();
  const placed = autoPlace(doc, cat),
    place = performance.now() - t;
  t = performance.now();
  const r = route(placed, cat),
    routeMs = performance.now() - t;
  const m = measureLayout(withRoutes(placed, r.routes), cat);
  return {
    say,
    parts: doc.parts.length,
    ...m,
    failed: r.failed.length,
    placeMs: Math.round(place),
    routeMs: +routeMs.toFixed(1),
  };
});
console.table(rows);
for (const key of ['wire', 'jumpers', 'area']) console.log(`median ${key}: ${median(rows.map(r => r[key]))}`);
console.log(`median wire + jumpers: ${median(rows.map(r => r.wire + r.jumpers))}`);
console.log(`total wire + jumpers: ${rows.reduce((s, r) => s + r.wire + r.jumpers, 0)}`);
console.log(`errors: ${rows.reduce((s, r) => s + r.errors, 0)}`);
