// Runs a compiled Arduino sketch on an emulated ATmega328P (Arduino Nano, 16 MHz) wired into the circuit simulator.
import {
  CPU,
  avrInstruction,
  AVRIOPort,
  portBConfig,
  portCConfig,
  portDConfig,
  PinState,
  AVRTimer,
  timer0Config,
  timer1Config,
  timer2Config,
  AVRUSART,
  usart0Config,
  AVRADC,
  adcConfig,
  AVRSPI,
  spiConfig,
  AVRTWI,
  twiConfig,
  AVREEPROM,
  EEPROMMemoryBackend,
  eepromConfig,
} from 'avr8js';

import { Bus } from './i2c.mjs';
import { Board, HZ, DRIVE } from './board.mjs';
export { Sketch } from './arduino.mjs';
export { compile } from './compile.mjs';
export { runTogether, linkSerial, linkI2c } from './together.mjs';
export { scan } from './cparse.mjs';
export { Python, readPython } from './python.mjs';
export { suggest } from './complete.mjs';
export { PY_KEYWORDS, scanPython } from './pyparse.mjs';

const FLASH = 32768;
export const NANO_PINS = Object.fromEntries([
  ...Array.from({ length: 8 }, (_, i) => ['D' + i, { port: 'D', bit: i }]),
  ...Array.from({ length: 6 }, (_, i) => ['D' + (8 + i), { port: 'B', bit: i }]),
  ...Array.from({ length: 6 }, (_, i) => ['A' + i, { port: 'C', bit: i, adc: i }]),
  ['A6', { adc: 6 }],
  ['A7', { adc: 7 }],
]);

// Intel HEX, as written by "Export compiled binary" in the Arduino IDE
export function readHex(text) {
  const bytes = new Uint8Array(FLASH).fill(255);
  let base = 0,
    count = 0,
    ended = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || ended) continue;
    if (!/^:([0-9a-f]{2}){5,}$/i.test(line)) throw new Error('This is not a .hex file from the Arduino IDE.');
    const b = line
      .slice(1)
      .match(/../g)
      .map(x => parseInt(x, 16));
    if (b.length !== b[0] + 5 || b.reduce((s, x) => s + x, 0) & 255) throw new Error('This .hex file is damaged.');
    const at = base + b[1] * 256 + b[2],
      data = b.slice(4, -1);
    if (b[3] === 0) {
      if (at + data.length > FLASH)
        throw new Error('This sketch is too large for an Arduino Nano. Was it compiled for another board?');
      bytes.set(data, at);
      count += data.length;
    } else if (b[3] === 1) ended = true;
    else if (b[3] === 2) base = (data[0] * 256 + data[1]) * 16;
    else if (b[3] === 4) base = (data[0] * 256 + data[1]) * 65536;
  }
  if (!count) throw new Error('This .hex file is empty.');
  if (!ended) throw new Error('This .hex file is cut off.');
  return { program: new Uint16Array(bytes.buffer), size: count };
}

// The emulated chip on the board
export class Nano extends Board {
  constructor(program, sim, wiring, onSerial = () => {}) {
    super(sim, wiring);
    const cpu = (this.cpu = new CPU(program.slice()));
    this.ports = {
      B: new AVRIOPort(cpu, portBConfig),
      C: new AVRIOPort(cpu, portCConfig),
      D: new AVRIOPort(cpu, portDConfig),
    };
    this.timers = [timer0Config, timer1Config, timer2Config].map(c => new AVRTimer(cpu, c));
    this.usart = new AVRUSART(cpu, usart0Config, HZ);
    this.usart.onByteTransmit = onSerial;
    this.adc = new AVRADC(cpu, adcConfig);
    this.eeprom = new AVREEPROM(cpu, new EEPROMMemoryBackend(1024), eepromConfig);
    this.twi = new AVRTWI(cpu, twiConfig, HZ);
    this.twi.eventHandler = new Bus(this.twi, this.devices);
    this.spi = new AVRSPI(cpu, spiConfig, HZ);
    this.spi.onByte = v => {
      this.byteOut = v;
    };
    for (const p of Object.values(this.ports))
      p.addListener(() => {
        this.changed = true;
      });
  }
  get cycles() {
    return this.cpu.cycles;
  }
  exec(stop) {
    const cpu = this.cpu;
    while (cpu.cycles < stop && !this.changed && this.byteOut === undefined) {
      avrInstruction(cpu);
      cpu.tick();
    }
  }
  after() {
    if (this.byteOut !== undefined) this.shiftByte();
    if (this.inbox.length && this.usart.rxEnable && !this.usart.rxBusy) this.usart.writeByte(this.inbox.shift());
  }
  output(name) {
    const at = NANO_PINS[name];
    if (!at?.port) return null;
    const { UP, DOWN, PULL, OPEN } = this.levels,
      s = this.ports[at.port].pinState(at.bit);
    return s === PinState.InputPullUp ? PULL : s === PinState.Input ? OPEN : s === PinState.High ? UP : DOWN;
  }
  input(name, x) {
    const at = NANO_PINS[name];
    if (!at) return;
    if (at.adc !== undefined) this.adc.channelValues[at.adc] = Math.max(0, Math.min(5, x));
    if (at.port && (x > 3 || x < 1.5)) this.ports[at.port].setPin(at.bit, x > 3); // between the thresholds it keeps its value
  }
  // Hardware SPI: put the bits on the pins so a shift register or other chip on the board sees them
  shiftByte() {
    const out = this.byteOut;
    this.byteOut = undefined;
    const done = input => this.cpu.addClockEvent(() => this.spi.completeTransfer(input), this.spi.transferCycles);
    if (this.lane) {
      for (const device of this.lane) device.feed([out]);
      return done(0);
    }
    const before = this.heard(),
      el = n => this.wiring.pins.find(p => p.name === n),
      mosi = el('D11'),
      miso = el('D12'),
      sck = el('D13');
    let input = 0;
    const idle = this.spi.spiMode & 2 ? 5 : 0,
      half = Math.max(this.spi.clockDivider / 2, 1) / HZ;
    for (let k = 0; k < 8; k++) {
      const bit = this.spi.dataOrder === 'msbFirst' ? 7 - k : k;
      if (mosi) this.set(mosi.index, (out >> bit) & 1 ? 5 : 0, DRIVE);
      this.sim.step(half);
      this.watch(this.sim.volts());
      this.sim.step(1 / HZ); // what a chip answers to the edge before
      if (miso && this.sim.volts()[miso.node] > 2.5) input |= 1 << bit;
      if (sck) this.set(sck.index, 5 - idle, DRIVE);
      this.sim.step(half);
      this.watch(this.sim.volts());
      if (sck) this.set(sck.index, idle, DRIVE);
    }
    this.sim.step(half);
    done(input);
    if (sck) this.last.delete(sck.index);
    if (mosi) this.last.delete(mosi.index);
    this.follow(before);
  }
}
