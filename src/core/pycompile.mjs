// Turns the tree of a Python program into functions that run it.
import { parsePython, PySyntax } from './pyparse.mjs';
import {
  Bytes,
  Class,
  Dict,
  Float,
  Group,
  Slice,
  Tuple,
  errors,
  isRunning,
  nameOfType,
  raise,
  raiseIn,
  Raise,
  roomFor,
  setItem,
  truthy,
} from './pyvalues.mjs';
import { format, reprOf, strOf } from './pytext.mjs';

// What a statement answers when it does not simply go on; a `return` answers a Return.
const BREAK = Symbol('break'),
  CONTINUE = Symbol('continue');
export class Return {
  constructor(value) {
    this.value = value;
  }
}
// a value the program hands out with `yield`, on its way to whoever asked for it
export class Handed {
  constructor(value) {
    this.value = value;
  }
}
export const STOP = Symbol('stop'); // what an iterator answers at its end

// a function of the program
export class Func {
  constructor(code, up, globals, usual, keys) {
    Object.assign(this, { code, up, globals, usual, keys });
  }
  get name() {
    return this.code.name;
  }
}

// ---- which names belong to a function ----
function* targetNames(e) {
  if (e.k === 'Name') yield e.name;
  else if (e.k === 'Star') yield* targetNames(e.of);
  else if (e.items) for (const x of e.items) yield* targetNames(x);
}
function* walrusNames(e) {
  if (!e || typeof e !== 'object') return;
  if (Array.isArray(e)) {
    for (const x of e) yield* walrusNames(x);
    return;
  }
  if (e.k === 'Lambda' || e.k === 'def' || e.k === 'class') return;
  if (e.k === 'Walrus') yield e.name;
  for (const [key, x] of Object.entries(e)) if (key !== 'body' && x && typeof x === 'object') yield* walrusNames(x);
}
function collect(body, scope) {
  for (const s of body) {
    for (const name of walrusNames(s)) scope.names.add(name);
    switch (s.k) {
      case 'assign':
        for (const t of s.targets) for (const name of targetNames(t)) scope.names.add(name);
        break;
      case 'augment':
      case 'for':
        for (const name of targetNames(s.target)) scope.names.add(name);
        break;
      case 'del':
        for (const name of targetNames(s.of)) scope.names.add(name);
        break;
      case 'def':
      case 'class':
        scope.names.add(s.name);
        break;
      case 'import':
        for (const { module, as } of s.names) scope.names.add(as || module.split('.')[0]);
        break;
      case 'from':
        for (const { as } of s.names || []) scope.names.add(as);
        break;
      case 'with':
        for (const { as } of s.items) if (as) for (const name of targetNames(as)) scope.names.add(name);
        break;
      case 'global':
        for (const name of s.names) scope.globals.add(name);
        break;
      case 'nonlocal':
        for (const name of s.names) scope.outer.add(name);
        break;
      case 'try':
        for (const { as } of s.handlers) if (as) scope.names.add(as);
    }
    for (const part of [s.k === 'def' || s.k === 'class' ? null : s.body, s.otherwise, s.last])
      if (part) collect(part, scope);
    for (const { body: part } of [...(s.branches || []), ...(s.handlers || [])]) collect(part, scope);
  }
  for (const name of [...scope.globals, ...scope.outer]) scope.names.delete(name);
  return scope;
}
const newScope = (kind, up) => ({ kind, up, names: new Set(), globals: new Set(), outer: new Set() });

// cost of things in clock ticks of the board, 16 a microsecond; about what MicroPython takes on a Pico
const LINE = 12,
  CALL = 40,
  STEP = 8;

