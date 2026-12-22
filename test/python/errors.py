# What Python says when something goes wrong
def one(a):
    pass


def two(a, b, *, c):
    pass


def early():
    print(x)
    x = 1


def unpack(values):
    a, b = values


things = [
    lambda: 1 / 0,
    lambda: int('x'),
    lambda: int('12a', 16),
    lambda: float('abc'),
    lambda: 'a' + 1,
    lambda: 1 + 'a',
    lambda: [1][5],
    lambda: {}['a'],
    lambda: None.foo,
    lambda: nope,
    lambda: len(3),
    lambda: one(),
    lambda: one(1, 2),
    lambda: one(b=1),
    lambda: one(1, a=1),
    lambda: two(),
    lambda: two(1, 2),
    lambda: early(),
    lambda: unpack((1,)),
    lambda: unpack((1, 2, 3)),
    lambda: 'x'(),
    lambda: iter(5),
    lambda: [1].remove(3),
    lambda: [1].index(3),
    lambda: [].pop(),
    lambda: open('/nowhere/file.txt'),
]
for thing in things:
    try:
        thing()
    except Exception as e:
        print(type(e).__name__, e)
try:
    import nowhere
except ImportError as e:
    print(e)


class Late(Exception):
    def __init__(self, text, minutes):
        super().__init__(text)
        self.minutes = minutes


try:
    raise Late('bus', 5)
except Late as e:
    print(e, e.minutes, e.args)
