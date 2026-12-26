// The functions and types every Python program has: print, len, range, the methods of str, list, dict and the like.
import { STOP } from './pycompile.mjs';
import { openFile } from './pyfiles.mjs';
import { Iterator } from './pyrun.mjs';
import {
  Bound,
  Bytes,
  Class,
  Dict,
  Float,
  Group,
  Instance,
  Module,
  Range,
  Slice,
  Tuple,
  Wrapped,
  bytesOf,
  errors,
  getItem,
  hash,
  intOf,
  isInt,
  isRunning,
  items,
  lengthOf,
  nameOfType,
  numberOf,
  operate,
  order,
  raise,
  raiseIn,
  roomFor,
  same,
  small,
  textOf,
  truthy,
  typeOf,
  types,
} from './pyvalues.mjs';
import { fillIn, fixed, format, placeOf, reprOf, strOf } from './pytext.mjs';

const bytes = list => new Bytes(Uint8Array.from(list));
const named = (more, key, usual) => (more?.has(key) ? more.get(key) : usual);
const settle = function* (v) {
  return isRunning(v) ? yield* v : v;
};

// ---- numbers from text ----
function wholeFrom(text, base) {
  const m = /^\s*([-+]?)(0[xX]|0[oO]|0[bB])?([0-9a-zA-Z_]+)\s*$/.exec(text),
    bases = { '0x': 16, '0o': 8, '0b': 2 };
  const wrong = () =>
    raiseIn(
      'ValueError',
      `invalid syntax for integer with base ${base || 10}`,
      `invalid literal for int() with base ${base ?? 10}: ${reprOf({}, text)}`,
    );
  if (!m) return wrong();
  let [, sign, mark, digits] = m,
    of = base;
  if (mark && (!base || base === bases[mark.toLowerCase()])) of = bases[mark.toLowerCase()];
  else if (mark) digits = mark + digits;
  of ||= 10;
  digits = digits.replaceAll('_', '');
  let n = 0n;
  for (const c of digits) {
    const d = parseInt(c, 36);
    if (Number.isNaN(d) || d >= of) return wrong();
    n = n * BigInt(of) + BigInt(d);
  }
  return small(sign === '-' ? -n : n);
}
const toInt = v => {
  if (typeof v === 'boolean') return +v;
  if (isInt(v)) return v;
  if (v instanceof Float) {
    if (!Number.isFinite(v.v))
      raise(
        Number.isNaN(v.v) ? 'ValueError' : 'OverflowError',
        `can't convert ${Number.isNaN(v.v) ? 'NaN' : 'inf'} to int`,
      );
    return small(BigInt(Math.trunc(v.v)));
  }
  if (typeof v === 'string') return wholeFrom(v, 10);
  if (v instanceof Bytes) return wholeFrom(String.fromCharCode(...v.b), 10);
  return raise('TypeError', `can't convert ${nameOfType(v)} to int`);
};
const makers = {
  int(vm, [v = 0, given], more) {
    const base = given ?? named(more, 'base');
    if (base !== undefined) return wholeFrom(textOf(v), intOf(base));
    return vm.has(v, '__int__') ? vm.method(v, '__int__') : toInt(v);
  },
  float(vm, [v = 0]) {
    if (typeof v === 'string') {
      const s = v.trim().replaceAll('_', '');
      if (/^[-+]?(inf|infinity)$/i.test(s)) return new Float(s[0] === '-' ? -Infinity : Infinity);
      if (/^[-+]?nan$/i.test(s)) return new Float(NaN);
      if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s))
        raiseIn('ValueError', 'invalid syntax for number', `could not convert string to float: ${reprOf({}, v)}`);
      return vm.float(Number(s));
    }
    return vm.has(v, '__float__') ? vm.method(v, '__float__') : vm.float(numberOf(v));
  },
  bool: (vm, [v = false]) => vm.test(v),
  str(vm, [v = '', encoding]) {
    if (encoding !== undefined && v instanceof Bytes) return decode(v);
    return strOf(vm, v);
  },
  *list(vm, [v = []]) {
    return [...(yield* vm.listOf(v))];
  },
  *tuple(vm, [v = []]) {
    return v instanceof Tuple ? v : new Tuple([...(yield* vm.listOf(v))]);
  },
  *set(vm, [v = []]) {
    return new Group(yield* vm.listOf(v));
  },
  *frozenset(vm, [v = []]) {
    return new Group(yield* vm.listOf(v), true);
  },
  *dict(vm, [from], more) {
    const out = new Dict(from instanceof Dict ? from.map.values() : []);
    if (from !== undefined && !(from instanceof Dict))
      for (const pair of yield* vm.listOf(from)) out.set(...(yield* vm.listOf(pair)));
    for (const [k, v] of more || []) out.set(k, v);
    return out;
  },
  *bytes(vm, [v = 0]) {
    if (isInt(v)) {
      if (v < 0) raise('ValueError', 'negative size');
      roomFor(Number(v), 1);
      return bytes(new Uint8Array(Number(v)));
    }
    if (typeof v === 'string' || v instanceof Bytes || v?.bytes) return bytes(bytesOf(v));
    return bytes(yield* vm.listOf(v));
  },
  *bytearray(vm, args) {
    return new Bytes((yield* makers.bytes(vm, args)).b, 'bytearray');
  },
  memoryview: (_, [v]) =>
    v instanceof Bytes && v.kind !== 'bytes' ? new Bytes(v.b, 'memoryview') : new Bytes(bytesOf(v), 'memoryview'),
  range(_, args) {
    const [from, to, step] =
      args.length === 1
        ? [0, intOf(args[0]), 1]
        : [intOf(args[0]), intOf(args[1]), args[2] === undefined ? 1 : intOf(args[2])];
    if (!step) raise('ValueError', 'zero step');
    return new Range(from, to, step);
  },
  slice: (_, args) =>
    args.length === 1 ? new Slice(null, args[0], null) : new Slice(args[0], args[1], args[2] ?? null),
  type: (_, [v]) => typeOf(v),
};

