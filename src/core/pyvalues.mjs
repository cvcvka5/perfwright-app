// The values of a Python program: numbers, text, lists, classes, and what the operators do with them.

// How values look in JavaScript: int is a number, or a BigInt when it is too large for one; float is a Float; bool, None and str
// are boolean, null and string; list is an array. The rest are the classes below.
// Whatever may have to run code of the program returns either a value or a generator that ends with it; see `isRunning`.
const RUNNING = Object.getPrototypeOf(Object.getPrototypeOf((function* () {})()));
function Running() {}
Running.prototype = RUNNING;
export const isRunning = x => x instanceof Running;

export class Float {
  constructor(v) {
    this.v = v;
  }
}
export class Tuple {
  constructor(a) {
    this.a = a;
  }
}
// bytes, bytearray and memoryview: `kind` says which
export class Bytes {
  constructor(b, kind = 'bytes') {
    this.b = b;
    this.kind = kind;
  }
}
export class Range {
  constructor(from, to, step) {
    Object.assign(this, { from, to, step });
    this.length = Math.max(0, Math.ceil((to - from) / step));
  }
}
export class Slice {
  constructor(from, to, step) {
    Object.assign(this, { from, to, step });
  }
}
// dict and set. Keys that are equal in Python have the same entry in `map`.
export class Dict {
  constructor(pairs = []) {
    this.map = new Map();
    for (const [k, v] of pairs) this.set(k, v);
  }
  get(k) {
    return this.map.get(hash(k))?.[1];
  }
  set(k, v) {
    const h = hash(k),
      there = this.map.get(h);
    if (there) there[1] = v;
    else this.map.set(h, [k, v]);
  }
  has(k) {
    return this.map.has(hash(k));
  }
  delete(k) {
    return this.map.delete(hash(k));
  }
}
export class Group {
  constructor(items = [], frozen = false) {
    this.map = new Map();
    this.frozen = frozen;
    for (const k of items) this.add(k);
  }
  add(k) {
    const h = hash(k);
    if (!this.map.has(h)) this.map.set(h, k);
  }
  has(k) {
    return this.map.has(hash(k));
  }
  delete(k) {
    return this.map.delete(hash(k));
  }
}
// a class of the program or a built-in type. dict: name to value; make(vm, args, named, cls): how a built-in one is made
export class Class {
  constructor(name, bases = [], dict = new Map(), make = null) {
    Object.assign(this, { name, bases, dict, make: make || bases.find(base => base.make)?.make || null });
    const line = [this, ...bases.flatMap(base => base.line)];
    this.line = line.filter((c, i) => line.lastIndexOf(c) === i);
  }
  find(name) {
    for (const c of this.line) if (c.dict.has(name)) return c.dict.get(name);
  }
  is(other) {
    return this.line.includes(other);
  }
}
export class Instance {
  constructor(cls) {
    this.cls = cls;
    this.attrs = new Map();
  }
}
export class Bound {
  constructor(self, fn) {
    this.self = self;
    this.fn = fn;
  }
}
export class Module {
  constructor(name, dict) {
    this.name = name;
    this.dict = dict;
  }
}
// @property, @staticmethod and @classmethod
export class Wrapped {
  constructor(kind, fn, set = null, gone = null) {
    Object.assign(this, { kind, fn, set, gone });
  }
}

// ---- errors ----
export class Raise extends Error {
  constructor(value) {
    super(value.cls.name);
    this.value = value;
  }
}
const ERRORS = `BaseException: Exception SystemExit KeyboardInterrupt GeneratorExit
  Exception: ArithmeticError AssertionError AttributeError EOFError ImportError LookupError MemoryError NameError OSError RuntimeError
    StopIteration SyntaxError TypeError ValueError ViperTypeError
  ArithmeticError: OverflowError ZeroDivisionError
  LookupError: IndexError KeyError
  OSError: FileNotFoundError FileExistsError IsADirectoryError PermissionError ConnectionError TimeoutError
  RuntimeError: NotImplementedError RecursionError
  ImportError: ModuleNotFoundError
  NameError: UnboundLocalError
  ValueError: UnicodeError`;
