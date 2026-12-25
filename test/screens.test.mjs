import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expected, makeRunner } from '../src/core/bench.mjs';
import { erc } from '../src/core/checks.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { exportSketch } from '../src/core/sketch.mjs';
import { compile } from '../src/core/compile.mjs';
import { Sketch } from '../src/core/arduino.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { cat, engine, load, runSketch, show, wire } from './helpers.mjs';

const setup = (top, body) => `${top}\nvoid setup() {\n${body}\n}\nvoid loop() { }`;
const POWER = { VSS: 'GND', VDD: '5V', RW: 'GND', A: '5V', K: 'GND' };

test('character display with four wires', () => {
  const wires = { ...POWER, VO: 'GND', RS: 'D12', E: 'D11', D4: 'D5', D5: 'D4', D6: 'D3', D7: 'D2' };
  const code = setup(
    '#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);',
    'lcd.begin(16, 2); lcd.print("Hello"); lcd.print(-12); lcd.print(" "); lcd.print(3.14159, 3); lcd.setCursor(2, 1); lcd.print(255, HEX); lcd.print(\'!\'); lcd.write(65);',
  );
  const lcd = show('lcd-1602', wires, code, 0.3);
  assert.deepEqual(lcd.lines(), ['Hello-12 3.142  ', '  FF!A          ']);
  assert.ok(lcd.light);
  assert.deepEqual(show('lcd-1602', { ...wires, VO: '5V' }, code, 0.3).lines(), [' '.repeat(16), ' '.repeat(16)]);
});
// Half way, the trimmer leaves 2.5 V and the screen looks broken before the program is even suspected.
test('the trimmer on an LCD contrast pin starts where the letters can be read, either way round', () => {
  for (const [first, last, usual] of [
    ['5V', 'GND', 0.9],
    ['GND', '5V', 0.1],
  ]) {
    let doc = wire('lcd-1602', { VSS: 'GND', VDD: '5V', VO: 'SET' });
    doc = addPart(doc, cat, 'pot-trimmer-3296', 60, 40);
    const pot = doc.parts.at(-1).ref;
    for (const [n, name] of [
      [1, first],
      [2, 'SET'],
      [3, last],
    ])
      doc.nets.find(net => net.name === name).pins.push(`${pot}.${n}`);
    assert.equal(load(doc).net.items.find(item => item.kind === 'pot').usual, usual);
  }
});
test('character display with eight wires, 20 x 4', () => {
  const data = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['D' + i, 'D' + (2 + i)]));
  const lcd = show(
    'lcd-2004',
    { ...POWER, V0: 'GND', RS: 'D12', E: 'D11', ...data },
    setup(
      '#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 2, 3, 4, 5, 6, 7, 8, 9);',
      'lcd.begin(20, 4); for (int i = 0; i < 4; i++) { lcd.setCursor(i, i); lcd.print("row "); lcd.print(i); }',
    ),
    0.3,
  );
  assert.deepEqual(
    lcd.lines().map(line => line.trimEnd()),
    ['row 0', ' row 1', '  row 2', '   row 3'],
  );
});
test('TM1637: four digits, a minus and the colon', () => {
  const wires = { CLK: 'D2', DIO: 'D3', VCC: '5V', GND: 'GND' },
    code = body =>
      setup('#include <TM1637Display.h>\nTM1637Display display(2, 3);', `display.setBrightness(5); ${body}`);
  assert.deepEqual(
    show('tm1637-display', wires, code('display.showNumberDec(1234);'), 0.4).segments(),
    [0x06, 0x5b, 0x4f, 0x66],
  );
  assert.deepEqual(
    show('tm1637-display', wires, code('display.showNumberDec(-7);'), 0.4).segments(),
    [0, 0, 0x40, 0x07],
  );
  assert.deepEqual(show('tm1637-display', wires, code('display.showNumberDecEx(830, 0x40, true);'), 0.4).segments(), [
    0x3f,
    0x7f | 0x80,
    0x4f,
    0x3f,
  ]);
  assert.deepEqual(
    show('tm1637-display', { ...wires, CLK: 'D3', DIO: 'D2' }, code('display.showNumberDec(1234);'), 0.4).segments(),
    [0, 0, 0, 0],
  );
});
test('MAX7219: dots, digits and switching off', () => {
  const wires = { VCC: '5V', GND: 'GND', DIN: 'D12', CLK: 'D11', CS: 'D10' },
    code = body =>
      setup(
        '#include <LedControl.h>\nLedControl lc = LedControl(12, 11, 10, 1);',
        `lc.shutdown(0, false); lc.setIntensity(0, 8); lc.clearDisplay(0); ${body}`,
      );
  assert.deepEqual(
    show(
      'max7219-matrix',
      wires,
      code('lc.setLed(0, 2, 0, true); lc.setLed(0, 2, 7, true); lc.setRow(0, 7, B00111100);'),
      0.4,
    ).dots(),
    [0, 0, 0x81, 0, 0, 0, 0, 0x3c],
  );
  assert.deepEqual(
    show('max7219-matrix', wires, code('lc.setRow(0, 0, 255); lc.shutdown(0, true);'), 0.4).dots(),
    Array(8).fill(0),
  );
});
test('Auto wires displays the way their libraries expect, and the sketch fits', () => {
  for (const [what, line] of [
    ['LCD 1602 with Arduino', 'LiquidCrystal displayM2(12, 11, 5, 4, 3, 2);'],
    ['TM1637 with Arduino', 'TM1637Display displayM2(2, 3);'],
    ['MAX7219 matrix with Arduino', 'LedControl displayM2(11, 13, 10, 1);'],
  ]) {
    const { doc } = withBoard(what, cat),
      { text } = exportSketch(doc, cat);
    assert.ok(text.includes(line), text);
    compile(text);
    assert.deepEqual(
      erc(doc, cat).filter(issue => issue.sev !== 'info'),
      [],
      what,
    );
  }
});
test('a seven-segment digit: each segment is an LED between its pin and the common pin', () => {
  for (const [id, common, on, off] of [
    ['sevenseg-1d-cc', 'CC', '5V', 'GND'],
    ['sa56-11', 'CA', 'GND', '5V'],
  ]) {
    let doc = addPart(newDoc(40, 24), cat, id, 20, 5);
    doc = addPart(doc, cat, 'res-quarter', 3, 5, 0, '330');
    const pin = name => doc.parts[0].ref + '.' + cat.get(id).pins.find(q => q.name.toUpperCase() === name).n;
    doc.nets = [
      { name: on, pins: ['R1.1'] },
      { name: off, pins: [pin(common)] },
      { name: 'SEG', pins: ['R1.2', pin('G')] },
    ];
    const { volts } = expected(doc, cat, makeRunner(engine));
    assert.ok(Math.abs(Math.abs(volts.SEG.mean - (off === '5V' ? 5 : 0)) - 2) < 0.1, `${id} ${volts.SEG.mean}`);
  }
});

