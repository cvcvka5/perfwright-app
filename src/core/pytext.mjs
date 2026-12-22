// Writes Python values as text: str, repr, format and the % operator.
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
  errors,
  getItem,
  isInt,
  isNumber,
  isRunning,
  nameOfType,
  numberOf,
  raise,
} from './pyvalues.mjs';

// the shortest number that reads back as the same one, as MicroPython and Python write it
export function floatText(x, single) {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x < 0 ? '-inf' : 'inf';
  if (!x) return Object.is(x, -0) ? '-0.0' : '0.0';
  let s = String(Math.abs(x));
  if (single)
    for (let digits = 1; digits <= 9; digits++) {
      s = String(Number(Math.abs(x).toPrecision(digits)));
      if (Math.fround(Number(s)) === Math.fround(Math.abs(x))) break;
    }
  const [mantissa, power] = Number(s).toExponential().split('e'),
    e = Number(power),
    digits = mantissa.replace('.', '');
  const text =
    e < -4 || e >= 16
      ? `${mantissa}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`
      : e < 0
        ? '0.' + '0'.repeat(-e - 1) + digits
        : digits.length <= e + 1
          ? digits.padEnd(e + 1, '0') + '.0'
          : digits.slice(0, e + 1) + '.' + digits.slice(e + 1);
  return (x < 0 ? '-' : '') + text;
}
const quoted = (s, bytes) => {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const c of s) {
    const n = c.codePointAt(0);
    if (c === quote || c === '\\') out += '\\' + c;
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (c === '\t') out += '\\t';
    else if (n < 32 || n === 127 || (bytes && n > 127)) out += '\\x' + n.toString(16).padStart(2, '0');
    else out += c;
  }
  return out + quote;
};
let places = 0x20004000;
const PLACES = new WeakMap();
// a made-up address, the same one every time
export const placeOf = o => {
  if (!PLACES.has(o)) PLACES.set(o, (places += 32));
  return PLACES.get(o);
};

function plain(vm, v) {
  if (typeof v === 'string') return quoted(v);
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (v === null) return 'None';
  if (v instanceof Float) return floatText(v.v, vm.single);
  if (v instanceof Bytes) {
    const body = quoted(String.fromCharCode(...v.b), true);
    return v.kind === 'bytes' ? 'b' + body : v.kind === 'bytearray' ? `bytearray(b${body})` : '<memoryview>';
  }
  if (v instanceof Range) return `range(${v.from}, ${v.to}${v.step === 1 ? '' : ', ' + v.step})`;
  if (v instanceof Class) return `<class '${v.name}'>`;
  if (v instanceof Module) return `<module '${v.name}'>`;
  if (v instanceof Bound) return '<bound_method>';
  if (typeof v === 'function') return `<function${v.title ? ' ' + v.title : ''}>`;
}
function* inside(vm, v, depth) {
  if (depth > 20) return '...';
  const each = function* (list) {
    const out = [];
    for (const x of list) out.push(plain(vm, x) ?? (yield* inside(vm, x, depth + 1)));
    return out;
  };
  if (Array.isArray(v)) return `[${(yield* each(v)).join(', ')}]`;
  if (v instanceof Tuple) {
    const list = yield* each(v.a);
    if (v.cls) return `${v.cls.name}(${list.map((x, i) => `${v.cls.fields[i]}=${x}`).join(', ')})`;
    return `(${list.join(', ')}${list.length === 1 ? ',' : ''})`;
  }
  if (v instanceof Dict) {
    const out = [];
    const pairs = [...v.map.values()];
    if (v.missing !== undefined) pairs.sort(([, a], [, b]) => b - a);
    for (const pair of pairs) out.push((yield* each(pair)).join(': '));
    return v.cls
      ? `${v.cls.name}(${v.usual ? reprOf(vm, v.usual) + ', ' : ''}{${out.join(', ')}})`
      : `{${out.join(', ')}}`;
  }
  if (v instanceof Group) {
    const list = `{${(yield* each(v.map.values())).join(', ')}}`;
    if (!v.map.size) return v.frozen ? 'frozenset()' : 'set()';
    return v.frozen ? `frozenset(${list})` : list;
  }
  if (v instanceof Slice) return `slice(${(yield* each([v.from, v.to, v.step])).join(', ')})`;
  if (v instanceof Instance) {
    for (const name of ['__repr__', '__str__'])
      if (v.cls.find(name)) {
        const s = vm.method(v, name);
        return isRunning(s) ? yield* s : s;
      }
    if (v.cls.is(errors.BaseException)) {
      const list = (yield* each(v.args)).join(', ');
      return `${v.cls.name}(${list}${vm.micro && v.args.length === 1 ? ',' : ''})`;
    }
    if (vm.micro && v.cls.builtIn) return `<${v.cls.name}>`;
    return vm.micro
      ? `<${v.cls.name} object at ${placeOf(v).toString(16)}>`
      : `<__main__.${v.cls.name} object at 0x${placeOf(v).toString(16)}>`;
  }
  const { name } = v;
  if (v.each && name) return `${name}(${yield* inside(vm, v.each(), depth + 1)})`;
  return v.type
    ? `<${nameOfType(v)} object${name ? ` '${name}'` : ''} at ${placeOf(v).toString(16)}>`
    : `<function ${name} at 0x${placeOf(v).toString(16)}>`;
}
const ERRNO = { 2: 'ENOENT', 5: 'EIO', 19: 'ENODEV', 22: 'EINVAL', 110: 'ETIMEDOUT' };
// repr(v) and str(v): text, or a generator that ends with it
export const reprOf = (vm, v) => plain(vm, v) ?? inside(vm, v, 0);
export function strOf(vm, v) {
  if (typeof v === 'string') return v;
  if (v instanceof Instance) {
    if (v.cls.find('__str__')) return vm.method(v, '__str__');
    if (v.cls.is(errors.BaseException) && !v.cls.find('__repr__')) {
      if (!v.args.length) return '';
      if (v.cls.is(errors.OSError) && isInt(v.args[0]) && (v.args[1] || ERRNO[v.args[0]]))
        return `[Errno ${v.args[0]}] ${v.args[1] ?? ERRNO[v.args[0]]}`;
      if (v.args.length === 1)
        return v.cls.is(errors.KeyError) && !vm.micro ? reprOf(vm, v.args[0]) : strOf(vm, v.args[0]);
      return reprOf(vm, new Tuple(v.args));
    }
  }
  return reprOf(vm, v);
}