const newError = (vm, args, named, cls) => {
  const e = new Instance(cls);
  e.args = args;
  return e;
};
const init = (vm, [e, ...args]) => {
  e.args = args;
  return null;
};
export const errors = { BaseException: new Class('BaseException', [], new Map([['__init__', init]]), newError) };
for (const line of ERRORS.replace(/\n {4}/g, ' ').split('\n')) {
  const [base, names] = line.trim().split(': ');
  for (const name of names.split(/\s+/)) errors[name] = new Class(name, [errors[base]]);
}
export const makeError = (name, ...args) => newError(null, args, null, errors[name]);
export const raise = (name, ...args) => {
  throw Object.assign(new Raise(makeError(name, ...args)), { own: true });
};
// the same error in the words of MicroPython and of a full-size Python
export const raiseIn = (name, micro, full) => {
  throw Object.assign(new Raise(makeError(name, micro)), { full });
};

// ---- types ----
const T = name => new Class(name);
export const types = {
  int: T('int'),
  float: T('float'),
  bool: T('bool'),
  NoneType: T('NoneType'),
  str: T('str'),
  bytes: T('bytes'),
  bytearray: T('bytearray'),
  memoryview: T('memoryview'),
  list: T('list'),
  tuple: T('tuple'),
  dict: T('dict'),
  set: T('set'),
  frozenset: T('frozenset'),
  range: T('range'),
  slice: T('slice'),
  type: T('type'),
  module: T('module'),
  function: T('function'),
  method: T('bound_method'),
  generator: T('generator'),
  object: T('object'),
};
export const typeOf = v => {
  switch (typeof v) {
    case 'number':
    case 'bigint':
      return types.int;
    case 'boolean':
      return types.bool;
    case 'string':
      return types.str;
    case 'function':
      return types.function;
  }
  if (v === null) return types.NoneType;
  if (v instanceof Instance) return v.cls;
  if (Array.isArray(v)) return types.list;
  if (v instanceof Float) return types.float;
  if (v instanceof Tuple) return v.cls || types.tuple;
  if (v instanceof Dict) return v.cls || types.dict;
  if (v instanceof Bytes) return types[v.kind];
  if (v instanceof Group) return v.frozen ? types.frozenset : types.set;
  if (v instanceof Range) return types.range;
  if (v instanceof Slice) return types.slice;
  if (v instanceof Class) return types.type;
  if (v instanceof Module) return types.module;
  if (v instanceof Bound) return types.method;
  return v.type || types.function;
};
export const nameOfType = v => typeOf(v).name;
export const isInt = v => typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean';
export const isNumber = v => isInt(v) || v instanceof Float;
export const numberOf = v =>
  typeof v === 'number'
    ? v
    : v instanceof Float
      ? v.v
      : isInt(v)
        ? Number(v)
        : raise('TypeError', `can't convert ${nameOfType(v)} to float`);
// an int argument as a plain number
export const intOf = v =>
  typeof v === 'number' ? v : isInt(v) ? Number(v) : raise('TypeError', `can't convert ${nameOfType(v)} to int`);
export const textOf = v =>
  typeof v === 'string' ? v : raise('TypeError', `can't convert '${nameOfType(v)}' object to str implicitly`);
// what a bytes argument takes: bytes, a bytearray, text, a list of numbers
export const bytesOf = v => {
  if (v instanceof Bytes) return v.b;
  if (typeof v === 'string') return new TextEncoder().encode(v);
  if (v?.bytes instanceof Uint8Array) return v.bytes; // array.array and the like
  return raise('TypeError', 'object with buffer protocol required');
};
export const small = big => {
  const n = Number(big);
  return Number.isSafeInteger(n) ? n : big;
};

