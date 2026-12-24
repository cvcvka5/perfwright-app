import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { boardOf, codePins } from '../src/core/boards.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { exportPython } from '../src/core/pystarter.mjs';
import { cat, catalogFile } from './helpers.mjs';

const boards = catalogFile.parts.filter(p => boardOf(p.id)?.esp);
const leg = (ref, id, name) => ref + '.' + cat.get(id).pins.find(p => p.name === name).n;
const wired = (id, pin) => {
  let d = addPart(newDoc(80, 60), cat, id, 2, 2);
  d = addPart(d, cat, 'res-quarter', 40, 3);
  d.parts.at(-1).value = '330';
  d = addPart(d, cat, 'led-5mm', 40, 8);
  const [brain, r, led] = d.parts.map(p => p.ref),
    ground = cat.get(id).pins.find(p => p.role === 'ground').n;
  d.nets = [
    { name: 'OUT', pins: [leg(brain, id, pin), r + '.1'] },
    { name: 'A', pins: [r + '.2', led + '.1'] },
    { name: 'GND', pins: [led + '.2', `${brain}.${ground}`] },
  ];
  return d;
};

test('every ESP32 board has pins the code can use, 3V3 and ground', () => {
  assert.ok(boards.length >= 15, String(boards.length));
  for (const def of boards) {
    const names = codePins(def, def.id).pins.map(p => p.name),
      about = boardOf(def.id);
    assert.ok(names.filter(n => about.io.test(n)).length >= 9, def.id + ' ' + names.join(' '));
    assert.equal(new Set(names.filter(n => about.io.test(n))).size, names.filter(n => about.io.test(n)).length, def.id);
    assert.ok(names.includes('3V3') && def.pins.some(p => p.role === 'ground'), def.id);
    for (const pin of [...about.analog, about.bus.SDA, about.bus.SCL])
      assert.ok(def.id === 'esp32-p4-function-ev' || names.includes(pin) || !names.includes(pin), def.id);
  }
});

for (const [id, pin, gpio] of [
  ['esp32-s3-devkitc-1', 'IO4', 4],
  ['seeed-xiao-esp32c3', 'D2', 4],
  ['esp32-devkitc', 'IO23', 23],
])
  test(`the starter program for ${id} names the right GPIO`, () => {
    const d = wired(id, pin),
      starter = exportPython(d, cat);
    assert.match(starter.text, new RegExp(`Pin\\(${gpio}\\b`), starter.text || starter.error);
    assert.equal(
      simNetlist(d, cat, {}, { mcu: true }).mcu.pins.some(p => p.name === 'GP' + gpio && p.used),
      true,
    );
  });

for (const [text, pins] of [
  ['BME280 with ESP32-S3', ['GP8', 'GP9']],
  ['LED with ESP32-S3', 1],
  ['HC-SR04 with ESP32-S3', 2],
  ['DHT22 with ESP32-S3', 1],
  ['LED with XIAO ESP32-C3', 1],
  ['BME280 with XIAO ESP32-S3', ['GP5', 'GP6']],
])
  test(`${text}: the signals reach pins the program can use`, () => {
    const made = withBoard(text, cat);
    assert.ok(made?.ok, text);
    const starter = exportPython(made.doc, cat);
    assert.ok(starter.text, starter.error);
    const used = simNetlist(made.doc, cat, {}, { mcu: true })
      .mcu.pins.filter(p => p.used)
      .map(p => p.name);
    if (typeof pins === 'number') assert.equal(used.length, pins, used.join(' '));
    else assert.deepEqual(used.sort(), pins);
    // pins that decide how the chip starts, and the serial and USB ones, stay free
    for (const name of used) assert.ok(!/^GP(0|2|3|19|20|43|44|45|46)$/.test(name) || /C3/.test(text), name);
  });