class Compiler {
  // own: whether this is the program itself and not a library, whose lines nobody sees
  constructor(vm, own) {
    this.vm = vm;
    this.own = own;
  }
  // where a name lives: { up: n } frames out, or { global: true }; in a class body it may be either
  find(name, scope) {
    let up = 0;
    for (let s = scope; s && s.kind !== 'module'; s = s.up, up++) {
      if (s.kind === 'class' && s !== scope) continue; // a method does not see the names of its class
      if (s.globals.has(name)) break;
      if (s.names.has(name)) return { up };
    }
    return { global: true };
  }
  // ---- expressions: each becomes a function of the frame, that answers a value or a generator ----
  expression(e, scope) {
    return this[e.k](e, scope);
  }
  all(list, scope) {
    return list.map(e => this.expression(e, scope));
  }
  Num({ v }) {
    return () => v;
  }
  Real({ v }) {
    const value = new Float(this.vm.round(v));
    return () => value;
  }
  Const({ v }) {
    return () => v;
  }
  Str({ v }) {
    return () => v;
  }
  Bytes({ v }) {
    const b = Uint8Array.from(v, c => c.charCodeAt(0));
    return () => new Bytes(b);
  }
  Name({ name }, scope) {
    const { vm } = this,
      { up, global } = this.find(name, scope),
      fromGlobals = f => {
        // None is null here, so only a missing name may fall through to the builtins
        let v = f.globals.get(name);
        if (v === undefined) v = vm.builtins.get(name);
        if (v === undefined && !f.globals.has(name) && !vm.builtins.has(name))
          raise('NameError', vm.micro ? `name '${name}' isn't defined` : `name '${name}' is not defined`);
        return v;
      };
    if (global) return fromGlobals;
    if (scope.kind === 'class' && !up) {
      const outside = this.Name({ name }, scope.up);
      return f => (f.vars.has(name) ? f.vars.get(name) : outside(f.up || f));
    }
    return f => {
      for (let n = up; n; n--) f = f.up;
      const v = f.vars.get(name);
      if (v === undefined)
        raiseIn(
          vm.micro ? 'NameError' : 'UnboundLocalError',
          'local variable referenced before assignment',
          `cannot access local variable '${name}' where it is not associated with a value`,
        );
      return v;
    };
  }
  // several values in a row, *these spread out: a generator that ends with an array
  row(list, scope) {
    const makes = list.map(e => [e.k === 'Star', this.expression(e.k === 'Star' ? e.of : e, scope)]),
      { vm } = this;
    return function* (f) {
      const out = [];
      for (const [several, make] of makes) {
        let v = make(f);
        if (isRunning(v)) v = yield* v;
        if (several) for (const x of yield* vm.listOf(v)) out.push(x);
        else out.push(v);
      }
      return out;
    };
  }
  Tuple({ items: list }, scope) {
    const row = this.row(list, scope);
    return function* (f) {
      return new Tuple(yield* row(f));
    };
  }
  List({ items: list }, scope) {
    return this.row(list, scope);
  }
  Set({ items: list }, scope) {
    const row = this.row(list, scope);
    return function* (f) {
      return new Group(yield* row(f));
    };
  }
  Dict({ pairs }, scope) {
    const makes = pairs.map(([k, v]) => [k && this.expression(k, scope), this.expression(v, scope)]);
    return function* (f) {
      const out = new Dict();
      for (const [key, value] of makes) {
        let k = key?.(f);
        if (isRunning(k)) k = yield* k;
        let v = value(f);
        if (isRunning(v)) v = yield* v;
        if (key) out.set(k, v);
        else for (const [a, b] of v.map.values()) out.set(a, b);
      }
      return out;
    };
  }
  Format({ parts }, scope) {
    const { vm } = this,
      makes = parts.map(part =>
        part.k === 'Str'
          ? { text: part.v }
          : {
              value: this.expression(part.value, scope),
              how: part.how,
              spec: part.spec && this.expression(part.spec, scope),
            },
      );
    return function* (f) {
      let out = '';
      for (const { text, value, how, spec } of makes) {
        if (!value) {
          out += text;
          continue;
        }
        let v = value(f);
        if (isRunning(v)) v = yield* v;
        if (how) v = how === 'r' ? reprOf(vm, v) : strOf(vm, v);
        if (isRunning(v)) v = yield* v;
        v = format(vm, v, spec ? yield* spec(f) : '');
        out += isRunning(v) ? yield* v : v;
      }
      return out;
    };
  }
  // a function of one or two values, without a generator as long as nothing needs one
  one(make, work) {
    const later = function* (v) {
      v = work(yield* v);
      return isRunning(v) ? yield* v : v;
    };
    return f => {
      const v = make(f);
      return isRunning(v) ? later(v) : work(v);
    };
  }
  two(first, second, work) {
    const later = function* (f, a, b, started) {
      if (isRunning(a)) a = yield* a;
      if (!started) b = second(f);
      if (isRunning(b)) b = yield* b;
      const v = work(a, b);
      return isRunning(v) ? yield* v : v;
    };
    return f => {
      const a = first(f);
      if (isRunning(a)) return later(f, a);
      const b = second(f);
      return isRunning(b) ? later(f, a, b, true) : work(a, b);
    };
  }
  Bin({ op, a, b }, scope) {
    const { vm } = this;
    return this.two(this.expression(a, scope), this.expression(b, scope), (x, y) => vm.binary(op, x, y));
  }
  Unary({ op, of }, scope) {
    const { vm } = this;
    return this.one(this.expression(of, scope), v => vm.unary(op, v));
  }
  Not({ of }, scope) {
    const { vm } = this;
    return this.one(this.expression(of, scope), v => {
      const t = vm.test(v);
      return isRunning(t)
        ? (function* () {
            return !(yield* t);
          })()
        : !t;
    });
  }
  Logic({ op, items: list }, scope) {
    const makes = this.all(list, scope),
      { vm } = this,
      last = makes.length - 1;
    return function* (f) {
      for (let i = 0; ; i++) {
        let v = makes[i](f);
        if (isRunning(v)) v = yield* v;
        if (i === last) return v;
        let t = vm.test(v);
        if (isRunning(t)) t = yield* t;
        if (t !== (op === 'and')) return v;
      }
    };
  }
  Compare({ first, rest }, scope) {
    const { vm } = this,
      start = this.expression(first, scope),
      steps = rest.map(([op, e]) => [op, this.expression(e, scope)]);
    if (steps.length === 1) return this.two(start, steps[0][1], (a, b) => vm.compare(steps[0][0], a, b));
    return function* (f) {
      let a = start(f);
      if (isRunning(a)) a = yield* a;
      for (const [op, make] of steps) {
        let b = make(f);
        if (isRunning(b)) b = yield* b;
        let yes = vm.compare(op, a, b);
        if (isRunning(yes)) yes = yield* yes;
        if (!truthy(yes)) return yes;
        a = b;
      }
      return true;
    };
  }
  'If?'({ when, yes, no }, scope) {
    const [ask, a, b] = this.all([when, yes, no], scope),
      { vm } = this;
    return function* (f) {
      let v = ask(f);
      if (isRunning(v)) v = yield* v;
      v = vm.test(v);
      if (isRunning(v)) v = yield* v;
      v = (v ? a : b)(f);
      return isRunning(v) ? yield* v : v;
    };
  }
  Walrus({ name, value }, scope) {
    const make = this.expression(value, scope),
      put = this.store({ k: 'Name', name }, scope.kind === 'comp' ? scope.home : scope, scope);
    return function* (f) {
      let v = make(f);
      if (isRunning(v)) v = yield* v;
      put(f, v);
      return v;
    };
  }
  Attr({ of, name }, scope) {
    const { vm } = this;
    return this.one(this.expression(of, scope), o => vm.attribute(o, name));
  }
  Slice({ from, to, step }, scope) {
    const makes = [from, to, step].map(e => (e ? this.expression(e, scope) : () => null));
    return function* (f) {
      const out = [];
      for (const make of makes) {
        const v = make(f);
        out.push(isRunning(v) ? yield* v : v);
      }
      return new Slice(...out);
    };
  }
  Item({ of, index }, scope) {
    const { vm } = this;
    return this.two(this.expression(of, scope), this.expression(index, scope), (o, i) => vm.item(o, i));
  }
  Call({ fn, args, named, line }, scope) {
    const { vm } = this,
      simple = args.every(e => e.k !== 'Star') && !named.length,
      makes = simple ? this.all(args, scope) : null,
      row = simple ? null : this.row(args, scope),
      keys = named.map(([key, e]) => [key, this.expression(e, scope)]),
      isMethod = fn.k === 'Attr',
      object = this.expression(isMethod ? fn.of : fn, scope);
    // super() knows its object from the function it stands in
    if (fn.k === 'Name' && fn.name === 'super' && !args.length) {
      let s = scope;
      while (s && s.kind !== 'function') s = s.up;
      const home = s?.up?.kind === 'class' ? s.up : null,
        self = s?.first;
      if (!home || !self) throw new PySyntax('super() only works inside a method of a class.', line);
      const me = this.Name({ name: self }, scope);
      return f => vm.superOf(home.made, me(f));
    }
    return function* (f) {
      let o = object(f);
      if (isRunning(o)) o = yield* o;
      let self;
      if (isMethod) {
        const found = vm.methodOf(o, fn.name);
        if (found) {
          self = o;
          o = found;
        } else {
          o = vm.attribute(o, fn.name);
          if (isRunning(o)) o = yield* o;
        }
      }
      let list, more;
      if (simple) {
        list = self === undefined ? [] : [self];
        for (const make of makes) {
          const v = make(f);
          list.push(isRunning(v) ? yield* v : v);
        }
      } else {
        list = yield* row(f);
        if (self !== undefined) list.unshift(self);
        more = new Map();
        for (const [key, make] of keys) {
          let v = make(f);
          if (isRunning(v)) v = yield* v;
          if (key) more.set(key, v);
          else for (const [k, x] of v.map.values()) more.set(k, x);
        }
        if (!more.size) more = undefined;
      }
      vm.cycles += CALL;
      const here = vm.line;
      let v = vm.call(o, list, more);
      if (isRunning(v)) v = yield* v;
      vm.line = here;
      if (vm.changed || vm.wait) yield; // the circuit has to follow first
      return v;
    };
  }
  Star({ line }) {
    throw new PySyntax('A * does not belong here.', line);
  }
  Lambda({ params, body, line }, scope) {
    return this.function({ name: '<lambda>', params, body: [{ k: 'return', line, value: body }], line }, scope);
  }
  Yield({ value, line }, scope) {
    const home = this.functionOf(scope, line),
      make = value && this.expression(value, scope);
    home.hands = true;
    return function* (f) {
      let v = make ? make(f) : null;
      if (isRunning(v)) v = yield* v;
      return (yield new Handed(v)) ?? null;
    };
  }
  From({ value, line, await: waits }, scope) {
    const home = this.functionOf(scope, line),
      make = this.expression(value, scope),
      { vm } = this;
    if (waits && !home.isAsync) throw new PySyntax('await only works inside async def.', line);
    home.hands = true;
    return function* (f) {
      let v = make(f);
      if (isRunning(v)) v = yield* v;
      if (waits && vm.has(v, '__await__')) {
        v = vm.method(v, '__await__');
        if (isRunning(v)) v = yield* v;
      }
      const from = yield* vm.iterator(v);
      for (let sent = null; ;) {
        let x = from.next(sent);
        if (isRunning(x)) x = yield* x;
        if (x === STOP) return from.value ?? null;
        sent = (yield new Handed(x)) ?? null;
      }
    };
  }
  functionOf(scope, line) {
    let s = scope;
    while (s.kind === 'comp') s = s.up;
    if (s.kind !== 'function') throw new PySyntax('yield and await only work inside a function.', line);
    return s;
  }
  Comp({ type, value, key, over }, scope) {
    const { vm } = this,
      inner = newScope('comp', scope);
    inner.home = scope.kind === 'comp' ? scope.home : scope;
    for (const { target } of over) for (const name of targetNames(target)) inner.names.add(name);
    const loops = over.map(({ target, over: source, when }, i) => ({
      put: this.store(target, inner),
      source: this.expression(source, i ? inner : scope),
      tests: this.all(when, inner),
    }));
    const make = this.expression(value, inner),
      makeKey = key && this.expression(key, inner);
    function* turn(f, i, out) {
      const { put, source, tests } = loops[i];
      let v = source(i ? f : f.up);
      if (isRunning(v)) v = yield* v;
      const from = yield* vm.iterator(v);
      next: for (;;) {
        vm.cycles += STEP;
        if (vm.cycles >= vm.until) yield;
        let x = from.next(null);
        if (isRunning(x)) x = yield* x;
        if (x === STOP) return;
        const done = put(f, x);
        if (isRunning(done)) yield* done;
        for (const test of tests) {
          let t = test(f);
          if (isRunning(t)) t = yield* t;
          if (!truthy(t)) continue next;
        }
        if (i + 1 < loops.length) yield* turn(f, i + 1, out);
        else {
          let k = makeKey?.(f);
          if (isRunning(k)) k = yield* k;
          let y = make(f);
          if (isRunning(y)) y = yield* y;
          const kept = out(y, k);
          if (kept) yield kept;
        }
      }
    }
    const frame = f => ({ vars: new Map(), up: f, globals: f.globals });
    if (type === 'generator')
      return f =>
        vm.generator(
          (function* () {
            yield* turn(frame(f), 0, y => new Handed(y));
            return null;
          })(),
          '<genexpr>',
        );
    return function* (f) {
      const out = type === 'list' ? [] : type === 'set' ? new Group() : new Dict();
      yield* turn(frame(f), 0, (y, k) => {
        if (type === 'list') {
          out.push(y);
          if (!(out.length & 1023)) roomFor(out.length);
        } else if (type === 'set') out.add(y);
        else out.set(k, y);
      });
      return out;
    };
  }

