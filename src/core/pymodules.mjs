// The modules of Python that have nothing to do with the board: math, random, time, json, struct, collections and so on.
import { STOP } from './pycompile.mjs';
import {
  Bytes,
  Class,
  DUNDER,
  Dict,
  Float,
  Instance,
  Tuple,
  bytesOf,
  errors,
  getItem,
  intOf,
  isInt,
  isNumber,
  isRunning,
  items,
  nameOfType,
  numberOf,
  raise,
  same,
  setItem,
  small,
  textOf,
  types,
  Wrapped,
} from './pyvalues.mjs';
import { reprOf } from './pytext.mjs';

export const settle = function* (v) {
  return isRunning(v) ? yield* v : v;
};
// the arguments of a call in the order of `names`, given by place or by name
export function take(args, named, names, usual = {}) {
  for (const key of named?.keys() || [])
    if (!names.includes(key)) raise('TypeError', `unexpected keyword argument '${key}'`);
  if (args.length > names.length)
    raise('TypeError', `function expected at most ${names.length} arguments, got ${args.length}`);
  return names.map((name, i) => args[i] ?? named?.get(name) ?? usual[name] ?? null);
}
// a class with functions in JavaScript; they get the object as first argument
export const native = (name, methods, bases = []) =>
  Object.assign(new Class(name, bases, new Map(Object.entries(methods))), { builtIn: true });

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const choose = (n, k, ordered) => {
  let [r, by] = [1n, 1n];
  if (k > n) return 0n;
  for (let i = 0n; i < k; i++) [r, by] = [r * (n - i), by * (i + 1n)];
  return ordered ? r : r / by;
};
const math = vm => {
  const f = work => (_, args) => {
    const r = work(...args.map(numberOf));
    if (Number.isNaN(r) && !args.some(v => Number.isNaN(numberOf(v)))) raise('ValueError', 'math domain error');
    return vm.float(r);
  };
  const whole =
    work =>
    (_, [v]) =>
      small(BigInt(work(numberOf(v))));
  const list = {};
  for (const name of [
    'sqrt',
    'exp',
    'expm1',
    'log2',
    'log10',
    'sin',
    'cos',
    'tan',
    'asin',
    'acos',
    'atan',
    'atan2',
    'sinh',
    'cosh',
    'tanh',
    'asinh',
    'acosh',
    'atanh',
  ])
    list[name] = f(Math[name]);
  return {
    ...list,
    pi: vm.float(Math.PI),
    e: vm.float(Math.E),
    tau: vm.float(2 * Math.PI),
    inf: new Float(Infinity),
    nan: new Float(NaN),
    log: (_, [v, base]) =>
      numberOf(v) <= 0
        ? raise('ValueError', 'math domain error')
        : vm.float(Math.log(numberOf(v)) / (base === undefined ? 1 : Math.log(numberOf(base)))),
    pow: f((a, b) => a ** b),
    fabs: f(Math.abs),
    fmod: f((a, b) => a % b),
    copysign: f((a, b) => (b < 0 || Object.is(b, -0) ? -Math.abs(a) : Math.abs(a))),
    radians: f(x => (x * Math.PI) / 180),
    degrees: f(x => (x * 180) / Math.PI),
    floor: whole(Math.floor),
    ceil: whole(Math.ceil),
    trunc: whole(Math.trunc),
    modf: (_, [v]) => new Tuple([vm.float(numberOf(v) % 1), vm.float(Math.trunc(numberOf(v)))]),
    isnan: (_, [v]) => Number.isNaN(numberOf(v)),
    isinf: (_, [v]) => Math.abs(numberOf(v)) === Infinity,
    isfinite: (_, [v]) => Number.isFinite(numberOf(v)),
    isclose(_, args, named) {
      const [a, b, rel, abs] = take(args, named, ['a', 'b', 'rel_tol', 'abs_tol'], {
        rel_tol: new Float(1e-9),
        abs_tol: 0,
      }).map(numberOf);
      return a === b || Math.abs(a - b) <= Math.max(rel * Math.max(Math.abs(a), Math.abs(b)), abs);
    },
    factorial(_, [n]) {
      let r = 1n;
      for (let i = 2n; i <= BigInt(n); i++) r *= i;
      return small(r);
    },
    ...(vm.micro
      ? {}
      : {
          hypot: f(Math.hypot),
          cbrt: f(Math.cbrt),
          log1p: f(Math.log1p),
          exp2: f(x => 2 ** x),
          comb: (_, [n, k]) => small(choose(BigInt(n), BigInt(k))),
          perm: (_, [n, k = n]) => small(choose(BigInt(n), BigInt(k), true)),
          isqrt: (_, [n]) => {
            let r = BigInt(Math.floor(Math.sqrt(Number(n))));
            while (r * r > BigInt(n)) r--;
            while ((r + 1n) * (r + 1n) <= BigInt(n)) r++;
            return small(r);
          },
          *prod(_, [list, start = 1]) {
            let v = start;
            for (const x of yield* vm.listOf(list)) v = vm.binary('*', v, x);
            return v;
          },
          // adds the small parts that a plain sum loses
          *fsum(_, [list]) {
            const parts = [];
            for (let x of (yield* vm.listOf(list)).map(numberOf)) {
              let n = 0;
              for (let y of parts) {
                if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x];
                const sum = x + y,
                  lost = y - (sum - x);
                if (lost) parts[n++] = lost;
                x = sum;
              }
              parts.splice(n, parts.length, x);
            }
            return vm.float(parts.reduceRight((a, b) => a + b, 0));
          },
          lcm: (_, list) => list.map(Number).reduce((a, b) => Math.abs(a * b) / (gcd(a, b) || 1), 1),
          dist: (_, [a, b]) => vm.float(Math.hypot(...a.a.map((x, i) => numberOf(x) - numberOf(b.a[i])))),
          gcd: (_, list) => list.map(Number).reduce(gcd, 0),
        }),
  };
};

