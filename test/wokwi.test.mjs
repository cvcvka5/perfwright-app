import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { drc, lvs } from '../src/core/checks.mjs';
import { netMap } from '../src/core/doc.mjs';
import { findPin, holeGroup, importWokwi, isWokwi, WOKWI_TYPES } from '../src/core/wokwi.mjs';
import { isZip, readZip } from '../src/core/zip.mjs';
import { cat } from './helpers.mjs';

// pins as listed by @wokwi/elements 1.9.2 and docs.wokwi.com
const PINS = {
  'wokwi-arduino-nano':
    '12 11 10 9 8 7 6 5 4 3 2 GND.2 RESET.2 0 1 13 3.3V AREF A0 A1 A2 A3 A4 A5 A6 A7 5V RESET GND.1 VIN',
  'wokwi-arduino-uno':
    'A5.2 A4.2 AREF GND.1 13 12 11 10 9 8 7 6 5 4 3 2 1 0 RESET 3.3V 5V GND.2 GND.3 VIN A0 A1 A2 A3 A4 A5',
  'wokwi-pi-pico': 'GP0 GP1 GND.1 GP22 GP28 GND.8 VSYS VBUS 3V3',
  'wokwi-esp32-devkit-v1':
    'VIN GND.2 D13 D12 D14 D27 D26 D25 D33 D32 D35 D34 VN VP EN 3V3 GND.1 D15 D2 D4 RX2 TX2 D5 D18 D19 D21 RX0 TX0 D22 D23',
  'wokwi-resistor': '1 2',
  'wokwi-led': 'A C',
  'wokwi-rgb-led': 'R COM G B',
  'wokwi-pushbutton': '1.l 2.l 1.r 2.r',
  'wokwi-pushbutton-6mm': '1.l 2.l 1.r 2.r',
  'wokwi-potentiometer': 'GND SIG VCC',
  'wokwi-slide-potentiometer': 'VCC SIG GND',
  'wokwi-slide-switch': '1 2 3',
  'wokwi-dip-switch-8': '1a 2a 3a 4a 5a 6a 7a 8a 8b 7b 6b 5b 4b 3b 2b 1b',
  'wokwi-buzzer': '1 2',
  'wokwi-servo': 'GND V+ PWM',
  'wokwi-hc-sr04': 'VCC TRIG ECHO GND',
  'wokwi-dht22': 'VCC SDA NC GND',
  'wokwi-pir-motion-sensor': 'VCC OUT GND',
  'wokwi-photoresistor-sensor': 'VCC GND DO AO',
  'wokwi-gas-sensor': 'AOUT DOUT GND VCC',
  'wokwi-ntc-temperature-sensor': 'GND VCC OUT',
  'wokwi-hx711': 'VCC DT SCK GND',
  'wokwi-mpu6050': 'INT AD0 XCL XDA SDA SCL GND VCC',
  'wokwi-ds1307': 'GND 5V SDA SCL SQW',
  'wokwi-lcd1602': 'VSS VDD V0 RS RW E D0 D1 D2 D3 D4 D5 D6 D7 A K',
  'board-ssd1306': 'GND VCC SCL SDA',
  'wokwi-membrane-keypad': 'R1 R2 R3 R4 C1 C2 C3 C4',
  'wokwi-analog-joystick': 'VCC VERT HORZ SEL GND',
  'wokwi-ky-040': 'CLK DT SW VCC GND',
  'wokwi-ir-receiver': 'GND VCC DAT',
  'wokwi-relay-module': 'VCC GND IN',
  'wokwi-74hc595': 'DS SHCP STCP OE Q0 Q1 Q2 Q3 Q4 Q5 Q6 Q7 Q7S MR GND VCC',
};
test('every pin of every known part has a place, and no two share one', () => {
  for (const [type, { id }] of Object.entries(WOKWI_TYPES))
    for (const attrs of [{}, { common: 'cathode' }, { pins: 'i2c' }]) {
      const found = typeof id === 'function' ? id(attrs) : id;
      if (found) assert.ok(cat.get(found), type + ' ' + found);
    }
  for (const [type, list] of Object.entries(PINS)) {
    const { id, pins = {} } = WOKWI_TYPES[type];
    for (const attrs of [{}, { common: 'cathode' }]) {
      const def = cat.get(typeof id === 'function' ? id(attrs) : id),
        names = typeof pins === 'function' ? pins(attrs) : pins,
        seen = new Map();
      for (const name of list.split(' ')) {
        const pin = findPin(def, name, names);
        assert.ok(pin, `${type} ${name}`);
        if (!/GND|RESET|\.2$/.test(name) && !/\.2$/.test(seen.get(pin.n)))
          assert.ok(!seen.has(pin.n), `${type}: ${name} and ${seen.get(pin.n)}`);
        seen.set(pin.n, name);
      }
    }
  }
});
test('holes of a breadboard: half columns and rails are one piece', () => {
  assert.equal(holeGroup('46b.i'), '46b');
  assert.equal(holeGroup('46t.a'), '46t');
  assert.notEqual(holeGroup('46b.i'), holeGroup('46t.e'));
  assert.equal(holeGroup('bn.31'), 'bn');
  assert.notEqual(holeGroup('tp.1'), holeGroup('bp.1'));
});

