// Body sizes taken from mechanical drawings: they are in the catalogue, and each says where it comes from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlap, bodyRect, makeCatalog, PITCH } from '../src/core/doc.mjs';
import { toBread } from '../src/core/breadmove.mjs';
import { drc, erc } from '../src/core/checks.mjs';
import { generate, RECIPES } from '../src/core/recipes.mjs';
import { catalogFile, read } from './helpers.mjs';

const sizes = JSON.parse(read('src/catalog/sizes.json'));
const cat = makeCatalog(structuredClone(catalogFile));
const part = id => cat.get(id);
const mm = (id, key) => part(id).g.body[key] * PITCH;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.02, `${what}: ${a} instead of ${b}`);
const centre = (id, axis) => {
  const at = part(id).g.pins.map(p => p[axis]);
  const b = part(id).g.body;
  const [from, size] = axis ? [b.y, b.h] : [b.x, b.w];
  return (from + size / 2 - (Math.min(...at) + Math.max(...at)) / 2) * PITCH;
};
const CHIPS_ONLY = new Set(['connector', 'adapter', 'switch']);

const matching = s =>
  catalogFile.parts.filter(p =>
    s.ids ? s.ids.includes(p.id) : s.fps.includes(p.fp) && !(s.chips && CHIPS_ONLY.has(p.cat)),
  );

test('every entry names a drawing and matches parts, and the parts have that size', () => {
  for (const s of sizes.filter(s => !s.unverified)) {
    assert.match(s.source, /^https:\/\//);
    const hit = matching(s);
    assert.ok(hit.length && (!s.ids || hit.length === s.ids.length), `${s.ids || s.fps} matches ${hit.length}`);
    for (const p of hit) {
      if (s.w) near(mm(p.id, 'w'), s.w, p.id + ' width');
      if (s.d) near(mm(p.id, 'h'), s.d, p.id + ' depth');
      if (s.h) near(part(p.id).g.h, s.h, p.id + ' height');
      if (s.w) near(centre(p.id, 0), s.dx || 0, p.id + ' x offset');
      if (s.d) near(centre(p.id, 1), s.dy || 0, p.id + ' y offset');
    }
  }
});

test('boards cover their real outline, USB plug end included', () => {
  assert.ok(mm('arduino-nano', 'w') >= 18 && mm('arduino-nano', 'h') >= 45);
  assert.ok(mm('rpi-pico', 'w') >= 21 && mm('rpi-pico', 'h') >= 52.3 - 0.02);
  assert.ok(mm('7805', 'w') >= 10.2);
  assert.ok(mm('lcd-2004', 'w') >= 98 - 0.02 && mm('lcd-2004', 'h') >= 60 - 0.02);
});

test('DIP sockets keep their size, so they still stack end to end', () => {
  assert.ok(part('skt-dip14').g.body.h < 7);
  assert.ok(part('74hc00').g.body.h * PITCH > 19);
});

test('two TO-220 parts can still stand side by side four holes apart', () => {
  const doc = [0, 4].map(x => ({ id: '7805', ref: 'U', x, y: 0, rot: 0 }));
  assert.equal(overlap(bodyRect(doc[0], cat), bodyRect(doc[1], cat)), false);
});

test('the recipe boards have no overlapping bodies', () => {
  for (const { say } of RECIPES)
    assert.deepEqual(
      drc(generate(say, cat).doc, cat)
        .filter(x => x.code === 'body-overlap')
        .map(x => x.msg),
      [],
      say,
    );
});

test('every part has a size from a drawing or is listed as unverified, never both', () => {
  const sourced = new Set(sizes.filter(s => !s.unverified).flatMap(s => matching(s).map(p => p.id)));
  const open = sizes.filter(s => s.unverified);
  const unverified = new Set(open.flatMap(s => s.ids));
  for (const s of open) assert.ok(s.note && s.ids.length && !s.w && !s.d && !s.h, 'an unverified entry only says why');
  assert.deepEqual(
    catalogFile.parts.filter(p => !sourced.has(p.id) && !unverified.has(p.id)).map(p => p.id),
    [],
  );
  assert.deepEqual(
    [...unverified].filter(id => sourced.has(id) || !cat.get(id)),
    [],
  );
});

test('an imported footprint keeps the middle of its board where the footprint code puts it', () => {
  near(centre('lcd-1602', 0), 12.95, 'lcd-1602 x');
  near(centre('lcd-1602', 1), 15.5, 'lcd-1602 y');
  near(centre('esp32-devkitc', 1), -3, 'devkitc y, the antenna end');
});

test('the 555 blinker moved to a breadboard keeps its supply capacitor within reach', () => {
  const b = toBread(generate('555 blinker 2 Hz', cat).doc, cat);
  assert.deepEqual(
    erc(b.doc, cat).map(x => x.code),
    [],
  );
});

test('stepper driver carriers have their rows 0.5 in apart', () => {
  for (const id of ['a4988', 'drv8825']) {
    const xs = part(id).g.pins.map(p => p[0]);
    assert.equal(Math.max(...xs) - Math.min(...xs), 5, id);
  }
});

test('a generated circuit uses a capacitor can that fits its value, not the 16 mm one', () => {
  for (const text of ['555 blinker 2 Hz', '3.7v regulator']) {
    const cans = generate(text, cat).doc.parts.filter(p => p.id.startsWith('cap-elec'));
    assert.ok(cans.length, text);
    assert.deepEqual([...new Set(cans.map(p => p.id))], ['cap-elec-6v3'], text);
  }
});