  // ---- storing ----
  // a function (frame, value) that puts it there; it may answer a generator. from: the scope the frame belongs to
  store(target, scope, from = scope) {
    const { vm } = this;
    if (target.k === 'Name') {
      const { name } = target,
        { up, global } = this.find(name, scope);
      let more = 0;
      for (let s = from; s !== scope; s = s.up) more++;
      if (global) return (f, v) => void f.globals.set(name, v);
      const steps = up + more;
      return (f, v) => {
        for (let n = steps; n; n--) f = f.up;
        f.vars.set(name, v);
      };
    }
    if (target.k === 'Attr') {
      const object = this.expression(target.of, scope);
      return function* (f, v) {
        let o = object(f);
        if (isRunning(o)) o = yield* o;
        const r = vm.setAttribute(o, target.name, v);
        if (isRunning(r)) yield* r;
      };
    }
    if (target.k === 'Item') {
      const object = this.expression(target.of, scope),
        index = this.expression(target.index, scope);
      return function* (f, v) {
        let o = object(f);
        if (isRunning(o)) o = yield* o;
        let i = index(f);
        if (isRunning(i)) i = yield* i;
        if (vm.has(o, '__setitem__')) {
          const r = vm.method(o, '__setitem__', i, v);
          if (isRunning(r)) yield* r;
        } else setItem(o, i, v);
      };
    }
    // a, *b = values
    const puts = target.items.map(e => this.store(e.k === 'Star' ? e.of : e, scope, from)),
      star = target.items.findIndex(e => e.k === 'Star');
    return function* (f, v) {
      const list = [...(yield* vm.listOf(v))],
        need = puts.length - (star >= 0 ? 1 : 0);
      if (list.length < need)
        raiseIn(
          'ValueError',
          `need more than ${list.length} values to unpack`,
          `not enough values to unpack (expected ${star < 0 ? '' : 'at least '}${need}, got ${list.length})`,
        );
      if (star < 0 && list.length > need) raise('ValueError', `too many values to unpack (expected ${need})`);
      if (star >= 0) list.splice(star, list.length - need, list.slice(star, star + list.length - need));
      for (let i = 0; i < puts.length; i++) {
        const r = puts[i](f, list[i]);
        if (isRunning(r)) yield* r;
      }
    };
  }
  remove(target, scope) {
    const { vm } = this;
    if (target.items) {
      const each = target.items.map(e => this.remove(e, scope));
      return function* (f) {
        for (const gone of each) yield* gone(f);
      };
    }
    if (target.k === 'Name') {
      const { up, global } = this.find(target.name, scope);
      return function* (f) {
        for (let n = up || 0; n; n--) f = f.up;
        if (!(global ? f.globals : f.vars).delete(target.name))
          raise('NameError', `name '${target.name}' isn't defined`);
      };
    }
    const object = this.expression(target.of, scope),
      index = target.k === 'Item' && this.expression(target.index, scope);
    return function* (f) {
      let o = object(f);
      if (isRunning(o)) o = yield* o;
      let i = index ? index(f) : target.name;
      if (isRunning(i)) i = yield* i;
      const r = index ? vm.deleteItem(o, i) : vm.deleteAttribute(o, i);
      if (isRunning(r)) yield* r;
    };
  }

