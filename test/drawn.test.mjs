// What a part is drawn as is kept free: parts put in automatically do not land under one another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drop, newDoc, roomRect, autoPlace } from '../src/core/index.mjs';
import { cat } from './helpers.mjs';

const under = doc => {
  const rooms = doc.parts.map(p => roomRect(p, cat));
  return rooms.flatMap((a, i) =>
    rooms
      .slice(i + 1)
      .flatMap((b, k) =>
        Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.2
          ? [`${doc.parts[i].id}/${doc.parts[i + 1 + k].id}`]
          : [],
      ),
  );
};
const wanted = ['rpi-pico', 'hc-sr04', 'sh1106-oled', 'servo-sg90', 'res-quarter', 'res-quarter', 'dht22'];
const build = () => wanted.reduce((d, id) => drop(d, cat, id, 20, 15).doc ?? d, newDoc(74, 52));

test('parts dropped on one spot spread out instead of covering each other', () => {
  const doc = build();
  assert.equal(doc.parts.filter(p => wanted.includes(p.id)).length >= wanted.length, true);
  assert.deepEqual(under(doc), []);
});
test('auto-place keeps the pictures apart too', () => assert.deepEqual(under(autoPlace(build(), cat)), []));
test('a servo takes no more room than its plug needs', () => {
  const r = roomRect({ ref: 'U1', id: 'servo-sg90', x: 10, y: 10, rot: 0 }, cat);
  assert.ok(r.x1 - r.x0 <= 3.5 && r.y1 - r.y0 <= 3.5, JSON.stringify(r));
});
