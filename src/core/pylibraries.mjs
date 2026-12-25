// Libraries for Python programs, written in Python: displays, sensors and strips for MicroPython, gpiozero and the like for a Raspberry Pi.
// They have the names and functions of the well-known ones, but are short versions of our own.
// They may import machine, whatever Python the program is written for. micro, full: which Python has it.

import { SENSORS, adafruitStrip } from './pysensors.mjs';
import * as standard from './pystandard.mjs';
import { gpiozero, gpiozeroTools, picozero } from './pyzero.mjs';

const neopixel = `
import machine
class NeoPixel:
    ORDER = (1, 0, 2, 3)
    def __init__(self, pin, n, bpp=3, timing=1):
        self.pin = pin
        self.n = n
        self.bpp = bpp
        self.buf = bytearray(n * bpp)
        self.timing = timing
        pin.init(pin.OUT)
    def __len__(self): return self.n
    def __setitem__(self, i, v):
        if i < 0: i += self.n
        if not 0 <= i < self.n: raise IndexError('index out of range')
        for k in range(self.bpp): self.buf[i * self.bpp + self.ORDER[k]] = v[k]
    def __getitem__(self, i):
        if i < 0: i += self.n
        if not 0 <= i < self.n: raise IndexError('index out of range')
        return tuple(self.buf[i * self.bpp + self.ORDER[k]] for k in range(self.bpp))
    def fill(self, v):
        for i in range(self.n): self[i] = v
    def write(self): machine.bitstream(self.pin, 0, self.timing, self.buf)
`;
const dht = `
import machine
class DHTBase:
    def __init__(self, pin):
        self.pin = pin
        self.buf = bytearray(5)
    def measure(self):
        b = self.buf
        machine._dht(self.pin, b)
        if (b[0] + b[1] + b[2] + b[3]) & 0xff != b[4]: raise Exception('checksum error')
class DHT11(DHTBase):
    def humidity(self): return self.buf[0]
    def temperature(self): return self.buf[2]
class DHT22(DHTBase):
    def humidity(self): return (self.buf[0] << 8 | self.buf[1]) * 0.1
    def temperature(self):
        t = ((self.buf[2] & 0x7f) << 8 | self.buf[3]) * 0.1
        return -t if self.buf[2] & 0x80 else t
`;
const onewire = `
import machine
class OneWireError(Exception): pass
class OneWire:
    SEARCH_ROM = 0xf0
    MATCH_ROM = 0x55
    SKIP_ROM = 0xcc
    def __init__(self, pin):
        self.pin = pin
        pin.init(pin.OPEN_DRAIN, pin.PULL_UP, value=1)
    def reset(self, required=False):
        there = machine._wire_reset(self.pin)
        if required and not there: raise OneWireError
        return there
    def readbit(self): return machine._wire_readbit(self.pin)
    def readbyte(self): return machine._wire_readbyte(self.pin)
    def readinto(self, buf):
        for i in range(len(buf)): buf[i] = machine._wire_readbyte(self.pin)
    def writebit(self, v): return machine._wire_writebit(self.pin, v)
    def writebyte(self, v): return machine._wire_writebyte(self.pin, v)
    def write(self, buf):
        for b in buf: machine._wire_writebyte(self.pin, b)
    def select_rom(self, rom):
        self.reset()
        self.writebyte(self.MATCH_ROM)
        self.write(rom)
    def scan(self):
        found = []
        last = 65
        rom = False
        for i in range(0xff):
            rom, last = self._search_rom(rom, last)
            if rom: found.append(rom)
            if last == 0: break
        return found
    def _search_rom(self, l_rom, diff):
        if not self.reset(): return None, 0
        self.writebyte(self.SEARCH_ROM)
        if not l_rom: l_rom = bytearray(8)
        rom = bytearray(8)
        next_diff = 0
        i = 64
        for byte in range(8):
            r_b = 0
            for bit in range(8):
                b = self.readbit()
                if self.readbit():
                    if b: return None, 0
                elif not b:
                    if diff > i or ((l_rom[byte] & (1 << bit)) and diff != i):
                        b = 1
                        next_diff = i
                self.writebit(b)
                if b: r_b |= 1 << bit
                i -= 1
            rom[byte] = r_b
        return rom, next_diff
    def crc8(self, data):
        crc = 0
        for b in data:
            for i in range(8):
                odd = (crc ^ b) & 1
                crc = crc >> 1 ^ (0x8c if odd else 0)
                b >>= 1
        return crc
`;
const ds18x20 = `
class DS18X20:
    def __init__(self, onewire):
        self.ow = onewire
        self.buf = bytearray(9)
    def scan(self): return [rom for rom in self.ow.scan() if rom[0] in (0x10, 0x22, 0x28)]
    def convert_temp(self):
        self.ow.reset(True)
        self.ow.writebyte(0xcc)
        self.ow.writebyte(0x44)
    def read_scratch(self, rom):
        self.ow.reset(True)
        self.ow.select_rom(rom)
        self.ow.writebyte(0xbe)
        self.ow.readinto(self.buf)
        if self.ow.crc8(self.buf): raise Exception('CRC error')
        return self.buf
    def write_scratch(self, rom, buf):
        self.ow.reset(True)
        self.ow.select_rom(rom)
        self.ow.writebyte(0x4e)
        self.ow.write(buf)
    def read_temp(self, rom):
        b = self.read_scratch(rom)
        t = b[1] << 8 | b[0]
        if t & 0x8000: t = -((t ^ 0xffff) + 1)
        return t / 16
`;

