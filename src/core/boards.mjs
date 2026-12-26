// The boards that run code in the simulator: their pins, levels and language.

// io: pins the code can use. rails: supply pins it feeds from USB. high, above, below: the level of an output, and what an
// input takes for high and low. ohms, pull: strength of an output and of the built-in pull resistor. top: full scale of the converter.
// bus, spi, analog: the usual pins for I2C and SPI, and those that measure. keep: pins to leave free as long as others are. ties: resistors the board has itself, as [pin, supply pin, ohms]. feeds: supply pins behind a diode.
// What the pins stand. stands: volts on a pin, and `tough` the volts for the pins in its pattern while the board has power. each, all: mA of one
// output, and of all outputs together. gives: mA a supply pin has for other parts. Sources: Arduino Nano pinout and ATmega328P datasheet 28.1;
// RP2040 datasheet 5.5.3 and Pico datasheet 2.1; RP2350 datasheet 14.8.2 and 14.9 and Pico 2 datasheet 3.1; Raspberry Pi hardware documentation, "Outputs".
const NANO = {
  name: 'Arduino Nano',
  language: 'arduino',
  io: /^[DA]\d+$/,
  rails: { '5V': 5, '3V3': 3.3 },
  high: 5,
  above: 3,
  below: 1.5,
  top: 5,
  ohms: 25, // ATmega328P data: pull-ups are 20 to 50 kohm
  pull: 35e3,
  bus: { SDA: 'A4', SCL: 'A5' },
  spi: { SCK: 'D13', MOSI: 'D11', MISO: 'D12', CS: 'D10' },
  analog: ['A0', 'A1', 'A2', 'A3'],
  keep: /^(D0|D1|D13|A4|A5)$/,
  led: 'D13',
  stands: 5.5,
  each: 20,
  all: 200,
  gives: { '3V3': 50 },
};
// A bare chip is fed where a programmer would feed it. `code` gives the Arduino names of its own pin names.
const span = (port, from, to, arduino, first) =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [port + (from + i), arduino + (first + i)]));
const MEGA328 = {
  ...NANO,
  name: 'ATmega328P',
  rails: { VCC: 5, AVCC: 5 },
  gives: {},
  keep: /^(D0|D1|A4|A5)$/,
  led: undefined,
  code: { ...span('PD', 0, 7, 'D', 0), ...span('PB', 0, 5, 'D', 8), ...span('PC', 0, 5, 'A', 0) },
};
// The 5 V Pro Mini: the same chip and pin numbers as the Nano, without its USB and 3.3 V parts
const PROMINI = { ...NANO, name: 'Arduino Pro Mini', rails: { VCC: 5 }, gives: {}, code: { TXO: 'D0', RXI: 'D1' } };
// Arduino numbers as in the ATTinyCore package: 0 to 4 are PB0 to PB4
const TINY85 = {
  ...NANO,
  name: 'ATtiny85',
  tiny: true,
  io: /^D[0-4]$/,
  rails: { VCC: 5 },
  gives: {},
  bus: { SDA: 'D0', SCL: 'D2' },
  spi: { SCK: 'D2', MOSI: 'D1', MISO: 'D0', CS: 'D3' },
  analog: ['D2', 'D4', 'D3'], // A1, A2, A3
  keep: /^D[02]$/,
  led: undefined,
  code: span('PB', 0, 4, 'D', 0),
};
const RASPBERRY = { io: /^GP\d+$/, high: 3.3, above: 2, below: 0.8, top: 3.3, ohms: 40, pull: 55e3, stands: 3.6 };
// The LED of the W models hangs on the radio chip, so it has no GPIO number.
const pico = (name, led) => ({
  ...RASPBERRY,
  name,
  language: 'micropython',
  rails: { VBUS: 5, '3V3': 3.3 },
  feeds: [['VBUS', 'VSYS']],
  bus: { SDA: 'GP4', SCL: 'GP5' },
  spi: { SCK: 'GP18', MOSI: 'GP19', MISO: 'GP16', CS: 'GP17' },
  analog: ['GP26', 'GP27', 'GP28'],
  keep: /^GP([0145]|1[6-9]|2[678])$/,
  led,
  each: 12, // the strongest setting; not a hard limit, but nothing is promised above it
  all: 50,
  gives: { '3V3': 300 },
});
// GP0 to GP22 of the RP2350 stand 5 V, the pins that measure do not
const pico2 = (name, led) => ({ ...pico(name, led), all: 100, tough: [/^GP(\d|1\d|2[0-2])$/, 5.5] });
const PI = {
  ...RASPBERRY,
  language: 'python',
  rails: { '5V': 5, '3V3': 3.3 },
  bus: { SDA: 'GP2', SCL: 'GP3' },
  spi: { SCK: 'GP11', MOSI: 'GP10', MISO: 'GP9', CS: 'GP8' },
  each: 16,
  all: 50,
  analog: [], // it cannot measure voltages
  keep: /^GP([0-3789]|1[0145])$/,
  ties: [
    ['GP2', '3V3', 1800],
    ['GP3', '3V3', 1800],
  ],
};
// ESP32 boards run MicroPython. A pin called IOn is GPn to the code. ADC pins are those of the first converter in
// Espressif's header tables. The levels and currents are the usual ones of the family, not limits from a datasheet.
// SCK, MOSI, MISO and CS can sit on any pin of an ESP32. These are the usual ones, moved where this app's I2C pins or a
// starting pin would be in the way.
const esp = (name, adc, bus, [sck, mosi, miso, cs], code = {}) => ({
  esp: true,
  name,
  language: 'micropython',
  io: /^GP\d+$/,
  rails: { '5V': 5, VIN: 5, '3V3': 3.3 }, // the DevKit V1 calls its USB 5 V pin VIN
  high: 3.3,
  above: 2.475,
  below: 0.825,
  top: 3.3,
  ohms: 40,
  pull: 45e3,
  stands: 3.6,
  each: 20,
  all: 200,
  gives: { '3V3': 500 },
  analog: adc.map(n => 'GP' + n),
  bus: { SDA: 'GP' + bus[0], SCL: 'GP' + bus[1] },
  spi: { SCK: 'GP' + sck, MOSI: 'GP' + mosi, MISO: 'GP' + miso, CS: 'GP' + cs },
  keep: /^$/,
  code,
});
const numbered = names => Object.fromEntries(Object.entries(names).map(([pin, n]) => [pin, 'GP' + n]));
// XIAO pads carry D numbers; these are the GPIOs behind them, from Seeed's pin maps
const xiao = gpio =>
  numbered(
    Object.fromEntries(
      gpio.map((n, i) => [
        ['D0', 'D1', 'D2', 'D3', 'D4/SDA', 'D5/SCL', 'D6/TX', 'D7/RX', 'D8/SCK', 'D9/MISO', 'D10/MOSI'][i],
        n,
      ]),
    ),
  );
