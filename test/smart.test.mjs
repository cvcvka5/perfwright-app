import test from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, netMap, addPart } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { parseProject } from '../src/core/project.mjs';
import { applyFix, drop, dropGrow, settle, snap, removeWithHelpers, withBoard } from '../src/core/smart.mjs';
import { artBox } from '../src/core/art.mjs';
import { circuitAsked } from '../src/core/recipes.mjs';
const clean = d => {
  assert.deepEqual(
    drc(d, cat).filter(x => x.sev === 'error'),
    [],
  );
  if (d.nets.length) assert.ok(lvs(d, cat).ok, JSON.stringify(lvs(d, cat)));
};

test('snap moves a part off an occupied spot', () => {
  const a = drop(newDoc(30, 20), cat, 'ne555', 10, 8, 0, { auto: false }).doc;
  const s = snap(a, cat, 'ne555', 10, 8);
  assert.ok(s.x !== 10 || s.y !== 8);
});
test('a dropped LED arrives with resistor, supply and routing', () => {
  const r = drop(newDoc(30, 20), cat, 'led-5mm', 14, 8);
  assert.equal(r.doc.parts.length, 3);
  assert.deepEqual(r.failed, []);
  clean(r.doc);
  assert.equal(parseProject(JSON.stringify(r.doc), cat).parts.filter(p => p.for).length, 1);
});
test('a 555 gets supply, reset tie and decoupling', () => {
  const r = drop(newDoc(30, 20), cat, 'ne555', 12, 8),
    nm = netMap(r.doc);
  assert.equal(nm.get('U1.8'), 'VCC');
  assert.equal(nm.get('U1.1'), 'GND');
  assert.equal(nm.get('U1.4'), 'VCC');
  assert.ok(r.doc.parts.some(p => p.value === '100n'));
  clean(r.doc);
});
test('with a Nano on the board an LED goes to a free pin', () => {
  let d = drop(newDoc(44, 30), cat, 'arduino-nano', 2, 2).doc;
  const r = drop(d, cat, 'led-5mm', 20, 8);
  assert.ok(
    r.added.some(a => / to D\d+$/.test(a)),
    r.added.join(),
  );
  clean(r.doc);
});
test('a 3.3 V module is never put on the 5 V rail', () => {
  const r = drop(newDoc(40, 24), cat, 'gy-bme280-3v3', 15, 8);
  assert.ok(!r.doc.nets.some(n => n.name === 'VCC'));
  assert.ok(r.doc.nets.some(n => n.name === '3V3'));
  clean(r.doc);
});

test('a dropped op-amp gets V- tied to ground', () => {
  const r = drop(newDoc(30, 20), cat, 'lm358', 12, 8);
  const v = cat.get('lm358').pins.find(p => p.name === 'V-').n;
  assert.equal(netMap(r.doc).get(r.ref + '.' + v), 'GND');
  clean(r.doc);
});
test('parts dropped side by side never short themselves or fight', () => {
  for (const id of ['led-5mm', 'res-quarter', 'ne555', '74hc00', '7805']) {
    let d = drop(newDoc(40, 24), cat, id, 10, 10).doc;
    d = drop(d, cat, id, 12, 10).doc;
    const codes = erc(d, cat).map(x => x.code);
    for (const c of ['part-shorted', 'output-contention', 'supply-contention'])
      assert.ok(!codes.includes(c), id + ' ' + c);
  }
});

test('a part too big for the board enlarges it', () => {
  const r = dropGrow(newDoc(20, 14), cat, 'arduino-nano', 2, 2);
  assert.ok(!r.error && r.doc.board.cols > 20 && r.added[0].startsWith('board enlarged'));
  clean(r.doc);
});

test('a dropped module keeps its body on the board', () => {
  const r = drop(newDoc(40, 24), cat, 'seeed-xiao-esp32c3', 0, 4, 1);
  assert.ok(!drc(r.doc, cat).some(x => x.code === 'body-overhang'));
});

