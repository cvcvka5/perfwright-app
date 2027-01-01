// Reads the part of C++ that Arduino sketches use: tokens, #define, and a syntax tree for compile.mjs.
import { lineBase, placeOf } from './sources.mjs';
import { DRIVERS, driverOf } from './drivers.mjs';
export const TOO_DEEP = 'This is nested too deeply to read.';
export class SketchError extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}
const fail = (message, at) => {
  throw new SketchError(message, at?.line ?? at);
};

// ---- types ----
// n: number with a code (index in KINDS) | ptr | arr | struct | obj (a library class) | fn | void
export const KINDS = ['bool', 'int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32', 'float'];
const num = (c, name, more) => ({ k: 'n', c, name, ...more });
export const BOOL = num(0, 'bool'),
  CHAR = num(1, 'char', { char: true }),
  INT = num(3, 'int'),
  UINT = num(4, 'unsigned int'),
  LONG = num(5, 'long'),
  ULONG = num(6, 'unsigned long'),
  FLOAT = num(7, 'float'),
  VOID = { k: 'void', name: 'void' };
const NAMED = {
  __proto__: null,
  bool: BOOL,
  boolean: BOOL,
  byte: num(2, 'byte'),
  uint8_t: num(2, 'uint8_t'),
  int8_t: num(1, 'int8_t'),
  word: num(4, 'word'),
  int16_t: num(3, 'int16_t'),
  uint16_t: num(4, 'uint16_t'),
  size_t: num(4, 'size_t'),
  int32_t: num(5, 'int32_t'),
  uint32_t: num(6, 'uint32_t'),
  float: FLOAT,
  double: num(7, 'double'),
  void: VOID,
  uintptr_t: UINT,
  time_t: ULONG,
};
export const LIBRARY = {
  __proto__: null,
  'Arduino.h': [],
  'Wire.h': [],
  'Servo.h': ['Servo'],
  'EEPROM.h': [],
  'SPI.h': [],
  'LiquidCrystal_I2C.h': ['LiquidCrystal_I2C'],
  'Adafruit_GFX.h': [],
  'Adafruit_SSD1306.h': ['Adafruit_SSD1306'],
  'Adafruit_SH110X.h': ['Adafruit_SH1106G'],
  'Adafruit_ST7735.h': ['Adafruit_ST7735'],
  'Adafruit_ST7789.h': ['Adafruit_ST7789'],
  'Adafruit_ILI9341.h': ['Adafruit_ILI9341'],
  'RTClib.h': ['RTC_DS3231', 'RTC_DS1307', 'DateTime'],
  'BH1750.h': ['BH1750'],
  'Adafruit_NeoPixel.h': ['Adafruit_NeoPixel'],
  'avr/pgmspace.h': [],
  'math.h': [],
  'string.h': [],
  'stdio.h': [],
  'stdlib.h': [],
  'stdint.h': [],
  'stdbool.h': [],
  'ctype.h': [],
  'avr/interrupt.h': [],
  'util/delay.h': [],
  ...Object.fromEntries(DRIVERS.map(file => [file, []])),
};

// ---- tokens ----
const TOKEN =
  /[ \t\r\f]+|\n|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\.[0-7a-fA-F]*|[^'\\\n])'|0[xX][\da-fA-F]+[uUlL]*|0[bB][01]+[uUlL]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[uUlLfF]*|[A-Za-z_]\w*|<<=|>>=|\.\.\.|->|::|\+\+|--|<<|>>|[<>=!+\-*/%&|^]=|&&|\|\||[\s\S]/gy;
const ESC = { n: 10, r: 13, t: 9, 0: 0, '\\': 92, "'": 39, '"': 34, a: 7, b: 8, f: 12, v: 11, '?': 63 };
const unescape = s =>
  s.replace(/\\(?:x([\da-fA-F]{1,2})|([0-7]{1,3})|([\s\S]))/g, (_, x, o, c) =>
    c === '\n' ? '' : String.fromCharCode(x ? parseInt(x, 16) : o ? parseInt(o, 8) : (ESC[c] ?? c.charCodeAt(0))),
  );
// text outside ASCII becomes UTF-8 bytes, as the real compiler does
const bytes = s => (/[^\0-\x7f]/.test(s) ? String.fromCharCode(...new TextEncoder().encode(s)) : s);
export function scan(src, keepAll = false) {
  const out = [];
  let line = 1,
    first = true,
    m;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length && (m = TOKEN.exec(src))) {
    const v = m[0],
      c = v[0],
      at = line;
    let t = 'op';
    if (v === '\n') {
      line++;
      first = true;
      if (keepAll) out.push({ t: 'ws', v, line: at });
      continue;
    }
    if (/\s/.test(c)) {
      if (keepAll) out.push({ t: 'ws', v, line: at });
      continue;
    }
    if (v.startsWith('//') || v.startsWith('/*')) {
      line += v.split('\n').length - 1;
      if (keepAll) out.push({ t: 'com', v, line: at });
      continue;
    }
    if (c === '"' && v.length > 1) {
      t = 'str';
      line += v.split('\n').length - 1;
    } else if (c === "'" && v.length > 1) t = 'chr';
    else if (/\d/.test(c) || (c === '.' && v.length > 1 && /\d/.test(v[1]))) t = 'num';
    else if (/[A-Za-z_]/.test(c)) t = 'id';
    if (!keepAll && t === 'op' && (c === '"' || c === "'"))
      fail(
        c === '"' ? 'This text has no closing ".' : 'This character has no closing \'. Longer text needs " instead.',
        at,
      );
    out.push({ t, v, line: at, first });
    first = false;
  }
  return out;
}

