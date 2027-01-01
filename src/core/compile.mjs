// Turns an Arduino sketch into code for the machine in arduino.mjs. Numbers have the sizes they have on an Arduino Nano: int is 16 bits.
import { lineText, placeOf } from './sources.mjs';
import {
  Parser,
  preprocess,
  SketchError,
  warnings,
  BOOL,
  CHAR,
  INT,
  UINT,
  LONG,
  ULONG,
  FLOAT,
  VOID,
  LIBRARY,
  TOO_DEEP,
} from './cparse.mjs';
import { DRIVER_MACROS, driverText } from './drivers.mjs';
import { FUNCTIONS, CLASSES, INSTANCES, CONSTANTS, PRELUDE } from './library.mjs';

export const OP = Object.fromEntries(
  [
    'PUSH',
    'LEA',
    'DUP',
    'DROP',
    'SWAP',
    'LD',
    'ST',
    'STK',
    'LDL',
    'LDG',
    'LDO',
    'STO',
    'STOK',
    'PRE',
    'POST',
    'ADD',
    'SUB',
    'MUL',
    'DIV',
    'MOD',
    'AND',
    'OR',
    'XOR',
    'SHL',
    'SHR',
    'EQ',
    'NE',
    'LT',
    'LE',
    'GT',
    'GE',
    'NEG',
    'INV',
    'NOT',
    'CAST',
    'JMP',
    'JZ',
    'JNZ',
    'CALL',
    'CALLP',
    'RET',
    'NAT',
    'LINE',
    'BOUND',
    'COPY',
    'ZERO',
    'CSTR',
    'FMT',
    'CAT',
    'SCMP',
    'CHAT',
    'PUTS',
  ].map((n, i) => [n, i]),
);
const CMPS = new Set(['==', '!=', '<', '>', '<=', '>=']),
  SIZE = [1, 1, 1, 2, 2, 4, 4, 4],
  MIN = [0, -128, 0, -32768, 0, -2147483648, 0],
  MAX = [1, 127, 255, 32767, 65535, 2147483647, 4294967295];
export const wrap = (v, c) => {
  switch (c) {
    case 0:
      return v ? 1 : 0;
    case 1:
      return (v << 24) >> 24;
    case 2:
      return v & 255;
    case 3:
      return (v << 16) >> 16;
    case 4:
      return v & 65535;
    case 5:
      return v | 0;
    case 6:
      return v >>> 0;
    default:
      return Math.fround(v);
  }
};
const fail = (m, at) => {
  throw new SketchError(m, at?.line ?? at);
};
const ptr = to => ({ k: 'ptr', to }),
  obj = cls => ({ k: 'obj', cls, name: cls }),
  STR = obj('String'),
  CSTR = ptr(CHAR);
const isStr = t => t.k === 'obj' && t.cls === 'String',
  isText = t =>
    (t.k === 'ptr' && t.to.k === 'n' && t.to.c <= 2 && (t.to.char || t.to.c === 1)) || (t.k === 'arr' && t.of.char);
const code = t => (t.k === 'n' ? t.c : 4),
  promoted = t => (t.k === 'n' ? (t.c < 3 ? INT : t) : UINT);
const usual = (a, b) => {
  a = promoted(a);
  b = promoted(b);
  return a.c >= b.c ? a : b;
};
const fits = (from, to) =>
  from === to || to === 7 ? from < 5 || from === to : from !== 7 && MIN[from] >= MIN[to] && MAX[from] <= MAX[to];
export const sayType = t =>
  t.k === 'ptr'
    ? t.to.char
      ? 'text'
      : t.to.k === 'fn'
        ? 'function'
        : sayType(t.to) + '*'
    : t.k === 'arr'
      ? sayType(t.of) + '[]'
      : t.name || t.k;
const SIG = {
  v: VOID,
  b: BOOL,
  c: CHAR,
  i8: { k: 'n', c: 1, name: 'int8_t' },
  u8: { k: 'n', c: 2, name: 'byte' },
  i16: INT,
  u16: UINT,
  i32: LONG,
  u32: ULONG,
  f: FLOAT,
  s: STR,
  p: ptr(VOID),
  z: CSTR,
};
const near = (name, names) => {
  // a name that is one or two typing mistakes away
  const d = (a, b) => {
    let r = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const n = [i];
      for (let j = 1; j <= b.length; j++) n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] !== b[j - 1]));
      r = n;
    }
    return r[b.length];
  };
  let best = null,
    at = Math.min(3, Math.ceil(name.length / 3) + 1);
  for (const n of names) {
    const x = n.toLowerCase() === name.toLowerCase() ? 0 : d(name, n);
    if (x < at) {
      at = x;
      best = n;
    }
  }
  return best ? ` Did you mean ${best}?` : '';
};

// Returns { ops, a, b, ... } for new Sketch(). Throws SketchError with a line number.
export function compile(source, files = {}) {
  warnings.length = 0;
  const textOf = n => {
    const at = placeOf(n, files);
    return (at.file ? files[at.file] : source)?.split('\n')[at.line - 1];
  };
  try {
    return new Compiler(source, files).run();
  } catch (e) {
    // the parser calls itself for every bracket, so enough of them fill the stack
    if (e instanceof RangeError && /call stack/.test(e.message)) throw new SketchError(TOO_DEEP, 1);
    const why = e instanceof SketchError && warnings.find(w => w.define && textOf(e.line)?.includes(w.define));
    if (why) throw new SketchError(why.text, why.line);
    throw e;
  }
}