// GPIOs behind the D pads of the XIAO RP2040, from Seeed's pin map
const XIAO_RP2040 = {
  ...pico('XIAO RP2040'),
  rails: { '5V': 5, '3V3': 3.3 },
  feeds: [],
  bus: { SDA: 'GP6', SCL: 'GP7' },
  spi: { SCK: 'GP2', MOSI: 'GP3', MISO: 'GP4', CS: 'GP28' },
  analog: ['GP26', 'GP27', 'GP28', 'GP29'],
  keep: /^GP[012367]$/,
  code: xiao([26, 27, 28, 29, 6, 7, 0, 1, 2, 4, 3]),
};
// ESP8266 boards in MicroPython: GPIO numbers behind the D labels. Their one analog input is not simulated.
const esp8266 = name => ({
  ...esp(
    name,
    [],
    [4, 5],
    [14, 13, 12, 15],
    numbered({
      D0: 16,
      D1: 5,
      D2: 4,
      D3: 0,
      D4: 2,
      D5: 14,
      D6: 12,
      D7: 13,
      D8: 15,
      'SCL/D1': 5,
      'SDA/D2': 4,
      'SCK/D5': 14,
      'MISO/D6': 12,
      'MOSI/D7': 13,
      'CS/D8': 15,
      RX: 3,
      TX: 1,
    }),
  ),
  each: 12,
  gives: { '3V3': 300 },
  keep: /^GP(0|1|2|3|15)$/,
});
const span1 = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const CLASSIC = numbered({ VP: 36, VN: 39 });
const DEVKIT_V1 = numbered({
  VP: 36,
  VN: 39,
  TX0: 1,
  RX0: 3,
  TX2: 17,
  RX2: 16,
  ...Object.fromEntries(
    [2, 4, 5, 12, 13, 14, 15, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35].map(n => ['D' + n, n]),
  ),
});
const S3 = numbered({ TX: 43, RX: 44 }),
  C3 = numbered({ TX: 21, RX: 20 });
