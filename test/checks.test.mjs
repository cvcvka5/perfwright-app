import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lvs, drc, erc } from '../src/core/checks.mjs';
import { newDoc, addPart, withRoutes, allPins, connect, nameNet } from '../src/core/doc.mjs';
import { route } from '../src/core/route.mjs';
import { cat, gen } from './helpers.mjs';
import { parseValue } from '../src/core/names.mjs';

test('LVS catches a short and an open', () => {
  const g = gen('divider 5 to 3.3');
  const r = route(g.doc, cat);
  let d = withRoutes(g.doc, r.routes);
  const open = JSON.parse(JSON.stringify(d));
  open.routes.traces.pop();
  open.routes.wires.pop();
  assert.ok(lvs(open, cat).opens.length >= 1);
  const sh = JSON.parse(JSON.stringify(d));
  const a = allPins(d, cat);
  const p1 = a.find(p => p.id === 'J1.1'),
    p3 = a.find(p => p.id === 'J1.3');
  sh.routes.wires.push({ net: 'X', a: [p1.x, p1.y], b: [p3.x, p3.y] });
  assert.ok(lvs(sh, cat).shorts.length >= 1);
});
test('DRC: overlap, shared hole, off-board', () => {
  let d = addPart(newDoc(10, 10), cat, 'ne555', 1, 1);
  d = addPart(d, cat, 'ne555', 1, 1);
  const c = drc(d, cat).map(x => x.code);
  assert.ok(c.includes('body-overlap') && c.includes('shared-hole'));
  const o = addPart(newDoc(5, 5), cat, 'atmega328p', 0, 0);
  // it may hang over the edge; a pin that hangs there and is connected has to be wired by hand
  assert.ok(drc(o, cat).some(x => x.code === 'body-overhang'));
  o.nets = [{ name: 'a', pins: ['U1.14', 'U1.15'] }];
  assert.ok(drc(o, cat).some(x => x.code === 'pin-off-board' && x.sev === 'warning'));
  assert.equal(lvs(o, cat).ok, true);
  // wholly off the board is an error
  const gone = addPart(newDoc(5, 5), cat, 'ne555', 20, 20);
  assert.ok(drc(gone, cat).some(x => x.code === 'pin-off-board' && x.sev === 'error'));
});
test('ERC: LED straight across supply, contention, no decoupling, floating supply pin', () => {
  let d = newDoc(30, 20);
  d = addPart(d, cat, 'led-5mm', 2, 2);
  d = addPart(d, cat, 'hdr-1x2', 2, 8);
  d = connect(d, 'J1.1', 'D1.1');
  d = nameNet(d, 'J1.1', '5V');
  d = connect(d, 'J1.2', 'D1.2');
  d = nameNet(d, 'J1.2', 'GND');
  assert.ok(erc(d, cat).some(x => x.code === 'led-without-resistor'));
  let k = newDoc(30, 20);
  k = addPart(k, cat, '74hc04', 2, 2);
  k = addPart(k, cat, '74hc04', 12, 2);
  k = connect(k, 'U1.2', 'U2.2');
  const e = erc(k, cat).map(x => x.code);
  assert.ok(
    (e.includes('output-contention') && e.includes('no-decoupling')) || e.includes('supply-pin-open'),
    e.join(),
  );
});
test('ERC: 5 V output into a Pico pin is flagged; a resistor-limited LED is not', () => {
  let d = newDoc(60, 30);
  d = addPart(d, cat, '74hc04', 2, 2);
  d = addPart(d, cat, 'rpi-pico', 20, 2);
  d = connect(d, 'U1.14', 'U1.14');
  d = connect(d, 'U1.2', 'M1.1');
  d = nameNet(d, 'U1.2', 'SIG');
  d.nets.push({ name: '5V', pins: ['U1.14'] });
  d.nets.push({ name: 'X', pins: ['U1.14'] });
  d.nets.pop();
  d.nets.pop();
  d.nets.push({ name: '5V', pins: ['U1.14', 'U1.7'] });
  assert.ok(
    erc(d, cat).some(x => x.code === 'level-mismatch'),
    JSON.stringify(erc(d, cat).map(x => x.code)),
  );
  const g = gen('led from 5v');
  assert.ok(!erc(g.doc, cat).some(x => x.code === 'led-without-resistor'));
});
test('board supply pins: Nano 5 V pin feeding a 74HC is a valid source; unused VIN is not an error', () => {
  let d = newDoc(40, 30);
  d = addPart(d, cat, 'arduino-nano', 2, 2);
  d = addPart(d, cat, '74hc04', 14, 3);
  const nano = cat.get('arduino-nano');
  d.nets = [
    { name: '5V', pins: ['M1.' + nano.pins.find(p => p.name === '5V').n, 'U1.14'] },
    { name: 'GND', pins: ['M1.' + nano.pins.find(p => p.name === 'GND').n, 'U1.7'] },
  ];
  const c = erc(d, cat).map(x => x.code);
  assert.ok(!c.includes('no-supply-source') && !c.includes('supply-pin-open'), c.join());
});
test('flyback and gate checks fire when missing and clear when fitted', () => {
  let d = newDoc(30, 20);
  d = addPart(d, cat, 'motor-dc', 2, 2);
  d = addPart(d, cat, 'irlz44n', 10, 2);
  d = connect(d, 'M1.2', 'Q1.2');
  d = connect(d, 'M1.1', 'Q1.3');
  d = connect(d, 'Q1.1', 'Q1.1');
  const ref = id => d.parts.find(p => p.id === id).ref,
    m = ref('motor-dc'),
    q = ref('irlz44n');
  d.nets = [
    { name: 'MOT', pins: [m + '.2', q + '.2'] },
    { name: '12V', pins: [m + '.1'] },
    { name: 'IN', pins: [q + '.1'] },
    { name: 'GND', pins: [q + '.3'] },
  ];
  const codes = x => erc(x, cat).map(i => i.code);
  assert.ok(codes(d).includes('no-flyback') && codes(d).includes('floating-gate'));
  d = addPart(d, cat, '1n4007', 2, 10);
  d = addPart(d, cat, 'res-quarter', 2, 14, 0, '100k');
  const D = ref('1n4007'),
    R = ref('res-quarter');
  d.nets[0].pins.push(D + '.1');
  d.nets[1].pins.push(D + '.2');
  d.nets[2].pins.push(R + '.1');
  d.nets[3].pins.push(R + '.2');
  assert.ok(!codes(d).includes('no-flyback') && !codes(d).includes('floating-gate'));
});
test('ERC: polarised parts put across a supply backwards are flagged, the right way round is not', () => {
  const hit = (id, pos, neg) => {
    let d = addPart(newDoc(20, 12), cat, id, 4, 4);
    const r = d.parts[0].ref;
    d.nets = [
      { name: pos, pins: [r + '.1'] },
      { name: neg, pins: [r + '.2'] },
    ];
    return erc(d, cat)
      .map(x => x.code)
      .filter(c => c === 'reversed-polarity' || c === 'diode-across-supply');
  };
  for (const id of ['cap-elec-16', 'led-5mm']) {
    assert.deepEqual(hit(id, 'GND', '5V'), ['reversed-polarity'], id);
    assert.deepEqual(hit(id, '5V', 'GND'), [], id);
    assert.deepEqual(hit(id, 'GND', '-12V'), [], id);
    assert.deepEqual(hit(id, 'GND', 'N1'), [], id);
  }
  assert.deepEqual(hit('1n4007', 'VCC', 'GND'), ['diode-across-supply']);
  assert.deepEqual(hit('1n4007', 'GND', 'VCC'), []);
  assert.deepEqual(hit('photodiode-5mm', 'GND', '5V'), []);
});
test('ERC: a resistor across rails over its power rating is flagged', () => {
  const hit = (id, value, a, b) => {
    let d = addPart(newDoc(20, 12), cat, id, 4, 4, 0, value);
    const r = d.parts[0].ref;
    d.nets = [
      { name: a, pins: [r + '.1'] },
      { name: b, pins: [r + '.2'] },
    ];
    return erc(d, cat).some(x => x.code === 'resistor-overload');
  };
  assert.ok(hit('res-quarter', '100', '12V', 'GND'));
  assert.ok(hit('res-quarter', '1k', '+12V', '-12V'));
  assert.ok(!hit('res-2w', '100', '12V', 'GND'));
  assert.ok(!hit('res-quarter', '1k', '5V', 'GND'));
  assert.ok(!hit('res-quarter', '100', '12V', 'N1'));
  assert.ok(!hit('res-quarter', undefined, '12V', 'GND'));
});
test('ERC: a capacitor rated below the voltage across it is flagged', () => {
  const hit = (value, a, b) => {
    let d = addPart(newDoc(20, 12), cat, 'cap-elec-16', 4, 4, 0, value);
    const r = d.parts[0].ref;
    d.nets = [
      { name: a, pins: [r + '.1'] },
      { name: b, pins: [r + '.2'] },
    ];
    return erc(d, cat).some(x => x.code === 'cap-overvoltage');
  };
  assert.ok(hit('100u 10V', '12V', 'GND'));
  assert.ok(hit('100u 6V3', '12V', 'GND'));
  assert.ok(hit('10u 16V', '+12V', '-12V'));
  assert.ok(!hit('100u 16V', '12V', 'GND'));
  assert.ok(!hit('100u', '12V', 'GND'));
  assert.ok(!hit('100u 10V', '12V', 'N1'));
});
test('ERC: a two-lead part with both leads on one net is flagged', () => {
  for (const id of ['res-quarter', 'cap-disc', 'led-5mm', '1n4007']) {
    let d = addPart(newDoc(20, 12), cat, id, 4, 4);
    const r = d.parts[0].ref;
    const has = () => erc(d, cat).some(x => x.code === 'part-shorted');
    d.nets = [{ name: 'N1', pins: [r + '.1', r + '.2'] }];
    assert.ok(has(), id);
    d.nets = [
      { name: 'N1', pins: [r + '.1'] },
      { name: 'N2', pins: [r + '.2'] },
    ];
    assert.ok(!has(), id);
  }
});
test('DRC: a body past the board edge is reported', () => {
  const codes = x => drc(addPart(newDoc(30, 20), cat, 'seeed-xiao-esp32c3', x, 4, 1), cat).map(i => i.code);
  assert.ok(codes(6).includes('body-overhang'));
  assert.ok(!codes(12).includes('body-overhang'));
});

test('a value with no number is pointed out, and "meg" is a million', () => {
  const codes = value => {
    const d = newDoc(20, 12);
    d.parts.push({ ref: 'R1', id: 'res-quarter', x: 2, y: 2, rot: 0, value });
    return erc(d, cat).filter(x => x.code === 'value-unreadable').length;
  };
  assert.equal(codes('abc'), 1);
  for (const value of ['4k7', '1 meg', 'R010', '0R', '']) assert.equal(codes(value), 0, value);
  for (const text of ['1meg', '1MEG', '1Meg', '1M']) assert.equal(parseValue(text), 1e6, text);
  assert.equal(parseValue('1m'), 0.001);
});