const ssd1306 = `
import framebuf
class SSD1306(framebuf.FrameBuffer):
    def __init__(self, width, height, external_vcc):
        self.width = width
        self.height = height
        self.pages = height // 8
        self.buffer = bytearray(self.pages * width)
        super().__init__(self.buffer, width, height, framebuf.MONO_VLSB)
        self.init_display()
    def init_display(self):
        for cmd in (0xae, 0x20, 0, 0x40, 0xa1, 0xa8, self.height - 1, 0xc8, 0xd3, 0, 0xda, 0x12 if self.height == 64 else 2, 0xd5, 0x80, 0xd9, 0xf1, 0xdb, 0x30, 0x81, 0xff, 0xa4, 0xa6, 0x8d, 0x14, 0xaf):
            self.write_cmd(cmd)
        self.fill(0)
        self.show()
    def poweroff(self): self.write_cmd(0xae)
    def poweron(self): self.write_cmd(0xaf)
    def contrast(self, v):
        self.write_cmd(0x81)
        self.write_cmd(v)
    def invert(self, on): self.write_cmd(0xa6 | (on & 1))
    def rotate(self, on):
        self.write_cmd(0xc0 | ((on & 1) << 3))
        self.write_cmd(0xa0 | (on & 1))
    def show(self):
        for cmd in (0x21, 0, self.width - 1, 0x22, 0, self.pages - 1): self.write_cmd(cmd)
        self.write_data(self.buffer)
class SSD1306_I2C(SSD1306):
    def __init__(self, width, height, i2c, addr=0x3c, external_vcc=False):
        self.i2c = i2c
        self.addr = addr
        super().__init__(width, height, external_vcc)
    def write_cmd(self, cmd): self.i2c.writeto(self.addr, bytes((0x80, cmd)))
    def write_data(self, buf): self.i2c.writevto(self.addr, (b'\\x40', buf))
`;
const sh1106 = `
import framebuf
class SH1106(framebuf.FrameBuffer):
    def __init__(self, width, height, rotate=0):
        self.width = width
        self.height = height
        self.pages = height // 8
        self.buffer = bytearray(self.pages * width)
        super().__init__(self.buffer, width, height, framebuf.MONO_VLSB)
        self.flip(rotate == 180, False)
        self.fill(0)
        self.poweron()
        self.show()
    def poweroff(self): self.write_cmd(0xae)
    def poweron(self): self.write_cmd(0xaf)
    def sleep(self, on): self.write_cmd(0xae | (not on))
    def contrast(self, v):
        self.write_cmd(0x81)
        self.write_cmd(v)
    def invert(self, on): self.write_cmd(0xa6 | (on & 1))
    def flip(self, on=True, update=True):
        self.write_cmd(0xa0 if on else 0xa1)
        self.write_cmd(0xc0 if on else 0xc8)
        if update: self.show()
    def show(self, full_update=False):
        for page in range(self.pages):
            for cmd in (0xb0 | page, 2, 0x10): self.write_cmd(cmd)
            self.write_data(memoryview(self.buffer)[self.width * page:self.width * (page + 1)])
class SH1106_I2C(SH1106):
    def __init__(self, width, height, i2c, res=None, addr=0x3c, rotate=0, external_vcc=False, delay=0):
        self.i2c = i2c
        self.addr = addr
        super().__init__(width, height, rotate)
    def write_cmd(self, cmd): self.i2c.writeto(self.addr, bytes((0x80, cmd)))
    def write_data(self, buf): self.i2c.writevto(self.addr, (b'\\x40', buf))
`;
// a character display, by its four data wires; the subclasses know how to reach them
const lcd = `
import time
class LcdApi:
    def __init__(self, num_lines, num_columns):
        self.num_lines = num_lines
        self.num_columns = num_columns
        self.cursor_x = 0
        self.cursor_y = 0
        self.backlight = True
        time.sleep(0.02)
        for n in (3, 3, 3, 2):
            self.hal_write_nibble(n, 0)
            time.sleep(0.005)
        self.hal_write_command(0x28)
        self.display_on()
        self.clear()
        self.hal_write_command(6)
        self.hide_cursor()
    def clear(self):
        self.hal_write_command(1)
        time.sleep(0.002)
        self.cursor_x = 0
        self.cursor_y = 0
    def show_cursor(self): self.hal_write_command(0x0e)
    def hide_cursor(self): self.hal_write_command(0x0c)
    def blink_cursor_on(self): self.hal_write_command(0x0f)
    def blink_cursor_off(self): self.hal_write_command(0x0e)
    def display_on(self): self.hal_write_command(0x0c)
    def display_off(self): self.hal_write_command(8)
    def backlight_on(self):
        self.backlight = True
        self.hal_backlight()
    def backlight_off(self):
        self.backlight = False
        self.hal_backlight()
    def move_to(self, x, y):
        self.cursor_x = x
        self.cursor_y = y
        at = x & 0x3f
        if y & 1: at += 0x40
        if y & 2: at += self.num_columns
        self.hal_write_command(0x80 | at)
    def putchar(self, c):
        if c == '\\n':
            self.cursor_x = self.num_columns
        else:
            self.hal_write_data(ord(c))
            self.cursor_x += 1
        if self.cursor_x >= self.num_columns:
            self.cursor_x = 0
            self.cursor_y += 1
            if self.cursor_y >= self.num_lines: self.cursor_y = 0
            self.move_to(self.cursor_x, self.cursor_y)
    def putstr(self, s):
        for c in s: self.putchar(c)
    def custom_char(self, place, rows):
        self.hal_write_command(0x40 | ((place & 7) << 3))
        for row in rows: self.hal_write_data(row)
        self.move_to(self.cursor_x, self.cursor_y)
    def hal_write_command(self, v):
        self.hal_write_nibble(v >> 4, 0)
        self.hal_write_nibble(v & 15, 0)
    def hal_write_data(self, v):
        self.hal_write_nibble(v >> 4, 1)
        self.hal_write_nibble(v & 15, 1)
    def hal_backlight(self): pass
`;
const i2cLcd = `
from lcd_api import LcdApi
class I2cLcd(LcdApi):
    def __init__(self, i2c, i2c_addr, num_lines, num_columns):
        self.i2c = i2c
        self.i2c_addr = i2c_addr
        super().__init__(num_lines, num_columns)
        self.hal_backlight()
    def hal_backlight(self): self.i2c.writeto(self.i2c_addr, bytes((8 if self.backlight else 0,)))
    def hal_write_nibble(self, n, rs):
        b = n << 4 | (8 if self.backlight else 0) | rs
        self.i2c.writeto(self.i2c_addr, bytes((b | 4, b)))
`;
const gpioLcd = `
import time
from lcd_api import LcdApi
class GpioLcd(LcdApi):
    def __init__(self, rs_pin, enable_pin, d0_pin=None, d1_pin=None, d2_pin=None, d3_pin=None, d4_pin=None, d5_pin=None, d6_pin=None, d7_pin=None, rw_pin=None, backlight_pin=None, num_lines=2, num_columns=16):
        self.rs = rs_pin
        self.e = enable_pin
        self.data = (d4_pin, d5_pin, d6_pin, d7_pin)
        self.light = backlight_pin
        for p in (rs_pin, enable_pin) + self.data: p.init(p.OUT, value=0)
        if rw_pin: rw_pin.init(rw_pin.OUT, value=0)
        super().__init__(num_lines, num_columns)
    def hal_backlight(self):
        if self.light: self.light.value(self.backlight)
    def hal_write_nibble(self, n, rs):
        self.rs.value(rs)
        for i in range(4): self.data[i].value(n >> i & 1)
        self.e.value(1)
        time.sleep(0.000001)
        self.e.value(0)
        time.sleep(0.00005)
`;
const tm1637 = `
import time
_SEGMENTS = b'\\x3f\\x06\\x5b\\x4f\\x66\\x6d\\x7d\\x07\\x7f\\x6f\\x77\\x7c\\x39\\x5e\\x79\\x71\\x3d\\x76\\x06\\x1e\\x76\\x38\\x55\\x54\\x3f\\x73\\x67\\x50\\x6d\\x78\\x3e\\x1c\\x2a\\x76\\x6e\\x5b\\x00\\x40\\x63'
class TM1637:
    def __init__(self, clk, dio, brightness=7):
        self.clk = clk
        self.dio = dio
        self._light = brightness
        clk.init(clk.OUT, value=0)
        dio.init(dio.OUT, value=0)
        time.sleep_us(10)
        self._command(0x40)
        self._command(0x88 | brightness)
    def _start(self):
        self.dio(1)
        self.clk(1)
        time.sleep_us(10)
        self.dio(0)
        time.sleep_us(10)
        self.clk(0)
    def _stop(self):
        self.dio(0)
        time.sleep_us(10)
        self.clk(1)
        time.sleep_us(10)
        self.dio(1)
    def _byte(self, b):
        for i in range(8):
            self.dio(b >> i & 1)
            time.sleep_us(10)
            self.clk(1)
            time.sleep_us(10)
            self.clk(0)
        self.dio(0)
        time.sleep_us(10)
        self.clk(1)
        time.sleep_us(10)
        self.clk(0)
    def _command(self, c):
        self._start()
        self._byte(c)
        self._stop()
    def brightness(self, v=None):
        if v is None: return self._light
        if not 0 <= v <= 7: raise ValueError('Brightness out of range')
        self._light = v
        self._command(0x88 | v)
    def write(self, segments, pos=0):
        self._command(0x40)
        self._start()
        self._byte(0xc0 | pos)
        for s in segments: self._byte(s)
        self._stop()
        self._command(0x88 | self._light)
    def encode_digit(self, d): return _SEGMENTS[d & 15]
    def encode_char(self, c):
        o = ord(c)
        if o == 32: return _SEGMENTS[36]
        if o == 42: return _SEGMENTS[38]
        if o == 45: return _SEGMENTS[37]
        if 65 <= o <= 90: return _SEGMENTS[o - 55]
        if 97 <= o <= 122: return _SEGMENTS[o - 87]
        if 48 <= o <= 57: return _SEGMENTS[o - 48]
        raise ValueError('Character out of range: ' + c)
    def encode_string(self, s): return bytearray([self.encode_char(c) for c in s])
    def hex(self, v): self.write(self.encode_string('{:04x}'.format(v & 0xffff)))
    def number(self, n): self.write(self.encode_string('{: >4d}'.format(max(-999, min(n, 9999)))))
    def numbers(self, a, b, colon=True):
        s = self.encode_string('{0:0>2d}{1:0>2d}'.format(max(-9, min(a, 99)), max(-9, min(b, 99))))
        if colon: s[1] |= 0x80
        self.write(s)
    def temperature(self, n):
        self.show('lo' if n < -9 else 'hi' if n > 99 else '{: >2d}'.format(n))
        self.write(b'\\x63\\x39', 2)
    def show(self, s, colon=False):
        b = self.encode_string(s)
        if len(b) > 1 and colon: b[1] |= 128
        self.write(b[:4])
`;
const max7219 = `
import framebuf
class Matrix8x8(framebuf.FrameBuffer):
    def __init__(self, spi, cs, num):
        self.spi = spi
        self.cs = cs
        cs.init(cs.OUT, value=1)
        self.num = num
        self.buffer = bytearray(8 * num)
        super().__init__(self.buffer, 8 * num, 8, framebuf.MONO_HLSB)
        for command, data in ((12, 0), (15, 0), (11, 7), (9, 0), (12, 1)): self._write(command, data)
    def _write(self, command, data):
        self.cs(0)
        for m in range(self.num): self.spi.write(bytes((command, data)))
        self.cs(1)
    def brightness(self, v):
        if not 0 <= v <= 15: raise ValueError('Brightness out of range')
        self._write(10, v)
    def show(self):
        for y in range(8):
            self.cs(0)
            for m in range(self.num): self.spi.write(bytes((1 + y, self.buffer[y * self.num + m])))
            self.cs(1)
`;
const hcsr04 = `
import machine, time
class HCSR04:
    def __init__(self, trigger_pin, echo_pin, echo_timeout_us=30000):
        self.limit = echo_timeout_us
        self.trigger = machine.Pin(trigger_pin, machine.Pin.OUT, value=0)
        self.echo = machine.Pin(echo_pin, machine.Pin.IN)
    def _pulse(self):
        self.trigger.value(0)
        time.sleep_us(5)
        self.trigger.value(1)
        time.sleep_us(10)
        self.trigger.value(0)
        us = machine.time_pulse_us(self.echo, 1, self.limit)
        if us < 0: raise OSError('Out of range')
        return us
    def distance_mm(self): return self._pulse() * 100 // 582
    def distance_cm(self): return self._pulse() / 2 / 29.1
`;
const bme280 = `
import struct, time
class BME280:
    def __init__(self, mode=1, address=0x76, i2c=None, **more):
        self.i2c = i2c
        self.address = address
        a = i2c.readfrom_mem(address, 0x88, 26)
        b = i2c.readfrom_mem(address, 0xe1, 7)
        self.t = struct.unpack('<Hhh', a[:6])
        self.p = struct.unpack('<Hhhhhhhhh', a[6:24])
        h2, h3 = struct.unpack('<hB', b[:3])
        h4 = (b[3] if b[3] < 128 else b[3] - 256) * 16 + (b[4] & 15)
        h5 = (b[5] if b[5] < 128 else b[5] - 256) * 16 + (b[4] >> 4)
        self.h = (a[25], h2, h3, h4, h5, b[6] if b[6] < 128 else b[6] - 256)
        i2c.writeto_mem(address, 0xf2, b'\\x01')
        i2c.writeto_mem(address, 0xf4, b'\\x27')
        time.sleep(0.01)
    # temperature in degrees Celsius, pressure in hPa, humidity in percent
    def read(self):
        d = self.i2c.readfrom_mem(self.address, 0xf7, 8)
        raw_p = d[0] << 12 | d[1] << 4 | d[2] >> 4
        raw_t = d[3] << 12 | d[4] << 4 | d[5] >> 4
        raw_h = d[6] << 8 | d[7]
        t1, t2, t3 = self.t
        x = raw_t / 131072 - t1 / 8192
        fine = (raw_t / 16384 - t1 / 1024) * t2 + x * x * t3
        t = fine / 5120
        p1, p2, p3, p4, p5, p6, p7, p8, p9 = self.p
        x = fine / 2 - 64000
        y = (x * x * p6 / 32768 + x * p5 * 2) / 4 + p4 * 65536
        x = (1 + (p3 * x * x / 524288 + p2 * x) / 524288 / 32768) * p1
        p = 0
        if x:
            p = (1048576 - raw_p - y / 4096) * 6250 / x
            p += (p9 * p * p / 2147483648 + p * p8 / 32768 + p7) / 16
        h1, h2, h3, h4, h5, h6 = self.h
        h = fine - 76800
        h = (raw_h - (h4 * 64 + h5 / 16384 * h)) * (h2 / 65536 * (1 + h6 / 67108864 * h * (1 + h3 / 67108864 * h)))
        h *= 1 - h1 * h / 524288
        return t, p / 100, max(0, min(100, h))
    def read_compensated_data(self, result=None):
        t, p, h = self.read()
        return t, p * 100, h
    @property
    def values(self):
        t, p, h = self.read()
        return '{:.2f}C'.format(t), '{:.2f}hPa'.format(p), '{:.2f}%'.format(h)
    @property
    def temperature(self): return self.read()[0]
    @property
    def pressure(self): return self.read()[1]
    @property
    def humidity(self): return self.read()[2]
`;