test('the sketch written for an I2C display writes on it, not only scans the bus', () => {
  for (const what of [
    'LCD1602 with I2C backpack with Arduino',
    'SSD1306 OLED GND VCC with Arduino',
    'SH1106 OLED with Arduino',
  ]) {
    const { doc } = withBoard(what, cat),
      { net, sim } = load(doc),
      sketch = new Sketch(compile(exportSketch(doc, cat).text), sim, net.mcu, () => {});
    sketch.run(1.5);
    const [{ device }] = sketch.displays;
    if (device.lines)
      assert.deepEqual(
        device.lines().map(line => line.trim()),
        ['Hello', '2'],
        what,
      );
    else
      assert.ok(
        [...Array(128 * 64).keys()].some(i => device.lit(i % 128, i >> 7)),
        what,
      );
  }
});

// Three wires of its own, so it listens like a display instead of answering on I2C.
test('DS1302: keeps the time it is given and reads it back', () => {
  const wires = { VCC2: '5V', VCC1: 'GND', GND: 'GND', CE: 'D7', IO: 'D6', SCLK: 'D5' };
  const code = setup(
    '#include <DS1302.h>\nDS1302 rtc(7, 6, 5);',
    'Serial.begin(9600); rtc.writeProtect(false); rtc.halt(false); rtc.setTime(23, 59, 58); rtc.setDate(31, 12, 2030); Time t = rtc.getTime(); Serial.print(t.hour); Serial.print(":"); Serial.print(t.min); Serial.print(" "); Serial.print(t.date); Serial.print("."); Serial.print(t.mon); Serial.print("."); Serial.println(t.year);',
  );
  assert.match(runSketch('ds1302', wires, code, 0.5).said, /^23:59 31\.12\.2030/);
});
test('DS1302: a stopped clock stands still, and write protect holds the time', () => {
  const wires = { VCC2: '5V', VCC1: 'GND', GND: 'GND', CE: 'D7', IO: 'D6', SCLK: 'D5' };
  const code = setup(
    '#include <DS1302.h>\nDS1302 rtc(7, 6, 5);',
    'Serial.begin(9600); rtc.setTime(10, 20, 30); rtc.halt(true); rtc.writeProtect(true); rtc.setTime(1, 2, 3); delay(2000); Time t = rtc.getTime(); Serial.print(t.hour); Serial.print(":"); Serial.print(t.min); Serial.print(":"); Serial.println(t.sec);',
  );
  assert.match(runSketch('ds1302', wires, code, 2.5).said, /^10:20:30/);
});
