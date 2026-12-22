# The modules of a full-size Python, and what classes can do with them
import itertools as it

print(
    list(it.chain.from_iterable([[1], [2]])),
    list(it.islice([1, 2, 3, 4, 5], 1, 5, 2)),
    list(it.islice('abc', 2)),
    list(it.takewhile(lambda x: x < 3, [1, 2, 3, 1])),
    list(it.dropwhile(lambda x: x < 3, [1, 2, 3, 1])),
    list(it.starmap(pow, [(2, 3)])),
    list(it.pairwise([1, 2, 3])),
    list(it.accumulate([1, 2, 3], initial=5)),
    list(it.product([1, 2], repeat=2)),
    list(it.compress('abc', [1, 0, 1])),
    list(it.filterfalse(None, [0, 1])),
    list(it.permutations('abc', 2)),
    list(it.combinations_with_replacement('ab', 2)),
    list(it.zip_longest('a', 'bc', fillvalue='-')),
)
from datetime import *

for y, m, d in (
    (1970, 1, 1),
    (2000, 2, 29),
    (1999, 12, 31),
    (2100, 3, 1),
    (2024, 12, 31),
    (1, 1, 1),
    (9999, 12, 31),
    (2023, 1, 1),
):
    x = date(y, m, d)
    print(
        x, x.toordinal(), x.weekday(), x.isoweekday(), date.fromordinal(x.toordinal()) == x, x.timetuple()[7], repr(x)
    )
a = datetime(2024, 2, 28, 23, 59, 59, 5)
print(
    a + timedelta(seconds=2),
    a - timedelta(days=60),
    a - datetime(2023, 1, 1),
    repr(a),
    str(a.time()),
    a.date(),
    a.isoformat(timespec='minutes'),
    f'{a:%d.%m.%y %H:%M}',
    f'{a}',
    a.replace(year=2020, minute=0),
    a.timestamp() if False else '',
)
print(
    timedelta(days=-1, hours=5),
    repr(timedelta(1, 2, 3)),
    timedelta(minutes=90) / 2,
    timedelta(hours=1) / timedelta(minutes=20),
    timedelta(weeks=1).days,
    timedelta(hours=1) > timedelta(minutes=5),
    -timedelta(1),
    abs(-timedelta(1)),
    timedelta(0) == timedelta(),
    bool(timedelta(0)),
    sum([timedelta(1), timedelta(2)], timedelta()),
    timedelta(seconds=1.5),
    repr(timedelta(0)),
    divmod(100, 7),
)
print(
    datetime.strptime('5 Mar 2024 2:07 PM', '%d %b %Y %I:%M %p'),
    datetime.fromisoformat('2024-05-06T07:08:09.123'),
    datetime.fromisoformat('2024-05-06'),
    datetime.strptime('12/31/99', '%m/%d/%y'),
    datetime(2024, 1, 1, tzinfo=timezone.utc).isoformat(),
    time(8, 30),
    repr(time(8, 30)),
    time(8) < time(9),
    datetime.combine(date(2024, 1, 2), time(3, 4)),
    datetime(2024, 1, 1, tzinfo=timezone.utc).timestamp(),
)
try:
    date(2023, 2, 29)
except ValueError as e:
    print(e)
try:
    datetime.strptime('x', '%d')
except ValueError as e:
    print(e)
from dataclasses import *


@dataclass(order=True)
class P:
    x: int
    y: float = 1.5
    tags: list = field(default_factory=list, compare=False)

    def total(self):
        return self.x + self.y


@dataclass
class Q(P):
    z: str = 'z'

    def __post_init__(self):
        self.w = self.x * 2


@dataclass(frozen=True)
class F:
    a: int


p = P(1)
q = Q(2, z='k')
print(
    p,
    q,
    q.w,
    p < P(2),
    p == P(1),
    asdict(q),
    astuple(p),
    replace(p, x=9),
    p.total(),
    P(1).tags is P(1).tags,
    [f.name for f in fields(q)],
)
try:
    F(1).a = 2
except FrozenInstanceError as e:
    print(type(e).__name__, e)
try:
    P()
except TypeError as e:
    print(e)
from enum import *


class S(Enum):
    OFF = auto()
    ON = auto()
    ALSO = 2

    def next(self):
        return S.ON if self is S.OFF else S.OFF


class L(IntEnum):
    LOW = 1
    HIGH = 5


print(
    S.OFF,
    repr(S.ON),
    S.OFF.next(),
    S(1),
    S['ON'],
    list(S),
    len(S),
    S.ON is S.ALSO,
    S.ON == 2,
    S.ON in [S.ON],
    {S.ON: 1}[S.ON],
    isinstance(S.ON, S),
    S.ON.name,
    S.OFF != S.ON,
)
print(
    L.HIGH > 3,
    L.LOW + 1,
    L.HIGH == 5,
    int(L.LOW),
    L.LOW < L.HIGH,
    max(L.LOW, L.HIGH).name,
    f'{L.LOW}',
    [x.value for x in L],
)
try:
    S(9)