const ESP = {
  'esp32-devkitc': esp('ESP32-DevKitC', [36, 39, 34, 35, 32, 33], [21, 22], [18, 23, 19, 27], CLASSIC),
  'esp32-devkit-v1': esp('ESP32 DevKit V1', [36, 39, 34, 35, 32, 33], [21, 22], [18, 23, 19, 27], DEVKIT_V1),
  'esp32-s2-devkitm-1': esp('ESP32-S2-DevKitM-1', span1(1, 10), [8, 9], [36, 35, 37, 34]),
  'esp32-s3-devkitc-1': esp('ESP32-S3-DevKitC-1', span1(1, 10), [8, 9], [12, 11, 13, 10], S3),
  'esp32-s3-devkitm-1': esp('ESP32-S3-DevKitM-1', span1(1, 10), [8, 9], [12, 11, 13, 10], S3),
  'esp32-c2-devkitm-1': esp('ESP32-C2 DevKitM-1', span1(0, 4), [4, 5], [6, 7, 2, 10]),
  'esp32-c3-devkitm-1': esp('ESP32-C3-DevKitM-1', span1(0, 4), [5, 6], [4, 7, 1, 10], C3),
  'esp32-c3-devkitc-02': esp('ESP32-C3-DevKitC-02', span1(0, 4), [5, 6], [4, 7, 1, 10], C3),
  'esp32-c5-devkitc-1': esp('ESP32-C5-DevKitC-1', span1(1, 6), [2, 3], [6, 8, 9, 10]),
  'esp32-c6-devkitc-1': esp('ESP32-C6-DevKitC-1', span1(0, 6), [6, 7], [21, 19, 20, 18]),
  'esp32-c6-devkitm-1': esp('ESP32-C6-DevKitM-1', span1(0, 6), [6, 7], [21, 19, 20, 18]),
  'esp32-c61-devkitc-1': esp('ESP32-C61-DevKitC-1', [1, 3, 4, 5], [2, 3], [22, 23, 24, 25]),
  'esp32-h2-devkitm-1': esp('ESP32-H2-DevKitM-1', span1(1, 5), [12, 22], [4, 5, 0, 1]),
  'esp32-p4-function-ev': esp('ESP32-P4-Function-EV-Board', [], [7, 8], [20, 21, 22, 23]),
  'seeed-xiao-esp32c3': esp(
    'XIAO ESP32-C3',
    [2, 3, 4],
    [6, 7],
    [8, 10, 9, 5],
    xiao([2, 3, 4, 5, 6, 7, 21, 20, 8, 9, 10]),
  ),
  'seeed-xiao-esp32s3': esp(
    'XIAO ESP32-S3',
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
    [5, 6],
    [7, 9, 8, 4],
    xiao([1, 2, 3, 4, 5, 6, 43, 44, 7, 8, 9]),
  ),
  'seeed-xiao-esp32c6': esp(
    'XIAO ESP32-C6',
    [0, 1, 2],
    [22, 23],
    [19, 18, 20, 21],
    xiao([0, 1, 2, 21, 22, 23, 16, 17, 19, 20, 18]),
  ),
};

