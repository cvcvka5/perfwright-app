// Runs a Python program on the simulated board: MicroPython on a Pico, ordinary Python on the larger Raspberry Pi models.
import { standsVolts } from './boards.mjs';
import { lineBase, placeOf } from './sources.mjs';
import { builtinsFor } from './pybuiltins.mjs';
import { compilePython } from './pycompile.mjs';
import { Files, os, select, streams } from './pyfiles.mjs';
import { framebuf, machine } from './machine.mjs';
import { MODULES, settle } from './pymodules.mjs';
import { re } from './pyregex.mjs';
import { PySyntax } from './pyparse.mjs';
import { Interpreter } from './pyrun.mjs';
import { LIBRARIES } from './pylibraries.mjs';
import { Class, Instance, Module, Raise, errors, isRunning, makeError, raise, typeOf } from './pyvalues.mjs';
import { reprOf, strOf } from './pytext.mjs';
import { CodeStop, OUT } from './runner.mjs';

const PULL_UP = 1,
  PULL_DOWN = 2;

// Reads a program. Returns what Python runs; throws an error with a line when it cannot be read.
export const builtIntoBoard = name => !!(BOARD[name] || SYSTEM[name]);
export function readPython(source, language, files = {}) {
  const vm = { round: x => x, builtins: new Map() };
  try {
    compilePython(vm, source); // finds what is wrong before it starts
    for (const [name, text] of Object.entries(files))
      if (name.endsWith('.py')) compilePython(vm, text, true, lineBase(files, name));
  } catch (e) {
    if (e instanceof RangeError && /call stack/.test(e.message))
      throw new PySyntax('This is nested too deeply to read.', 1);
    throw e;
  }
  return { source, files, language, warnings: [] };
}

export class Python extends Interpreter {
  constructor(program, sim, wiring, onSerial = () => {}) {
    const micro = program.language !== 'python',
      // a Pico stops at GPIO 29, the biggest ESP32 at 54
      names = [
        ...Array.from({ length: wiring.board?.esp ? 55 : 30 }, (_, i) => 'GP' + i),
        'LED',
        ...(wiring.board?.analog?.includes('A0') ? ['A0'] : []),
      ];
    super(sim, wiring, names, onSerial);
    this.program = program;
    this.micro = micro; // the wording and the limits of MicroPython
    this.single = micro; // floats with 32 bits, as on a Pico
    this.round = micro ? Math.fround : x => x;
    this.pulls = new Uint8Array(names.length);
    this.drains = new Uint8Array(names.length);
    this.strained = new Set(); // pins that got too much
    this.latch = new Uint8Array(names.length); // what was last written to a pin, whether it is an output or not
    this.began = (wiring.now || Date.now)();
    this.files = micro
      ? new Files({ ...program.files, 'main.py': program.source })
      : new Files({ ...program.files, 'main.py': program.source }, '/home/pi', ['/home', '/home/pi', '/tmp']); // they outlast a reset
    this.boot();
  }
  // from the first line, as after power comes
  boot() {
    for (const list of [this.mode, this.out, this.pulls, this.drains, this.latch]) list.fill(0);
    this.waves.clear();
    this.handlers = new Map();
    this.timers = new Map();
    this.pending = [];
    this.masked = false;
    this.watchdog = null;
    this.asks = false;
    this.changed = true;
    this.modules.clear();
    this.builtins = builtinsFor(this);
    this.globals = new Map([['__name__', '__main__']]);
    const frame = { vars: this.globals, globals: this.globals, up: null };
    this.over = false; // whether the program came to its end
    this.strands = [strand({ work: compilePython(this, this.program.source)(frame) }, this.line)];
    this.take(this.strands[0]);
  }

