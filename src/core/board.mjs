// A board wired into the circuit simulator. What runs on it is up to the subclass: compiled code (mcu.mjs), a sketch (arduino.mjs) or Python (python.mjs).
import { i2cModel } from './i2c.mjs';
import { listenerModel } from './listeners.mjs';
import { wireModel } from './onewire.mjs';

export const HZ = 16e6;
// outputs of chips and modules behave like about 25 ohm
export const DRIVE = 25;
const OPEN = [0, 1e9],
  DOWN = [0, DRIVE];

// sim: { step(seconds), pin(element, volts, ohms), volts() } ; wiring: { gnd, pins: [{ name, index, node }], sonars: [{ index, trig, cm() }] } from simNetlist
// wiring.board: what boards.mjs says about the board.
// heard, when it is set, is told of traffic that goes as bytes and does not move the pins: { kind, at, cycles of one bit, lines, ... }
// A subclass has: cycles, exec(stop) which runs until then or until it sets `changed`, output(pin name), input(pin name, volts), after()
export class Board {
  constructor(sim, wiring) {
    this.sim = sim;
    this.wiring = wiring;
    this.inbox = [];
    this.coming = []; // bytes on their way from another board: [cycle they arrive, byte]
    this.changed = true;
    this.last = new Map();
    this.lane = null;
    const { high, ohms, pull, bus } = (this.board = wiring.board);
    this.levels = { UP: [high, ohms], DOWN: [0, ohms], PULL: [high, pull], SINK: [0, pull], OPEN };
    this.useBus(bus);
    const reader = d => name => d.see?.(name) ?? d.knobs.find(knob => knob.name === name).usual;
    this.lines = (wiring.lines || []).map((d, k) => ({
      ...d,
      device: wireModel(d.id).make(reader(d), 1 + k),
      high: true, // how the code leaves the wire
      low: false, // whether the device pulls it down
    }));
    this.held = new Map(); // what I2C chips put on their pins
    this.devices = (wiring.i2c || []).map(d => {
      const { kind, address, make } = i2cModel(d.id),
        level = node => sim.volts()[node] - sim.volts()[d.gnd];
      const see = reader(d);
      // volts: a number, 'supply', a share of the supply, or null to let go
      see.drive = (pin, volts, ohms) => {
        if (d.drives[pin] === undefined) return;
        this.held.set(d.drives[pin], { volts, ohms, supply: () => level(d.vcc) });
      };
      see.volts = pin => (d.pins[pin] === undefined ? 0 : level(d.pins[pin]));
      // some modules have a pin that picks the address
      const pick = () => {
        if (address.pins)
          return address.pins.reduce((sum, pattern, i) => {
            const name = Object.keys(d.pins).find(pin => pattern.test(pin));
            return sum + (name && see.volts(name) > level(d.vcc) / 2 ? 1 << i : 0);
          }, address.base);
        const { open, low, high, sda: onSda, scl: onScl } = address;
        if (d.select === null) return open;
        if (d.select === d.sda) return onSda;
        if (d.select === d.scl) return onScl;
        return level(d.select) > level(d.vcc) / 2 ? high : low;
      };
      return {
        ref: d.ref,
        kind,
        get address() {
          return typeof address === 'number' ? address : pick();
        },
        device: make(see, d.now),
        ready: () => d.sda === this.bus.sda && d.scl === this.bus.scl && level(d.vcc) > 2.4,
        fault: () => {
          const { sda, scl, SDA, SCL } = this.bus;
          if (d.sda === scl && d.scl === sda) return 'has SDA and SCL the wrong way round';
          if (d.sda !== sda) return `is not wired to ${SDA} with its SDA pin`;
          if (d.scl !== scl) return `is not wired to ${SCL} with its SCL pin`;
          return 'has no power';
        },
      };
    });
    this.listeners = (wiring.listeners || []).map(d => {
      const { ref, id, pins, drives } = d;
      const { kind, Make, supply, ground } = listenerModel(id);
      const level = pin => (pins[pin] === undefined ? 0 : sim.volts()[pins[pin]] - sim.volts()[pins[ground]]);
      const drive = (pin, high) =>
        drives[pin] !== undefined &&
        this.set(drives[pin], ...(high === null ? OPEN : high ? [Math.round(level(supply) * 10) / 10, DRIVE] : DOWN));
      // like drive, but with any voltage and strength
      const put = (pin, volts, ohms) =>
        drives[pin] !== undefined && this.set(drives[pin], Math.round(volts * 10) / 10, Math.round(ohms));
      const watched = Object.keys(pins).filter(pin => pin !== supply && pin !== ground);
      return {
        ref,
        kind,
        fedBy: d.fedBy,
        device: new Make(id, { level, drive, put, see: reader(d), value: d.value, wired: new Set(Object.keys(pins)) }),
        ready: () => level(supply) > 2.8,
        watched: watched.map(pin => ({ pin, node: pins[pin], high: false })),
        ground: pins[ground],
      };
    });
    this.steppers = (wiring.steppers || []).map(motor => ({
      ...motor,
      angle: 0,
      phase: null,
      wanted: null,
      from: 0,
      since: 0,
      skips: false,
    }));
    this.servos = (wiring.servos || []).map(s => {
      // the pulse lengths for 0 and 180 degrees: as typed on the part ("600-2400"), else those of the Arduino library
      const [, from = 544, to = 2400] = /(\d{3,4})\D+(\d{3,4})/.exec(s.value || '') || [];
      return { ...s, from: +from, span: to - from || 1856, high: false, since: 0, angle: null };
    });
    this.tones = (wiring.tones || []).map(t => ({ ...t, high: false, since: 0, period: 0 }));
    this.sonars = (wiring.sonars || []).map(s => ({ ...s, high: false, from: -1, to: -1 }));
  }
  after() {}
  // microseconds of the pulses a pin on this node makes by itself; null when the program switches it
  pulseOf() {
    return null;
  }
  // seconds from one of those pulses to the next
  periodOf() {
    return null;
  }
  // the pins I2C runs on from now
  useBus({ SDA, SCL }) {
    const node = name => this.wiring.pins.find(p => p.name === name)?.node;
    this.bus = { SDA, SCL, sda: node(SDA), scl: node(SCL) };
  }
  send(text) {
    this.inbox.push(...new TextEncoder().encode(text));
  }
  // Runs for `seconds` of circuit time or until `deadline` (ms). Returns the seconds done.
  run(seconds, deadline = Infinity) {
    const start = this.cycles,
      end = start + Math.round(seconds * HZ);
    let loops = 0;
    while (this.cycles < end && !this.paused) {
      const from = this.cycles;
      let stop = Math.min(end, from + 1600); // the circuit is never more than 0.1 ms behind
      stop = this.due(from, stop);
      this.changed = false;
      this.exec(stop);
      if (this.paused && this.cycles === from) break;
      this.sim.step(Math.max(1, this.cycles - from) / HZ);
      this.settle();
      if (!(++loops & 15) && performance.now() > deadline) break;
    }
    return (this.cycles - start) / HZ;
  }
  // Once the circuit has caught up with this board: what its pins do reaches the parts, and theirs reach it.
  settle() {
    while (this.coming.length && this.coming[0][0] <= this.cycles) this.inbox.push(this.coming.shift()[1]);
    this.drive();
    if (this.changed) this.sim.step(1 / HZ); // let the new level show at once, so pulse lengths come out right
    this.moved = false;
    this.sense();
    if (this.moved) {
      // what a chip answers is there for the next instruction
      this.sim.step(1 / HZ);
      this.inputs(this.sim.volts());
    }
    while (this.wires()) {
      // the board sees the new level at once, and so does the device itself
      this.sim.step(1 / HZ);
      this.inputs(this.sim.volts());
    }
    this.after();
  }
  // the next moment a part on this board does something by itself
  due(from, stop) {
    if (this.coming.length) stop = Math.min(stop, Math.max(from + 1, this.coming[0][0]));
    for (const s of this.sonars) for (const t of [s.from, s.to]) if (t > from && t < stop) stop = t;
    for (const { device } of this.listeners)
      if (device.next !== undefined) stop = Math.min(stop, Math.max(from + 1, Math.ceil(device.next * HZ)));
    for (const { device } of this.lines)
      if (device.plan.length) stop = Math.min(stop, Math.max(from + 1, device.plan[0][0] * 16));
    return stop;
  }
  // pitch of a passive buzzer in Hz, 0 when it is silent
  pitch(t) {
    return t.period > 5e-5 && t.period < 0.05 && this.cycles - t.since < 2.5 * t.period * HZ ? 1 / t.period : 0;
  }
  // A screen of pixels is more than a million changes of a pin. So the displays that took in a whole byte from the pins
  // get the bytes after it directly, until another pin changes. heard() before the byte, follow() after it.
  heard() {
    return this.listeners.map(({ device }) => device.taken);
  }
  follow(before) {
    const lane = this.listeners.filter(({ device }, i) => device.taken === before[i] + 1).map(({ device }) => device);
    return (this.lane = lane.length ? lane : null);
  }
  set(index, volts, ohms) {
    const key = volts + '/' + ohms;
    if (this.last.get(index) !== key) {
      if (this.last.has(index)) this.lane = null;
      this.last.set(index, key);
      this.moved = true;
      this.sim.pin(index, volts, ohms);
    }
  }
  drive() {
    for (const p of this.wiring.pins) {
      const o = this.output(p.name);
      if (o) this.set(p.index, o[0], o[1]);
    }
  }
  inputs(v) {
    const ground = v[this.wiring.gnd] || 0;
    for (const p of this.wiring.pins) this.input(p.name, v[p.node] - ground);
  }
  // Sensors on one wire: tells them what the code does with it, and lets them pull it down. True when one did.
  wires() {
    if (!this.lines.length) return false;
    const v = this.sim.volts(),
      now = this.cycles / 16;
    let moved = false;
    for (const line of this.lines) {
      if (v[line.vcc] - v[line.gnd] < 2.8) continue;
      const pulled = this.lines.some(other => other.node === line.node && other.low),
        high = v[line.node] - v[line.gnd] > 2;
      if (high !== line.high && (high || !pulled)) {
        line.high = high;
        line.device.edge(high, now);
      }
      const { plan } = line.device;
      while (plan.length && plan[0][0] <= now) {
        [, line.low] = plan.shift();
        this.set(line.index, ...(line.low ? DOWN : OPEN));
        moved = true;
      }
    }
    return moved;
  }
  // Why nothing answers at an I2C address, in words
  explainSilence(address) {
    const hex = n => '0x' + n.toString(16).toUpperCase().padStart(2, '0'),
      there = this.devices.find(d => d.address === address);
    if (there) return `Nothing answers at ${hex(address)}. ${there.ref} should, but it ${there.fault()}.`;
    const others = this.devices.filter(d => d.ready()).map(d => `${d.ref} at ${hex(d.address)}`);
    return `Nothing answers at ${hex(address)}. ${others.length ? `On this bus: ${others.join(', ')}.` : 'No simulated I2C part is ready on this bus.'}`;
  }
  // everything with a picture of its own
  get displays() {
    return [...this.devices, ...this.listeners].filter(({ kind }) => /oled|lcd|digits|dots|strip|tft/.test(kind));
  }
  watch(v) {
    for (const { device, watched, ground, ready } of this.listeners) {
      const on = ready();
      for (const line of watched) {
        const volts = v[line.node] - v[ground],
          high = line.high ? volts > 1.5 : volts > 2.5;
        if (high === line.high) continue;
        line.high = high;
        if (on) device.edge(line.pin, high, this.cycles / HZ);
      }
      if (on) device.look?.(this.cycles / HZ);
    }
  }
  // Stepper motors: the coils pull the rotor to the phase between them. One round of the coils turns the shaft of a
  // 28BYJ-48 by 1/512. Phases that change faster than about 1000 half steps a second leave the rotor behind.
  turnSteppers(v) {
    for (const motor of this.steppers) {
      const [a, b, c, d] = motor.coils.map(coil => (v[motor.common] - v[coil] > 2.5 ? 1 : 0));
      if (a === c && b === d) continue;
      const phase = (Math.atan2(b - d, a - c) * 180) / Math.PI;
      // the pins change one after the other; only what lasts moves the rotor
      if (phase !== motor.wanted) {
        motor.wanted = phase;
        motor.from = this.cycles;
      }
      if (phase === motor.phase || this.cycles - motor.from < 0.0003 * HZ) continue;
      const move = motor.phase === null ? 0 : ((phase - motor.phase + 540) % 360) - 180,
        seconds = (motor.from - motor.since) / HZ;
      motor.skips = Math.abs(move) > 135 || seconds < (Math.abs(move) / 45) * 0.0009;
      if (!motor.skips) motor.angle += move / 512;
      motor.phase = phase;
      motor.since = motor.from;
    }
  }
  // outputs of I2C chips follow their supply
  drivePins() {
    for (const [index, { volts, ohms, supply }] of this.held) {
      const rail = Math.round(supply() * 100) / 100,
        wanted = volts === 'supply' ? rail : Array.isArray(volts) ? rail * volts[1] : volts;
      this.set(index, ...(wanted === null || rail < 1 ? OPEN : [wanted, ohms]));
    }
  }
  sense() {
    const v = this.sim.volts(),
      ground = v[this.wiring.gnd] || 0,
      now = this.cycles;
    this.inputs(v);
    this.watch(v);
    if (this.held.size) this.drivePins();
    this.turnSteppers(v);
    // servo: the length of the pulse sets the angle
    // A screen being written moves the clock on by many milliseconds at once, so edges seen late give false
    // lengths. A pin that pulses by itself says its own length; only a pin switched by the program is measured.
    for (const s of this.servos) {
      const own = this.pulseOf(s.signal),
        high = v[s.signal] - ground > 2.5;
      let us = own;
      if (high !== s.high) {
        if (own === null && !high) us = (now - s.since) / 16;
        s.high = high;
        s.since = now;
      }
      if (us > 400 && us < 2600 && v[s.vcc] - v[s.gnd] > 4)
        s.angle = Math.max(0, Math.min(180, ((us - s.from) / s.span) * 180));
    }
    for (const t of this.tones) {
      // as for the servo: a pin that pulses by itself is not measured
      const own = this.periodOf(t.a) ?? this.periodOf(t.b);
      if (own !== null) {
        t.period = own;
        t.since = now;
        continue;
      }
      const x = v[t.a] - v[t.b],
        high = t.high ? x > 1 : x > 2;
      if (high && !t.high) {
        t.period = (now - t.since) / HZ;
        t.since = now;
      }
      t.high = high;
    }
    // distance sensor: a trigger pulse is answered by an echo of 58 us per cm
    for (const s of this.sonars) {
      const trig = v[s.trig] - ground > 2.5;
      if (s.high && !trig && now > s.to) {
        s.from = now + 460 * 16;
        s.to = s.from + Math.round(s.cm() * 58 * 16);
      }
      s.high = trig;
      this.set(s.index, now >= s.from && now < s.to ? 5 : 0, DRIVE);
    }
  }
}
