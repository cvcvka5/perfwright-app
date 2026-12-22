# The standard functions, files and collections
import json
import math
import os
import sys
import threading
import time
from collections import Counter, defaultdict, deque, namedtuple

print(round(1234, -2), round(1250, -2), round(-15, -1), 1.0 // 0.1, 7.5 // -2, 5 // 0.3)
print('Hi'.swapcase(), 'x'.center(5, '*'), 'abc'.removeprefix('a'), 'abc'.removesuffix('c'), 'a\tb'.expandtabs(4))
print({'a': 1}.items(), {'a': 1}.keys(), {'a': 1}.values(), (2.0).is_integer())
print(math.gcd(12, 18), math.lcm(4, 6), math.comb(5, 2), math.perm(5, 2), math.isqrt(17), math.prod([1, 2, 3]))
print(math.tau, math.fsum([0.1] * 10))
print('to the screen', file=sys.stdout)
sys.stdout.write('and again\n')

Point = namedtuple('Point', 'x y', defaults=[0])
p = Point(1)
print(p, p._replace(y=5), p._asdict(), p._fields, Point._make([3, 4]))
d = deque([1, 2, 3], maxlen=3)
d.append(4)
d.rotate(1)
print(d, 2 in d, d.count(4))
d.extendleft([7, 8])
print(d)
c = Counter('hello')
c.update('oh')
print(c.most_common(1), c['l'], c['z'], c)
groups = defaultdict(list)
groups['a'].append(1)
print(groups, len(groups))

print(json.dumps({'b': 1, 'a': [1.5, None, True, {}]}, indent=2, sort_keys=True))
print(json.dumps([1, {'a': 2}], separators=(',', ':')))

os.makedirs('/tmp/perfwright-test', exist_ok=True)
name = os.path.join('/tmp/perfwright-test', 'log.txt')
with open(name, 'w') as f:
    print(f.write('one\ntwö\n'))
    print('three', 3, file=f)
with open(name, 'a') as f:
    f.write('four')
with open(name) as f:
    print(repr(f.read()), repr(f.read()))
with open(name) as f:
    print([line.strip() for line in f])
f = open(name, 'rb')
f.seek(4)
print(f.readline(), f.tell(), f.closed)
f.close()
print(f.closed, os.path.exists(name), os.path.getsize(name), os.path.splitext(name), os.listdir('/tmp/perfwright-test'))
with open(name, 'w') as f:
    json.dump({'a': 1}, f)
with open(name) as f:
    print(json.load(f))
os.rename(name, name + '2')
os.remove(name + '2')
print(os.path.exists(name), os.path.exists(name + '2'))


class Box:
    def __init__(self, size):
        self._size = size

    def __eq__(self, other):
        return self._size == other._size

    @property
    def size(self):
        return self._size

    @size.setter
    def size(self, value):
        self._size = value

    @size.deleter
    def size(self):
        print('gone')


print(Box(1) in [Box(2), Box(1)], [Box(2), Box(1)].index(Box(1)), [Box(1), Box(1)].count(Box(1)), vars(Box(3)))
b = Box(1)
b.size += 4
print(b.size)
del b.size

done = []
lock = threading.Lock()


def work(name, wait):
    for i in range(3):
        time.sleep(wait)
        with lock:
            done.append(name + str(i))


threads = [threading.Thread(target=work, args=('a', 0.02)), threading.Thread(target=work, args=('b', 0.05))]
for t in threads:
    t.start()
print(threads[0].is_alive(), done)
for t in threads:
    t.join()
print(threads[0].is_alive(), done)
ready = threading.Event()
threading.Timer(0.02, ready.set).start()
print(ready.wait(0.001), ready.wait(1), ready.is_set())
now = time.localtime()
print(now.tm_year == now[0], len(now), time.strftime('%Y-%m-%d', time.gmtime(0)))
