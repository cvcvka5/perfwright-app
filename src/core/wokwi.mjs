// Reads a Wokwi project (diagram.json, with its sketch) and lays it out on perfboard.
// Pin names are those of the open source @wokwi/elements package and docs.wokwi.com.
import { arrange, MOST_PARTS } from './arrange.mjs';
import { brainOf, speaks } from './boards.mjs';
import { newDoc, nextRef } from './doc.mjs';
import { fmtOhm } from './names.mjs';
import { cleanText } from './util.mjs';

export function isWokwi(text) {
  if (!/^\s*\{/.test(text)) return false;
  try {
    const { parts, connections } = JSON.parse(text);
    return Array.isArray(parts) && Array.isArray(connections);
  } catch {
    return false;
  }
}

// Wokwi pin -> catalogue pin, where the names differ. A part without a list has the same names in both.
const pairs = text => Object.fromEntries(text.split(' ').map(pair => pair.split('=')));
const NANO = {
  ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [String(i), 'D' + i])),
  ...pairs('3.3V=3V3 RESET=RST A4.2=A4 A5.2=A5 12.2=D12 13.2=D13 11.2=D11 5V.2=5V'),
};
const DIP8 = Object.fromEntries(
  Array.from({ length: 8 }, (_, i) => [
    [`${i + 1}a`, String(i + 1)],
    [`${i + 1}b`, String(16 - i)],
  ]).flat(),
);
const REGISTER_OUT = pairs(
  'Q0=QA Q1=QB Q2=QC Q3=QD Q4=QE Q5=QF Q6=QG Q7=QH DS=SER SHCP=SRCLK STCP=RCLK OE=nOE MR=nSRCLR',
);
const PARTS = {
  'wokwi-arduino-nano': { id: 'arduino-nano', pins: NANO },
  'wokwi-arduino-uno': {
    id: 'arduino-nano',
    pins: NANO,
    note: 'an Arduino Nano, which has the same chip and the same pin names as the Uno and fits on a perfboard',
  },
  'wokwi-pi-pico': { id: 'rpi-pico' },
  'board-pi-pico-w': { id: 'rpi-pico-w' },
  'board-pi-pico-2': { id: 'rpi-pico-2' },
  'board-pi-pico-2-w': { id: 'rpi-pico-2-w' },
  'wokwi-esp32-devkit-v1': { id: 'esp32-devkit-v1' },
  'wokwi-attiny85': { id: 'attiny85', pins: pairs('PB5=PB5/RESET') },
  'wokwi-resistor': { id: 'res-quarter', value: a => fmtOhm(Number(a.value) || 1000) },
  'wokwi-led': { id: 'led-5mm', pins: pairs('C=K'), value: a => a.color || 'red' },
  'wokwi-rgb-led': {
    id: a => (a.common === 'cathode' ? 'rgb-led-cc' : 'rgb-led-ca'),
    pins: a => (a.common === 'cathode' ? pairs('R=RA G=GA B=BA COM=K') : pairs('R=RK G=GK B=BK COM=A')),
  },
  'wokwi-pushbutton': { id: 'tact-12x12', pins: pairs('1.l=A1 1.r=A2 2.l=B1 2.r=B2') },
  'wokwi-pushbutton-6mm': { id: 'tact-6x6', pins: pairs('1.l=A1 1.r=A2 2.l=B1 2.r=B2') },
  'wokwi-potentiometer': { id: 'pot-9mm', pins: pairs('GND=1 SIG=W VCC=3'), value: () => '10k' },
  'wokwi-slide-potentiometer': {
    id: 'pot-9mm',
    pins: pairs('GND=1 SIG=W VCC=3'),
    value: () => '10k',
    note: 'a rotary potentiometer',
  },
  'wokwi-slide-switch': { id: 'slide-spdt', pins: pairs('2=COM') },
  'wokwi-dip-switch-8': { id: 'dipsw-8', pins: DIP8 },
  'wokwi-buzzer': { id: 'buzzer-passive', pins: pairs('1=- 2=+') },
  'wokwi-servo': { id: 'servo-sg90', pins: pairs('V+=VCC PWM=SIG') },
  'wokwi-hc-sr04': { id: 'hc-sr04' },
  'wokwi-dht22': { id: 'dht22', pins: pairs('SDA=DATA NC=~') },
  'wokwi-ds18b20': { id: 'ds18b20', pins: pairs('VCC=VDD') },
  'board-ds18b20': { id: 'ds18b20', pins: pairs('VCC=VDD') },
  'wokwi-pir-motion-sensor': { id: 'hc-sr501' },
  'wokwi-photoresistor-sensor': { id: 'sensor-board-4pin', pins: pairs('DO=D0 AO=A0 VCC=+ GND=-') },
  'wokwi-gas-sensor': { id: 'mq-2', pins: pairs('AOUT=AO DOUT=DO') },
  'wokwi-ntc-temperature-sensor': { id: 'sensor-board-3pin', pins: pairs('OUT=S VCC=+ GND=-') },
  'wokwi-hx711': { id: 'hx711' },
  'wokwi-mpu6050': { id: 'mpu6050' },
  'wokwi-ds1307': { id: 'ds1307-tiny-rtc', pins: pairs('5V=VCC SQW=SQ') },
  'wokwi-lcd1602': {
    id: a => (a.pins === 'i2c' ? 'lcd-1602-i2c' : 'lcd-1602'),
    pins: a => (a.pins === 'i2c' ? {} : pairs('V0=VO')),
  },
  'wokwi-lcd2004': { id: a => (a.pins === 'i2c' ? null : 'lcd-2004') },
  'board-ssd1306': { id: 'ssd1306-i2c-gnd-vcc' },
  'wokwi-max7219-matrix': { id: 'max7219-matrix', pins: pairs('V+=VCC') },
  'wokwi-tm1637-7segment': { id: 'tm1637-display' },
  'wokwi-membrane-keypad': { id: 'keypad-4x4' },
  'wokwi-analog-joystick': { id: 'ky-023-joystick', pins: pairs('VCC=+5V VERT=VRy HORZ=VRx SEL=SW') },
  'wokwi-ky-040': { id: 'ky-040-encoder', pins: pairs('VCC=+') },
  'wokwi-ir-receiver': { id: 'tsop38238', pins: pairs('VCC=VS DAT=OUT') },
  'wokwi-relay-module': { id: 'relay-module-1ch', byHand: ['NO', 'NC', 'COM'] },
  'wokwi-74hc595': { id: '74hc595', pins: { ...REGISTER_OUT, Q7S: "QH'" } },
  'wokwi-74hc165': { id: '74hc165', pins: pairs('PL=nPL CE=nCE Q7N=nQ7') },
  'wokwi-a4988': { id: 'a4988' },
  'wokwi-microsd-card': { id: 'micro-sd-module', pins: pairs('DO=MISO DI=MOSI') },
};
// drawn in Wokwi, but nothing to solder
const NOTHING = /^(wokwi-(breadboard|text|logic-analyzer|vcc|gnd|junction)|board-breadboard)/;
const of = (field, attrs) => (typeof field === 'function' ? field(attrs) : field);

