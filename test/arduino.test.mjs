import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { boardOf } from '../src/core/boards.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { exportSketch } from '../src/core/sketch.mjs';
import { compile } from '../src/core/compile.mjs';
import { Sketch } from '../src/core/arduino.mjs';
const read = f => fs.readFileSync(new URL(f, import.meta.url));
const x = (await WebAssembly.instantiate(read('../sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {}))
  .instance.exports;
const alone = (source, seconds = 1, input = '') => {
  let out = '';
  const program = compile(source),
    s = new Sketch(
      program,
      { step() {}, pin() {}, volts: () => new Float64Array(9) },
      { pins: [], gnd: 0, board: boardOf('arduino-nano') },
      b => {
        out += String.fromCharCode(b);
      },
    );
  if (input) s.send(input);
  s.run(seconds);
  return { s, out, program };
};
const setup = body => `void setup() {\n${body}\n}\nvoid loop() { }`;
function boot(doc, source, { cm = 20, ...state } = {}) {
  const net = simNetlist(doc, cat, state, { mcu: true }),
    bytes = new TextEncoder().encode(net.text),
    at = x.sim_buffer(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0, net.text);
  const volts = () => new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
    sim = { step: s => assert.equal(x.sim_step(1, s), 0), pin: (e, v, o) => x.sim_pin(e, v, o), volts };
  let out = '';
  for (const s of net.mcu.sonars) s.cm = () => cm;
  for (const d of net.mcu.i2c) d.now = () => new Date(2026, 1, 3, 4, 5, 6).getTime();
  const nano = new Sketch(compile(source), sim, net.mcu, b => {
    out += String.fromCharCode(b);
  });
  return {
    net,
    nano,
    v: n => volts()[net.nodes[n]],
    amps: i => new Float64Array(x.memory.buffer, x.sim_currents(), 600)[i],
    serial: () => out,
  };
}
const leg = (ref, id, name) => ref + '.' + cat.get(id).pins.find(p => p.name === name).n,
  m = name => leg('M1', 'arduino-nano', name);
const board = (parts, nets) => {
  let d = addPart(newDoc(80, 50), cat, 'arduino-nano', 2, 2);
  for (const [id, px, py, v] of parts) {
    d = addPart(d, cat, id, px, py);
    if (v) d.parts.at(-1).value = v;
  }
  d.nets = Object.entries(nets).map(([name, pins]) => ({ name, pins }));
  return d;
};

// The .txt files are what the same sketches print on an emulated Nano after the real Arduino compiler.
for (const name of ['types', 'text', 'time'])
  test(`prints what a real Arduino prints: ${name}`, () =>
    assert.equal(
      alone(String(read(`sketches/${name}.ino`)), 2).out.replaceAll('\r\n', '\n'),
      String(read(`sketches/${name}.txt`)),
    ));

test('mistakes are explained, with the line', () => {
  for (const [source, line, why] of [
    [setup('int a = 5\n a = 6;'), 2, /semicolon is missing after 5/],
    [setup('digitalwrite(5, HIGH);'), 2, /Did you mean digitalWrite/],
    [setup('int counter = 1; countr = 2;'), 2, /Did you mean counter/],
    ['void setup() { if (1) { }\nvoid loop() { }', 2, /missing above/],
    [setup("Serial.println('hello');"), 2, /needs " instead/],
    [setup('Servo s;'), 2, /#include <Servo.h>/],
    ['#include <FastLED.h>\n', 1, /not available here/],
    ['#define LED 13;\n' + setup('pinMode(LED, OUTPUT);'), 1, /no semicolon/],
    ['digitalWrite(3, HIGH);\n', 1, /inside setup/],
    ['void setup() { }', 1, /void loop\(\)/],
    [setup('for (int i = 0, i < 5, i++) { }'), 2, /separated with ;/],
    [setup('int a = 1; else a = 2;'), 2, /no if/],
    ['long big[600];\n' + setup(''), 1, /2048 bytes/],
    ['const int a = 5;\n' + setup('a = 6;'), 3, /constant/],
    [setup('switch (1) { case 1: break; case 1: break; }'), 2, /twice/],
    [setup('PORTB = 5;'), 2, /pinMode and digitalWrite/],
  ])
    assert.throws(
      () => compile(source),
      e => e.line === line && why.test(e.message),
      source,
    );
});
test('suspicious lines get a warning', () => {
  for (const [body, why] of [
    ['delay(60 * 1000);', /does not fit in int/],
    ['int a = 1; if (a = 2) a = 3;', /write ==/],
    ['int a = 1; if (a == 2); a = 3;', /always run/],
    ['float f = 1 / 2;', /is 0/],
    ['int t = millis();', /unsigned long/],
    ['char a[] = "x"; if (a == "x") { }', /strcmp/],
    ['Serial.println(1);', /Serial.begin/],
  ]) {
    const w = compile(setup(body)).warnings;
    assert.equal(w.length, 1, body + JSON.stringify(w));
    assert.match(w[0].text, why);
    assert.equal(w[0].line, 2);
  }
  assert.deepEqual(
    compile(setup('Serial.begin(9600); byte b = -1; unsigned long t = millis(); if (t - 5 > 60000UL) b = 0xFF;'))
      .warnings,
    [],
  );
});
test('a sketch stops where a real one would misbehave', () => {
  for (const [source, why] of [
    [setup('int a[3]; int i = 3;\n a[i] = 1;'), /Index 3 is outside a\[3\]/],
    [setup('int a = 0;\n int b = 5 / a;'), /divides by zero/],
    [setup('char *p = 0;\n *p = 1;'), /NULL/],
  ])
    assert.throws(
      () => alone(source),
      e => e.line === 3 && why.test(e.message),
    );
  assert.throws(() => alone('void f() { f(); }\n' + setup('f();')), /calling itself/);
});
test('stepping, breakpoints and variables', () => {
  const { s } = alone('int n = 1;\nvoid setup() { }\nvoid loop() {\n  int twice = n * 2;\n  n++;\n  delay(10);\n}', 0);
  s.breaks.add(5);
  s.run(1);
  assert.ok(s.paused);
  assert.equal(s.line, 5);
  const v = s.variables();
  assert.deepEqual([v.fn, v.locals[0].name, v.locals[0].value, v.globals[0].value], ['loop', 'twice', '2', '1']);
  s.step();
  s.run(1);
  assert.equal(s.line, 6);
  assert.equal(s.variables().globals[0].value, '2');
  s.resume();
  s.run(1);
  assert.equal(s.line, 5);
  assert.equal(s.variables().locals[0].value, '4');
  assert.ok(Math.abs(s.cycles / 16e6 - 0.01) < 1e-3);
  s.breaks.clear();
  s.resume();
  s.run(0.1);
  assert.ok(!s.paused);
  s.pause();
  s.run(1);
  assert.ok(s.paused);
});
test('serial input', () =>
  assert.equal(
    alone(
      "void setup() { Serial.begin(9600); Serial.setTimeout(20); }\nvoid loop() { if (Serial.available()) { int n = Serial.parseInt(); String s = Serial.readStringUntil('\\n'); s.trim(); Serial.println(n * 2); Serial.println(s); } }",
      0.5,
      '21 on\n',
    ).out,
    '42\r\non\r\n',
  ));

test('pins drive the board: button, LED, PWM through a filter, interrupt', () => {
  const d = board(
    [
      ['tact-6x6', 20, 2],
      ['res-quarter', 26, 2, '330'],
      ['led-5mm', 34, 2],
      ['res-quarter', 26, 8, '1k'],
      ['cap-elec-16', 38, 8, '10u'],
    ],
    {
      GND: [m('GND'), 'SW1.2', 'D1.2', 'C1.2'],
      BTN: [m('D2'), 'SW1.1'],
      OUT: [m('D3'), 'R1.1'],
      LEDNET: ['R1.2', 'D1.1'],
      PWM: [m('D9'), 'R2.1'],
      SMOOTH: ['R2.2', 'C1.1', m('A0')],
    },
  );
  const b = boot(
    d,
    'volatile int hits = 0;\nvoid hit() { hits++; }\nvoid setup() { Serial.begin(9600); pinMode(2, INPUT_PULLUP); pinMode(3, OUTPUT); attachInterrupt(digitalPinToInterrupt(2), hit, FALLING); analogWrite(9, 128); }\nvoid loop() { digitalWrite(3, digitalRead(2) == LOW ? HIGH : LOW); if (millis() > 400) { Serial.print(hits); Serial.print(" "); Serial.println(analogRead(A0)); while (true); } }',
  );
  b.nano.run(0.05);
  assert.ok(b.v('BTN') > 4.5);
  assert.ok(b.v('OUT') < 0.1);
  const sw = b.net.items.find(i => i.kind === 'button').index;
  x.sim_switch(sw, 1);
  b.nano.run(0.01);
  assert.ok(b.v('OUT') > 4.5);
  const i = b.amps(b.net.items.find(i => i.kind === 'led').index);
  assert.ok(i > 0.005 && i < 0.012, String(i));
  x.sim_switch(sw, 0);
  b.nano.run(0.4);
  const [, hits, level] = /^(\d+) (\d+)/.exec(b.serial());
  assert.equal(hits, '1');
  assert.ok(Math.abs(level - 512) < 40, level);
  assert.deepEqual([...b.nano.hints.keys()], []);
});
test('it says when the code and the wiring disagree', () => {
  const d = board(
      [
        ['res-quarter', 26, 2, '330'],
        ['led-5mm', 34, 2],
      ],
      { GND: [m('GND'), 'D1.2'], OUT: [m('D3'), 'R1.1'], LEDNET: ['R1.2', 'D1.1'] },
    ),
    b = boot(d, setup('digitalWrite(3, HIGH);\npinMode(7, OUTPUT);\npinMode(4, OUTPUT); analogWrite(4, 99);'));
  b.nano.run(0.01);
  const h = [...b.nano.hints].map(([t, l]) => l + ' ' + t);
  assert.match(h[0], /^2 pinMode\(3, OUTPUT\) is missing/);
  assert.match(h[1], /^3 D7 is not connected/);
  assert.ok(h.some(t => /D4 has no PWM/.test(t)));
});
test('distance sensor, servo and buzzer', () => {
  const sonar = boot(
    withBoard('HC-SR04 with Arduino', cat).doc,
    exportSketch(withBoard('HC-SR04 with Arduino', cat).doc, cat).text,
    { cm: 57 },
  );
  sonar.nano.run(1.2);
  assert.match(sonar.serial(), / cm 5[67]\r\n/);
  const d = board(
    [
      ['servo-sg90', 20, 2],
      ['buzzer-passive', 30, 2],
    ],
    {
      GND: [m('GND'), leg('M2', 'servo-sg90', 'GND'), 'BZ1.2'],
      '5V': [m('5V'), leg('M2', 'servo-sg90', 'VCC')],
      S: [m('D9'), leg('M2', 'servo-sg90', 'SIG')],
      B: [m('D5'), 'BZ1.1'],
    },
  );
  const refs = d.parts.map(p => p.ref);
  for (const n of d.nets) n.pins = n.pins.map(p => p.replace('M2.', refs[1] + '.').replace('BZ1.', refs[2] + '.'));
  const b = boot(
    d,
    '#include <Servo.h>\nServo s;\nvoid setup() { s.attach(9); s.write(45); tone(5, 880, 200); }\nvoid loop() { }',
  );
  b.nano.run(0.1);
  assert.ok(Math.abs(b.nano.servos[0].angle - 45) < 1, String(b.nano.servos[0].angle));
  assert.ok(Math.abs(b.nano.pitch(b.nano.tones[0]) - 880) < 12);
  b.nano.run(0.2);
  assert.equal(b.nano.pitch(b.nano.tones[0]), 0);
});
const onBus = id => {
  const d = board([[id, 40, 5]], {}),
    ref = d.parts[1].ref,
    p = re => ref + '.' + cat.get(id).pins.find(q => re.test(q.name)).n;
  d.nets = [
    { name: 'GND', pins: [m('GND'), p(/^GND/)] },
    { name: '5V', pins: [m('5V'), p(/^(VCC|VDD|VIN)/)] },
    { name: 'SDA', pins: [m('A4'), p(/^SDA/)] },
    { name: 'SCL', pins: [m('A5'), p(/^SCL/)] },
  ];
  return d;
};
test('libraries: LCD, OLED, clock and a bus scan', () => {
  const lcd = boot(
    onBus('lcd-1602-i2c'),
    '#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);\nvoid setup() { lcd.init(); lcd.backlight(); lcd.print("Hello"); lcd.setCursor(3, 1); lcd.print(21.5); lcd.write(\'C\'); }\nvoid loop() { }',
  );
  lcd.nano.run(0.2);
  assert.deepEqual(lcd.nano.devices[0].device.lines(), ['Hello           ', '   21.50C       ']);
  assert.ok(lcd.nano.devices[0].device.light);
  const oled = boot(
    onBus('ssd1306-i2c-gnd-vcc'),
    '#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(128, 64, &Wire, -1);\nvoid setup() { if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) while (true); display.clearDisplay(); display.fillRect(10, 20, 5, 4, SSD1306_WHITE); display.setTextColor(WHITE); display.print("I"); display.display(); }\nvoid loop() { }',
  );
  oled.nano.run(0.3);
  const dev = oled.nano.devices[0].device;
  let lit = 0;
  for (let y = 16; y < 64; y++) for (let k = 0; k < 128; k++) lit += dev.lit(k, y) ? 1 : 0;
  assert.equal(lit, 20);
  assert.ok(dev.lit(10, 20) && dev.lit(14, 23) && !dev.lit(15, 23));
  assert.ok(dev.lit(2, 3));
  const id = 'ds3231-rtc',
    rtc = boot(
      onBus(id),
      '#include <RTClib.h>\n#include <Wire.h>\nRTC_DS3231 rtc;\nvoid setup() { Serial.begin(9600); rtc.begin(); DateTime now = rtc.now(); Serial.println(now.year()); Serial.println(now.hour()); rtc.adjust(DateTime(2030, 5, 6, 7, 8, 9)); Serial.println(rtc.now().timestamp()); for (byte a = 8; a < 120; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) Serial.println(a, HEX); } }\nvoid loop() { }',
    );
  rtc.nano.run(0.5);
  assert.equal(rtc.serial(), '2026\r\n4\r\n2030-05-06T07:08:09\r\n68\r\n');
});
test('the starter sketch of every board compiles', () => {
  let n = 0;
  for (const p of cat.parts) {
    if (!['sensor', 'module', 'display', 'motor'].includes(p.cat)) continue;
    let d;
    try {
      d = withBoard(p.name + ' with Arduino', cat)?.doc;
    } catch {
      continue;
    }
    const s = d && exportSketch(d, cat);
    if (!s?.text) continue;
    assert.doesNotThrow(() => compile(s.text), p.id + '\n' + s.text);
    n++;
  }
  assert.ok(n > 10, String(n));
});

// the Uno, a bare ATmega328P and an ATtiny85 run sketches with their own pin numbers
for (const [id, pin, sketchPin] of [
  ['arduino-uno', 'D9', '9'],
  ['atmega328p', 'PB1', '9'],
  ['attiny85', 'PB3', '3'],
])
  test(`an LED on ${id} lights when the sketch drives its pin`, () => {
    let d = addPart(newDoc(80, 50), cat, id, 2, 2);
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
    const run = boot(d, setup(`pinMode(${sketchPin}, OUTPUT); digitalWrite(${sketchPin}, HIGH);`));
    run.nano.run(0.1);
    assert.ok(run.v('A') > 1.5, `${run.v('A')} V, ${JSON.stringify([...run.nano.hints])}`);
  });

test('an ATtiny85 numbers its analog, PWM and missing pins its own way', () => {
  const tiny = boardOf('attiny85');
  const s = new Sketch(
    compile(setup('pinMode(5, OUTPUT);')),
    { step() {}, pin() {}, volts: () => new Float64Array(9) },
    { pins: [], gnd: 0, board: tiny },
    () => {},
  );
  assert.throws(() => s.run(1), /pins 0 to 4/);
  assert.equal(s.channel(15), 2); // A1 is PB2
  assert.equal(s.channel(2), 4); // analogRead(2) is A2, PB4
});
