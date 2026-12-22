// Runs what compile.mjs made of a sketch, on the simulated board, one statement at a time if wanted.
import { OP, wrap, sayType } from './compile.mjs';
import { format } from './library.mjs';
import { Board, OPEN, PULL, UP, DOWN, HZ } from './board.mjs';

const RAM_END = 0x900,
  NAMES = [...Array.from({ length: 14 }, (_, i) => 'D' + i), ...Array.from({ length: 8 }, (_, i) => 'A' + i)],
  NUMBER = Object.fromEntries(NAMES.map((n, i) => [n, i])),
  PWM = [3, 5, 6, 9, 10, 11];
export class SketchStop extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}

export class Sketch extends Board {
  constructor(program, sim, wiring, onSerial = () => {}) {
    super(sim, wiring);
    this.p = program;
    this.onSerial = onSerial;
    this.cycles = 0;
    this.buffer = new ArrayBuffer(65536);
    this.mem = new Uint8Array(this.buffer);
    this.view = new DataView(this.buffer);
    for (const [at, b] of program.image) this.mem[at] = b;
    this.objects = new Map();
    this.stack = [];
    this.frames = [];
    this.fn = program.boot;
    this.pc = program.boot.entry;
    this.fp = program.stack;
    this.line = 0;
    this.wait = null;
    this.paused = false;
    this.breaks = new Set();
    this.stepping = null;
    this.hints = new Map();
    this.tried = new Set(); // I2C addresses nothing answered at
    this.mode = new Uint8Array(22);
    this.out = new Uint8Array(22);
    this.level = new Uint8Array(22);
    this.analog = new Float64Array(22);
    this.waves = new Map();
    this.handlers = [null, null];
    this.pending = [false, false];
    this.masked = false;
    this.inside = false;
    this.wired = new Set(wiring.pins.filter(p => p.used !== false).map(p => p.name));
    this.seed = 1;
    this.eeprom = new Uint8Array(1024).fill(255);
    this.patience = 1000;
    this.wire = { to: 0, out: [], back: [] };
    this.baud = 0;
    this.sent = 0;
    this.lent = 0;
  }
  // ---- what library.mjs uses ----
  hint(text) {
    if (!this.hints.has(text)) this.hints.set(text, this.line);
  }
  // colours for the light strip on a pin; its bits are too short to put on the pin one by one
  lights(pin, colours) {
    this.cycles += colours.length * 30 * 16 + 300 * 16;
    const strips = this.listeners.filter(({ kind, fedBy }) => kind === 'strip' && fedBy.includes(NAMES[pin]));
    if (!strips.length) return this.hint(`No light strip is wired to ${NAMES[pin] || 'pin ' + pin} with its DIN pin.`);
    for (const { device, ready, ref } of strips) ready() ? device.show(colours) : this.hint(`${ref} has no power.`);
  }
  // A sketch that tries one or two addresses means a certain part. One that tries many is looking around.
  silent(address) {
    this.tried.add(address);
    if (this.tried.size <= 2) this.hint(this.explainSilence(address));
    else for (const text of this.hints.keys()) if (text.startsWith('Nothing answers at')) this.hints.delete(text);
  }
  stop(text) {
    throw new SketchStop(text, this.line);
  }
  hold(w) {
    this.wait = w;
  }
  cstr(at) {
    if (!at) this.stop('This text has no address (NULL).');
    let s = '';
    for (let i = at; i < 65536 && this.mem[i]; i++) {
      s += String.fromCharCode(this.mem[i]);
      if (s.length > 4096) this.stop('This text has no end mark. Is the char array too short?');
    }
    return s;
  }
  put(at, s) {
    if (at < 0x100) this.stop('Text is written to an address that is not valid.');
    if (at < RAM_END && at + s.length >= RAM_END) this.stop('This text runs past the end of the memory.');
    for (let i = 0; i < s.length; i++) this.mem[at + i] = s.charCodeAt(i);
    this.mem[at + s.length] = 0;
    return at;
  }
  lend(s) {
    if (0xf000 + this.lent + s.length + 1 > 0xfff0) this.lent = 0;
    const at = 0xf000 + this.lent;
    this.lent += s.length + 1;
    return this.put(at, s.slice(0, 4000));
  }
  free() {
    return RAM_END - this.fp - this.fn.frame - 64;
  }
  random() {
    const hi = Math.trunc(this.seed / 127773),
      lo = this.seed % 127773;
    let x = 16807 * lo - 2836 * hi;
    if (x < 0) x += 0x7fffffff;
    this.seed = x;
    return x;
  } // the generator of the AVR C library
  print(s) {
    if (!s) return 0;
    if (!this.baud) return s.length;
    const per = (10 * HZ) / this.baud;
    for (let i = 0; i < s.length; i++) this.onSerial(s.charCodeAt(i) & 255);
    this.sent = Math.max(this.sent, this.cycles) + s.length * per;
    const full = this.sent - 64 * per;
    if (full > this.cycles) this.hold({ at: full, value: s.length });
    return s.length;
  }
  pin(p) {
    if (p > 21) this.stop(`Pin ${p} does not exist on an Arduino Nano.`);
    if (!this.wired.has(NAMES[p]) && p !== 13 && p > 1)
      this.hint(`${NAMES[p]} is not connected to anything on this board.`);
    return p;
  }
  pinMode(p, m) {
    this.pin(p);
    this.waves.delete(p);
    this.mode[p] = m;
    if (m !== 1) this.out[p] = 0;
    this.changed = true;
  }
  digitalWrite(p, v) {
    this.pin(p);
    if (this.mode[p] !== 1) {
      if (v)
        this.hint(
          `pinMode(${p > 13 ? NAMES[p] : p}, OUTPUT) is missing, so digitalWrite only turns on a weak pull-up.`,
        );
      this.mode[p] = v ? 2 : 0;
      this.changed = true;
      return;
    }
    this.waves.delete(p);
    v = v ? 1 : 0;
    if (this.out[p] !== v) {
      this.out[p] = v;
      this.changed = true;
    }
  }
  digitalRead(p) {
    this.pin(p);
    if (!this.mode[p] && this.floating(p))
      this.hint(`${NAMES[p]} is read while nothing drives it. Use INPUT_PULLUP or add a resistor.`);
    return this.mode[p] === 1 ? this.out[p] : this.level[p];
  }
  floating(p) {
    return !this.wired.has(NAMES[p]) && p > 1;
  }
  analogRead(p) {
    if (p < 14) p += 14;
    this.pin(p);
    return Math.max(0, Math.min(1023, Math.floor((this.analog[p] / 5) * 1024)));
  }
  analogWrite(p, v) {
    this.pin(p);
    this.mode[p] = 1;
    if (v <= 0 || v >= 255 || !PWM.includes(p)) {
      if (!PWM.includes(p))
        this.hint(`${NAMES[p]} has no PWM, so analogWrite only switches it on or off. Use D3, D5, D6, D9, D10 or D11.`);
      this.waves.delete(p);
      this.out[p] = v >= 128 ? 1 : 0;
      this.changed = true;
      return;
    }
    const all = p === 5 || p === 6 ? 16384 : 32640;
    this.wave(p, { high: Math.round((all * (v + (all === 16384 ? 1 : 0))) / (all === 16384 ? 256 : 255)), all });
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
  tone(p, hz, ms) {
    this.pin(p);
    if (hz < 31) this.hint('tone() works from 31 Hz up.');
    this.mode[p] = 1;
    const all = Math.round(HZ / Math.max(31, hz));
    this.wave(p, { high: all >> 1, all, until: ms ? this.cycles + ms * 16000 : Infinity });
  }
  noTone(p) {
    if (this.waves.has(p)) this.wave(p, null);
  }
  servo(o) {
    this.wave(o.pin, { high: o.us * 16, all: 320000, servo: o });
  }
  attach(n, fn, mode) {
    if (n < 0 || n > 1)
      this.stop('Interrupts work on D2 and D3. Write digitalPinToInterrupt(2) or digitalPinToInterrupt(3).');
    this.handlers[n] = fn ? { fn: this.p.funcs[fn - 1], mode } : null;
    this.pending[n] = false;
  }
  pulseIn(p, level, limit) {
    this.pin(p);
    const from = this.cycles,
      end = from + limit * 16;
    let state = 0,
      since = 0;
    this.hold({
      step: 160,
      poll: () => {
        const x = this.level[p] === (level ? 1 : 0);
        if (state === 0 && !x) state = 1;
        else if (state === 1 && x) {
          state = 2;
          since = this.cycles;
        } else if (state === 2 && !x) return Math.round((this.cycles - since) / 16);
        return this.cycles >= end ? 0 : undefined;
      },
    });
  }
  // ---- pins, for Board ----
  output(name) {
    const p = NUMBER[name];
    return p === undefined || p > 19
      ? null
      : this.mode[p] === 1
        ? this.out[p]
          ? UP
          : DOWN
        : this.mode[p] === 2
          ? PULL
          : OPEN;
  }
  input(name, x) {
    const p = NUMBER[name];
    if (p === undefined) return;
    this.analog[p] = Math.max(0, Math.min(5, x));
    if (x > 3 || x < 1.5) {
      const v = x > 3 ? 1 : 0;
      if (v !== this.level[p]) {
        this.level[p] = v;
        const h = this.handlers[p - 2];
        if (h && (h.mode === 1 || (h.mode === 2 && !v) || (h.mode === 3 && v))) this.pending[p - 2] = true;
      }
    }
  }
  // ---- running ----
  exec(stop) {
    if (!this.begun) {
      this.begun = this.changed = true;
      return;
    } // let the supply come up before the first line runs
    try {
      while (this.cycles < stop && !this.changed && !this.paused) {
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
          if (w.push) this.stack.push(w.value ?? 0);
          continue;
        }
        this.go(to);
      }
    } catch (e) {
      if (e instanceof SketchStop) throw e;
      if (e instanceof RangeError) this.stop('The sketch ran out of memory.');
      throw e;
    }
  }
  serve() {
    if (this.masked || this.inside) return;
    for (const n of [0, 1])
      if (this.pending[n] && this.handlers[n]) {
        this.pending[n] = false;
        this.inside = true;
        this.cycles += 60;
        this.enter(this.handlers[n].fn, true);
        return;
      }
  }
  enter(f, isr = false) {
    this.frames.push({ fn: this.fn, pc: this.pc, fp: this.fp, line: this.line, isr, wait: this.wait });
    this.wait = null;
    this.fp += this.fn.frame + 4;
    this.fn = f;
    this.pc = f.entry;
    if (this.fp + f.frame > RAM_END - 32)
      this.stop(
        this.frames.length > 40
          ? `${f.name}() keeps calling itself until the memory is full.`
          : 'The memory is full. An Arduino Nano has 2048 bytes for all variables.',
      );
  }
  leave() {
    const f = this.frames.pop();
    this.fn = f.fn;
    this.pc = f.pc;
    this.fp = f.fp;
    if (f.isr) {
      this.wait = f.wait;
      this.inside = false;
      this.line = f.line;
      return true;
    }
    return false;
  }
  go(stop) {
    const { ops, a, b } = this.p,
      S = this.stack,
      m = this.mem,
      V = this.view;
    let cyc = this.cycles;
    const bad = at => {
      this.cycles = cyc;
      this.stop(
        at === 0
          ? 'An address that points nowhere (NULL) is used.'
          : `The address ${at} is outside the memory. Is an index or a pointer wrong?`,
      );
    };
    const get = (at, t) => {
      if (at < 0x100) bad(at);
      switch (t) {
        case 0:
        case 2:
          return m[at];
        case 1:
          return (m[at] << 24) >> 24;
        case 3:
          return ((m[at] | (m[at + 1] << 8)) << 16) >> 16;
        case 4:
          return m[at] | (m[at + 1] << 8);
        case 5:
          return V.getInt32(at, true);
        case 6:
          return V.getUint32(at, true);
        default:
          return V.getFloat32(at, true);
      }
    };
    const set = (at, t, v) => {
      if (at < 0x100 || (at >= RAM_END && this.fn.name !== '(start)')) bad(at);
      switch (t) {
        case 0:
          m[at] = v ? 1 : 0;
          return;
        case 1:
        case 2:
          m[at] = v;
          return;
        case 3:
        case 4:
          m[at] = v;
          m[at + 1] = v >> 8;
          return;
        case 5:
        case 6:
          V.setInt32(at, v, true);
          return;
        default:
          V.setFloat32(at, v, true);
      }
    };
    while (cyc < stop) {
      const pc = this.pc++,
        op = ops[pc];
      cyc++;
      switch (op) {
        case OP.PUSH:
          S.push(a[pc]);
          break;
        case OP.LEA:
          S.push(this.fp + a[pc]);
          break;
        case OP.DUP:
          S.push(S[S.length - 1]);
          break;
        case OP.DROP:
          S.pop();
          break;
        case OP.SWAP: {
          const x = S.pop(),
            y = S.pop();
          S.push(x, y);
          break;
        }
        case OP.LD:
          S.push(get(S.pop(), a[pc]));
          break;
        case OP.LDL:
          S.push(get(this.fp + a[pc], b[pc]));
          break;
        case OP.LDG:
          S.push(get(a[pc], b[pc]));
          break;
        case OP.ST: {
          const v = S.pop();
          set(S.pop(), a[pc], v);
          break;
        }
        case OP.STK: {
          const v = S.pop();
          set(S.pop(), a[pc], v);
          S.push(v);
          break;
        }
        case OP.LDO:
          S.push(this.objects.get(S.pop()) ?? '');
          break;
        case OP.STO: {
          const v = S.pop();
          this.objects.set(S.pop(), v);
          cyc += 40;
          break;
        }
        case OP.STOK: {
          const v = S.pop();
          this.objects.set(S.pop(), v);
          S.push(v);
          cyc += 40;
          break;
        }
        case OP.PRE: {
          const at = S.pop(),
            v = wrap(get(at, a[pc]) + b[pc], a[pc]);
          set(at, a[pc], v);
          S.push(v);
          cyc += 3;
          break;
        }
        case OP.POST: {
          const at = S.pop(),
            v = get(at, a[pc]);
          set(at, a[pc], wrap(v + b[pc], a[pc]));
          S.push(v);
          cyc += 3;
          break;
        }
        case OP.ADD: {
          const y = S.pop(),
            t = a[pc];
          S.push(wrap(S.pop() + y, t));
          if (t === 7) cyc += 100;
          break;
        }
        case OP.SUB: {
          const y = S.pop(),
            t = a[pc];
          S.push(wrap(S.pop() - y, t));
          if (t === 7) cyc += 100;
          break;
        }
        case OP.MUL: {
          const y = S.pop(),
            x = S.pop(),
            t = a[pc];
          S.push(t === 7 ? Math.fround(x * y) : wrap(Math.imul(x, y), t));
          cyc += t === 7 ? 140 : t > 4 ? 70 : 6;
          break;
        }
        case OP.DIV: {
          const y = S.pop(),
            x = S.pop(),
            t = a[pc];
          if (t === 7) {
            S.push(Math.fround(x / y));
            cyc += 480;
            break;
          }
          if (!y) {
            this.cycles = cyc;
            this.stop('This divides by zero.');
          }
          S.push(wrap(Math.trunc(x / y), t));
          cyc += t > 4 ? 600 : 210;
          break;
        }
        case OP.MOD: {
          const y = S.pop(),
            x = S.pop(),
            t = a[pc];
          if (!y) {
            this.cycles = cyc;
            this.stop('This divides by zero.');
          }
          S.push(wrap(x % y, t));
          cyc += t > 4 ? 600 : 210;
          break;
        }
        case OP.AND: {
          const y = S.pop();
          S.push(wrap(S.pop() & y, a[pc]));
          break;
        }
        case OP.OR: {
          const y = S.pop();
          S.push(wrap(S.pop() | y, a[pc]));
          break;
        }
        case OP.XOR: {
          const y = S.pop();
          S.push(wrap(S.pop() ^ y, a[pc]));
          break;
        }
        case OP.SHL: {
          const y = S.pop(),
            x = S.pop();
          S.push(y > 31 || y < 0 ? 0 : wrap(x << y, a[pc]));
          cyc += y & 31;
          break;
        }
        case OP.SHR: {
          const y = S.pop(),
            x = S.pop(),
            t = a[pc];
          S.push(y > 31 || y < 0 ? (x < 0 ? -1 : 0) : wrap(t === 6 ? x >>> y : x >> y, t));
          cyc += y & 31;
          break;
        }
        case OP.EQ: {
          const y = S.pop();
          S.push(S.pop() === y ? 1 : 0);
          break;
        }
        case OP.NE: {
          const y = S.pop();
          S.push(S.pop() !== y ? 1 : 0);
          break;
        }
        case OP.LT: {
          const y = S.pop();
          S.push(S.pop() < y ? 1 : 0);
          break;
        }
        case OP.LE: {
          const y = S.pop();
          S.push(S.pop() <= y ? 1 : 0);
          break;
        }
        case OP.GT: {
          const y = S.pop();
          S.push(S.pop() > y ? 1 : 0);
          break;
        }
        case OP.GE: {
          const y = S.pop();
          S.push(S.pop() >= y ? 1 : 0);
          break;
        }
        case OP.NEG:
          S.push(wrap(-S.pop(), a[pc]));
          break;
        case OP.INV:
          S.push(wrap(~S.pop(), a[pc]));
          break;
        case OP.NOT:
          S.push(S.pop() ? 0 : 1);
          break;
        case OP.CAST:
          S.push(wrap(S.pop(), a[pc]));
          break;
        case OP.JMP:
          this.pc = a[pc];
          break;
        case OP.JZ:
          if (!S.pop()) this.pc = a[pc];
          break;
        case OP.JNZ:
          if (S.pop()) this.pc = a[pc];
          break;
        case OP.CALL:
          cyc += 4;
          this.enter(a[pc]);
          break;
        case OP.CALLP: {
          const f = this.p.funcs[S.pop() - 1];
          if (!f) {
            this.cycles = cyc;
            this.stop('This function pointer points nowhere.');
          }
          this.enter(f);
          break;
        }
        case OP.RET:
          cyc += 4;
          if (this.leave()) {
            this.cycles = cyc;
            return;
          }
          break;
        case OP.NAT: {
          const f = a[pc];
          this.cycles = cyc + f.cost;
          const args = f.n ? S.splice(S.length - f.n, f.n) : [];
          let v = f.run(this, args, f);
          cyc = this.cycles;
          if (this.wait) {
            this.wait.push = !f.void;
            if (this.wait.value === undefined && !this.wait.poll) this.wait.value = v ?? 0;
            if (this.changed) return;
            return;
          }
          if (!f.void) {
            if (f.c >= 0) v = wrap(v ?? 0, f.c);
            S.push(v);
          }
          if (this.changed || this.paused) return;
          break;
        }
        case OP.LINE: {
          this.line = a[pc];
          const st = this.stepping;
          if (st || this.breaks.size) {
            if (
              st
                ? !this.inside && (st.over === undefined || this.frames.length <= st.over) && !st.first
                : this.breaks.has(a[pc]) && this.passed !== pc
            ) {
              this.paused = true;
              this.passed = pc;
              this.stepping = null;
              this.pc = pc;
              this.cycles = cyc - 1;
              return;
            }
            if (st) st.first = false;
            this.passed = -1;
          }
          if ((this.pending[0] || this.pending[1]) && !this.masked && !this.inside) {
            this.cycles = cyc;
            return;
          }
          cyc--;
          break;
        }
        case OP.BOUND: {
          const i = S[S.length - 1];
          if (i < 0 || i >= a[pc]) {
            this.cycles = cyc;
            this.stop(`Index ${i} is outside ${b[pc]}[${a[pc]}], which goes from 0 to ${a[pc] - 1}.`);
          }
          cyc--;
          break;
        }
        case OP.COPY: {
          const from = S.pop(),
            to = S.pop(),
            n = a[pc];
          if (from < 0x100) bad(from);
          m.copyWithin(to, from, from + n);
          if (this.objects.size)
            for (let k = 0; k < n; k++)
              if (this.objects.has(from + k)) this.objects.set(to + k, this.objects.get(from + k));
          cyc += n * 4;
          break;
        }
        case OP.ZERO: {
          const at = S.pop(),
            n = a[pc];
          m.fill(0, at, at + n);
          if (this.objects.size) for (let k = 0; k < n; k++) this.objects.delete(at + k);
          cyc += n * 2;
          break;
        }
        case OP.CSTR:
          S.push(this.cstr(S.pop()));
          break;
        case OP.FMT: {
          const base = S.pop();
          const s = format(S.pop(), a[pc], base);
          S.push(b[pc] ? s.toLowerCase() : s);
          cyc += 300;
          break;
        }
        case OP.CAT: {
          const y = S.pop(),
            x = S.pop();
          if (x.length + y.length > 2000) {
            this.cycles = cyc;
            this.stop('This String has outgrown the memory of an Arduino Nano.');
          }
          S.push(x + y);
          cyc += 120;
          break;
        }
        case OP.SCMP: {
          const y = S.pop(),
            x = S.pop();
          S.push(x < y ? -1 : x > y ? 1 : 0);
          cyc += 60;
          break;
        }
        case OP.CHAT: {
          const i = S.pop(),
            s = S.pop();
          S.push((s.charCodeAt(i) << 24) >> 24 || 0);
          break;
        }
        default:
          throw new Error('op ' + op);
      }
    }
    this.cycles = cyc;
  }
  // ---- looking inside ----
  resume() {
    this.paused = false;
    this.stepping = null;
  }
  pause() {
    this.stepping = { first: false };
  }
  step(over = false) {
    this.passed = -1;
    this.stepping = { first: true, over: over ? this.frames.length : undefined };
    this.paused = false;
  }
  show(ty, at, depth = 0) {
    if (ty.k === 'n') {
      const v = this.view,
        x = [
          () => (this.mem[at] ? 'true' : 'false'),
          () =>
            ty.char
              ? (c => (c > 31 && c < 127 ? `'${String.fromCharCode(c)}'` : String(c)))(v.getInt8(at))
              : v.getInt8(at),
          () => this.mem[at],
          () => v.getInt16(at, true),
          () => v.getUint16(at, true),
          () => v.getInt32(at, true),
          () => v.getUint32(at, true),
          () => +v.getFloat32(at, true).toPrecision(6),
        ][ty.c]();
      return String(x);
    }
    if (ty.k === 'obj') {
      const o = this.objects.get(at);
      return ty.cls === 'String'
        ? JSON.stringify(o ?? '')
        : ty.cls === 'Servo' && o
          ? `${Math.round(o.angle ?? 90)}°`
          : '';
    }
    if (ty.k === 'arr') {
      if (ty.of.char) {
        let s = '';
        for (let i = 0; i < ty.n && this.mem[at + i]; i++) s += String.fromCharCode(this.mem[at + i]);
        return JSON.stringify(s);
      }
      if (depth) return '…';
      const w = this.width(ty.of),
        list = [];
      for (let i = 0; i < Math.min(ty.n, 12); i++) list.push(this.show(ty.of, at + i * w, 1));
      return `{${list.join(', ')}${ty.n > 12 ? ', …' : ''}}`;
    }
    if (ty.k === 'struct')
      return depth ? '…' : `{${ty.members.map(q => `${q.name}: ${this.show(q.ty, at + q.off, 1)}`).join(', ')}}`;
    if (ty.k === 'ptr') {
      const p = this.view.getUint16(at, true);
      if (!p) return 'nowhere';
      if (ty.to.char)
        try {
          return JSON.stringify(this.cstr(p).slice(0, 40));
        } catch {
          return '?';
        }
      return ty.to.k === 'fn' ? (this.p.funcs[p - 1]?.name || '?') + '()' : '0x' + p.toString(16);
    }
    return '';
  }
  width(t) {
    return t.k === 'n'
      ? [1, 1, 1, 2, 2, 4, 4, 4][t.c]
      : t.k === 'arr'
        ? t.n * this.width(t.of)
        : t.k === 'struct'
          ? t.size
          : t.k === 'obj'
            ? t.cls === 'String'
              ? 6
              : 4
            : 2;
  }
  variables() {
    const row = (l, at) => ({ name: l.name, type: sayType(l.ty), value: this.show(l.ty, at) }),
      here = (this.fn.locals || [])
        .filter(l => this.pc >= l.from && this.pc < l.to)
        .map(l => {
          const at = this.fp + l.off;
          return row(l, l.ref ? this.view.getUint16(at, true) : at);
        });
    return { fn: this.fn.name, locals: here, globals: this.p.globals.map(g => row(g, g.at)) };
  }
}