except ValueError as e:
    print(e)
import re

m = re.match(r'(?P<k>\w+)\s*=\s*(?P<v>\d+)', 'temp = 21 C')
print(m, m['k'], m.groupdict(), m.span('v'), m.start(), m.end(2), m.group(1, 2), m.string)
print(
    re.sub(r'(\w+)@(\w+)', r'\2 at \1', 'a@b c@d'),
    re.sub('a', lambda m: m.group().upper(), 'banana', count=2),
    re.subn('x', 'y', 'axx'),
    re.split(r'(-)', 'a-b-c'),
    re.split(',', 'a,b,c', maxsplit=1),
    re.findall('(?i)A', 'aA') if False else '',
    re.findall('a', 'aA', re.I),
    re.findall(r'^\w', "ab\ncd", re.M),
    re.search('a.b', 'a\nb', re.S).group(),
    re.match(r'\d+$', '12\n') is not None,
    re.fullmatch(r'\d+', '12\n'),
    re.escape('a.b*c'),
    [m.start() for m in re.finditer('a', 'banana')],
    re.search(r'[\]\[]', 'x]'),
    re.search(r'(a)|(b)', 'b').groups(),
    re.compile(
        r'''\d + # digits
  \. ''',
        re.X,
    )
    .match('12.')
    .group(),
    re.search(rb'\d+', b'ab12').group(),
)
p = re.compile(r'T:(-?\d+\.\d)')
print([float(x) for x in p.findall('T:21.5 T:-3.0')], p.pattern)
import statistics as s, copy, string, operator, functools, contextlib

d = [2, 4, 4, 5, 9]
print(
    s.mean(d),
    s.median(d),
    s.mode(d),
    round(s.stdev(d), 6),
    round(s.pstdev(d), 6),
    s.mean([1, 2]),
    s.median([1, 2, 3, 4]),
    s.mean([1.5, 2.5]),
)
a = [1, [2], {'k': [3]}]
b = copy.copy(a)
c = copy.deepcopy(a)
a[1].append(9)
a[2]['k'].append(8)
print(b, c)


class T:
    pass


t = T()
t.l = [1]
u = copy.deepcopy(t)
t.l.append(2)
print(u.l, copy.copy(t).l is t.l)
print(
    string.punctuation,
    repr(string.whitespace),
    string.capwords('hello big world'),
    sorted([(1, 'b'), (2, 'a')], key=operator.itemgetter(1)),
    operator.mul(3, 4),
)


@functools.lru_cache(maxsize=None)
def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)


print(fib(60), functools.partial(int, base=2)('101'))


@contextlib.contextmanager
def tag(n):
    print('<', n)
    try:
        yield n * 2
    finally:
        print('>', n)


with tag(2) as x:
    print(x)
try:
    with tag(1):
        raise ValueError('in')
except ValueError as e:
    print('out', e)
with contextlib.suppress(KeyError):
    {}['x']
print('on')
import csv, os

n = '/tmp/pw.csv'
with open(n, 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['time', 'a,b', 'q"t'])
    w.writerows([[1, 2.5, None], ['x', 'y z', '']])
with open(n, newline='') as f:
    print(repr(f.read()))
with open(n) as f:
    for row in csv.reader(f):
        print(row)
with open(n, 'w') as f:
    w = csv.DictWriter(f, fieldnames=['a', 'b'])
    w.writeheader()
    w.writerow({'a': 1, 'b': 2})
with open(n) as f:
    print([dict(r) for r in csv.DictReader(f)])
os.remove(n)


class A:
    def __setattr__(self, n, v):
        print('set', n)
        super().__setattr__(n, v)

    def __getattr__(self, n):
        return n + '?'


a = A()
a.x = 1
print(a.x, a.y)


class V:
    def __init__(self, *a):
        self.a = a

    def __add__(self, o):
        return V(*[x + y for x, y in zip(self.a, o.a)])

    def __iadd__(self, o):
        self.a = tuple(x + 1 for x in self.a)
        return self

    def __radd__(self, o):
        return ('r', o)

    def __neg__(self):
        return V(*[-x for x in self.a])

    def __abs__(self):
        return sum(self.a)

    def __format__(self, s):
        return 'V' + s

    def __iter__(self):
        return iter(self.a)

    def __len__(self):
        return len(self.a)

    def __repr__(self):
        return 'V' + str(self.a)

    def __float__(self):
        return 1.5

    def __int__(self):
        return 7


v = V(1, 2)
v += v
print(v + v, 5 + v, -v, abs(v), f'{v:x}', list(v), len(v), float(v), int(v), [*v], sum(v), max(v), tuple(v))
