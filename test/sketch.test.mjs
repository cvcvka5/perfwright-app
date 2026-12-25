import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { drop, dropGrow, withBoard } from '../src/core/smart.mjs';
import { exportSketch, pinCode } from '../src/core/sketch.mjs';
import { simNetlist } from '../src/core/sim.mjs';
const has = (text, ...lines) => {
  for (const l of lines) assert.ok(text.includes(l), `missing: ${l}\n${text}`);
};

test('traffic light: three outputs on the right pins, one lit at a time', () => {
  const s = exportSketch(generate('traffic light', cat).doc, cat, 'Traffic light');
  assert.equal(s.name, 'Traffic_light.ino');
  has(
    s.text,
    'const int ledD1 = 2;',
    'const int ledD2 = 3;',
    'const int ledD3 = 4;',
    'pinMode(ledD1, OUTPUT);',
    'count % 3 == 0',
  );
});
test('distance sensor, I2C and shift register get working code', () => {
  has(
    exportSketch(withBoard('HC-SR04 with Arduino', cat).doc, cat).text,
    'const int trigM2 = 2;',
    'const int echoM2 = 3;',
    'pulseIn(echoM2, HIGH, 30000)',
  );
  has(exportSketch(withBoard('bme280 with pico', cat).doc, cat).text, '#include <Wire.h>', 'Wire.begin();');
  const nano = drop(newDoc(44, 30), cat, 'arduino-nano', 2, 2, 0, { auto: false }).doc;
  has(
    exportSketch(dropGrow(nano, cat, '74hc595', 14, 4).doc, cat).text,
    'const int dataU1 = 11;',
    'const int clockU1 = 13;',
    'const int latchU1 = 10;',
    'shiftOut(dataU1, clockU1, MSBFIRST',
  );
});
test('buttons to ground use the pull-up, buttons to 5 V do not, and a low-side LED is inverted', () => {
  let d = addPart(newDoc(60, 40), cat, 'arduino-nano', 2, 2);
  for (const [id, x] of [
    ['tact-6x6', 14],
    ['tact-6x6', 24],
    ['led-5mm', 34],
    ['res-quarter', 40],
    ['pot-9mm', 14],
  ])
    d = addPart(d, cat, id, x, id === 'pot-9mm' ? 20 : 4);
  const m = name => 'M1.' + cat.get('arduino-nano').pins.find(p => p.name === name).n;
  d.nets = [
    { name: 'GND', pins: [m('GND'), 'SW1.2', 'R2.1'] },
    { name: '5V', pins: [m('5V'), 'SW2.2', 'D1.1', 'R2.3'] },
    { name: 'A', pins: [m('D2'), 'SW1.1'] },
    { name: 'B', pins: [m('D3'), 'SW2.1'] },
    { name: 'C', pins: [m('D4'), 'R1.1'] },
    { name: 'K', pins: ['R1.2', 'D1.2'] },
    { name: 'W', pins: [m('A0'), 'R2.2'] },
  ];
  has(
    exportSketch(d, cat).text,
    'pinMode(buttonSW1, INPUT_PULLUP); // reads LOW',
    'pinMode(buttonSW2, INPUT); // reads HIGH',
    'count % 2 ? LOW : HIGH',
    'const int levelR2 = A0;',
    'analogRead(levelR2)',
  );
});
test('no board, or nothing wired, says so; names cannot break out of the comment', () => {
  assert.match(exportSketch(newDoc(), cat).error, /Arduino/);
  assert.match(exportSketch(addPart(newDoc(), cat, 'arduino-nano', 2, 2), cat).error, /Nothing is wired/);
  assert.ok(!exportSketch(generate('traffic light', cat).doc, cat, 'x\n#error').text.includes('\n#error'));
  assert.equal(pinCode('rpi-pico', 'GP27'), 'A1');
  assert.equal(pinCode('arduino-nano', 'GND'), null);
});

test('a button, knob, sensor, RGB LED, buzzer or digit dropped beside an Arduino is wired and gets a program', () => {
  for (const id of [
    'tact-6x6',
    'toggle-spdt',
    'dipsw-4',
    'sw-520d',
    'reed-switch-glass',
    'pot-9mm',
    'pot-panel',
    'ldr-gl5528',
    'gl5528',
    'thermistor-ntc',
    'lm35',
    'mq-2',
    'ky-038',
    'soil-moisture',
    'sensor-board-3pin',
    'rgb-led-cc',
    'rgb-led-ca',
    'ky-016-rgb-led',
    'buzzer-passive',
    'speaker-8r',
    'sevenseg-1d-cc',
    'sa56-11',
    'cc56-12',
  ]) {
    const g = withBoard(`${cat.get(id).name} with Arduino`, cat);
    assert.ok(g?.ok && g.doc.parts.some(p => p.id === id), id);
    const program = exportSketch(g.doc, cat).text;
    assert.match(program, /digitalRead|analogRead|OUTPUT/, id); // the program does something with it
    assert.equal(simNetlist(g.doc, cat, {}, { mcu: true }).skipped.length, 0, id);
  }
});
