// Runs a compiled Arduino sketch on an emulated ATmega328P (Arduino Nano, 16 MHz) wired into the circuit simulator.
import { CPU, avrInstruction, AVRIOPort, portBConfig, portCConfig, portDConfig, PinState, AVRTimer, timer0Config, timer1Config, timer2Config, AVRUSART, usart0Config, AVRADC, adcConfig, AVRSPI, spiConfig, AVRTWI, twiConfig, AVREEPROM, EEPROMMemoryBackend, eepromConfig } from 'avr8js';

import { Bus, i2cModel } from './i2c.mjs';

const HZ = 16e6, FLASH = 32768;
// Output drivers behave like about 25 ohm, the internal pull-ups like about 35 kohm (ATmega328P data: 20 to 50).
const DRIVE = 25, PULLUP = 35e3, FLOAT = 1e9;
export const NANO_PINS = Object.fromEntries([...Array.from({ length: 8 }, (_, i) => ['D' + i, { port: 'D', bit: i }]), ...Array.from({ length: 6 }, (_, i) => ['D' + (8 + i), { port: 'B', bit: i }]),
  ...Array.from({ length: 6 }, (_, i) => ['A' + i, { port: 'C', bit: i, adc: i }]), ['A6', { adc: 6 }], ['A7', { adc: 7 }]]);

// Intel HEX, as written by "Export compiled binary" in the Arduino IDE
export function readHex(text) {
  const bytes = new Uint8Array(FLASH).fill(255); let base = 0, count = 0, ended = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim(); if (!line || ended) continue; if (!/^:([0-9a-f]{2}){5,}$/i.test(line)) throw new Error('This is not a .hex file from the Arduino IDE.');
    const b = line.slice(1).match(/../g).map(x => parseInt(x, 16)); if (b.length !== b[0] + 5 || b.reduce((s, x) => s + x, 0) & 255) throw new Error('This .hex file is damaged.');
    const at = base + b[1] * 256 + b[2], data = b.slice(4, -1);
    if (b[3] === 0) { if (at + data.length > FLASH) throw new Error('This sketch is too large for an Arduino Nano. Was it compiled for another board?'); bytes.set(data, at); count += data.length; }
    else if (b[3] === 1) ended = true; else if (b[3] === 2) base = (data[0] * 256 + data[1]) * 16; else if (b[3] === 4) base = (data[0] * 256 + data[1]) * 65536;
  }
  if (!count) throw new Error('This .hex file is empty.'); if (!ended) throw new Error('This .hex file is cut off.');
  return { program: new Uint16Array(bytes.buffer), size: count };
}