// The catalogue pin for a Wokwi pin, or undefined. GND.2 is the second ground if there is one, else the first.
export function findPin(def, name, names = {}) {
  const wanted = names[name] ?? name,
    [, base, count] = /^(.*?)(?:\.(\d+))?$/.exec(wanted);
  const called = text => def.pins.filter(pin => pin.name.toUpperCase() === text.toUpperCase());
  const same = called(wanted).length ? called(wanted) : called(names[base] ?? base);
  return same[(count || 1) - 1] || same[0];
}
// Holes of a breadboard that are one piece of metal get one name: half a column, or a rail.
export function holeGroup(pin) {
  const column = /^(\d+[tb])\.[a-j]$/.exec(pin),
    rail = /^([tb][pn])\.\d+$/.exec(pin);
  return column?.[1] || rail?.[1] || pin;
}

function connected(connections, breadboards) {
  const parent = new Map();
  const find = key => {
    if (!parent.has(key)) parent.set(key, key);
    while (parent.get(key) !== key) key = parent.get(key);
    return key;
  };
  const place = end => {
    const at = end.indexOf(':'),
      id = end.slice(0, at),
      pin = end.slice(at + 1);
    return id + ':' + (breadboards.has(id) ? holeGroup(pin) : pin);
  };
  for (const [a, b] of connections) {
    if (typeof a !== 'string' || typeof b !== 'string' || a[0] === '$' || b[0] === '$') continue;
    parent.set(find(place(a)), find(place(b)));
  }
  const groups = new Map();
  for (const key of parent.keys()) (groups.get(find(key)) || groups.set(find(key), []).get(find(key))).push(key);
  return [...groups.values()];
}
// A net is named after what it carries, so the checks and the simulator know its voltage.
function nameOf(pins, taken) {
  const names = pins.map(({ pin }) => pin.name),
    board = pins.find(({ def }) => def.cat === 'board' || def.cat === 'mcu');
  let name = 'N1';
  if (pins.some(({ pin }) => pin.role === 'ground')) name = 'GND';
  else if (names.includes('5V')) name = '5V';
  else if (names.some(n => /^3V3$/.test(n))) name = '3V3';
  else if (board) name = cleanText(board.pin.name.split('/')[0]);
  for (let k = 2; taken.has(name); k++) name = name.replace(/(_\d+|\d+)?$/, end => (/^N\d*$/.test(name) ? k : `_${k}`));
  taken.add(name);
  return name;
}