  // ---- strands: the program, and what it runs at the same time ----
  take(next) {
    for (const s of this.strands) {
      if (!s.now) continue;
      for (const key of PLACE) s[key] = this[key];
      s.now = false;
    }
    for (const key of PLACE) this[key] = next[key];
    next.now = true;
  }
  // starts fn beside what runs now
  branch(fn, args, named, daemon = !this.micro) {
    const vm = this,
      work = (function* () {
        return yield* settle(vm.call(fn, args, named));
      })();
    const made = Object.assign(strand({ work, thread: true }, this.line), { daemon });
    this.strands.push(made);
    return null;
  }
  exec(stop) {
    if (this.strands.length < 2) return super.exec(stop);
    while (this.cycles < stop && !this.changed && !this.paused) super.exec(this.turn(stop));
  }
  // gives the next strand that has something to do its turn; answers how long it lasts
  turn(stop) {
    const { wait } = this;
    // short waits belong to a signal the strand makes or measures, and a pulse is watched all the time
    if (wait && (wait.step || (wait.at > this.cycles && wait.at - this.cycles < SHORT))) return stop;
    const here = this.strands.findIndex(s => s.now);
    if (!this.tasks.length) this.strands.splice(here, 1);
    if (this.strands.length < 2) return (this.take(this.strands[0]), stop);
    const line = [...this.strands.slice(here + 1), ...this.strands.slice(0, here + 1)],
      until = s => (s.now ? this.wait : s.wait)?.at ?? 0,
      next = line.find(s => until(s) <= this.cycles) ?? line.reduce((a, b) => (until(b) < until(a) ? b : a));
    if (!next.now) this.take(next);
    return Math.min(stop, Math.max(until(next), this.cycles + (this.wait?.poll ? 1600 : TURN)));
  }
  now() {
    return this.began;
  }
  setNow(ms) {
    this.began = ms;
  }

  // ---- pins ----
  // says when a pin is used that is wired to nothing
  known(n) {
    if (!this.wired.has(this.names[n]) && this.names[n] !== this.board.led)
      this.hint(`${this.names[n]} is not connected to anything on this board.`);
  }
  loose(n) {
    if (!this.wired.has(this.names[n]) && this.names[n] !== 'LED')
      this.hint(`${this.names[n]} is read while nothing drives it. Use Pin.PULL_UP or add a resistor.`);
  }
  output(name) {
    const n = this.number[name],
      { DOWN, PULL, SINK, OPEN } = this.levels;
    if (n === undefined) return null;
    if (this.mode[n] === OUT && !(this.drains[n] && this.out[n])) return super.output(name);
    if (this.mode[n] === OUT && !this.drains[n]) return DOWN;
    return this.pulls[n] & PULL_UP ? PULL : this.pulls[n] & PULL_DOWN ? SINK : OPEN;
  }
  input(name, volts) {
    const most = standsVolts(this.board, name);
    if (volts > most + 0.1 && !this.strained.has(name)) {
      this.strained.add(name);
      this.hint(
        `${name} gets ${volts.toFixed(1)} V, but it only stands ${most} V. Lower it with two resistors or a level shifter.`,
      );
    }
    super.input(name, volts);
  }
  edge(n, v) {
    const h = this.handlers.get(n);
    if (h && h.trigger & (v ? 8 : 4)) this.ask(h.fn, h.args);
  }

