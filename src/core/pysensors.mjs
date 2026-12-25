// Libraries for sensors, clocks and port expanders, written in Python: the ones people copy to a Pico, and those for a Raspberry Pi.
// Names and answers after the documentation of each; what the chips want to hear is in _chips, once for all of them.

const chips = `
import time
def temperature_humidity_aht(i2c, a):
    i2c.writeto(a, b'\\xac\\x33\\x00')
    time.sleep(0.08)
    d = i2c.readfrom(a, 6)
    return ((d[3] & 15) << 16 | d[4] << 8 | d[5]) * 200 / 1048576 - 50, (d[1] << 12 | d[2] << 4 | d[3] >> 4) * 100 / 1048576
def temperature_humidity_sht(i2c, a):
    i2c.writeto(a, b'\\x24\\x00')
    time.sleep(0.02)
    d = i2c.readfrom(a, 6)
    return (d[0] << 8 | d[1]) * 175 / 65535 - 45, (d[3] << 8 | d[4]) * 100 / 65535
def lux(i2c, a):
    i2c.writeto(a, b'\\x20')
    time.sleep(0.18)
    d = i2c.readfrom(a, 2)
    return (d[0] << 8 | d[1]) / 1.2
def _signed(hi, lo):
    v = hi << 8 | lo
    return v - 65536 if v & 32768 else v
class Motion:
    # tilt in g, turning in degrees a second
    def __init__(self, i2c, a):
        self.i2c, self.a = i2c, a
        self.accel_range = self.gyro_range = 0
        if i2c.readfrom_mem(a, 0x75, 1)[0] & 0x7e != 0x68: raise OSError('no MPU6050 at this address')
        i2c.writeto_mem(a, 0x6b, b'\\x01')
        time.sleep(0.01)
    def ranges(self, accel, gyro):
        self.accel_range, self.gyro_range = accel, gyro
        self.i2c.writeto_mem(self.a, 0x1b, bytes((gyro << 3, accel << 3)))
    def _three(self, at):
        d = self.i2c.readfrom_mem(self.a, at, 6)
        return [_signed(d[i], d[i + 1]) for i in (0, 2, 4)]
    def accel(self): return tuple(v * (1 << self.accel_range) / 16384 for v in self._three(0x3b))
    def gyro(self): return tuple(v * (1 << self.gyro_range) / 131 for v in self._three(0x43))
    def temperature(self):
        d = self.i2c.readfrom_mem(self.a, 0x41, 2)
        return _signed(d[0], d[1]) / 340 + 36.53
# an ADS1115: gain 0 to 5, pair the channel to measure against
FULL = (6.144, 4.096, 2.048, 1.024, 0.512, 0.256)
def ads_read(i2c, a, gain, channel, pair=None, rate=4):
    mux = 4 + channel if pair is None else {(0, 1): 0, (0, 3): 1, (1, 3): 2, (2, 3): 3}[(channel, pair)]
    i2c.writeto_mem(a, 1, bytes((0x81 | mux << 4 | gain << 1, rate << 5 | 3)))
    time.sleep(1.1 / (8, 16, 32, 64, 128, 250, 475, 860)[rate])
    d = i2c.readfrom_mem(a, 0, 2)
    return _signed(d[0], d[1])
def ads_volts(raw, gain): return raw * FULL[gain] / 32768
def _bcd(n): return n // 10 << 4 | n % 10
def _number(b): return (b >> 4) * 10 + (b & 15)
# year, month, day, weekday with Sunday as 0, hour, minute, second
def clock(i2c, a, to=None):
    if to is not None:
        y, mo, d, w, h, mi, s = to[:7]
        i2c.writeto_mem(a, 0, bytes((_bcd(s), _bcd(mi), _bcd(h), w or 7, _bcd(d), _bcd(mo), _bcd(y % 100))))
        return None
    s, mi, h, w, d, mo, y = i2c.readfrom_mem(a, 0, 7)
    y, mo, d = 2000 + _number(y), _number(mo & 31), _number(d)
    k = y - (mo < 3)
    w = (k + k // 4 - k // 100 + k // 400 + (0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4)[mo - 1] + d) % 7
    return y, mo, d, w, _number(h & 63), _number(mi), _number(s & 127)
class INA219:
    RANGE_16V, RANGE_32V = 0, 1
    GAIN_1_40MV, GAIN_2_80MV, GAIN_4_160MV, GAIN_8_320MV, GAIN_AUTO = 0, 1, 2, 3, -1
    ADC_9BIT, ADC_10BIT, ADC_11BIT, ADC_12BIT = 0, 1, 2, 3
    ADC_2SAMP, ADC_4SAMP, ADC_8SAMP, ADC_16SAMP, ADC_32SAMP, ADC_64SAMP, ADC_128SAMP = 9, 10, 11, 12, 13, 14, 15
    def _open(self, i2c, a, shunt_ohms): self._i2c, self._address, self._shunt = i2c, a, shunt_ohms
    def configure(self, voltage_range=1, gain=-1, bus_adc=3, shunt_adc=3):
        v = voltage_range << 13 | (3 if gain < 0 else gain) << 11 | bus_adc << 7 | shunt_adc << 3 | 7
        self._i2c.writeto_mem(self._address, 0, bytes((v >> 8, v & 255)))
    def _get(self, at):
        d = self._i2c.readfrom_mem(self._address, at, 2)
        return d[0] << 8 | d[1]
    def voltage(self): return (self._get(2) >> 3) * 0.004
    def shunt_voltage(self):
        v = self._get(1)
        return (v - 65536 if v & 32768 else v) * 0.01
    def supply_voltage(self): return self.voltage() + self.shunt_voltage() / 1000
    def current(self): return self.shunt_voltage() / self._shunt
    def power(self): return self.voltage() * self.current()
    def current_overflow(self): return bool(self._get(2) & 1)
    def sleep(self): pass
    def wake(self): pass
    def reset(self): pass
class DeviceRangeError(Exception): pass
`;

