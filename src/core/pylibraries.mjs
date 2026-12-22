// Libraries for Python programs, written in Python: displays, sensors and strips for MicroPython, gpiozero and the like for a Raspberry Pi.
// They have the names and functions of the well-known ones, but are short versions of our own.
// They may import machine, whatever Python the program is written for. micro, full: which Python has it.

const asyncio = `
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
        time.sleep_ms(20)
        for n in (3, 3, 3, 2):
            self.hal_write_nibble(n, 0)
            time.sleep_ms(5)
        self.hal_write_command(0x28)
        self.display_on()
        self.clear()
        self.hal_write_command(6)
        self.hide_cursor()
    def clear(self):
        self.hal_write_command(1)
        time.sleep_ms(2)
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
        time.sleep_us(1)
        self.e.value(0)
        time.sleep_us(50)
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
const gpiozero = `
import machine, time
Pin = machine.Pin
_all = []
class GPIOZeroError(Exception): pass
class BadPinFactory(GPIOZeroError): pass
class GPIODeviceError(GPIOZeroError): pass
class OutputDeviceBadValue(GPIOZeroError, ValueError): pass
def _number(pin):
    if isinstance(pin, str):
        s = pin.upper()
        if s.startswith('GPIO') or s.startswith('BCM'): return int(s[4:] if s[0] == 'G' else s[3:])
        if s.startswith('BOARD'): return machine._header(int(s[5:]))
        if s.startswith('J8:'): return machine._header(int(s[3:]))
        return int(s)
    if pin is None: raise GPIODeviceError('No pin given')
    return pin
def _call(fn, device):
    if fn is None: return
    if machine._parameters(fn): fn(device)
    else: fn()
class Device:
    def __init__(self):
        self.closed = False
        self._timer = None
        _all.append(self)
    def _every(self, seconds, fn):
        self._still()
        self._timer = machine.Timer(period=max(1, int(seconds * 1000)), callback=fn)
    def _after(self, seconds, fn):
        self._still()
        self._timer = machine.Timer(mode=machine.Timer.ONE_SHOT, period=max(1, int(seconds * 1000)), callback=fn)
    def _still(self):
        if self._timer:
            self._timer.deinit()
            self._timer = None
    def close(self):
        self._still()
        self.closed = True
    def __enter__(self): return self
    def __exit__(self, *e): self.close()
    @property
    def is_active(self): return bool(self.value)
class DigitalOutputDevice(Device):
    def __init__(self, pin=None, *, active_high=True, initial_value=False, pin_factory=None):
        super().__init__()
        self.pin = Pin(_number(pin), Pin.OUT, value=bool(initial_value) == active_high)
        self.active_high = active_high
    def _write(self, v): self.pin.value(bool(v) == self.active_high)
    @property
    def value(self): return int(bool(self.pin.value()) == self.active_high)
    @value.setter
    def value(self, v):
        self._still()
        self._write(v)
    def on(self): self.value = 1
    def off(self): self.value = 0
    def toggle(self): self.value = not self.value
    def blink(self, on_time=1, off_time=1, n=None, background=True):
        self._still()
        if not background:
            k = 0
            while n is None or k < n:
                self._write(1)
                time.sleep(on_time)
                self._write(0)
                time.sleep(off_time)
                k += 1
            return
        self._left = n
        self._write(1)
        def low(t):
            self._write(0)
            if self._left is not None:
                self._left -= 1
                if self._left <= 0: return
            self._after(off_time, high)
        def high(t):
            self._write(1)
            self._after(on_time, low)
        self._after(on_time, low)
OutputDevice = DigitalOutputDevice
class LED(DigitalOutputDevice):
    @property
    def is_lit(self): return self.is_active
class Buzzer(DigitalOutputDevice):
    def beep(self, on_time=1, off_time=1, n=None, background=True): self.blink(on_time, off_time, n, background)