// ---- #define, #include, #if ----
export function preprocess(src, defines = {}, files = {}) {
  const toks = scan(src),
    taken = new Set(), // files that are in already: each goes in once, as if it had #pragma once
    macros = new Map(Object.entries(defines).map(([k, v]) => [k, { body: scan(v) }])),
    out = [],
    includes = [],
    ifs = [];
  const expand = (list, hidden = []) => {
    const res = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i],
        m = t.t === 'id' && !hidden.includes(t.v) && macros.get(t.v);
      if (!m) {
        res.push(t);
        continue;
      }
      let body = m.body;
      if (m.args) {
        if (list[i + 1]?.v !== '(') {
          res.push(t);
          continue;
        }
        const args = [[]];
        let depth = 1;
        i += 2;
        for (; i < list.length; i++) {
          const v = list[i].v;
          if (list[i].t === 'op') {
            if (v === '(') depth++;
            if (v === ')' && !--depth) break;
            if (v === ',' && depth === 1) {
              args.push([]);
              continue;
            }
          }
          args.at(-1).push(list[i]);
        }
        if (depth) fail(`${t.v}( has no closing ).`, t);
        if (args.length !== m.args.length && !(m.args.length === 0 && !args[0].length))
          fail(`${t.v} takes ${m.args.length} value${m.args.length === 1 ? '' : 's'}, not ${args.length}.`, t);
        const full = args.map(a => expand(a, hidden));
        body = body.flatMap(b => {
          const k = b.t === 'id' ? m.args.indexOf(b.v) : -1;
          return k < 0 ? [b] : full[k];
        });
      }
      res.push(
        ...expand(
          body.map(b => ({ ...b, line: t.line, first: false })),
          [...hidden, t.v],
        ),
      );
    }
    return res;
  };
  const truth = (list, line) => {
    const flat = [];
    for (let i = 0; i < list.length; i++)
      if (list[i].v === 'defined') {
        const paren = list[i + 1]?.v === '(';
        flat.push(macros.has(list[i + (paren ? 2 : 1)]?.v) ? '1' : '0');
        i += paren ? 3 : 1;
      } else flat.push(list[i]);
    const text = flat.flatMap(x =>
      typeof x === 'string'
        ? [x]
        : expand([x]).map(y => (y.t === 'id' ? '0' : y.t === 'num' ? String(number(y).v) : y.v)),
    );
    const p = new Parser(scan(text.join(' ')), new Map());
    try {
      const f = foldPlain(p.expr());
      if (f !== null) return f !== 0;
    } catch {}
    fail('This #if is too complicated for the simulator.', line);
  };
  // the tokens of a file of the program, with its line numbers
  const fileTokens = name => {
    taken.add(name);
    const base = lineBase(files, name);
    return scan(files[name]).map(t => ({ ...t, line: base + t.line }));
  };
  const sourceLine = n => {
    const at = placeOf(n, files);
    return (at.file ? files[at.file] : src).split('\n')[at.line - 1] ?? '';
  };
  // .c, .cpp and .ino files are part of the program without being included
  const rest = Object.keys(files)
    .sort()
    .filter(name => /\.(c|cpp|ino)$/.test(name));
  for (let i = 0; i < toks.length || rest.length;) {
    if (i >= toks.length) {
      const name = rest.shift();
      if (!taken.has(name)) for (const t of fileTokens(name)) toks.push(t);
      continue;
    }
    const t = toks[i],
      live = ifs.every(x => x.on);
    if (!(t.v === '#' && t.first)) {
      if (!live) {
        i++;
        continue;
      }
      const from = i;
      while (i < toks.length && !(toks[i].v === '#' && toks[i].first)) i++;
      for (const x of expand(toks.slice(from, i))) out.push(x);
      continue;
    }
    let line = [],
      ln = t.line;
    for (i++; i < toks.length; i++) {
      if (toks[i].v === '\\' && toks[i + 1]?.line === ln + 1) {
        ln++;
        toks[i + 1].first = false;
        continue;
      }
      if (toks[i].line !== ln) break;
      line.push(toks[i]);
    }
    const dir = line.shift(),
      name = line[0];
    if (!dir) continue;
    if (dir.v === 'ifdef' || dir.v === 'ifndef')
      ifs.push({
        on: live && macros.has(name?.v) === (dir.v === 'ifdef'),
        was: !live || macros.has(name?.v) === (dir.v === 'ifdef'),
        dir,
      });
    else if (dir.v === 'if') {
      const on = live && truth(line, dir.line);
      ifs.push({ on, was: !live || on, dir });
    } else if (dir.v === 'elif' || dir.v === 'else') {
      const top = ifs.at(-1);
      if (!top) fail(`#${dir.v} without #if.`, dir);
      top.on = !top.was && ifs.slice(0, -1).every(x => x.on) && (dir.v === 'else' || truth(line, dir.line));
      top.was ||= top.on;
    } else if (dir.v === 'endif') {
      if (!ifs.pop()) fail('#endif without #if.', dir);
    } else if (!live || dir.v === 'pragma') continue;
    else if (dir.v === 'define') {
      if (name?.t !== 'id') fail('#define needs a name.', dir);
      line.shift();
      let args = null;
      if (line[0]?.v === '(' && sourceLine(name.line).includes(name.v + '(')) {
        args = [];
        let k = 1;
        for (; line[k] && line[k].v !== ')'; k++) if (line[k].v !== ',') args.push(line[k].v);
        line = line.slice(k + 1);
      }
      if (!args && line.at(-1)?.v === ';')
        warnings.push({
          line: dir.line,
          text: `The ; at the end becomes part of ${name.v}. #define lines have no semicolon.`,
          define: name.v,
        });
      if (!args && line[0]?.v === '=') fail(`Write #define ${name.v} ${line[1]?.v ?? ''} without the =.`, dir);
      macros.set(name.v, { body: line, args });
    } else if (dir.v === 'undef') macros.delete(name?.v);
    else if (dir.v === 'include') {
      const file =
        name?.t === 'str'
          ? name.v.slice(1, -1)
          : line
              .slice(1, -1)
              .map(x => x.v)
              .join('');
      if (Object.hasOwn(files, file)) {
        if (!taken.has(file)) toks.splice(i, 0, ...fileTokens(file));
        continue;
      }
      includes.push({ file, line: dir.line });
      if (!Object.hasOwn(LIBRARY, file))
        fail(
          name?.t === 'str' && /\.(h|hpp)$/.test(file)
            ? `There is no file or library named ${file}. Add the file with +, or compile the sketch in the Arduino IDE and load its .hex file.`
            : `The library ${file} is not available here. Compile the sketch in the Arduino IDE and load its .hex file instead.`,
          dir,
        );
    } else if (dir.v === 'error') fail(line.map(x => x.v).join(' '), dir);
    else fail(`#${dir.v} is not known.`, dir);
  }
  if (ifs.length) fail('An #if has no #endif.', ifs.at(-1).dir);
  return { toks: out, includes, macros };
}
export const warnings = []; // filled while reading, emptied by compile()