  // ---- statements: each becomes { line, run(frame) } ----
  block(body, scope) {
    const { vm, own } = this,
      list = body
        .filter(s => s.k !== 'global' && s.k !== 'nonlocal')
        .map(s => ({ line: s.line, run: this[s.k](s, scope) }));
    return function* (f) {
      for (const { line, run } of list) {
        if (own) vm.line = line;
        vm.cycles += LINE;
        if (vm.asks || vm.changed || vm.cycles >= vm.until) yield;
        if (own && vm.watches && vm.halts(line)) yield;
        let r = run(f);
        if (isRunning(r)) r = yield* r;
        if (r === BREAK || r === CONTINUE || r instanceof Return) return r;
      }
    };
  }
  pass() {
    return () => {};
  }
  break() {
    return () => BREAK;
  }
  continue() {
    return () => CONTINUE;
  }
  expr({ value }, scope) {
    return this.expression(value, scope);
  }
  return({ value, line }, scope) {
    if (scope.kind !== 'function') throw new PySyntax('return only works inside a function.', line);
    const make = value ? this.expression(value, scope) : () => null;
    return this.one(make, v => new Return(v));
  }
  assign({ targets, value }, scope) {
    const make = this.expression(value, scope),
      puts = targets.map(t => this.store(t, scope));
    return function* (f) {
      let v = make(f);
      if (isRunning(v)) v = yield* v;
      for (const put of puts) {
        const r = put(f, v);
        if (isRunning(r)) yield* r;
      }
    };
  }
  augment({ op, target, value }, scope) {
    const { vm } = this,
      make = this.expression(value, scope);
    const change = function* (a, f) {
      let b = make(f);
      if (isRunning(b)) b = yield* b;
      const v = vm.augment(op, a, b);
      return isRunning(v) ? yield* v : v;
    };
    if (target.k === 'Name') {
      const get = this.expression(target, scope),
        put = this.store(target, scope);
      return function* (f) {
        put(f, yield* change(get(f), f));
      };
    }
    const object = this.expression(target.of, scope),
      index = target.k === 'Item' ? this.expression(target.index, scope) : () => target.name;
    return function* (f) {
      let o = object(f);
      if (isRunning(o)) o = yield* o;
      let i = index(f);
      if (isRunning(i)) i = yield* i;
      const isItem = target.k === 'Item';
      let a = isItem ? vm.item(o, i) : vm.attribute(o, i);
      if (isRunning(a)) a = yield* a;
      const v = yield* change(a, f),
        r = isItem ? vm.putItem(o, i, v) : vm.setAttribute(o, i, v);
      if (isRunning(r)) yield* r;
    };
  }
  del({ of }, scope) {
    return this.remove(of, scope);
  }
  assert({ value, message }, scope) {
    const { vm } = this,
      ask = this.expression(value, scope),
      say = message && this.expression(message, scope);
    return function* (f) {
      let v = ask(f);
      if (isRunning(v)) v = yield* v;
      v = vm.test(v);
      if (isRunning(v)) v = yield* v;
      if (v) return;
      let m = say?.(f);
      if (isRunning(m)) m = yield* m;
      raise('AssertionError', ...(m === undefined ? [] : [m]));
    };
  }
  raise({ value }, scope) {
    const { vm } = this,
      make = value && this.expression(value, scope);
    return function* (f) {
      if (!make) {
        if (!vm.handled.length) raise('RuntimeError', 'no active exception to reraise');
        throw new Raise(vm.handled.at(-1));
      }
      let v = make(f);
      if (isRunning(v)) v = yield* v;
      if (v instanceof Class) v = vm.call(v, []);
      if (isRunning(v)) v = yield* v;
      if (!v?.cls?.is?.(errors.BaseException)) raise('TypeError', 'exceptions must derive from BaseException');
      throw new Raise(v);
    };
  }
  import({ names }, scope) {
    const { vm, own } = this,
      jobs = names.map(({ module, as }) => ({
        module,
        top: !as,
        put: this.store({ k: 'Name', name: as || module.split('.')[0] }, scope),
      }));
    return function* (f) {
      for (const { module, top, put } of jobs) {
        const made = yield* vm.import(module, !own);
        put(f, top && module.includes('.') ? yield* vm.import(module.split('.')[0], !own) : made);
      }
    };
  }
  from({ module, names }, scope) {
    const { vm, own } = this;
    if (!names)
      return function* (f) {
        const { dict } = yield* vm.import(module, !own),
          into = scope.kind === 'module' ? f.globals : f.vars;
        for (const [name, v] of dict) if (!name.startsWith('_')) into.set(name, v);
      };
    const puts = names.map(({ name, as }) => [name, this.store({ k: 'Name', name: as }, scope)]);
    return function* (f) {
      const { dict } = yield* vm.import(module, !own);
      for (const [name, put] of puts) {
        if (!dict.has(name))
          raiseIn('ImportError', `can't import name ${name}`, `cannot import name '${name}' from '${module}'`);
        put(f, dict.get(name));
      }
    };
  }
  if({ branches, otherwise }, scope) {
    const { vm } = this,
      list = branches.map(({ when, body }) => [this.expression(when, scope), this.block(body, scope)]),
      last = otherwise && this.block(otherwise, scope);
    return function* (f) {
      for (const [ask, body] of list) {
        let v = ask(f);
        if (isRunning(v)) v = yield* v;
        v = vm.test(v);
        if (isRunning(v)) v = yield* v;
        if (v) return yield* body(f);
      }
      return last ? yield* last(f) : undefined;
    };
  }
  while({ when, body, otherwise, line }, scope) {
    const { vm, own } = this,
      ask = this.expression(when, scope),
      run = this.block(body, scope),
      last = otherwise && this.block(otherwise, scope);
    return function* (f) {
      for (;;) {
        vm.cycles += STEP;
        if (own) vm.line = line;
        let v = ask(f);
        if (isRunning(v)) v = yield* v;
        v = vm.test(v);
        if (isRunning(v)) v = yield* v;
        if (!v) break;
        const r = yield* run(f);
        if (r === BREAK) return undefined;
        if (r instanceof Return) return r;
      }
      return last ? yield* last(f) : undefined;
    };
  }
  for({ target, over, body, otherwise }, scope) {
    const { vm } = this,
      source = this.expression(over, scope),
      put = this.store(target, scope),
      run = this.block(body, scope),
      last = otherwise && this.block(otherwise, scope);
    return function* (f) {
      let v = source(f);
      if (isRunning(v)) v = yield* v;
      const from = yield* vm.iterator(v);
      for (;;) {
        vm.cycles += STEP;
        let x = from.next(null);
        if (isRunning(x)) x = yield* x;
        if (x === STOP) break;
        const done = put(f, x);
        if (isRunning(done)) yield* done;
        const r = yield* run(f);
        if (r === BREAK) return undefined;
        if (r instanceof Return) return r;
      }
      return last ? yield* last(f) : undefined;
    };
  }
  try({ body, handlers, otherwise, last }, scope) {
    const { vm } = this,
      run = this.block(body, scope),
      list = handlers.map(h => ({
        type: h.type && this.expression(h.type, scope),
        put: h.as && this.store({ k: 'Name', name: h.as }, scope),
        gone: h.as && this.remove({ k: 'Name', name: h.as }, scope),
        run: this.block(h.body, scope),
      })),
      fine = otherwise && this.block(otherwise, scope),
      end = last && this.block(last, scope);
    const attempt = function* (f) {
      let r;
      try {
        r = yield* run(f);
      } catch (thrown) {
        const e = vm.caught(thrown);
        for (const { type, put, gone, run: handle } of list) {
          if (type) {
            let t = type(f);
            if (isRunning(t)) t = yield* t;
            const types = t instanceof Tuple ? t.a : [t];
            if (!types.some(c => c instanceof Class && e.value.cls.is(c))) continue;
          }
          if (put) put(f, e.value);
          vm.handled.push(e.value);
          try {
            return yield* handle(f);
          } finally {
            vm.handled.pop();
            if (gone) yield* gone(f);
          }
        }
        throw e;
      }
      return r === undefined && fine ? yield* fine(f) : r;
    };
    if (!end) return attempt;
    return function* (f) {
      let r;
      try {
        r = yield* attempt(f);
      } catch (e) {
        throw vm.caught(e); // keeps the line it happened in
      } finally {
        // a return in here replaces the one above
        if (!vm.over) {
          const other = yield* end(f);
          if (other !== undefined) return other;
        }
      }
      return r;
    };
  }
  with({ items: list, body }, scope) {
    const { vm } = this,
      [{ value, as }, ...others] = list,
      make = this.expression(value, scope),
      put = as && this.store(as, scope),
      run = others.length ? this.with({ items: others, body }, scope) : this.block(body, scope);
    return function* (f) {
      let o = make(f);
      if (isRunning(o)) o = yield* o;
      let v = vm.method(o, '__enter__');
      if (isRunning(v)) v = yield* v;
      if (put) {
        const done = put(f, v);
        if (isRunning(done)) yield* done;
      }
      let r;
      try {
        r = run(f);
        if (isRunning(r)) r = yield* r;
      } catch (thrown) {
        const e = vm.caught(thrown);
        let kept = vm.method(o, '__exit__', e.value.cls, e.value, null);
        if (isRunning(kept)) kept = yield* kept;
        if (!truthy(kept)) throw e;
        return undefined;
      }
      const left = vm.method(o, '__exit__', null, null, null);
      if (isRunning(left)) yield* left;
      return r;
    };
  }
  // a function (frame) that makes the function; its usual values are worked out now
  function({ name, params, body, line, isAsync }, scope) {
    const inner = newScope('function', scope);
    inner.isAsync = isAsync;
    inner.first = params.names[0]?.name;
    for (const { name: n } of [...params.names, ...params.keys]) inner.names.add(n);
    for (const n of [params.rest, params.more]) if (n) inner.names.add(n);
    collect(body, inner);
    const code = {
      name,
      line,
      names: params.names.map(p => p.name),
      keys: params.keys.map(p => p.name),
      rest: params.rest,
      more: params.more,
      needed: params.names.filter(p => !p.usual).length,
      run: this.block(body, inner),
      own: this.own,
      hands: inner.hands || isAsync,
      isAsync,
    };
    const usual = params.names.filter(p => p.usual).map(p => this.expression(p.usual, scope)),
      keys = params.keys.map(p => (p.usual ? this.expression(p.usual, scope) : null)),
      shares = scope.kind !== 'module';
    return function* (f) {
      const values = [];
      for (const make of [...usual, ...keys]) {
        const v = make?.(f);
        values.push(isRunning(v) ? yield* v : v);
      }
      return new Func(code, shares ? f : null, f.globals, values.slice(0, usual.length), values.slice(usual.length));
    };
  }
  decorate(make, decorators, put, scope) {
    const { vm } = this,
      list = this.all(decorators, scope);
    return function* (f) {
      const fns = [];
      for (const decorator of list) {
        const d = decorator(f);
        fns.push(isRunning(d) ? yield* d : d);
      }
      let v = yield* make(f);
      for (const fn of fns.reverse()) {
        v = vm.call(fn, [v]);
        if (isRunning(v)) v = yield* v;
      }
      put(f, v);
    };
  }
  def(s, scope) {
    // @x.setter keeps the property it belongs to
    return this.decorate(this.function(s, scope), s.decorators, this.store({ k: 'Name', name: s.name }, scope), scope);
  }
  class({ name, bases, body, decorators }, scope) {
    const { vm } = this,
      inner = newScope('class', scope);
    collect(body, inner);
    inner.made = { cls: null };
    const row = this.row(bases, scope),
      run = this.block(body, inner),
      noted = body.flatMap(s => s.noted ?? []),
      // each run of the class statement makes a new class; super() asks for the one its method belongs to
      make = function* (f) {
        const parents = yield* row(f),
          frame = { vars: new Map(), up: f, globals: f.globals };
        for (const base of parents)
          if (!(base instanceof Class)) raise('TypeError', `a base is a ${nameOfType(base)}, not a class`);
        yield* run(frame);
        if (noted.length && !vm.micro) frame.vars.set('__annotations__', new Dict(noted.map(n => [n, null])));
        const cls = new Class(
          name,
          parents.filter(base => base !== vm.object),
          frame.vars,
        );
        inner.made.cls = cls;
        for (const base of cls.line) base.born?.(cls);
        return cls;
      };
    return this.decorate(make, decorators, this.store({ k: 'Name', name }, scope), scope);
  }
}
// Compiles a module. Returns run(frame), a generator; frame: { vars, globals, up }.
export function compilePython(vm, text, own = true) {
  const compiler = new Compiler(vm, own),
    scope = newScope('module', null);
  return compiler.block(parsePython(text), scope);
}
