import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sketch } from '../src/core/arduino.mjs';
import { compile } from '../src/core/compile.mjs';
import { netMap } from '../src/core/doc.mjs';
import { Python, readPython } from '../src/core/python.mjs';
import { Signals, bytesOf, nameTalk, sayTalk, spiWires } from '../src/core/signals.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { cat, read } from './helpers.mjs';

const x = (await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {})).instance
  .exports;
// runs a program on a board with one part and records its pins, as the page does
function record(what, source, seconds) {
  const { doc } = withBoard(what, cat),
    { mcu, text } = simNetlist(doc, cat, {}, { mcu: true }),
    bytes = new TextEncoder().encode(text),
    at = x.sim_buffer(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0);
  const volts = () => new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
    nets = netMap(doc),
    netOf = name => nets.get(`${mcu.ref}.${mcu.def.pins.find(pin => pin.name === name).n}`),
    signals = new Signals(
      mcu.pins.filter(({ used }) => used).map(({ name, node }) => ({ name, node, net: netOf(name) })),
      spiWires(doc, cat, mcu),
      mcu.board,
    );
  let vm;
  const sim = {
      step(s) {
        assert.equal(x.sim_step(1, s), 0);
        signals.sample(x.sim_time(), volts(), volts()[mcu.gnd], vm.cycles);
      },
      pin: (e, v, o) => x.sim_pin(e, v, o),
      volts,
    },
    arduino = mcu.board.language === 'arduino';
  vm = arduino ? new Sketch(compile(source), sim, mcu) : new Python(readPython(source, mcu.board.language), sim, mcu);
  vm.heard = talk => signals.hear(talk);
  vm.run(seconds);
  return signals;
}
// Reads a VCD file: calls see(ns, { name: level }, name of the line that changed) for every change
function replay(vcd, see) {
  const names = {},
    levels = {};
  let now = 0;
  for (const line of vcd.split('\n')) {
    const [, sign, name] = /^\$var wire 1 (.) (\S+) \$end$/.exec(line) || [];
    if (name) names[sign] = name;
    else if (line[0] === '#') now = +line.slice(1);
    else if (/^[01].$/.test(line)) {
      const name = names[line[1]],
        first = !(name in levels);
      assert.ok(first || levels[name] !== +line[0], `${name} changes at ${now}`);
      levels[name] = +line[0];
      if (!first) see(now, levels, name);
    }
  }
}
// the bytes of I2C from its two lines, written down as in the standard: 'S' start, 'P' stop, + for an answer
function readI2c(vcd, SDA, SCL) {
  const out = [];
  let bits = [];
  replay(vcd, (_, levels, changed) => {
    if (changed === SDA && levels[SCL]) {
      out.push(levels[SDA] ? 'P' : 'S');
      bits = [];
    } else if (changed === SCL && levels[SCL]) {
      bits.push(levels[SDA]);
      if (bits.length < 9) return;
      out.push(
        parseInt(bits.slice(0, 8).join(''), 2).toString(16).toUpperCase().padStart(2, '0') + (bits[8] ? '' : '+'),
      );
      bits = [];
    }
  });
  return out.join(' ');
}