// ---- a Raspberry Pi with Linux ----
const rpiGpio = `
import machine, time
BCM = 11
BOARD = 10
OUT = 0
IN = 1
LOW = 0
HIGH = 1
PUD_OFF = 20
PUD_DOWN = 21
PUD_UP = 22
RISING = 31
FALLING = 32
BOTH = 33
_mode = None
_pins = {}
_seen = {}
_events = {}
def setmode(m):
    global _mode
    _mode = m
def getmode(): return _mode
def setwarnings(on): pass
def _pin(c):
    if _mode is None: raise RuntimeError('Please set pin numbering mode using GPIO.setmode(GPIO.BOARD) or GPIO.setmode(GPIO.BCM)')
    if _mode == BOARD:
        n = machine._header(c)
        if n is None: raise ValueError('The channel sent is invalid on a Raspberry Pi')
        return n
    return c
def _list(c): return c if isinstance(c, (list, tuple)) else [c]
def _get(c):
    if c not in _pins: raise RuntimeError('You must setup() the GPIO channel first')
    return _pins[c]
def setup(channel, direction, pull_up_down=PUD_OFF, initial=None):
    for c in _list(channel):
        n = _pin(c)
        if direction == OUT: _pins[c] = machine.Pin(n, machine.Pin.OUT) if initial is None else machine.Pin(n, machine.Pin.OUT, value=initial)
        else: _pins[c] = machine.Pin(n, machine.Pin.IN, {PUD_UP: machine.Pin.PULL_UP, PUD_DOWN: machine.Pin.PULL_DOWN}.get(pull_up_down))
def output(channel, value):
    list = _list(channel)
    values = value if isinstance(value, (tuple,)) or type(value) is type([]) else [value] * len(list)
    for c, v in zip(list, values): _get(c).value(1 if v else 0)
def input(channel): return _get(channel).value()
def cleanup(channel=None):
    for c in (list(_pins) if channel is None else _list(channel)):
        if c in _pins:
            _pins[c].irq(None)
            _pins[c].init(machine.Pin.IN)
            del _pins[c]
def add_event_detect(channel, edge, callback=None, bouncetime=0):
    _seen[channel] = False
    _events[channel] = [callback] if callback else []
    last = [-1000000]
    def change(pin):
        now = time.monotonic() * 1000
        if now - last[0] < bouncetime: return
        last[0] = now
        _seen[channel] = True
        for fn in _events[channel]: fn(channel)
    _get(channel).irq(change, {RISING: machine.Pin.IRQ_RISING, FALLING: machine.Pin.IRQ_FALLING, BOTH: machine.Pin.IRQ_RISING | machine.Pin.IRQ_FALLING}[edge])
def add_event_callback(channel, callback): _events[channel].append(callback)
def remove_event_detect(channel): _get(channel).irq(None)
def event_detected(channel):
    was = _seen.get(channel, False)
    _seen[channel] = False
    return was
def wait_for_edge(channel, edge, bouncetime=None, timeout=None):
    add_event_detect(channel, edge)
    end = None if timeout is None else time.monotonic() + timeout / 1000
    while not _seen[channel]:
        if end is not None and time.monotonic() > end: return None
        time.sleep(0.001)
    remove_event_detect(channel)
    return channel
class PWM:
    def __init__(self, channel, frequency):
        self.pin = _get(channel)
        self.frequency = frequency
        self.pwm = None
    def start(self, duty):
        self.pwm = machine.PWM(self.pin, freq=self.frequency)
        self.ChangeDutyCycle(duty)
    def ChangeDutyCycle(self, duty):
        if not 0 <= duty <= 100: raise ValueError('dutycycle must have a value from 0.0 to 100.0')
        if self.pwm: self.pwm.duty_u16(int(duty * 655.35))
    def ChangeFrequency(self, frequency):
        self.frequency = frequency
        if self.pwm: self.pwm.freq(frequency)
    def stop(self):
        if self.pwm:
            self.pwm.deinit()
            self.pin.init(machine.Pin.OUT, value=0)
        self.pwm = None
`;
const smbus = `
import machine
class i2c_msg:
    def __init__(self, addr, data, count):
        self.addr = addr
        self.data = data
        self.count = count
    @staticmethod
    def write(addr, data): return i2c_msg(addr, bytes(data), 0)
    @staticmethod
    def read(addr, count): return i2c_msg(addr, b'', count)
    def __iter__(self): return iter(self.data)
    def __len__(self): return len(self.data)
    def __getitem__(self, i): return self.data[i]
class SMBus:
    def __init__(self, bus=1, force=False):
        if bus not in (1, '/dev/i2c-1'): raise FileNotFoundError(2, 'No such file or directory')
        self.i2c = machine.I2C(1)
    def _try(self, fn, *args):
        try:
            return fn(*args)
        except OSError:
            raise OSError(121, 'Remote I/O error')
    def read_byte(self, addr, force=None): return self._try(self.i2c.readfrom, addr, 1)[0]
    def write_byte(self, addr, value, force=None): self._try(self.i2c.writeto, addr, bytes((value & 255,)))
    def write_quick(self, addr, force=None): self._try(self.i2c.writeto, addr, b'')
    def read_byte_data(self, addr, register, force=None): return self._try(self.i2c.readfrom_mem, addr, register, 1)[0]
    def write_byte_data(self, addr, register, value, force=None): self._try(self.i2c.writeto_mem, addr, register, bytes((value & 255,)))
    def read_word_data(self, addr, register, force=None):
        b = self._try(self.i2c.readfrom_mem, addr, register, 2)
        return b[0] | b[1] << 8
    def write_word_data(self, addr, register, value, force=None): self._try(self.i2c.writeto_mem, addr, register, bytes((value & 255, value >> 8 & 255)))
    def read_i2c_block_data(self, addr, register, length=32, force=None): return list(self._try(self.i2c.readfrom_mem, addr, register, length))
    def write_i2c_block_data(self, addr, register, data, force=None): self._try(self.i2c.writeto_mem, addr, register, bytes(data))
    def i2c_rdwr(self, *messages):
        for m in messages:
            if m.count: m.data = self._try(self.i2c.readfrom, m.addr, m.count)
            else: self._try(self.i2c.writeto, m.addr, m.data)
    def close(self): pass
    def __enter__(self): return self
    def __exit__(self, *e): pass
`;
const spidev = `
import machine
class SpiDev:
    def __init__(self, bus=None, device=None):
        self.max_speed_hz = 1000000
        self.mode = 0
        if bus is not None: self.open(bus, device)
    def open(self, bus, device):
        if bus != 0: raise FileNotFoundError(2, 'No such file or directory')
        self.cs = machine.Pin((8, 7)[device], machine.Pin.OUT, value=1)
        self.spi = machine.SPI(0)
    def xfer2(self, data, *more):
        self.spi.init(baudrate=self.max_speed_hz, polarity=self.mode >> 1, phase=self.mode & 1)
        back = bytearray(len(data))
        self.cs.value(0)
        self.spi.write_readinto(bytes(data), back)
        self.cs.value(1)
        return list(back)
    xfer = xfer2
    def writebytes(self, data): self.xfer2(data)
    writebytes2 = writebytes
    def readbytes(self, n): return self.xfer2([0] * n)
    def close(self): pass
`;
const signal = `
import machine
SIGINT = 2
SIGTERM = 15
def pause(): machine.lightsleep()
def signal(number, handler): pass
`;
const rp2 = `
def bootsel_button(): return 0
class PIO:
    IN_LOW = 0
    IN_HIGH = 1
    OUT_LOW = 2
    OUT_HIGH = 3
    SHIFT_LEFT = 0
    SHIFT_RIGHT = 1
    JOIN_NONE = 0
    JOIN_TX = 1
    JOIN_RX = 2
def asm_pio(**more): raise NotImplementedError('the simulator does not run PIO programs')
class StateMachine:
    def __init__(self, *args, **more): raise NotImplementedError('the simulator does not run PIO programs')
`;