class PWMOutputDevice(Device):
    def __init__(self, pin=None, *, active_high=True, initial_value=0, frequency=100, pin_factory=None):
        super().__init__()
        self.active_high = active_high
        self._value = initial_value
        self.pwm = machine.PWM(Pin(_number(pin)), freq=frequency)
        self._write(initial_value)
    def _write(self, v):
        if not 0 <= v <= 1: raise OutputDeviceBadValue('PWM value must be between 0 and 1')
        self._value = v
        self.pwm.duty_u16(int((v if self.active_high else 1 - v) * 65535))
    @property
    def value(self): return self._value
    @value.setter
    def value(self, v):
        self._still()
        self._write(v)
    @property
    def frequency(self): return self.pwm.freq()
    @frequency.setter
    def frequency(self, v): self.pwm.freq(v)
    @property
    def is_active(self): return self._value > 0
    def on(self): self.value = 1
    def off(self): self.value = 0
    def toggle(self): self.value = 1 - self._value
    def blink(self, on_time=1, off_time=1, fade_in_time=0, fade_out_time=0, n=None, background=True):
        steps = []
        if fade_in_time: steps += [(i / (25 * fade_in_time), 0.04) for i in range(int(25 * fade_in_time))]
        steps.append((1, on_time))
        if fade_out_time: steps += [(1 - i / (25 * fade_out_time), 0.04) for i in range(int(25 * fade_out_time))]
        steps.append((0, off_time))
        steps = [s for s in steps if s[1]]
        self._still()
        if not background:
            k = 0
            while n is None or k < n:
                for v, t in steps:
                    self._write(v)
                    time.sleep(t)
                k += 1
            return
        self._at = 0
        self._left = n
        def go(t=None):
            if self._at == len(steps):
                self._at = 0
                if self._left is not None:
                    self._left -= 1
                    if self._left <= 0: return
            v, wait = steps[self._at]
            self._at += 1
            self._write(v)
            self._after(wait, go)
        go()
    def pulse(self, fade_in_time=1, fade_out_time=1, n=None, background=True): self.blink(0, 0, fade_in_time, fade_out_time, n, background)
class PWMLED(PWMOutputDevice):
    @property
    def is_lit(self): return self.is_active
class RGBLED(Device):
    def __init__(self, red=None, green=None, blue=None, *, active_high=True, initial_value=(0, 0, 0), pwm=True, pin_factory=None):
        super().__init__()
        self.leds = [PWMLED(p, active_high=active_high) for p in (red, green, blue)]
        self.value = initial_value
    @property
    def value(self): return tuple(l.value for l in self.leds)
    @value.setter
    def value(self, v):
        for led, x in zip(self.leds, v): led.value = x
    color = value
    @property
    def red(self): return self.leds[0].value
    @red.setter
    def red(self, v): self.leds[0].value = v
    @property
    def green(self): return self.leds[1].value
    @green.setter
    def green(self, v): self.leds[1].value = v
    @property
    def blue(self): return self.leds[2].value
    @blue.setter
    def blue(self, v): self.leds[2].value = v
    @property
    def is_active(self): return any(self.value)
    is_lit = is_active
    def on(self): self.value = (1, 1, 1)
    def off(self): self.value = (0, 0, 0)
    def toggle(self): self.value = tuple(1 - x for x in self.value)
class DigitalInputDevice(Device):
    def __init__(self, pin=None, *, pull_up=False, active_state=None, bounce_time=None, pin_factory=None):
        super().__init__()
        self.pull_up = pull_up
        pull = None if pull_up is None else Pin.PULL_UP if pull_up else Pin.PULL_DOWN
        self.pin = Pin(_number(pin), Pin.IN, pull)
        self._high = (not pull_up) if pull_up is not None else bool(active_state)
        self._bounce = bounce_time or 0
        self._since = -10
        self.when_activated = None
        self.when_deactivated = None
        self._was = self.value
        self.pin.irq(self._changed)
    def _changed(self, pin):
        now = time.monotonic()
        v = self.value
        if v == self._was or now - self._since < self._bounce: return
        self._since = now
        self._was = v
        self._edge(v)
    def _edge(self, v): _call(self.when_activated if v else self.when_deactivated, self)
    @property
    def value(self): return int(bool(self.pin.value()) == self._high)
    def _wait(self, want, timeout):
        end = None if timeout is None else time.monotonic() + timeout
        while self.value != want:
            if end is not None and time.monotonic() > end: return False
            time.sleep(0.001)
        return True
    def wait_for_active(self, timeout=None): return self._wait(1, timeout)
    def wait_for_inactive(self, timeout=None): return self._wait(0, timeout)