const project = {
  version: 1,
  parts: [
    { type: 'wokwi-breadboard', id: 'bb1' },
    { type: 'wokwi-arduino-uno', id: 'uno' },
    { type: 'wokwi-led', id: 'led1', attrs: { color: 'green' } },
    { type: 'wokwi-resistor', id: 'r1', attrs: { value: '4700' } },
    { type: 'wokwi-relay-module', id: 'relay1' },
    { type: 'wokwi-tv', id: 'tv1' },
  ],
  connections: [
    ['uno:GND.2', 'bb1:bn.1', 'black', ['v0']],
    ['bb1:bn.15', 'led1:C', 'black', ['v0']],
    ['bb1:tn.49', 'bb1:bn.50', 'black', []],
    ['bb1:tn.3', 'relay1:GND', 'black', []],
    ['uno:5V', 'bb1:bp.1', 'red', []],
    ['bb1:bp.4', 'relay1:VCC', 'red', []],
    ['bb1:12b.g', 'uno:13', 'blue', []],
    ['r1:1', 'bb1:12b.h', '', ['$bb']],
    ['r1:2', 'bb1:18b.h', '', ['$bb']],
    ['led1:A', 'bb1:18b.g', '', ['$bb']],
    ['uno:7', 'relay1:IN', 'green', []],
    ['relay1:NO', 'tv1:VCC', 'red', []],
    ['uno:1', '$serialMonitor:RX', '', []],
  ],
};
test('a breadboard project arrives placed, routed and with the right nets', () => {
  const text = JSON.stringify(project);
  assert.ok(isWokwi(text) && !isWokwi('{"board":{}}') && !isWokwi('(export'));
  const { doc, notes, skipped, failed } = importWokwi(text, cat, 'void setup() {}\r\nvoid loop() {}');
  assert.deepEqual(failed, []);
  assert.ok(lvs(doc, cat).ok);
  assert.deepEqual(
    drc(doc, cat).filter(x => x.sev === 'error'),
    [],
  );
  const of = id => doc.parts.find(p => p.id === id),
    nets = netMap(doc),
    net = (id, pin) => nets.get(`${of(id).ref}.${cat.get(id).pins.find(p => p.name === pin).n}`);
  assert.equal(of('res-quarter').value, '4.7k');
  assert.equal(of('led-5mm').value, 'green');
  assert.equal(net('led-5mm', 'K'), 'GND');
  assert.equal(net('relay-module-1ch', 'GND'), 'GND');
  assert.equal(net('relay-module-1ch', 'VCC'), '5V');
  assert.equal(net('arduino-nano', 'D13'), nets.get(of('res-quarter').ref + '.1'));
  assert.equal(nets.get(of('res-quarter').ref + '.2'), net('led-5mm', 'A'));
  assert.equal(skipped.length, 1);
  assert.ok(
    notes.some(n => /became M\d, an Arduino Nano/.test(n)) && notes.some(n => /NO of .* screw terminal/.test(n)),
  );
  assert.equal(doc.programs.M1, 'void setup() {}\nvoid loop() {}');
});
test('hostile projects are refused or cleaned, never run', () => {
  assert.throws(() => importWokwi('{"parts":[],"connections":[]}', cat), /None of the parts/);
  assert.throws(() => importWokwi(JSON.stringify({ parts: Array(400).fill({}), connections: [] }), cat), /up to 150/);
  const { skipped } = importWokwi(
    JSON.stringify({
      parts: [
        { type: '__proto__', id: '<img>' },
        { type: 'constructor', id: 'x' },
        null,
        { type: 'wokwi-led', id: 'a' },
      ],
      connections: [null, [1, 2], ['a:A', 'zz:9'], ['a', 'b']].filter(Boolean),
    }),
    cat,
  );
  assert.equal(skipped.length, 3);
  assert.ok(!JSON.stringify(skipped).includes('<'));
});

// a zip archive with one stored and one packed file
function zip(files) {
  const local = [],
    central = [];
  let at = 0;
  for (const [name, text, packed] of files) {
    const raw = Buffer.from(text),
      data = packed ? zlib.deflateRawSync(raw) : raw,
      head = Buffer.alloc(30),
      entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(packed ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    local.push(head, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...local, ...central, end]));
}
test('zip archives: stored and packed files, damaged ones refused', async () => {
  const bytes = zip([
    ['diagram.json', '{"a":1}', false],
    ['sketch.ino', 'void setup() {}'.repeat(50), true],
    ['big.bin', 'x', false],
  ]);
  assert.ok(isZip(bytes));
  const files = await readZip(bytes, name => name !== 'big.bin');
  assert.deepEqual([...files.keys()], ['diagram.json', 'sketch.ino']);
  assert.equal(files.get('sketch.ino'), 'void setup() {}'.repeat(50));
  await assert.rejects(
    readZip(bytes.slice(0, 60), () => true),
    /damaged/,
  );
});
test('a damaged diagram.json is refused in words', () => {
  const parts = [{ type: 'wokwi-led', id: 'led1', attrs: {} }];
  for (const bad of [
    '{',
    'null',
    '{}',
    '{"parts":1}',
    JSON.stringify({ parts }),
    JSON.stringify({ parts, connections: [1] }),
  ])
    assert.throws(() => importWokwi(bad, cat), /Not a Wokwi diagram/, bad);
});