const adafruitDht = `
import machine, dht
class _DHT:
    def __init__(self, pin, use_pulseio=False): self.sensor = self.kind(machine.Pin(pin))
    def _read(self):
        try: self.sensor.measure()
        except Exception as e: raise RuntimeError('DHT sensor not found, check wiring')
    @property
    def temperature(self):
        self._read()
        return self.sensor.temperature()
    @property
    def humidity(self):
        self._read()
        return self.sensor.humidity()
    def exit(self): pass
class DHT11(_DHT): kind = dht.DHT11
class DHT22(_DHT): kind = dht.DHT22
`;
// Linux reads these sensors itself, on GPIO 4
const w1thermsensor = `
import machine, onewire, ds18x20, time
class NoSensorFoundError(Exception): pass
class W1ThermSensor:
    def __init__(self, sensor_type=None, sensor_id=None):
        self.bus = ds18x20.DS18X20(onewire.OneWire(machine.Pin(4)))
        found = self.bus.scan()
        if not found: raise NoSensorFoundError('No sensor found on GPIO 4')
        self.rom = found[0]
        self.id = bytes(reversed(self.rom[1:7])).hex()
    @classmethod
    def get_available_sensors(cls):
        try: return [cls()]
        except NoSensorFoundError: return []
    def get_temperature(self, unit='celsius'):
        self.bus.convert_temp()
        time.sleep(0.75)
        return self.bus.read_temp(self.rom)
`;
const ds1302 = `
class DS1302:
    def __init__(self, clk, dio, cs):
        self.clk, self.dio, self.cs = clk, dio, cs
        clk.init(clk.OUT, value=0)
        cs.init(cs.OUT, value=0)
    def _out(self, v):
        self.dio.init(self.dio.OUT)
        for i in range(8):
            self.dio(v >> i & 1)
            self.clk(1)
            self.clk(0)
    def _read(self, command):
        self.cs(1)
        self._out(command)
        self.dio.init(self.dio.IN)
        v = 0
        for i in range(8):
            v |= self.dio() << i
            self.clk(1)
            self.clk(0)
        self.cs(0)
        return v
    def _write(self, command, v):
        self.cs(1)
        self._out(command)
        self._out(v)
        self.cs(0)
    def _plain(self, command, mask=0x7f):
        b = self._read(command) & mask
        return (b >> 4) * 10 + (b & 15)
    def _pack(self, n): return (n // 10) << 4 | n % 10
    # [year, month, day, weekday, hour, minute, second]
    def date_time(self, value=None):
        if value is None:
            return [2000 + self._plain(0x8d, 0xff), self._plain(0x89), self._plain(0x87), self._plain(0x8b), self._plain(0x85, 0x3f), self._plain(0x83), self._plain(0x81)]
        year, month, day, _, hour, minute, second = value
        self._write(0x8e, 0)
        for command, n in ((0x8c, year % 100), (0x88, month), (0x86, day), (0x84, hour), (0x82, minute), (0x80, second)):
            self._write(command, self._pack(n))
    def year(self): return self.date_time()[0]
    def month(self): return self.date_time()[1]
    def day(self): return self.date_time()[2]
    def hour(self): return self.date_time()[4]
    def minute(self): return self.date_time()[5]
    def second(self): return self.date_time()[6]
`;
// micro, full: the text for MicroPython and for a full-size Python; inner: for other libraries only
const micro = text => ({ micro: text }),
  full = text => ({ full: text });