InputDevice = DigitalInputDevice
class Button(DigitalInputDevice):
    def __init__(self, pin=None, *, pull_up=True, active_state=None, bounce_time=None, hold_time=1, hold_repeat=False, pin_factory=None):
        self.hold_time = hold_time
        self.hold_repeat = hold_repeat
        self.when_held = None
        self.is_held = False
        super().__init__(pin, pull_up=pull_up, active_state=active_state, bounce_time=bounce_time)
    def _edge(self, v):
        if v: self._after(self.hold_time, self._hold)
        else:
            self._still()
            self.is_held = False
        _call(self.when_activated if v else self.when_deactivated, self)
    def _hold(self, t):
        self.is_held = True
        _call(self.when_held, self)
        if self.hold_repeat: self._after(self.hold_time, self._hold)
    @property
    def is_pressed(self): return self.is_active
    @property
    def when_pressed(self): return self.when_activated
    @when_pressed.setter
    def when_pressed(self, fn): self.when_activated = fn
    @property
    def when_released(self): return self.when_deactivated
    @when_released.setter
    def when_released(self, fn): self.when_deactivated = fn
    def wait_for_press(self, timeout=None): return self._wait(1, timeout)
    def wait_for_release(self, timeout=None): return self._wait(0, timeout)
class MotionSensor(DigitalInputDevice):
    def __init__(self, pin=None, *, pull_up=False, active_state=None, queue_len=1, sample_rate=10, threshold=0.5, partial=False, pin_factory=None):
        super().__init__(pin, pull_up=pull_up, active_state=active_state)
    @property
    def motion_detected(self): return self.is_active
    @property
    def when_motion(self): return self.when_activated
    @when_motion.setter
    def when_motion(self, fn): self.when_activated = fn
    @property
    def when_no_motion(self): return self.when_deactivated
    @when_no_motion.setter
    def when_no_motion(self, fn): self.when_deactivated = fn
    def wait_for_motion(self, timeout=None): return self._wait(1, timeout)
    def wait_for_no_motion(self, timeout=None): return self._wait(0, timeout)
class LineSensor(MotionSensor): pass
class DistanceSensor(Device):
    def __init__(self, echo=None, trigger=None, *, queue_len=9, max_distance=1, threshold_distance=0.3, partial=False, pin_factory=None):
        super().__init__()
        self.echo = Pin(_number(echo), Pin.IN)
        self.trigger = Pin(_number(trigger), Pin.OUT, value=0)
        self.max_distance = max_distance
        self.threshold_distance = threshold_distance
    @property
    def distance(self):
        self.trigger.value(1)
        time.sleep(0.00001)
        self.trigger.value(0)
        us = machine.time_pulse_us(self.echo, 1, 40000)
        time.sleep(0.06)
        return self.max_distance if us < 0 else min(self.max_distance, us * 0.0001715)
    @property
    def value(self): return self.distance / self.max_distance
class Servo(Device):
    def __init__(self, pin=None, *, initial_value=0, min_pulse_width=0.001, max_pulse_width=0.002, frame_width=0.02, pin_factory=None):
        super().__init__()
        self.low = min_pulse_width
        self.high = max_pulse_width
        self.pwm = machine.PWM(Pin(_number(pin)), freq=round(1 / frame_width))
        self._value = None
        if initial_value is not None: self.value = initial_value
    @property
    def value(self): return self._value
    @value.setter
    def value(self, v):
        if v is None:
            self.detach()
            return
        if not -1 <= v <= 1: raise OutputDeviceBadValue('Servo value must be between -1 and 1, or None')
        self._value = v
        self.pwm.duty_ns(int((self.low + (v + 1) / 2 * (self.high - self.low)) * 1e9))
    def min(self): self.value = -1
    def mid(self): self.value = 0
    def max(self): self.value = 1
    def detach(self):
        self._value = None
        self.pwm.duty_ns(0)
class AngularServo(Servo):
    def __init__(self, pin=None, *, initial_angle=0, min_angle=-90, max_angle=90, min_pulse_width=0.001, max_pulse_width=0.002, frame_width=0.02, pin_factory=None):
        self.min_angle = min_angle
        self.max_angle = max_angle
        super().__init__(pin, initial_value=None, min_pulse_width=min_pulse_width, max_pulse_width=max_pulse_width, frame_width=frame_width)
        if initial_angle is not None: self.angle = initial_angle
    @property
    def angle(self): return None if self._value is None else (self._value + 1) / 2 * (self.max_angle - self.min_angle) + self.min_angle
    @angle.setter
    def angle(self, a): self.value = None if a is None else (a - self.min_angle) / (self.max_angle - self.min_angle) * 2 - 1
class Motor(Device):
    def __init__(self, forward=None, backward=None, *, enable=None, pwm=True, pin_factory=None):
        super().__init__()
        self.pins = [PWMOutputDevice(forward), PWMOutputDevice(backward)]
        if enable is not None: self.enable = DigitalOutputDevice(enable, initial_value=True)
    @property
    def value(self): return self.pins[0].value - self.pins[1].value
    @value.setter
    def value(self, v):
        self.pins[0].value = max(0, v)
        self.pins[1].value = max(0, -v)
    def forward(self, speed=1): self.value = speed
    def backward(self, speed=1): self.value = -speed
    def reverse(self): self.value = -self.value
    def stop(self): self.value = 0