// ---- comparing ----
const NAMES_OF = new WeakMap();
let names = 0;
// something that is equal for equal keys
export function hash(v) {
  switch (typeof v) {
    case 'number':
      return v;
    case 'string':
      return 's' + v;
    case 'boolean':
      return v ? 1 : 0;
    case 'bigint':
      return v;
  }
  if (v === null) return v;
  if (v instanceof Float) return Number.isInteger(v.v) ? v.v : 'f' + v.v;
  if (v instanceof Tuple)
    return `t(${v.a
      .map(hash)
      .map(h => (typeof h === 'object' && h ? nameFor(h) : String(h).length + ':' + typeof h + h))
      .join()})`;
  if (v instanceof Bytes && v.kind === 'bytes') return 'b' + v.b.join();
  if (Array.isArray(v) || v instanceof Dict || v instanceof Bytes || (v instanceof Group && !v.frozen))
    raise('TypeError', `unsupported type for __hash__: '${nameOfType(v)}'`);
  return v;
}
const nameFor = o => {
  if (!NAMES_OF.has(o)) NAMES_OF.set(o, 'o' + ++names);
  return NAMES_OF.get(o);
};
// equal, without asking classes of the program
export function same(a, b) {
  if (a === b) return true;
  if (isNumber(a) && isNumber(b)) return (a instanceof Float ? a.v : a) == (b instanceof Float ? b.v : b);
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a instanceof Tuple) return b instanceof Tuple && same(a.a, b.a);
  if (a instanceof Bytes) return b instanceof Bytes && a.b.length === b.b.length && a.b.every((x, i) => x === b.b[i]);
  if (a instanceof Dict)
    return (
      b instanceof Dict &&
      a.map.size === b.map.size &&
      [...a.map.values()].every(([k, v]) => b.has(k) && same(v, b.get(k)))
    );
  if (a instanceof Group)
    return b instanceof Group && a.map.size === b.map.size && [...a.map.keys()].every(k => b.map.has(k));
  if (a instanceof Range) return b instanceof Range && same([...items(a)], [...items(b)]);
  return false;
}
// below 0, 0 or above 0; undefined when the two cannot be ordered
export function order(a, b) {
  if (isNumber(a) && isNumber(b)) {
    const [x, y] = [a, b].map(v => (v instanceof Float ? v.v : typeof v === 'boolean' ? +v : v));
    return x < y ? -1 : x > y ? 1 : x == y ? 0 : NaN;
  }
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  const list = v => (Array.isArray(v) ? v : v instanceof Tuple ? v.a : v instanceof Bytes ? v.b : null);
  if (typeOf(a) !== typeOf(b) || !list(a)) return undefined;
  const [x, y] = [list(a), list(b)];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (!same(x[i], y[i])) return order(x[i], y[i]);
  return x.length - y.length;
}
export function truthy(v) {
  if (typeof v === 'object') {
    if (v === null) return false;
    if (v instanceof Float) return v.v !== 0;
    if (v instanceof Instance) return true;
    const n = lengthOf(v);
    return n === undefined || n > 0;
  }
  return typeof v === 'function' || !!v;
}
export const lengthOf = v =>
  typeof v === 'string'
    ? /[\ud800-\udbff]/.test(v)
      ? [...v].length
      : v.length
    : Array.isArray(v)
      ? v.length
      : v instanceof Tuple
        ? v.a.length
        : v instanceof Dict || v instanceof Group
          ? v.map.size
          : v instanceof Bytes
            ? v.b.length
            : v instanceof Range
              ? v.length
              : undefined;
// the elements of a built-in value, or undefined
export function items(v) {
  if (Array.isArray(v) || typeof v === 'string') return v;
  if (v instanceof Tuple) return v.a;
  if (v instanceof Bytes) return v.b;
  if (v instanceof Dict) return [...v.map.values()].map(([k]) => k);
  if (v instanceof Group) return [...v.map.values()];
  if (v instanceof Range)
    return (function* () {
      for (let i = 0; i < v.length; i++) yield v.from + i * v.step;
    })();
}