  // ---- time, interrupts and timers ----
  // runs fn as soon as the program is between two lines
  ask(fn, args) {
    if (this.pending.length < 8) this.pending.push({ fn, args });
    this.asks = !this.masked;
  }
  turnWaves(stop) {
    let to = super.turnWaves(stop);
    for (const [timer, t] of this.timers) {
      if (t.next <= this.cycles) {
        if (t.fn !== null) this.ask(t.fn, t.args);
        if (t.every) t.next = Math.max(t.next + t.every, this.cycles + 1);
        else this.timers.delete(timer);
      }
      to = Math.min(to, t.next);
    }
    if (this.watchdog && this.cycles > this.watchdog.until)
      this.stop('The watchdog was not fed in time, so the board restarts here. Call feed() more often.');
    return to;
  }
  serve() {
    if (this.masked || !this.pending.length || this.tasks.length > 1) return;
    const { fn, args } = this.pending.shift();
    this.asks = this.pending.length > 0;
    this.tasks.push({
      work: settle(this.call(fn, args)),
      under: { wait: this.wait, given: this.given, line: this.line },
    });
    this.wait = null;
    this.given = undefined;
  }
  answer({ value }) {
    this.given = value;
  }
  go(until) {
    const task = this.tasks.at(-1);
    if (!task) {
      this.cycles = until; // the program is over, its pins stay as they are
      return;
    }
    this.until = until;
    const given = this.given;
    this.given = undefined;
    try {
      const { done } = task.work.next(given);
      if (done) this.end(task);
    } catch (e) {
      this.fail(task, e);
    }
  }
  end({ under }) {
    this.tasks.pop();
    if (!under) return this.leave();
    this.wait = under.wait;
    this.given = under.given;
    this.line = under.line;
  }
  // A program on Linux is over with its last line, and takes its timers and callbacks with it. On a Pico they go on.
  leave() {
    if (this.micro || this.over || this.strands.some(s => (s.now ? this.tasks.length : s.tasks.length) && !s.daemon))
      return;
    this.over = true;
    this.strands = this.strands.filter(s => s.now);
    this.timers.clear();
    const zero = this.modules.get('gpiozero'),
      late = this.handlers.size > 0;
    this.handlers.clear();
    if (zero) this.tasks.push({ work: settle(this.call(zero.dict.get('_shutdown'), [])) });
    if (late || zero?.dict.get('_all').length)
      this.hint(
        'The program ends here, and gpiozero lets go of its pins. To keep it running, write pause() at the end, with from signal import pause.',
      );
  }
  get finished() {
    return this.strands.every(s => !(s.now ? this.tasks : s.tasks).length) && !this.timers.size && !this.handlers.size;
  }
  fail(task, thrown) {
    if (thrown === RESTART) return this.boot();
    if (thrown instanceof CodeStop) throw thrown;
    if (thrown instanceof PySyntax) this.stop(thrown.message);
    const e = this.caught(thrown),
      { value } = e;
    this.frames.length = 0;
    if (value.cls.is(errors.SystemExit)) {
      this.tasks.length = 0;
      return this.leave();
    }
    const text = this.quickly(this.trace(value));
    if (task.under) {
      // an interrupt that goes wrong does not stop the program
      this.print(this.micro ? 'Unhandled exception in IRQ callback handler\n' + text : text);
      this.hint(`An interrupt or timer stopped with ${this.quickly(this.said(value))}.`);
      return this.end(task);
    }
    if (task.thread) {
      this.print((this.micro ? 'Unhandled exception in thread\n' : 'Exception in thread:\n') + text);
      this.hint(`A thread stopped with ${this.quickly(this.said(value))}.`);
      return this.end(task);
    }
    this.print(text);
    this.line = e.line ?? this.line;
    return this.stop(this.quickly(this.said(value)));
  }
  *said(value) {
    const s = yield* settle(strOf(this, value));
    return s ? `${value.cls.name}: ${s}` : value.cls.name;
  }
  // the lines that led to an error, the innermost last
  *trace(value) {
    const { line, trail } = value.at ?? { line: this.line, trail: [] },
      { files = {}, source } = this.program,
      steps = [...trail.map(f => f.line), line].map((n, i) => {
        const at = placeOf(n, files),
          name = at.file ?? 'main.py',
          path = this.micro ? (at.file ?? '<stdin>') : `/home/pi/${name}`;
        return (
          `  File "${path}", line ${at.line}, in ${trail[i - 1]?.fn.name ?? '<module>'}\n` +
          (this.micro ? '' : `    ${(at.file ? files[at.file] : source).split('\n')[at.line - 1]?.trim()}\n`)
        );
      });
    // one that calls itself says so once
    const short = steps.filter((step, i) => step !== steps[i - 1] || step !== steps[i - 2] || step !== steps[i - 3]),
      left = steps.length - short.length;
    if (left) short.splice(steps.indexOf(steps.at(-1)) + 3, 0, `  [Previous line repeated ${left} more times]\n`);
    return `Traceback (most recent call last):\n${short.join('')}${yield* this.said(value)}\n`;
  }
  // runs a generator to its end at once, for text that must not wait
  quickly(work) {
    for (let i = 0; i < 1e5; i++) {
      const r = work.next();
      if (r.done) return r.value;
    }
    return '?';
  }
  raised(name, ...args) {
    return new Raise(makeError(name, ...args));
  }
  restart() {
    throw RESTART;
  }

  // ---- text in and out ----
  print(text) {
    this.cycles += text.length * 16;
    for (const b of new TextEncoder().encode(text)) this.onSerial(b);
  }
  *readLine(echo = true) {
    this.hold({ poll: () => (this.inbox.includes(10) ? null : undefined) });
    yield;
    const line = this.inbox.splice(0, this.inbox.indexOf(10) + 1),
      text = new TextDecoder().decode(Uint8Array.from(line)).trimEnd();
    if (echo) this.print(text + '\n');
    return text;
  }