class Compiler {
  constructor(source, files = {}) {
    this.files = files;
    if (Object.values(files).reduce((n, text) => n + text.length, source.length) > 200000)
      throw new SketchError('This sketch is too long for the simulator.', 1);
    const now = new Date(),
      pre = preprocess(
        source,
        {
          ...DRIVER_MACROS,
          ARDUINO: '10819',
          __AVR__: '1',
          __AVR_ATmega328P__: '1',
          ARDUINO_AVR_NANO: '1',
          ARDUINO_ARCH_AVR: '1',
          F_CPU: '16000000L',
          __DATE__: `"${now.toLocaleString('en-US', { month: 'short' })} ${String(now.getDate()).padStart(2)} ${now.getFullYear()}"`,
          __TIME__: `"${now.toTimeString().slice(0, 8)}"`,
        },
        files,
      );
    this.types = new Map([['String', STR], ...pre.includes.flatMap(i => LIBRARY[i.file]).map(c => [c, obj(c)])]);
    this.includes = pre.includes.map(i => i.file);
    const drivers = driverText(this.includes);
    if (drivers) this.includes.push('Wire.h');
    const driverToks = preprocess(drivers).toks;
    this.words = new Set([...driverToks, ...pre.toks].filter(t => t.t === 'id').map(t => t.v));
    const driverParser = new Parser(driverToks, this.types),
      driverCode = driverParser.program().map(item => ({ ...item, quiet: true }));
    for (const type of this.types.values())
      if (type.k === 'struct') for (const method of type.methods) method.quiet = true;
    this.parser = new Parser(pre.toks, this.types);
    this.ast = this.parser.program();
    this.parser.enums = [...(driverParser.enums || []), ...(this.parser.enums || [])];
    this.user = this.ast.filter(x => x.k === 'func').length;
    for (const [name, text] of Object.entries(PRELUDE))
      if (this.words.has(name) && !this.ast.some(x => x.k === 'func' && x.name === name)) {
        const p = new Parser(preprocess(text).toks, this.types);
        this.ast.push(...p.program().map(f => ({ ...f, quiet: true })));
      }
    this.ast.unshift(...driverCode);
    this.ops = [];
    this.a = [];
    this.b = [];
    this.lines = [];
    this.line = 0;
    this.label = -1;
    this.funcs = [];
    this.byName = new Map();
    this.globals = new Map();
    this.scopes = [this.globals];
    this.at = 0x100;
    this.flashAt = 0x1000;
    this.image = [];
    this.strings = new Map();
    this.fn = null;
    this.loops = [];
    this.info = [];
    this.typesOf = new WeakMap();
  }
  run() {
    for (const e of this.parser.enums || []) this.enumItems(e);
    for (const f of this.ast) if (f.k === 'func') this.declare(f);
    for (const t of new Set(this.types.values())) if (t.k === 'struct') for (const m of t.methods) this.declare(m);
    for (const need of ['setup', 'loop'])
      if (!this.byName.get(need)?.some(f => f.node.body))
        throw new SketchError(`Every sketch needs a function void ${need}() { }.${near(need, this.byName.keys())}`, 1);
    const init = this.func0('(start)');
    this.fn = init;
    this.line = 0;
    for (const v of this.ast) if (v.k === 'var') this.global(v);
    this.emit(OP.RET);
    init.end = this.ops.length;
    for (const f of this.funcs) if (f.node?.body && !f.done) this.body(f); // the list grows while templates of methods are added
    const boot = this.func0('(boot)');
    this.fn = boot;
    this.emit(OP.CALL, init);
    this.emit(OP.CALL, this.byName.get('setup')[0]);
    const again = this.here();
    this.emit(OP.CALL, this.byName.get('loop')[0]);
    this.emit(OP.JMP, again);
    if (this.serialUsed && !this.serialBegun)
      warnings.push({
        line: this.serialUsed,
        text: 'Serial.begin(9600) is missing in setup(), so nothing is printed.',
      });
    const ram = this.at - 0x100;
    if (ram > 2048)
      throw new SketchError(`The variables need ${ram} bytes, but an Arduino Nano has 2048 bytes of memory.`, 1);
    const seen = new Set();
    return {
      ops: Uint8Array.from(this.ops),
      a: this.a,
      b: this.b,
      lines: Uint16Array.from(this.lines),
      funcs: this.funcs,
      boot,
      image: this.image,
      ram,
      stack: this.at,
      globals: this.info,
      warnings: warnings
        .filter(w => {
          const k = w.line + w.text;
          return w.line > 0 && !seen.has(k) && seen.add(k);
        })
        .sort((x, y) => x.line - y.line),
    };
  }
  // ---- emitting ----
  emit(op, a, b = 0) {
    if (arguments.length < 2) a = 0;
    const n = this.ops.length - 1;
    if (
      op === OP.LD &&
      this.label !== n + 1 &&
      (this.ops[n] === OP.LEA || (this.ops[n] === OP.PUSH && typeof this.a[n] === 'number'))
    ) {
      this.b[n] = a;
      this.ops[n] = this.ops[n] === OP.LEA ? OP.LDL : OP.LDG;
      return n;
    }
    if (op === OP.CAST && this.label !== n + 1 && this.ops[n] === OP.PUSH) {
      this.a[n] = wrap(this.a[n], a);
      return n;
    }
    if (
      op === OP.ADD &&
      a === 4 &&
      this.label !== n + 1 &&
      this.ops[n] === OP.PUSH &&
      this.label !== n &&
      (this.ops[n - 1] === OP.LEA || this.ops[n - 1] === OP.PUSH)
    ) {
      this.a[n - 1] += this.a[n];
      this.ops.pop();
      this.a.pop();
      this.b.pop();
      this.lines.pop();
      return n - 1;
    }
    this.ops.push(op);
    this.a.push(a);
    this.b.push(b);
    this.lines.push(this.line);
    return n + 1;
  }
  here() {
    return (this.label = this.ops.length);
  }
  jump(op, to = 0) {
    return this.emit(op, to);
  }
  patch(...at) {
    const h = this.here();
    for (const k of at) this.a[k] = h;
  }
  func0(name, node = null) {
    const f = { name, node, params: [], ret: VOID, entry: 0, frame: 0, locals: [], id: this.funcs.length };
    this.funcs.push(f);
    f.entry = this.ops.length;
    return f;
  }
  // ---- types ----
  size(t, at) {
    if (t.k === 'n') return SIZE[t.c];
    if (t.k === 'ptr') return 2;
    if (t.k === 'obj') return t.cls === 'String' ? 6 : 4;
    if (t.k === 'arr') {
      if (t.n === null) fail('This array needs a size.', at);
      if (typeof t.n !== 'number') {
        const f = this.fold(t.n);
        if (!f || f.ty.c === 7) fail('The size of an array has to be a fixed whole number.', t.n);
        if (f.v < 1) fail('An array needs at least one element.', t.n);
        t.n = f.v;
      }
      return t.n * this.size(t.of, at);
    }
    if (t.k === 'struct') {
      if (t.size === undefined) {
        if (t.busy) fail(`${t.name} contains itself.`, t);
        if (!t.members.length && !t.methods.length) fail(`${t.name} is not defined.`, at);
        t.busy = true;
        let o = 0;
        for (const m of t.members) {
          this.known(m.ty, m);
          m.off = o;
          o += this.size(m.ty, m);
        }
        t.size = Math.max(1, o);
        t.busy = false;
      }
      return t.size;
    }
    if (t.k === 'void') fail('void has no value.', at);
    return 2;
  }
  known(ty, at) {
    if (ty.k === 'auto') fail('auto needs a value here.', at);
    return ty;
  }
  hasObj(t) {
    return (
      t.k === 'obj' ||
      (t.k === 'arr' && this.hasObj(t.of)) ||
      (t.k === 'struct' && t.members.some(m => this.hasObj(m.ty)))
    );
  }
  preset(t) {
    return t.k === 'struct' && t.members.some(m => m.init || this.preset(m.ty));
  }
  enumItems(e) {
    if (e.placed) return;
    e.placed = true;
    for (const it of e.items) {
      const f = this.fold(it.init);
      if (!f) fail(`${it.name} needs a fixed value.`, it);
      this.scopes.at(-1).set(it.name, { kind: 'const', v: f.v, ty: INT });
    }
  }
  // ---- names ----
  declare(node) {
    const list = node.of ? (node.of.table ||= new Map()) : this.byName,
      all = list.get(node.name) || [],
      same = all.find(
        f =>
          f.params.length === node.params.length &&
          f.params.every((p, i) => sayType(p.ty) === sayType(node.params[i].ty)),
      );
    if (same) {
      if (same.node.body && node.body)
        fail(`${node.name}() is written twice, also in ${lineText(same.node.line, this.files)}.`, node);
      node.params.forEach((p, i) => {
        p.init ||= same.params[i].init;
        if (!node.body) same.params[i].init ||= p.init;
      });
      if (node.body) {
        same.node = node;
        same.params = node.params;
      }
      return;
    }
    if (!node.of && !node.quiet && FUNCTIONS[node.name]) this.shadow = node.name;
    const f = this.func0(node.name, node);
    f.params = node.params;
    f.ret = node.ret;
    f.of = node.of;
    f.quiet = node.quiet;
    all.push(f);
    list.set(node.name, all);
  }
  find(name) {
    for (let i = this.scopes.length - 1; i > 0; i--) if (this.scopes[i].has(name)) return this.scopes[i].get(name);
    const m = this.fn?.of?.members.find(x => x.name === name);
    if (m) {
      this.size(this.fn.of);
      return { kind: 'field', m, ty: m.ty };
    }
    if (this.globals.has(name)) return this.globals.get(name);
    if (this.byName.has(name)) return { kind: 'fn', list: this.byName.get(name) };
    if (Object.hasOwn(CONSTANTS, name)) {
      const [v, t] = CONSTANTS[name];
      return { kind: 'const', v, ty: SIG[t] };
    }
    if (/^B[01]{1,8}$/.test(name)) return { kind: 'const', v: parseInt(name.slice(1), 2), ty: INT };
    if (Object.hasOwn(INSTANCES, name)) {
      const need = INSTANCES[name].need;
      if (need && !this.includes.some(i => i === need || (need === 'Wire.h' && LIBRARY[i].length && i !== 'Servo.h')))
        return null;
      return { kind: 'inst', ty: obj(INSTANCES[name].cls), name };
    }
    return null;
  }
  unknown(e, call) {
    const names = call
        ? [...this.byName.keys(), ...Object.keys(FUNCTIONS)]
        : [
            ...this.scopes.flatMap(s => [...s.keys()]),
            ...this.byName.keys(),
            ...Object.keys(FUNCTIONS),
            ...Object.keys(CONSTANTS),
            ...Object.keys(INSTANCES),
          ],
      n = e.name;
    if (INSTANCES[n]?.need) fail(`${n} needs #include <${INSTANCES[n].need}> at the top.`, e);
    if (/^(DDR|PORT|PIN)[BCD]$|^(TCCR|TIMSK|OCR|TCNT|ADC|UCSR)/.test(n))
      fail(`Direct access to ${n} is not supported here. Use pinMode and digitalWrite, or load a .hex file.`, e);
    fail(`${n} is not known${call ? ' as a function' : ''}.${near(n, names)}`, e);
  }
  slot(ty, at) {
    const off = this.fn.used ?? 0;
    this.fn.used = off + this.size(ty, at);
    this.fn.frame = Math.max(this.fn.frame, this.fn.used);
    return off;
  }
  local(name, ty, at, more = {}) {
    const scope = this.scopes.at(-1);
    if (name && scope.has(name)) fail(`${name} is already declared in this block.`, at);
    const off = this.slot(ty, at),
      s = { kind: 'local', off, ty: more.ref ? ty.to : ty, ...more };
    if (name) {
      scope.set(name, s);
      if (!this.fn.quiet)
        this.fn.locals.push({ name, ty: s.ty, off, ref: more.ref, from: this.ops.length, to: 1e9, scope });
    }
    return s;
  }
  leave(scope) {
    for (const l of this.fn.locals)
      if (l.scope === scope) {
        l.to = this.ops.length;
        delete l.scope;
      }
    this.scopes.pop();
  }
  text(v, flash = false) {
    const key = (flash ? 'F' : 'R') + v;
    if (!this.strings.has(key)) {
      const at = flash ? this.flashAt : this.at;
      for (let i = 0; i < v.length; i++) this.image.push([at + i, v.charCodeAt(i) & 255]);
      if (flash) this.flashAt += v.length + 1;
      else this.at += v.length + 1;
      this.strings.set(key, at);
    }
    return this.strings.get(key);
  }
  // ---- variables ----
  shape(v) {
    // fills in auto and [] from the value
    if (v.ty.k === 'auto') {
      if (!v.init) fail(`auto ${v.name} needs a value.`, v);
      const t = this.typeOf(v.init);
      v.ty = t.k === 'arr' ? ptr(t.of) : t;
    }
    if (v.ty.k === 'arr' && v.ty.n === null) {
      v.ty = { ...v.ty };
      if (v.init?.k === 'str') v.ty.n = v.init.v.length + 1;
      else if (v.init?.k === 'init') v.ty.n = v.init.list.length;
      else fail(`${v.name}[] needs a size or a list of values.`, v);
    }
    if (v.ty.k === 'void') fail(`${v.name} cannot be void.`, v);
    return this.size(v.ty, v);
  }
  global(v, scope = this.globals, hidden = false) {
    if (v.extern && !v.init) return;
    if (scope.has(v.name) && scope === this.globals) fail(`${v.name} is declared twice.`, v);
    this.line = v.line;
    const n = this.shape(v);
    if (v.const && v.ty.k === 'n' && v.init) {
      const f = this.fold(v.init);
      if (f) {
        this.range(f, v.ty, v.init);
        scope.set(v.name, { kind: 'const', v: wrap(f.v, v.ty.c), ty: v.ty });
        return;
      }
    }
    const at = v.flash ? this.flashAt : this.at;
    if (v.flash) this.flashAt += n;
    else this.at += n;
    if (this.flashAt > 0xf000) fail('The sketch has too much fixed data for the simulator.', v);
    const s = { kind: 'global', at, ty: v.ty, const: v.const };
    scope.set(v.name, s);
    if (!hidden && !v.flash) this.info.push({ name: v.name, ty: v.ty, at });
    this.start(v, () => this.emit(OP.PUSH, at), true);
    return s;
  }
  // puts the first value into a variable; where() pushes its address
  start(v, where, zeroed = false) {
    const ty = v.ty,
      args =
        v.args ||
        (v.init?.k === 'init' && ty.k !== 'arr' && (ty.k === 'obj' || (ty.k === 'struct' && ty.table?.has(ty.name)))
          ? v.init.list
          : null);
    if (ty.k === 'n' && v.args) {
      if (v.args.length !== 1) fail(`${v.name} takes one value.`, v);
      v = { ...v, init: v.args[0] };
    }
    if (ty.k === 'struct' && ty.table?.has(ty.name) && (args || !v.init)) {
      this.clear(ty, where, zeroed);
      where();
      return this.callUser(ty.table.get(ty.name), args || [], v, `${ty.name}`, true);
    }
    if (ty.k === 'obj' && (args || !v.init)) {
      where();
      this.makeObj(ty, args || [], v);
      this.emit(OP.STO);
      return;
    }
    if (!v.init) {
      if ((this.hasObj(ty) && !zeroed) || this.preset(ty)) this.clear(ty, where, zeroed);
      return;
    }
    this.fill(ty, v.init, where, zeroed);
  }
  clear(ty, where, zeroed) {
    if (!zeroed) {
      where();
      this.emit(OP.ZERO, this.size(ty));
    }
    if (ty.k === 'struct')
      for (const m of ty.members)
        if (m.init)
          this.fill(
            m.ty,
            m.init,
            () => {
              where();
              this.emit(OP.PUSH, m.off);
              this.emit(OP.ADD, 4);
            },
            true,
          );
        else if (this.preset(m.ty))
          this.clear(
            m.ty,
            () => {
              where();
              this.emit(OP.PUSH, m.off);
              this.emit(OP.ADD, 4);
            },
            true,
          );
  }
  fill(ty, e, where, zeroed) {
    const at = off => () => {
      where();
      this.emit(OP.PUSH, off);
      this.emit(OP.ADD, 4);
    };
    if (ty.k === 'arr') {
      if (e.k === 'str' && ty.of.k === 'n' && ty.of.c <= 2) {
        if (e.v.length + 1 > ty.n)
          fail(`This text needs ${e.v.length + 1} places with its end mark, but the array has ${ty.n}.`, e);
        if (!zeroed) {
          where();
          this.emit(OP.ZERO, ty.n);
        }
        where();
        this.emit(OP.PUSH, this.text(e.v, true));
        this.emit(OP.COPY, e.v.length + 1);
        return;
      }
      if (e.k !== 'init') fail('An array takes its values in { }.', e);
      if (e.list.length > ty.n) fail(`${e.list.length} values are too many for an array of ${ty.n}.`, e);
      const w = this.size(ty.of);
      if (!zeroed && (e.list.length < ty.n || this.hasObj(ty) || ty.of.k === 'arr')) {
        where();
        this.emit(OP.ZERO, this.size(ty));
      }
      e.list.forEach((x, i) => this.fill(ty.of, x, at(i * w), true));
      return;
    }
    if (ty.k === 'struct' && e.k === 'init') {
      if (ty.table?.has(ty.name)) {
        where();
        return this.callUser(ty.table.get(ty.name), e.list, e, ty.name, true);
      }
      this.clear(ty, where, zeroed);
      if (e.list.length > ty.members.length)
        fail(`${ty.name} has ${ty.members.length} members, not ${e.list.length}.`, e);
      e.list.forEach((x, i) => {
        const m = x.field ? ty.members.find(q => q.name === x.field) : ty.members[i];
        if (!m) fail(`${ty.name} has no member ${x.field}.`, x);
        this.fill(m.ty, x, at(m.off), true);
      });
      return;
    }
    if (e.k === 'init') {
      if (ty.k === 'obj') {
        where();
        this.makeObj(ty, e.list, e);
        this.emit(OP.STO);
        return;
      }
      if (e.list.length > 1) fail('One value is enough here.', e);
      if (!e.list.length) {
        where();
        this.emit(OP.ZERO, this.size(ty));
        return;
      }
      e = e.list[0];
    }
    where();
    const t = this.gen(e);
    this.conv(t, ty, e);
    this.store(ty);
  }
  store(ty, keep = false) {
    if (ty.k === 'struct') {
      this.emit(OP.COPY, this.size(ty));
      return;
    }
    this.emit(ty.k === 'obj' ? (keep ? OP.STOK : OP.STO) : keep ? OP.STK : OP.ST, ty.k === 'obj' ? 0 : code(ty));
  }
  // ---- functions ----
  body(f) {
    f.done = true;
    this.fn = f;
    f.entry = this.ops.length;
    f.locals = [];
    f.used = 0;
    f.frame = 0;
    const n = f.node;
    this.line = n.line;
    this.here();
    this.scopes = [this.globals, new Map()];
    const top = this.scopes[1];
    if (f.of) this.size(f.of);
    if (f.of) this.local('this', ptr(f.of), n);
    const ps = n.params.map(p => this.local(p.name, p.ref ? ptr(p.ty) : p.ty, p, p.ref ? { ref: true } : {}));
    for (const p of [...ps].reverse()) {
      const ty = p.ref ? UINT : p.ty;
      this.emit(OP.LEA, p.off);
      this.emit(OP.SWAP);
      this.store(ty);
    }
    if (f.of) {
      this.emit(OP.LEA, 0);
      this.emit(OP.SWAP);
      this.emit(OP.ST, 4);
    }
    for (const it of n.inits) {
      const m = f.of.members.find(x => x.name === it.name);
      if (!m) fail(`${f.of.name} has no member ${it.name}.`, it);
      this.start(
        {
          name: m.name,
          ty: m.ty,
          line: it.line,
          ...(m.ty.k === 'n' || m.ty.k === 'ptr'
            ? { init: it.args[0] || { k: 'num', v: 0, ty: INT, line: it.line } }
            : { args: it.args }),
        },
        () => {
          this.emit(OP.LDL, 0, 4);
          this.emit(OP.PUSH, m.off);
          this.emit(OP.ADD, 4);
        },
      );
    }
    this.stmts(n.body.body);
    this.line = n.body.end;
    if (!f.quiet) this.emit(OP.LINE, n.body.end);
    if (f.ret.k !== 'void') {
      if (!this.returns(n.body))
        warnings.push({ line: f.quiet ? 0 : n.body.end, text: `${f.name}() can end without returning a value.` });
      this.emit(OP.PUSH, f.ret.k === 'obj' ? '' : 0);
    }
    this.emit(OP.RET);
    this.leave(top);
    f.end = this.ops.length;
  }
  returns(s) {
    if (!s) return false;
    if (s.k === 'return') return true;
    if (s.k === 'block') return s.body.some(x => this.returns(x));
    if (s.k === 'if') return !!s.b && this.returns(s.a) && this.returns(s.b);
    if (s.k === 'switch')
      return (
        s.cases.some(c => c.v === null) &&
        s.cases.every((c, i) => c.body.some(x => this.returns(x)) || (!c.body.length && i < s.cases.length - 1))
      );
    return (s.k === 'while' && s.c.k === 'num') || (s.k === 'for' && !s.c) || (s.k === 'while' && s.c.name === 'true');
  }
  stmts(list) {
    for (const s of list) this.stmt(s);
  }
  scoped(run) {
    const used = this.fn.used,
      scope = new Map();
    this.scopes.push(scope);
    run();
    this.leave(scope);
    this.fn.used = used;
  }
  stmt(s) {
    this.line = s.line;
    if (!['block', 'empty'].includes(s.k) && !this.fn.quiet) this.emit(OP.LINE, s.line);
    switch (s.k) {
      case 'empty':
        return;
      case 'block':
        return this.scoped(() => this.stmts(s.body));
      case 'expr': {
        if (s.e.k === 'bin' && s.e.op === '==')
          warnings.push({ line: s.line, text: '== compares and does nothing here. To store a value, write =.' });
        if (s.e.k === 'id' && this.find(s.e.name)?.kind === 'fn')
          warnings.push({ line: s.line, text: `${s.e.name} is only called with brackets: ${s.e.name}();` });
        const t = this.gen(s.e, true);
        if (t.k !== 'void') this.emit(OP.DROP);
        return;
      }
      case 'decl':
        for (const v of s.vars) this.declareLocal(v);
        return;
      case 'if': {
        this.truth(s.c);
        const no = this.jump(OP.JZ);
        this.scoped(() => this.stmt(s.a));
        if (!s.b) return this.patch(no);
        const end = this.jump(OP.JMP);
        this.patch(no);
        this.scoped(() => this.stmt(s.b));
        return this.patch(end);
      }
      case 'while': {
        const top = this.here();
        this.truth(s.c);
        const no = this.jump(OP.JZ),
          l = this.loop(() => this.stmt(s.body));
        for (const k of l.next) this.a[k] = top;
        this.line = s.line;
        if (!this.fn.quiet) this.emit(OP.LINE, s.line);
        this.jump(OP.JMP, top);
        return this.patch(no, ...l.out);
      }
      case 'do': {
        const top = this.here(),
          l = this.loop(() => this.stmt(s.body));
        this.patch(...l.next);
        this.truth(s.c);
        this.jump(OP.JNZ, top);
        return this.patch(...l.out);
      }
      case 'for':
        return this.scoped(() => {
          if (s.init) {
            if (s.init.k === 'decl') for (const v of s.init.vars) this.declareLocal(v);
            else {
              const t = this.gen(s.init.e, true);
              if (t.k !== 'void') this.emit(OP.DROP);
            }
          }
          const top = this.here(),
            no = s.c ? [(this.truth(s.c), this.jump(OP.JZ))] : [],
            l = this.loop(() => this.stmt(s.body));
          this.patch(...l.next);
          this.line = s.line;
          if (!this.fn.quiet) this.emit(OP.LINE, s.line);
          if (s.step) {
            const t = this.gen(s.step, true);
            if (t.k !== 'void') this.emit(OP.DROP);
          }
          this.jump(OP.JMP, top);
          this.patch(...no, ...l.out);
        });
      case 'each':
        return this.scoped(() => {
          const t = this.typeOf(s.over);
          if (t.k !== 'arr') fail('for (x : list) needs an array.', s);
          this.size(t);
          const w = this.size(t.of),
            i = this.slot(UINT),
            ty = s.d.ty.k === 'auto' ? t.of : s.d.ty,
            x = this.local(s.d.name, s.d.ref ? ptr(ty) : ty, s.d, s.d.ref ? { ref: true } : {});
          this.emit(OP.LEA, i);
          this.emit(OP.PUSH, 0);
          this.emit(OP.ST, 4);
          const top = this.here();
          this.emit(OP.LDL, i, 4);
          this.emit(OP.PUSH, t.n);
          this.emit(OP.LT);
          const no = this.jump(OP.JZ);
          this.emit(OP.LEA, x.off);
          this.addr(s.over);
          this.emit(OP.LDL, i, 4);
          this.emit(OP.PUSH, w);
          this.emit(OP.MUL, 4);
          this.emit(OP.ADD, 4);
          if (s.d.ref) this.emit(OP.ST, 4);
          else {
            this.load(t.of);
            this.conv(t.of, ty, s);
            this.store(ty);
          }
          const l = this.loop(() => this.stmt(s.body));
          this.patch(...l.next);
          this.emit(OP.LEA, i);
          this.emit(OP.PRE, 4, 1);
          this.emit(OP.DROP);
          this.jump(OP.JMP, top);
          this.patch(no, ...l.out);
        });
      case 'switch':
        return this.scoped(() => {
          const ty = this.typeOf(s.e);
          if (ty.k !== 'n' || ty.c === 7) fail('switch works with whole numbers and characters only.', s);
          const p = promoted(ty),
            off = this.slot(p);
          this.emit(OP.LEA, off);
          this.gen(s.e);
          this.emit(OP.ST, p.c);
          const seen = new Set();
          const at = s.cases.map(c => {
              if (c.v === null) return null;
              const f = this.fold(c.v);
              if (!f) fail('A case needs a fixed value.', c.v);
              if (seen.has(f.v)) fail(`case ${f.v} is there twice.`, c.v);
              seen.add(f.v);
              this.emit(OP.LDL, off, p.c);
              this.emit(OP.PUSH, f.v);
              this.emit(OP.EQ);
              return this.jump(OP.JNZ);
            }),
            miss = this.jump(OP.JMP);
          const l = this.loop(
            () =>
              s.cases.forEach((c, i) => {
                this.patch(at[i] ?? miss);
                this.stmts(c.body);
              }),
            true,
          );
          this.patch(...l.out);
          if (!at.includes(null)) this.patch(miss);
        });
      case 'break': {
        const l = this.loops.at(-1);
        if (!l) fail('break only works inside a loop or switch.', s);
        l.out.push(this.jump(OP.JMP));
        return;
      }
      case 'continue': {
        const l = this.loops.findLast(x => !x.sw);
        if (!l) fail('continue only works inside a loop.', s);
        l.next.push(this.jump(OP.JMP));
        return;
      }
      case 'return': {
        const r = this.fn.ret;
        if (!s.e) {
          if (r.k !== 'void') fail(`${this.fn.name}() has to return a ${sayType(r)}.`, s);
          return void this.emit(OP.RET);
        }
        if (r.k === 'void') {
          const t = this.typeOf(s.e);
          if (t.k === 'void') {
            this.gen(s.e, true);
            return void this.emit(OP.RET);
          }
          fail(`${this.fn.name}() is void, so it cannot return a value. Write its type instead of void.`, s);
        }
        if (this.fn.node.retRef) this.addr(s.e);
        else if (s.e.k === 'init') {
          const off = this.slot(r);
          this.start({ name: '', ty: r, init: s.e, line: s.line }, () => this.emit(OP.LEA, off));
          this.emit(OP.LEA, off);
          if (r.k !== 'struct') this.load(r);
        } else {
          const t = this.gen(s.e);
          this.conv(t, r, s.e);
        }
        this.emit(OP.RET);
        return;
      }
    }
  }
  loop(run, sw = false) {
    const l = { out: [], next: [], sw };
    this.loops.push(l);
    this.scoped(run);
    this.loops.pop();
    return l;
  }
  declareLocal(v) {
    for (const e of this.parser.enums || []) this.enumItems(e);
    if (v.ref) {
      const t = this.typeOf(v.init || fail(`${v.name} needs something to refer to.`, v)),
        s = this.local(v.name, ptr(v.ty.k === 'auto' ? t : v.ty), v, { ref: true });
      this.emit(OP.LEA, s.off);
      this.addr(v.init);
      this.emit(OP.ST, 4);
      return;
    }
    if (v.static) {
      const save = this.ops.length,
        f = v.init && v.init.k !== 'init' ? this.fold(v.init) : null;
      if ((!v.init && v.ty.k !== 'obj' && !v.args) || f) {
        const scope = this.scopes.at(-1),
          n = this.shape(v),
          at = this.at;
        this.at += n;
        if (f && v.ty.k === 'n') this.poke(at, f.v, v.ty.c);
        else if (f) this.poke(at, f.v, 4);
        scope.set(v.name, { kind: 'global', at, ty: v.ty });
        this.info.push({ name: v.name, ty: v.ty, at });
        return save;
      }
      const flag = this.at++;
      this.emit(OP.PUSH, flag);
      this.emit(OP.LD, 2);
      const skip = this.jump(OP.JNZ),
        scope = this.scopes.at(-1),
        n = this.shape(v),
        at = this.at;
      this.at += n;
      scope.set(v.name, { kind: 'global', at, ty: v.ty });
      this.info.push({ name: v.name, ty: v.ty, at });
      this.start(v, () => this.emit(OP.PUSH, at), true);
      this.emit(OP.PUSH, flag);
      this.emit(OP.PUSH, 1);
      this.emit(OP.ST, 2);
      this.patch(skip);
      return;
    }
    if (v.const && v.ty.k === 'n' && v.init) {
      const f = this.fold(v.init);
      if (f) {
        this.range(f, v.ty, v.init);
        this.scopes.at(-1).set(v.name, { kind: 'const', v: wrap(f.v, v.ty.c), ty: v.ty });
        return;
      }
    }
    this.shape(v);
    const s = this.local(null, v.ty, v),
      scope = this.scopes.at(-1);
    if (scope.has(v.name)) fail(`${v.name} is already declared in this block.`, v);
    this.start(v, () => this.emit(OP.LEA, s.off));
    s.const = v.const;
    scope.set(v.name, s);
    if (!this.fn.quiet)
      this.fn.locals.push({ name: v.name, ty: v.ty, off: s.off, from: this.ops.length, to: 1e9, scope });
  }
  poke(at, v, c) {
    v = wrap(v, c);
    const b = new DataView(new ArrayBuffer(4));
    if (c === 7) b.setFloat32(0, v, true);
    else b.setUint32(0, v >>> 0, true);
    for (let i = 0; i < SIZE[c]; i++) this.image.push([at + i, b.getUint8(i)]);
  }
  // ---- fixed values ----
  range(f, ty, at) {
    if ((at?.k === 'bin' && warnings.some(w => w.line === at.line)) || ty.c === 7 || f.ty.c === 7 || !at?.line) return;
    if (f.v < MIN[ty.c] || f.v > MAX[ty.c])
      if (!(f.v < 0 && [2, 4, 6].includes(ty.c) && f.v === -1) && !(ty.c <= 2 && f.v >= -128 && f.v <= 255))
        warnings.push({
          line: this.fn?.quiet ? 0 : at.line,
          text: `${f.v} does not fit in ${sayType(ty)}, which holds ${MIN[ty.c]} to ${MAX[ty.c]}. It becomes ${wrap(f.v, ty.c)}.`,
        });
  }
  fold(e) {
    switch (e.k) {
      case 'num':
        return { v: e.v, ty: e.ty };
      case 'id': {
        const s = this.find(e.name);
        return s?.kind === 'const' ? { v: s.v, ty: s.ty } : null;
      }
      case 'sizeof':
        return { v: this.size(e.ty || this.typeOf(e.a), e), ty: UINT };
      case 'cast':
      case 'make': {
        if (e.ty.k !== 'n' || (e.args && e.args.length !== 1)) return null;
        const f = this.fold(e.a || e.args[0]);
        return f && { v: wrap(f.v, e.ty.c), ty: e.ty };
      }
      case 'un': {
        if (!'-+!~'.includes(e.op)) return null;
        const f = this.fold(e.a);
        if (!f || f.ty.k !== 'n') return null;
        if (e.op === '!') return { v: f.v ? 0 : 1, ty: BOOL };
        const ty = promoted(f.ty);
        return { v: wrap(e.op === '-' ? -f.v : e.op === '~' ? ~f.v : f.v, ty.c), ty };
      }
      case 'cond': {
        const c = this.fold(e.c);
        if (!c) return null;
        const a = this.fold(e.a),
          b = this.fold(e.b);
        return a && b && { v: c.v ? a.v : b.v, ty: usual(a.ty, b.ty) };
      }
      case 'bin': {
        const a = this.fold(e.a);
        if (!a) return null;
        const b = this.fold(e.b);
        if (!b) return null;
        const both = a.ty.k === 'n' && b.ty.k === 'n' ? usual(a.ty, b.ty).c : 7,
          x = CMPS.has(e.op) ? wrap(a.v, both) : a.v,
          y = CMPS.has(e.op) ? wrap(b.v, both) : b.v,
          cmp = {
            '==': x === y,
            '!=': x !== y,
            '<': x < y,
            '>': x > y,
            '<=': x <= y,
            '>=': x >= y,
            '&&': !!x && !!y,
            '||': !!x || !!y,
          }[e.op];
        if (cmp !== undefined) return { v: +cmp, ty: BOOL };
        const ty = e.op === '<<' || e.op === '>>' ? promoted(a.ty) : usual(a.ty, b.ty),
          c = ty.c;
        if ((e.op === '/' || e.op === '%') && !y && c !== 7) fail('This divides by zero.', e);
        if (c === 7 && '&|^%<<>>'.includes(e.op)) return null;
        if (e.op === '/' && c !== 7 && x && Math.abs(x) < Math.abs(y))
          warnings.push({
            line: this.fn?.quiet ? 0 : e.line,
            text: `Dividing whole numbers drops the fraction, so ${x} / ${y} is 0. Write ${x}.0 / ${y}.`,
          });
        const p = wrap(x, c),
          q = wrap(y, c),
          full = {
            '+': p + q,
            '-': p - q,
            '*': p * q,
            '/': c === 7 ? p / q : Math.trunc(p / q),
            '%': p % q,
            '&': p & q,
            '|': p | q,
            '^': p ^ q,
            '<<': p * 2 ** y,
            '>>': Math.floor(p / 2 ** y),
          }[e.op],
          v = c === 6 && e.op === '*' ? Math.imul(p, q) >>> 0 : wrap(full, c);
        if ((c === 3 || c === 5) && full !== v && e.op !== '<<' && '+-*'.includes(e.op) && !this.quietFold)
          warnings.push({
            line: e.line,
            text: `${x} ${e.op} ${y} is ${full}, which does not fit in ${ty.name}. It becomes ${v}. Write ${x}${c === 3 ? 'L' : 'UL'} ${e.op} ${y}.`,
          });
        return { v, ty };
      }
    }
    return null;
  }
  typeOf(e) {
    // the type an expression has, without keeping its code
    if (this.typesOf.has(e)) return this.typesOf.get(e);
    const t = this.findType(e);
    this.typesOf.set(e, t);
    return t;
  }
  findType(e) {
    const keep = [
      this.ops.length,
      this.label,
      this.fn?.used,
      this.fn?.frame,
      warnings.length,
      this.serialUsed,
      this.at,
      this.image.length,
      this.flashAt,
      new Map(this.strings),
    ];
    let t;
    if (e.k === 'init') fail('A list in { } does not work here.', e);
    if (e.k === 'id') {
      const s = this.find(e.name);
      if (s && s.ty) return s.ty;
    }
    if (e.k === 'idx' || e.k === 'mem' || (e.k === 'un' && e.op === '*')) {
      const base = e.k === 'mem' ? this.typeOf(e.a) : null;
      if (!base || base.k !== 'obj') {
        try {
          t = this.addr(e);
        } catch (x) {
          if (!(x instanceof SketchError)) throw x;
          t = null;
        }
      }
    }
    if (!t) {
      this.cut(keep);
      t = this.gen(e, true);
    }
    this.cut(keep);
    return t;
  }
  cut([n, label, used, frame, w, serial, at, img, flash, strings]) {
    this.ops.length = this.a.length = this.b.length = this.lines.length = n;
    this.label = label;
    if (this.fn) {
      this.fn.used = used;
      this.fn.frame = frame;
    }
    warnings.length = Math.min(warnings.length, w);
    this.serialUsed = serial;
    this.at = at;
    this.image.length = img;
    this.flashAt = flash;
    this.strings = new Map(strings);
  }
  // ---- conversions ----
  load(ty) {
    if (ty.k === 'arr' || ty.k === 'struct') return;
    this.emit(ty.k === 'obj' ? OP.LDO : OP.LD, ty.k === 'obj' ? 0 : code(ty));
  }
  conv(from, to, at) {
    if (from.k === 'void') fail('This has no value to use.', at);
    if (to.k === 'n') {
      if (from.k === 'n') {
        if (!fits(from.c, to.c)) {
          if (at && from.c !== 7) {
            const f = this.fold(at);
            if (f) this.range(f, to, at);
            if (to.c < 5 && to.c && at.k === 'call' && /^(millis|micros)$/.test(at.f.name))
              warnings.push({ line: at.line, text: `${at.f.name}() soon outgrows ${sayType(to)}. Use unsigned long.` });
          }
          this.emit(OP.CAST, to.c);
        }
        return;
      }
      if (from.k === 'ptr' || from.k === 'arr') {
        if (to.c === 0) return void this.emit(OP.CAST, 0);
        if (isText(from))
          fail(
            to.char
              ? 'One character is written with \' instead of ".'
              : `Text does not fit in ${sayType(to)}. Use char[] or String for text.`,
            at,
          );
        return void this.emit(OP.CAST, to.c);
      }
      if (isStr(from)) fail(`A String does not fit in ${sayType(to)}. Use .toInt() or .toFloat().`, at);
      if (from.k === 'obj' && to.c === 0) {
        this.emit(OP.DROP);
        return void this.emit(OP.PUSH, 1);
      }
    }
    if (isStr(to)) {
      if (isStr(from)) return;
      if (isText(from)) return void this.emit(OP.CSTR);
      if (from.k === 'n') {
        this.emit(OP.PUSH, null);
        return void this.emit(OP.FMT, from);
      }
    }
    if (to.k === 'ptr') {
      if (from.k === 'ptr' || from.k === 'arr') {
        const a = from.to || from.of;
        if (
          to.to.k !== 'void' &&
          a.k !== 'void' &&
          a.k !== 'fn' &&
          sayType(a) !== sayType(to.to) &&
          !(a.k === 'n' && to.to.k === 'n' && SIZE[a.c] === SIZE[to.to.c])
        )
          fail(`This is a ${sayType(from)}, but a ${sayType(to)} is needed.`, at);
        return;
      }
      if (from.k === 'n') {
        const f = at && this.fold(at);
        if ((f && f.v === 0) || from.c === 4) return;
        fail(`A number does not work where ${isText(to) ? 'text' : 'an address'} is needed.`, at);
      }
      if (isStr(from) && isText(to)) fail('This needs char text, not a String. Add .c_str().', at);
    }
    if (to.k === from.k && (to === from || to.name === from.name)) return;
    fail(`${sayType(from)} cannot be used as ${sayType(to)}.`, at);
  }
  truth(e) {
    const t = this.gen(e);
    if (t.k === 'obj' && t.cls !== 'String') {
      this.emit(OP.DROP);
      this.emit(OP.PUSH, 1);
    } else if (t.k === 'struct' || t.k === 'void') fail('This is neither true nor false.', e);
    else if (isStr(t)) fail('A String is neither true nor false. Compare it, for example with == "on".', e);
  }
  // text of a value, as Serial.print writes it
  asText(e, base, lower = 0) {
    const t = this.gen(e);
    if (isText(t)) {
      this.emit(OP.CSTR);
      if (base) {
        this.gen(base);
        this.emit(OP.DROP);
      }
      return;
    }
    if (isStr(t)) return;
    if (t.k !== 'n')
      fail(
        t.k === 'void'
          ? 'This function returns nothing to print.'
          : t.k === 'arr'
            ? 'An array cannot be printed at once. Print its elements in a loop.'
            : `A ${sayType(t)} cannot be printed.`,
        e,
      );
    if (base) {
      const b = this.gen(base);
      this.conv(b, INT, base);
    } else this.emit(OP.PUSH, null);
    this.emit(OP.FMT, t, lower);
  }
  // ---- places ----
  addr(e, free = false) {
    switch (e.k) {
      case 'id': {
        const s = this.find(e.name);
        if (!s) this.unknown(e);
        if (s.kind === 'local') {
          if (s.ref) this.emit(OP.LDL, s.off, 4);
          else this.emit(OP.LEA, s.off);
          return s.ty;
        }
        if (s.kind === 'global') {
          this.emit(OP.PUSH, s.at);
          return s.ty;
        }
        if (s.kind === 'field') {
          this.emit(OP.LDL, 0, 4);
          this.emit(OP.PUSH, s.m.off);
          this.emit(OP.ADD, 4);
          return s.ty;
        }
        if (s.kind === 'inst') {
          this.emit(OP.PUSH, 0);
          return s.ty;
        }
        break;
      }
      case 'idx': {
        let t = this.typeOf(e.a);
        if (isStr(t)) fail('Use setCharAt() to change a character of a String.', e);
        const arr = t.k === 'arr';
        if (arr) this.addr(e.a);
        else if (t.k === 'ptr') this.gen(e.a);
        else fail('[ ] works on arrays only.', e);
        const of = arr ? t.of : t.to;
        const i = this.gen(e.i);
        if (i.k !== 'n') fail('The number in [ ] has to be a whole number.', e.i);
        if (i.c === 7) fail('The number in [ ] has to be a whole number.', e.i);
        if (arr) {
          this.size(t);
          this.emit(OP.BOUND, free ? t.n + 1 : t.n, e.a.name || 'this array');
        }
        const w = this.size(of, e);
        if (w > 1) {
          this.emit(OP.PUSH, w);
          this.emit(OP.MUL, 4);
        }
        this.emit(OP.ADD, 4);
        return of;
      }
      case 'mem': {
        const t = this.typeOf(e.a),
          st = e.arrow && t.k === 'ptr' ? t.to : t;
        if (st.k !== 'struct')
          fail(
            e.arrow && t.k !== 'ptr'
              ? 'Write . here instead of ->.'
              : t.k === 'ptr' && t.to.k === 'struct'
                ? 'Write -> here instead of a dot.'
                : `${sayType(t)} has no member ${e.name}.`,
            e,
          );
        this.size(st, e);
        const m = st.members.find(x => x.name === e.name);
        if (!m)
          fail(
            `${st.name} has no member ${e.name}.${near(
              e.name,
              st.members.map(x => x.name),
            )}`,
            e,
          );
        if (e.arrow) this.gen(e.a);
        else this.addr(e.a);
        this.emit(OP.PUSH, m.off);
        this.emit(OP.ADD, 4);
        return m.ty;
      }
      case 'un':
        if (e.op === '*') {
          const t = this.gen(e.a);
          if (t.k !== 'ptr' && t.k !== 'arr') fail('* needs an address.', e);
          return t.to || t.of;
        }
        if (e.op === '++' || e.op === '--') {
          this.gen(e);
          this.emit(OP.DROP);
          return this.addr(e.a);
        }
        break;
      case 'asg': {
        const t = this.gen(e, true);
        if (t.k !== 'void') this.emit(OP.DROP);
        return this.addr(e.a);
      }
      case 'str': {
        this.emit(OP.PUSH, this.text(e.v));
        return { k: 'arr', of: CHAR, n: e.v.length + 1 };
      }
      case 'call': {
        const f = e.f.k === 'id' && this.find(e.f.name);
        if (f?.kind === 'fn' && f.list[0].node.retRef) {
          this.gen(e, false, true);
          return f.list[0].ret;
        }
      }
    }
    // a value without a place of its own gets one
    const t = this.typeOf(e);
    if (t.k === 'void') fail('This has no value to use.', e);
    if (t.k === 'struct') return this.gen(e);
    const off = this.slot(t);
    this.emit(OP.LEA, off);
    this.gen(e);
    this.store(t);
    this.emit(OP.LEA, off);
    return t;
  }
  writable(e) {
    if (e.k === 'id') {
      const s = this.find(e.name);
      if (!s) this.unknown(e);
      if (s.kind === 'const' || (s.const && s.ty.k !== 'ptr')) fail(`${e.name} is a constant and cannot change.`, e);
      if (s.kind === 'fn') fail(`${e.name} is a function.`, e);
      if (s.ty.k === 'arr')
        fail(`An array cannot be assigned at once. Copy its elements${s.ty.of.char ? ', or use strcpy()' : ''}.`, e);
      return;
    }
    if (!['idx', 'mem', 'call'].includes(e.k) && !(e.k === 'un' && '*++--'.includes(e.op)) && e.k !== 'asg')
      fail('The left side of = has to be a variable.', e);
  }
  // ---- values ----
  gen(e, drop = false, wantPlace = false) {
    const c = this.quietOnce(e);
    if (c) {
      this.emit(OP.PUSH, c.v);
      return c.ty;
    }
    switch (e.k) {
      case 'str':
        this.emit(OP.PUSH, this.text(e.v));
        return CSTR;
      case 'id': {
        const s = this.find(e.name);
        if (!s) this.unknown(e);
        if (s.kind === 'fn') {
          this.emit(OP.PUSH, s.list[0].id + 1);
          return ptr({ k: 'fn', ret: s.list[0].ret, params: s.list[0].params });
        }
        const t = this.addr(e);
        if (s.kind !== 'inst') this.load(t);
        return t.k === 'arr' ? ptr(t.of) : t;
      }
      case 'idx': {
        const t = this.typeOf(e.a);
        if (t.cls === 'Eeprom') {
          this.emit(OP.PUSH, null);
          return this.native({ name: 'EEPROM', ...CLASSES.Eeprom.methods.read }, [e.i], e, 1);
        }
        if (isStr(t)) {
          this.gen(e.a);
          this.conv(this.gen(e.i), INT, e.i);
          this.emit(OP.CHAT);
          return CHAR;
        }
        const of = this.addr(e);
        this.load(of);
        return of.k === 'arr' ? ptr(of.of) : of;
      }
      case 'mem': {
        const of = this.addr(e);
        this.load(of);
        return of.k === 'arr' ? ptr(of.of) : of;
      }
      case 'comma': {
        const t = this.gen(e.a, true);
        if (t.k !== 'void') this.emit(OP.DROP);
        return this.gen(e.b, drop);
      }
      case 'cast': {
        const t = this.gen(e.a);
        if (e.ty.k === 'void') {
          if (t.k !== 'void') this.emit(OP.DROP);
          return VOID;
        }
        if (e.ty.k === 'n' && t.k === 'n') {
          if (!fits(t.c, e.ty.c)) this.emit(OP.CAST, e.ty.c);
        } else if (!(
          (e.ty.k === 'ptr' || (e.ty.k === 'n' && SIZE[e.ty.c] >= 2)) &&
          (t.k === 'ptr' || (t.k === 'n' && t.c !== 7))
        ))
          this.conv(t, e.ty, e.a);
        return e.ty;
      }
      case 'make':
        return this.make(e);
      case 'un':
        return this.unary(e);
      case 'post': {
        this.writable(e.a);
        const t = this.addr(e.a),
          step = this.step(t, e);
        this.emit(OP.POST, code(t), e.op === '++' ? step : -step);
        return t;
      }
      case 'asg':
        return this.assign(e, drop);
      case 'cond': {
        this.truth(e.c);
        const ta = this.typeOf(e.a),
          tb = this.typeOf(e.b),
          ty =
            ta.k === 'n' && tb.k === 'n'
              ? ta.c === tb.c
                ? ta
                : usual(ta, tb)
              : isStr(ta) || isStr(tb)
                ? STR
                : ta.k === 'arr'
                  ? ptr(ta.of)
                  : ta;
        const no = this.jump(OP.JZ);
        const x = this.gen(e.a);
        if (ty.k !== 'void') this.conv(x, ty, e.a);
        const end = this.jump(OP.JMP);
        this.patch(no);
        const y = this.gen(e.b);
        if (ty.k !== 'void') this.conv(y, ty, e.b);
        this.patch(end);
        return ty;
      }
      case 'bin':
        return this.binary(e);
      case 'call':
        return this.call(e, wantPlace);
      case 'init':
        fail('A list in { } does not work here.', e);
    }
    fail('This is not supported here.', e);
  }
  quietOnce(e) {
    return ['num', 'id', 'sizeof', 'un', 'bin', 'cast', 'make', 'cond'].includes(e.k) ? this.fold(e) : null;
  }
  step(t, e) {
    if (t.k === 'n') return 1;
    if (t.k === 'ptr') return this.size(t.to, e);
    fail(`${e.op} does not work on ${sayType(t)}.`, e);
  }
  make(e) {
    const ty = e.ty;
    if (ty.k === 'n') {
      if (ty.name === 'word' && e.args.length === 2) return this.native({ name: 'word', ...FUNCTIONS.word }, e.args, e);
      if (e.args.length !== 1) fail(`${ty.name}( ) takes one value.`, e);
      const t = this.gen(e.args[0]);
      this.conv(t, ty, null);
      return ty;
    }
    if (ty.k === 'obj') {
      this.makeObj(ty, e.args, e);
      return ty;
    }
    if (ty.k === 'struct') {
      const off = this.slot(ty, e);
      this.start(
        {
          name: '',
          ty,
          args: ty.table?.has(ty.name) ? e.args : undefined,
          init: ty.table?.has(ty.name) ? undefined : { k: 'init', list: e.args, line: e.line },
          line: e.line,
        },
        () => this.emit(OP.LEA, off),
      );
      this.emit(OP.LEA, off);
      return ty;
    }
    fail('This is not supported here.', e);
  }
  makeObj(ty, args, at) {
    if (ty.cls === 'String') {
      if (!args.length) return void this.emit(OP.PUSH, '');
      if (args.length > 2) fail('String( ) takes a value and a number of digits.', at);
      return this.asText(args[0], args[1], 1);
    }
    const c = CLASSES[ty.cls];
    if (!c?.make) fail(`${ty.cls} cannot be created.`, at);
    if (args.length === 1 && c.copy && args[0].k !== 'num') {
      const t = this.typeOf(args[0]);
      if (t.cls === ty.cls) return this.gen(args[0]);
    }
    this.native({ name: ty.cls, ret: ty, ...c.make }, args, at);
  }
  unary(e) {
    if (e.op === '&') {
      if (e.a.k === 'id') {
        const s = this.find(e.a.name);
        if (s?.kind === 'fn') return this.gen(e.a);
        if (s?.kind === 'const') fail(`${e.a.name} is a constant without an address.`, e);
      }
      const t = this.addr(e.a, true);
      return ptr(t);
    }
    if (e.op === '*') {
      const t = this.addr(e);
      if (t.k === 'void') fail('This address has no type to read.', e);
      this.load(t);
      return t;
    }
    if (e.op === '!') {
      this.truth(e.a);
      this.emit(OP.NOT);
      return BOOL;
    }
    if (e.op === '++' || e.op === '--') {
      this.writable(e.a);
      const t = this.addr(e.a),
        step = this.step(t, e);
      this.emit(OP.PRE, code(t), e.op === '++' ? step : -step);
      return t;
    }
    const t = this.gen(e.a);
    if (t.k !== 'n') fail(`${e.op} does not work on ${sayType(t)}.`, e);
    const p = promoted(t);
    if (e.op === '~' && p.c === 7) fail('~ needs a whole number.', e);
    if (e.op !== '+') this.emit(e.op === '-' ? OP.NEG : OP.INV, p.c);
    return p;
  }
  binary(e) {
    const op = e.op;
    if (op === '&&' || op === '||') {
      this.truth(e.a);
      const x = this.jump(op === '&&' ? OP.JZ : OP.JNZ);
      this.truth(e.b);
      const y = this.jump(op === '&&' ? OP.JZ : OP.JNZ);
      this.emit(OP.PUSH, op === '&&' ? 1 : 0);
      const end = this.jump(OP.JMP);
      this.patch(x, y);
      this.emit(OP.PUSH, op === '&&' ? 0 : 1);
      this.patch(end);
      return BOOL;
    }
    const ta = this.typeOf(e.a),
      tb = this.typeOf(e.b),
      CMP = { '==': OP.EQ, '!=': OP.NE, '<': OP.LT, '<=': OP.LE, '>': OP.GT, '>=': OP.GE }[op];
    if (isStr(ta) || isStr(tb)) {
      if (op === '+') {
        this.asText(e.a);
        this.asText(e.b);
        this.emit(OP.CAT);
        return STR;
      }
      if (CMP) {
        if (!(isStr(ta) || isText(ta)) || !(isStr(tb) || isText(tb))) fail('Text can only be compared with text.', e);
        this.asText(e.a);
        this.asText(e.b);
        this.emit(OP.SCMP);
        this.emit(OP.PUSH, 0);
        this.emit(CMP);
        return BOOL;
      }
      fail(`${op} does not work on text.`, e);
    }
    const pa = ta.k === 'ptr' || ta.k === 'arr',
      pb = tb.k === 'ptr' || tb.k === 'arr';
    if (pa || pb) {
      if (CMP) {
        if (isText(ta) && isText(tb) && (op === '==' || op === '!='))
          warnings.push({
            line: e.line,
            text: `${op} compares where char texts are stored, not what they say. Use strcmp(a, b) == 0 or String.`,
          });
        if (!(pa && pb) && ![e.a, e.b].some(x => this.fold(x)?.v === 0))
          fail('An address and a number cannot be compared.', e);
        this.gen(e.a);
        this.gen(e.b);
        this.emit(CMP);
        return BOOL;
      }
      if (pa && pb && op === '-') {
        this.gen(e.a);
        this.gen(e.b);
        this.emit(OP.SUB, 3);
        this.emit(OP.PUSH, this.size(ta.to || ta.of));
        this.emit(OP.DIV, 3);
        return INT;
      }
      if (pa && pb && op === '+' && isText(ta)) fail('Two texts are joined with String("...") + "...".', e);
      if ((op === '+' || (op === '-' && pa)) && pa !== pb) {
        const p = pa ? ta : tb,
          other = pa ? tb : ta;
        if (other.k !== 'n' || other.c === 7) fail(`${op} does not work here.`, e);
        if (isText(p) && [e.a, e.b].some(x => x.k === 'str'))
          warnings.push({
            line: e.line,
            text: 'Adding a number to "text" skips characters. Use String("...") + number.',
          });
        const w = this.size(p.to || p.of, e);
        this.gen(pa ? e.a : e.b);
        this.gen(pa ? e.b : e.a);
        if (w > 1) {
          this.emit(OP.PUSH, w);
          this.emit(OP.MUL, 4);
        }
        this.emit(op === '+' ? OP.ADD : OP.SUB, 4);
        return ptr(p.to || p.of);
      }
      fail(`${op} does not work on an address.`, e);
    }
    if (ta.k !== 'n' || tb.k !== 'n') fail(`${op} does not work on ${sayType(ta.k !== 'n' ? ta : tb)}.`, e);
    const shift = op === '<<' || op === '>>',
      ty = shift ? promoted(ta) : usual(ta, tb);
    if ((ty.c === 7 && '%&|^'.includes(op)) || (shift && (ta.c === 7 || tb.c === 7)))
      fail(`${op} needs whole numbers.${op === '%' ? ' For float use fmod().' : ''}`, e);
    this.gen(e.a);
    if (!fits(ta.c, ty.c)) this.emit(OP.CAST, ty.c);
    this.gen(e.b);
    if (!shift && !fits(tb.c, ty.c)) this.emit(OP.CAST, ty.c);
    if (CMP) {
      this.emit(CMP);
      return BOOL;
    }
    this.emit(
      {
        '+': OP.ADD,
        '-': OP.SUB,
        '*': OP.MUL,
        '/': OP.DIV,
        '%': OP.MOD,
        '&': OP.AND,
        '|': OP.OR,
        '^': OP.XOR,
        '<<': OP.SHL,
        '>>': OP.SHR,
      }[op],
      ty.c,
    );
    return ty;
  }
  assign(e, drop) {
    this.writable(e.a);
    const op = e.op.slice(0, -1);
    if (!op) {
      const t = this.addr(e.a);
      if (t.k === 'arr') fail('An array cannot be assigned at once.', e);
      if (e.b.k === 'init') {
        this.emit(OP.DROP);
        this.fill(t, e.b, () => this.addr(e.a), false);
        return VOID;
      }
      const f = this.gen(e.b);
      this.conv(f, t, e.b);
      if (t.k === 'struct') {
        this.store(t);
        return VOID;
      }
      this.store(t, !drop);
      return drop ? VOID : t;
    }
    const t = this.addr(e.a);
    this.emit(OP.DUP);
    this.load(t);
    if (isStr(t)) {
      if (op !== '+') fail(`${e.op} does not work on text.`, e);
      this.asText(e.b);
      this.emit(OP.CAT);
      this.store(t, !drop);
      return drop ? VOID : t;
    }
    const ops = {
      '+': OP.ADD,
      '-': OP.SUB,
      '*': OP.MUL,
      '/': OP.DIV,
      '%': OP.MOD,
      '&': OP.AND,
      '|': OP.OR,
      '^': OP.XOR,
      '<<': OP.SHL,
      '>>': OP.SHR,
    };
    if (t.k === 'ptr' && (op === '+' || op === '-')) {
      this.gen(e.b);
      this.emit(OP.PUSH, this.size(t.to, e));
      this.emit(OP.MUL, 4);
      this.emit(ops[op], 4);
      this.store(t, !drop);
      return drop ? VOID : t;
    }
    const tb = this.typeOf(e.b);
    if (t.k !== 'n' || tb.k !== 'n') fail(`${e.op} does not work on ${sayType(t.k !== 'n' ? t : tb)}.`, e);
    const shift = op === '<<' || op === '>>',
      ty = shift ? promoted(t) : usual(t, tb);
    if (ty.c === 7 && !'+-*/'.includes(op)) fail(`${e.op} needs whole numbers.`, e);
    if (!fits(t.c, ty.c)) this.emit(OP.CAST, ty.c);
    this.gen(e.b);
    if (!shift && !fits(tb.c, ty.c)) this.emit(OP.CAST, ty.c);
    this.emit(ops[op], ty.c);
    if (!fits(ty.c, t.c)) this.emit(OP.CAST, t.c);
    this.store(t, !drop);
    return drop ? VOID : t;
  }
  // ---- calls ----
  call(e, wantPlace) {
    const f = e.f;
    if (f.k === 'mem') return this.method(e);
    if (f.k !== 'id') fail('This cannot be called.', e);
    const name = f.name,
      s = this.find(name);
    if (s?.kind === 'local' || s?.kind === 'global' || s?.kind === 'field') {
      const t = s.ty;
      if (t.k !== 'ptr' || t.to.k !== 'fn') fail(`${name} is a variable and cannot be called.`, e);
      if (e.args.length !== t.to.params.length) fail(`This function takes ${t.to.params.length} values.`, e);
      e.args.forEach((a, i) => this.conv(this.gen(a), t.to.params[i].ty, a));
      this.gen(f);
      this.emit(OP.CALLP);
      return t.to.ret;
    }
    const own = this.fn.of?.table?.get(name);
    if (own) {
      this.emit(OP.LDL, 0, 4);
      return this.callUser(own, e.args, e, name);
    }
    if (s?.kind === 'fn') return this.callUser(s.list, e.args, e, name, false, wantPlace);
    if (name === 'F' || name === 'PSTR') {
      if (e.args[0]?.k !== 'str') fail('F( ) needs text in quotes.', e);
      this.emit(OP.PUSH, this.text(e.args[0].v, true));
      return CSTR;
    }
    if (!Object.hasOwn(FUNCTIONS, name)) this.unknown(f, true);
    return this.native({ name, ...FUNCTIONS[name] }, e.args, e);
  }
  pick(list, args, at, name) {
    const ok = list.filter(f => args.length <= f.params.length && f.params.slice(args.length).every(p => p.init));
    if (!ok.length) {
      const n = list[0].params.length;
      fail(`${name}() takes ${n || 'no'} value${n === 1 ? '' : 's'}, not ${args.length}.`, at);
    }
    if (ok.length === 1) return ok[0];
    const ts = args.map(a => (a.k === 'init' ? VOID : this.typeOf(a))),
      score = f =>
        ts.reduce((s, t, i) => {
          const p = f.params[i].ty;
          return (
            s +
            (sayType(p) === sayType(t)
              ? 0
              : p.k === 'n' && t.k === 'n'
                ? (p.c === 7) === (t.c === 7)
                  ? 1 + Math.abs(p.c - t.c) / 10
                  : 3
                : isStr(p) && isText(t)
                  ? 2
                  : isText(p) && isText(t)
                    ? 0
                    : 50)
          );
        }, 0);
    return ok.reduce((a, b) => (score(b) < score(a) ? b : a));
  }
  callUser(list, args, at, name, ctor = false, wantPlace = false) {
    const f = this.pick(list, args, at, name);
    f.params.forEach((p, i) => {
      const a = args[i] || p.init;
      if (p.ref) {
        const t = this.typeOf(a);
        if (!p.const && !['id', 'idx', 'mem', 'un', 'call'].includes(a.k))
          fail(`${name}() changes ${p.name || 'this value'}, so it needs a variable here.`, a);
        if (sayType(t) === sayType(p.ty) || t.k === 'arr') {
          if (t.k === 'obj' && t.cls !== 'String' && a.k === 'id' && this.find(a.name)?.kind === 'inst')
            fail(`${a.name} cannot be passed on here.`, a);
          this.addr(a);
        } else {
          const off = this.slot(p.ty);
          this.emit(OP.LEA, off);
          this.conv(this.gen(a), p.ty, a);
          this.store(p.ty);
          this.emit(OP.LEA, off);
        }
        return;
      }
      if (a.k === 'init') {
        const off = this.slot(p.ty);
        this.start({ name: p.name, ty: p.ty, init: a, line: a.line }, () => this.emit(OP.LEA, off));
        this.emit(OP.LEA, off);
        if (p.ty.k !== 'struct') this.load(p.ty);
        return;
      }
      this.conv(this.gen(a), p.ty, a);
    });
    if (!f.node.body) fail(`${name}() is announced but never written.`, at);
    this.emit(OP.CALL, f);
    if (ctor) return VOID;
    if (f.node.retRef) {
      if (!wantPlace) this.load(f.ret);
      return f.ret;
    }
    if (f.ret.k === 'struct') {
      const off = this.slot(f.ret);
      this.emit(OP.LEA, off);
      this.emit(OP.SWAP);
      this.emit(OP.COPY, this.size(f.ret));
      this.emit(OP.LEA, off);
    }
    return f.ret;
  }
  method(e) {
    const { a, name, arrow } = e.f,
      t = this.typeOf(a),
      of = arrow && t.k === 'ptr' ? t.to : t;
    if (arrow && t.k !== 'ptr') fail('Write . here instead of ->.', e);
    if (!arrow && t.k === 'ptr')
      fail(
        isText(t)
          ? `char text has no .${name}(). Use String, or functions such as strlen().`
          : 'Write -> here instead of a dot.',
        e,
      );
    if (of.k === 'struct') {
      const list = of.table?.get(name);
      if (!list) {
        const m = of.members.find(x => x.name === name && x.ty.k === 'ptr' && x.ty.to.k === 'fn');
        if (m) {
          e.args.forEach((x, i) => this.conv(this.gen(x), m.ty.to.params[i].ty, x));
          this.gen(e.f);
          this.emit(OP.CALLP);
          return m.ty.to.ret;
        }
        fail(`${of.name} has no function ${name}().${near(name, of.table?.keys() || [])}`, e);
      }
      if (arrow) this.gen(a);
      else this.addr(a);
      return this.callUser(list, e.args, e, name);
    }
    if (of.k !== 'obj') fail(`${sayType(of)} has no function ${name}().`, e);
    const cls = CLASSES[of.cls],
      m = Object.hasOwn(cls.methods, name) ? cls.methods[name] : null;
    if (!m)
      fail(
        `${of.cls === 'Hardware' ? 'Serial' : a.name || of.cls} has no function ${name}().${name === 'printf' ? ' On an Arduino Nano use snprintf() and then print().' : near(name, Object.keys(cls.methods))}`,
        e,
      );
    if (of.cls === 'Hardware') {
      if (name === 'begin') this.serialBegun = true;
      else this.serialUsed ||= e.line;
    }
    if (m.mut) {
      if (arrow) this.gen(a);
      else this.addr(a);
      this.emit(OP.DUP);
      this.emit(OP.LDO);
      this.native({ name, ...m, ret: 's' }, e.args, e, 1);
      this.emit(OP.STO);
      return VOID;
    }
    if (a.k === 'id' && this.find(a.name)?.kind === 'inst') this.emit(OP.PUSH, null);
    else if (arrow) {
      this.gen(a);
      this.emit(OP.LDO);
    } else this.gen(a);
    return this.native({ name, ...m }, e.args, e, 1);
  }
  // params: codes such as u8, t (text), x (anything printable, takes the next one as its base), fn, A (number of any type); ? marks optional ones
  native(f, args, at, extra = 0) {
    const ps = f.params || [],
      min = ps.filter(p => !p.endsWith('?')).length;
    if (f.name === 'printf') f.rest = true;
    if (!f.rest && (args.length < min || args.length > ps.length))
      fail(
        `${f.name}() takes ${min === ps.length ? min || 'no' : `${min} to ${ps.length}`} value${ps.length === 1 && min === 1 ? '' : 's'}, not ${args.length}.`,
        at,
      );
    if (f.rest && args.length < min) fail(`${f.name}() needs at least ${min} values.`, at);
    let wide = null;
    const ty = i => {
      const t = this.typeOf(args[i]);
      if (t.k !== 'n') fail(`${f.name}() works with numbers.`, args[i]);
      return t;
    };
    if (ps.some(p => p[0] === 'A')) {
      wide = ps
        .map((p, i) => (p[0] === 'A' && args[i] ? promoted(ty(i)) : null))
        .filter(Boolean)
        .reduce(usual);
    }
    let n = extra;
    const kinds = [];
    for (let i = 0; i < Math.max(args.length, ps.length); i++) {
      const p = (ps[i] || '…').replace('?', ''),
        a = args[i];
      if (!a) {
        this.emit(OP.PUSH, undefined);
        n++;
        continue;
      }
      n++;
      if (p === 'x') {
        const base = ps[i + 1]?.startsWith('base') ? args[i + 1] : null;
        this.asText(a, base);
        if (base) {
          i++;
        } else if (ps[i + 1]?.startsWith('base')) i++;
        continue;
      }
      if (p === '&') {
        const ty = this.addr(a);
        if (this.hasObj(ty)) fail('A String cannot be stored this way. Use a char array.', a);
        this.emit(OP.PUSH, this.size(ty, a));
        n++;
        continue;
      }
      const t = p === 'A' ? wide : SIG[p],
        g = this.gen(a);
      if (p === 'w') {
        if (isText(g)) this.emit(OP.CSTR);
        else if (g.k === 'n') {
          this.emit(OP.PUSH, null);
          this.emit(OP.FMT, CHAR);
        } else if (!isStr(g)) fail('This cannot be written.', a);
      } else if (p === 't') {
        if (isText(g)) this.emit(OP.CSTR);
        else if (!isStr(g)) {
          if (g.char) {
            this.emit(OP.PUSH, null);
            this.emit(OP.FMT, g);
          } else fail(`${f.name}() needs text here.`, a);
        }
      } else if (p === 'fn') {
        if (g.k !== 'ptr' || g.to.k !== 'fn')
          fail(`${f.name}() needs the name of a function here, without brackets.`, a);
      } else if (p === '_') {
        if (g.k === 'void') fail('This has no value to use.', a);
      } else if (p === 'o') {
        if (g.k !== 'obj') fail(`${f.name}() needs a ${f.of || 'DateTime'}.`, a);
      } else if (p === '…') {
        if (isStr(g)) fail('Add .c_str() to use a String here.', a);
        kinds.push(g);
        if (g.k === 'n' && g.c < 3) this.emit(OP.CAST, 3);
      } else if (p === 'p') {
        if (g.k !== 'ptr' && g.k !== 'arr') fail(`${f.name}() needs an array or an address here.`, a);
      } else this.conv(g, t, a);
    }
    const ret = f.ret === 'A' ? wide : typeof f.ret === 'string' ? SIG[f.ret] || obj(f.ret) : f.ret || VOID;
    this.emit(OP.NAT, {
      run: f.run,
      n,
      void: ret.k === 'void',
      cost: f.cost ?? 40,
      kinds,
      name: f.name,
      c: ret.k === 'n' ? ret.c : -1,
    });
    return ret;
  }
}
export { SketchError };
