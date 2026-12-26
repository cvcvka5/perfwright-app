// What every kind of code on a board needs, whatever its language: pins, signals that run by themselves, waiting, and stopping at a line.
import { Board, HZ } from './board.mjs';
export { HZ } from './board.mjs';

export class CodeStop extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}
// what a pin does
export const IN = 0,
  OUT = 1,
  PULL_UP = 2,
  PULL_DOWN = 3;

// A subclass has go(until), which runs code until then or until it sets `changed`, `wait` or `paused`; serve(), which starts
// what an interrupt or timer asks for; edge(pin, level), told when an input changes; and answer(value), given what was waited for.
export class Runner extends Board {
  constructor(sim, wiring, names, onSerial) {
    super(sim, wiring);
    this.names = names;
    this.number = Object.fromEntries(names.map((name, i) => [name, i]));
    this.onSerial = onSerial;
    this.cycles = 0;
    this.line = 0;
    this.wait = null;
    this.paused = false;
    this.breaks = new Set();
    this.stepping = null;
    this.hints = new Map();
    this.tried = new Set(); // I2C addresses nothing answered at
    this.mode = new Uint8Array(names.length);
    this.out = new Uint8Array(names.length);
    this.level = new Uint8Array(names.length);
    this.analog = new Float64Array(names.length);
    this.waves = new Map();
    this.wired = new Set(wiring.pins.filter(p => p.used !== false).map(p => p.name));
  }
  serve() {}
  edge() {}
  answer() {}
  hint(text) {
    if (!this.hints.has(text)) this.hints.set(text, this.line);
  }
  stop(text) {
    throw new CodeStop(text, this.line);
  }
  hold(w) {
    this.wait = w;
  }
  // colours for the light strip on a pin; its bits are too short to put on the pin one by one
  lights(pin, colours) {
    this.cycles += colours.length * 30 * 16 + 300 * 16;
    const name = this.names[pin],
      strips = this.listeners.filter(({ kind, fedBy }) => kind === 'strip' && fedBy.DIN.includes(name));
    if (!strips.length) return this.hint(`No light strip is wired to ${name || 'pin ' + pin} with its DIN pin.`);
    for (const { device, ready, ref } of strips) ready() ? device.show(colours) : this.hint(`${ref} has no power.`);
  }
  // Why no colour display heard the code. pins: the numbers it uses, by what they are for
  explainScreen(pins) {
    const screens = this.listeners.filter(({ kind }) => kind === 'tft');
    for (const { ref, device, fedBy, ready } of screens) {
      if (!ready()) return `${ref} has no power, so it shows nothing.`;
      for (const [use, number] of Object.entries(pins)) {
        const pin = device.pins[use],
          name = this.names[number];
        if (name && !fedBy[pin].includes(name))
          return `${ref} does not hear the program: its ${pin} pin is ${fedBy[pin].length ? `on ${fedBy[pin].join(' and ')}` : 'not on a pin of the board'}, but the program uses ${name}.`;
      }
    }
    return screens.length
      ? 'No colour display hears the program. Check its wires.'
      : 'There is no colour display on this board that works in the simulator.';
  }
  // Code that tries one or two addresses means a certain part. Code that tries many is looking around.
  silent(address) {
    this.tried.add(address);
    if (this.tried.size <= 2) this.hint(this.explainSilence(address));
    else for (const text of this.hints.keys()) if (text.startsWith('Nothing answers at')) this.hints.delete(text);
  }
  // another board on the same SDA and SCL that answers to this address
  peer(address) {
    return this.peers?.find(b => b.wireAddress === address);
  }
  // one I2C transfer: sends bytes and reads some back; null when nothing answers
  talk(address, out = [], count = 0) {
    const at = this.cycles;
    this.cycles += (out.length + count + 2) * 9 * 160;
    const found = this.devices.filter(d => d.address === address && d.ready()),
      board = this.peer(address);
    // another board that listens at this address gets the bytes in its onReceive
    if (board && out.length) board.wireQueue.push({ kind: 'receive', bytes: [...out] });
    // the pins do not move for this, so whoever draws them is told
    const tell = back =>
      this.heard?.({
        kind: 'i2c',
        at,
        cycles: 160,
        lines: [this.bus.SDA, this.bus.SCL],
        address,
        out: [...out],
        back,
        refs: found.map(({ ref }) => ref),
      });
    if (!found.length && board) {
      tell([]);
      return [];
    }
    if (!found.length) {
      tell(null);
      this.silent(address);
      return null;
    }
    const back = [];
    for (const { device } of found) {
      if (out.length || !count) {
        device.start?.(true);
        for (const b of out) device.write(b);
        device.stop?.();
      }
      if (count) {
        device.start?.(false);
        for (let i = 0; i < count; i++) back[i] = device.read();
        device.stop?.();
      }
    }
    tell(back.slice());
    return back;
  }
  waveOf(node) {
    const p = this.number[this.wiring.pins.find(q => q.node === node)?.name];
    return this.mode[p] === OUT ? this.waves.get(p) : undefined;
  }
  pulseOf(node) {
    const w = this.waveOf(node);
    return w ? (w.servo ? w.servo.us : w.high / 16) : null;
  }
  periodOf(node) {
    const w = this.waveOf(node);
    return w ? w.all / HZ : null;
  }
  // a pin that switches by itself: high for `high` cycles of every `all`
  wave(p, w) {
    const old = this.waves.get(p);
    if (!w) {
      this.waves.delete(p);
      if (p >= 0) {
        this.out[p] = 0;
        this.changed = true;
      }
      return;
    }
    if (old && old.all === w.all) {
      Object.assign(old, w);
      return;
    }
    this.waves.set(p, { ...w, start: this.cycles, next: this.cycles + w.high });
    this.out[p] = 1;
    this.changed = true;
  }
  // how long a pulse on a pin lasts in microseconds. late: the answer when it does not start, or does not end, in time
  pulse(p, level, limit, [never, endless] = [0, 0], fresh = true) {
    const from = this.cycles,
      end = from + limit * 16;
    let state = fresh ? 0 : 1,
      since = 0;
    this.hold({
      step: 160,
      poll: () => {
        const there = this.level[p] === (level ? 1 : 0);
        if (state === 0 && !there) state = 1;
        else if (state === 1 && there) {
          state = 2;
          since = this.cycles;
        } else if (state === 2 && !there) return Math.round((this.cycles - since) / 16);
        return this.cycles >= end ? (state === 2 ? endless : never) : undefined;
      },
    });
  }
  // ---- pins, for Board ----
  output(name) {
    const p = this.number[name],
      { UP, DOWN, PULL, SINK, OPEN } = this.levels;
    if (p === undefined) return null;
    const mode = this.mode[p];
    if (mode === OUT) return this.out[p] ? UP : DOWN;
    return mode === PULL_UP ? PULL : mode === PULL_DOWN ? SINK : OPEN;
  }
  input(name, x) {
    const p = this.number[name],
      { top, above, below } = this.board;
    if (p === undefined) return;
    this.analog[p] = Math.max(0, Math.min(top, x));
    if (x > above || x < below) {
      const v = x > above ? 1 : 0;
      if (v !== this.level[p]) {
        this.level[p] = v;
        this.edge(p, v);
      }
    }
  }
  // ---- running ----
  exec(stop) {
    if (!this.begun) {
      this.begun = this.changed = true;
      return;
    } // let the supply come up before the first line runs
    while (this.cycles < stop && !this.changed && !this.paused) {
      const to = this.turnWaves(stop);
      if (this.changed) return;
      this.serve();
      if (this.wait) {
        const w = this.wait;
        if (w.poll) {
          const v = w.poll();
          if (v === undefined) {
            this.cycles = Math.min(to, this.cycles + (w.step || 1600));
            this.changed ||= !!w.step;
            return;
          }
          w.value = v;
        } else if (w.at > this.cycles) {
          this.cycles = Math.min(to, w.at);
          if (this.cycles < w.at) continue;
        }
        this.wait = null;
        this.answer(w);
        continue;
      }
      this.go(to);
    }
  }
  // moves the waves on to now; returns when the next one switches, or `stop`
  turnWaves(stop) {
    let to = stop;
    for (const [p, w] of this.waves) {
      while (w.next <= this.cycles) {
        if (this.out[p]) {
          this.out[p] = 0;
          w.next = w.start + w.all;
        } else if (this.cycles >= w.until) {
          this.waves.delete(p);
          break;
        } else {
          this.out[p] = 1;
          w.start = w.next;
          w.next = w.start + Math.max(1, Math.round(w.servo ? w.servo.us * 16 : w.high));
        }
        this.changed = true;
      }
      if (this.waves.has(p) && w.next < to) to = w.next;
    }
    return to;
  }
  // whether the LED on the board itself is lit; undefined when it has none for programs
  get lamp() {
    const p = this.number[this.board.led];
    return p === undefined ? undefined : this.mode[p] === OUT && this.out[p] === 1;
  }
  resume() {
    this.paused = false;
    this.stepping = null;
  }
  pause() {
    this.stepping = { first: false };
  }
}