// ---- for a Pico ----
const imu = `
import _chips
class MPUException(OSError): pass
class Vector3d:
    def __init__(self, read): self._read = read
    @property
    def xyz(self): return self._read()
    @property
    def x(self): return self._read()[0]
    @property
    def y(self): return self._read()[1]
    @property
    def z(self): return self._read()[2]
    @property
    def magnitude(self): return sum(v * v for v in self._read()) ** 0.5
class MPU6050:
    def __init__(self, side_str, device_addr=None, transposition=(0, 1, 2), scaling=(1, 1, 1)):
        a = 0x68 + (device_addr or 0)
        if device_addr is None and a not in side_str.scan(): a = 0x69
        self._chip = _chips.Motion(side_str, a)
        turned = lambda read: lambda: tuple(read()[i] * k for i, k in zip(transposition, scaling))
        self.accel = Vector3d(turned(self._chip.accel))
        self.gyro = Vector3d(turned(self._chip.gyro))
    @property
    def sensors(self): return self.accel, self.gyro
    @property
    def temperature(self): return self._chip.temperature()
    @property
    def accel_range(self): return self._chip.accel_range
    @accel_range.setter
    def accel_range(self, n): self._chip.ranges(n, self._chip.gyro_range)
    @property
    def gyro_range(self): return self._chip.gyro_range
    @gyro_range.setter
    def gyro_range(self, n): self._chip.ranges(self._chip.accel_range, n)
    def wake(self): pass
    def sleep(self): pass
`;
const bh1750 = `
import _chips, time
class BH1750:
    MEASUREMENT_MODE_CONTINUOUSLY = 1
    MEASUREMENT_MODE_ONE_TIME = 2
    RESOLUTION_HIGH = 0
    RESOLUTION_HIGH_2 = 1
    RESOLUTION_LOW = 2
    MEASUREMENT_TIME_DEFAULT = 69
    MEASUREMENT_TIME_MIN = 31
    MEASUREMENT_TIME_MAX = 254
    def __init__(self, address, i2c): self._address, self._i2c = address, i2c
    def configure(self, measurement_mode, resolution, measurement_time): pass
    def reset(self): pass
    def power_on(self): pass
    def power_off(self): pass
    @property
    def measurement(self): return _chips.lux(self._i2c, self._address)
    def measurements(self):
        while True: yield self.measurement
`;
const ahtx0 = `
import _chips
class AHT10:
    def __init__(self, i2c, address=0x38): self._i2c, self._address = i2c, address
    @property
    def temperature(self): return _chips.temperature_humidity_aht(self._i2c, self._address)[0]
    @property
    def relative_humidity(self): return _chips.temperature_humidity_aht(self._i2c, self._address)[1]
class AHT20(AHT10): pass
`;
const sht31 = `
import _chips
class SHT31:
    def __init__(self, i2c, addr=0x44): self._i2c, self._addr = i2c, addr
    def get_temp_humi(self, resolution=None, clock_stretch=None, celsius=True):
        t, h = _chips.temperature_humidity_sht(self._i2c, self._addr)
        return (t if celsius else t * 1.8 + 32), h
`;
const ads1x15 = `
import _chips
class ADS1115:
    def __init__(self, i2c, address=0x48, gain=1): self.i2c, self.address, self.gain = i2c, address, gain
    def read(self, rate=4, channel1=0, channel2=None): return _chips.ads_read(self.i2c, self.address, self.gain, channel1, channel2, rate)
    def raw_to_v(self, raw): return _chips.ads_volts(raw, self.gain)
`;
const ds1307 = `
import _chips
class DS1307:
    def __init__(self, i2c, addr=0x68): self.i2c, self.addr = i2c, addr
    def datetime(self, datetime=None):
        t = _chips.clock(self.i2c, self.addr, datetime)
        return t and t + (0,)
    def halt(self, val=None):
        s = self.i2c.readfrom_mem(self.addr, 0, 1)[0]
        if val is None: return bool(s & 128)
        self.i2c.writeto_mem(self.addr, 0, bytes((s | 128 if val else s & 127,)))
`;
const ina219 = `
import _chips
from _chips import DeviceRangeError
class INA219(_chips.INA219):
    def __init__(self, shunt_ohms, i2c, max_expected_amps=None, address=0x40, log_level=None): self._open(i2c, address, shunt_ohms)
`;
const pcf8574 = `
class PCF8574:
    def __init__(self, i2c, address=0x20):
        self._i2c, self._address, self._out = i2c, address, 255
    def check(self):
        if self._address not in self._i2c.scan(): raise OSError('PCF8574 not found at I2C address {:#x}'.format(self._address))
        return True
    @property
    def port(self): return self._i2c.readfrom(self._address, 1)[0]
    @port.setter
    def port(self, v):
        self._out = v & 255
        self._i2c.writeto(self._address, bytes((self._out,)))
    def pin(self, pin, value=None):
        if not 0 <= pin <= 7: raise ValueError('Invalid pin {}. Use 0-7.'.format(pin))
        if value is None: return self.port >> pin & 1
        self.port = self._out | 1 << pin if value else self._out & ~(1 << pin)
    def toggle(self, pin): self.port = self._out ^ 1 << pin
`;
const mcp23017 = `
class Port:
    def __init__(self, chip, at): self._chip, self._at = chip, at
    def _get(self, r): return self._chip._i2c.readfrom_mem(self._chip._address, r + self._at, 1)[0]
    def _set(self, r, v): self._chip._i2c.writeto_mem(self._chip._address, r + self._at, bytes((v & 255,)))
    # 1 is an input
    @property
    def mode(self): return self._get(0x00)
    @mode.setter
    def mode(self, v): self._set(0x00, v)
    @property
    def pullup(self): return self._get(0x0c)
    @pullup.setter
    def pullup(self, v): self._set(0x0c, v)
    @property
    def gpio(self): return self._get(0x12)
    @gpio.setter
    def gpio(self, v): self._set(0x14, v)
    def _bit(self, r, bit, on):
        v = self._get(r)
        self._set(r, v | 1 << bit if on else v & ~(1 << bit))
class VirtualPin:
    def __init__(self, port, bit): self._port, self._pin = port, bit
    def value(self, val=None):
        if val is None: return self._port.gpio >> self._pin & 1
        self._port._bit(0x14, self._pin, val)
    def input(self, pull=None):
        self._port._bit(0x00, self._pin, 1)
        if pull is not None: self._port._bit(0x0c, self._pin, pull)
    def output(self, val=None):
        self._port._bit(0x00, self._pin, 0)
        if val is not None: self.value(val)
class MCP23017:
    def __init__(self, i2c, address=0x20):
        self._i2c, self._address = i2c, address
        self.porta, self.portb = Port(self, 0), Port(self, 1)
    def init(self): self.mode = 0xffff
    def __getitem__(self, n): return VirtualPin(self.portb if n > 7 else self.porta, n & 7)
    def pin(self, pin, mode=None, value=None, pullup=None):
        p = self[pin]
        if pullup is not None: p._port._bit(0x0c, p._pin, pullup)
        if mode is not None: p._port._bit(0x00, p._pin, mode)
        if value is not None: p.value(value)
        elif mode is None and pullup is None: return p.value()
    def _both(self, name): return getattr(self.porta, name) | getattr(self.portb, name) << 8
    def _split(self, name, v):
        setattr(self.porta, name, v & 255)
        setattr(self.portb, name, v >> 8)
    @property
    def mode(self): return self._both('mode')
    @mode.setter
    def mode(self, v): self._split('mode', v)
    @property
    def pullup(self): return self._both('pullup')
    @pullup.setter
    def pullup(self, v): self._split('pullup', v)
    @property
    def gpio(self): return self._both('gpio')
    @gpio.setter
    def gpio(self, v): self._split('gpio', v)
`;
const hx711 = `
import time
class HX711:
    def __init__(self, clock, data, gain=128):
        self.clock, self.data = clock, data
        clock.init(clock.OUT, value=0)
        data.init(data.IN)
        self.OFFSET = 0
        self.SCALE = 1
        self.set_gain(gain)
    def set_gain(self, gain): self.GAIN = {128: 1, 64: 3, 32: 2}[gain]
    def is_ready(self): return self.data.value() == 0
    def read(self):
        for i in range(500):
            if self.is_ready(): break
            time.sleep(0.001)
        else: raise OSError('Sensor does not respond')
        v = 0
        for i in range(24 + self.GAIN):
            self.clock.value(1)
            time.sleep(0.000001)
            if i < 24: v = v << 1 | self.data.value()
            self.clock.value(0)
            time.sleep(0.000001)
        return v - 0x1000000 if v & 0x800000 else v
    __call__ = read
    def read_average(self, times=3): return sum(self.read() for i in range(times)) / times
    def read_lowpass(self): return self.read()
    def get_value(self): return self.read_lowpass() - self.OFFSET
    def get_units(self): return self.get_value() / self.SCALE
    def tare(self, times=15): self.OFFSET = self.read_average(times)
    def set_scale(self, scale): self.SCALE = scale
    def set_offset(self, offset): self.OFFSET = offset
    def power_down(self): self.clock.value(1)
    def power_up(self): self.clock.value(0)
`;
const rotary = `
from machine import Pin
class RotaryIRQ:
    RANGE_UNBOUNDED = 1
    RANGE_WRAP = 2
    RANGE_BOUNDED = 3
    def __init__(self, pin_num_clk, pin_num_dt, min_val=0, max_val=10, incr=1, reverse=False, range_mode=1, pull_up=False, half_step=False, invert=False):
        pull = Pin.PULL_UP if pull_up else None
        self._clk, self._dt = Pin(pin_num_clk, Pin.IN, pull), Pin(pin_num_dt, Pin.IN, pull)
        self._min, self._max, self._incr, self._reverse, self._mode = min_val, max_val, incr, reverse, range_mode
        self._rest = 0 if invert else 3
        self._value = min_val
        self._listeners = []
        self._state = self._rest
        self._quarters = 0
        for p in (self._clk, self._dt): p.irq(self._turned, Pin.IRQ_RISING | Pin.IRQ_FALLING)
    def _turned(self, p):
        now = self._clk.value() << 1 | self._dt.value()
        self._quarters += {(3, 1): 1, (1, 0): 1, (0, 2): 1, (2, 3): 1, (3, 2): -1, (2, 0): -1, (0, 1): -1, (1, 3): -1}.get((self._state, now), 0)
        self._state = now
        if now != self._rest: return
        way = 1 if self._quarters > 1 else -1 if self._quarters < -1 else 0
        self._quarters = 0
        if not way: return
        v = self._value + (-way if self._reverse else way) * self._incr
        size = self._max - self._min + 1
        if self._mode == 2: v = (v - self._min) % size + self._min
        elif self._mode == 3: v = max(self._min, min(self._max, v))
        if v != self._value:
            self._value = v
            for fn in self._listeners: fn()
    def value(self): return self._value
    def set(self, value=None, min_val=None, max_val=None, incr=None, reverse=None, range_mode=None):
        if min_val is not None: self._min = min_val
        if max_val is not None: self._max = max_val
        if incr is not None: self._incr = incr
        if reverse is not None: self._reverse = reverse
        if range_mode is not None: self._mode = range_mode
        if value is not None: self._value = value
    def reset(self): self._value = self._min
    def add_listener(self, fn): self._listeners.append(fn)
    def remove_listener(self, fn): self._listeners.remove(fn)
    def close(self):
        for p in (self._clk, self._dt): p.irq(None)
`;
const servo = `
from machine import Pin, PWM
import math
class Servo:
    def __init__(self, pin_id, min_us=544.0, max_us=2400.0, min_deg=0.0, max_deg=180.0, freq=50):
        self.pwm = PWM(Pin(pin_id), freq=freq)
        self._min, self._slope, self._zero = min_us, (max_us - min_us) / (max_deg - min_deg), min_deg
        self._us = 0.0
    def write(self, deg): self.write_us((deg - self._zero) * self._slope + self._min)
    def read(self): return (self._us - self._min) / self._slope + self._zero
    def write_rad(self, rad): self.write(math.degrees(rad))
    def read_rad(self): return math.radians(self.read())
    def write_us(self, us):
        self._us = us
        self.pwm.duty_ns(int(us * 1000))
    def read_us(self): return self._us
    def off(self): self.pwm.duty_ns(0)
`;

