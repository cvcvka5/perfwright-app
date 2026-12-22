print(7 // 2, -7 // 2, 7 // -2, 7 % 3, -7 % 3, 7 % -3, divmod(-7, 2))
print(7.5 // 2, -7.5 % 2, 2 ** 10, 2 ** -1, 2 ** 100, (-3) ** 3, 2 ** 0.5)
print(1 / 3, 10 / 5, 1e20, 1e16, 1e15, 1.5e-7, 0.0001, 0.00001, 123456789.123, -0.0, 1e100)
print(0xff, 0b1010, 0o17, 1_000_000, 0xFF_FF, 1e3, 5., .5)
print(1 << 40, 1 << 70, (1 << 70) >> 68, -1 >> 3, ~5, 5 & 3, 5 | 3, 5 ^ 3, -5 & 0xff)
print((1 << 64) - 1, (1 << 64) & 0xffffffffffff, 12345678901234567890 % 97, -(2 ** 65) // 3)
print(True + True, True == 1, 1.0 == 1, 0.1 + 0.2, not 0, 3 > 2 > 1, 1 < 3 < 2)
print(round(2.5), round(3.5), round(-2.5), round(2.675, 2), round(1234.5678, 1), round(5), round(1234, -2) if False else "")
print(int("42"), int("-0x1f", 16), int("1010", 2), int(3.99), int(-3.99), int("ff", 16), int("0b11", 0), int(" 7 "))
print(float("1.5"), float("1e3"), float("-inf"), float("nan"), float(7), float(".5"))
print(abs(-4), abs(-4.5), min(3, 1, 2), max([1, 5, 2]), sum([1, 2, 3]), sum([0.5, 1], 10), pow(3, 4), pow(3, 4, 5))
print(bin(10), hex(255), oct(8), bin(-5), hex(-255), chr(65), ord("a"))
print(bool(0), bool(""), bool([]), bool([0]), bool(0.0), bool("0"), bool(None))
print((255).to_bytes(2, "big"), (1000).to_bytes(4, "little"), int.from_bytes(b"\x01\x02", "big"), int.from_bytes(b"\x01\x02", "little"))
print(1 if 0 else 2, 0 or 5, 3 and 4, None or 0, 1 and 0)
a = 10
a += 5; a -= 3; a *= 2; a //= 5; a **= 3; a %= 50; a <<= 2; a |= 1; a &= 0xf; a ^= 3; a >>= 1
print(a)
b = 7
b /= 2
print(b)
import math
print(math.sqrt(2), math.pi, math.floor(-2.5), math.ceil(-2.5), math.trunc(-2.5), math.degrees(math.pi), math.log(8, 2), math.isnan(math.nan))
print(math.factorial(20), math.factorial(25), math.gcd(12, 18), math.copysign(3, -1), math.fmod(-7, 3), math.modf(2.5), math.hypot(3, 4))
for bad in ("1 / 0", ):
    try:
        1 / 0
    except ZeroDivisionError:
        print("zero")
try:
    int("x")
except ValueError as e:
    print("ValueError")
try:
    1 % 0
except ArithmeticError:
    print("arithmetic")
print(float(2 ** 60), int(1e18), 3.0, 1e22, 1.0e-10, 100000.0, 1234567.0)
print(5 .bit_length(), (0).bit_length(), 2 ** 53 + 1, (2 ** 53) * 3 + 1, 9007199254740993 - 1)
print(1 == 1.0, hash(1) == hash(1.0), {1: "a", 1.0: "b", True: "c"})