class LEDBoard(Device):
    def __init__(self, *pins, pwm=False, active_high=True, initial_value=False, pin_factory=None):
        super().__init__()
        self.leds = tuple((PWMLED if pwm else LED)(p, active_high=active_high, initial_value=initial_value) for p in pins)
    def __len__(self): return len(self.leds)
    def __getitem__(self, i): return self.leds[i]
    def __iter__(self): return iter(self.leds)
    @property
    def value(self): return tuple(l.value for l in self.leds)
    @value.setter
    def value(self, v):
        for led, x in zip(self.leds, v): led.value = x
    @property
    def is_active(self): return any(self.value)
    def on(self, *which):
        for i in which or range(len(self.leds)): self.leds[i].on()
    def off(self, *which):
        for i in which or range(len(self.leds)): self.leds[i].off()
    def toggle(self, *which):
        for i in which or range(len(self.leds)): self.leds[i].toggle()
    def blink(self, on_time=1, off_time=1, n=None, background=True):
        for led in self.leds: led.blink(on_time, off_time, n=n)
class TrafficLights(LEDBoard):
    def __init__(self, red=None, amber=None, green=None, *, pwm=False, initial_value=False, pin_factory=None):
        super().__init__(red, amber, green, pwm=pwm, initial_value=initial_value)
        self.red, self.amber, self.green = self.leds
class _MCP(Device):
    bits = 10
    def __init__(self, channel=0, differential=False, max_voltage=3.3, **spi_args):
        super().__init__()
        self.channel = channel
        self.max_voltage = max_voltage
        self.cs = Pin(8, Pin.OUT, value=1)
        self.spi = machine.SPI(0, baudrate=1000000)
    @property
    def raw_value(self):
        b = bytearray(3)
        self.cs.value(0)
        self.spi.write_readinto(bytes((1, 0x80 | self.channel << 4, 0)), b)
        self.cs.value(1)
        return (b[1] & 3) << 8 | b[2]
    @property
    def value(self): return self.raw_value / 1023
    @property
    def voltage(self): return self.value * self.max_voltage
class MCP3008(_MCP): pass
class MCP3004(_MCP): pass
`;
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
const os = `
name = 'rp2'
def uname(): return ('rp2', 'rp2', '1.29.0', 'v1.29.0', 'Raspberry Pi Pico')
def listdir(path='/'): return ['main.py']
def getcwd(): return '/'
`;
const rp2 = `
def bootsel_button(): return 0
class PIO: pass
def asm_pio(**more): raise NotImplementedError('the simulator does not run PIO programs')
class StateMachine:
    def __init__(self, *args, **more): raise NotImplementedError('the simulator does not run PIO programs')
`;

const board = [...Array(28).keys()].map(n => `D${n} = ${n}`).join('\n') + '\nSDA = 2\nSCL = 3';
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
const micro = text => ({ text, micro: true }),
  full = text => ({ text, full: true });
export const LIBRARIES = {
  asyncio: { text: asyncio, micro: true, full: true },
  neopixel: micro(neopixel),
  dht: micro(dht),
  onewire: micro(onewire),
  ds18x20: micro(ds18x20),
  os: micro(os),
  rp2: micro(rp2),
  ssd1306: micro(ssd1306),
  sh1106: micro(sh1106),
  lcd_api: micro(lcd),
  i2c_lcd: micro(i2cLcd),
  pico_i2c_lcd: micro(i2cLcd),
  gpio_lcd: micro(gpioLcd),
  tm1637: micro(tm1637),
  max7219: micro(max7219),
  hcsr04: micro(hcsr04),
  bme280: micro(bme280),
  gpiozero: full(gpiozero),
  RPi: full('import RPi.GPIO as GPIO'),
  'RPi.GPIO': full(rpiGpio),
  smbus: full(smbus),
  smbus2: full(smbus),
  spidev: full(spidev),
  signal: full(signal),
  board: full(board),
  adafruit_dht: full(adafruitDht),
  w1thermsensor: full(w1thermsensor),
};
// the ones that do not come with MicroPython and have to be copied to the Pico
export const NOT_BUILT_IN = [
  'ssd1306',
  'sh1106',
  'lcd_api',
  'i2c_lcd',
  'pico_i2c_lcd',
  'gpio_lcd',
  'tm1637',
  'max7219',
  'hcsr04',
  'bme280',
];