// Returns { doc, notes, skipped: [{ what, why }], failed: [net] }, the same as importKicad
export function importWokwi(text, cat, sketch = '') {
  let diagram;
  try {
    diagram = JSON.parse(text);
  } catch {
    diagram = null;
  }
  const { parts, connections } = diagram || {};
  if (!Array.isArray(parts) || !Array.isArray(connections) || !connections.every(Array.isArray))
    throw new Error('Not a Wokwi diagram: it needs a list of parts and a list of connections.');
  if (parts.length > MOST_PARTS * 2)
    throw new Error(`This project has ${parts.length} parts. Perfwright can take up to ${MOST_PARTS}.`);
  const doc = newDoc(40, 24),
    notes = [],
    skipped = [],
    known = new Map(),
    breadboards = new Set();
  for (const part of parts) {
    const type = String(part?.type),
      id = String(part?.id),
      attrs = part?.attrs || {};
    if (/breadboard/.test(type)) breadboards.add(id);
    if (NOTHING.test(type)) continue;
    const entry = Object.hasOwn(PARTS, type) ? PARTS[type] : null,
      def = entry && cat.get(of(entry.id, attrs));
    if (!def) {
      skipped.push({ what: `${cleanText(id)} (${cleanText(type)})`, why: 'not in the catalogue' });
      continue;
    }
    const ref = nextRef(doc, cat, def.id),
      value = cleanText(of(entry.value, attrs) ?? '');
    doc.parts.push({ ref, id: def.id, x: 0, y: 0, rot: 0, ...(value ? { value } : {}) });
    known.set(id, { ref, def, entry, pins: of(entry.pins, attrs) || {} });
    if (entry.note) notes.push(`${cleanText(id)} became ${ref}, ${entry.note}.`);
  }
  if (!doc.parts.length) throw new Error('None of the parts in this Wokwi project are in the catalogue.');
  if (doc.parts.length > MOST_PARTS)
    throw new Error(`This project has ${doc.parts.length} parts. Perfwright can take up to ${MOST_PARTS}.`);

  const taken = new Set(),
    lost = new Set();
  for (const group of connected(connections, breadboards)) {
    const pins = new Map();
    for (const key of group) {
      const at = key.indexOf(':'),
        part = known.get(key.slice(0, at)),
        name = key.slice(at + 1);
      if (!part) continue;
      const pin = findPin(part.def, name, part.pins);
      if (pin) pins.set(`${part.ref}.${pin.n}`, { pin, def: part.def });
      else if (part.entry.byHand?.includes(name))
        lost.add(`${name} of ${part.ref} is a screw terminal on the module. Wire it by hand.`);
      else
        lost.add(
          `Pin ${cleanText(name)} of ${part.ref} (${part.def.name}) does not exist there, so its wire is missing.`,
        );
    }
    if (pins.size > 1) doc.nets.push({ name: nameOf([...pins.values()], taken), pins: [...pins.keys()] });
  }
  notes.push(...lost);
  const { doc: laid, failed } = arrange(doc, cat);
  const brain = sketch && brainOf(laid);
  if (brain && speaks(brain.id, sketch))
    laid.programs = { [brain.ref]: sketch.replaceAll('\r\n', '\n').slice(0, 100000) };
  else if (brain) notes.push(`The code of this project is not one that ${brain.ref} can run here, so it stays behind.`);
  return { doc: laid, notes, skipped, failed };
}
export const WOKWI_TYPES = PARTS;