const BOARDS = {
  ...ESP,
  'arduino-nano': NANO,
  'arduino-uno': { ...NANO, name: 'Arduino Uno' },
  atmega328p: MEGA328,
  'pro-mini': PROMINI,
  'sparkfun-pro-mini': PROMINI,
  'seeed-xiao-rp2040': XIAO_RP2040,
  'nodemcu-devkit-1.0': esp8266('NodeMCU (ESP8266)'),
  'wemos-d1-mini': esp8266('Wemos D1 mini (ESP8266)'),
  attiny85: TINY85,
  'rpi-pico': pico('Raspberry Pi Pico', 'GP25'),
  'rpi-pico-w': pico('Raspberry Pi Pico W', 'LED'),
  'rpi-pico-2': pico2('Raspberry Pi Pico 2', 'GP25'),
  'rpi-pico-2-w': pico2('Raspberry Pi Pico 2 W', 'LED'),
};
// a part's pins under the names that code uses for them
export function codePins(def, id) {
  return BOARDS[id]?.code ? { ...def, pins: def.pins.map(p => ({ ...p, name: codeName(id, p.name) })) } : def;
}
// Auto leaves alone the pins that decide how the chip starts, and those of its serial port and USB. Keeping one too
// many costs nothing, so the newer chips are listed generously.
for (const [chip, taken] of [
  [/^esp32-dev|^esp32-devkit/, [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 15, 34, 35, 36, 39]],
  [/s2|s3/, [0, 3, 19, 20, 43, 44, 45, 46]],
  [/c2/, [8, 9, 19, 20]],
  [/c3/, [2, 8, 9, 18, 19, 20, 21]],
  [/c5/, [2, 7, 11, 12, 13, 14, 25, 26, 27, 28]],
  [/c61/, [3, 4, 7, 8, 9, 10, 11, 12, 13]],
  [/c6(?!1)/, [4, 5, 8, 9, 12, 13, 15, 16, 17]],
  [/h2/, [2, 3, 8, 9, 23, 24, 25, 26, 27]],
  [/p4/, [24, 25, 34, 35, 36, 37, 38]],
])
  for (const [id, about] of Object.entries(BOARDS))
    if (about.esp && chip.test(id)) about.keep = new RegExp(`^GP(${taken.join('|')})$`);
export function codeName(id, name) {
  const about = BOARDS[id];
  return about?.code?.[name] || (about?.esp ? name.replace(/^IO(?=\d+$)/, 'GP') : name);
}
const isPi = id => /^rpi-(?!pico)/.test(id);

// what is known about a board, or undefined
export const boardOf = id => BOARDS[id] || (isPi(id) ? PI : undefined);
// the most volts a pin stands while the board has power
export const standsVolts = ({ stands, tough }, pin) => (tough?.[0].test(pin) ? tough[1] : stands);
const CPP = /^\s*(#include|void\s+(setup|loop)\s*\()/m,
  PYTHON = /^(from\s+[\w.]+\s+import\s|import\s+\w|def\s+\w+\(.*:|while\s.*:|for\s.*\sin\s.*:|print\()/m;
// whether a program can be in the language of a board; a text without any sign of a language can
export const speaks = (id, text) =>
  boardOf(id)?.language === 'arduino' ? !PYTHON.test(text) || CPP.test(text) : !CPP.test(text);
// the board of a project that runs code
export const brainsOf = doc => doc.parts.filter(part => boardOf(part.id));
// the board asked for by name, else the first one
export const brainOf = (doc, ref) => {
  const all = brainsOf(doc);
  return all.find(part => part.ref === ref) || all[0];
};
// Every board has its own program. One written before there was a board ('') belongs to the first.
export const programOf = (doc, ref) =>
  doc.programs?.[ref] ?? (ref === brainOf(doc)?.ref ? doc.programs?.[''] : undefined);
export function withProgram(doc, ref = '', text) {
  const programs = { ...doc.programs };
  if (ref === (brainOf(doc)?.ref ?? '')) delete programs[''];
  if (text) programs[ref] = text;
  else delete programs[ref];
  const next = { ...doc, programs };
  if (!Object.keys(programs).length) delete next.programs;
  return next;
}
