// The files of the board, kept in memory: open, os, and the streams sys.stdin and sys.stdout.
import { native, take } from './pymodules.mjs';
import { Bytes, Dict, Instance, Module, Tuple, bytesOf, intOf, nameOfType, raise, textOf } from './pyvalues.mjs';

const ROOM = 1.4e6; // bytes for files on a Pico, about
const ENOENT = 2,
  EEXIST = 17,
  EISDIR = 21,
  ENOTEMPTY = 39;
const WORDS = {
  [ENOENT]: 'No such file or directory',
  [EEXIST]: 'File exists',
  [EISDIR]: 'Is a directory',
  [ENOTEMPTY]: 'Directory not empty',
};

const KINDS = { [ENOENT]: 'FileNotFoundError', [EEXIST]: 'FileExistsError', [EISDIR]: 'IsADirectoryError' };

// files: full path to bytes, or null for a directory
export class Files {
  constructor(start = {}, home = '/', folders = []) {
    this.at = home;
    this.all = new Map(['/', ...folders].map(name => [name, null]));
    for (const [name, text] of Object.entries(start)) this.all.set(this.full(name), new TextEncoder().encode(text));
  }
  full(name) {
    const out = [];
    for (const step of (name.startsWith('/') ? name : this.at + '/' + name).split('/'))
      if (step === '..') out.pop();
      else if (step && step !== '.') out.push(step);
    return '/' + out.join('/');
  }
  has(name) {
    return this.all.has(this.full(name));
  }
  isDir(name) {
    return this.all.get(this.full(name)) === null;
  }
  // the names in a directory
  list(name) {
    const from = this.full(name).replace(/\/?$/, '/');
    return [...this.all.keys()]
      .filter(p => p !== '/' && p.startsWith(from) && !p.slice(from.length).includes('/'))
      .map(p => p.slice(from.length))
      .sort();
  }
}
const wrong = (vm, number, name) => {
  if (vm.micro) return raise('OSError', number);
  return raise(KINDS[number] ?? 'OSError', number, `${WORDS[number]}: '${name}'`);
};
const parent = path => path.replace(/\/[^/]*$/, '') || '/';

const decode = b => new TextDecoder().decode(b);
const closed = self => (self.b ? self : raise('ValueError', 'I/O operation on closed file'));
const hand = (self, part) => (self.binary ? new Bytes(part) : decode(part));
// the bytes from here to the end, or n of them; text counts signs, not bytes
const next = (self, n, binary = self.binary) => {
  const rest = self.b.subarray(self.at),
    size = n < 0 ? rest.length : binary ? n : new TextEncoder().encode([...decode(rest)].slice(0, n).join('')).length,
    part = rest.slice(0, size);
  self.at += part.length;
  return part;
};
const nextLine = self => {
  const end = self.b.indexOf(10, self.at);
  return next(self, end < 0 ? -1 : end + 1 - self.at, true);
};
const File = native('TextIOWrapper', {
  read: (vm, [self, n = null]) => {
    if (!closed(self).reads) raise('OSError', vm.micro ? 9 : 'not readable');
    return hand(self, next(self, n === null ? -1 : intOf(n)));
  },
  readline: (_, [self]) => hand(self, nextLine(closed(self))),
  readlines: (_, [self]) => lines(self),
  readinto(_, [self, into]) {
    const b = bytesOf(into),
      part = next(closed(self), b.length, true);
    b.set(part);
    return part.length;
  },
  write(vm, [self, what]) {
    if (!closed(self).writes) raise('OSError', vm.micro ? 9 : 'not writable');
    if (!self.binary && typeof what !== 'string')
      raise(
        'TypeError',
        vm.micro ? "can't convert to str implicitly" : `write() argument must be str, not ${nameOfType(what)}`,
      );
    const part = bytesOf(what);
    if (self.adds) self.at = self.b.length;
    const b = new Uint8Array(Math.max(self.b.length, self.at + part.length));
    b.set(self.b);
    b.set(part, self.at);
    if ([...vm.files.all.values()].reduce((sum, f) => sum + (f?.length || 0), part.length) > ROOM) raise('OSError', 28);
    self.b = b;
    self.at += part.length;
    vm.files.all.set(self.path, b);
    vm.cycles += 1600 + part.length * 16;
    return self.binary ? part.length : [...what].length;
  },
  *writelines(vm, [self, list]) {
    for (const line of yield* vm.listOf(list)) File.dict.get('write')(vm, [self, line]);
    return null;
  },
  seek(_, [self, to, from = 0]) {
    self.at = Math.max(0, intOf(to) + [0, closed(self).at, self.b.length][intOf(from)]);
    return self.at;
  },
  tell: (_, [self]) => closed(self).at,
  truncate: (vm, [self, n]) => {
    self.b = self.b.slice(0, n === undefined ? self.at : intOf(n));
    vm.files.all.set(self.path, self.b);
    return self.b.length;
  },
  flush: () => null,
  close: (_, [self]) => {
    self.b = null;
    self.attrs.set('closed', true);
    return null;
  },
  __enter__: (_, [self]) => self,
  __exit__: (vm, [self]) => File.dict.get('close')(vm, [self]),
  __iter__: (_, [self]) => self,
  __next__: (_, [self]) => {
    const line = nextLine(closed(self));
    return line.length ? hand(self, line) : raise('StopIteration');
  },
});
const lines = self => {
  const out = [];
  for (let line; (line = nextLine(closed(self))).length;) out.push(hand(self, line));
  return out;
};