// x with p digits after the point. A tie goes to the even digit, where toFixed rounds it up.
export function fixed(x, p) {
  const places = Math.min(100, p),
    text = x.toFixed(places),
    rest = places < 75 && x < 1e15 ? x.toFixed(places + 25).slice(-25) : '';
  if (!/^50*$/.test(rest) || !/[13579]$/.test(text)) return text;
  const lower = x.toFixed(places + 25).slice(0, -25);
  return lower.endsWith('.') ? lower.slice(0, -1) : lower;
}
const group = (s, sign) => s.replace(/^(\d+)/, digits => digits.replace(/\B(?=(\d{3})+$)/g, sign));
// digits of a float for the types e, f, g and %
function real(x, type, precision, alternate, single) {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'nan' : 'inf';
  const e = s => s.replace(/e([-+])(\d)$/, 'e$10$2');
  const p = precision ?? 6;
  switch (type) {
    case 'e':
    case 'E':
      return e(x.toExponential(Math.min(100, p)));
    case 'f':
    case 'F':
      return x < 1e21 ? fixed(x, p) : BigInt(x) + (p ? '.' + '0'.repeat(p) : '');
    case '%':
      return fixed(x * 100, p) + '%';
    case 'g':
    case 'G': {
      const digits = Math.max(1, p),
        power = x ? Number(x.toExponential(digits - 1).split('e')[1]) : 0;
      let s =
        power < -4 || power >= digits ? e(x.toExponential(digits - 1)) : x.toFixed(Math.max(0, digits - 1 - power));
      if (!alternate && s.includes('.')) s = s.replace(/\.?0+(?=e|$)/, '');
      return s;
    }
  }
  return floatText(x, single);
}
const SPEC = /^(?:(.)?([<>=^]))?([-+ ])?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?([bcdeEfFgGnosxX%])?$/su;
// what stands after the : in {x:>5}
export function format(vm, v, spec) {
  if (v instanceof Instance && v.cls.find('__format__')) return vm.method(v, '__format__', spec);
  if (!spec) return strOf(vm, v);
  const parts = SPEC.exec(spec);
  if (!parts) raise('ValueError', 'invalid format specifier');
  const [, , , signs = '-', alternate, zero, , comma, , type] = parts,
    width = Number(parts[6] || 0),
    precision = parts[8] === undefined ? undefined : Number(parts[8]);
  let align = parts[2],
    fill = parts[1] ?? ' ',
    sign = '',
    body;
  if (zero && !align) {
    align = '=';
    fill = '0';
  }
  if (isNumber(v) && !(typeof v === 'boolean' && !type)) {
    const whole = isInt(v) && !/[eEfFgG%]/.test(type || '');
    if (!whole) {
      if (type && !/[eEfFgG%n]/.test(type))
        raise('ValueError', `unknown format code '${type}' for object of type 'float'`);
      const x = numberOf(v);
      sign = x < 0 || Object.is(x, -0) ? '-' : '';
      body = real(Math.abs(x), type || (precision === undefined ? '' : 'g'), precision, alternate, vm.single);
      if (type && /[EFG]/.test(type)) body = body.toUpperCase();
    } else if (type === 'c') body = String.fromCodePoint(Number(v));
    else if (type === 's') raise('ValueError', "unknown format code 's' for object of type 'int'");
    else {
      const n = BigInt(v),
        base = { b: 2, o: 8, x: 16, X: 16 }[type] || 10;
      sign = n < 0n ? '-' : '';
      body = (n < 0n ? -n : n).toString(base);
      if (type === 'X') body = body.toUpperCase();
      if (alternate && base !== 10) sign += '0' + type;
    }
    if (comma) body = group(body, comma);
    if (!sign.startsWith('-') && signs !== '-') sign = signs + sign;
    align ||= '>';
  } else {
    if (type && type !== 's')
      raise('ValueError', `unknown format code '${type}' for object of type '${nameOfType(v)}'`);
    const s = strOf(vm, v);
    if (isRunning(s))
      return (function* () {
        return format(vm, yield* s, spec);
      })();
    body = precision === undefined ? s : [...s].slice(0, precision).join('');
    align ||= '<';
  }
  const room = Math.max(0, width - [...(sign + body)].length);
  if (align === '=') return sign + fill.repeat(room) + body;
  if (align === '^') return fill.repeat(room >> 1) + sign + body + fill.repeat(room - (room >> 1));
  return align === '<' ? sign + body + fill.repeat(room) : fill.repeat(room) + sign + body;
}

