// The module re: patterns for text, in the way Python writes them.
import { native, take } from './pymodules.mjs';
import { Bytes, Dict, Instance, Tuple, intOf, isRunning, raise, raiseIn, textOf } from './pyvalues.mjs';

const FLAGS = { IGNORECASE: 2, MULTILINE: 8, DOTALL: 16, VERBOSE: 64, ASCII: 256 };
// the same pattern for JavaScript
function translate(text, flags) {
  if (flags & FLAGS.VERBOSE)
    text = text.replace(/\\[\s\S]|\[(?:\\.|[^\]])*\]|\s+|#[^\n]*/g, m => (/^[\\[]/.test(m) ? m : ''));
  return text.replace(/\\[\s\S]|\[\^?\]?(?:\\.|[^\]\\])*\]|\(\?P<|\(\?P=(\w+)\)|\$/g, (m, name) => {
    if (m === '\\Z') return '$(?![\\s\\S])';
    if (m === '\\A') return '(?<![\\s\\S])';
    if (m === '(?P<') return '(?<';
    if (name) return `\\k<${name}>`;
    if (m === '$') return flags & FLAGS.MULTILINE ? '$' : '(?=\\n?(?![\\s\\S]))';
    if (m[0] === '[') return m.replace(/^(\[\^?)\]/, '$1\\]').replace(/(?<=.)\[(?!.*$)/, '\\[');
    return m;
  });
}
export const re = vm => {
  const plain = v => (v instanceof Bytes ? String.fromCharCode(...v.b) : textOf(v)),
    like = (s, v) => (v instanceof Bytes && s !== null ? new Bytes(Uint8Array.from(s, c => c.charCodeAt(0))) : s);
  const Match = native('Match', {
    group: (_, [self, ...which]) => {
      const list = (which.length ? which : [0]).map(k => part(self, k));
      return list.length === 1 ? list[0] : new Tuple(list);
    },
    groups: (_, [self, usual = null]) => new Tuple(self.m.slice(1).map(s => like(s ?? null, self.text) ?? usual)),
    __getitem__: (_, [self, k]) => part(self, k),
    ...(vm.micro
      ? {}
      : {
          groupdict: (_, [self]) => new Dict(Object.entries(self.m.groups || {}).map(([k, s]) => [k, s ?? null])),
        }),
    start: (_, [self, k = 0]) => place(self, k)[0],
    end: (_, [self, k = 0]) => place(self, k)[1],
    span: (_, [self, k = 0]) => new Tuple([...place(self, k)]),
    __repr__: (_, [self]) =>
      vm.micro
        ? `<match num=${self.m.length}>`
        : `<re.Match object; span=(${self.m.indices[0].join(', ')}), match='${self.m[0]}'>`,
  });
  const part = ({ m, text }, k) => {
    const s = typeof k === 'string' ? m.groups?.[k] : m[intOf(k)];
    if (s === undefined && !(typeof k === 'string' ? m.groups && k in m.groups : intOf(k) < m.length))
      raise('IndexError', vm.micro ? intOf(k) : 'no such group');
    return like(s ?? null, text);
  };
  const place = ({ m }, k) => (typeof k === 'string' ? m.indices.groups[k] : m.indices[intOf(k)]) ?? [-1, -1];
  // how: '' anywhere, 'y' at the start, 'full' the whole text
  const find = (self, v, how = '', from = 0) => {
    const text = plain(v),
      of = how === 'full' ? `(?:${self.source})(?![\\s\\S])` : self.source,
      r = new RegExp(of, self.flags + 'd' + (how ? 'y' : 'g'));
    r.lastIndex = intOf(from);
    const m = r.exec(text);
    vm.cycles += 1600 + text.length * 32;
    return m && Object.assign(new Instance(Match), { m, text: v, attrs: new Map([['string', v]]) });
  };
  const all = (self, v) => {
    vm.cycles += 1600 + plain(v).length * 32;
    return [...plain(v).matchAll(new RegExp(self.source, self.flags + 'dg'))];
  };
  const Pattern = native('Pattern', {
    match: (_, [self, text, from]) => find(self, text, 'y', from),
    search: (_, [self, text, from]) => find(self, text, '', from),
    split(_, [self, v, most = 0]) {
      const text = plain(v),
        out = [];
      let at = 0;
      for (const m of all(self, v)) {
        if (most && out.length >= most) break;
        out.push(like(text.slice(at, m.index), v), ...m.slice(1).map(s => like(s ?? null, v)));
        at = m.index + m[0].length;
      }
      return [...out, like(text.slice(at), v)];
    },
    *sub(_, [self, by, v, most = 0]) {
      return (yield* replaced(self, by, v, most))[0];
    },
    ...(vm.micro
      ? {}
      : {
          fullmatch: (_, [self, text]) => find(self, text, 'full'),
          findall: (_, [self, v]) =>
            all(self, v).map(m =>
              m.length === 1
                ? like(m[0], v)
                : m.length === 2
                  ? like(m[1] ?? '', v)
                  : new Tuple(m.slice(1).map(s => like(s ?? '', v))),
            ),
          finditer: (_, [self, v]) =>
            vm.iterator(all(self, v).map(m => Object.assign(new Instance(Match), { m, text: v }))),
          *subn(_, [self, by, v, most = 0]) {
            return new Tuple(yield* replaced(self, by, v, most));
          },
        }),
  });
  function* replaced(self, by, v, most) {
    const text = plain(v);
    let out = '',
      at = 0,
      n = 0;
    for (const m of all(self, v)) {
      if (most && n >= most) break;
      n++;
      let s;
      if (typeof by === 'string' || by instanceof Bytes)
        s = plain(by).replace(/\\(?:g<(\w+)>|(\d)|(n)|(\\))/g, (_, name, digit, line) =>
          line
            ? '\n'
            : (name ?? digit) === undefined
              ? '\\'
              : ((/^\d+$/.test(name ?? digit) ? m[name ?? digit] : m.groups?.[name]) ?? ''),
        );
      else {
        s = vm.call(by, [Object.assign(new Instance(Match), { m, text: v })]);
        if (isRunning(s)) s = yield* s;
        s = plain(s);
      }
      out += text.slice(at, m.index) + s;
      at = m.index + m[0].length;
    }
    return [like(out + text.slice(at), v), n];
  }
  const compile = (pattern, flags = 0) => {
    if (pattern instanceof Instance) return pattern;
    const n = intOf(flags),
      self = Object.assign(new Instance(Pattern), {
        flags: (n & 2 ? 'i' : '') + (n & 8 ? 'm' : '') + (n & 16 ? 's' : ''),
      });
    try {
      self.source = translate(plain(pattern), n);
      new RegExp(self.source, self.flags);
    } catch (e) {
      raiseIn('ValueError', 'error in regex', `this pattern cannot be read: ${e.message.replace(/^.*: /, '')}`);
    }
    self.attrs.set('pattern', pattern);
    return self;
  };
  const names = vm.micro
    ? ['match', 'search', 'sub']
    : ['match', 'search', 'sub', 'subn', 'split', 'fullmatch', 'findall', 'finditer'];
  const direct = name => (_, args, named) => {
    const swaps = /^sub/.test(name),
      [pattern, ...rest] = take(
        args,
        named,
        swaps
          ? ['pattern', 'repl', 'string', 'count', 'flags']
          : ['pattern', 'string', ...(name === 'split' ? ['maxsplit'] : []), 'flags'],
        { flags: 0, count: 0, maxsplit: 0 },
      ),
      flags = rest.pop();
    return vm.method(compile(pattern, flags), name, ...rest);
  };
  return {
    compile: (_, [pattern, flags]) => compile(pattern, flags),
    ...Object.fromEntries(names.map(name => [name, direct(name)])),
    ...(vm.micro
      ? { DEBUG: 128 }
      : {
          ...FLAGS,
          I: 2,
          M: 8,
          S: 16,
          X: 64,
          escape: (_, [s]) => textOf(s).replace(/[^\w\s]|\s/g, c => (/[!"%',/:;<=>@`_]/.test(c) ? c : '\\' + c)),
        }),
  };
};