// ---- operators ----
export const DUNDER = {
  '+': 'add',
  '-': 'sub',
  '*': 'mul',
  '/': 'truediv',
  '//': 'floordiv',
  '%': 'mod',
  '**': 'pow',
  '@': 'matmul',
  '<<': 'lshift',
  '>>': 'rshift',
  '&': 'and',
  '|': 'or',
  '^': 'xor',
  '<': 'lt',
  '>': 'gt',
  '<=': 'le',
  '>=': 'ge',
};
const big = v => BigInt(v);
const isPlain = n => n >= -0x80000000 && n <= 0x7fffffff;
function whole(op, a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    let r;
    switch (op) {
      case '+':
        r = a + b;
        break;
      case '-':
        r = a - b;
        break;
      case '*':
        r = a * b;
        break;
      case '//':
        if (!b) raise('ZeroDivisionError', 'divide by zero');
        r = Math.floor(a / b);
        if (Math.abs(a) > 2 ** 50) r = NaN; // the quotient may be rounded
        break;
      case '%':
        if (!b) raise('ZeroDivisionError', 'divide by zero');
        r = a % b;
        if (r && r < 0 !== b < 0) r += b;
        break;
      case '&':
        r = isPlain(a) && isPlain(b) ? a & b : NaN;
        break;
      case '|':
        r = isPlain(a) && isPlain(b) ? a | b : NaN;
        break;
      case '^':
        r = isPlain(a) && isPlain(b) ? a ^ b : NaN;
        break;
      case '<<':
        r = b >= 0 && b < 60 ? a * 2 ** b : NaN;
        break;
      case '>>':
        r = b >= 0 ? Math.floor(a / 2 ** b) : NaN;
        break;
      case '**':
        r = b >= 0 ? a ** b : NaN;
        break;
    }
    if (Number.isSafeInteger(r)) return r || 0; // no -0
  }
  if ((op === '<<' || op === '>>') && b < 0) raise('ValueError', 'negative shift count');
  if ((op === '<<' && b > 1e5) || (op === '**' && b > 1e4)) raise('MemoryError', 'memory allocation failed');
  const [x, y] = [big(a), big(b)];
  if ((op === '//' || op === '%') && !y) raise('ZeroDivisionError', 'divide by zero');
  const rest = () => {
    const r = x % y;
    return r && r < 0n !== y < 0n ? r + y : r;
  };
  return small(
    {
      '+': () => x + y,
      '-': () => x - y,
      '*': () => x * y,
      '//': () => (x - rest()) / y,
      '%': rest,
      '&': () => x & y,
      '|': () => x | y,
      '^': () => x ^ y,
      '<<': () => x << y,
      '>>': () => x >> y,
      '**': () => x ** y,
    }[op](),
  );
}
function real(op, a, b) {
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return b ? a / b : raise('ZeroDivisionError', 'divide by zero');
    case '//':
      return b ? Math.round((a - real('%', a, b)) / b) : raise('ZeroDivisionError', 'divide by zero');
    case '%': {
      if (!b) raise('ZeroDivisionError', 'divide by zero');
      const r = a % b;
      return r && r < 0 !== b < 0 ? r + b : r;
    }
    case '**':
      return !a && b < 0 ? raise('ZeroDivisionError', '0.0 to a negative power') : a ** b;
  }
}
const HEAP = 200000; // bytes a Pico has for a program, about
export const roomFor = (count, size = 4) => {
  if (count * size > HEAP)
    raise('MemoryError', `memory allocation failed, allocating ${Math.round(count * size)} bytes`);
};
const repeat = (v, n) => {
  const times = Math.max(0, intOf(n));
  if (typeof v === 'string') {
    roomFor(v.length * times, 1);
    return v.repeat(times);
  }
  if (v instanceof Bytes) {
    roomFor(v.b.length * times, 1);
    const b = new Uint8Array(v.b.length * times);
    for (let i = 0; i < times; i++) b.set(v.b, i * v.b.length);
    return new Bytes(b, v.kind);
  }
  const list = Array.isArray(v) ? v : v.a;
  roomFor(list.length * times);
  const out = [];
  for (let i = 0; i < times; i++) for (const x of list) out.push(x);
  return Array.isArray(v) ? out : new Tuple(out);
};
// a op b for built-in values; undefined when Python has no such operation. round: how exact a float is
export function operate(op, a, b, round) {
  if (isInt(a) && isInt(b)) {
    if (typeof a === 'boolean' && typeof b === 'boolean' && /^[&|^]$/.test(op)) return !!whole(op, +a, +b);
    const [x, y] = [a, b].map(v => (typeof v === 'boolean' ? +v : v));
    if (op === '/') return new Float(round(real('/', Number(x), Number(y))));
    if (op === '**' && y < 0) return new Float(round(real('**', Number(x), Number(y))));
    return op === '@' ? undefined : whole(op, x, y);
  }
  if (isNumber(a) && isNumber(b)) {
    const r = real(op, numberOf(a), numberOf(b));
    return r === undefined ? r : new Float(round(r));
  }
  if (op === '+') {
    if (typeof a === 'string' && typeof b === 'string') {
      roomFor(a.length + b.length, 1);
      return a + b;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      roomFor(a.length + b.length);
      return a.concat(b);
    }
    if (a instanceof Tuple && b instanceof Tuple) return new Tuple(a.a.concat(b.a));
    if (a instanceof Bytes && b instanceof Bytes) return new Bytes(Uint8Array.from([...a.b, ...b.b]), a.kind);
  }
  if (op === '*') {
    const several = v => typeof v === 'string' || Array.isArray(v) || v instanceof Tuple || v instanceof Bytes;
    if (several(a) && isInt(b)) return repeat(a, b);
    if (several(b) && isInt(a)) return repeat(b, a);
  }
  if (a instanceof Group && b instanceof Group) {
    const [x, y] = [items(a), items(b)];
    if (op === '|') return new Group([...x, ...y], a.frozen);
    if (op === '&')
      return new Group(
        x.filter(k => b.has(k)),
        a.frozen,
      );
    if (op === '-')
      return new Group(
        x.filter(k => !b.has(k)),
        a.frozen,
      );
    if (op === '^') return new Group([...x.filter(k => !b.has(k)), ...y.filter(k => !a.has(k))], a.frozen);
  }
  if (op === '|' && a instanceof Dict && b instanceof Dict) return new Dict([...a.map.values(), ...b.map.values()]);
}
// <, >, <= and >= for built-in values; undefined when they cannot be ordered
export function ordered(op, a, b) {
  if (a instanceof Group && b instanceof Group) {
    const inside = (x, y) => items(x).every(k => y.has(k));
    if (op === '<=' || op === '<') return inside(a, b) && (op === '<=' || a.map.size < b.map.size);
    return inside(b, a) && (op === '>=' || a.map.size > b.map.size);
  }
  const n = order(a, b);
  if (n === undefined) return undefined;
  return op === '<' ? n < 0 : op === '>' ? n > 0 : op === '<=' ? n <= 0 : n >= 0;
}