export function openFile(vm, args, named) {
  const [name, mode, , encoding] = take(args, named, ['file', 'mode', 'buffering', 'encoding', 'errors', 'newline'], {
      mode: 'r',
    }),
    { files } = vm,
    path = files.full(textOf(name)),
    how = textOf(mode);
  if (!/^[rwax][bt]?\+?[bt]?$/.test(how)) raise('ValueError', `invalid mode: '${how}'`);
  if (files.isDir(name)) wrong(vm, EISDIR, name);
  if ((how[0] === 'r' && !files.has(name)) || !files.isDir(parent(path))) wrong(vm, ENOENT, name);
  if (how[0] === 'x' && files.has(name)) wrong(vm, EEXIST, name);
  if (how[0] === 'w' || !files.has(name)) files.all.set(path, new Uint8Array(0));
  const f = new Instance(File);
  Object.assign(f, { path, at: 0, b: files.all.get(path) });
  f.binary = how.includes('b');
  f.adds = how[0] === 'a';
  f.reads = how[0] === 'r' || how.includes('+');
  f.writes = how[0] !== 'r' || how.includes('+');
  f.attrs = new Map([
    ['name', name],
    ['mode', how],
    ['closed', false],
    ['encoding', encoding ?? 'UTF-8'],
  ]);
  return f;
}

// ---- os ----
const info = (vm, name) => {
  const { files } = vm;
  if (!files.has(name)) wrong(vm, ENOENT, name);
  const dir = files.isDir(name),
    size = dir ? 0 : files.all.get(files.full(name)).length;
  return new Tuple([dir ? 0x4000 : 0x8000, 0, 0, 0, 0, 0, size, 0, 0, 0]);
};
const remove = (vm, [name]) => {
  if (!vm.files.has(name)) wrong(vm, ENOENT, name);
  if (vm.files.isDir(name) && vm.files.list(name).length) wrong(vm, ENOTEMPTY, name);
  vm.files.all.delete(vm.files.full(name));
  return null;
};
const record = (name, fields) =>
  Object.assign(new Tuple(Object.values(fields)), {
    cls: Object.assign(native(name, {}), { fields: Object.keys(fields) }),
  });
