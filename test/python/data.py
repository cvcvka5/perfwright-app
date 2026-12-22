l = [3, 1, 2]
l.append(5); l.insert(1, 9); l.extend([7, 8]); l += (4,)
print(l, len(l), l.index(9), l.count(1), 9 in l, l[-2:], l[::2])
l.sort(); print(l); l.sort(reverse=True); print(l); l.reverse(); print(l, l.pop(), l.pop(0), l)
l.remove(5); del l[0]; print(l); l[1:3] = [0, 0, 0]; print(l); del l[::2]; print(l); l[:] = []; print(l, [1] * 3, [1, 2] + [3])
print(sorted(["bb", "a", "ccc"], key=len), sorted([3, 1, 2], key=lambda x: -x), sorted({"b": 1, "a": 2}), [1, 2] == [1, 2], [1, 2] < [1, 3], (1, 2) < (1, 2, 0))
people = [("Al", 30), ("Bo", 25), ("Cy", 30)]
print(sorted(people, key=lambda p: (-p[1], p[0])), max(people, key=lambda p: p[1]), min(5, 2, key=lambda x: -x))
d = {"a": 1, "b": 2}
d["c"] = 3; d.update({"d": 4}, e=5); print(d, len(d), d["a"], d.get("z"), d.get("z", 0), "a" in d, 1 in d)
print(list(d), list(d.keys()), list(d.values()), list(d.items()), d.pop("a"), d.pop("zz", None), d.setdefault("q", []), d)
del d["b"]; print(d, {**d, "x": 1}, dict([("p", 1), ("r", 2)]), dict(a=1), dict.fromkeys("ab", 0), {1: 2} | {3: 4})
for k, v in sorted(d.items(), key=lambda kv: str(kv)): print(k, v)
s = {3, 1, 2}; s.add(4); s.discard(9); s.remove(1)
print(sorted(s), sorted(s & {2, 3}), s | {9} == {2, 3, 4, 9}, s - {2}, s ^ {2, 10} == {3, 4, 10}, {2} <= s, s.issubset({2, 3, 4, 5}), s.isdisjoint({7}), len(s), set("aab") == {"a", "b"}, frozenset([1]))
t = (1, 2, 3); a, b, c = t; (x, y), z = (1, 2), 3; first, *rest = [1, 2, 3]; *init, last = "abc"; p, *q, r = range(5)
print(a, b, c, x, y, z, first, rest, init, last, p, q, r, t + (4,), t * 2, t.index(2), t.count(1), (1,), t[1:])
a, b = b, a; print(a, b)
print([i * i for i in range(5)], [i for i in range(10) if i % 2 if i > 3], [(i, j) for i in range(2) for j in "ab"], {i: i * i for i in range(3)}, {i % 3 for i in range(9)}, [[0] * 2 for _ in range(2)])
print(list(range(5)), list(range(2, 8, 3)), list(range(5, 0, -2)), range(3), range(1, 5, 2), len(range(0, 10, 3)), 4 in range(0, 10, 2), range(10)[2:5], range(10)[-1])
print(list(zip([1, 2, 3], "ab")), list(enumerate("ab", 1)), list(map(lambda x, y: x + y, [1, 2], [3, 4])), list(filter(None, [0, 1, 2])), list(reversed([1, 2, 3])), any([0, 1]), all([]), all([1, 0]))
print(sum(i for i in range(5)), "".join(sorted(set("hello"))), max((len(w), w) for w in ["a", "bbb", "cc"]))
m = [[1, 2], [3, 4]]; m[0][1] = 9; n = m; n.append(5); c = m[:]; c.append(6); print(m, c, m is n, m is c, [list(r) for r in zip(*[[1, 2], [3, 4]])])
print({(1, 2): "t", "s": 1, None: 0, 2.5: "f"}[(1, 2)], (1, [2, 3], {"a": (4,)}), [None, True, 1.0], {"a": {"b": [1]}}["a"]["b"][0])
i = 0
while True:
    i += 1
    if i == 3: continue
    if i > 5: break
    print(i, end=" ")
else: print("never")
print()
for i in range(3): pass
else: print("done", i)
for i in range(3):
    if i == 1: break
else: print("never")
import json, struct
from collections import OrderedDict, namedtuple, deque
print(json.dumps({"a": [1, 2.5, None, True], "b": "x\"y"}), json.loads('{"k": [1, 2.0, {"z": null}], "t": true}'))
print(struct.pack("<HhB", 65535, -2, 7), struct.unpack(">Hh", b"\x01\x02\xff\xfe"), struct.calcsize("<IHB"), struct.unpack("<f", struct.pack("<f", 1.5)), struct.unpack("<3s", b"abc"))
P = namedtuple("P", ["x", "y"]); o = P(1, y=2); print(o, o.x, o[1], o == (1, 2), P("a", "b"))
q = deque([1, 2, 3], 3); q.append(4); print(list(q), q.popleft(), len(q)); print(OrderedDict([("z", 1), ("a", 2)])["a"])