const random = vm => {
  // xorshift, so a seed gives the same numbers every time
  let state = (vm.now() ^ 0x9e3779b9) >>> 0 || 1;
  const bits = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>>= 0);
  };
  const share = () => bits() / 2 ** 32,
    below = n => (n > 0 ? Math.floor(share() * n) : raise('ValueError')),
    pick = list => getItem(list, below([...(Array.isArray(list) ? list : (list.a ?? list.b ?? list))].length));
  const range = (_, [a, b, step = 1]) => {
    const [from, to] = b === undefined ? [0, intOf(a)] : [intOf(a), intOf(b)],
      by = intOf(step);
    return from + by * below(Math.ceil((to - from) / by));
  };
  const shuffle = list => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = below(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  return {
    random: () => vm.float(share()),
    uniform: (_, [a, b]) => vm.float(numberOf(a) + share() * (numberOf(b) - numberOf(a))),
    randint: (_, [a, b]) => intOf(a) + below(intOf(b) - intOf(a) + 1),
    randrange: range,
    getrandbits: (_, [n]) =>
      intOf(n) > 32 ? raise('ValueError', 'bits must be 32 or less') : Math.floor(share() * 2 ** intOf(n)),
    choice: (_, [list]) => (list.length === 0 || list.a?.length === 0 ? raise('IndexError') : pick(list)),
    seed: (_, [n = null]) => (
      (state = (n === null ? vm.now() : Math.imul(intOf(n), 2654435761) ^ 0x5bd1e995) >>> 0 || 1),
      null
    ),
    ...(vm.micro
      ? {}
      : {
          shuffle: (_, [list]) => (shuffle(list), null),
          sample: (_, [list, n]) => shuffle([...(list.a ?? list)]).slice(0, intOf(n)),
          *choices(_, args, named) {
            const [list, weights, , k] = take(args, named, ['population', 'weights', 'cum_weights', 'k'], { k: 1 }),
              shares = weights && [...(yield* vm.listOf(weights))].map(numberOf),
              all = shares?.reduce((a, b) => a + b, 0);
            return Array.from({ length: intOf(k) }, () => {
              if (!shares) return pick(list);
              let left = share() * all;
              return getItem(
                list,
                shares.findIndex(w => (left -= w) < 0),
              );
            });
          },
          gauss: (_, args, named) => {
            const [mu, sigma] = take(args, named, ['mu', 'sigma'], { mu: 0, sigma: 1 }).map(numberOf);
            return vm.float(mu + sigma * Math.sqrt(-2 * Math.log(1 - share())) * Math.cos(2 * Math.PI * share()));
          },
        }),
  };
};

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
const STRUCT_TIME = Object.assign(
  new Class('time.struct_time', [types.tuple], new Map(), (_, [list]) =>
    Object.assign(new Tuple([...items(list)]), { cls: STRUCT_TIME }),
  ),
  {
    fields: ['year', 'mon', 'mday', 'hour', 'min', 'sec', 'wday', 'yday', 'isdst'].map(name => 'tm_' + name),
  },
);
const time = vm => {
  const us = () => Math.floor(vm.cycles / 16),
    wrap = n => ((n % 2 ** 30) + 2 ** 30) % 2 ** 30,
    wait = n => {
      vm.hold({ at: vm.cycles + Math.max(0, n) * 16 });
      return null;
    };
  const parts = args => {
    const at = args[0] === undefined || args[0] === null ? vm.now() + us() / 1000 : numberOf(args[0]) * 1000,
      d = new Date(at),
      year = d.getUTCFullYear(),
      day = Math.floor((Date.UTC(year, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(year, 0, 1)) / 864e5) + 1;
    const list = [
      year,
      d.getUTCMonth() + 1,
      d.getUTCDate(),
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      (d.getUTCDay() + 6) % 7,
      day,
    ];
    return vm.micro ? new Tuple(list) : Object.assign(new Tuple([...list, 0]), { cls: STRUCT_TIME });
  };
  const common = {
    sleep: (_, [s]) => wait(numberOf(s) * 1e6),
    localtime: (_, args) => parts(args),
    gmtime: (_, args) => parts(args),
    mktime: (_, [t]) => {
      const [y, mo, d, h, mi, s] = [...t.a];
      return Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
    },
  };
  if (vm.micro)
    return {
      ...common,
      time: () => Math.floor((vm.now() + us() / 1000) / 1000),
      time_ns: () => small(BigInt(vm.now()) * 1000000n + BigInt(us()) * 1000n),
      sleep_ms: (_, [n]) => wait(intOf(n) * 1000),
      sleep_us: (_, [n]) => wait(intOf(n)),
      ticks_ms: () => wrap(Math.floor(us() / 1000)),
      ticks_us: () => wrap(us()),
      ticks_cpu: () => wrap(us()),
      ticks_add: (_, [a, b]) => wrap(intOf(a) + intOf(b)),
      ticks_diff: (_, [a, b]) => wrap(intOf(a) - intOf(b) + 2 ** 29) - 2 ** 29,
    };
  const now = () => vm.float(us() / 1e6),
    ns = () => us() * 1000;
  return {
    ...common,
    time: () => vm.float((vm.now() + us() / 1000) / 1000),
    time_ns: () => small(BigInt(vm.now()) * 1000000n + BigInt(us()) * 1000n),
    monotonic: now,
    perf_counter: now,
    process_time: now,
    monotonic_ns: ns,
    perf_counter_ns: ns,
    struct_time: STRUCT_TIME,
    ctime: (_, args) => strftime(_, ['%a %b %e %H:%M:%S %Y', parts(args)]),
    asctime: (_, args) => strftime(_, ['%a %b %e %H:%M:%S %Y', args[0] ?? parts([])]),
    strftime,
  };
  function strftime(_, [pattern, t]) {
    const [y, mo, d, h, mi, s, week, day] = (t ?? parts([])).a,
      two = n => String(n).padStart(2, '0');
    const field = {
      Y: y,
      y: two(y % 100),
      m: two(mo),
      d: two(d),
      e: String(d).padStart(2),
      H: two(h),
      I: two(h % 12 || 12),
      M: two(mi),
      S: two(s),
      p: h < 12 ? 'AM' : 'PM',
      A: DAYS[week],
      a: DAYS[week].slice(0, 3),
      B: MONTHS[mo - 1],
      b: MONTHS[mo - 1].slice(0, 3),
      j: String(day).padStart(3, '0'),
      w: (week + 1) % 7,
      f: '000000',
      Z: 'UTC',
      z: '+0000',
      '%': '%',
    };
    field.x = `${field.m}/${field.d}/${field.y}`;
    field.X = field.T = `${field.H}:${field.M}:${field.S}`;
    field.F = `${y}-${field.m}-${field.d}`;
    field.c = `${field.a} ${field.b} ${field.e} ${field.X} ${y}`;
    return textOf(pattern).replace(/%-?(.)/g, (all, sign) =>
      all[1] === '-' ? String(Number(field[sign])) : String(field[sign] ?? all),
    );
  }
};

const json = vm => {
  // between: the signs between two values and after a name; step: how far each level goes in
  const say = (v, how, depth = 0) => {
    const { between, after, step, ordered } = how,
      wrap = ([open, close], list) => {
        if (!step || !list.length) return open + list.join(between) + close;
        const line = '\n' + step.repeat(depth);
        return open + line + step + list.join(between.trimEnd() + line + step) + line + close;
      };
    if (typeof v === 'string') return JSON.stringify(v);
    if (v === null) return 'null';
    if (typeof v === 'boolean') return String(v);
    if (isNumber(v)) return reprOf(vm, v);
    if (Array.isArray(v) || v instanceof Tuple)
      return wrap(
        '[]',
        (v.a ?? v).map(x => say(x, how, depth + 1)),
      );
    if (v instanceof Dict) {
      const pairs = [...v.map.values()].map(([k, x]) => [typeof k === 'string' ? k : say(k, how), x]);
      if (ordered) pairs.sort(([a], [b]) => (a < b ? -1 : 1));
      return wrap(
        '{}',
        pairs.map(([k, x]) => JSON.stringify(k) + after + say(x, how, depth + 1)),
      );
    }
    return raise('TypeError', `Object of type ${nameOfType(v)} is not JSON serializable`);
  };
  const read = text => {
    // numbers keep whether they are whole
    const back = v =>
      Array.isArray(v)
        ? v.map(back)
        : v && typeof v === 'object'
          ? 'real' in v
            ? vm.float(v.real)
            : new Dict(v.pairs.map(([k, x]) => [k, back(x)]))
          : v;
    let at = 0;
    const skip = () => (at += /^\s*/.exec(text.slice(at))[0].length),
      bad = () => raise('ValueError', 'syntax error in JSON');
    const value = () => {
      skip();
      const rest = text.slice(at),
        c = rest[0];
      const m = /^(?:"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|true|false|null)/.exec(rest);
      if (m) {
        at += m[0].length;
        return /^[-\d]/.test(m[0]) && /[.eE]/.test(m[0]) ? { real: Number(m[0]) } : JSON.parse(m[0]);
      }
      if (c !== '[' && c !== '{') return bad();
      const out = [],
        end = c === '[' ? ']' : '}';
      at++;
      for (skip(); text[at] !== end; skip()) {
        if (out.length && text[at++] !== ',') return bad();
        const first = value();
        if (c === '[') out.push(first);
        else {
          skip();
          if (text[at++] !== ':') return bad();
          out.push([first, value()]);
        }
      }
      at++;
      return c === '[' ? out : { pairs: out };
    };
    const v = value();
    skip();
    return at < text.length ? bad() : back(v);
  };
  const dumps = (_, [v], named) => {
    const indent = named?.get('indent') ?? null,
      signs = named?.get('separators') ?? null,
      [between, after] = signs ? (signs.a ?? signs) : [', ', ': '];
    return say(v, {
      between,
      after,
      step: indent === null ? '' : isInt(indent) ? ' '.repeat(Number(indent)) : indent,
      ordered: named?.get('sort_keys') === true,
    });
  };
  const loads = (_, [s]) => read(typeof s === 'string' ? s : new TextDecoder().decode(bytesOf(s)));
  return {
    dumps,
    loads,
    *dump(_, [v, file], named) {
      yield* settle(vm.method(file, 'write', dumps(_, [v], named)));
      return null;
    },
    *load(_, [file]) {
      return loads(_, [yield* settle(vm.method(file, 'read'))]);
    },
    ...(vm.micro ? {} : { JSONDecodeError: errors.ValueError }),
  };
};

const SIZES = { b: 1, B: 1, x: 1, s: 1, h: 2, H: 2, e: 2, i: 4, I: 4, l: 4, L: 4, f: 4, q: 8, Q: 8, d: 8 };
const struct = vm => {
  const plan = form => {
    const [, mark, body] = /^([@=<>!]?)(.*)$/s.exec(textOf(form)),
      little = mark !== '>' && mark !== '!',
      padded = !mark || mark === '@',
      list = [];
    let size = 0;
    for (const [, count, type] of body.matchAll(/(\d*)([a-zA-Z?])/g)) {
      if (!SIZES[type]) raise('ValueError', 'bad typecode');
      const n = count === '' ? 1 : Number(count);
      if (type === 's') {
        list.push({ type, at: size, n });
        size += n;
        continue;
      }
      if (padded) size = Math.ceil(size / SIZES[type]) * SIZES[type];
      for (let i = 0; i < n; i++) {
        if (type !== 'x') list.push({ type, at: size });
        size += SIZES[type];
      }
    }
    return { list, size, little };
  };
  const NAMES = {
    b: 'Int8',
    B: 'Uint8',
    h: 'Int16',
    H: 'Uint16',
    i: 'Int32',
    I: 'Uint32',
    l: 'Int32',
    L: 'Uint32',
    q: 'BigInt64',
    Q: 'BigUint64',
    f: 'Float32',
    d: 'Float64',
  };
  const write = (form, bytes, from, values) => {
    const { list, size, little } = plan(form),
      view = new DataView(bytes.buffer, bytes.byteOffset);
    if (from + size > bytes.length) raise('ValueError', 'buffer too small');
    if (values.length < list.length) raise('ValueError', 'not enough values to pack');
    list.forEach(({ type, at, n }, i) => {
      if (type === 's') return void bytes.set(bytesOf(values[i]).slice(0, n), from + at);
      const v = /[fd]/.test(type)
        ? numberOf(values[i])
        : /[qQ]/.test(type)
          ? BigInt(values[i])
          : Number(BigInt.asIntN(53, BigInt(values[i])));
      return void view['set' + NAMES[type]](from + at, v, little);
    });
  };
  const read = (form, bytes, from) => {
    const { list, size, little } = plan(form),
      view = new DataView(bytes.buffer, bytes.byteOffset);
    if (from + size > bytes.length) raise('ValueError', 'buffer too small');
    return new Tuple(
      list.map(({ type, at, n }) => {
        if (type === 's') return new Bytes(bytes.slice(from + at, from + at + n));
        const v = view['get' + NAMES[type]](from + at, little);
        return /[fd]/.test(type) ? vm.float(v) : typeof v === 'bigint' ? small(v) : v;
      }),
    );
  };
  return {
    calcsize: (_, [form]) => plan(form).size,
    pack(_, [form, ...values]) {
      const bytes = new Uint8Array(plan(form).size);
      write(form, bytes, 0, values);
      return new Bytes(bytes);
    },
    pack_into: (_, [form, into, from, ...values]) => (write(form, bytesOf(into), intOf(from), values), null),
    unpack: (_, [form, from]) => read(form, bytesOf(from), 0),
    unpack_from: (_, [form, from, at = 0]) =>
      read(form, bytesOf(from), intOf(at) < 0 ? intOf(at) + bytesOf(from).length : intOf(at)),
  };
};

const collections = vm => {
  const deque = native('deque', {
    *__init__(_, [self, ...args], named) {
      if (vm.micro && args.length < 2)
        raise('TypeError', `function missing ${2 - args.length} required positional arguments`);
      const [from, most] = take(args.slice(0, 2), named, ['iterable', 'maxlen'], { iterable: new Tuple([]) });
      self.list = [];
      self.most = most === null ? Infinity : intOf(most);
      for (const v of yield* vm.listOf(from)) push(self, v);
      return null;
    },
    append: (_, [self, v]) => push(self, v),
    appendleft: (_, [self, v]) => {
      self.list.unshift(v);
      if (self.list.length > self.most) self.list.pop();
      return null;
    },
    pop: (_, [self]) => (self.list.length ? self.list.pop() : raise('IndexError', 'empty')),
    popleft: (_, [self]) => (self.list.length ? self.list.shift() : raise('IndexError', 'empty')),
    *extend(_, [self, from]) {
      for (const v of yield* vm.listOf(from)) push(self, v);
      return null;
    },
    *extendleft(_, [self, from]) {
      for (const v of yield* vm.listOf(from)) deque.dict.get('appendleft')(_, [self, v]);
      return null;
    },
    rotate(_, [self, n = 1]) {
      const size = self.list.length || 1,
        by = ((intOf(n) % size) + size) % size;
      self.list = [...self.list.slice(size - by), ...self.list.slice(0, size - by)];
      return null;
    },
    *remove(_, [self, v]) {
      const at = yield* vm.placeOf(self.list, v);
      if (at < 0) raise('ValueError', 'deque.remove(x): x not in deque');
      self.list.splice(at, 1);
      return null;
    },
    *count(_, [self, v]) {
      return yield* settle(vm.method(self.list, 'count', v));
    },
    *index(_, [self, v]) {
      return yield* settle(vm.method(self.list, 'index', v));
    },
    copy: (_, [self]) => vm.call(deque, [self.list, self.most === Infinity ? null : self.most]),
    reverse: (_, [self]) => (self.list.reverse(), null),
    clear: (_, [self]) => ((self.list = []), null),
    __len__: (_, [self]) => self.list.length,
    __getitem__: (_, [self, i]) => getItem(self.list, i),
    __setitem__: (_, [self, i, v]) => (setItem(self.list, i, v), null),
    __iter__: (_, [self]) => vm.iterator([...self.list]),
    __repr__: (_, [self]) =>
      vm.micro
        ? '<deque>'
        : vm.later(
            settle(reprOf(vm, self.list)),
            s => `deque(${s}${self.most === Infinity ? '' : `, maxlen=${self.most}`})`,
          ),
  });
  const push = (self, v) => {
    self.list.push(v);
    if (self.list.length > self.most) self.list.shift();
    return null;
  };
  const ordered = new Class('OrderedDict', [types.dict], new Map(), function* (_, args, named) {
    return Object.assign(yield* settle(types.dict.make(vm, args, named)), { cls: ordered });
  });
  const usual = new Class('defaultdict', [types.dict], new Map(), function* (_, [make = null, ...args], named) {
    return Object.assign(yield* settle(types.dict.make(vm, args, named)), { usual: make, cls: usual });
  });
  const counts = new Class(
    'Counter',
    [types.dict],
    new Map(
      Object.entries({
        most_common(_, [self, n = null]) {
          const list = [...self.map.values()].sort(([, a], [, b]) => numberOf(b) - numberOf(a));
          return list.slice(0, n === null ? undefined : intOf(n)).map(pair => new Tuple([...pair]));
        },
        elements: (_, [self]) => vm.iterator([...self.map.values()].flatMap(([k, n]) => new Array(n).fill(k))),
        total: (_, [self]) => [...self.map.values()].reduce((sum, [, n]) => sum + n, 0),
        *update(_, [self, from]) {
          yield* count(self, from, 1);
          return null;
        },
        *subtract(_, [self, from]) {
          yield* count(self, from, -1);
          return null;
        },
      }),
    ),
    function* (_, [from], named) {
      const self = Object.assign(new Dict(), { cls: counts, missing: 0 });
      if (from !== undefined) yield* count(self, from, 1);
      for (const [k, n] of named || []) self.set(k, n);
      return self;
    },
  );
  function* count(self, from, sign) {
    const pairs = from instanceof Dict ? from.map.values() : [...(yield* vm.listOf(from))].map(k => [k, 1]);
    for (const [k, n] of pairs) self.set(k, (self.get(k) ?? 0) + sign * n);
  }
  return {
    deque,
    OrderedDict: ordered,
    ...(vm.micro ? {} : { defaultdict: usual, Counter: counts }),
    *namedtuple(_, [name, fields], more) {
      const names =
        typeof fields === 'string' ? fields.split(/[\s,]+/).filter(Boolean) : [...(yield* vm.listOf(fields))];
      const given = [...(yield* vm.listOf(more?.get('defaults') ?? []))],
        usuals = [...new Array(names.length - given.length), ...given];
      const cls = new Class(name, [types.tuple], new Map(), (__, args, named) => {
        const list = names.map((field, i) => args[i] ?? named?.get(field) ?? usuals[i]);
        if (args.length > names.length || list.includes(undefined))
          raise('TypeError', `function takes ${names.length} positional arguments but ${args.length} were given`);
        return Object.assign(new Tuple(list), { cls });
      });
      cls.fields = names;
      if (!vm.micro) {
        cls.dict.set('_fields', new Tuple(names));
        cls.dict.set('_asdict', (__, [self]) => new Dict(names.map((field, i) => [field, self.a[i]])));
        cls.dict.set('_replace', (__, [self], named) =>
          vm.call(
            cls,
            names.map((field, i) => named?.get(field) ?? self.a[i]),
          ),
        );
        cls.dict.set('_make', new Wrapped('static', (__, [list]) => vm.call(cls, [...items(list)])));
      }
      return cls;
    },
  };
};

const array = vm => {
  const RANGE = {
    b: Int8Array,
    B: Uint8Array,
    h: Int16Array,
    H: Uint16Array,
    i: Int32Array,
    I: Uint32Array,
    l: Int32Array,
    L: Uint32Array,
    f: Float32Array,
    d: Float64Array,
  };
  const back = (self, v) => (/[fd]/.test(self.code) ? vm.float(v) : v),
    fill = (self, values) => {
      self.data = RANGE[self.code].from(values, numberOf);
      self.bytes = new Uint8Array(self.data.buffer);
    };
  const cls = native('array', {
    *__init__(_, [self, code, from = new Tuple([])]) {
      if (!RANGE[code]) raise('ValueError', 'bad typecode');
      self.code = code;
      fill(self, isInt(from) ? new Array(Number(from)).fill(0) : yield* vm.listOf(from));
      return null;
    },
    append: (_, [self, v]) => (
      fill(
        self,
        [...self.data, numberOf(v)].map(x => new Float(x)),
      ),
      null
    ),
    *extend(_, [self, from]) {
      fill(self, [...[...self.data].map(x => new Float(x)), ...(yield* vm.listOf(from))]);
      return null;
    },
    __len__: (_, [self]) => self.data.length,
    __getitem__: (_, [self, i]) => {
      const v = getItem([...self.data], i);
      return Array.isArray(v) ? vm.call(cls, [self.code, v.map(x => back(self, x))]) : back(self, v);
    },
    __setitem__: (_, [self, i, v]) => {
      getItem([...self.data], i); // says when the place does not exist
      self.data[intOf(i) < 0 ? intOf(i) + self.data.length : intOf(i)] = numberOf(v);
      return null;
    },
    __iter__: (_, [self]) => vm.iterator([...self.data].map(x => back(self, x))),
    __repr__: (_, [self]) =>
      `array('${self.code}', [${[...self.data].map(x => reprOf(vm, back(self, x))).join(', ')}])`,
  });
  return { array: cls };
};

const sys = vm => {
  const leave = (_, [code]) => {
    throw vm.raised('SystemExit', ...(code === undefined ? [] : [code]));
  };
  return {
    exit: leave,
    path: ['', '/lib'],
    argv: [],
    version: vm.micro ? '3.4.0; MicroPython v1.29.0' : '3.13.5',
    version_info: new Tuple(vm.micro ? [3, 4, 0] : [3, 13, 5]),
    platform: vm.micro ? 'rp2' : 'linux',
    byteorder: 'little',
    maxsize: vm.micro ? 0x7fffffff : small(2n ** 63n - 1n),
    ...(vm.micro
      ? {
          implementation: Object.assign(
            new Tuple([
              'micropython',
              new Tuple([1, 29, 0, '']),
              `${vm.board.name} with RP2${/2( W)?$/.test(vm.board.name) ? '350' : '040'}`,
            ]),
            { cls: Object.assign(new Class('', [types.tuple]), { fields: ['name', 'version', '_machine'] }) },
          ),
          print_exception: (_, [e]) => vm.later(settle(vm.trace(e)), s => (vm.print(s), null)),
        }
      : { getsizeof: () => 56, modules: new Dict(), executable: '/usr/bin/python3' }),
  };
};

// ---- a second program at the same time: the other core of a Pico, or a thread ----
const thread = vm => ({
  start_new_thread: (_, [fn, args, named]) => {
    if (vm.micro && vm.strands.length > 1) raise('OSError', 'core1 in use');
    vm.branch(fn, [...(args.a ?? args)], named && new Map(named.map.values()));
    return vm.strands.length;
  },
  allocate_lock: (_, args) => vm.call(LOCK, args),
  LockType: LOCK,
  get_ident: () => vm.strands.findIndex(strand => strand.now) + 1,
  stack_size: () => 0,
  exit: () => {
    throw vm.raised('SystemExit');
  },
  _branch: (_, [fn, args, named, daemon]) => vm.branch(fn, [...(args.a ?? args)], new Map(named.map.values()), daemon),
});
const LOCK = native('lock', {
  __init__: (_, [self]) => ((self.taken = false), null),
  *acquire(vm, [self, ...args], named) {
    const [waits, limit] = take(args, named, ['blocking', 'timeout'], { blocking: true, timeout: -1 }),
      seconds = numberOf(limit),
      end = seconds < 0 ? Infinity : vm.cycles + seconds * 16e6;
    if (self.taken && waits) {
      vm.hold({ poll: () => (!self.taken || vm.cycles >= end ? null : undefined) });
      yield;
    }
    if (self.taken) return false;
    return (self.taken = true);
  },
  release(_, [self]) {
    if (!self.taken) raise('RuntimeError', 'release unlocked lock');
    self.taken = false;
    return null;
  },
  locked: (_, [self]) => self.taken,
  __enter__: (vm, [self]) => vm.method(self, 'acquire'),
  __exit__: (vm, [self]) => vm.method(self, 'release'),
});

// answers a call it has seen before from memory
const remember = fn => {
  const known = new Dict();
  return function* (vm, args) {
    const key = new Tuple(args);
    if (!known.has(key)) known.set(key, yield* settle(vm.call(fn, args)));
    return known.get(key);
  };
};

// ---- enum ----
// The names a class like this gives values to become its members.
const enums = vm => {
  const AUTO = {},
    valueOf = v => (v instanceof Instance && v.attrs.has('value') ? v.attrs.get('value') : v);
  const born = cls => {
    const members = [];
    for (const [name, v] of cls.dict) {
      if (name.startsWith('_') || typeof v === 'function' || v instanceof Class || v instanceof Wrapped || v?.code)
        continue;
      const value = v === AUTO ? members.reduce((most, m) => Math.max(most, Number(m.attrs.get('value'))), 0) + 1 : v,
        there = members.find(m => same(m.attrs.get('value'), value)),
        member = there ?? new Instance(cls);
      if (!there) {
        member.attrs.set('name', name).set('value', value).set('_value_', value);
        members.push(member);
      }
      cls.dict.set(name, member);
    }
    if (!members.length) return;
    cls.dict.set('__members__', new Dict(members.map(m => [m.attrs.get('name'), m])));
    cls.each = () => members;
    cls.size = members.length;
    cls.item = name => cls.dict.get(name) ?? raise('KeyError', name);
  };
  const make = (_, [value], named, cls) =>
    cls.each?.().find(m => same(m.attrs.get('value'), value)) ??
    raise('ValueError', `${reprOf(vm, value)} is not a valid ${cls.name}`);
  const shown = self => `${self.cls.name}.${self.attrs.get('name')}`;
  const Enum = new Class(
    'Enum',
    [],
    new Map([
      ['__str__', (_, [self]) => shown(self)],
      ['__repr__', (_, [self]) => `<${shown(self)}: ${reprOf(vm, self.attrs.get('value'))}>`],
    ]),
    make,
  );
  Enum.born = born;
  // members that also work as numbers
  const numbers = new Map(
    ['+', '-', '*', '//', '%', '&', '|', '^', '<', '>', '<=', '>='].map(op => [
      `__${DUNDER[op]}__`,
      (_, [a, b]) => (/[<>]/.test(op) ? vm.compare(op, valueOf(a), valueOf(b)) : vm.binary(op, valueOf(a), valueOf(b))),
    ]),
  );
  numbers
    .set('__eq__', (_, [a, b]) => same(valueOf(a), valueOf(b)))
    .set('__int__', (_, [a]) => valueOf(a))
    .set('__str__', (_, [a]) => String(valueOf(a)));
  return {
    Enum,
    IntEnum: new Class('IntEnum', [Enum], numbers),
    IntFlag: new Class('IntFlag', [Enum], numbers),
    Flag: new Class('Flag', [Enum], numbers),
    auto: () => AUTO,
    unique: (_, [cls]) => cls,
  };
};

export const MODULES = {
  enum: enums,
  math,
  random,
  time,
  json,
  struct,
  collections,
  array,
  sys,
  _thread: thread,
  gc: () => ({
    collect: vm => ((vm.cycles += 16000), vm.micro ? null : 0),
    enable: () => null,
    disable: () => null,
    mem_free: () => 170000,
    mem_alloc: () => 20000,
    threshold: () => null,
  }),
  errno: () => ({ EIO: 5, ENODEV: 19, ETIMEDOUT: 110, ENOENT: 2, EINVAL: 22 }),
  binascii: () => ({
    hexlify: (_, [v, by]) =>
      new Bytes(
        new TextEncoder().encode(
          Array.from(bytesOf(v), n => n.toString(16).padStart(2, '0')).join(
            by === undefined ? '' : typeof by === 'string' ? by : String.fromCharCode(...by.b),
          ),
        ),
      ),
    unhexlify: (_, [v]) =>
      new Bytes(Uint8Array.from((String.fromCharCode(...bytesOf(v)).match(/../g) || []).map(x => parseInt(x, 16)))),
  }),
  functools: vm => ({
    *partial(vm, [fn, ...first], named) {
      return (_, args, more) => vm.call(fn, [...first, ...args], new Map([...(named || []), ...(more || [])]));
    },
    *reduce(vm, [fn, list, start]) {
      const from = yield* vm.iterator(list);
      let v = start;
      for (;;) {
        const x = yield* settle(from.next(null));
        if (x === STOP) return v ?? raise('TypeError', 'reduce() of empty sequence with no initial value');
        v = v === undefined ? x : yield* settle(vm.call(fn, [v, x]));
      }
    },
    ...(vm.micro
      ? {}
      : {
          wraps:
            () =>
            (_, [fn]) =>
              fn,
          lru_cache: (_, [fn = null]) => (typeof fn === 'object' && fn?.code ? remember(fn) : (__, [f]) => remember(f)),
          cache: (_, [fn]) => remember(fn),
        }),
  }),
};
// micropython: hints for its compiler, which the simulator does not need
MODULES.micropython = () => ({
  const: (_, [v]) => v,
  native: (_, [fn]) => fn,
  viper: () =>
    raise(
      'NotImplementedError',
      'viper functions work on memory the simulator does not have. Remove @micropython.viper to try this function',
    ),
  asm_thumb: () => raise('NotImplementedError', 'the simulator does not run assembler'),
  schedule: (vm, [fn, arg]) => (vm.ask(fn, [arg]), null),
  alloc_emergency_exception_buf: () => null,
  mem_info: () => null,
  opt_level: () => 0,
});