const path = vm => ({
  exists: (_, [p]) => vm.files.has(p),
  isfile: (_, [p]) => vm.files.has(p) && !vm.files.isDir(p),
  isdir: (_, [p]) => vm.files.has(p) && vm.files.isDir(p),
  getsize: (_, [p]) => info(vm, p).a[6],
  abspath: (_, [p]) => vm.files.full(p),
  expanduser: (_, [p]) => p.replace(/^~/, '/home/pi'),
  join: (_, list) => list.reduce((a, b) => (b.startsWith('/') ? b : a.replace(/\/?$/, '/') + b)),
  basename: (_, [p]) => p.slice(p.lastIndexOf('/') + 1),
  dirname: (_, [p]) => (p.includes('/') ? parent(p) : ''),
  splitext: (_, [p]) => {
    const m = /^(.*[^/])(\.[^./]*)$/s.exec(p);
    return new Tuple(m ? [m[1], m[2]] : [p, '']);
  },
});
export const os = vm => {
  const { files } = vm,
    board = vm.board.name;
  return {
    name: vm.micro ? 'rp2' : 'posix',
    sep: '/',
    listdir: (_, [p = '.']) => (files.isDir(p) ? files.list(p) : wrong(vm, files.has(p) ? EEXIST : ENOENT, p)),
    remove,
    unlink: remove,
    rmdir: remove,
    mkdir(_, [p]) {
      if (files.has(p)) wrong(vm, EEXIST, p);
      files.all.set(files.full(p), null);
      return null;
    },
    rename(_, [from, to]) {
      if (!files.has(from)) wrong(vm, ENOENT, from);
      const [a, b] = [files.full(from), files.full(to)];
      for (const [p, body] of [...files.all])
        if (p === a || p.startsWith(a + '/')) {
          files.all.delete(p);
          files.all.set(b + p.slice(a.length), body);
        }
      return null;
    },
    chdir(_, [p]) {
      if (!files.isDir(p)) wrong(vm, ENOENT, p);
      files.at = files.full(p);
      return null;
    },
    getcwd: () => files.at,
    urandom: (_, [n]) => new Bytes(Uint8Array.from({ length: intOf(n) }, () => Math.floor(Math.random() * 256))),
    sync: () => null,
    ...(vm.micro
      ? {
          stat: (_, [p]) => info(vm, p),
          uname: () =>
            record('', {
              sysname: 'rp2',
              nodename: 'rp2',
              release: '1.29.0',
              version: 'v1.29.0',
              machine: `${board} with RP2${/2( W)?$/.test(board) ? '350' : '040'}`,
            }),
          statvfs: () => {
            const used = [...files.all.values()].reduce((sum, b) => sum + Math.ceil((b?.length || 1) / 4096), 0);
            return new Tuple([4096, 4096, 352, 352 - used, 352 - used, 0, 0, 0, 0, 255]);
          },
          ilistdir: (_, [p = '.']) =>
            vm.iterator(
              files.list(p).map(name => {
                const [kind, , , , , , size] = info(vm, files.full(p) + '/' + name).a;
                return new Tuple([name, kind, 0, size]);
              }),
            ),
        }
      : {
          path: new Module('os.path', new Map(Object.entries(path(vm)))),
          stat: (_, [p]) =>
            record('os.stat_result', { st_mode: info(vm, p).a[0], st_size: info(vm, p).a[6], st_mtime: 0 }),
          makedirs(_, [p], named) {
            const steps = files.full(p).slice(1).split('/');
            if (files.has(p) && !named?.get('exist_ok')) wrong(vm, EEXIST, p);
            steps.forEach((step, i) => files.all.set('/' + steps.slice(0, i + 1).join('/'), null));
            return null;
          },
          environ: new Dict([['HOME', '/home/pi']]),
          getenv: (_, [key, usual = null]) => (key === 'HOME' ? '/home/pi' : usual),
          getpid: () => 1000,
          uname: () =>
            record('posix.uname_result', {
              sysname: 'Linux',
              nodename: 'raspberrypi',
              release: '6.12',
              version: '1',
              machine: 'aarch64',
            }),
          system(_, [command]) {
            vm.hint(`The simulator has no Linux, so the command "${textOf(command).slice(0, 40)}" does nothing.`);
            return 0;
          },
        }),
  };
};
os.path = path;

// ---- sys.stdin, sys.stdout and sys.stderr ----
const typed = vm => {
  function* read(n) {
    if (!vm.inbox.length) {
      vm.hold({ poll: () => (vm.inbox.length ? null : undefined) });
      yield;
    }
    return decode(Uint8Array.from(vm.inbox.splice(0, n)));
  }
  return Object.assign(
    new Instance(
      native('FileIO', {
        *read(_, [, n = 1]) {
          let out = '';
          while (out.length < intOf(n)) out += yield* read(intOf(n) - out.length);
          return out;
        },
        *readline() {
          return (yield* vm.readLine(false)) + '\n';
        },
        __iter__: (_, [self]) => self,
        *__next__() {
          return (yield* vm.readLine(false)) + '\n';
        },
        fileno: () => 0,
      }),
    ),
    { ready: () => vm.inbox.length > 0 },
  );
};
export const streams = vm => {
  const out = new Instance(
    native('FileIO', {
      write(_, [, what]) {
        const text = typeof what === 'string' ? what : decode(bytesOf(what));
        vm.print(text);
        return text.length;
      },
      flush: () => null,
      fileno: () => 1,
    }),
  );
  const into = typed(vm);
  out.attrs.set('buffer', out);
  into.attrs.set('buffer', into);
  return { stdin: into, stdout: out, stderr: out };
};
// select: whether something was typed
export const select = vm => {
  const waits = function* (ms, ready) {
    if (!ready() && ms !== 0) {
      const end = ms < 0 ? Infinity : vm.cycles + ms * 16000;
      vm.hold({ poll: () => (ready() || vm.cycles >= end ? null : undefined) });
      yield;
    }
    return ready();
  };
  const isReady = o => o?.ready?.() ?? false;
  const poll = native('poll', {
    register: (_, [self, o]) => ((self.list = [...(self.list || []), o]), null),
    unregister: (_, [self, o]) => ((self.list = (self.list || []).filter(x => x !== o)), null),
    *poll(_, [self, ms = -1]) {
      const list = self.list || [];
      yield* waits(intOf(ms), () => list.some(isReady));
      return list.filter(isReady).map(o => new Tuple([o, 1]));
    },
  });
  return {
    POLLIN: 1,
    POLLOUT: 4,
    poll: () => new Instance(poll),
    *select(_, [reads, writes, others, seconds = null]) {
      const list = yield* vm.listOf(reads);
      yield* waits(seconds === null ? -1 : (seconds.v ?? seconds) * 1000, () => list.some(isReady));
      return new Tuple([list.filter(isReady), yield* vm.listOf(writes), yield* vm.listOf(others)]);
    },
  };
};