export function number(t) {
  const m = /^(.*?)([uUlLfF]*)$/.exec(t.v),
    hex = /^0x/i.test(t.v),
    body = hex ? t.v.replace(/[uUlL]+$/, '') : m[1],
    suffix = (hex ? t.v.slice(body.length) : m[2]).toLowerCase();
  if (!hex && ((/[.e]/i.test(body) && !/^0b/i.test(body)) || suffix.includes('f')))
    return { v: Math.fround(parseFloat(body)), ty: FLOAT };
  const oct = /^0[0-7]+$/.test(body),
    v = oct ? parseInt(body, 8) : Number(body);
  if (!Number.isFinite(v)) fail(`${t.v} is not a number.`, t);
  if (v > 4294967295) fail(`${t.v} is too large, even for unsigned long.`, t);
  const u = suffix.includes('u'),
    l = suffix.includes('l');
  return {
    v,
    ty: l
      ? u || v > 2147483647
        ? ULONG
        : LONG
      : u
        ? v > 65535
          ? ULONG
          : UINT
        : v <= 32767
          ? INT
          : (hex || oct || /^0b/i.test(body)) && v <= 65535
            ? UINT
            : v <= 2147483647
              ? LONG
              : ULONG,
  };
}
function foldPlain(e) {
  if (e.k === 'num') return e.v;
  if (e.k === 'un') {
    const a = foldPlain(e.a);
    return { '!': +!a, '-': -a, '+': a, '~': ~a }[e.op] ?? null;
  }
  if (e.k !== 'bin') return null;
  const a = foldPlain(e.a),
    b = foldPlain(e.b);
  return (
    {
      '+': a + b,
      '-': a - b,
      '*': a * b,
      '/': Math.trunc(a / b),
      '%': a % b,
      '==': +(a === b),
      '!=': +(a !== b),
      '<': +(a < b),
      '>': +(a > b),
      '<=': +(a <= b),
      '>=': +(a >= b),
      '&&': +(!!a && !!b),
      '||': +(!!a || !!b),
      '&': a & b,
      '|': a | b,
    }[e.op] ?? null
  );
}

