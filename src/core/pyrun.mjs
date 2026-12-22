// What a running Python program does with its values: calls, attributes, loops and operators, also on classes of its own.
import { Runner } from './runner.mjs';
import { Func, Handed, Return, STOP } from './pycompile.mjs';
import {
  Bound,
  Class,
  DUNDER,
  Dict,
  Float,
  Instance,
  Module,
  Raise,
  Slice,
  Tuple,
  Wrapped,
  contains,
  deleteItem,
  errors,
  getItem,
  isInt,
  isRunning,
  items,
  makeError,
  nameOfType,
  operate,
  ordered,
  raise,
  roomFor,
  same,
  setItem,
  truthy,
  typeOf,
  types,
} from './pyvalues.mjs';
import { percent } from './pytext.mjs';

const missing = names => {
  const said = names.map(name => `'${name}'`);
  return `missing ${said.length} required positional argument${said.length === 1 ? '' : 's'}: ${said.length < 3 ? said.join(' and ') : said.slice(0, -1).join(', ') + ', and ' + said.at(-1)}`;
};
const REVERSE = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };
// how a full-size Python says what MicroPython says in its own words
const FULL_WORDS = [
  [/^divide by zero$/, 'division by zero'],
  [/ isn't (callable|iterable|subscriptable)$/, ' is not $1'],
  [/ doesn't support item /, ' does not support item '],
  [/^no module named/, 'No module named'],
];
const DEEPEST = 90; // calls inside calls before the memory of a Pico is full, about

// a generator of the program
class Generator {
  constructor(vm, work, name) {
    Object.assign(this, { vm, work, name, type: types.generator, value: null, frame: null });
  }
  // goes on to the next yield: the value it hands out, or STOP
  *step(how, what) {
    if (this.done) {
      if (how === 'throw') throw what;
      return STOP;
    }
    if (this.busy) raise('ValueError', 'generator already executing');
    const { vm } = this;
    this.busy = true;
    if (this.frame) vm.frames.push(this.frame);
    try {
      let r = this.work[how](what);
      while (!r.done) {
        if (r.value instanceof Handed) return r.value.value;
        r = this.work.next(yield r.value); // the board has something to do first
      }
      this.done = true;
      this.value = r.value ?? null;
      return STOP;
    } catch (e) {
      this.done = true;
      throw e;
    } finally {
      this.busy = false;
      if (this.frame) vm.frames.pop();
    }
  }
  next(sent) {
    return this.step('next', sent);
  }
}
// an iterator over something built in, or made of a function that gives the next value or STOP
export class Iterator {
  constructor(next, name = 'iterator') {
    this.next = next;
    this.type = types.generator;
    this.name = name;
  }
}

export class Interpreter extends Runner {
  constructor(...board) {
    super(...board);
    this.frames = []; // the functions that are running, the innermost last
    this.handled = []; // the errors that are being dealt with
    this.modules = new Map();
    this.builtins = new Map();
    this.object = types.object;
    this.until = 0;
    this.round = x => x;
  }
  // an error of JavaScript itself, such as too many calls inside calls, as one of Python
  caught(e) {
    if (e instanceof RangeError)
      e = /stack/i.test(e.message)
        ? new Raise(makeError(this.micro ? 'RuntimeError' : 'RecursionError', 'maximum recursion depth exceeded'))
        : new Raise(makeError('MemoryError', 'memory allocation failed'));
    if (!(e instanceof Raise)) throw e;
    e.line ??= this.line;
    e.value.at ??= { line: e.line, trail: [] };
    const { args } = e.value;
    if (!this.micro && e.full) args[0] = e.full;
    else if (!this.micro && e.own && typeof args?.[0] === 'string')
      args[0] = FULL_WORDS.reduce((text, [micro, full]) => text.replace(micro, full), args[0]);
    return e;
  }
  float(x) {
    return new Float(this.round(x));
  }
  generator(work, name) {
    return new Generator(this, work, name);
  }

  // ---- calls ----
  call(fn, args, named) {
    if (typeof fn === 'function') return fn(this, args, named);
    if (fn instanceof Func) {
      const f = this.bind(fn, args, named);
      if (!fn.code.hands) return this.enter(f);
      const made = this.generator(this.body(f), fn.name);
      made.frame = f;
      return made;
    }
    if (fn instanceof Bound) return this.call(fn.fn, [fn.self, ...args], named);
    if (fn instanceof Class) return this.create(fn, args, named);
    if (fn instanceof Wrapped) return this.call(fn.fn, args, named);
    if (fn instanceof Instance && fn.cls.find('__call__'))
      return this.call(fn.cls.find('__call__'), [fn, ...args], named);
    return raise('TypeError', `'${nameOfType(fn)}' object isn't callable`);
  }
  *body(f) {
    const r = yield* f.fn.code.run(f);
    return r instanceof Return ? r.value : null;
  }
  *enter(f) {
    if (this.frames.length > (this.micro ? DEEPEST : 990))
      raise(this.micro ? 'RuntimeError' : 'RecursionError', 'maximum recursion depth exceeded');
    this.frames.push(f);
    try {
      return yield* this.body(f);
    } catch (thrown) {
      const e = this.caught(thrown);
      if (f.fn.code.own) e.value.at.trail.unshift(f);
      throw e;
    } finally {
      this.frames.pop();
    }
  }
  // the frame of a call, with the arguments under their names
  bind(fn, args, named) {
    const { code, usual, keys } = fn,
      vars = new Map(),
      { names } = code,
      wrong = (text, full = text) => raise('TypeError', this.micro ? text : `${code.name}() ${full}`);
    if (args.length > names.length && !code.rest)
      wrong(
        `function takes ${names.length} positional arguments but ${args.length} were given`,
        `takes ${code.needed < names.length ? `from ${code.needed} to ` : ''}${names.length} positional argument${names.length === 1 ? '' : 's'} but ${args.length} ${args.length === 1 ? 'was' : 'were'} given`,
      );
    for (let i = 0; i < names.length && i < args.length; i++) vars.set(names[i], args[i]);
    if (code.rest) vars.set(code.rest, new Tuple(args.slice(names.length)));
    const more = code.more ? new Dict() : null;
    for (const [key, v] of named || []) {
      if (names.includes(key) || code.keys.includes(key)) {
        if (vars.has(key))
          wrong(`function got multiple values for argument '${key}'`, `got multiple values for argument '${key}'`);
        vars.set(key, v);
      } else if (more) more.set(key, v);
      else wrong(`unexpected keyword argument '${key}'`, `got an unexpected keyword argument '${key}'`);
    }
    for (let i = args.length; i < names.length; i++)
      if (!vars.has(names[i])) {
        if (i < code.needed)
          wrong(
            named?.size
              ? `function missing required positional argument #${i + 1}`
              : `function missing ${code.needed - args.length} required positional arguments`,
            missing(names.slice(0, code.needed).filter(name => !vars.has(name))),
          );
        vars.set(names[i], usual[i - code.needed]);
      }
    code.keys.forEach((key, i) => {
      if (vars.has(key)) return;
      if (keys[i] === undefined)
        wrong(
          `function missing required keyword argument '${key}'`,
          `missing 1 required keyword-only argument: '${key}'`,
        );
      vars.set(key, keys[i]);
    });
    if (more) vars.set(code.more, more);
    return { fn, vars, up: fn.up, globals: fn.globals, line: this.line };
  }
  create(cls, args, named) {
    if (cls === types.object) return new Instance(cls);
    const init = cls.find('__init__');
    if (cls.make && (!init || !cls.bases.length || cls.is(errors.BaseException))) {
      const made = cls.make(this, args, named, cls);
      if (!init || !cls.is(errors.BaseException)) return made;
      return this.start(made, init, args, named);
    }
    const o = new Instance(cls);
    if (init) return this.start(o, init, args, named);
    if (args.length || named?.size)
      raise('TypeError', `function takes 0 positional arguments but ${args.length} were given`);
    return o;
  }
  *start(o, init, args, named) {
    const r = this.call(init, [o, ...args], named);
    if (isRunning(r)) yield* r;
    return o;
  }

  // ---- attributes ----
  has(o, name) {
    return o instanceof Instance && o.cls.find(name) !== undefined;
  }
  // the function behind o.name(...), when the object has to be its first argument
  methodOf(o, name) {
    if (o instanceof Class || o instanceof Module || o instanceof Super) return undefined;
    if (o instanceof Instance && o.attrs.has(name)) return undefined;
    const found = typeOf(o).find(name);
    return typeof found === 'function' || found instanceof Func ? found : undefined;
  }
  method(o, name, ...args) {
    const fn = typeOf(o).find(name);
    if (fn === undefined) raise('AttributeError', this.lacks(o, name));
    return this.call(fn, [o, ...args]);
  }
  lacks(o, name) {
    return o instanceof Class
      ? `type object '${o.name}' has no attribute '${name}'`
      : `'${nameOfType(o)}' object has no attribute '${name}'`;
  }
  fromClass(found, self, cls) {
    if (found instanceof Wrapped) {
      if (found.kind === 'static') return found.fn;
      if (found.kind === 'class') return new Bound(cls, found.fn);
      return self === null ? found : this.call(found.fn, [self]);
    }
    return self !== null && (typeof found === 'function' || found instanceof Func) ? new Bound(self, found) : found;
  }
  attribute(o, name) {
    const v = this.look(o, name);
    return v === undefined ? raise('AttributeError', this.lacks(o, name)) : v;
  }
  // like attribute, but undefined when there is none
  look(o, name) {
    if (o instanceof Module) return o.dict.get(name);
    if (o instanceof Super) {
      for (const c of o.line) if (c.dict.has(name)) return this.fromClass(c.dict.get(name), o.self, o.self.cls);
      if (name === '__init__') return () => null;
      const plain = types.object.dict.get(name);
      return plain && new Bound(o.self, plain);
    }
    if (o instanceof Class) {
      if (name === '__name__') return o.name;
      if (name === '__bases__') return new Tuple(o.bases);
      if (name === '__dict__') return new Dict([...o.dict]);
      const found = o.find(name);
      return found === undefined ? undefined : this.fromClass(found, null, o);
    }
    if (o instanceof Instance && o.attrs.has(name)) return o.attrs.get(name);
    const cls = typeOf(o),
      found = cls.find(name);
    if (found !== undefined) return this.fromClass(found, o, cls);
    if (name === '__class__') return cls;
    if (name === '__dict__' && o instanceof Instance) return new Dict([...o.attrs]);
    if (o instanceof Func && name === '__name__') return o.name;
    if (o instanceof Tuple && cls.fields?.includes(name)) return o.a[cls.fields.indexOf(name)];
    if (o instanceof Slice && ['start', 'stop', 'step'].includes(name))
      return { start: o.from, stop: o.to, step: o.step }[name];
    if (o instanceof Instance && name === 'args' && o.args) return new Tuple(o.args);
    if (o instanceof Instance && name === 'errno' && o.args) return o.args[0] ?? null;
    if (o instanceof Instance && name === 'value' && o.cls.is(errors.StopIteration)) return o.args[0] ?? null;
    if (o instanceof Wrapped && o.kind === 'property') {
      const { fn, set, gone } = o;
      if (name === 'getter') return (_, [f]) => new Wrapped('property', f, set, gone);
      if (name === 'setter') return (_, [f]) => new Wrapped('property', fn, f, gone);
      if (name === 'deleter') return (_, [f]) => new Wrapped('property', fn, set, f);
    }
    if (o instanceof Instance && cls.find('__getattr__')) return this.method(o, '__getattr__', name);
    return undefined;
  }
  setAttribute(o, name, v) {
    if (o instanceof Class) return void o.dict.set(name, v);
    if (o instanceof Module) return void o.dict.set(name, v);
    if (!(o instanceof Instance)) return raise('AttributeError', this.lacks(o, name));
    const there = o.cls.find(name);
    if (there instanceof Wrapped && there.kind === 'property') {
      if (!there.set) raise('AttributeError', this.lacks(o, name));
      return this.call(there.set, [o, v]);
    }
    const own = o.cls.find('__setattr__');
    return own ? this.call(own, [o, name, v]) : void o.attrs.set(name, v);
  }
  deleteAttribute(o, name) {
    const there = o instanceof Instance && o.cls.find(name);
    if (there instanceof Wrapped && there.gone) return this.call(there.gone, [o]);
    return void ((o.attrs || o.dict)?.delete(name) || raise('AttributeError', this.lacks(o, name)));
  }
  superOf({ cls }, self) {
    const line = self instanceof Class ? self.line : self.cls.line;
    return new Super(self, line.slice(line.indexOf(cls) + 1));
  }

  // ---- operators ----
  binary(op, a, b) {
    const v = operate(op, a, b, this.round);
    if (v !== undefined) return v;
    if (op === '%' && typeof a === 'string') return percent(this, a, b);
    const name = DUNDER[op];
    if (this.has(a, `__${name}__`)) return this.method(a, `__${name}__`, b);
    if (this.has(b, `__r${name}__`)) return this.method(b, `__r${name}__`, a);
    if (!this.micro && op === '+' && typeof a === 'string')
      raise('TypeError', `can only concatenate str (not "${nameOfType(b)}") to str`);
    return raise(
      'TypeError',
      this.micro
        ? `unsupported types for __${name}__: '${nameOfType(a)}', '${nameOfType(b)}'`
        : `unsupported operand type(s) for ${op}: '${nameOfType(a)}' and '${nameOfType(b)}'`,
    );
  }
  // a op= b; lists and sets change in place
  augment(op, a, b) {
    if (op === '+' && Array.isArray(a)) return this.extend(a, b);
    if (this.has(a, `__i${DUNDER[op]}__`)) return this.method(a, `__i${DUNDER[op]}__`, b);
    return this.binary(op, a, b);
  }
  *extend(list, from) {
    const more = yield* this.listOf(from);
    roomFor(list.length + more.length);
    for (const x of [...more]) list.push(x);
    return list;
  }
  unary(op, v) {
    if (isInt(v)) {
      const n = typeof v === 'boolean' ? +v : v;
      return op === '-' ? operate('-', 0, n) : op === '+' ? n : operate('-', -1, n);
    }
    if (v instanceof Float && op !== '~') return op === '-' ? new Float(-v.v) : v;
    const name = { '-': '__neg__', '+': '__pos__', '~': '__invert__' }[op];
    if (this.has(v, name)) return this.method(v, name);
    return raise('TypeError', `unsupported type for ${name}: '${nameOfType(v)}'`);
  }
  // is it true?
  test(v) {
    if (!(v instanceof Instance)) return truthy(v);
    const name = ['__bool__', '__len__'].find(n => v.cls.find(n));
    if (!name) return true;
    const r = this.method(v, name);
    return isRunning(r)
      ? (function* () {
          return truthy(yield* r);
        })()
      : truthy(r);
  }
  opposite(v) {
    const t = this.test(v);
    return isRunning(t)
      ? (function* () {
          return !(yield* t);
        })()
      : !t;
  }
  compare(op, a, b) {
    switch (op) {
      case 'is':
      case 'is not':
        return (a === b || (a instanceof Tuple && b instanceof Tuple && !a.a.length && !b.a.length)) === (op === 'is');
      case '==':
      case '!=':
        if (a instanceof Instance || b instanceof Instance) {
          const [x, y] = this.has(a, '__eq__') ? [a, b] : [b, a];
          if (op === '!=' && this.has(a, '__ne__')) return this.method(a, '__ne__', b);
          if (this.has(x, '__eq__')) {
            const r = this.method(x, '__eq__', y);
            return op === '==' ? r : isRunning(r) ? this.later(r, v => this.opposite(v)) : this.opposite(r);
          }
        }
        return same(a, b) === (op === '==');
      case 'in':
      case 'not in': {
        const r = this.has(b, '__contains__')
          ? this.method(b, '__contains__', a)
          : this.compares(items(b), a)
            ? this.search(b, a)
            : (contains(b, a) ?? this.search(b, a));
        return isRunning(r) ? this.later(r, v => truthy(v) === (op === 'in')) : truthy(r) === (op === 'in');
      }
    }
    const r = ordered(op, a, b);
    if (r !== undefined) return r;
    if (this.has(a, `__${DUNDER[op]}__`)) return this.method(a, `__${DUNDER[op]}__`, b);
    if (this.has(b, `__${DUNDER[REVERSE[op]]}__`)) return this.method(b, `__${DUNDER[REVERSE[op]]}__`, a);
    return raise(
      'TypeError',
      this.micro
        ? `unsupported types for __${DUNDER[op]}__: '${nameOfType(a)}', '${nameOfType(b)}'`
        : `'${op}' not supported between instances of '${nameOfType(a)}' and '${nameOfType(b)}'`,
    );
  }
  *later(running, work) {
    const v = work(yield* running);
    return isRunning(v) ? yield* v : v;
  }
  // whether finding v in a list takes an __eq__ of the program
  compares(list, v) {
    return Array.isArray(list) && (this.has(v, '__eq__') || list.some(x => this.has(x, '__eq__')));
  }
  *search(o, wanted) {
    return (yield* this.placeOf(yield* this.listOf(o), wanted)) >= 0;
  }
  // where something equal to `wanted` stands in a list, or -1
  *placeOf(list, wanted, from = 0) {
    for (let i = from; i < list.length; i++)
      if (list[i] === wanted || truthy(yield* this.settled(this.compare('==', list[i], wanted)))) return i;
    return -1;
  }
  item(o, i) {
    if (o instanceof Instance) {
      if (!o.cls.find('__getitem__')) raise('TypeError', `'${o.cls.name}' object isn't subscriptable`);
      return this.method(o, '__getitem__', i);
    }
    if (o instanceof Dict && o.missing !== undefined && !o.has(i)) return o.missing;
    if (o instanceof Dict && o.usual && !o.has(i))
      return this.later(this.settled(this.call(o.usual, [])), v => (o.set(i, v), v));
    return o?.item ? o.item(i) : getItem(o, i);
  }
  putItem(o, i, v) {
    if (this.has(o, '__setitem__')) return this.method(o, '__setitem__', i, v);
    return o?.putItem ? o.putItem(i, v) : setItem(o, i, v);
  }
  deleteItem(o, i) {
    return this.has(o, '__delitem__') ? this.method(o, '__delitem__', i) : deleteItem(o, i);
  }
  // a generator that ends with v, which may be one already
  *settled(v) {
    return isRunning(v) ? yield* v : v;
  }

  // ---- loops ----
  // something with next(sent), that answers a value, STOP, or a generator that ends with one of them
  *iterator(o) {
    if (o instanceof Generator || o instanceof Iterator) return o;
    const list = o?.each ? o.each() : items(o);
    if (list) {
      if (Array.isArray(list)) {
        let i = 0; // the list may change on the way
        return new Iterator(() => (i < list.length ? list[i++] : STOP));
      }
      const from = list[Symbol.iterator]();
      return new Iterator(() => {
        const { done, value } = from.next();
        return done ? STOP : value;
      });
    }
    if (this.has(o, '__iter__')) {
      const made = yield* this.settled(this.method(o, '__iter__'));
      if (made !== o) return yield* this.iterator(made);
    }
    if (this.has(o, '__next__'))
      return new Iterator(() => {
        const r = this.quiet(() => this.method(o, '__next__'));
        return r;
      });
    if (this.has(o, '__getitem__')) {
      let i = 0;
      return new Iterator(() => this.quiet(() => this.method(o, '__getitem__', i++), errors.IndexError));
    }
    return raise('TypeError', `'${nameOfType(o)}' object isn't iterable`);
  }
  // runs work; the error that means the end becomes STOP
  *quiet(work, end = errors.StopIteration) {
    try {
      return yield* this.settled(work());
    } catch (e) {
      const { value } = this.caught(e);
      if (value.cls.is(end)) return STOP;
      throw e;
    }
  }
  // all elements at once; built-in lists are not copied
  *listOf(o) {
    if (Array.isArray(o)) return o;
    if (o instanceof Tuple) return o.a;
    const from = yield* this.iterator(o),
      out = [];
    for (;;) {
      const x = from.next(null),
        v = isRunning(x) ? yield* x : x;
      if (v === STOP) return out;
      out.push(v);
      if (!(out.length & 1023)) roomFor(out.length);
    }
  }
}
class Super {
  constructor(self, line) {
    this.self = self;
    this.line = line;
  }
}
