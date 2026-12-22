class Animal:
    count = 0
    def __init__(self, name, legs=4):
        self.name = name
        self.legs = legs
        Animal.count += 1
    def speak(self): return "..."
    def __repr__(self): return f"{type(self).__name__}({self.name!r})"
    def __str__(self): return self.name + ": " + self.speak()
class Dog(Animal):
    def __init__(self, name):
        super().__init__(name)
        self.tricks = []
    def speak(self): return "Woof"
    def add(self, *t, **k):
        self.tricks.extend(t)
        self.tricks += sorted(k.items())
        return self
class Puppy(Dog):
    def speak(self): return super().speak() + "!"
d = Dog("Rex"); p = Puppy("Bit")
print(d, p, [d, p], repr(d), d.legs, Animal.count, p.add("sit", "roll", x=1).tricks, d.tricks)
print(isinstance(p, Animal), isinstance(p, (int, Dog)), issubclass(Puppy, Animal), isinstance(3, int), isinstance(True, int), type(3) == int, type(p) is Puppy, hasattr(p, "name"), hasattr(p, "zz"), getattr(p, "zz", 7))
class V:
    def __init__(self, x, y): self.x, self.y = x, y
    def __add__(self, o): return V(self.x + o.x, self.y + o.y)
    def __mul__(self, k): return V(self.x * k, self.y * k)
    __rmul__ = __mul__
    def __eq__(self, o): return isinstance(o, V) and (self.x, self.y) == (o.x, o.y)
    def __lt__(self, o): return self.x < o.x
    def __neg__(self): return V(-self.x, -self.y)
    def __len__(self): return 2
    def __getitem__(self, i): return (self.x, self.y)[i]
    def __iter__(self): yield self.x; yield self.y
    def __bool__(self): return self.x != 0
    def __call__(self, a): return self.x * a
    def __contains__(self, v): return v in (self.x, self.y)
    def __repr__(self): return "V(%d, %d)" % (self.x, self.y)
    def __iadd__(self, o): self.x += o.x; return self
    def __hash__(self): return self.x
v = V(1, 2)
print(v + V(3, 4), v * 2, 3 * v, v == V(1, 2), v != V(1, 2), -v, len(v), v[1], list(v), v(10), 2 in v, bool(V(0, 1)), V(1, 1) < V(2, 0), sorted([V(3, 0), V(1, 0)]), max(V(1, 0), V(5, 0)))
v += V(5, 5); print(v); a, b = v; print(a, b)
class T:
    unit = "C"
    def __init__(self): self._t = 20
    @property
    def f(self): return self._t * 9 / 5 + 32
    @f.setter
    def f(self, v): self._t = (v - 32) * 5 / 9
    @staticmethod
    def add(a, b): return a + b
    @classmethod
    def make(cls): c = cls(); c._t = 30; return c
t = T(); print(t.f); t.f = 212; print(t._t, T.add(1, 2), t.add(3, 4), T.make()._t, T.unit, t.unit); t.unit = "K"; print(T.unit, t.unit)
def outer():
    n = 0
    def inc(by=1):
        nonlocal n
        n += by
        return n
    return inc
c = outer(); c(); c(5); print(c(), outer()())
def deco(f):
    def w(*a, **k):
        print("call", f.__name__, a, k)
        return f(*a, **k)
    return w
@deco
def add(a, b=2, *, c=3): return a + b + c
print(add(1), add(1, 5, c=0))
def show(a, *args, k=1, **kw): print(a, args, k, sorted(kw.items()))
show(1); show(1, 2, 3, k=4, z=5); show(*[1, 2], **{"k": 3, "y": 1})
def gen(n):
    for i in range(n):
        got = yield i * i
        if got: print("got", got)
    return "end"
print(list(gen(4)), sum(gen(4)), [x for x in gen(3) if x]); g = gen(3); print(next(g), g.send("hi"), next(g), next(g, "over"))
def both(): 
    r = yield from gen(2)
    yield r
print(list(both()), (lambda *a: len(a))(1, 2, 3), (lambda x, y=2: x * y)(4))
class Ctx:
    def __enter__(self): print("in"); return self
    def __exit__(self, t, e, tb): print("out", t.__name__ if t else None); return t is KeyError
with Ctx() as cx: print("body")
with Ctx(): {}["x"]
try:
    with Ctx(): raise ValueError("boom")
except ValueError as e: print("caught", e, e.args, repr(e))
def f(x):
    try:
        if x == 0: return "ret"
        if x == 1: raise KeyError("k")
        if x == 2: [][1]
        return "end"
    except KeyError as e: return "key " + str(e)
    except (IndexError, TypeError): return "index"
    else: return "else"
    finally: print("finally", x, end="; ")
print(f(0), f(1), f(2), f(3))
class MyErr(Exception):
    def __init__(self, code): super().__init__("code", code); self.code = code
try:
    try: raise MyErr(5)
    except MyErr as e: print(e.code, e, e.args); raise
except Exception as e: print(type(e).__name__)
try: raise RuntimeError
except RuntimeError as e: print(repr(str(e)))
def rec(n): return 0 if n == 0 else 1 + rec(n - 1)
print(rec(50)); x = 5
def g1(): global x; x = 6
g1(); print(x, [f(3) for f in [lambda a, i=i: a * i for i in range(3)]])
class It:
    def __init__(self, n): self.n = n
    def __iter__(self): return self
    def __next__(self):
        if self.n == 0: raise StopIteration
        self.n -= 1
        return self.n
print(list(It(3)), sum(It(4)), 2 in It(5)); assert True
try: assert 1 == 2, "msg"
except AssertionError as e: print("assert", e)
class A:
    def who(self): return "A"
class B(A):
    def who(self): return "B" + super().who()
class C(A):
    def who(self): return "C" + super().who()
class D(B, C): pass
print(D().who(), D.__name__, callable(D), callable(3)); print((n := 5) + n, n)
class G:
    def __getattr__(self, name): return "no " + name
    def __setitem__(self, k, v): self.last = (k, v)
    def __delitem__(self, k): self.gone = k
o = G(); o[1] = 2; del o[3]; print(o.last, o.gone, o.zip); o.new = 1; del o.new; print(o.new)
import asyncio
async def job(n, s):
    for i in range(2): print(n, i); await asyncio.sleep(s)
    return n
async def main():
    t = asyncio.create_task(job("a", 0.02))
    print(await asyncio.gather(job("b", 0.05), t))
asyncio.run(main())