  // ---- modules ----
  // inside: whether a library asks, which may use everything
  *import(name, inside) {
    const plain =
      this.micro &&
      name !== 'uctypes' &&
      name.startsWith('u') &&
      (SYSTEM[name.slice(1)] || MODULES[name.slice(1)] || LIBRARIES[name.slice(1)])
        ? name.slice(1)
        : name;
    // a file of the program comes before a library of the same name, but not before what is built into the board
    const file = `${plain}.py`,
      mine = this.program.files?.[file];
    if (mine !== undefined && !builtIntoBoard(plain)) {
      if (this.modules.has(plain)) return this.modules.get(plain);
      const globals = new Map([['__name__', plain]]),
        module = new Module(plain, globals);
      this.modules.set(plain, module);
      try {
        yield* compilePython(
          this,
          mine,
          true,
          lineBase(this.program.files, file),
        )({ vars: globals, globals, up: null });
      } catch (e) {
        this.modules.delete(plain); // a later import runs it again
        throw e;
      }
      return module;
    }
    const make =
      BOARD[plain] && (this.micro || inside)
        ? BOARD[plain]
        : plain === 'micropython' && !this.micro
          ? null
          : this.micro && (plain === 'os.path' || BIG.has(plain))
            ? null
            : (SYSTEM[plain] ?? MODULES[plain]);
    const known = this.modules.get(plain),
      library = LIBRARIES[plain],
      text = (this.micro ? library?.micro : library?.full) ?? (inside ? (library?.inner ?? library?.micro) : null),
      allowed = make || text;
    if (known && allowed) return known;
    if (make) {
      const module = new Module(plain, new Map(Object.entries(make(this))));
      this.modules.set(plain, module);
      return module;
    }
    if (!allowed) {
      if (RADIO.test(plain))
        this.hint(`The simulator has no Wi-Fi and no Bluetooth, so the module ${name} is missing.`);
      else this.hint(`The simulator does not have the module ${name}. It knows ${this.knownModules().join(', ')}.`);
      raise(this.micro ? 'ImportError' : 'ModuleNotFoundError', `no module named '${name}'`);
    }
    const globals = new Map([['__name__', plain]]),
      module = new Module(plain, globals);
    this.modules.set(plain, module);
    yield* compilePython(this, text, false)({ vars: globals, globals, up: null });
    return module;
  }
  knownModules() {
    const mine = Object.entries(LIBRARIES).filter(([, l]) => (this.micro ? l.micro : l.full));
    return [
      ...(this.micro ? ['machine', 'framebuf', 'micropython'] : ['os.path']),
      ...['os', 're', 'select'],
      ...Object.keys(MODULES).filter(name => name !== 'micropython' && !(this.micro && BIG.has(name))),
      ...mine.map(([name]) => name),
    ]
      .filter(name => !name.startsWith('_'))
      .sort();
  }

  // ---- looking inside ----
  get watches() {
    return this.stepping || this.breaks.size > 0;
  }
  // called before each line of the program itself
  halts(line) {
    if (this.tasks.length > 1) return false;
    const { stepping } = this;
    if (stepping ? stepping.over !== undefined && this.frames.length > stepping.over : !this.breaks.has(line))
      return false;
    this.stepping = null;
    return (this.paused = true);
  }
  step(over = false) {
    this.stepping = { over: over ? this.frames.length : undefined };
    this.paused = false;
  }
  show(v, depth = 0) {
    if (v instanceof Instance) {
      const text = v.cls.find('__repr__') ? reprOf(this, v) : v;
      if (typeof text === 'string') return text;
      const list = [...v.attrs].slice(0, 6).map(([k, x]) => `${k}=${depth ? '…' : this.show(x, 1)}`);
      return `${v.cls.name}(${list.join(', ')})`;
    }
    const text = reprOf(this, v);
    return (isRunning(text) ? this.quickly(text) : text).slice(0, 200);
  }
  get fn() {
    return { name: this.frames.at(-1)?.fn.name ?? 'main' };
  }
  variables() {
    const hidden = v => typeof v === 'function' || v instanceof Class || v instanceof Module || v?.code !== undefined;
    const rows = vars =>
      [...vars]
        .filter(([name, v]) => !name.startsWith('__') && !hidden(v))
        .map(([name, v]) => ({ name, type: typeOf(v).name, value: this.show(v) }));
    const f = this.frames.at(-1);
    return { fn: this.fn.name, locals: f ? rows(f.vars) : [], globals: rows(this.globals) };
  }
}
const RESTART = Symbol('restart'),
  RADIO = /^(network|socket|ssl|requests|urllib|bluetooth|aioble|umqtt|urequests|ntptime|mqtt|paho)/,
  BIG = new Set(['enum']), // modules a Pico does not come with
  // what a strand has of its own
  PLACE = ['tasks', 'wait', 'given', 'line', 'frames', 'handled'],
  strand = (task, line) => ({
    tasks: [task],
    wait: null,
    given: undefined,
    line,
    frames: [],
    handled: [],
  }),
  SHORT = 16000, // 1 ms
  TURN = 16000,
  BOARD = { __proto__: null, machine, framebuf },
  // modules that need the files or the keyboard
  SYSTEM = { __proto__: null, re, os, 'os.path': os.path, select, sys: vm => ({ ...MODULES.sys(vm), ...streams(vm) }) };
