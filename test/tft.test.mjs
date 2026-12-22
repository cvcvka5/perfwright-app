// Colour displays on SPI: the picture they show, by which way it gets there, and what is said when it does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erc } from '../src/core/checks.mjs';
import { compile } from '../src/core/compile.mjs';
import { Python, readPython } from '../src/core/python.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { exportSketch } from '../src/core/sketch.mjs';
import { Nano, readHex } from '../src/core/mcu.mjs';
import { cat, load, read, runSketch, show, wire } from './helpers.mjs';

const SMALL = { VCC: '5V', GND: 'GND', CS: 'D10', RESET: 'D9', A0: 'D8', SDA: 'D11', SCK: 'D13', LED: '3V3' },
  SQUARE = { VCC: '5V', GND: 'GND', CS: 'D10', RES: 'D9', DC: 'D8', SDA: 'D11', SCL: 'D13' },
  NARROW = { VIN: '5V', GND: 'GND', TFTCS: 'D10', RST: 'D9', DC: 'D8', MOSI: 'D11', SCK: 'D13' },
  LARGE = { Vin: '5V', GND: 'GND', CS: 'D10', 'D/C': 'D8', RST: 'D9', MOSI: 'D11', CLK: 'D13' };
const [RED, GREEN, BLUE, WHITE, BLACK] = ['ff0000', '00ff00', '0000ff', 'ffffff', '000000'];
// the colour of a dot on the glass
const at = (device, x, y) => {
  const { width, pixels } = device.picture();
  return [...pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 3)]
    .map(n => n.toString(16).padStart(2, '0'))
    .join('');
};
const program = (type, begin, body) =>
  `#include <Adafruit_GFX.h>\n#include <${type}.h>\n#include <SPI.h>\n${type} tft = ${type}(10, 8, 9);\nvoid setup() { tft.${begin}; ${body} }\nvoid loop() { }`;