// ---- for a Raspberry Pi: the libraries of Adafruit, and others ----
const pins = [...Array(28).keys()].map(n => `D${n} = ${n}`).join('\n');
const board = `
${pins}
SDA = 2
SCL = 3
CE1 = 7
CE0 = 8
MISO = 9
MOSI = 10
SCLK = SCK = 11
TX = TXD = 14
RX = RXD = 15
def I2C():
    import busio
    return busio.I2C(SCL, SDA)
`;
const busio = `
import machine
class I2C(machine.I2C):
    def __init__(self, scl=3, sda=2, frequency=100000):
        if (scl, sda) != (3, 2): raise ValueError('No Hardware I2C on (scl,sda)=' + str((scl, sda)) + '. Valid I2C ports: ((1, 3, 2),)')
        super().__init__(1)
    def try_lock(self): return True
    def unlock(self): pass
    def readfrom_into(self, address, buffer, *, start=0, end=None): buffer[start:end] = self.readfrom(address, len(buffer[start:end]))
    def writeto_then_readfrom(self, address, out, into):
        self.writeto(address, out)
        self.readfrom_into(address, into)
`;
const digitalio = `
import machine
class Direction:
    INPUT = 'digitalio.Direction.INPUT'
    OUTPUT = 'digitalio.Direction.OUTPUT'
class Pull:
    UP = 'digitalio.Pull.UP'
    DOWN = 'digitalio.Pull.DOWN'
class DigitalInOut:
    def __init__(self, pin):
        self._pin = machine.Pin(pin, machine.Pin.IN)
        self._direction = Direction.INPUT
        self._pull = None
    def switch_to_output(self, value=False):
        self._direction = Direction.OUTPUT
        self._pin.init(machine.Pin.OUT, value=value)
    def switch_to_input(self, pull=None):
        self._direction = Direction.INPUT
        self._pull = pull
        self._pin.init(machine.Pin.IN, machine.Pin.PULL_UP if pull == Pull.UP else machine.Pin.PULL_DOWN if pull == Pull.DOWN else None)
    @property
    def direction(self): return self._direction
    @direction.setter
    def direction(self, d): self.switch_to_output() if d == Direction.OUTPUT else self.switch_to_input()
    @property
    def pull(self): return self._pull
    @pull.setter
    def pull(self, p):
        if self._direction == Direction.OUTPUT: raise AttributeError('Not an input')
        self.switch_to_input(p)
    @property
    def value(self): return bool(self._pin.value())
    @value.setter
    def value(self, v):
        if self._direction == Direction.INPUT: raise AttributeError('Not an output')
        self._pin.value(v)
    def deinit(self): self._pin.init(machine.Pin.IN)
    def __enter__(self): return self
    def __exit__(self, *e): self.deinit()
`;
const adafruitNeopixel = `
import machine
RGB, GRB, RGBW, GRBW = 'RGB', 'GRB', 'RGBW', 'GRBW'
class NeoPixel:
    def __init__(self, pin, n, *, bpp=3, brightness=1.0, auto_write=True, pixel_order=None):
        self._pin = machine.Pin(pin, machine.Pin.OUT)
        self.n, self.auto_write, self._brightness, self._colors = n, auto_write, brightness, [(0, 0, 0)] * n
        if auto_write: self.show()
    def _color(self, c):
        if isinstance(c, int): return (c >> 16 & 255, c >> 8 & 255, c & 255)
        c = tuple(int(x) for x in c)
        if any(not 0 <= x <= 255 for x in c): raise ValueError('Color values must be 0 to 255')
        return c
    def __len__(self): return self.n
    def __getitem__(self, i): return self._colors[i]
    def __setitem__(self, i, c):
        self._colors[i] = [self._color(x) for x in c] if isinstance(i, slice) else self._color(c)
        if self.auto_write: self.show()
    def fill(self, c):
        self._colors = [self._color(c)] * self.n
        if self.auto_write: self.show()
    @property
    def brightness(self): return self._brightness
    @brightness.setter
    def brightness(self, v):
        self._brightness = max(0, min(1, v))
        if self.auto_write: self.show()
    def show(self):
        data = bytearray()
        for c in self._colors: data.extend(bytes(int(c[k] * self._brightness) for k in (1, 0, 2)))
        machine.bitstream(self._pin, 0, 1, data)
    write = show
    def deinit(self):
        self.fill(0)
        self.show()
    def __enter__(self): return self
    def __exit__(self, *e): self.deinit()
`;
const adafruitAir = `
import bme280 as _air
class Adafruit_BME280_I2C:
    def __init__(self, i2c, address=0x77):
        self._chip = _air.BME280(i2c=i2c, address=address)
        self.sea_level_pressure = 1013.25
    @property
    def temperature(self): return self._chip.temperature
    @property
    def pressure(self): return self._chip.pressure
    @property
    def relative_humidity(self): return self._chip.humidity
    humidity = relative_humidity
    @property
    def altitude(self): return 44330 * (1 - (self.pressure / self.sea_level_pressure) ** 0.1903)
`;
const adafruitTwo = (name, read, address) => `
import _chips
class ${name}:
    def __init__(self, i2c, address=${address}): self._i2c, self._address = i2c, address
    @property
    def temperature(self): return _chips.${read}(self._i2c, self._address)[0]
    @property
    def relative_humidity(self): return _chips.${read}(self._i2c, self._address)[1]
`;
const adafruitBh1750 = `
import _chips
class BH1750:
    def __init__(self, i2c, address=0x23): self._i2c, self._address = i2c, address
    @property
    def lux(self): return _chips.lux(self._i2c, self._address)
`;
const adafruitMpu = `
import _chips
class Range:
    RANGE_2_G, RANGE_4_G, RANGE_8_G, RANGE_16_G = range(4)
class GyroRange:
    RANGE_250_DPS, RANGE_500_DPS, RANGE_1000_DPS, RANGE_2000_DPS = range(4)
class MPU6050:
    def __init__(self, i2c_bus, address=0x68):
        self._chip = _chips.Motion(i2c_bus, address)
        self._chip.ranges(0, 1)
    # metres per second squared, and radians a second
    @property
    def acceleration(self): return tuple(v * 9.80665 for v in self._chip.accel())
    @property
    def gyro(self): return tuple(v * 0.017453293 for v in self._chip.gyro())
    @property
    def temperature(self): return self._chip.temperature()
    @property
    def accelerometer_range(self): return self._chip.accel_range
    @accelerometer_range.setter
    def accelerometer_range(self, n): self._chip.ranges(n, self._chip.gyro_range)
    @property
    def gyro_range(self): return self._chip.gyro_range
    @gyro_range.setter
    def gyro_range(self, n): self._chip.ranges(self._chip.accel_range, n)
`;
const adafruitAdxl = `
import struct
class Range:
    RANGE_2_G, RANGE_4_G, RANGE_8_G, RANGE_16_G = range(4)
class ADXL345:
    def __init__(self, i2c, address=0x53):
        self._i2c, self._address = i2c, address
        if i2c.readfrom_mem(address, 0, 1)[0] != 0xe5: raise OSError('no ADXL345 at this address')
        self.range = Range.RANGE_2_G
        i2c.writeto_mem(address, 0x2d, b'\\x08')
    @property
    def range(self): return self._range
    @range.setter
    def range(self, n):
        self._range = n
        self._i2c.writeto_mem(self._address, 0x31, bytes((8 | n,)))
    # metres per second squared
    @property
    def acceleration(self): return tuple(v / 256 * 9.80665 for v in struct.unpack('<hhh', self._i2c.readfrom_mem(self._address, 0x32, 6)))
`;
const adafruitRanger = `
import time
class VL53L0X:
    def __init__(self, i2c, address=0x29):
        self._i2c, self._address = i2c, address
        if i2c.readfrom_mem(address, 0xc0, 1)[0] != 0xee: raise OSError('no VL53L0X at this address')
    # millimetres, 8190 when nothing is in reach
    @property
    def range(self):
        self._i2c.writeto_mem(self._address, 0, b'\\x01')
        time.sleep(0.03)
        d = self._i2c.readfrom_mem(self._address, 0x1e, 2)
        return d[0] << 8 | d[1]
`;
const adafruitAds = `
import _chips
P0, P1, P2, P3 = range(4)
class Pin:
    A0, A1, A2, A3 = range(4)
class ADS1115:
    def __init__(self, i2c, gain=1, data_rate=None, mode=256, address=0x48): self._i2c, self.gain, self._address = i2c, gain, address
    @property
    def gains(self): return [2 / 3, 1, 2, 4, 8, 16]
    def _step(self): return 0 if self.gain < 1 else (1, 2, 4, 8, 16).index(self.gain) + 1
class AnalogIn:
    def __init__(self, ads, positive_pin, negative_pin=None): self._ads, self._pins = ads, (positive_pin, negative_pin)
    @property
    def value(self): return _chips.ads_read(self._ads._i2c, self._ads._address, self._ads._step(), *self._pins)
    @property
    def voltage(self): return _chips.ads_volts(self.value, self._ads._step())
`;
const adafruitOled = `
import ssd1306 as _oled
class SSD1306_I2C(_oled.SSD1306_I2C):
    def __init__(self, width, height, i2c, *, addr=0x3c, external_vcc=False, reset=None, page_addressing=False): super().__init__(width, height, i2c, addr)
    def text(self, string, x, y, color, *, font_name=None, size=1): super().text(string, x, y, color)
    def fill_rect(self, x, y, width, height, color): self.rect(x, y, width, height, color, True)
`;
const mpu6050 = `
import _chips, machine
class mpu6050:
    GRAVITIY_MS2 = 9.80665
    def __init__(self, address, bus=1): self._chip = _chips.Motion(machine.I2C(1), address)
    def get_accel_data(self, g=False): return dict(zip('xyz', [v if g else v * self.GRAVITIY_MS2 for v in self._chip.accel()]))
    def get_gyro_data(self): return dict(zip('xyz', self._chip.gyro()))
    def get_temp(self): return self._chip.temperature()
    def get_all_data(self): return [self.get_accel_data(), self.get_gyro_data(), self.get_temp()]
`;
const piIna219 = `
import _chips, machine
from _chips import DeviceRangeError
class INA219(_chips.INA219):
    def __init__(self, shunt_ohms, max_expected_amps=None, busnum=None, address=0x40, log_level=None): self._open(machine.I2C(1), address, shunt_ohms)
`;
// a character display with the names of RPLCD, on top of one of the drivers for a Pico
const charLcd = `
class BaseCharLCD:
    def _open(self, lcd, cols, rows, auto_linebreaks):
        self._lcd, self.cols, self.rows, self.auto_linebreaks = lcd, cols, rows, auto_linebreaks
        self._pos = (0, 0)
        self._on = True
    @property
    def cursor_pos(self): return self._pos
    @cursor_pos.setter
    def cursor_pos(self, v):
        row, col = v
        if not (0 <= row < self.rows and 0 <= col < self.cols): raise ValueError('Cursor position is invalid.')
        self._pos = (row, col)
        self._lcd.move_to(col, row)
    def write_string(self, s):
        for c in s:
            row, col = self._pos
            if c == '\\n': self.cursor_pos = ((row + 1) % self.rows, col)
            elif c == '\\r': self.cursor_pos = (row, 0)
            else: self.write(ord(c))
    def write(self, code):
        row, col = self._pos
        if col < self.cols: self._lcd.hal_write_data(code)
        if col + 1 < self.cols: self._pos = (row, col + 1)
        elif self.auto_linebreaks: self.cursor_pos = ((row + 1) % self.rows, 0)
    def clear(self):
        self._lcd.clear()
        self._pos = (0, 0)
    def home(self): self.cursor_pos = (0, 0)
    def cr(self): self.write_string('\\r')
    def lf(self): self.write_string('\\n')
    def crlf(self): self.write_string('\\r\\n')
    def create_char(self, location, bitmap):
        self._lcd.custom_char(location, bitmap)
        self.cursor_pos = self._pos
    @property
    def display_enabled(self): return self._on
    @display_enabled.setter
    def display_enabled(self, v):
        self._on = v
        self._lcd.display_on() if v else self._lcd.display_off()
    @property
    def backlight_enabled(self): return self._lcd.backlight
    @backlight_enabled.setter
    def backlight_enabled(self, v): self._lcd.backlight_on() if v else self._lcd.backlight_off()
    def close(self, clear=False):
        if clear: self.clear()
`;
const rplcdI2c = `
import machine, _charlcd
from i2c_lcd import I2cLcd
class CharLCD(_charlcd.BaseCharLCD):
    def __init__(self, i2c_expander, address, expander_params=None, port=1, cols=20, rows=4, dotsize=8, charmap='A02', auto_linebreaks=True, backlight_enabled=True):
        if i2c_expander != 'PCF8574': raise NotImplementedError('the simulator knows this display with a PCF8574 only')
        self._open(I2cLcd(machine.I2C(1), address, rows, cols), cols, rows, auto_linebreaks)
        if not backlight_enabled: self.backlight_enabled = False
`;
const rplcdGpio = `
import machine, _charlcd
from gpio_lcd import GpioLcd
class CharLCD(_charlcd.BaseCharLCD):
    def __init__(self, numbering_mode=None, pin_rs=None, pin_rw=None, pin_e=None, pins_data=None, pin_backlight=None, backlight_mode='active_low', backlight_enabled=True, cols=20, rows=4, dotsize=8, charmap='A02', auto_linebreaks=True):
        pin = lambda n: None if n is None else machine.Pin(machine._header(n) if numbering_mode == 10 else n)
        d = [pin(n) for n in pins_data[-4:]]
        self._open(GpioLcd(rs_pin=pin(pin_rs), enable_pin=pin(pin_e), d4_pin=d[0], d5_pin=d[1], d6_pin=d[2], d7_pin=d[3], rw_pin=pin(pin_rw), num_lines=rows, num_columns=cols), cols, rows, auto_linebreaks)
`;