export const LIBRARIES = {
  ...SENSORS,
  ...Object.fromEntries(Object.entries(standard).map(([name, text]) => [name, full(text)])),
  asyncio: { micro: standard.asyncio, full: standard.asyncio },
  neopixel: { micro: neopixel, full: adafruitStrip },
  dht: micro(dht),
  onewire: micro(onewire),
  ds18x20: micro(ds18x20),
  rp2: micro(rp2),
  ssd1306: micro(ssd1306),
  sh1106: micro(sh1106),
  lcd_api: micro(lcd),
  i2c_lcd: micro(i2cLcd),
  pico_i2c_lcd: micro(i2cLcd),
  gpio_lcd: micro(gpioLcd),
  tm1637: micro(tm1637),
  ds1302: micro(ds1302),
  max7219: micro(max7219),
  hcsr04: micro(hcsr04),
  bme280: micro(bme280),
  picozero: micro(picozero),
  gpiozero: full(gpiozero),
  'gpiozero.tools': full(gpiozeroTools),
  RPi: full('import RPi.GPIO as GPIO'),
  'RPi.GPIO': full(rpiGpio),
  smbus: full(smbus),
  smbus2: full(smbus),
  spidev: full(spidev),
  signal: full(signal),
  adafruit_dht: full(adafruitDht),
  w1thermsensor: full(w1thermsensor),
};
// the ones that come with MicroPython; every other one has to be copied to the Pico
export const BUILT_IN = ['asyncio', 'neopixel', 'dht', 'onewire', 'ds18x20', 'rp2'];