test('each display shows a drawing the right way up and in the right colours, in all four rotations', () => {
  for (const [id, wires, type, begin, w, h] of [
    ['st7735-tft-18', SMALL, 'Adafruit_ST7735', 'initR(INITR_BLACKTAB)', 128, 160],
    ['st7789-13', SQUARE, 'Adafruit_ST7789', 'init(240, 240)', 240, 240],
    ['adafruit-tft-1-14', NARROW, 'Adafruit_ST7789', 'init(135, 240)', 135, 240],
    ['adafruit-ili9341-tft', LARGE, 'Adafruit_ILI9341', 'begin()', 240, 320],
  ])
    for (const turn of [0, 1, 2, 3]) {
      const device = show(
          id,
          wires,
          program(
            type,
            begin,
            `tft.setRotation(${turn}); tft.fillScreen(0x001F); tft.fillRect(0, 0, 9, 4, 0xF800);
             tft.drawPixel(tft.width() - 1, tft.height() - 1, tft.color565(0, 255, 0));`,
          ),
          1.8,
        ),
        { width, height } = device.picture(),
        name = `${id} ${turn}`;
      assert.deepEqual([width, height], turn % 2 ? [h, w] : [w, h], name);
      assert.deepEqual(
        [at(device, 0, 0), at(device, 8, 3), at(device, 9, 3), at(device, 8, 4), at(device, width - 1, height - 1)],
        [RED, RED, BLUE, BLUE, GREEN],
        name,
      );
    }
});
test('letters, shapes and pictures from the memory of the sketch', () => {
  const device = show(
    'st7735-tft-18',
    SMALL,
    program(
      'Adafruit_ST7735',
      'initR(INITR_BLACKTAB)',
      `tft.fillScreen(ST77XX_BLACK); tft.setTextColor(ST77XX_WHITE); tft.setTextSize(2); tft.print("I");
       tft.fillCircle(60, 80, 10, ST77XX_RED); tft.drawCircle(60, 120, 10, ST77XX_GREEN);
       static const uint16_t dots[] PROGMEM = {0xF800, 0x07E0, 0x001F, 0xFFFF}; tft.drawRGBBitmap(100, 100, dots, 2, 2);`,
    ),
    1.8,
  );
  // the I has its bar in the third column of five
  assert.deepEqual([at(device, 4, 6), at(device, 5, 6), at(device, 0, 6)], [WHITE, WHITE, BLACK]);
  assert.deepEqual(
    [at(device, 60, 71), at(device, 60, 68), at(device, 60, 120), at(device, 60, 110)],
    [RED, BLACK, BLACK, GREEN],
  );
  assert.deepEqual(
    [at(device, 100, 100), at(device, 101, 100), at(device, 100, 101), at(device, 101, 101)],
    [RED, GREEN, BLUE, WHITE],
  );
});
test('the tab of an ST7735: with the wrong one the picture is off by two and red is blue', () => {
  const device = show(
    'st7735-tft-18',
    SMALL,
    program('Adafruit_ST7735', 'initR(INITR_GREENTAB)', 'tft.fillScreen(ST77XX_RED);'),
    1.8,
  );
  assert.deepEqual([at(device, 1, 5), at(device, 2, 5)], [BLACK, BLUE]);
});
test('wrong wires, no power and a dark light are found', () => {
  const code = program('Adafruit_ST7735', 'initR(INITR_BLACKTAB)', 'tft.fillScreen(ST77XX_RED);'),
    said = wires => [...runSketch('st7735-tft-18', wires, code, 1.6).hints.keys()].join('\n');
  assert.equal(said(SMALL), '');
  assert.match(said({ ...SMALL, A0: 'D7' }), /its A0 pin is on D7, but the program uses D8/);
  assert.match(said({ ...SMALL, SDA: 'D13', SCK: 'D11' }), /its SCK pin is on D11, but the program uses D13/);
  assert.match(said({ ...SMALL, VCC: 'D2' }), /has no power/);
  const { LED, ...dark } = SMALL;
  assert.ok(LED);
  assert.equal(at(show('st7735-tft-18', dark, code, 1.8), 50, 50), BLACK);
  assert.match(
    [...runSketch('st7735-tft-18', SMALL, code.replace('tft.initR(INITR_BLACKTAB);', ''), 0.1).hints.keys()].join(),
    /needs initR\(INITR_BLACKTAB\) in setup/,
  );
});
test('a full screen takes the time it takes on a Nano, and data on other pins is much slower', () => {
  const time = pins => {
    const { said } = runSketch(
      'adafruit-ili9341-tft',
      pins ? { ...LARGE, MOSI: 'D3', CLK: 'D4' } : LARGE,
      `#include <Adafruit_ILI9341.h>\nAdafruit_ILI9341 tft(10, 8, ${pins ? '3, 4, ' : ''}9);\nvoid setup() { Serial.begin(9600); tft.begin(); long t = millis(); tft.fillScreen(ILI9341_RED); Serial.print(millis() - t); }\nvoid loop() { }`,
      pins ? 6 : 1.5,
    );
    return +said;
  };
  assert.ok(Math.abs(time(false) - 211) < 20, String(time(false)));
  assert.ok(time(true) > 4000);
});
test('a sketch that sends the bytes itself, with SPI.transfer', () => {
  const device = show(
    'st7735-tft-18',
    SMALL,
    `#include <SPI.h>
     void c(byte b) { digitalWrite(8, LOW); SPI.transfer(b); }
     void d(byte b) { digitalWrite(8, HIGH); SPI.transfer(b); }
     void setup() {
       pinMode(8, OUTPUT); pinMode(9, OUTPUT); pinMode(10, OUTPUT); digitalWrite(9, HIGH); digitalWrite(10, LOW); SPI.begin();
       c(0x01); delay(150); c(0x11); delay(150); c(0x3A); d(5); c(0x29);
       c(0x2A); d(0); d(10); d(0); d(19); c(0x2B); d(0); d(20); d(0); d(29); c(0x2C); digitalWrite(8, HIGH);
       for (int i = 0; i < 100; i++) SPI.transfer16(0xF800);
       digitalWrite(10, HIGH); SPI.transfer(0x55);
     }
     void loop() { }`,
    0.6,
  );
  assert.deepEqual(
    [at(device, 10, 20), at(device, 19, 29), at(device, 9, 20), at(device, 20, 29), at(device, 10, 30)],
    [RED, RED, BLACK, BLACK, BLACK],
  );
});
test('MicroPython writes a whole frame at once', () => {
  const { net, sim } = load(
    wire(
      'st7789-13',
      { VCC: '3V3', GND: 'GND', CS: 'GP17', RES: 'GP3', DC: 'GP2', SDA: 'GP19', SCL: 'GP18' },
      { board: 'rpi-pico' },
    ),
  );
  const source = `
from machine import Pin, SPI
import time
spi = SPI(0, baudrate=40000000, sck=Pin(18), mosi=Pin(19))
cs, dc = Pin(17, Pin.OUT, value=1), Pin(2, Pin.OUT)
def send(command, *data):
    cs.value(0); dc.value(0); spi.write(bytes((command,)))
    if data: dc.value(1); spi.write(bytes(data))
    cs.value(1)
send(0x01); time.sleep_ms(150); send(0x11); time.sleep_ms(10)
send(0x3a, 0x55); send(0x36, 0); send(0x21); send(0x29)
send(0x2a, 0, 0, 0, 239); send(0x2b, 0, 0, 0, 239); send(0x2c)
frame = bytearray(b'\\xf8\\x00' * 240 * 120 + b'\\x00\\x1f' * 240 * 120)
cs.value(0); dc.value(1); spi.write(frame); cs.value(1)
`;
  const vm = new Python(readPython(source, 'micropython'), sim, { ...net.mcu, now: () => 0 }, () => {});
  vm.run(1);
  const [{ device }] = vm.displays;
  assert.deepEqual(
    [at(device, 0, 0), at(device, 239, 119), at(device, 0, 120), at(device, 239, 239)],
    [RED, RED, BLUE, BLUE],
  );
});
test('Auto wires them as the examples of the libraries do, and the sketch draws on them', () => {
  for (const [what, line] of [
    ['ST7735 with Arduino', 'Adafruit_ST7735 displayM2(10, 8, 9);'],
    ['ST7789 with Arduino', 'Adafruit_ST7789 displayM2(10, 8, 9);'],
    ['ILI9341 with Arduino', 'Adafruit_ILI9341 displayM2(10, 9, 8);'],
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
test('a compiled program fills the screen over the SPI hardware', () => {
  const { net, sim } = load(wire('st7735-tft-18', SMALL)),
    { program } = readHex(String(read('firmware/tft.hex')));
  const out = [],
    nano = new Nano(program, sim, net.mcu, byte => out.push(byte));
  nano.run(0.45);
  assert.equal(String.fromCharCode(...out), 'done');
  const [{ device }] = nano.displays;
  assert.deepEqual([at(device, 0, 0), at(device, 127, 159), device.taken], [RED, RED, 40976]);
});