// ---- elements ----
const place = (i, n, what) => {
  if (!isInt(i)) raise('TypeError', `${what} indices must be integers, not ${nameOfType(i)}`);
  const at = i < 0 ? Number(i) + n : Number(i);
  if (at < 0 || at >= n) raise('IndexError', `${what} index out of range`);
  return at;
};
export function spread({ from, to, step }, n) {
  const by = step === null ? 1 : intOf(step);
  if (!by) raise('ValueError', 'slice step cannot be zero');
  const at = (v, usual, low, high) =>
    v === null ? usual : Math.max(low, Math.min(high, intOf(v) < 0 ? intOf(v) + n : intOf(v)));
  const [a, b] = by > 0 ? [at(from, 0, 0, n), at(to, n, 0, n)] : [at(from, n - 1, -1, n - 1), at(to, -1, -1, n - 1)];
  const out = [];
  for (let i = a; by > 0 ? i < b : i > b; i += by) out.push(i);
  return { list: out, at: a, step: by };
}
export function getItem(o, key) {
  if (o instanceof Dict) {
    const v = o.get(key);
    return v === undefined ? raise('KeyError', key) : v;
  }
  const chars = typeof o === 'string' && /[\ud800-\udbff]/.test(o) ? [...o] : null,
    list =
      chars ||
      (o instanceof Tuple ? o.a : o instanceof Bytes ? o.b : typeof o === 'string' || Array.isArray(o) ? o : null);
  if (o instanceof Range) {
    if (key instanceof Slice) {
      const { list: picked } = spread(key, o.length);
      const by = key.step === null ? 1 : intOf(key.step),
        from = o.from + (picked[0] ?? 0) * o.step;
      return new Range(from, from + picked.length * by * o.step, by * o.step);
    }
    return o.from + place(key, o.length, 'range') * o.step;
  }
  if (!list) raise('TypeError', `'${nameOfType(o)}' object isn't subscriptable`);
  if (key instanceof Slice) {
    const { list: picked, at, step } = spread(key, list.length);
    if (typeof o === 'string') return picked.map(i => list[i]).join('');
    // a memoryview shows the same bytes
    if (o instanceof Bytes)
      return new Bytes(
        o.kind === 'memoryview' && step === 1
          ? o.b.subarray(at, at + picked.length)
          : Uint8Array.from(picked, i => o.b[i]),
        o.kind,
      );
    const out = picked.map(i => list[i]);
    return Array.isArray(o) ? out : new Tuple(out);
  }
  return list[place(key, list.length, typeOf(o).name)];
}
export function setItem(o, key, v) {
  if (o instanceof Dict) {
    if (!o.has(key)) roomFor(o.map.size * 2 + 2);
    return o.set(key, v);
  }
  if (Array.isArray(o)) {
    if (!(key instanceof Slice)) return void (o[place(key, o.length, 'list')] = v);
    const { list, at, step } = spread(key, o.length),
      values = [...(items(v) ?? raise('TypeError', `'${nameOfType(v)}' object isn't iterable`))];
    if (step === 1) return void o.splice(at, list.length, ...values);
    if (values.length !== list.length) raise('ValueError', 'the slice and the new values have different lengths');
    return list.forEach((i, k) => (o[i] = values[k]));
  }
  if (o instanceof Bytes && o.kind !== 'bytes') {
    if (!(key instanceof Slice)) return void (o.b[place(key, o.b.length, o.kind)] = intOf(v));
    const { list, at } = spread(key, o.b.length),
      b = bytesOf(v);
    if (list.length === b.length) return o.b.set(b, at);
    if (o.kind === 'memoryview') raise('ValueError', 'lhs and rhs should be compatible');
    o.b = Uint8Array.from([...o.b.slice(0, at), ...b, ...o.b.slice(at + list.length)]);
    return undefined;
  }
  return raise('TypeError', `'${nameOfType(o)}' object doesn't support item assignment`);
}
export function deleteItem(o, key) {
  if (o instanceof Dict) return o.delete(key) || raise('KeyError', key);
  if (!Array.isArray(o)) raise('TypeError', `'${nameOfType(o)}' object doesn't support item deletion`);
  if (key instanceof Slice) {
    const gone = new Set(spread(key, o.length).list);
    return void o.splice(0, o.length, ...o.filter((_, i) => !gone.has(i)));
  }
  return void o.splice(place(key, o.length, 'list'), 1);
}
export function contains(o, v) {
  if (typeof o === 'string')
    return typeof v === 'string' ? o.includes(v) : raise('TypeError', "'in <string>' requires string as left operand");
  if (o instanceof Dict || o instanceof Group) return o.has(v);
  if (o instanceof Range)
    return (
      isInt(v) &&
      (Number(v) - o.from) % o.step === 0 &&
      (Number(v) - o.from) / o.step >= 0 &&
      (Number(v) - o.from) / o.step < o.length
    );
  if (o instanceof Bytes && v instanceof Bytes)
    return String.fromCharCode(...o.b).includes(String.fromCharCode(...v.b));
  const list = items(o);
  return list ? Array.prototype.some.call(list, x => same(x, v)) : undefined;
}