// ---- methods ----
const decode = v => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(v.b);
  } catch {
    return raise('UnicodeError');
  }
};
const find = (s, [part, from = 0, to], last) => {
  const n = s.length,
    a = Math.max(0, intOf(from) < 0 ? intOf(from) + n : intOf(from)),
    b = to === undefined || to === null ? n : Math.min(n, intOf(to) < 0 ? intOf(to) + n : intOf(to)),
    at = last ? s.slice(a, b).lastIndexOf(textOf(part)) : s.slice(a, b).indexOf(textOf(part));
  return at < 0 ? -1 : at + a;
};
const strip = (s, signs, left, right) => {
  const drop = signs === undefined || signs === null ? ' \t\n\r\x0b\x0c' : textOf(signs);
  let [a, b] = [0, s.length];
  while (left && a < b && drop.includes(s[a])) a++;
  while (right && b > a && drop.includes(s[b - 1])) b--;
  return s.slice(a, b);
};
const split = (s, [by = null, most = -1]) => {
  const max = intOf(most);
  if (by === null) {
    const out = [];
    let rest = s.replace(/^\s+/, '');
    while (rest) {
      const m = out.length === max ? null : /^(\S+)\s+/.exec(rest);
      out.push(m ? m[1] : max >= 0 && out.length === max ? rest : rest.trimEnd());
      rest = m ? rest.slice(m[0].length) : '';
    }
    return out;
  }
  if (!textOf(by)) raise('ValueError', 'empty separator');
  const parts = s.split(by);
  return max >= 0 && parts.length > max + 1 ? [...parts.slice(0, max), parts.slice(max).join(by)] : parts;
};
const every = test => s => s.length > 0 && test.test(s);
const starts = (s, [what, from = 0], end) =>
  (what instanceof Tuple ? what.a : [what]).some(x =>
    end ? s.endsWith(textOf(x)) : s.startsWith(textOf(x), intOf(from)),
  );