test('I2C is listed with who was asked and what was said, and drawn as the wire would show it', () => {
  const signals = record(
    'BME280 with Arduino',
    `#include <Wire.h>
void setup() {
  Wire.begin();
  Wire.beginTransmission(0x76); Wire.write(0xD0); Wire.endTransmission();
  Wire.requestFrom(0x76, 2);
  Wire.beginTransmission(0x20); Wire.write(1); Wire.endTransmission();
}
void loop() {}`,
    0.01,
  );
  assert.deepEqual(
    signals.talks.map(talk => `${nameTalk(talk)} ${sayTalk(talk)}`),
    ['I2C 0x76 (M2) writes D0', 'I2C 0x76 (M2) reads 60 00', 'I2C 0x20 nothing answers'],
  );
  assert.equal(readI2c(signals.vcd(), 'A4_SDA', 'A5_SCL'), 'S EC+ D0+ P S ED+ 60+ 00 P S 40 P');
  const [first] = signals.talks;
  assert.deepEqual(
    bytesOf(first).map(({ line, text }) => `${line} ${text}`),
    ['A4 76 write', 'A4 D0'],
  );
  assert.ok(Math.abs(1 / first.bit - 100e3) < 1);
  assert.deepEqual([signals.levelAt(signals.line('A4'), 0.009), signals.levelAt(signals.line('A5'), 0.009)], [1, 1]);
});
test('a transfer that writes and reads has a second start, on a Pico too', () => {
  const signals = record(
    'BME280 with Pico',
    `from machine import I2C, Pin
i2c = I2C(0, scl=Pin(5), sda=Pin(4))
i2c.readfrom_mem(0x76, 0xD0, 1)`,
    0.02,
  );
  assert.equal(sayTalk(signals.talks[0]), 'writes D0, reads 60');
  assert.equal(readI2c(signals.vcd(), 'GP4_SDA', 'GP5_SCL'), 'S EC+ D0+ S ED+ 60 P');
});
test('serial text is on the TX pin, eight bits with a start and a stop', () => {
  const signals = record(
      'LED with Arduino',
      'void setup() { Serial.begin(9600); Serial.print("Hi!"); }\nvoid loop() {}',
      0.01,
    ),
    edges = [];
  assert.equal(nameTalk(signals.talks[0]) + ' ' + sayTalk(signals.talks[0]), 'Serial on D1 sends "Hi!"');
  replay(signals.vcd(), (ns, levels, name) => name === 'D1' && edges.push([ns, levels.D1]));
  const bit = 1e9 / 9600,
    at = ns => edges.findLast(([time]) => time <= ns)?.[1] ?? 1;
  let text = '';
  for (let k = 0; k < 3; k++) {
    let byte = 0;
    for (let i = 0; i < 8; i++) byte |= at(edges[0][0] + (10 * k + 1.5 + i) * bit) << i;
    text += String.fromCharCode(byte);
  }
  assert.equal(text, 'Hi!');
});
test('bytes for a shift register are read from the pins, one message for each time it is chosen', () => {
  const signals = record(
    '74HC595 with Arduino',
    `void send(byte v) { digitalWrite(10, LOW); shiftOut(11, 13, MSBFIRST, v); digitalWrite(10, HIGH); }
void setup() { pinMode(10, OUTPUT); pinMode(11, OUTPUT); pinMode(13, OUTPUT); send(0xA5); send(0x0F); }
void loop() {}`,
    0.01,
  );
  assert.deepEqual(
    signals.talks.map(talk => `${nameTalk(talk)} ${sayTalk(talk)}`),
    ['SPI U1 sends A5', 'SPI U1 sends 0F'],
  );
});
test('SPI in both directions, with what the chip answers', () => {
  const signals = record(
    'MCP3008 with Pico',
    `from machine import SPI, Pin
cs = Pin(17, Pin.OUT, value=1)
spi = SPI(0, baudrate=1000000, sck=Pin(18), mosi=Pin(19), miso=Pin(16))
back = bytearray(3)
cs(0)
spi.write_readinto(bytes([1, 0x80, 0]), back)
cs(1)
print(back)`,
    0.02,
  );
  assert.equal(signals.talks.length, 1);
  assert.match(sayTalk(signals.talks[0]), /^sends 01 80 00, reads /);
});
test('a pulse is measured where one points, and many changes are kept within bounds', () => {
  const line = { name: 'D2', net: 'X', node: 1 },
    signals = new Signals([line], [], { above: 3, below: 1.5 });
  const at = (ms, volts) => signals.sample(ms / 1000, [0, volts], 0, 0);
  at(0, 0);
  at(1, 5);
  at(2, 2); // between the two levels nothing changes
  at(2.5, 0);
  at(4, 5);
  const pulse = signals.pulse(signals.lines[0], 0.002, 1);
  assert.deepEqual(pulse, { level: 1, from: 0.001, to: 0.0025 });
  assert.deepEqual(signals.pulse(signals.lines[0], 0.0005, 1), { level: 0, from: null, to: 0.001 });
  for (let i = 0; i < 100001; i++) at(5 + i / 100, i % 2 ? 5 : 0);
  assert.ok(signals.lines[0].edges.length <= 40000 && signals.since > 0.5);
  assert.equal(signals.levelAt(signals.lines[0], 1.0049999), 1);
  assert.match(signals.vcd(), /\$var wire 1 ! D2_X \$end/);
});
test('parts on I2C are no SPI parts, whatever their pins are called', () => {
  const { doc } = withBoard('BME280 with Pico', cat);
  assert.deepEqual(spiWires(doc, cat, simNetlist(doc, cat, {}, { mcu: true }).mcu), []);
});