// ---- syntax tree ----
const PREC = {
  __proto__: null,
  '*': 10,
  '/': 10,
  '%': 10,
  '+': 9,
  '-': 9,
  '<<': 8,
  '>>': 8,
  '<': 7,
  '>': 7,
  '<=': 7,
  '>=': 7,
  '==': 6,
  '!=': 6,
  '&': 5,
  '^': 4,
  '|': 3,
  '&&': 2,
  '||': 1,
};
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '|=', '^=']),
  QUAL = new Set([
    'const',
    'static',
    'volatile',
    'inline',
    'constexpr',
    'extern',
    'PROGMEM',
    'register',
    'explicit',
    'IRAM_ATTR',
    'mutable',
  ]);
const NOT_HERE = {
  __proto__: null,
  template: 'Templates are',
  namespace: 'Namespaces are',
  try: 'Exceptions are',
  goto: 'goto is',
  asm: 'Assembly is',
  virtual: 'Virtual functions are',
  operator: 'Operator overloading is',
  new: 'new is',
  delete: 'delete is',
  union: 'Unions are',
};
export class Parser {
  constructor(toks, types) {
    this.toks = toks;
    this.i = 0;
    this.types = types;
  }
  get t() {
    return this.toks[this.i] || this.end;
  }
  get end() {
    return { t: 'end', v: 'the end of the sketch', line: this.toks.at(-1)?.line ?? 1 };
  }
  peek(k = 1) {
    return this.toks[this.i + k] || this.end;
  }
  is(v) {
    return this.t.v === v && this.t.t !== 'str' && this.t.t !== 'chr';
  }
  eat(v) {
    if (this.is(v)) {
      this.i++;
      return true;
    }
    return false;
  }
  need(v, where = '') {
    if (this.eat(v)) return;
    const prev = this.toks[this.i - 1] || this.t;
    if (v === ';') fail(`A semicolon is missing after ${prev.v}.`, prev);
    fail(`Expected ${v}${where} but found ${this.t.v}.`, this.t.t === 'end' ? prev : this.t);
  }
  name(what = 'a name') {
    const t = this.t;
    if (t.t !== 'id') fail(`Expected ${what} but found ${t.v}.`, t);
    this.i++;
    return t.v;
  }
  unknownType(at) {
    if (/^u?int64_t$/.test(at.v)) fail('64-bit numbers are not supported here.', at);
    const lib = Object.keys(LIBRARY).find(k => LIBRARY[k].includes(at.v)) || driverOf(at.v);
    fail(
      lib
        ? `${at.v} needs #include <${lib}> at the top.`
        : `${at.v} is not a type I know. Is it misspelled, or is an #include missing?`,
      at,
    );
  }
  // ---- types ----
  isType(k = 0) {
    const t = this.peek(k);
    if (t.t !== 'id') return false;
    return (
      QUAL.has(t.v) ||
      /^(unsigned|signed|char|short|int|long|auto|struct|class|enum)$/.test(t.v) ||
      (Object.hasOwn(NAMED, t.v) && !(k === 0 && this.scopeHas?.(t.v))) ||
      this.types.has(t.v)
    );
  }
  baseType(flags = {}) {
    const words = [];
    let ty = null;
    const start = this.t;
    for (;;) {
      const t = this.t;
      if (t.t !== 'id') break;
      if (QUAL.has(t.v)) {
        flags[t.v] = true;
        this.i++;
        continue;
      }
      if (/^(unsigned|signed|char|short|int|long|double)$/.test(t.v) && !ty) {
        words.push(t.v);
        this.i++;
        continue;
      }
      if (ty || words.length) break;
      if (t.v === 'auto') {
        ty = { k: 'auto' };
        this.i++;
        continue;
      }
      if (t.v === 'struct' || t.v === 'class' || t.v === 'enum') {
        if (this.peek().t === 'id' && this.types.has(this.peek().v) && !'{:'.includes(this.peek(2).v)) {
          this.i += 2;
          ty = this.types.get(this.toks[this.i - 1].v);
        } else ty = t.v === 'enum' ? this.enumeration() : this.struct();
        continue;
      }
      if (Object.hasOwn(NAMED, t.v)) {
        ty = NAMED[t.v];
        this.i++;
        continue;
      }
      if (this.types.has(t.v)) {
        ty = this.types.get(t.v);
        this.i++;
        continue;
      }
      break;
    }
    if (words.length) {
      const w = x => words.filter(y => y === x).length,
        u = w('unsigned') > 0;
      if (w('long') > 1) fail('long long is not supported here. A long holds up to 2,147,483,647.', start);
      ty = w('double')
        ? NAMED.double
        : w('char')
          ? u
            ? num(2, 'unsigned char')
            : w('signed')
              ? num(1, 'signed char')
              : CHAR
          : w('long')
            ? u
              ? ULONG
              : LONG
            : w('short')
              ? u
                ? num(4, 'unsigned short')
                : num(3, 'short')
              : u
                ? UINT
                : INT;
    }
    if (!ty) {
      if (NOT_HERE[start.v])
        fail(
          `${NOT_HERE[start.v]} not supported here. Compile the sketch in the Arduino IDE and load its .hex file instead.`,
          start,
        );
      fail(`${this.t.v} is not a type I know.`, this.t);
    }
    return ty;
  }
  // int *p[3], &r, (*cb)(int) ... ; returns { name, ty }
  declarator(ty, needName = true) {
    let ref = false;
    for (;;) {
      if (this.eat('*')) ty = { k: 'ptr', to: ty };
      else if (this.eat('&')) ref = true;
      else if (this.t.t === 'id' && QUAL.has(this.t.v)) this.i++;
      else break;
    }
    if (this.is('(') && this.peek().v === '*') {
      this.i += 2;
      const name = this.name(),
        dims = this.dims();
      this.need(')');
      this.need('(');
      const params = this.params();
      return {
        name,
        ty: dims.reduceRight((of, n) => ({ k: 'arr', of, n }), { k: 'ptr', to: { k: 'fn', ret: ty, params } }),
        line: this.t.line,
      };
    }
    const at = this.t,
      name = this.t.t === 'id' ? this.name() : needName ? this.name('a name') : null;
    return { name, ty: this.dims().reduceRight((of, n) => ({ k: 'arr', of, n }), ty), ref, line: at.line };
  }
  dims() {
    const d = [];
    while (this.eat('[')) {
      d.push(this.is(']') ? null : this.expr());
      this.need(']');
    }
    return d;
  }
  params() {
    const out = [];
    if (this.eat(')')) return out;
    if (this.is('void') && this.peek().v === ')') {
      this.i += 2;
      return out;
    }
    do {
      if (this.is('...')) fail('Functions with ... are not supported here.', this.t);
      const f = {},
        base = this.baseType(f),
        d = this.declarator(base, false);
      if (d.ty.k === 'arr') d.ty = { k: 'ptr', to: d.ty.of };
      d.const = !!f.const;
      if (this.eat('=')) d.init = this.assign();
      out.push(d);
    } while (this.eat(','));
    this.need(')');
    return out;
  }
  enumeration() {
    this.i++;
    if (this.is('class') || this.is('struct')) this.i++;
    const name = this.t.t === 'id' ? this.name() : null,
      ty = num(3, name || 'enum');
    if (this.eat(':')) Object.assign(ty, { c: this.baseType().c });
    this.need('{');
    if (name) this.types.set(name, ty);
    let prev = null;
    ty.items = [];
    while (!this.is('}')) {
      const line = this.t.line,
        n = this.name();
      const init = this.eat('=')
        ? this.cond()
        : prev
          ? { k: 'bin', op: '+', a: { k: 'id', name: prev, line }, b: { k: 'num', v: 1, ty: INT, line }, line }
          : { k: 'num', v: 0, ty: INT, line };
      ty.items.push({ name: n, init, line });
      prev = n;
      if (!this.eat(',')) break;
    }
    this.need('}');
    (this.enums ||= []).push(ty);
    return ty;
  }
  struct() {
    const at = this.t;
    this.i++;
    const name = this.t.t === 'id' ? this.name() : 'struct',
      ty = { k: 'struct', name, members: [], methods: [], line: at.line };
    this.types.set(name, ty);
    if (this.is(':')) fail('Classes that build on other classes are not supported here.', this.t);
    if (this.is(';')) return ty;
    this.need('{');
    while (!this.eat('}')) {
      if (this.t.t === 'end') fail(`${name} has no closing }.`, at);
      if (/^(public|private|protected)$/.test(this.t.v)) {
        this.i++;
        this.need(':');
        continue;
      }
      if (this.is('~')) fail('Destructors are not supported here.', this.t);
      if (this.eat(';')) continue;
      if (this.is(name) && this.peek().v === '(') {
        const line = this.t.line;
        this.i += 2;
        ty.methods.push(this.func({ name, ty: VOID, line, of: ty, ctor: true }));
        continue;
      }
      const f = {},
        base = this.baseType(f);
      do {
        const d = this.declarator(base);
        if (this.eat('(')) {
          ty.methods.push(this.func({ ...d, of: ty }));
          d.fn = true;
          break;
        }
        if (f.static) fail('Static members are not supported here.', d);
        if (this.eat('=')) d.init = this.initial();
        else if (this.is('{')) d.init = this.initial();
        ty.members.push(d);
        if (!this.eat(',')) {
          this.need(';');
          break;
        }
      } while (true);
    }
    return ty;
  }
  // after the opening bracket of the parameters
  func(d) {
    const params = this.params();
    while (this.is('const') || this.is('override')) this.i++;
    const f = {
      k: 'func',
      name: d.name,
      ret: d.ty,
      retRef: d.ref,
      params,
      line: d.line,
      of: d.of,
      ctor: d.ctor,
      inits: [],
    };
    if (this.eat(':'))
      do {
        const n = this.name(),
          line = this.t.line;
        const close = this.eat('(') ? ')' : (this.need('{'), '}');
        f.inits.push({ name: n, args: this.args(close), line });
      } while (this.eat(','));
    if (this.is('{')) f.body = this.block();
    else this.need(';');
    return f;
  }
  args(close = ')') {
    const out = [];
    if (this.eat(close)) return out;
    do out.push(this.initial());
    while (this.eat(','));
    this.need(close);
    return out;
  }
  initial() {
    if (!this.is('{')) return this.assign();
    const line = this.t.line;
    this.i++;
    const list = [];
    while (!this.is('}')) {
      if (this.is('.')) {
        this.i++;
        const field = this.name();
        this.need('=');
        list.push(Object.assign(this.initial(), { field }));
      } else list.push(this.initial());
      if (!this.eat(',')) break;
    }
    this.need('}');
    return { k: 'init', list, line };
  }
  // ---- top level ----
  program() {
    const out = [];
    while (this.t.t !== 'end') this.top(out);
    return out;
  }
  top(out) {
    if (this.eat(';')) return;
    const at = this.t;
    if (this.eat('typedef')) return this.typedef();
    if (this.is('using')) {
      this.i++;
      const n = this.name();
      this.need('=');
      this.types.set(n, this.declarator(this.baseType(), false).ty);
      return this.need(';');
    }
    if (this.is('ISR'))
      fail(
        'Timer interrupts written with ISR() are not supported here. attachInterrupt() works, or load a .hex file.',
        at,
      );
    if (at.t !== 'id')
      fail(
        at.v === '}'
          ? 'There is one } too many, or a { is missing above.'
          : `${at.v} does not belong here. Code goes inside setup(), loop() or another function.`,
        at,
      );
    // Foo::Foo( ... ) and void Foo::bar( ... )
    if (this.types.get(at.v)?.k === 'struct' && this.peek().v === '::' && this.peek(2).v === at.v) {
      this.i += 4;
      const of = this.types.get(at.v);
      of.methods.push(this.func({ name: at.v, ty: VOID, line: at.line, of, ctor: true }));
      return;
    }
    if (!this.isType()) {
      if (this.peek().v === '(' || this.peek().v === '.' || this.peek().v === '=')
        fail(`${at.v} has to be inside setup(), loop() or another function.`, at);
      if (NOT_HERE[at.v]) this.baseType();
      if (at.v === 'else') fail('This else has no if. There may be a } too many above.', at);
      this.unknownType(at);
    }
    const flags = {},
      base = this.baseType(flags);
    if (this.eat(';')) return;
    for (let first = true; ; first = false) {
      if (first && this.types.get(this.t.v)?.k === 'struct' && this.peek().v === '::') {
        const of = this.types.get(this.t.v);
        this.i += 2;
        const d = this.declarator(base);
        this.need('(');
        of.methods.push(this.func({ ...d, of }));
        return;
      }
      const d = this.declarator(base);
      if (this.is('(') && (this.peek().v === ')' || this.isType(1)) && d.ty.k !== 'arr') {
        this.i++;
        const f = this.func(d);
        out.push(f);
        return;
      }
      out.push(this.variable(d, flags));
      if (!this.eat(',')) break;
    }
    this.need(';');
  }
  typedef() {
    const base = this.baseType(),
      d = this.declarator(base);
    this.types.set(d.name, d.ty);
    if (base.name === 'struct') base.name = d.name;
    this.need(';');
  }
  variable(d, flags) {
    const v = {
      k: 'var',
      name: d.name,
      ty: d.ty,
      ref: d.ref,
      line: d.line,
      const: !!(flags.const || flags.constexpr),
      static: !!flags.static,
      flash: !!flags.PROGMEM,
      extern: !!flags.extern,
    };
    while (this.eat('PROGMEM')) v.flash = true;
    if (this.eat('=')) v.init = this.initial();
    else if (this.is('{')) v.init = this.initial();
    else if (this.eat('(')) v.args = this.args();
    return v;
  }
  // ---- statements ----
  block() {
    const line = this.t.line,
      open = this.t;
    this.need('{');
    const body = [];
    while (!this.is('}')) {
      if (this.t.t === 'end') fail('This { has no closing }.', open);
      body.push(this.stmt());
    }
    const end = this.t.line;
    this.i++;
    return { k: 'block', body, line, end };
  }
  stmt() {
    const at = this.t,
      line = at.line;
    if (this.is('{')) return this.block();
    if (this.eat(';')) return { k: 'empty', line };
    if (at.t === 'id')
      switch (at.v) {
        case 'if': {
          this.i++;
          this.need('(', ' after if');
          const c = this.condition();
          this.need(')');
          if (this.is(';'))
            warnings.push({ line, text: 'The ; right after if (...) ends it, so the next lines always run.' });
          const a = this.stmt(),
            b = this.eat('else') ? this.stmt() : null;
          return { k: 'if', c, a, b, line };
        }
        case 'while': {
          this.i++;
          this.need('(', ' after while');
          const c = this.condition();
          this.need(')');
          return { k: 'while', c, body: this.stmt(), line };
        }
        case 'do': {
          this.i++;
          const body = this.stmt();
          if (!this.eat('while')) fail('do { } needs while (...) after it.', this.t);
          this.need('(');
          const c = this.condition();
          this.need(')');
          this.need(';');
          return { k: 'do', c, body, line };
        }
        case 'for': {
          this.i++;
          this.need('(', ' after for');
          let init = null;
          if (this.isType()) {
            const f = {},
              base = this.baseType(f),
              d = this.declarator(base);
            if (this.eat(':')) {
              const over = this.expr();
              this.need(')');
              return { k: 'each', d, over, body: this.stmt(), line };
            }
            init = { k: 'decl', vars: [this.variable(d, f)], line };
            while (this.eat(',')) {
              if (['<', '>', '<=', '>=', '!=', '==', '++', '--'].includes(this.peek().v))
                fail('The parts of a for loop are separated with ; and not with a comma.', this.t);
              init.vars.push(this.variable(this.declarator(base), f));
            }
            this.need(';');
          } else if (!this.eat(';')) {
            init = { k: 'expr', e: this.expr(), line };
            if (this.is(',')) fail('The parts of a for loop are separated with ; and not with a comma.', this.t);
            this.need(';');
          }
          const c = this.is(';') ? null : this.condition();
          this.need(';');
          const step = this.is(')') ? null : this.expr();
          this.need(')');
          if (this.is(';')) warnings.push({ line, text: 'The ; right after for (...) makes the loop empty.' });
          return { k: 'for', init, c, step, body: this.stmt(), line };
        }
        case 'switch': {
          this.i++;
          this.need('(');
          const e = this.expr();
          this.need(')');
          this.need('{');
          const cases = [];
          while (!this.eat('}')) {
            if (this.eat('case')) {
              const v = this.cond();
              this.need(':');
              cases.push({ v, body: [], line: this.t.line });
            } else if (this.is('default') && this.peek().v === ':') {
              this.i += 2;
              cases.push({ v: null, body: [], line: this.t.line });
            } else {
              if (!cases.length) fail('Expected case or default.', this.t);
              if (this.t.t === 'end') fail('This switch has no closing }.', at);
              cases.at(-1).body.push(this.stmt());
            }
          }
          return { k: 'switch', e, cases, line };
        }
        case 'break':
        case 'continue':
          this.i++;
          this.need(';');
          return { k: at.v, line };
        case 'return': {
          this.i++;
          const e = this.is(';') ? null : this.initial();
          this.need(';');
          return { k: 'return', e, line };
        }
        case 'else':
          fail('This else has no if. Is a } missing or too many?', at);
      }
    if (
      (this.isType() && this.peek().v !== '(' && this.peek().v !== '::' && this.peek().v !== '{') ||
      (at.t === 'id' && NOT_HERE[at.v])
    ) {
      if (/^(struct|class|enum)$/.test(at.v) && '{:'.includes(this.peek(2).v)) {
        this.baseType();
        this.need(';');
        return { k: 'empty', line };
      }
      const f = {},
        base = this.baseType(f),
        vars = [];
      do {
        const d = this.declarator(base);
        if (
          this.is('(') &&
          ((this.isType(1) && this.peek(2).t === 'id') || this.peek().v === ')') &&
          this.peek(3).v !== '('
        )
          fail(
            this.peek().v === ')' && d.ty.k === 'obj'
              ? `Leave out the empty brackets after ${d.name}.`
              : `The function ${d.name} is inside another function. Is a } missing above?`,
            d,
          );
        vars.push(this.variable(d, f));
      } while (this.eat(','));
      this.need(';');
      return { k: 'decl', vars, line };
    }
    if (
      at.t === 'id' &&
      (this.peek().t === 'id' || (this.peek().v === '*' && this.peek(2).t === 'id' && this.peek(3).v === '='))
    )
      this.unknownType(at);
    const e = this.expr();
    this.need(';');
    return { k: 'expr', e, line };
  }
  condition() {
    const e = this.expr();
    if (e.k === 'asg' && e.op === '=' && e.b.k === 'num')
      warnings.push({ line: e.line, text: '= stores a value here. To compare, write ==.' });
    return e;
  }
  // ---- expressions ----
  expr() {
    let e = this.assign();
    while (this.is(',')) {
      const line = this.t.line;
      this.i++;
      e = { k: 'comma', a: e, b: this.assign(), line };
    }
    return e;
  }
  assign() {
    const a = this.cond(),
      op = this.t;
    if (op.t === 'op' && ASSIGN.has(op.v)) {
      this.i++;
      return { k: 'asg', op: op.v, a, b: this.initial(), line: op.line };
    }
    return a;
  }
  cond() {
    const c = this.binary(1);
    if (!this.is('?')) return c;
    const line = this.t.line;
    this.i++;
    const a = this.assign();
    this.need(':', ' in this ? :');
    return { k: 'cond', c, a, b: this.assign(), line };
  }
  binary(min) {
    let a = this.unary();
    for (;;) {
      const op = this.t,
        p = op.t === 'op' && PREC[op.v];
      if (!p || p < min) return a;
      this.i++;
      a = { k: 'bin', op: op.v, a, b: this.binary(p + 1), line: op.line };
    }
  }
  unary() {
    const t = this.t,
      line = t.line;
    if (t.t === 'op') {
      if (['-', '+', '!', '~', '*', '&', '++', '--'].includes(t.v)) {
        this.i++;
        return { k: 'un', op: t.v, a: this.unary(), line };
      }
      if (t.v === '(' && this.isType(1)) {
        const mark = this.i;
        this.i++;
        const ty = this.declarator(this.baseType(), false).ty;
        if (this.eat(')')) return { k: 'cast', ty, a: this.unary(), line };
        this.i = mark;
      }
    }
    if (t.v === 'sizeof' && t.t === 'id') {
      this.i++;
      if (this.is('(') && this.isType(1)) {
        this.i++;
        const ty = this.declarator(this.baseType(), false).ty;
        this.need(')');
        return { k: 'sizeof', ty, line };
      }
      return { k: 'sizeof', a: this.unary(), line };
    }
    return this.postfix(this.primary());
  }
  primary() {
    const t = this.t,
      line = t.line;
    this.i++;
    if (t.t === 'num') return { k: 'num', ...number(t), line };
    if (t.t === 'chr')
      return { k: 'num', v: (bytes(unescape(t.v.slice(1, -1))).charCodeAt(0) << 24) >> 24, ty: CHAR, line };
    if (t.t === 'str') {
      let v = bytes(unescape(t.v.slice(1, -1)));
      while (this.t.t === 'str') {
        v += bytes(unescape(this.t.v.slice(1, -1)));
        this.i++;
      }
      return { k: 'str', v, line };
    }
    if (t.v === '(') {
      const e = this.expr();
      this.need(')');
      return e.k === 'asg' ? { ...e, k: 'asg', paren: true } : e;
    }
    if (t.v === '[') fail('Functions written as [](){} are not supported here. Give the function a name.', t);
    if (t.t === 'id') {
      if (/_cast$/.test(t.v)) {
        this.need('<');
        const ty = this.declarator(this.baseType(), false).ty;
        this.need('>');
        this.need('(');
        const a = this.expr();
        this.need(')');
        return { k: 'cast', ty, a, line };
      }
      this.i--;
      if (this.isType() && (this.peek().v === '(' || this.peek().v === '{' || /^(unsigned|long|signed)$/.test(t.v))) {
        const ty = this.baseType();
        const close = this.eat('(') ? ')' : (this.need('{'), '}');
        return { k: 'make', ty, args: this.args(close), line };
      }
      this.i++;
      if (this.is('::')) {
        this.i++;
        return { k: 'id', name: this.name(), line };
      }
      if (NOT_HERE[t.v]) {
        this.i--;
        this.baseType();
      }
      return { k: 'id', name: t.v, line };
    }
    const prev = this.toks[this.i - 2];
    fail(
      t.t === 'end'
        ? 'The sketch ends too early. Is a } missing?'
        : `${prev ? `Something is missing between ${prev.v} and ${t.v}` : `${t.v} does not belong here`}.`,
      t.t === 'end' ? prev : t,
    );
  }
  postfix(e) {
    for (;;) {
      const line = this.t.line;
      if (this.eat('(')) e = { k: 'call', f: e, args: this.args(), line: e.line };
      else if (this.eat('[')) {
        const i = this.expr();
        this.need(']');
        e = { k: 'idx', a: e, i, line };
      } else if (this.is('.') || this.is('->')) {
        const arrow = this.t.v === '->';
        this.i++;
        e = { k: 'mem', a: e, name: this.name(), arrow, line };
      } else if (this.is('++') || this.is('--')) {
        e = { k: 'post', op: this.t.v, a: e, line };
        this.i++;
      } else return e;
    }
  }
}
