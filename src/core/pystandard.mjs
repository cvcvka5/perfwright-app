// Standard modules of Python, written in Python for the simulator: asyncio and threading, datetime, itertools, logging and so on.
// Short versions of our own, with the names and the answers of the real ones.

export const asyncio = `
import time
_tasks = []
_now = None
class CancelledError(BaseException): pass
class TimeoutError(Exception): pass
class Task:
    def __init__(self, coro):
        self.coro = coro
        self.at = 0
        self.finished = False
        self.result = None
        self.error = None
        self.stop = False
        self.waits = None
    def done(self): return self.finished
    def cancel(self):
        if self.finished: return False
        self.stop = True
        self.waits = None
        self.at = 0
        return True
    def __await__(self):
        while not self.finished:
            yield self
        if self.error is not None: raise self.error
        return self.result
class Event:
    def __init__(self): self.flag = False
    def is_set(self): return self.flag
    def set(self): self.flag = True
    def clear(self): self.flag = False
    async def wait(self):
        while not self.flag: await sleep(0)
        return True
class Lock:
    def __init__(self): self.taken = False
    def locked(self): return self.taken
    async def acquire(self):
        while self.taken: await sleep(0)
        self.taken = True
        return True
    def release(self): self.taken = False
    async def __aenter__(self): await self.acquire()
    async def __aexit__(self, *e): self.release()
def _ms(): return int(time.monotonic() * 1000) if hasattr(time, 'monotonic') else time.ticks_ms()
def _sleep(ms):
    yield _ms() + ms
def sleep_ms(ms): return _sleep(ms)
def sleep(s): return _sleep(int(s * 1000))
def create_task(coro):
    t = Task(coro)
    _tasks.append(t)
    return t
ensure_future = create_task
async def gather(*list, return_exceptions=False):
    tasks = [x if isinstance(x, Task) else create_task(x) for x in list]
    out = []
    for t in tasks:
        try:
            out.append(await t)
        except Exception as e:
            if not return_exceptions: raise
            out.append(e)
    return out
async def wait_for(coro, timeout):
    t = coro if isinstance(coro, Task) else create_task(coro)
    end = _ms() + int(timeout * 1000)
    while not t.finished:
        if _ms() >= end:
            t.cancel()
            raise TimeoutError()
        await sleep(0)
    return await t
def wait_for_ms(coro, ms): return wait_for(coro, ms / 1000)
def current_task(): return _now
def _step(t):
    global _now
    _now = t
    try:
        if t.stop:
            t.stop = False
            x = t.coro.throw(CancelledError)
        else:
            x = next(t.coro)
        if isinstance(x, Task): t.waits = x
        elif x is None: t.at = 0
        else: t.at = x
    except StopIteration as e:
        t.finished = True
        t.result = e.value
    except CancelledError as e:
        t.finished = True
        t.error = e
    except Exception as e:
        t.finished = True
        t.error = e
    if t.finished and t in _tasks: _tasks.remove(t)
def run(coro):
    main = create_task(coro)
    while not main.finished:
        now = _ms()
        soon = None
        for t in list(_tasks):
            if t.waits is not None:
                if not t.waits.finished: continue
                t.waits = None
                t.at = 0
            if t.at <= now:
                _step(t)
                if main.finished: break
            if not t.finished and t.waits is None and (soon is None or t.at < soon): soon = t.at
            elif t.waits is not None and t.waits.finished: soon = 0
        if soon is None: soon = now + 1
        if soon > now: time.sleep((soon - now) / 1000)
        else: time.sleep(0.00002)
    _tasks.clear()
    if main.error is not None: raise main.error
    return main.result
class _Loop:
    def create_task(self, coro): return create_task(coro)
    def run_until_complete(self, coro): return run(coro)
    def run_forever(self):
        async def ever():
            while True: await sleep(1)
        run(ever())
    def stop(self): pass
    def close(self): pass
def get_event_loop(): return _Loop()
def new_event_loop():
    _tasks.clear()
    return _Loop()
`;
export const threading = `
import _thread, time
Lock = _thread.allocate_lock
_live = []
class RLock:
    def __init__(self):
        self.lock = Lock()
        self.owner = None
        self.count = 0
    def acquire(self, blocking=True, timeout=-1):
        me = _thread.get_ident()
        if self.owner != me and not self.lock.acquire(blocking, timeout): return False
        self.owner = me
        self.count += 1
        return True
    def release(self):
        self.count -= 1
        if not self.count:
            self.owner = None
            self.lock.release()
    def __enter__(self): return self.acquire()
    def __exit__(self, *e): self.release()
class Thread:
    made = 0
    def __init__(self, group=None, target=None, name=None, args=(), kwargs=None, *, daemon=False):
        Thread.made += 1
        self.name = name or 'Thread-' + str(Thread.made)
        self.daemon = daemon
        self.ident = None
        self._target = target
        self._args = args
        self._kwargs = kwargs or {}
        self._alive = False
    def start(self):
        if self.ident is not None: raise RuntimeError('threads can only be started once')
        self._alive = True
        self.ident = id(self)
        _live.append(self)
        _thread._branch(self._go, (), {}, self.daemon)
    def _go(self):
        try: self.run()
        finally:
            self._alive = False
            _live.remove(self)
    def run(self):
        if self._target: self._target(*self._args, **self._kwargs)
    def is_alive(self): return self._alive
    def join(self, timeout=None):
        end = None if timeout is None else time.monotonic() + timeout
        while self._alive and (end is None or time.monotonic() < end): time.sleep(0.001)
class Event:
    def __init__(self): self._flag = False
    def is_set(self): return self._flag
    def set(self): self._flag = True
    def clear(self): self._flag = False
    def wait(self, timeout=None):
        end = None if timeout is None else time.monotonic() + timeout
        while not self._flag:
            if end is not None and time.monotonic() >= end: return False
            time.sleep(0.001)
        return True
class Timer(Thread):
    def __init__(self, interval, function, args=(), kwargs=None):
        super().__init__(target=function, args=args, kwargs=kwargs)
        self.interval = interval
        self._stop = Event()
    def cancel(self): self._stop.set()
    def run(self):
        if not self._stop.wait(self.interval): super().run()
def active_count(): return len(_live) + 1
`;
export const datetime = `
import time as _time
MINYEAR = 1
MAXYEAR = 9999
_DAYS = (31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
_MONTHS = ('January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December')
def _leap(y): return y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)
def _length(y, m): return 29 if m == 2 and _leap(y) else _DAYS[m - 1]
# days since 31 December of the year 0
def _number(y, m, d):
    n = (y - 1) * 365 + (y - 1) // 4 - (y - 1) // 100 + (y - 1) // 400
    for k in range(1, m): n += _length(y, k)
    return n + d
def _date(n):
    y = max(1, n // 366)
    while _number(y + 1, 1, 1) <= n: y += 1
    n -= _number(y, 1, 1) - 1
    m = 1
    while n > _length(y, m):
        n -= _length(y, m)
        m += 1
    return y, m, n
class _Ordered:
    def __eq__(self, o): return type(o) is type(self) and self._key() == o._key()
    def __ne__(self, o): return not self == o
    def __lt__(self, o): return self._key() < o._key()
    def __le__(self, o): return self._key() <= o._key()
    def __gt__(self, o): return self._key() > o._key()
    def __ge__(self, o): return self._key() >= o._key()
    def __hash__(self): return hash(self._key())
class timedelta(_Ordered):
    def __init__(self, days=0, seconds=0, microseconds=0, milliseconds=0, minutes=0, hours=0, weeks=0):
        us = round(((weeks * 7 + days) * 86400 + hours * 3600 + minutes * 60 + seconds) * 1000000 + milliseconds * 1000 + microseconds)
        self.days, us = divmod(us, 86400000000)
        self.seconds, self.microseconds = divmod(us, 1000000)
    def _us(self): return (self.days * 86400 + self.seconds) * 1000000 + self.microseconds
    _key = _us
    def total_seconds(self): return self._us() / 1000000
    def __bool__(self): return self._us() != 0
    def __neg__(self): return timedelta(microseconds=-self._us())
    def __abs__(self): return timedelta(microseconds=abs(self._us()))
    def __add__(self, o): return timedelta(microseconds=self._us() + o._us()) if isinstance(o, timedelta) else o + self
    def __sub__(self, o): return timedelta(microseconds=self._us() - o._us())
    def __mul__(self, n): return timedelta(microseconds=self._us() * n)
    __rmul__ = __mul__
    def __truediv__(self, o): return self._us() / o._us() if isinstance(o, timedelta) else timedelta(microseconds=self._us() / o)
    def __floordiv__(self, o): return self._us() // o._us() if isinstance(o, timedelta) else timedelta(microseconds=self._us() // o)
    def __mod__(self, o): return timedelta(microseconds=self._us() % o._us())
    def __str__(self):
        m, s = divmod(self.seconds, 60)
        h, m = divmod(m, 60)
        out = '{}:{:02d}:{:02d}'.format(h, m, s)
        if self.microseconds: out += '.{:06d}'.format(self.microseconds)
        if self.days: out = '{} day{}, '.format(self.days, '' if abs(self.days) == 1 else 's') + out
        return out
    def __repr__(self):
        parts = [n + '=' + str(v) for n, v in (('days', self.days), ('seconds', self.seconds), ('microseconds', self.microseconds)) if v]
        return 'datetime.timedelta(' + (', '.join(parts) or '0') + ')'
class timezone:
    def __init__(self, offset, name=None):
        self._offset = offset
        self._name = name
    def utcoffset(self, when): return self._offset
    def tzname(self, when):
        if self._name: return self._name
        m = int(self._offset.total_seconds()) // 60
        return 'UTC' + ('{}{:02d}:{:02d}'.format('+' if m >= 0 else '-', abs(m) // 60, abs(m) % 60) if m else '')
    def __str__(self): return self.tzname(None)
timezone.utc = timezone(timedelta(0))
UTC = timezone.utc
class _Clock(_Ordered):
    def __format__(self, spec): return self.strftime(spec) if spec else str(self)
    def strftime(self, pattern): return _time.strftime(pattern.replace('%f', '{:06d}'.format(getattr(self, 'microsecond', 0))), self.timetuple())
class date(_Clock):
    def __init__(self, year, month, day):
        if not 1 <= month <= 12: raise ValueError('month must be in 1..12')
        if not 1 <= day <= _length(year, month): raise ValueError('day is out of range for month')
        self.year, self.month, self.day = year, month, day
    @classmethod
    def today(cls): return cls(*_time.localtime()[:3])
    @classmethod
    def fromordinal(cls, n): return cls(*_date(n))
    @classmethod
    def fromisoformat(cls, s): return cls(*[int(x) for x in s.split('-')])
    def toordinal(self): return _number(self.year, self.month, self.day)
    def weekday(self): return (self.toordinal() + 6) % 7
    def isoweekday(self): return self.weekday() + 1
    def _key(self): return (self.year, self.month, self.day)
    def timetuple(self): return _time.struct_time((self.year, self.month, self.day, 0, 0, 0, self.weekday(), self.toordinal() - _number(self.year, 1, 1) + 1, -1))
    def replace(self, year=None, month=None, day=None): return date(year or self.year, month or self.month, day or self.day)
    def isoformat(self): return '{:04d}-{:02d}-{:02d}'.format(self.year, self.month, self.day)
    def __str__(self): return self.isoformat()
    def __repr__(self): return 'datetime.date' + repr(self._key())
    def __add__(self, d): return date(*_date(self.toordinal() + d.days))
    __radd__ = __add__
    def __sub__(self, o): return timedelta(self.toordinal() - o.toordinal()) if isinstance(o, date) else self + timedelta(-o.days)
class time(_Clock):
    def __init__(self, hour=0, minute=0, second=0, microsecond=0, tzinfo=None):
        if not 0 <= hour <= 23: raise ValueError('hour must be in 0..23')
        if not 0 <= minute <= 59: raise ValueError('minute must be in 0..59')
        self.hour, self.minute, self.second, self.microsecond, self.tzinfo = hour, minute, second, microsecond, tzinfo
    def _key(self): return (self.hour, self.minute, self.second, self.microsecond)
    def timetuple(self): return _time.struct_time((1900, 1, 1, self.hour, self.minute, self.second, 0, 1, -1))
    def isoformat(self): return '{:02d}:{:02d}:{:02d}'.format(self.hour, self.minute, self.second) + ('.{:06d}'.format(self.microsecond) if self.microsecond else '')
    def __str__(self): return self.isoformat()
    def __repr__(self): return 'datetime.time(' + ', '.join(str(x) for x in self._key()[:4 if self.microsecond else 3 if self.second else 2]) + ')'
class datetime(date):
    def __init__(self, year, month, day, hour=0, minute=0, second=0, microsecond=0, tzinfo=None):
        super().__init__(year, month, day)
        t = time(hour, minute, second, microsecond)
        self.hour, self.minute, self.second, self.microsecond, self.tzinfo = hour, minute, second, microsecond, tzinfo
    @classmethod
    def fromtimestamp(cls, t, tz=None):
        us = round(t * 1000000)
        return cls(*_time.gmtime(us // 1000000)[:6], us % 1000000, tz)
    @classmethod
    def now(cls, tz=None):
        t = cls.fromtimestamp(_time.time())
        if tz: t = (t + tz.utcoffset(t)).replace(tzinfo=tz)
        return t
    @classmethod
    def today(cls): return cls.now()
    @classmethod
    def utcnow(cls): return cls.now()
    @classmethod
    def combine(cls, d, t): return cls(d.year, d.month, d.day, t.hour, t.minute, t.second, t.microsecond)
    @classmethod
    def fromisoformat(cls, s):
        d, t = (s.replace(' ', 'T') + 'T').split('T')[:2]
        t, dot, part = (t or '00:00').partition('.')
        return cls(*[int(x) for x in d.split('-')], *[int(x) for x in t.split(':')], **({'microsecond': int((part + '000000')[:6])} if part else {}))
    @classmethod
    def strptime(cls, s, pattern):
        got = {'Y': 1900, 'm': 1, 'd': 1, 'H': 0, 'M': 0, 'S': 0, 'f': 0}
        def bad(): raise ValueError('time data ' + repr(s) + ' does not match format ' + repr(pattern))
        pattern = pattern.replace('%T', '%H:%M:%S').replace('%F', '%Y-%m-%d')
        i = k = 0
        half = None
        while k < len(pattern):
            c = pattern[k]
            k += 1
            if c != '%':
                if c == ' ':
                    if i >= len(s) or s[i] != ' ': bad()
                    while i < len(s) and s[i] == ' ': i += 1
                    continue
                if i >= len(s) or s[i] != c: bad()
                i += 1
                continue
            c = pattern[k]
            k += 1
            if c in 'bBaAp':
                j = i
                while j < len(s) and s[j].isalpha(): j += 1
                word = s[i:j].lower()
                i = j
                if c == 'p': half = word
                elif c in 'bB':
                    found = [n for n, m in enumerate(_MONTHS) if m[:3].lower() == word[:3]]
                    if not found: bad()
                    got['m'] = found[0] + 1
                continue
            most = {'Y': 4, 'f': 6}.get(c, 2)
            j = i
            while j < len(s) and j - i < most and s[j].isdigit(): j += 1
            if j == i or c not in 'YymdHIMSf': bad()
            n = s[i:j]
            i = j
            if c == 'y': got['Y'] = int(n) + (2000 if int(n) < 69 else 1900)
            elif c == 'f': got['f'] = int((n + '000000')[:6])
            else: got['H' if c == 'I' else c] = int(n)
        if i < len(s): raise ValueError('unconverted data remains: ' + s[i:])
        if half: got['H'] = got['H'] % 12 + (12 if half == 'pm' else 0)
        return cls(got['Y'], got['m'], got['d'], got['H'], got['M'], got['S'], got['f'])
    def date(self): return date(self.year, self.month, self.day)
    def time(self): return time(self.hour, self.minute, self.second, self.microsecond)
    def _key(self): return (self.year, self.month, self.day, self.hour, self.minute, self.second, self.microsecond)
    def _us(self): return ((self.toordinal() * 24 + self.hour) * 3600 + self.minute * 60 + self.second) * 1000000 + self.microsecond
    def timestamp(self): return (self._us() - _number(1970, 1, 1) * 86400000000 - (self.tzinfo.utcoffset(self)._us() if self.tzinfo else 0)) / 1000000
    def timetuple(self):
        t = date.timetuple(self)
        return _time.struct_time(t[:3] + (self.hour, self.minute, self.second) + t[6:])
    def replace(self, year=None, month=None, day=None, hour=None, minute=None, second=None, microsecond=None, tzinfo=None):
        pick = lambda a, b: b if a is None else a
        return datetime(pick(year, self.year), pick(month, self.month), pick(day, self.day), pick(hour, self.hour), pick(minute, self.minute), pick(second, self.second), pick(microsecond, self.microsecond), tzinfo or self.tzinfo)
    def isoformat(self, sep='T', timespec='auto'):
        t = self.time().isoformat()
        if timespec == 'seconds': t = t[:8]
        elif timespec == 'minutes': t = t[:5]
        z = ''
        if self.tzinfo:
            m = int(self.tzinfo.utcoffset(self).total_seconds()) // 60
            z = '{}{:02d}:{:02d}'.format('+' if m >= 0 else '-', abs(m) // 60, abs(m) % 60)
        return date.isoformat(self) + sep + t + z
    def __str__(self): return self.isoformat(' ')
    def __repr__(self): return 'datetime.datetime(' + ', '.join(str(x) for x in self._key()[:7 if self.microsecond else 6 if self.second else 5]) + ')'
    def __add__(self, d):
        us = self._us() + d._us()
        day, us = divmod(us, 86400000000)
        s, us = divmod(us, 1000000)
        return datetime(*_date(day), s // 3600, s // 60 % 60, s % 60, us, self.tzinfo)
    __radd__ = __add__
    def __sub__(self, o): return timedelta(microseconds=self._us() - o._us()) if isinstance(o, datetime) else self + -o
`;
export const itertools = `
def count(start=0, step=1):
    while True:
        yield start
        start += step
def cycle(p):
    seen = []
    for x in p:
        yield x
        seen.append(x)
    while seen:
        for x in seen: yield x
def repeat(x, times=None):
    while times is None or times > 0:
        yield x
        if times is not None: times -= 1
class chain:
    def __init__(self, *lists): self.lists = lists
    def __iter__(self):
        for p in self.lists:
            for x in p: yield x
    @staticmethod
    def from_iterable(lists):
        for p in lists:
            for x in p: yield x
def islice(p, *args):
    s = slice(*args)
    start, stop, step = s.start or 0, s.stop, s.step or 1
    n = 0
    if stop is not None and stop <= start: return
    for x in p:
        if n >= start and (n - start) % step == 0: yield x
        n += 1
        if stop is not None and n >= stop: return
def product(*lists, repeat=1):
    out = [()]
    for p in [tuple(p) for p in lists] * repeat: out = [x + (y,) for x in out for y in p]
    return iter(out)
def permutations(p, r=None):
    p = tuple(p)
    def go(left, r):
        if not r: yield ()
        else:
            for i in range(len(left)):
                for rest in go(left[:i] + left[i + 1:], r - 1): yield (left[i],) + rest
    return go(p, len(p) if r is None else r)
def combinations(p, r):
    p = tuple(p)
    def go(at, r):
        if not r: yield ()
        else:
            for i in range(at, len(p)):
                for rest in go(i + 1, r - 1): yield (p[i],) + rest
    return go(0, r)
def combinations_with_replacement(p, r):
    p = tuple(p)
    def go(at, r):
        if not r: yield ()
        else:
            for i in range(at, len(p)):
                for rest in go(i, r - 1): yield (p[i],) + rest
    return go(0, r)
def accumulate(p, func=None, *, initial=None):
    total = initial
    if initial is not None: yield total
    for x in p:
        total = x if total is None else func(total, x) if func else total + x
        yield total
def zip_longest(*lists, fillvalue=None):
    its = [iter(p) for p in lists]
    end = []
    while True:
        row = [end if it is None else next(it, end) for it in its]
        its = [None if x is end else it for x, it in zip(row, its)]
        if not any(it is not None for it in its): return
        yield tuple(fillvalue if x is end else x for x in row)
def groupby(p, key=None):
    group = []
    last = None
    for x in p:
        k = key(x) if key else x
        if group and k != last:
            yield last, iter(group)
            group = []
        last = k
        group.append(x)
    if group: yield last, iter(group)
def takewhile(test, p):
    for x in p:
        if not test(x): return
        yield x
def dropwhile(test, p):
    going = False
    for x in p:
        going = going or not test(x)
        if going: yield x
def starmap(fn, p):
    for args in p: yield fn(*args)
def filterfalse(test, p):
    for x in p:
        if not (test(x) if test else x): yield x
def compress(p, keep):
    for x, k in zip(p, keep):
        if k: yield x
def pairwise(p):
    last = end = []
    for x in p:
        if last is not end: yield last, x
        last = x
def batched(p, n):
    out = []
    for x in p:
        out.append(x)
        if len(out) == n:
            yield tuple(out)
            out = []
    if out: yield tuple(out)
`;
export const dataclasses = `
MISSING = object()
class _Field:
    def __init__(self, default, factory, init, repr, compare):
        self.default, self.default_factory, self.init, self.repr, self.compare = default, factory, init, repr, compare
        self.name = None
def field(*, default=MISSING, default_factory=MISSING, init=True, repr=True, compare=True): return _Field(default, default_factory, init, repr, compare)
class FrozenInstanceError(AttributeError): pass
def dataclass(cls=None, *, frozen=False, order=False, eq=True, repr=True, init=True, slots=False, kw_only=False):
    def make(cls):
        known = {}
        for base in cls.__bases__:
            for f in getattr(base, '__dataclass_fields__', {}).values(): known[f.name] = f
        for name in vars(cls).get('__annotations__', ()):
            given = getattr(cls, name, MISSING)
            f = given if isinstance(given, _Field) else field(default=given)
            if type(f.default) in (list, dict, set): raise ValueError('mutable default ' + str(type(f.default)) + ' for field ' + name + ' is not allowed: use default_factory')
            f.name = name
            known[name] = f
            if f.default is not MISSING: setattr(cls, name, f.default)
        fields = tuple(known.values())
        cls.__dataclass_fields__ = known
        names = [f.name for f in fields if f.init]
        needed = [f.name for f in fields if f.init and f.default is MISSING and f.default_factory is MISSING]
        def __init__(self, *args, **more):
            if len(args) > len(names): raise TypeError(cls.__name__ + '.__init__() takes ' + str(len(names) + 1) + ' positional arguments but ' + str(len(args) + 1) + ' were given')
            given = dict(zip(names, args))
            for n, v in more.items():
                if n not in names: raise TypeError(cls.__name__ + ".__init__() got an unexpected keyword argument '" + n + "'")
                given[n] = v
            left = ["'" + n + "'" for n in needed if n not in given]
            if left: raise TypeError(cls.__name__ + '.__init__() missing ' + str(len(left)) + ' required positional argument' + ('s' if len(left) > 1 else '') + ': ' + ' and '.join(left))
            for f in fields: object.__setattr__(self, f.name, given[f.name] if f.name in given else f.default_factory() if f.default_factory is not MISSING else f.default)
            if hasattr(self, '__post_init__'): self.__post_init__()
        def __repr__(self): return cls.__name__ + '(' + ', '.join(f.name + '=' + builtins_repr(getattr(self, f.name)) for f in fields if f.repr) + ')'
        key = lambda self: tuple(getattr(self, f.name) for f in fields if f.compare)
        if init and '__init__' not in vars(cls): cls.__init__ = __init__
        if repr and '__repr__' not in vars(cls): cls.__repr__ = __repr__
        if eq: cls.__eq__ = lambda self, o: type(o) is type(self) and key(self) == key(o)
        if order:
            cls.__lt__ = lambda self, o: key(self) < key(o)
            cls.__le__ = lambda self, o: key(self) <= key(o)
            cls.__gt__ = lambda self, o: key(self) > key(o)
            cls.__ge__ = lambda self, o: key(self) >= key(o)
        if frozen:
            def __setattr__(self, name, v): raise FrozenInstanceError("cannot assign to field '" + name + "'")
            cls.__setattr__ = __setattr__
            cls.__hash__ = lambda self: hash(key(self))
        return cls
    return make(cls) if cls else make
builtins_repr = repr
def fields(x): return tuple(x.__dataclass_fields__.values())
def asdict(x):
    def go(v):
        if hasattr(v, '__dataclass_fields__'): return {f.name: go(getattr(v, f.name)) for f in fields(v)}
        if isinstance(v, (list, tuple)): return type(v)(go(y) for y in v)
        if isinstance(v, dict): return {k: go(y) for k, y in v.items()}
        return v
    return go(x)
def astuple(x): return tuple(getattr(x, f.name) for f in fields(x))
def replace(_of, **more): return type(_of)(**{**{f.name: getattr(_of, f.name) for f in fields(_of) if f.init}, **more})
`;
export const statistics = `
class StatisticsError(ValueError): pass
def _list(p):
    p = list(p)
    if not p: raise StatisticsError('no data points')
    return p
def mean(p):
    p = _list(p)
    n = sum(p) / len(p)
    return int(n) if all(isinstance(x, int) for x in p) and n == int(n) else n
def fmean(p):
    p = _list(p)
    return float(sum(p)) / len(p)
def median(p):
    p = sorted(_list(p))
    k = len(p) // 2
    return p[k] if len(p) % 2 else (p[k - 1] + p[k]) / 2
def median_low(p):
    p = sorted(_list(p))
    return p[(len(p) - 1) // 2]
def median_high(p):
    p = sorted(_list(p))
    return p[len(p) // 2]
def mode(p):
    p = _list(p)
    return max(p, key=p.count)
def pvariance(p):
    p = _list(p)
    m = sum(p) / len(p)
    return sum((x - m) ** 2 for x in p) / len(p)
def variance(p):
    p = _list(p)
    if len(p) < 2: raise StatisticsError('variance requires at least two data points')
    return pvariance(p) * len(p) / (len(p) - 1)
def pstdev(p): return pvariance(p) ** 0.5
def stdev(p): return variance(p) ** 0.5
`;
export const copy = `
def copy(x):
    if isinstance(x, (list, dict, set)): return x.copy()
    if not hasattr(x, '__dict__') or isinstance(x, type): return x
    y = object.__new__(type(x))
    for k, v in x.__dict__.items(): setattr(y, k, v)
    return y
def deepcopy(x, memo=None):
    if isinstance(x, list): return [deepcopy(y) for y in x]
    if isinstance(x, tuple): return tuple(deepcopy(y) for y in x)
    if isinstance(x, set): return {deepcopy(y) for y in x}
    if isinstance(x, dict): return {deepcopy(k): deepcopy(v) for k, v in x.items()}
    y = copy(x)
    if y is not x:
        for k, v in x.__dict__.items(): setattr(y, k, deepcopy(v))
    return y
`;
export const csv = `
QUOTE_MINIMAL = 0
QUOTE_ALL = 1
class _Writer:
    def __init__(self, file, delimiter=',', quotechar='"', quoting=0, lineterminator='\\r\\n'):
        self.file, self.sign, self.quote, self.all, self.end = file, delimiter, quotechar, quoting == 1, lineterminator
    def _say(self, v):
        s = '' if v is None else str(v)
        if self.all or self.sign in s or self.quote in s or '\\n' in s: s = self.quote + s.replace(self.quote, self.quote * 2) + self.quote
        return s
    def writerow(self, row): return self.file.write(self.sign.join(self._say(v) for v in row) + self.end)
    def writerows(self, rows):
        for row in rows: self.writerow(row)
def writer(file, **more): return _Writer(file, **more)
def reader(lines, delimiter=',', quotechar='"'):
    for line in lines:
        line = line.rstrip('\\r\\n')
        row = []
        field = ''
        inside = False
        i = 0
        while i < len(line):
            c = line[i]
            if inside:
                if c == quotechar and line[i + 1:i + 2] == quotechar:
                    field += c
                    i += 1
                elif c == quotechar: inside = False
                else: field += c
            elif c == quotechar: inside = True
            elif c == delimiter:
                row.append(field)
                field = ''
            else: field += c
            i += 1
        yield row + [field] if line else []
class DictWriter:
    def __init__(self, file, fieldnames, restval='', **more):
        self.fieldnames, self.restval, self.writer = fieldnames, restval, _Writer(file, **more)
    def writeheader(self): return self.writer.writerow(self.fieldnames)
    def writerow(self, row): return self.writer.writerow([row.get(n, self.restval) for n in self.fieldnames])
    def writerows(self, rows):
        for row in rows: self.writerow(row)
def DictReader(lines, fieldnames=None, **more):
    for row in reader(lines, **more):
        if fieldnames is None: fieldnames = row
        elif row: yield dict(zip(fieldnames, row))
`;
export const logging = `
import sys, time
DEBUG, INFO, WARNING, ERROR, CRITICAL = 10, 20, 30, 40, 50
_NAMES = {10: 'DEBUG', 20: 'INFO', 30: 'WARNING', 40: 'ERROR', 50: 'CRITICAL'}
_root = {'level': WARNING, 'format': '%(levelname)s:%(name)s:%(message)s', 'datefmt': '%Y-%m-%d %H:%M:%S', 'file': None}
def basicConfig(level=None, format=None, datefmt=None, filename=None, handlers=None, **more):
    if level is not None: _root['level'] = level if isinstance(level, int) else {v: k for k, v in _NAMES.items()}[level]
    if format: _root['format'] = format
    if datefmt: _root['datefmt'] = datefmt
    _root['file'] = filename
class Logger:
    def __init__(self, name):
        self.name = name
        self.level = 0
    def setLevel(self, level): self.level = level
    def isEnabledFor(self, level): return level >= (self.level or _root['level'])
    def log(self, level, text, *args):
        if not self.isEnabledFor(level): return
        now = time.strftime(_root['datefmt']) + (',000' if _root['datefmt'].endswith('%S') else '')
        line = _root['format'] % {'levelname': _NAMES.get(level, level), 'name': self.name, 'message': str(text) % args if args else text, 'asctime': now}
        if _root['file']:
            with open(_root['file'], 'a') as f: print(line, file=f)
        else: print(line, file=sys.stderr)
    def debug(self, text, *args): self.log(DEBUG, text, *args)
    def info(self, text, *args): self.log(INFO, text, *args)
    def warning(self, text, *args): self.log(WARNING, text, *args)
    def error(self, text, *args): self.log(ERROR, text, *args)
    def exception(self, text, *args): self.log(ERROR, text, *args)
    def critical(self, text, *args): self.log(CRITICAL, text, *args)
root = Logger('root')
_known = {}
def getLogger(name=None):
    if not name: return root
    if name not in _known: _known[name] = Logger(name)
    return _known[name]
debug, info, warning, error, exception, critical = root.debug, root.info, root.warning, root.error, root.exception, root.critical
`;
export const contextlib = `
class _Manager:
    def __init__(self, work): self.work = work
    def __enter__(self): return next(self.work)
    def __exit__(self, kind, e, trace):
        if kind is None:
            next(self.work, None)
            return False
        try: self.work.throw(e)
        except StopIteration: return True
        return True
def contextmanager(fn): return lambda *args, **more: _Manager(fn(*args, **more))
class suppress:
    def __init__(self, *kinds): self.kinds = kinds
    def __enter__(self): return self
    def __exit__(self, kind, e, trace): return kind is not None and issubclass(kind, self.kinds)
`;
export const operator = `
def add(a, b): return a + b
def sub(a, b): return a - b
def mul(a, b): return a * b
def truediv(a, b): return a / b
def floordiv(a, b): return a // b
def mod(a, b): return a % b
def neg(a): return -a
def not_(a): return not a
def and_(a, b): return a & b
def or_(a, b): return a | b
def xor(a, b): return a ^ b
def eq(a, b): return a == b
def ne(a, b): return a != b
def lt(a, b): return a < b
def le(a, b): return a <= b
def gt(a, b): return a > b
def ge(a, b): return a >= b
def itemgetter(*keys): return (lambda x: x[keys[0]]) if len(keys) == 1 else (lambda x: tuple(x[k] for k in keys))
def attrgetter(name): return lambda x: getattr(x, name)
def methodcaller(name, *args): return lambda x: getattr(x, name)(*args)
`;
export const string = `
ascii_lowercase = 'abcdefghijklmnopqrstuvwxyz'
ascii_uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
ascii_letters = ascii_lowercase + ascii_uppercase
digits = '0123456789'
hexdigits = '0123456789abcdefABCDEF'
octdigits = '01234567'
punctuation = '!"#$%&\\'()*+,-./:;<=>?@[\\\\]^_\\x60{|}~'
whitespace = ' \\t\\n\\r\\x0b\\x0c'
printable = digits + ascii_letters + punctuation + whitespace
def capwords(s): return ' '.join(w.capitalize() for w in s.split())
`;
export const typing = `
class _Any:
    def __getitem__(self, x): return self
    def __call__(self, *args, **more): return args[-1] if args else self
    def __or__(self, o): return self
    __ror__ = __or__
Any = Union = Optional = List = Dict = Tuple = Set = FrozenSet = Callable = Iterable = Iterator = Generator = Sequence = Mapping = Type = Literal = Final = ClassVar = TypeVar = Self = _Any()
class NamedTuple: pass
TYPE_CHECKING = False
def cast(kind, v): return v
`;
export const abc = `
class ABC: pass
ABCMeta = type
def abstractmethod(fn): return fn
`;