const pad = (s, width, sign = ' ', side) => {
  const room = Math.max(0, intOf(width) - s.length),
    left = side === 'left' ? 0 : side === 'right' ? room : room >> 1;
  return sign.repeat(left) + s + sign.repeat(room - left);
};
const text = {
  upper: s => s.toUpperCase(),
  lower: s => s.toLowerCase(),
  strip: (s, [signs]) => strip(s, signs, true, true),
  lstrip: (s, [signs]) => strip(s, signs, true, false),
  rstrip: (s, [signs]) => strip(s, signs, false, true),
  split: (s, args) => split(s, args),
  rsplit(s, [by = null, most = -1]) {
    if (intOf(most) < 0) return split(s, [by]);
    const back = x => [...x].reverse().join('');
    return split(back(s), [by === null ? null : back(by), most])
      .map(back)
      .reverse();
  },
  splitlines: s => (s ? s.replace(/\r?\n$/, '').split(/\r?\n/) : []),
  find: (s, args) => find(s, args),
  rfind: (s, args) => find(s, args, true),
  index: (s, args) => (find(s, args) < 0 ? raise('ValueError', 'substring not found') : find(s, args)),
  rindex: (s, args) => (find(s, args, true) < 0 ? raise('ValueError', 'substring not found') : find(s, args, true)),
  count: (s, [part]) => (part ? s.split(textOf(part)).length - 1 : s.length + 1),
  replace(s, [from, to, most = -1]) {
    const parts = s.split(textOf(from)),
      n = intOf(most);
    if (n < 0 || n >= parts.length - 1) return parts.join(textOf(to));
    return [...parts.slice(0, n), parts.slice(n).join(from)].join(to);
  },
  startswith: (s, args) => starts(s, args),
  endswith: (s, args) => starts(s, args, true),
  isdigit: every(/^\d+$/),
  isalpha: every(/^\p{L}+$/u),
  isspace: every(/^\s+$/),
  isupper: s => s !== s.toLowerCase() && s === s.toUpperCase(),
  islower: s => s !== s.toUpperCase() && s === s.toLowerCase(),
  center: (s, [width, sign]) => pad(s, width, sign),
  partition(s, [by]) {
    const at = s.indexOf(textOf(by));
    return new Tuple(at < 0 ? [s, '', ''] : [s.slice(0, at), by, s.slice(at + by.length)]);
  },
  rpartition(s, [by]) {
    const at = s.lastIndexOf(textOf(by));
    return new Tuple(at < 0 ? ['', '', s] : [s.slice(0, at), by, s.slice(at + by.length)]);
  },
};
// what str of a full-size Python has and MicroPython has not
const MORE_TEXT = {
  capitalize: s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(),
  title: s => s.toLowerCase().replace(/\p{L}+/gu, w => w[0].toUpperCase() + w.slice(1)),
  ljust: (s, [width, sign]) => pad(s, width, sign, 'left'),
  rjust: (s, [width, sign]) => pad(s, width, sign, 'right'),
  zfill: (s, [width]) =>
    /^[-+]/.test(s) ? s[0] + pad(s.slice(1), intOf(width) - 1, '0', 'right') : pad(s, width, '0', 'right'),
  isalnum: every(/^[\p{L}\d]+$/u),
  isnumeric: every(/^\d+$/),
  isdecimal: every(/^\d+$/),
  isidentifier: every(/^[\p{L}_][\p{L}\d_]*$/u),
  isprintable: s => !/[\x00-\x1f\x7f]/.test(s),
  casefold: s => s.toLowerCase(),
  swapcase: s => [...s].map(c => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(''),
  removeprefix: (s, [part]) => (s.startsWith(part) ? s.slice(part.length) : s),
  removesuffix: (s, [part]) => (part && s.endsWith(part) ? s.slice(0, -part.length) : s),
  expandtabs: (s, [size = 8]) =>
    s.replace(/([^\t\n]*)\t/g, (_, before) => before + ' '.repeat(size - (before.length % size))),
};
const asBytes = f => (v, args) => {
  const plain = b => (b instanceof Bytes ? String.fromCharCode(...b.b) : b),
    r = f(plain(v), args.map(plain)),
    wrap = s =>
      typeof s === 'string'
        ? new Bytes(
            Uint8Array.from(s, c => c.charCodeAt(0)),
            v.kind,
          )
        : s;
  return Array.isArray(r) ? r.map(wrap) : r instanceof Tuple ? new Tuple(r.a.map(wrap)) : wrap(r);
};
const place = (list, i) => Math.max(0, Math.min(list.length, intOf(i) < 0 ? intOf(i) + list.length : intOf(i)));
// sorts with key= and reverse=, without mixing up equal ones
function* sorted(vm, list, more) {
  const key = named(more, 'key', null),
    down = truthy(named(more, 'reverse', false)),
    rows = [];
  for (const v of list) rows.push([key === null ? v : yield* settle(vm.call(key, [v])), v]);
  vm.cycles += rows.length * 60;
  if (rows.some(([k]) => k instanceof Instance)) {
    // classes of the program say themselves which is smaller
    for (let i = 1; i < rows.length; i++)
      for (let j = i; j && truthy(yield* settle(vm.compare('<', rows[j][0], rows[j - 1][0]))); j--)
        [rows[j], rows[j - 1]] = [rows[j - 1], rows[j]];
    if (down) rows.reverse();
  } else
    rows.sort(([a], [b]) => {
      const n = order(a, b);
      if (n === undefined) vm.compare('<', a, b); // says why not
      return down ? -n : n;
    });
  return rows.map(([, v]) => v);
}
// where v stands in a list, or -1
function* placed(vm, list, v, from = 0) {
  return vm.compares(list, v) ? yield* vm.placeOf(list, v, from) : list.findIndex((x, i) => i >= from && same(x, v));
}
const METHODS = {
  str: {
    ...Object.fromEntries(Object.entries(text).map(([name, f]) => [name, (_, [s, ...args]) => f(s, args)])),
    encode: (_, [s]) => bytes(new TextEncoder().encode(s)),
    *format(vm, [s, ...args], more) {
      return yield* fillIn(vm, s, args, more);
    },
    *join(vm, [s, list]) {
      const parts = yield* vm.listOf(list);
      for (const part of parts)
        if (typeof part !== 'string')
          raise('TypeError', 'join expects a list of str/bytes objects consistent with self object');
      const out = parts.join(s);
      roomFor(out.length, 1);
      return out;
    },
  },
  int: {
    to_bytes(vm, [v, length, order], more) {
      const n = intOf(length ?? named(more, 'length', 1)),
        little = (order ?? named(more, 'byteorder', 'big')) === 'little',
        out = Array.from({ length: n }, (_, i) => Number((BigInt(v) >> BigInt(8 * i)) & 255n));
      return bytes(little ? out : out.reverse());
    },
    bit_length: (_, [v]) => (Number(v) ? BigInt(v < 0 ? -v : v).toString(2).length : 0),
  },
  list: {
    append(_, [list, v]) {
      if (!(list.length & 1023)) roomFor(list.length);
      list.push(v);
      return null;
    },
    *extend(vm, [list, from]) {
      yield* vm.extend(list, from);
      return null;
    },
    pop(_, [list, i = -1]) {
      if (!list.length) raise('IndexError', 'pop from empty list');
      const v = getItem(list, i);
      list.splice(i < 0 ? Number(i) + list.length : Number(i), 1);
      return v;
    },
    insert: (_, [list, i, v]) => (list.splice(place(list, i), 0, v), null),
    *remove(vm, [list, v]) {
      const at = yield* placed(vm, list, v);
      if (at < 0) raiseIn('ValueError', 'object not in sequence', 'list.remove(x): x not in list');
      list.splice(at, 1);
      return null;
    },
    clear: (_, [list]) => ((list.length = 0), null),
    copy: (_, [list]) => [...list],
    reverse: (_, [list]) => (list.reverse(), null),
    *sort(vm, [list], more) {
      const now = yield* sorted(vm, list, more);
      list.splice(0, list.length, ...now);
      return null;
    },
  },
  dict: {
    keys: (_, [d]) => view(d, () => items(d), 'keys'),
    values: (_, [d]) => view(d, () => [...d.map.values()].map(([, v]) => v), 'values'),
    items: (_, [d]) => view(d, () => [...d.map.values()].map(pair => new Tuple([...pair])), 'items'),
    get: (_, [d, k, usual = null]) => (d.has(k) ? d.get(k) : usual),
    pop(_, [d, k, usual]) {
      const v = d.has(k) ? d.get(k) : usual;
      if (v === undefined) raise('KeyError', k);
      d.delete(k);
      return v;
    },
    popitem(_, [d]) {
      const last = [...d.map.entries()].at(-1);
      if (!last) raise('KeyError', 'popitem(): dictionary is empty');
      d.map.delete(last[0]);
      return new Tuple(last[1]);
    },
    setdefault(_, [d, k, usual = null]) {
      if (!d.has(k)) d.set(k, usual);
      return d.get(k);
    },
    *update(vm, [d, from], more) {
      for (const [k, v] of (yield* makers.dict(vm, [from], more)).map.values()) d.set(k, v);
      return null;
    },
    clear: (_, [d]) => (d.map.clear(), null),
    copy: (_, [d]) => new Dict(d.map.values()),
  },
  set: {
    add: (_, [s, v]) => (s.add(v), null),
    remove: (_, [s, v]) => (s.delete(v) ? null : raise('KeyError', v)),
    discard: (_, [s, v]) => (s.delete(v), null),
    clear: (_, [s]) => (s.map.clear(), null),
    copy: (_, [s]) => new Group(items(s)),
    pop(_, [s]) {
      if (!s.map.size) raise('KeyError', 'pop from an empty set');
      const [k, v] = s.map.entries().next().value;
      s.map.delete(k);
      return v;
    },
    *update(vm, [s, from]) {
      for (const v of yield* vm.listOf(from)) s.add(v);
      return null;
    },
    ...Object.fromEntries(
      [
        ['union', '|'],
        ['intersection', '&'],
        ['difference', '-'],
        ['symmetric_difference', '^'],
      ].map(([name, op]) => [
        name,
        function* (vm, [s, from]) {
          return operate(op, s, new Group(yield* vm.listOf(from)));
        },
      ]),
    ),
    *issubset(vm, [s, from]) {
      const other = new Group(yield* vm.listOf(from));
      return items(s).every(v => other.has(v));
    },
    *issuperset(vm, [s, from]) {
      return [...(yield* vm.listOf(from))].every(v => s.has(v));
    },
    *isdisjoint(vm, [s, from]) {
      return ![...(yield* vm.listOf(from))].some(v => s.has(v));
    },
  },
  generator: {
    __next__: (vm, [g]) => ended(vm, g, g.next(null)),
    __iter__: (_, [g]) => g,
    send: (vm, [g, v]) => ended(vm, g, g.next(v)),
    throw: (vm, [g, e]) => ended(vm, g, thrown(vm, g, e)),
    *close(vm, [g]) {
      if (!g.step || g.done) return null;
      try {
        yield* thrown(vm, g, errors.GeneratorExit);
      } catch (e) {
        const { value } = vm.caught(e);
        if (![errors.GeneratorExit, errors.StopIteration].some(c => value.cls.is(c))) throw e;
      }
      g.done = true;
      return null;
    },
  },
};
METHODS.frozenset = METHODS.set;
METHODS.tuple = {};
for (const kind of ['list', 'tuple']) {
  const list = v => (Array.isArray(v) ? v : v.a);
  METHODS[kind].count = function* (vm, [l, v]) {
    let n = 0;
    for (let at = -1; (at = yield* placed(vm, list(l), v, at + 1)) >= 0;) n++;
    return n;
  };
  METHODS[kind].index = function* (vm, [l, v, from = 0]) {
    const at = yield* placed(vm, list(l), v, from);
    if (at < 0)
      raiseIn(
        'ValueError',
        'object not in sequence',
        kind === 'list' ? `${yield* settle(reprOf(vm, v))} is not in list` : 'tuple.index(x): x not in tuple',
      );
    return at;
  };
}
const forBytes = Object.fromEntries(
  Object.entries(text).map(([name, f]) => [name, (_, [v, ...args]) => asBytes(f)(v, args)]),
);
METHODS.bytes = {
  ...forBytes,
  decode: (_, [v]) => decode(v),
  *join(vm, [v, list]) {
    const out = [];
    for (const [i, part] of [...(yield* vm.listOf(list))].entries()) out.push(...(i ? v.b : []), ...bytesOf(part));
    return bytes(out);
  },
  hex: (_, [v, by = '']) => Array.from(v.b, n => n.toString(16).padStart(2, '0')).join(by),
};
METHODS.bytearray = {
  ...METHODS.bytes,
  append: (_, [v, n]) => ((v.b = Uint8Array.from([...v.b, intOf(n)])), null),
  extend: (_, [v, more]) => ((v.b = Uint8Array.from([...v.b, ...bytesOf(more)])), null),
};
METHODS.memoryview = { hex: METHODS.bytes.hex, tobytes: (_, [v]) => bytes(v.b), tolist: (_, [v]) => [...v.b] };
function* thrown(vm, g, e) {
  const value = e instanceof Class ? yield* settle(vm.call(e, [])) : e;
  try {
    raise('RuntimeError');
  } catch (carrier) {
    carrier.value = value;
    return yield* g.step('throw', carrier);
  }
}
// a generator that came to its end hands over what it returned
const over = ({ value = null }) => raise('StopIteration', ...(value === null ? [] : [value]));
function* ended(vm, g, x) {
  const v = isRunning(x) ? yield* x : x;
  return v === STOP ? over(g) : v;
}
// what d.keys() and the like answer: it follows the dictionary
const view = (d, list, name) => ({
  type: types.generator,
  name: `dict_${name}`,
  each: list,
  get size() {
    return d.map.size;
  },
});

// ---- functions ----
const least = (name, want) =>
  function* (vm, args, more) {
    const list = args.length === 1 ? yield* vm.listOf(args[0]) : args,
      key = named(more, 'key', null);
    let best,
      score,
      any = false;
    for (const v of list) {
      const s = key === null ? v : yield* settle(vm.call(key, [v]));
      if (!any || truthy(yield* settle(vm.compare(want, s, score)))) [best, score, any] = [v, s, true];
    }
    if (any) return best;
    return more?.has('default') ? more.get('default') : raise('ValueError', `${name}() arg is an empty sequence`);
  };
const lazy = (vm, name, step) => new Iterator(step, name);
const FUNCTIONS = {
  *print(vm, args, more) {
    const out = [];
    for (const v of args) out.push(yield* settle(strOf(vm, v)));
    const text = out.join(named(more, 'sep', ' ') ?? ' ') + (named(more, 'end', '\n') ?? '\n'),
      file = named(more, 'file', null);
    if (file === null) vm.print(text);
    else yield* settle(vm.method(file, 'write', text));
    return null;
  },
  len(vm, [v]) {
    if (vm.has(v, '__len__')) return vm.method(v, '__len__');
    return lengthOf(v) ?? v?.size ?? raise('TypeError', `object of type '${nameOfType(v)}' has no len()`);
  },
  abs: (vm, [v]) =>
    v instanceof Float
      ? new Float(Math.abs(v.v))
      : isInt(v)
        ? v < 0
          ? operate('-', 0, v)
          : typeof v === 'boolean'
            ? +v
            : v
        : vm.method(v, '__abs__'),
  min: least('min', '<'),
  max: least('max', '>'),
  *sum(vm, [list, start = 0]) {
    let s = start;
    for (const v of yield* vm.listOf(list)) s = yield* settle(vm.binary('+', s, v));
    return s;
  },
  *sorted(vm, [list], more) {
    return yield* sorted(vm, [...(yield* vm.listOf(list))], more);
  },
  *any(vm, [list]) {
    for (const v of yield* vm.listOf(list)) if (yield* settle(vm.test(v))) return true;
    return false;
  },
  *all(vm, [list]) {
    for (const v of yield* vm.listOf(list)) if (!(yield* settle(vm.test(v)))) return false;
    return true;
  },
  *enumerate(vm, [list, start], more) {
    const from = yield* vm.iterator(list);
    let i = intOf(start ?? named(more, 'start', 0));
    return lazy(vm, 'enumerate', function* () {
      const v = yield* settle(from.next(null));
      return v === STOP ? STOP : new Tuple([i++, v]);
    });
  },
  *zip(vm, lists) {
    const from = [];
    for (const list of lists) from.push(yield* vm.iterator(list));
    return lazy(vm, 'zip', function* () {
      const out = [];
      for (const it of from) {
        const v = yield* settle(it.next(null));
        if (v === STOP) return STOP;
        out.push(v);
      }
      return out.length ? new Tuple(out) : STOP;
    });
  },
  *map(vm, [fn, ...lists]) {
    const from = [];
    for (const list of lists) from.push(yield* vm.iterator(list));
    return lazy(vm, 'map', function* () {
      const args = [];
      for (const it of from) {
        const v = yield* settle(it.next(null));
        if (v === STOP) return STOP;
        args.push(v);
      }
      return yield* settle(vm.call(fn, args));
    });
  },
  *filter(vm, [fn, list]) {
    const from = yield* vm.iterator(list);
    return lazy(vm, 'filter', function* () {
      for (;;) {
        const v = yield* settle(from.next(null));
        if (v === STOP) return STOP;
        if (yield* settle(vm.test(fn === null ? v : yield* settle(vm.call(fn, [v]))))) return v;
      }
    });
  },
  *reversed(vm, [list]) {
    const back = [...(yield* vm.listOf(list))].reverse();
    return yield* vm.iterator(back);
  },
  *iter(vm, [v]) {
    return vm.has(v, '__iter__') ? yield* settle(vm.method(v, '__iter__')) : yield* vm.iterator(v);
  },
  *next(vm, [it, usual]) {
    const from = yield* vm.iterator(it),
      v = yield* settle(from.next(null));
    if (v !== STOP) return v;
    return usual === undefined ? over(from) : usual;
  },
  repr: (vm, [v]) => reprOf(vm, v),
  format: (vm, [v, spec = '']) => format(vm, v, spec),
  chr: (_, [n]) => String.fromCodePoint(intOf(n)),
  ord(_, [s]) {
    if (s instanceof Bytes && s.b.length === 1) return s.b[0];
    const signs = [...textOf(s)];
    return signs.length === 1
      ? signs[0].codePointAt(0)
      : raise('TypeError', `ord() expected a character, but string of length ${signs.length} found`);
  },
  hex: (vm, [n]) => format(vm, n, '#x'),
  bin: (vm, [n]) => format(vm, n, '#b'),
  oct: (vm, [n]) => format(vm, n, '#o'),
  round(vm, [v, digits]) {
    if (vm.has(v, '__round__')) return vm.method(v, '__round__', ...(digits === undefined ? [] : [digits]));
    if (isInt(v)) {
      if (vm.micro || digits === undefined || digits === null || digits >= 0) return v;
      const unit = 10n ** BigInt(-digits),
        n = BigInt(v),
        rest = ((n % unit) + unit) % unit,
        low = n - rest;
      return small(rest * 2n > unit || (rest * 2n === unit && (low / unit) % 2n) ? low + unit : low);
    }
    const x = numberOf(v),
      even = y => (Math.abs(y % 1) === 0.5 ? 2 * Math.round(y / 2) : Math.round(y));
    if (digits === undefined || digits === null) return small(BigInt(even(x)));
    const n = intOf(digits);
    if (vm.single) return vm.float(even(vm.round(x * 10 ** n)) / 10 ** n);
    return new Float(n >= 0 ? Math.sign(x) * Number(fixed(Math.abs(x), n)) : even(x * 10 ** n) / 10 ** n);
  },
  pow(vm, [a, b, m]) {
    if (m === undefined) return vm.binary('**', a, b);
    let [x, n, r] = [BigInt(a) % BigInt(m), BigInt(b), 1n];
    for (; n > 0n; n >>= 1n) {
      if (n & 1n) r = (r * x) % BigInt(m);
      x = (x * x) % BigInt(m);
    }
    return small(r);
  },
  divmod: (vm, [a, b]) => new Tuple([vm.binary('//', a, b), vm.binary('%', a, b)]),
  isinstance: (_, [v, cls]) =>
    (cls instanceof Tuple ? cls.a : [cls]).some(
      c => typeOf(v).is(c) || c === types.object || (c === types.int && typeof v === 'boolean'),
    ),
  issubclass: (_, [a, cls]) => (cls instanceof Tuple ? cls.a : [cls]).some(c => a.is(c) || c === types.object),
  hasattr(vm, [o, name]) {
    try {
      const v = vm.look(o, name);
      return isRunning(v)
        ? vm.later(
            vm.quiet(() => v, errors.AttributeError),
            x => x !== STOP,
          )
        : v !== undefined;
    } catch {
      return false;
    }
  },
  *getattr(vm, [o, name, usual]) {
    const v = vm.look(o, name);
    if (v === undefined) return usual === undefined ? raise('AttributeError', vm.lacks(o, name)) : usual;
    return yield* settle(v);
  },
  *setattr(vm, [o, name, v]) {
    yield* settle(vm.setAttribute(o, name, v));
    return null;
  },
  callable: (_, [v]) =>
    typeof v === 'function' ||
    v instanceof Class ||
    v instanceof Bound ||
    v?.code !== undefined ||
    (v instanceof Instance && !!v.cls.find('__call__')),
  id: (_, [v]) => (typeof v === 'object' && v ? placeOf(v) : typeof v === 'number' ? v * 2 + 1 : 0),
  hash(vm, [v]) {
    if (vm.has(v, '__hash__')) return vm.method(v, '__hash__');
    const h = hash(v);
    if (typeof h === 'number') return h;
    if (typeof h === 'object') return placeOf(h);
    return [...String(h)].reduce((n, c) => (Math.imul(n, 33) ^ c.charCodeAt(0)) >>> 0, 5381) & 0xffff;
  },
  *dir(vm, [v]) {
    const names =
      v instanceof Module
        ? v.dict.keys()
        : [...typeOf(v).line.flatMap(c => [...c.dict.keys()]), ...(v?.attrs?.keys() || [])];
    return [...new Set(names)].sort();
  },
  globals: vm => new Dict([...vm.globals]),
  locals: vm => new Dict([...(vm.frames.at(-1)?.vars || vm.globals)]),
  property: (_, [get, set, gone]) => new Wrapped('property', get, set, gone),
  staticmethod: (_, [fn]) => new Wrapped('static', fn),
  classmethod: (_, [fn]) => new Wrapped('class', fn),
  *input(vm, [ask = '']) {
    vm.print(yield* settle(strOf(vm, ask)));
    return yield* vm.readLine();
  },
  exec: () => raise('NotImplementedError', 'exec() is not available in the simulator'),
  eval: () => raise('NotImplementedError', 'eval() is not available in the simulator'),
  open: (vm, args, more) => openFile(vm, args, more),
  vars: (vm, [v]) => (v === undefined ? FUNCTIONS.locals(vm) : vm.attribute(v, '__dict__')),
};
for (const [name, methods] of Object.entries(METHODS))
  for (const [key, fn] of Object.entries(methods)) types[name].dict.set(key, fn);
for (const [name, make] of Object.entries(makers)) types[name].make = make;
types.object.dict
  .set('__setattr__', (_, [o, name, v]) => (o.attrs.set(name, v), null))
  .set('__new__', new Wrapped('static', (_, [cls]) => new Instance(cls)));
types.dict.dict.set(
  'fromkeys',
  new Wrapped('static', function* (vm, [keys, v = null]) {
    return new Dict([...(yield* vm.listOf(keys))].map(k => [k, v]));
  }),
);
types.bytes.dict.set(
  'fromhex',
  new Wrapped('static', (_, [s]) => bytes((s.replace(/\s/g, '').match(/../g) || []).map(x => parseInt(x, 16)))),
);
types.float.dict.set('is_integer', (_, [v]) => Number.isInteger(v.v));
types.int.dict.set(
  'from_bytes',
  new Wrapped('static', (_, [v, order = 'big'], more) => {
    const list = [...bytesOf(v)],
      signed = truthy(named(more, 'signed', false));
    if (order === 'little') list.reverse();
    const n = list.reduce((sum, b) => sum * 256n + BigInt(b), 0n);
    return small(signed && list[0] > 127 ? n - (1n << BigInt(8 * list.length)) : n);
  }),
);

// everything a program of `vm` finds without an import
export function builtinsFor(vm) {
  const shown = [
    'int',
    'float',
    'bool',
    'str',
    'bytes',
    'bytearray',
    'memoryview',
    'list',
    'tuple',
    'dict',
    'set',
    'frozenset',
    'range',
    'slice',
    'type',
    'object',
  ];
  if (!vm.micro)
    for (const [name, f] of Object.entries(MORE_TEXT)) types.str.dict.set(name, (_, [s, ...args]) => f(s, args));
  else for (const name of Object.keys(MORE_TEXT)) types.str.dict.delete(name);
  const leave = () => {
    throw vm.raised('SystemExit');
  };
  return new Map([
    ...(vm.micro
      ? []
      : [
          ['exit', leave],
          ['quit', leave],
        ]),
    ...shown.map(name => [name, types[name]]),
    ...Object.entries(errors),
    ...Object.entries(FUNCTIONS)
      .filter(([name]) => !vm.micro || name !== 'vars')
      .map(([name, fn]) => [name, Object.assign(fn, { title: name })]),
    ['NotImplemented', null],
    ['Ellipsis', null],
    ['__name__', '__main__'],
  ]);
}