// by the name a program imports; the keys are those of LIBRARIES in pylibraries.mjs
export const SENSORS = {
  _chips: { inner: chips },
  _charlcd: { inner: charLcd },
  imu: { micro: imu },
  bh1750: { micro: bh1750 },
  ahtx0: { micro: ahtx0 },
  sht31: { micro: sht31 },
  ads1x15: { micro: ads1x15 },
  ds1307: { micro: ds1307 },
  ina219: { micro: ina219, full: piIna219 },
  pcf8574: { micro: pcf8574 },
  mcp23017: { micro: mcp23017 },
  hx711: { micro: hx711 },
  hx711_gpio: { micro: hx711 },
  rotary_irq_rp2: { micro: rotary },
  servo: { micro: servo },
  board: { full: board },
  busio: { full: busio },
  digitalio: { full: digitalio },
  adafruit_bme280: { full: 'import adafruit_bme280.basic as basic\nimport adafruit_bme280.basic as advanced' },
  'adafruit_bme280.basic': { full: adafruitAir },
  adafruit_ahtx0: { full: adafruitTwo('AHTx0', 'temperature_humidity_aht', '0x38') },
  adafruit_sht31d: { full: adafruitTwo('SHT31D', 'temperature_humidity_sht', '0x44') },
  adafruit_bh1750: { full: adafruitBh1750 },
  adafruit_mpu6050: { full: adafruitMpu },
  adafruit_adxl34x: { full: adafruitAdxl },
  adafruit_vl53l0x: { full: adafruitRanger },
  adafruit_ads1x15: {
    full: 'import adafruit_ads1x15.ads1x15 as ads1x15\nfrom adafruit_ads1x15.ads1x15 import ADS1115, AnalogIn',
  },
  'adafruit_ads1x15.ads1x15': { full: adafruitAds },
  'adafruit_ads1x15.ads1115': { full: 'from adafruit_ads1x15.ads1x15 import *' },
  'adafruit_ads1x15.analog_in': { full: 'from adafruit_ads1x15.ads1x15 import AnalogIn' },
  adafruit_ssd1306: { full: adafruitOled },
  mpu6050: { full: mpu6050 },
  RPLCD: { full: 'import RPLCD.gpio as gpio\nimport RPLCD.i2c as i2c\nfrom RPLCD.gpio import CharLCD' },
  'RPLCD.i2c': { full: rplcdI2c },
  'RPLCD.gpio': { full: rplcdGpio },
};
export const adafruitStrip = adafruitNeopixel;