// sim: { step(seconds), pin(element, volts, ohms), volts() } ; wiring: { gnd, pins: [{ name, index, node }], sonars: [{ index, trig, cm() }] } from simNetlist
export class Nano {
  constructor(program, sim, wiring, onSerial = () => {}) {
    this.sim = sim; this.wiring = wiring; const cpu = this.cpu = new CPU(program.slice());
    this.ports = { B: new AVRIOPort(cpu, portBConfig), C: new AVRIOPort(cpu, portCConfig), D: new AVRIOPort(cpu, portDConfig) };
    this.timers = [timer0Config, timer1Config, timer2Config].map(c => new AVRTimer(cpu, c));
    this.usart = new AVRUSART(cpu, usart0Config, HZ); this.usart.onByteTransmit = onSerial; this.inbox = [];
    this.adc = new AVRADC(cpu, adcConfig); this.eeprom = new AVREEPROM(cpu, new EEPROMMemoryBackend(1024), eepromConfig);
    this.twi = new AVRTWI(cpu, twiConfig, HZ);
    const bus = n => wiring.pins.find(p => p.name === n)?.node, sda = bus('A4'), scl = bus('A5');
    this.devices = (wiring.i2c || []).map(d => { const model = i2cModel(d.id); return { ref: d.ref, kind: model.kind, address: model.address, device: model.make({ now: d.now, lux: d.lux || (() => 300) }), ready: () => { const v = sim.volts(); return d.sda === sda && d.scl === scl && v[d.vcc] - v[d.gnd] > 2.4; } }; });
    this.twi.eventHandler = new Bus(this.twi, this.devices);
    this.servos = (wiring.servos || []).map(s => ({ ...s, high: false, since: 0, angle: null })); this.tones = (wiring.tones || []).map(t => ({ ...t, high: false, since: 0, period: 0 }));
    this.spi = new AVRSPI(cpu, spiConfig, HZ); this.spi.onByte = v => { this.byteOut = v; };
    this.changed = true; for (const p of Object.values(this.ports)) p.addListener(() => { this.changed = true; });
    this.last = new Map(); this.sonars = (wiring.sonars || []).map(s => ({ ...s, high: false, from: -1, to: -1 }));
  }
  send(text) { this.inbox.push(...new TextEncoder().encode(text)); }
  // Runs for `seconds` of circuit time or until `deadline` (ms). Returns the seconds done.
  run(seconds, deadline = Infinity) {
    const cpu = this.cpu, start = cpu.cycles, end = start + Math.round(seconds * HZ); let loops = 0;
    while (cpu.cycles < end) {
      const from = cpu.cycles; let stop = Math.min(end, from + 1600); // the circuit is never more than 0.1 ms behind
      for (const s of this.sonars) for (const t of [s.from, s.to]) if (t > from && t < stop) stop = t;
      this.changed = false; while (cpu.cycles < stop && !this.changed && this.byteOut === undefined) { avrInstruction(cpu); cpu.tick(); }
      this.sim.step(Math.max(1, cpu.cycles - from) / HZ); this.drive(); if (this.changed) this.sim.step(1 / HZ); // let the new level show at once, so pulse lengths come out right
      this.sense();
      if (this.byteOut !== undefined) this.shiftByte();
      if (this.inbox.length && this.usart.rxEnable && !this.usart.rxBusy) this.usart.writeByte(this.inbox.shift());
      if (!(++loops & 15) && performance.now() > deadline) break;
    }
    return (cpu.cycles - start) / HZ;
  }
  // pitch of a passive buzzer in Hz, 0 when it is silent
  pitch(t) { return t.period > 5e-5 && t.period < 0.05 && this.cpu.cycles - t.since < 2.5 * t.period * HZ ? 1 / t.period : 0; }
  set(index, volts, ohms) { const key = volts + '/' + ohms; if (this.last.get(index) !== key) { this.last.set(index, key); this.sim.pin(index, volts, ohms); } }
  drive() {
    for (const p of this.wiring.pins) {
      const at = NANO_PINS[p.name]; if (!at?.port) continue; const s = this.ports[at.port].pinState(at.bit);
      this.set(p.index, s === PinState.High || s === PinState.InputPullUp ? 5 : 0, s === PinState.InputPullUp ? PULLUP : s === PinState.Input ? FLOAT : DRIVE);
    }
  }
  sense() {
    const v = this.sim.volts(), ground = v[this.wiring.gnd] || 0, now = this.cpu.cycles;
    for (const p of this.wiring.pins) {
      const at = NANO_PINS[p.name], x = v[p.node] - ground; if (!at) continue;
      if (at.adc !== undefined) this.adc.channelValues[at.adc] = Math.max(0, Math.min(5, x));
      if (at.port && (x > 3 || x < 1.5)) this.ports[at.port].setPin(at.bit, x > 3); // between the thresholds it keeps its value
    }
    // servo: the length of the pulse sets the angle, 544 to 2400 us as in the Arduino Servo library
    for (const s of this.servos) { const high = v[s.signal] - ground > 2.5; if (high !== s.high) { const us = (now - s.since) / 16; if (!high && us > 400 && us < 2600 && v[s.vcc] - v[s.gnd] > 4) s.angle = Math.max(0, Math.min(180, (us - 544) / (2400 - 544) * 180)); s.high = high; s.since = now; } }
    for (const t of this.tones) { const x = v[t.a] - v[t.b], high = t.high ? x > 1 : x > 2; if (high && !t.high) { t.period = (now - t.since) / HZ; t.since = now; } t.high = high; }
    // distance sensor: a trigger pulse is answered by an echo of 58 us per cm
    for (const s of this.sonars) {
      const trig = v[s.trig] - ground > 2.5; if (s.high && !trig && now > s.to) { s.from = now + 460 * 16; s.to = s.from + Math.round(s.cm() * 58 * 16); } s.high = trig;
      this.set(s.index, now >= s.from && now < s.to ? 5 : 0, DRIVE);
    }
  }
  // Hardware SPI: put the bits on the pins so a shift register or other chip on the board sees them
  shiftByte() {
    const out = this.byteOut; this.byteOut = undefined; const el = n => this.wiring.pins.find(p => p.name === n), mosi = el('D11'), miso = el('D12'), sck = el('D13'); let input = 0;
    const idle = this.spi.spiMode & 2 ? 5 : 0, half = Math.max(this.spi.clockDivider / 2, 1) / HZ;
    for (let k = 0; k < 8; k++) {
      const bit = this.spi.dataOrder === 'msbFirst' ? 7 - k : k; if (mosi) this.set(mosi.index, out >> bit & 1 ? 5 : 0, DRIVE); this.sim.step(half);
      if (miso && this.sim.volts()[miso.node] > 2.5) input |= 1 << bit; if (sck) this.set(sck.index, 5 - idle, DRIVE); this.sim.step(half); if (sck) this.set(sck.index, idle, DRIVE);
    }
    this.sim.step(half); this.cpu.addClockEvent(() => this.spi.completeTransfer(input), this.spi.transferCycles); if (sck) this.last.delete(sck.index); if (mosi) this.last.delete(mosi.index);
  }
}