// "%d of %s" % values
export function* percent(vm, text, value) {
  const list = value instanceof Tuple ? value.a : [value];
  let at = 0,
    out = '',
    last = 0;
  const next = () => (at < list.length ? list[at++] : raise('TypeError', 'format string needs more arguments'));
  const field = /%(?:\((\w+)\))?([-+ #0]*)(\*|\d+)?(?:\.(\*|\d+))?([diouxXeEfFgGcrsa%])/g;
  for (let m; (m = field.exec(text)); last = field.lastIndex) {
    const [, key, flags, , , type] = m;
    out += text.slice(last, m.index);
    if (type === '%') {
      out += '%';
      continue;
    }
    const size = x => (x === '*' ? next() : x),
      width = size(m[3]) ?? '',
      precision = size(m[4]);
    let v = key ? getItem(value, key) : next();
    const left = flags.includes('-');
    if (/[rsa]/.test(type)) {
      const s = type === 's' ? strOf(vm, v) : reprOf(vm, v);
      v = isRunning(s) ? yield* s : s;
      out += format(vm, v, `${left ? '<' : '>'}${width}${precision === undefined ? '' : '.' + precision}s`);
      continue;
    }
    if (type === 'c') {
      out += typeof v === 'string' ? v : String.fromCodePoint(Number(v));
      continue;
    }
    if (!isNumber(v)) raise('TypeError', `can't convert ${nameOfType(v)} to int`);
    const whole = /[diuoxX]/.test(type);
    if (whole && v instanceof Float) v = Math.trunc(v.v);
    const sign = flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
    let digits = format(
      vm,
      v,
      `${sign}${flags.includes('#') ? '#' : ''}${!whole && precision !== undefined ? '.' + precision : ''}${/[iu]/.test(type) ? 'd' : type}`,
    );
    if (whole && precision !== undefined) digits = digits.replace(/\d+$/, d => d.padStart(Number(precision), '0'));
    if (left) digits = digits.padEnd(Number(width));
    else if (flags.includes('0'))
      digits = digits.replace(/^([-+ ]?)(.*)$/, (_, s, d) => s + d.padStart(Number(width) - s.length, '0'));
    out += digits.padStart(Number(width));
  }
  if (!(value instanceof Dict) && at < list.length) raise('TypeError', "format string didn't convert all arguments");
  return out + text.slice(last);
}
// "{} {name}".format(...)
export function* fillIn(vm, text, args, named) {
  let out = '',
    count = 0,
    i = 0;
  while (i < text.length) {
    const c = text[i];
    if ((c === '{' || c === '}') && text[i + 1] === c) {
      out += c;
      i += 2;
      continue;
    }
    if (c === '}') raise('ValueError', "single '}' encountered in format string");
    if (c !== '{') {
      out += c;
      i++;
      continue;
    }
    let depth = 1,
      j = i + 1;
    for (; j < text.length && depth; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
    if (depth) raise('ValueError', "single '{' encountered in format string");
    const m = /^([^!:.[]*)((?:\.\w+|\[[^\]]+\])*)(?:!([rs]))?(?::(.*))?$/s.exec(text.slice(i + 1, j - 1));
    if (!m) raise('ValueError', 'invalid format string');
    const [, field, path, how, given = ''] = m;
    let v = field === '' ? args[count++] : /^\d+$/.test(field) ? args[field] : named?.get(field);
    if (v === undefined)
      raise(/^\d*$/.test(field) ? 'IndexError' : 'KeyError', /^\d*$/.test(field) ? 'tuple index out of range' : field);
    for (const [, attr, index] of path.matchAll(/\.(\w+)|\[([^\]]+)\]/g)) {
      v = attr ? vm.attribute(v, attr) : getItem(v, /^\d+$/.test(index) ? Number(index) : index);
      if (isRunning(v)) v = yield* v;
    }
    const spec = given.replace(/\{(\w*)\}/g, (_, name) =>
      String(name === '' ? args[count++] : /^\d+$/.test(name) ? args[name] : named?.get(name)),
    );
    if (how) v = how === 'r' ? reprOf(vm, v) : strOf(vm, v);
    if (isRunning(v)) v = yield* v;
    v = format(vm, v, spec);
    out += isRunning(v) ? yield* v : v;
    i = j;
  }
  return out;
}