test('each fixable warning goes away after its fix', () => {
  const fixed = (d, code) => {
    const i = erc(d, cat).find(x => x.code === code);
    assert.ok(i, code + ' missing');
    const r = applyFix(d, cat, i);
    assert.ok(r, code + ' not fixed');
    assert.ok(!erc(r.doc, cat).some(x => x.code === code), code);
    assert.ok(!drc(r.doc, cat).some(x => x.sev === 'error'));
  };
  let d = addPart(newDoc(30, 20), cat, 'ne555', 10, 8);
  d.nets = [
    { name: 'VCC', pins: ['U1.8'] },
    { name: 'GND', pins: ['U1.1'] },
  ];
  fixed(d, 'no-decoupling');
  d = addPart(newDoc(30, 20), cat, 'irlz44n', 10, 8);
  const q = d.parts[0].ref,
    pin = n => q + '.' + cat.get('irlz44n').pins.find(p => p.name === n).n;
  d.nets = [
    { name: 'IN', pins: [pin('G')] },
    { name: 'GND', pins: [pin('S')] },
  ];
  fixed(d, 'floating-gate');
  d = addPart(newDoc(30, 20), cat, 'sh1106-oled', 10, 8);
  const m = d.parts[0].ref,
    at = n => m + '.' + cat.get('sh1106-oled').pins.find(p => p.name === n).n;
  d = addPart(d, cat, 'hdr-1x2', 24, 8);
  const j = d.parts[1].ref;
  d.nets = [
    { name: 'SDA', pins: [at('SDA'), j + '.1'] },
    { name: 'VCC', pins: [at('VCC'), j + '.2'] },
  ];
  fixed(d, 'i2c-no-pullup');
});

test('a shift register dropped beside a Nano gets data, clock and latch', () => {
  const board = drop(newDoc(44, 30), cat, 'arduino-nano', 2, 2, 0, { auto: false }).doc;
  const r = drop(board, cat, '74hc595', 14, 4);
  const nm = netMap(r.doc),
    at = (ref, name) =>
      nm.get(ref + '.' + cat.get(r.doc.parts.find(p => p.ref === ref).id).pins.find(p => p.name === name).n);
  const nano = r.doc.parts.find(p => p.id === 'arduino-nano').ref;
  for (const [pin, to] of [
    ['SER', 'D11'],
    ['SRCLK', 'D13'],
    ['RCLK', 'D10'],
  ]) {
    assert.ok(at(r.ref, pin), pin);
    assert.equal(at(r.ref, pin), at(nano, to), pin);
  }
  assert.deepEqual(
    erc(r.doc, cat).filter(x => x.code === 'floating-input'),
    [],
  );
  clean(r.doc);
});

test('"<part> with a board" places both and says what is left to wire', () => {
  for (const [text, id] of [
    ['HC-SR04 with Arduino', 'hc-sr04'],
    ['led on arduino', 'led-5mm'],
    ['bme280 with pico', 'bme280'],
    ['ds18b20 sensor on an arduino nano', 'ds18b20'],
  ]) {
    const g = withBoard(text, cat);
    assert.ok(g?.ok, text);
    assert.ok(
      g.doc.parts.some(p => p.id === id),
      text + ' used ' + g.doc.parts.map(p => p.id),
    );
    assert.ok(
      g.doc.parts.some(p => cat.get(p.id).cat === 'board'),
      text,
    );
    const part = g.doc.parts.find(p => p.id === id),
      box = artBox(cat.get(id));
    assert.ok(
      part.x + box.x0 > -1 && part.y + box.y0 > -1,
      text + ' is drawn off the board at ' + [part.x + box.x0, part.y + box.y0],
    );
    assert.deepEqual(
      drc(g.doc, cat).filter(x => x.sev === 'error' || x.code === 'body-overhang' || /edge/.test(x.msg)),
      [],
      text,
    );
  }
  for (const text of ['555 blinker 2 Hz', 'arduino', 'flux capacitor with arduino', 'traffic light arduino'])
    assert.equal(withBoard(text, cat), null, text);
});

