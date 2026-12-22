// Reads Python: text to tokens, and tokens to a tree of what the program says.

export class PySyntax extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}
const OPS =
  /^(?:\*\*=|\/\/=|>>=|<<=|\.\.\.|->|:=|\*\*|\/\/|<<|>>|<=|>=|==|!=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|@=|[-+*/%&|^~<>=()[\]{},:.;@])/;
const NUMBER =
  /^(?:0[xX](?:_?[0-9a-fA-F])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:\d(?:_?\d)*)?\.\d(?:_?\d)*(?:[eE][-+]?\d+)?|\d(?:_?\d)*\.?(?:[eE][-+]?\d+)?)/;
const NAME = /^[A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*/;
const TEXT = /^([rRbBfFuU]{0,2})('''|"""|'|")/;
export const PY_KEYWORDS =
  /^(False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)$/;

// Pieces of the text: { t: 'ws' | 'nl' | 'com' | 'str' | 'num' | 'id' | 'op' | 'bad', v, line }. Joined, they are the text again.
export function scanPython(text) {
  const out = [];
  let at = 0,
    line = 1;
  const take = (t, v) => {
    out.push({ t, v, line });
    at += v.length;
    for (const c of v) if (c === '\n') line++;
  };
  while (at < text.length) {
    const rest = text.slice(at, at + 400),
      c = rest[0];
    let m;
    if (c === '\n') take('nl', c);
    else if ((m = /^(?:[ \t\r\f]|\\\r?\n)+/.exec(rest))) take('ws', m[0]);
    else if (c === '#') take('com', /^[^\n]*/.exec(text.slice(at))[0]);
    else if ((m = TEXT.exec(rest))) {
      const [open, , quote] = m;
      let end = at + open.length;
      while (end < text.length && !text.startsWith(quote, end)) {
        if (quote.length === 1 && text[end] === '\n') break;
        end += text[end] === '\\' ? 2 : 1;
      }
      const closed = text.startsWith(quote, end) && end < text.length;
      take(closed ? 'str' : 'bad', text.slice(at, closed ? end + quote.length : Math.min(end, text.length)));
    } else if ((m = NUMBER.exec(rest))) take('num', m[0]);
    else if ((m = NAME.exec(rest))) take('id', m[0]);
    else if ((m = OPS.exec(rest))) take('op', m[0]);
    else take('bad', c);
  }
  return out;
}

const ESCAPES = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', a: '\x07', b: '\b', f: '\f', v: '\v' };
const unescape = (body, line) =>
  body.replace(/\\(\r?\n|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[0-7]{1,3}|[\s\S])/g, (all, e) => {
    if (/^\r?\n$/.test(e)) return '';
    if (/^[xuU]./.test(e)) return String.fromCodePoint(parseInt(e.slice(1), 16));
    if (/^[xuU]$/.test(e)) throw new PySyntax('This escape in the text is not finished.', line);
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    return ESCAPES[e] ?? all;
  });

// tokens for the parser: without spaces and comments, with the start and end of each block
function tokens(text) {
  const out = [],
    indents = [0],
    open = [];
  let depth = 0,
    first = true,
    indent = 0;
  const push = (t, v, line) => out.push({ t, v, line });
  const pieces = scanPython(text);
  for (const { t, v, line } of pieces) {
    if (t === 'nl') {
      if (!first && !depth) push('nl', '\n', line);
      if (!depth) {
        first = true;
        indent = 0;
      }
      continue;
    }
    if (t === 'ws' && first && !depth) {
      for (const c of v) indent = c === '\t' ? (indent + 8) & ~7 : c === ' ' ? indent + 1 : indent;
      continue;
    }
    if (t === 'ws' || t === 'com') continue;
    if (t === 'bad')
      throw new PySyntax(
        /^[rbfuRBFU]*['"]/.test(v) ? 'This text has no closing quote.' : `The sign ${v} does not belong here.`,
        line,
      );
    if (first) {
      first = false;
      if (indent > indents.at(-1)) {
        indents.push(indent);
        push('in', '', line);
      } else
        while (indent < indents.at(-1)) {
          indents.pop();
          if (indent > indents.at(-1))
            throw new PySyntax('This line does not line up with any line above (IndentationError).', line);
          push('out', '', line);
        }
    }
    if (/^[([{]$/.test(v) && t === 'op') {
      depth++;
      open.push([v, line]);
    }
    if (/^[)\]}]$/.test(v) && t === 'op') {
      depth = Math.max(0, depth - 1);
      open.pop();
    }
    push(t, v, line);
  }
  if (open.length) throw new PySyntax(`The bracket ${open.at(-1)[0]} is never closed.`, open.at(-1)[1]);
  const line = pieces.at(-1)?.line ?? 1;
  if (!first) push('nl', '\n', line);
  while (indents.length > 1) {
    indents.pop();
    push('out', '', line);
  }
  push('end', '', line);
  return out;
}

const BINARY = [[/^\|$/], [/^\^$/], [/^&$/], [/^(<<|>>)$/], [/^[-+]$/], [/^(\*|\/|\/\/|%|@)$/]].map(([test]) => test);
const COMPARE = /^(<|>|==|>=|<=|!=)$/;

// Returns a list of statements. Every node has k (its kind) and line.
export function parsePython(text) {
  let list = tokens(text),
    at = 0;
  const peek = () => list[at],
    next = () => list[at++],
    is = v => (list[at].t === 'op' || list[at].t === 'id') && list[at].v === v,
    eat = v => is(v) && (at++, true);
  const fail = (message, token = peek()) => {
    throw new PySyntax(message, token.line);
  };
  const seen = ({ t, v }) => (t === 'nl' || t === 'end' ? 'the end of the line' : t === 'in' ? 'a deeper line' : v);
  const need = v => {
    if (!eat(v)) fail(`Expected ${v}, but there is ${seen(peek())} (SyntaxError).`);
  };
  const name = () => {
    const token = next();
    if (token.t !== 'id' || PY_KEYWORDS.test(token.v)) fail(`Expected a name, but there is ${seen(token)}.`, token);
    return token.v;
  };
  const node = (k, line, more) => ({ k, line, ...more });

  // ---- expressions ----
  function number(v, line) {
    const plain = v.replaceAll('_', '');
    if (/^0[xob]/i.test(plain)) {
      const big = BigInt(plain);
      return node('Num', line, { v: Number.isSafeInteger(Number(big)) ? Number(big) : big });
    }
    if (/[.eE]/.test(plain)) return node('Real', line, { v: Number(plain) });
    if (/^0\d*[1-9]/.test(plain)) fail('A number does not start with 0. Write 0o in front of an octal one.');
    return node('Num', line, { v: Number.isSafeInteger(Number(plain)) ? Number(plain) : BigInt(plain) });
  }
  // the fields of an f-string
  function format(body, line, raw) {
    const parts = [];
    let word = '',
      i = 0;
    const flush = () => {
      if (word) parts.push(node('Str', line, { v: raw ? word : unescape(word, line) }));
      word = '';
    };
    while (i < body.length) {
      const c = body[i];
      if ((c === '{' || c === '}') && body[i + 1] === c) {
        word += c;
        i += 2;
      } else if (c === '}') fail('A } in an f-string has no {. Write }} for the sign itself.');
      else if (c === '{') {
        flush();
        let depth = 0,
          quote = '',
          j = i + 1;
        for (; j < body.length; j++) {
          const d = body[j];
          if (quote) {
            if (d === quote) quote = '';
          } else if (d === '"' || d === "'") quote = d;
          else if ('([{'.includes(d)) depth++;
          else if (depth && ')]}'.includes(d)) depth--;
          else if (!depth && (d === '}' || d === ':' || (d === '!' && body[j + 1] !== '='))) break;
        }
        if (j >= body.length) fail('A { in an f-string has no }.');
        let code = body.slice(i + 1, j),
          how = '',
          spec = null;
        const shown = /^(.*[^=!<>])=\s*$/s.exec(code);
        if (shown) {
          parts.push(node('Str', line, { v: code }));
          code = shown[1];
        }
        if (body[j] === '!') {
          how = body[j + 1];
          j += 2;
        }
        if (body[j] === ':') {
          let k = ++j;
          for (depth = 0; k < body.length && (depth || body[k] !== '}'); k++)
            depth += body[k] === '{' ? 1 : body[k] === '}' ? -1 : 0;
          spec = format(body.slice(j, k), line, true);
          j = k;
        }
        if (!code.trim()) fail('There is nothing between { and } in this f-string.');
        const [mine, here] = [list, at];
        list = tokens(`(${code})`).map(token => ({ ...token, line }));
        at = 0;
        const value = expressions();
        if (peek().t !== 'nl') fail('This f-string has something in { } that is not an expression.');
        [list, at] = [mine, here];
        parts.push(node('Field', line, { value, how: how || (shown && !spec ? 'r' : ''), spec }));
        i = j + 1;
      } else {
        if (c === '\\' && !raw) word += c + (body[++i] ?? '');
        else word += c;
        i++;
      }
    }
    flush();
    return node('Format', line, { parts });
  }
  function string() {
    const { line } = peek(),
      parts = [];
    let bytes = null;
    while (peek().t === 'str') {
      const { v } = next(),
        [open, prefix, quote] = TEXT.exec(v),
        body = v.slice(open.length, -quote.length).replaceAll('\r\n', '\n'),
        raw = /r/i.test(prefix),
        isBytes = /b/i.test(prefix);
      if (bytes !== null && bytes !== isBytes) fail('Text and bytes cannot be joined.');
      bytes = isBytes;
      parts.push(
        /f/i.test(prefix)
          ? format(body, line, raw)
          : node('Str', line, { v: raw ? body : unescape(isBytes ? body.replace(/\\[uU]/g, '\\$&') : body, line) }),
      );
    }
    if (bytes) return node('Bytes', line, { v: parts.map(part => part.v).join('') });
    if (parts.every(part => part.k === 'Str')) return node('Str', line, { v: parts.map(part => part.v).join('') });
    return node('Format', line, { parts: parts.flatMap(part => (part.k === 'Str' ? part : part.parts)) });
  }
  // for x in y if z, once or several times
  function clauses() {
    const out = [];
    while (is('for') || (is('async') && list[at + 1].v === 'for')) {
      if (is('async')) fail('async for is not supported here.');
      next();
      const target = targets('in');
      need('in');
      const over = or(),
        when = [];
      while (eat('if')) when.push(or());
      out.push({ target, over, when });
    }
    return out;
  }
  function atom() {
    const token = peek(),
      { t, v, line } = token;
    if (t === 'num') return number(next().v, line);
    if (t === 'str') return string();
    if (t === 'id') {
      if (v === 'None' || v === 'True' || v === 'False') {
        next();
        return node('Const', line, { v: v === 'None' ? null : v === 'True' });
      }
      if (PY_KEYWORDS.test(v)) fail(`${v} does not belong here (SyntaxError).`);
      next();
      return node('Name', line, { name: v });
    }
    if (eat('(')) {
      if (eat(')')) return node('Tuple', line, { items: [] });
      if (is('yield')) {
        const value = yielded();
        need(')');
        return value;
      }
      const one = item();
      if (is('for')) {
        const over = clauses();
        need(')');
        return node('Comp', line, { type: 'generator', value: one, over });
      }
      if (!is(',')) {
        if (one.k === 'Star') fail('A * does not belong here.', token);
        need(')');
        return { ...one, wrapped: true };
      }
      const items = [one];
      while (eat(',')) if (!is(')')) items.push(item());
      need(')');
      return node('Tuple', line, { items, wrapped: true });
    }
    if (eat('[')) {
      if (eat(']')) return node('List', line, { items: [] });
      const items = [item()];
      if (is('for')) {
        const over = clauses();
        need(']');
        return node('Comp', line, { type: 'list', value: items[0], over });
      }
      while (eat(',')) if (!is(']')) items.push(item());
      need(']');
      return node('List', line, { items });
    }
    if (eat('{')) {
      if (eat('}')) return node('Dict', line, { pairs: [] });
      const pair = () => {
        if (eat('**')) return [null, or()];
        const key = item();
        return eat(':') ? [key, test()] : [key];
      };
      const pairs = [pair()],
        isDict = pairs[0].length === 2;
      if (is('for')) {
        const over = clauses();
        need('}');
        return node('Comp', line, { type: isDict ? 'dict' : 'set', value: pairs[0].at(-1), key: pairs[0][0], over });
      }
      while (eat(',')) if (!is('}')) pairs.push(pair());
      need('}');
      if (pairs.some(p => (p.length === 2) !== isDict)) fail('A value is missing in this dictionary.', token);
      return isDict ? node('Dict', line, { pairs }) : node('Set', line, { items: pairs.map(([v]) => v) });
    }
    if (eat('...')) return node('Const', line, { v: null });
    return fail(`Did not expect ${seen(token)} here (SyntaxError).`);
  }
  function subscript() {
    const { line } = peek(),
      part = () => (is(':') || is(']') || is(',') ? null : test()),
      one = () => {
        const from = part();
        if (!eat(':')) return from;
        const to = part(),
          step = eat(':') ? part() : null;
        return node('Slice', line, { from, to, step });
      };
    const first = one();
    if (!is(',')) return first ?? fail('An index is missing between [ and ].');
    const items = [first];
    while (eat(',')) if (!is(']')) items.push(one());
    return node('Tuple', line, { items });
  }
  function args() {
    const out = { args: [], named: [] };
    while (!is(')')) {
      if (eat('**')) out.named.push([null, test()]);
      else if (is('*')) out.args.push(item());
      else if (peek().t === 'id' && list[at + 1].t === 'op' && list[at + 1].v === '=') {
        const key = name();
        next();
        out.named.push([key, test()]);
      } else {
        const { line } = peek(),
          value = item();
        if (is('for')) out.args.push(node('Comp', line, { type: 'generator', value, over: clauses() }));
        else {
          if (out.named.length) fail('A value without a name does not come after one with a name.');
          out.args.push(value);
        }
      }
      if (!eat(',')) break;
    }
    need(')');
    return out;
  }
  function trailers() {
    if (is('await')) {
      const { line } = next();
      return node('From', line, { value: trailers(), await: true });
    }
    let e = atom();
    for (;;) {
      const { line } = peek();
      if (eat('(')) e = node('Call', line, { fn: e, ...args() });
      else if (eat('[')) {
        const index = subscript();
        need(']');
        e = node('Item', line, { of: e, index });
      } else if (eat('.')) e = node('Attr', line, { of: e, name: name() });
      else return e;
    }
  }
  function power() {
    const base = trailers(),
      { line } = peek();
    return eat('**') ? node('Bin', line, { op: '**', a: base, b: unary() }) : base;
  }
  function unary() {
    const { line, v, t } = peek();
    if (t === 'op' && /^[-+~]$/.test(v)) {
      next();
      const of = unary();
      if (v === '-' && (of.k === 'Num' || of.k === 'Real') && !of.wrapped && (of.v || of.k === 'Real'))
        return { ...of, v: -of.v };
      return node('Unary', line, { op: v, of });
    }
    return power();
  }
  function binary(level = 0) {
    if (level === BINARY.length) return unary();
    let a = binary(level + 1);
    while (peek().t === 'op' && BINARY[level].test(peek().v)) {
      const { v, line } = next();
      a = node('Bin', line, { op: v, a, b: binary(level + 1) });
    }
    return a;
  }
  function comparison() {
    const first = binary(),
      { line } = peek(),
      rest = [];
    for (;;) {
      let op = null;
      if (peek().t === 'op' && COMPARE.test(peek().v)) op = next().v;
      else if (eat('in')) op = 'in';
      else if (is('not') && list[at + 1].v === 'in') {
        at += 2;
        op = 'not in';
      } else if (eat('is')) op = eat('not') ? 'is not' : 'is';
      if (!op) return rest.length ? node('Compare', line, { first, rest }) : first;
      rest.push([op, binary()]);
    }
  }
  function not() {
    const { line } = peek();
    return eat('not') ? node('Not', line, { of: not() }) : comparison();
  }
  const chain = (word, below) => () => {
    const { line } = peek(),
      items = [below()];
    while (eat(word)) items.push(below());
    return items.length > 1 ? node('Logic', line, { op: word, items }) : items[0];
  };
  const and = chain('and', not),
    or = chain('or', and);
  function lambda() {
    const { line } = next(),
      params = parameters(':');
    need(':');
    return node('Lambda', line, { params, body: test() });
  }
  function test() {
    if (is('lambda')) return lambda();
    const value = or(),
      { line } = peek();
    if (!eat('if')) return value;
    const when = or();
    need('else');
    return node('If?', line, { when, yes: value, no: test() });
  }
  // an element of a list or call: an expression, *several, or name := value
  function item() {
    const { line } = peek();
    if (eat('*')) return node('Star', line, { of: or() });
    const e = test();
    if (is(':=')) {
      if (e.k !== 'Name') fail(':= needs a name on its left.');
      next();
      return node('Walrus', line, { name: e.name, value: test() });
    }
    return e;
  }
  const ends = () =>
    ['nl', 'end'].includes(peek().t) || /^([)\]}:;=]|[-+*/%&|^@]=|\/\/=|\*\*=|<<=|>>=)$/.test(peek().v);
  // one expression, or several with commas between them, which make a tuple
  function expressions() {
    const { line } = peek(),
      first = item();
    if (!is(',')) return first.k === 'Star' ? fail('A * does not belong here.') : first;
    const items = [first];
    while (eat(',')) if (!ends()) items.push(item());
    return node('Tuple', line, { items });
  }
  function yielded() {
    const { line } = next();
    if (eat('from')) return node('From', line, { value: test() });
    return node('Yield', line, { value: ends() ? null : expressions() });
  }
  // names a loop or `with` gives a value to
  function targets(stop) {
    const { line } = peek(),
      one = () => (is('*') ? (next(), node('Star', line, { of: trailers() })) : trailers()),
      first = one();
    if (!is(',')) return target(first);
    const items = [first];
    while (eat(',')) if (!is(stop)) items.push(one());
    return target(node('Tuple', line, { items }));
  }
  function target(e) {
    if (e.k === 'Tuple' || e.k === 'List') e.items.forEach(target);
    else if (e.k === 'Star') target(e.of);
    else if (!['Name', 'Attr', 'Item'].includes(e.k)) {
      const what =
        e.k === 'Call'
          ? 'the result of a call'
          : e.k === 'Compare'
            ? 'a comparison. One = gives a value, == compares'
            : 'this';
      throw new PySyntax(`Nothing can be stored in ${what} (SyntaxError).`, e.line);
    }
    return e;
  }
  function parameters(stop) {
    const out = { names: [], rest: null, keys: [], more: null },
      hint = () => stop === ')' && eat(':') && test();
    let keysOnly = false;
    while (!is(stop)) {
      if (eat('**')) {
        out.more = name();
        hint();
      } else if (eat('*')) {
        keysOnly = true;
        if (!is(',')) {
          out.rest = name();
          hint();
        }
      } else if (!eat('/')) {
        const param = { name: name(), usual: null };
        hint();
        if (eat('=')) param.usual = test();
        else if (!keysOnly && out.names.at(-1)?.usual)
          fail(`${param.name} needs a usual value, as the one before it has one.`);
        (keysOnly ? out.keys : out.names).push(param);
      }
      if (!eat(',')) break;
    }
    return out;
  }

  // ---- statements ----
  const endLine = () => {
    if (eat(';')) return void (peek().t === 'nl' && next());
    if (peek().t === 'nl') next();
    else if (peek().t !== 'end') fail(`Did not expect ${seen(peek())} here (SyntaxError).`);
  };
  function block(of) {
    if (is('=')) fail('One = stores a value. Write == to compare.');
    if (!eat(':')) fail(`A : is missing after ${of} (SyntaxError).`, list[at - 1] ?? peek());
    if (peek().t !== 'nl') {
      // on the same line
      const { line } = peek(),
        body = [];
      do body.push(...small());
      while (peek().line === line && !['nl', 'end', 'in', 'out'].includes(peek().t) && list[at - 1].v === ';');
      return body;
    }
    next();
    if (peek().t !== 'in') fail(`The lines that belong to ${of} have to stand further right (IndentationError).`);
    next();
    const body = [];
    while (peek().t !== 'out' && peek().t !== 'end') body.push(...statement());
    if (peek().t === 'out') next();
    return body;
  }
  const dotted = () => {
    let s = name();
    while (eat('.')) s += '.' + name();
    return s;
  };
  function small() {
    const { line, v, t } = peek();
    const make = (k, more) => {
      endLine();
      return [node(k, line, more)];
    };
    if (t === 'id')
      switch (v) {
        case 'pass':
        case 'break':
        case 'continue':
          next();
          return make(v);
        case 'return':
          next();
          return make('return', { value: ends() ? null : expressions() });
        case 'raise': {
          next();
          const value = ends() ? null : test();
          if (eat('from')) test();
          return make('raise', { value });
        }
        case 'global':
        case 'nonlocal': {
          next();
          const names = [name()];
          while (eat(',')) names.push(name());
          return make(v, { names });
        }
        case 'del':
          next();
          return make('del', { of: target(expressions()) });
        case 'assert': {
          next();
          const value = test();
          return make('assert', { value, message: eat(',') ? test() : null });
        }
        case 'import': {
          next();
          const names = [];
          do {
            const module = dotted();
            names.push({ module, as: eat('as') ? name() : null });
          } while (eat(','));
          return make('import', { names });
        }
        case 'from': {
          next();
          const module = dotted();
          need('import');
          if (eat('*')) return make('from', { module, names: null });
          const inside = eat('('),
            names = [];
          do {
            if (inside && is(')')) break;
            const from = name();
            names.push({ name: from, as: eat('as') ? name() : from });
          } while (eat(','));
          if (inside) need(')');
          return make('from', { module, names });
        }
      }
    const value = is('yield') ? yielded() : expressions();
    if (is(':') && value.k !== 'Tuple') {
      next();
      test(); // the type is not used
      const noted = value.k === 'Name' ? value.name : null;
      if (!eat('=')) return make('pass', { noted });
      return make('assign', { noted, targets: [target(value)], value: is('yield') ? yielded() : expressions() });
    }
    if (is('=')) {
      const chain = [value];
      while (eat('=')) chain.push(is('yield') ? yielded() : expressions());
      return make('assign', { value: chain.pop(), targets: chain.map(target) });
    }
    if (peek().t === 'op' && /^(\*\*|\/\/|>>|<<|[-+*/%&|^@])=$/.test(peek().v)) {
      const op = next().v.slice(0, -1);
      if (!['Name', 'Attr', 'Item'].includes(value.k)) target(node('Call', line));
      return make('augment', { op, target: value, value: is('yield') ? yielded() : expressions() });
    }
    return make('expr', { value });
  }
  function definition(decorators, isAsync = false) {
    const { line } = next(),
      title = name();
    need('(');
    const params = parameters(')');
    need(')');
    if (eat('->')) test();
    return [node('def', line, { name: title, params, body: block(`def ${title}()`), decorators, isAsync })];
  }
  function statement() {
    const { line, v, t } = peek();
    if (t === 'in') fail('This line stands further right than the one before (IndentationError).');
    if (t === 'op' && v === '@') {
      const decorators = [];
      while (eat('@')) {
        decorators.push(test());
        endLine();
      }
      if (is('class')) return classOf(decorators);
      const isAsync = eat('async');
      return is('def') ? definition(decorators, isAsync) : fail('A def or class has to follow the @ line.');
    }
    if (t === 'id')
      switch (v) {
        case 'if': {
          next();
          const branches = [];
          let otherwise = null;
          const when = item();
          branches.push({ when, body: block('if') });
          while (is('elif')) {
            next();
            const also = item();
            branches.push({ when: also, body: block('elif') });
          }
          if (eat('else')) otherwise = block('else');
          return [node('if', line, { branches, otherwise })];
        }
        case 'while': {
          next();
          const when = item(),
            body = block('while');
          return [node('while', line, { when, body, otherwise: eat('else') ? block('else') : null })];
        }
        case 'for': {
          next();
          const to = targets('in');
          need('in');
          const over = expressions(),
            body = block('for');
          return [node('for', line, { target: to, over, body, otherwise: eat('else') ? block('else') : null })];
        }
        case 'try': {
          next();
          const body = block('try'),
            handlers = [];
          let otherwise = null,
            last = null;
          while (is('except')) {
            const { line: here } = next(),
              type = is(':') ? null : test(),
              as = eat('as') ? name() : null;
            handlers.push({ line: here, type, as, body: block('except') });
          }
          if (eat('else')) otherwise = block('else');
          if (eat('finally')) last = block('finally');
          if (!handlers.length && !last) fail('try needs an except or finally below it.');
          return [node('try', line, { body, handlers, otherwise, last })];
        }
        case 'with': {
          next();
          const items = [];
          do {
            const value = test();
            items.push({ value, as: eat('as') ? target(trailers()) : null });
          } while (eat(','));
          return [node('with', line, { items, body: block('with') })];
        }
        case 'def':
          return definition([]);
        case 'async':
          next();
          if (is('def')) return definition([], true);
          return fail('Only async def is supported.');
        case 'class':
          return classOf([]);
        case 'elif':
        case 'else':
        case 'except':
        case 'finally':
          return fail(`This ${v} has nothing above it that it belongs to.`);
      }
    return small();
  }
  function classOf(decorators) {
    const { line } = next(),
      title = name(),
      bases = eat('(') ? args().args : [];
    return [node('class', line, { name: title, bases, body: block(`class ${title}`), decorators })];
  }
  const program = [];
  while (peek().t !== 'end') program.push(...statement());
  return program;
}
