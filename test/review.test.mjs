import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, addPart, withRoutes } from '../src/core/doc.mjs';
import { powerBudget, mcuPinCheck, score } from '../src/core/review.mjs';
import { route } from '../src/core/route.mjs';
import { cat, gen } from './helpers.mjs';

test('power budget flags an overloaded rail', () => {
  let d = newDoc(60, 40);
  d = addPart(d, cat, 'ld1117v33', 2, 2);
  d = addPart(d, cat, 'esp32-devkitc', 20, 2);
  d = addPart(d, cat, 'esp32-devkitc', 20, 22);
  d = addPart(d, cat, 'esp32-devkitc', 40, 2);
  d = addPart(d, cat, 'esp32-devkitc', 40, 22);
  for (let i = 0; i < 8; i++) d = addPart(d, cat, 'esp32-devkitc', 2, 22 + i);
  const reg = cat.get('ld1117v33');
  d.nets.push({
    name: '3V3',
    pins: [
      'U1.' + reg.pins.find(p => p.name === 'OUT').n,
      ...Array.from({ length: 12 }, (_, i) => 'M' + (i + 1)).map(
        r => r + '.' + cat.get('esp32-devkitc').pins.find(p => /^3V3$/.test(p.name)).n,
      ),
    ],
  });
  const b = powerBudget(d, cat);
  const rail = b.find(r => r.net === '3V3');
  assert.ok(rail && rail.status === 'OVERLOADED', JSON.stringify(rail));
});
test('MCU pin check: ESP32 strapping pin', () => {
  let d = addPart(newDoc(60, 30), cat, 'esp32-devkitc', 2, 2);
  const p = cat.get('esp32-devkitc').pins.find(q => /^(IO0|GPIO0|IO2|GPIO2)$/i.test(q.name));
  if (!p) return;
  d.nets.push({ name: 'X', pins: ['M1.' + p.n, 'M1.' + p.n] });
  assert.ok(mcuPinCheck(d, cat).length >= 1);
});
test('score drops when a net is left unrouted', () => {
  const g = gen('led from 5v');
  const a = score(withRoutes(g.doc, route(g.doc, cat).routes), cat).total,
    b = score(g.doc, cat).total;
  assert.ok(a > b, `${a} <= ${b}`);
});