test('no part in the catalogue is left with an unconnected supply pin', () => {
  const open = cat.parts
    .filter(p => {
      const r = dropGrow(newDoc(48, 32), cat, p.id, 24, 14);
      // VMOT wants its own 8 V or more, so Auto says so instead of tying it to 5 V
      if (r.error || p.pins.some(q => q.name === 'VMOT')) return false;
      return erc(r.doc, cat).some(x => x.code === 'supply-pin-open');
    })
    .map(p => p.id);
  assert.deepEqual(open, []);
});
test('a motor supply is left to the user, and said so', () => {
  assert.match(drop(newDoc(48, 32), cat, 'a4988', 24, 14).added.join(' '), /VMOT is not wired/);
});
test('a DS1302 is not taken for an I2C part', () => {
  const r = drop(newDoc(48, 32), cat, 'ds1302', 24, 14);
  assert.ok(!r.doc.nets.some(n => n.name === 'SCL'));
});
test('backup battery pins are grounded and a DS1307 stays on 5 V beside a Pico', () => {
  assert.equal(netMap(drop(newDoc(48, 32), cat, 'ds1307', 24, 14).doc).get('U1.3'), 'GND');
  let d = drop(newDoc(60, 40), cat, 'rpi-pico', 2, 2).doc;
  d = drop(d, cat, 'ds1307', 30, 20).doc;
  assert.equal(netMap(d).get('U1.8'), 'VCC');
});
test('deleting the last part takes its supply header along, but not a shared one', () => {
  const one = drop(newDoc(48, 32), cat, 'led-5mm', 24, 14);
  assert.equal(removeWithHelpers(one.doc, one.ref).parts.length, 0);
  const two = drop(one.doc, cat, 'ne555', 12, 20);
  assert.ok(removeWithHelpers(two.doc, two.ref).parts.some(p => p.supply));
});
test('a two-row header on stripboard says that it needs a cut between holes', () => {
  const d = newDoc(30, 20);
  d.board.strip = true;
  const r = drop(d, cat, 'hdr-2x3', 10, 8);
  assert.match(r.added.join(' '), /side by side on one strip/);
  assert.doesNotMatch(drop(d, cat, 'res-quarter', 10, 8).added.join(' '), /side by side/);
});
test('deleting a module takes along the two supply headers that only shared ground', () => {
  for (const id of ['adafruit-adxl345', 'esp32-cam']) {
    const one = drop(newDoc(60, 40), cat, id, 34, 14);
    assert.equal(one.doc.parts.filter(p => p.supply).length, 2, id);
    assert.deepEqual(removeWithHelpers(one.doc, one.ref).parts, [], id);
  }
});
test('one header stays to feed ground when a remaining part needs it', () => {
  const uln = drop(newDoc(60, 40), cat, 'uln2003', 12, 28),
    both = drop(uln.doc, cat, 'adafruit-adxl345', 34, 14),
    d = removeWithHelpers(both.doc, both.ref),
    ground = d.nets.find(n => n.name === 'GND');
  assert.equal(d.parts.filter(p => p.supply).length, 1);
  assert.ok(ground.pins.some(p => p.startsWith(uln.ref + '.')));
});

test('a part may hang past the edge: a long board on a short one, or a part dragged to the edge', () => {
  const small = newDoc(24, 10);
  const pico = settle(small, cat, 'rpi-pico-2-w', 3, 2);
  assert.deepEqual([pico.x, pico.y], [3, 2]);
  const d = addPart(small, cat, 'rpi-pico-2-w', 3, 2);
  const found = drc(d, cat).filter(x => x.code === 'pin-off-board' || x.code === 'body-overhang');
  assert.deepEqual(
    found.map(x => x.sev),
    ['warning'],
  );
  // exactly on the top left holes it stays there, though its body reaches past the edge
  const at = settle(newDoc(24, 16), cat, 'ne555', 0, 0);
  assert.deepEqual([at.x, at.y], [0, 0]);
  // wholly off the board is not a place
  assert.notEqual(settle(small, cat, 'ne555', 40, 2)?.x, 40);
  // the Auto button keeps the whole part on the board
  assert.ok(dropGrow(small, cat, 'rpi-pico-2-w', 3, 2, 0, { aimed: true }).doc.board.rows > 10);
});

test('to blink something with a named board is that board and an LED, not a timer chip', () => {
  for (const text of ['blinker with Arduino Nano', 'blink an LED with Arduino', 'blink led on a Pico', 'esp32 blink']) {
    const g = withBoard(text, cat);
    assert.ok(g, text);
    const ids = g.doc.parts.map(p => p.id);
    assert.ok(ids.includes('led-5mm') && !ids.includes('ne555'), text + ': ' + ids);
    assert.equal(circuitAsked(text), false, text);
  }
  assert.equal(circuitAsked('555 blinker with Arduino'), true);
  assert.equal(circuitAsked('blinker'), true);
});
