import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, brainOf, speaks } from '../src/core/boards.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { letterColumn } from '../src/core/font.mjs';
import { LIBRARIES } from '../src/core/pylibraries.mjs';
import { exportPython } from '../src/core/pystarter.mjs';
import { Python, readPython } from '../src/core/python.mjs';
import { scanPython } from '../src/core/pyparse.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { dropGrow, withBoard } from '../src/core/smart.mjs';
import { erc } from '../src/core/checks.mjs';
import { cat, read, wire } from './helpers.mjs';

const x = (await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {})).instance
  .exports;
const NOW = Date.UTC(2026, 1, 3, 4, 5, 6);
// a program without a circuit
function alone(source, { board = 'rpi-pico', seconds = 1, input = '' } = {}) {
  const bytes = [],
    about = boardOf(board),
    vm = new Python(
      readPython(source, about.language),
      { step() {}, pin() {}, volts: () => new Float64Array(9) },
      { gnd: 0, pins: [], board: about, now: () => NOW },
      b => bytes.push(b),
    );
  if (input) vm.send(input);
  let error = null;
  try {
    vm.run(seconds);
  } catch (e) {
    if (!e.line) throw e;
    error = e;
  }
  return { vm, error, out: new TextDecoder().decode(Uint8Array.from(bytes)) };
}
// a program on a board with parts; state: what the sliders say
function boot(doc, source, state = {}) {
  const net = simNetlist(doc, cat, state, { mcu: true }),
    text = new TextEncoder().encode(net.text),
    at = x.sim_buffer(text.length);
  new Uint8Array(x.memory.buffer, at, text.length).set(text);
  assert.equal(x.sim_load(), 0, net.text);
  const volts = () => new Float64Array(x.memory.buffer, x.sim_voltages(), 900),
    bytes = [];
  for (const s of net.mcu.sonars) s.cm = () => state.cm ?? 20;
  for (const d of [...net.mcu.i2c, ...net.mcu.lines, ...net.mcu.listeners]) d.see = name => state[`${d.ref}:${name}`];
  const vm = new Python(
    readPython(source, net.mcu.board.language),
    { step: s => assert.equal(x.sim_step(1, s), 0), pin: (e, v, o) => x.sim_pin(e, v, o), volts },
    { ...net.mcu, now: () => NOW },
    b => bytes.push(b),
  );
  return { net, vm, v: n => volts()[net.nodes[n]], out: () => new TextDecoder().decode(Uint8Array.from(bytes)) };
}
const made = text => {
  const g = withBoard(text, cat);
  assert.ok(g?.ok, text);
  return g.doc;
};

// The .txt files are what the same programs print in Python 3.13.
for (const name of ['numbers', 'text', 'data', 'classes', 'errors', 'standard', 'modules'])
  test(`prints what a real Python prints: ${name}`, () => {
    const { out, error } = alone(String(read(`test/python/${name}.py`)), { board: 'rpi-5', seconds: 20 });
    assert.equal(error, null);
    assert.deepEqual(out.split('\n'), String(read(`test/python/${name}.txt`)).split('\n'));
  });

test('MicroPython: floats of 32 bits, its own words for errors, and what it leaves out', () => {
  const { out } = alone(`
import utime, ujson
print(1/3, 0.1 + 0.2, 2 ** 0.5, 1e10, 2 ** 70)
for bad in (lambda: 'a'.ljust(3), lambda: 1 + 'a', lambda: nope, lambda: [][1], lambda: {}['k'], lambda: 3(), lambda: int('x')):
    try:
        bad()
    except Exception as e:
        print(type(e).__name__, e)
print(repr(ValueError('x')), utime.ticks_diff(5, 10), utime.ticks_add(2 ** 30 - 1, 2), ujson.dumps({'a': 1.5}))
`);
  assert.deepEqual(out.trim().split('\n'), [
    '0.33333334 0.3 1.4142135 10000000000.0 1180591620717411303424',
    "AttributeError 'str' object has no attribute 'ljust'",
    "TypeError unsupported types for __add__: 'int', 'str'",
    "NameError name 'nope' isn't defined",
    'IndexError list index out of range',
    'KeyError k',
    "TypeError 'int' object isn't callable",
    'ValueError invalid syntax for integer with base 10',
    'ValueError(\'x\',) -5 1 {"a": 1.5}',
  ]);
});

test('mistakes are found with their line, before or while the program runs', () => {
  for (const [source, line, text] of [
    ['x = 1\nif x = 1:\n  pass', 2, /==/],
    ['def f():\nreturn 1', 2, /further right/],
    ['print("a', 1, /closing quote/],
    ['a = (1,\nb = 2', 1, /never closed/],
    ['while True\n  pass', 1, /: is missing/],
    ['  x = 1', 1, /further right/],
    ['return 5', 1, /inside a function/],
    ['if True:\n    x = 1\n  y = 2', 3, /line up/],
  ])
    assert.throws(
      () => readPython(source, 'micropython'),
      e => e.line === line && text.test(e.message),
      source,
    );
  const { error, out } = alone('def f(a):\n    return a / 0\n\nprint("start")\nf(1)\n');
  assert.equal(error.line, 2);
  assert.match(error.message, /ZeroDivisionError/);
  assert.equal(
    out,
    'start\nTraceback (most recent call last):\n  File "<stdin>", line 5, in <module>\n  File "<stdin>", line 2, in f\nZeroDivisionError: divide by zero\n',
  );
  assert.match(alone('def f(n): return f(n + 1)\nf(0)').error.message, /recursion/);
  assert.match(alone('a = [0] * 100000').error.message, /MemoryError/);
  const missing = alone('import nowhere');
  assert.match(missing.error.message, /no module named 'nowhere'/);
  assert.match([...missing.vm.hints.keys()].join(), /ssd1306/);
  assert.match([...alone('import network').vm.hints.keys()].join(), /no Wi-Fi/);
});

test('stopping at a line, going on step by step, and the variables', () => {
  const { vm } = alone('x = 1', { seconds: 0 });
  assert.equal(vm.finished, false);
  const run = alone(
    'total = 0\ndef add(n):\n    more = n * 2\n    return more\nfor i in range(3):\n    total += add(i)\nprint(total)\n',
    { seconds: 0 },
  ).vm;
  run.breaks = new Set([4]);
  run.run(1);
  assert.deepEqual([run.paused, run.line, run.fn.name], [true, 4, 'add']);
  assert.deepEqual(run.variables().locals, [
    { name: 'n', type: 'int', value: '0' },
    { name: 'more', type: 'int', value: '0' },
  ]);
  run.breaks = new Set();
  run.step();
  run.run(1);
  assert.deepEqual([run.paused, run.line, run.fn.name], [true, 6, 'main']);
  run.step(true);
  run.run(1);
  assert.equal(run.line, 6);
  assert.deepEqual(
    run.variables().globals.map(({ name, value }) => `${name}=${value}`),
    ['total=2', 'i=2'],
  );
  run.resume();
  run.run(1);
  assert.equal(run.finished, true);
});

test('text comes in with input(), and out as UTF-8', () => {
  const { out } = alone("n = input('Name? ')\nprint('Hi', n, '21 °C')", { input: 'Ulus\n' });
  assert.equal(out, 'Name? Ulus\nHi Ulus 21 °C\n');
});

test('files stay over a reset, and a full-size Python has a home for them', () => {
  const { out } = alone(`
import os, machine
if 'n.txt' in os.listdir():
    print(open('n.txt').read(), os.stat('n.txt')[6])
    os.remove('n.txt')
    try:
        open('n.txt')
    except OSError as e:
        print(e)
else:
    with open('n.txt', 'w') as f:
        f.write('21.5')
    machine.reset()
`);
  assert.equal(out, '21.5 4\n[Errno 2] ENOENT\n');
  assert.equal(alone('import os\nprint(os.getcwd(), os.listdir())', { board: 'rpi-5' }).out, "/home/pi ['main.py']\n");
});

test('the second core of a Pico runs beside the first', () => {
  const { out, vm } = alone(`
import _thread, time
lock = _thread.allocate_lock()
def second(n):
    for i in range(n):
        with lock:
            print('b', time.ticks_ms() // 10)
        time.sleep_ms(100)
    nope
_thread.start_new_thread(second, (3,))
try:
    _thread.start_new_thread(second, (3,))
except OSError as e:
    print(e)
for i in range(3):
    with lock:
        print('a', time.ticks_ms() // 10)
    time.sleep_ms(150)
`);
  assert.match(
    out,
    /^core1 in use\na 0\nb 0\nb 10\na 15\nb 20\na 30\nUnhandled exception in thread\nTraceback .*NameError: name 'nope' isn't defined\n$/s,
  );
  assert.equal(vm.finished, true);
});

test('a program can look whether something was typed, without waiting for it', () => {
  const source = `
import sys, select
keys = select.poll()
keys.register(sys.stdin, select.POLLIN)
while keys.poll(0):
    print(sys.stdin.read(1), end='.')
print(len(keys.poll(20)))
`;
  assert.equal(alone(source, { input: 'ab' }).out, 'a.b.0\n');
});

test('a Pico: outputs, PWM, timers, interrupts and the LED on the board', () => {
  const b = boot(
    made('LED with Pico'),
    `
from machine import Pin, PWM, Timer
import time
led = Pin(2, Pin.OUT)
own = Pin('LED', Pin.OUT, value=1)
beats = 0
def beat(timer):
    global beats
    beats += 1
Timer(period=50, mode=Timer.PERIODIC, callback=beat)
led.on()
time.sleep_ms(220)
print(beats, led.value(), time.ticks_ms())
led.off()
time.sleep_ms(80)
fade = PWM(led, freq=100, duty_u16=16384)
time.sleep(5)
`,
  );
  b.vm.run(0.1);
  const pin = b.net.mcu.pins.find(p => p.name === 'GP2');
  const level = () => new Float64Array(x.memory.buffer, x.sim_voltages(), 900)[pin.node];
  assert.ok(level() > 2.9 && level() < 3.3, `an output is 3.3 V behind some ohms, not ${level()}`);
  assert.equal(b.vm.lamp, true);
  b.vm.run(0.15);
  assert.match(b.out(), /^4 1 22\d\n$/);
  assert.ok(level() < 0.1);
  b.vm.run(0.1);
  let high = 0;
  for (let i = 0; i < 1000; i++) {
    b.vm.run(1e-4);
    if (level() > 1.5) high++;
  }
  assert.ok(Math.abs(high / 1000 - 0.25) < 0.02, `a quarter of the time, not ${high / 1000}`);
});

test('a Pico measures with its converter, and says when a pin gets too much', () => {
  const doc = made('KY-023 joystick with Pico'),
    b = boot(doc, 'from machine import ADC, Pin\nprint(ADC(Pin(26)).read_u16() >> 12, ADC(1).read_u16() >> 12)');
  b.vm.run(0.05);
  assert.match(b.out(), /^[78] [78]\n$/);
  assert.equal(b.vm.hints.size, 0);
  // the echo of an HC-SR04 straight on a pin
  const wrong = made('HC-SR04 with Pico');
  const echo = wrong.nets.find(n => n.pins.some(p => p.startsWith('R1.') && p.endsWith('.1'))),
    pin = wrong.nets.find(n => n.pins.includes('R1.2'));
  pin.pins = pin.pins.filter(p => p.startsWith('M1.'));
  echo.pins = [...echo.pins.filter(p => p.startsWith('M2.')), ...pin.pins];
  wrong.nets = wrong.nets.filter(n => n !== pin);
  const over = boot(wrong, 'from hcsr04 import HCSR04\nprint(round(HCSR04(2, 3).distance_cm()))');
  over.vm.run(0.1);
  assert.equal(over.out(), '20\n');
  assert.match([...over.vm.hints.keys()].join(), /GP3 gets 5\.0 V, but it only stands 3\.6 V/);
  assert.ok(erc(wrong, cat).some(({ code }) => code === 'level-mismatch'));
});

test('a Pico 2 stands 5 V on most pins, a Pico does not', () => {
  const hints = id => {
    const { vm } = alone('x = 1', { board: id });
    vm.input('GP3', 5);
    return vm.hints.size;
  };
  assert.deepEqual([hints('rpi-pico'), hints('rpi-pico-2')], [1, 0]);
});

test('Auto lowers the echo of a distance sensor for a 3.3 V board', () => {
  const doc = made('HC-SR04 with Pico');
  assert.deepEqual(
    doc.parts.filter(p => /^R/.test(p.ref)).map(p => p.value),
    ['1k', '2k'],
  );
  const b = boot(doc, 'from hcsr04 import HCSR04\nprint(round(HCSR04(2, 3).distance_cm()))', { cm: 42 });
  b.vm.run(0.1);
  assert.equal(b.out(), '42\n');
  assert.equal(b.vm.hints.size, 0, [...b.vm.hints.keys()].join());
});

test('sensors with one wire', () => {
  const dht = boot(
    made('DHT22 with Pico'),
    `import dht\nfrom machine import Pin\nd = dht.DHT22(Pin(2))\nd.measure()\nprint(d.temperature(), d.humidity())`,
    {
      'M2:temperature': -5.5,
      'M2:humidity': 61,
    },
  );
  dht.vm.run(0.2);
  assert.equal(dht.out(), '-5.5 61.0\n');
  const ds = boot(
    made('DS18B20 with Pico'),
    'import onewire, ds18x20, time\nfrom machine import Pin\nd = ds18x20.DS18X20(onewire.OneWire(Pin(2)))\nr = d.scan()\nd.convert_temp()\ntime.sleep_ms(750)\nprint(len(r), d.read_temp(r[0]))',
    { 'M2:temperature': 33.5 },
  );
  ds.vm.run(1.2);
  assert.equal(ds.out(), '1 33.5\n');
});

test('I2C on the pins the program chooses; a wrong address and a wrong pin are explained', () => {
  const doc = made('SSD1306 with Pico');
  const b = boot(
    doc,
    `from machine import Pin, I2C
from ssd1306 import SSD1306_I2C
i2c = I2C(0, sda=Pin(4), scl=Pin(5))
print(i2c.scan())
show = SSD1306_I2C(128, 64, i2c)
show.text('e', 0, 0)
show.show()
i2c.writeto(0x20, b'1')`,
  );
  assert.throws(() => b.vm.run(1), /OSError: \[Errno 5\] EIO/);
  assert.match(b.out(), /^\[60\]\n/);
  assert.match([...b.vm.hints.keys()].join(), /Nothing answers at 0x20\. On this bus: M2 at 0x3C/);
  const { device } = b.vm.displays[0];
  for (let i = 0; i < 5; i++)
    for (let y = 0; y < 8; y++) assert.equal(device.lit(i + 1, y), !!((letterColumn(101, i) >> y) & 1), `${i} ${y}`);
  const other = boot(doc, 'from machine import Pin, I2C\nprint(I2C(1, sda=Pin(6), scl=Pin(7)).scan())');
  other.vm.run(0.1);
  assert.equal(other.out(), '[]\n');
  assert.match([...other.vm.hints.keys()].join(), /M2 should, but it is not wired to GP6 with its SDA pin/);
});

test('letters of small displays: small ones are not shifted', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(i => letterColumn('a'.charCodeAt(0), i)),
    [0x20, 0x54, 0x54, 0x54, 0x78],
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(i => letterColumn('z'.charCodeAt(0), i)),
    [0x44, 0x64, 0x54, 0x4c, 0x44],
  );
});

test('a Raspberry Pi: gpiozero, RPi.GPIO and smbus2', () => {
  const b = boot(
    made('LED with Raspberry Pi 5'),
    `
from gpiozero import LED
from time import sleep
import RPi.GPIO as GPIO
led = LED(4)
led.blink(0.1, 0.1, n=2)
sleep(0.05)
print(led.is_lit)
sleep(0.1)
print(led.is_lit)
sleep(0.5)
GPIO.setmode(GPIO.BOARD)
GPIO.setup(7, GPIO.OUT)
GPIO.output(7, GPIO.HIGH)
print(GPIO.input(7))
import machine
`,
  );
  assert.throws(() => b.vm.run(2), /ModuleNotFoundError: No module named 'machine'/);
  assert.match(b.out(), /^True\nFalse\n1\n/);
  const bus = boot(
    made('MPU6050 with Raspberry Pi 4'),
    'from smbus2 import SMBus\nwith SMBus(1) as bus:\n    print(hex(bus.read_byte_data(0x68, 0x75)))',
  );
  bus.vm.run(0.1);
  assert.equal(bus.out(), '0x68\n');
});

test('buttons of a Raspberry Pi call their functions', () => {
  let doc = addPart(newDoc(40, 26), cat, 'rpi-4-b', 2, 2);
  doc = dropGrow(doc, cat, 'tact-6x6', 16, 8).doc;
  const button = doc.parts.find(p => p.id === 'tact-6x6').ref,
    leg = (ref, id, name) => `${ref}.${cat.get(id).pins.find(q => q.name === name).n}`;
  doc.nets = [
    { name: 'KEY', pins: [leg('M1', 'rpi-4-b', 'GP17'), leg(button, 'tact-6x6', 'A1')] },
    { name: 'GND', pins: [leg('M1', 'rpi-4-b', 'GND'), leg(button, 'tact-6x6', 'B1')] },
  ];
  const b = boot(
    doc,
    `from gpiozero import Button, LED
from signal import pause
b = Button(17, hold_time=0.2)
def down():
    print('down')
    led.on()
led = LED(4)
b.when_pressed = down
b.when_held = lambda: print('held')
def up(device):
    print('up', device is b, led.value)
    b.when_released = led.off
b.when_released = up
pause()`,
  );
  const { index } = b.net.items.find(item => item.ref === button);
  b.vm.run(0.05);
  x.sim_switch(index, 1);
  b.vm.run(0.3);
  x.sim_switch(index, 0);
  b.vm.run(0.05);
  assert.equal(b.out(), 'down\nheld\nup True 1\n');
  x.sim_switch(index, 1);
  b.vm.run(0.05);
  x.sim_switch(index, 0);
  b.vm.run(0.05);
  assert.equal(b.vm.out[4], 0, 'a method of a device can be the callback');
});

test('gpiozero: devices that follow others, pins that are taken, and the end of a program', () => {
  const run = (source, seconds = 1) => alone(source, { board: 'rpi-5', seconds });
  assert.equal(
    run(`
from gpiozero import LED, PWMLED, LEDBoard, Button, GPIOPinInUse
from gpiozero.tools import negated, zip_values
from time import sleep
a, b, dim = LED(4), LED(17), PWMLED(18)
b.source = negated(a)
def steps():
    for v in (0.25, 0.5):
        yield v
        sleep(0.1)
dim.source = steps()
sleep(0.05)
print(a.value, b.value, dim.value)
a.on()
sleep(0.15)
print(a.value, b.value, dim.value)
board = LEDBoard(red=5, inner=LEDBoard(6, 13))
board.inner.on()
print(board.value, board.red, len(board.leds))
try:
    Button(4)
except GPIOPinInUse as e:
    print(e)
a.close()
print(Button(4).pin.number)
`).out,
    `0 1 0.25
1 0 0.5
(0, (1, 1)) <gpiozero.LED object on pin GPIO5, active_high=True, is_active=False> 3
pin GPIO4 is already in use by <gpiozero.LED object on pin GPIO4, active_high=True, is_active=True>
4
`,
  );
  const { vm } = run("from gpiozero import LED\nLED(4).on()\nprint('done')");
  assert.equal(vm.output('GP4'), vm.levels.OPEN, 'a pin is let go when the program ends');
  assert.match([...vm.hints.keys()].join(), /write pause\(\) at the end/);
  assert.equal(run('import RPi.GPIO as G\nG.setmode(G.BCM)\nG.setup(4, G.OUT, initial=1)').vm.out[4], 1);
});

// the GPIO each pin of a part ended up on, as { 'M2.TRIG': 2 }
const wired = doc => {
  const out = {};
  for (const { pins } of doc.nets) {
    const ends = pins.map(p => {
        const [ref, n] = p.split('.'),
          { id } = doc.parts.find(part => part.ref === ref);
        return [ref, cat.get(id).pins.find(q => q.n === +n).name];
      }),
      gpio = ends.find(([, name]) => /^GP\d+$/.test(name));
    for (const [ref, name] of gpio ? ends : []) if (ref !== gpio[0]) out[`${ref}.${name}`] = +gpio[1].slice(2);
  }
  return out;
};
test('the sensor libraries people copy to a Pico answer what the part measures', () => {
  const says = (what, source, wanted, state = {}, seconds = 1) => {
    const b = boot(made(what), `from machine import Pin, I2C\ni2c = I2C(0, sda=Pin(4), scl=Pin(5))\n${source}`, state);
    b.vm.run(seconds);
    assert.equal(b.out(), wanted + '\n', what);
    assert.deepEqual([...b.vm.hints.keys()], [], what);
  };
  const air = { 'M2:temperature': 18, 'M2:humidity': 70 };
  says(
    'MPU6050 with Pico',
    'from imu import MPU6050\nm = MPU6050(i2c)\nm.accel_range = 2\nprint(m.accel.xyz, m.gyro.x, round(m.temperature))',
    '(0.0, 0.0, 1.0) 0.0 21',
    { 'M2:temperature': 21 },
  );
  says('BH1750 with Pico', 'from bh1750 import BH1750\nprint(round(BH1750(0x23, i2c).measurement))', '500', {
    'M2:light': 500,
  });
  says(
    'AHT20 with Pico',
    'import ahtx0\ns = ahtx0.AHT20(i2c)\nprint(round(s.temperature, 1), round(s.relative_humidity))',
    '18.0 70',
    air,
  );
  says('SHT31 with Pico', 'import sht31\nprint([round(x) for x in sht31.SHT31(i2c).get_temp_humi()])', '[18, 70]', air);
  says('ADS1115 with Pico', 'from ads1x15 import ADS1115\na = ADS1115(i2c)\nprint(a.raw_to_v(a.read(4, 0)))', '0.0');
  says(
    'INA219 with Pico',
    'from ina219 import INA219\ni = INA219(0.1, i2c)\ni.configure()\nprint(i.voltage(), i.current())',
    '0.0 0.0',
  );
  says(
    'DS1307 with Pico',
    'import ds1307\nd = ds1307.DS1307(i2c)\nd.datetime((2018, 3, 24, 6, 13, 45, 30, 0))\nprint(d.datetime()[:6], d.halt())',
    '(2018, 3, 24, 6, 13, 45) False',
  );
  says(
    'PCF8574 with Pico',
    'import pcf8574\np = pcf8574.PCF8574(i2c, 0x20)\np.pin(3, 0)\nprint(p.port, p.pin(3), p.check())\np.toggle(3)\nprint(p.port)',
    '247 0 True\n255',
  );
  says(
    'MCP23017 with Pico',
    'import mcp23017\nm = mcp23017.MCP23017(i2c)\nm[2].output(1)\nm.pin(9, mode=0, value=1)\nm[0].input(pull=1)\nprint(hex(m.gpio), hex(m.mode), m[0].value())',
    '0x205 0xfdfb 1',
  );
});

test('scales, encoders, servos and lights by their libraries', () => {
  const start = (what, source, seconds = 0.3) => {
    const doc = made(what),
      b = boot(doc, source(wired(doc)));
    b.vm.run(seconds);
    return b;
  };
  const scale = start(
    'HX711 with Pico',
    w =>
      `from hx711_gpio import HX711\nfrom machine import Pin\nh = HX711(Pin(${w['M2.SCK']}), Pin(${w['M2.DT']}))\nh.tare(1)\nprint(h.read() > 1000, h.get_value())`,
    1,
  );
  assert.equal(scale.out(), 'True 0.0\n');
  const turned = (b, seen) => {
    const { index } = b.net.items.find(item => item.kind === 'encoder'),
      right = [
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ];
    for (const steps of [right, right, right.map(([x1, y]) => [y, x1])])
      for (const [first, second] of steps) {
        x.sim_switch(index, first);
        x.sim_switch(index + 1, second);
        b.vm.run(0.01);
      }
    assert.equal(b.out(), seen);
  };
  turned(
    start(
      'KY-040 encoder with Pico',
      w =>
        `from rotary_irq_rp2 import RotaryIRQ\nr = RotaryIRQ(${w['SW1.CLK']}, ${w['SW1.DT']}, max_val=5, range_mode=RotaryIRQ.RANGE_WRAP)\nr.add_listener(lambda: print(r.value()))`,
    ),
    '1\n2\n1\n',
  );
  turned(
    start(
      'KY-040 encoder with Raspberry Pi 4',
      w =>
        `from gpiozero import RotaryEncoder\nfrom signal import pause\nr = RotaryEncoder(${w['SW1.CLK']}, ${w['SW1.DT']})\nr.when_rotated = lambda: print(r.steps)\npause()`,
    ),
    '1\n2\n1\n',
  );
  const strip = start(
    'WS2812B strip with Raspberry Pi 4',
    w =>
      `import board, neopixel\np = neopixel.NeoPixel(board.D${w['R1.1']}, 8, brightness=0.5)\np.fill((255, 0, 0))\np[1] = 0x00ff00`,
  );
  assert.deepEqual(
    [...strip.vm.listeners.find(({ kind }) => kind === 'strip').device.colours.slice(0, 2)],
    [0x7f0000, 0x007f00],
  );
});

test('the libraries of Adafruit and RPLCD on a Raspberry Pi', () => {
  const says = (what, source, wanted, state = {}) => {
    const b = boot(made(what), `import board\ni2c = board.I2C()\n${source}`, state);
    b.vm.run(1);
    assert.equal(b.out(), wanted, what);
    return b;
  };
  const air = { 'M2:temperature': 18, 'M2:humidity': 70 };
  says(
    'BME280 with Raspberry Pi 4',
    'from adafruit_bme280 import basic as adafruit_bme280\ns = adafruit_bme280.Adafruit_BME280_I2C(i2c, address=0x76)\nprint(round(s.temperature, 1), round(s.pressure), round(s.relative_humidity))\nprint(i2c.scan())',
    '18.0 1013 70\n[118]\n',
    air,
  );
  for (const [part, name] of [
    ['AHT20', 'adafruit_ahtx0.AHTx0'],
    ['SHT31', 'adafruit_sht31d.SHT31D'],
  ])
    says(
      part + ' with Raspberry Pi 4',
      `import ${name.split('.')[0]}\ns = ${name}(i2c)\nprint(round(s.temperature, 1), round(s.relative_humidity))`,
      '18.0 70\n',
      air,
    );
  says(
    'MPU6050 with Raspberry Pi 4',
    'import adafruit_mpu6050\nprint("%.2f %.2f %.2f" % adafruit_mpu6050.MPU6050(i2c).acceleration)\nfrom mpu6050 import mpu6050\nprint(mpu6050(0x68).get_accel_data(g=True))',
    "0.00 0.00 9.81\n{'x': 0.0, 'y': 0.0, 'z': 1.0}\n",
  );
  says(
    'ADXL345 with Raspberry Pi 4',
    'import adafruit_adxl34x\nprint("%.2f %.2f %.2f" % adafruit_adxl34x.ADXL345(i2c).acceleration)',
    '0.00 0.00 9.81\n',
  );
  says('VL53L0X with Raspberry Pi 4', 'import adafruit_vl53l0x\nprint(adafruit_vl53l0x.VL53L0X(i2c).range)', '345\n', {
    'M2:distance': 345,
  });
  says(
    'ADS1115 with Raspberry Pi 4',
    'import adafruit_ads1x15.ads1115 as ADS\nfrom adafruit_ads1x15.analog_in import AnalogIn\nprint(AnalogIn(ADS.ADS1115(i2c), ADS.P0).voltage)',
    '0.0\n',
  );
  const lcd = says(
    'lcd-1602-i2c with Raspberry Pi 4',
    "from RPLCD.i2c import CharLCD\nlcd = CharLCD('PCF8574', 0x27, cols=16, rows=2)\nlcd.write_string('Hello')\nlcd.crlf()\nlcd.write_string('world!')\nlcd.cursor_pos = (0, 10)\nlcd.write_string('x')",
    '',
  );
  assert.deepEqual(lcd.vm.displays[0].device.lines(), ['Hello     x     ', 'world!          ']);
  const oled = says(
    'SSD1306 with Raspberry Pi 4',
    'import adafruit_ssd1306\nd = adafruit_ssd1306.SSD1306_I2C(128, 64, i2c)\nd.pixel(3, 4, 1)\nd.show()',
    '',
  );
  assert.deepEqual([oled.vm.displays[0].device.lit(3, 4), oled.vm.displays[0].device.lit(4, 4)], [true, false]);
});

test('picozero: lights, a sensor, a stepper motor and tunes', () => {
  const led = boot(
    made('LED with Pico'),
    `from picozero import LED, pico_led, pico_temp_sensor
from time import sleep
led = LED(2)
led.brightness = 0.25
print(led.value, led.is_lit, round(pico_temp_sensor.temp))
led.blink(0.1, n=2, wait=True)
print(led.value)
led.on(t=0.1)
sleep(0.05)
print(led.is_active)
sleep(0.1)
print(led.is_active)
pico_led.toggle()`,
  );
  led.vm.run(1);
  assert.equal(led.out(), '0.25 True 21\n0.0\nTrue\nFalse\n');
  assert.equal(led.vm.lamp, true);
  const far = boot(
    made('HC-SR04 with Pico'),
    'from picozero import DistanceSensor\nprint(round(DistanceSensor(echo=3, trigger=2).distance, 2))',
    { cm: 42 },
  );
  far.vm.run(0.3);
  assert.equal(far.out(), '0.42\n');
  const doc = made('uln2003-board with Pico'),
    w = wired(doc),
    turns = boot(
      doc,
      `from picozero import Stepper\ns = Stepper((${[1, 2, 3, 4].map(n => w['M2.IN' + n])}))\ns.turn(90, 'cw')\nprint(s.angle, s.step_count)\ns.turn_to(45, 'ccw')\nprint(s.angle)`,
    );
  turns.vm.run(2);
  assert.equal(turns.out(), '90.0 512\n45.0\n');
  assert.ok(Math.abs(turns.vm.steppers[0].angle - 45) < 0.5, String(turns.vm.steppers[0].angle));
  const { out } = alone(
    `from picozero import Speaker, RGBLED, Robot, Button, PWMLED, PWMChannelAlreadyInUse
s = Speaker(5)
s.play([['a4', 0.05], ['', 0.05], ['c5', 0.05]])
print(s.value)
s.play('d#5', 0.1, wait=False)
print(s.freq, s.volume)
rgb = RGBLED(red=2, green=1, blue=0)
rgb.color = (255, 128, 0)
print(rgb.color, rgb.is_lit)
rgb.toggle()
rgb.toggle()
rgb.invert()
print(rgb.red, rgb.value[2])
robot = Robot(left=(14, 15), right=(12, 13))
robot.left(0.5)
print(robot.value)
b = Button(18)
b.when_pressed = robot.stop
print(b.when_pressed == robot.stop or callable(b.when_pressed))
try:
    PWMLED(17)
except PWMChannelAlreadyInUse as e:
    print(e)
`,
  );
  assert.equal(
    out,
    '(523, 0.0)\n622 1.0\n(255, 128, 0) True\n0 1.0\n(-0.5, 0.5)\nTrue\nPWM channel 0B is already in use by GP1\n',
  );
});

test('the program written from the wiring runs, for every part Auto connects', () => {
  let written = 0;
  for (const board of ['rpi-pico', 'rpi-4-b'])
    for (const def of cat.byId.values()) {
      if (['board', 'passive', 'connector', 'adapter'].includes(def.cat)) continue;
      const { doc, error } = dropGrow(addPart(newDoc(60, 40), cat, board, 2, 2), cat, def.id, 22, 10),
        program = !error && exportPython(doc, cat, 'test');
      if (!program?.text) continue;
      written++;
      const b = boot(doc, program.text);
      b.vm.run(0.9);
      assert.equal(b.vm.hints.size, 0, `${def.id} with ${board}: ${[...b.vm.hints.keys()]}`);
    }
  assert.ok(written > 150, `${written} programs`);
});

test('the program written from the wiring shows what the parts measure', () => {
  const says = (what, state, wanted) => {
    const doc = made(what),
      b = boot(doc, exportPython(doc, cat, what).text, state);
    b.vm.run(1.3);
    assert.match(b.out(), wanted, what);
  };
  says('BME280 with Pico', { 'M2:temperature': 25 }, /M2 temperature 25\.0/);
  says(
    'SHT31 with Raspberry Pi 4',
    { 'M2:temperature': 18, 'M2:humidity': 70 },
    /M2 temperature 18\.0\nM2 humidity 70/,
  );
  says('AHT20 with Pico', { 'M2:temperature': 18, 'M2:humidity': 70 }, /M2 temperature 18\.0\nM2 humidity 70/);
  says('BH1750 with Pico', { 'M2:light': 500 }, /lux \d+/);
  says('DS18B20 with Raspberry Pi 3', { 'M2:temperature': 40 }, /temperature 40\.0/);
  says('HC-SR04 with Raspberry Pi Zero 2 W', { cm: 100 }, /M2 cm (99|100)\./);
});

test('the program written from the wiring draws on colour displays, the right way round', () => {
  for (const what of ['ST7735', 'ST7789-13', 'Adafruit-TFT-1-14', 'Adafruit-ILI9341']) {
    const doc = made(`${what} with Pico`),
      b = boot(doc, exportPython(doc, cat, what).text);
    b.vm.run(1.6);
    const [{ device }] = b.vm.displays,
      { width, pixels } = device.picture(),
      at = (px, py) => [...pixels.slice((py * width + px) * 4, (py * width + px) * 4 + 3)].map(v => v > 128);
    for (let i = 0; i < 5; i++)
      for (let y = 0; y < 8; y++) {
        const lit = !!((letterColumn('H'.charCodeAt(0), i) >> y) & 1);
        assert.deepEqual(at(9 + i, 8 + y), [lit, lit, lit], `${what} ${i} ${y}`);
      }
    // the count is amber: red without blue
    const amber = Array.from({ length: 40 * 8 }, (_, k) => at(8 + (k % 40), 24 + Math.floor(k / 40)));
    assert.ok(amber.some(([red, , blue]) => red && !blue) && !amber.some(([, , blue]) => blue), what);
    assert.equal(b.vm.hints.size, 0, [...b.vm.hints.keys()].join());
  }
});

test('the program written from the wiring turns motors', () => {
  for (const board of ['Pico', 'Raspberry Pi 4']) {
    const step = made(`A4988 with ${board}`),
      a = boot(step, exportPython(step, cat, 'step').text);
    const pin = a.net.mcu.pins.find(
      p =>
        p.used &&
        step.nets.some(n =>
          n.pins.some(
            q =>
              cat.get('a4988') &&
              a.net.nodes[n.name] === p.node &&
              /STEP/.test(cat.get(step.parts.find(x => x.ref === q.split('.')[0]).id).pins[q.split('.')[1] - 1].name),
          ),
        ),
    );
    let rises = 0,
      last = 0;
    a.vm.edge = (n, v) => {
      if (a.vm.names[n] === pin.name && v && !last) rises++;
      if (a.vm.names[n] === pin.name) last = v;
    };
    a.vm.run(0.55);
    assert.equal(rises, 100, board);
    const dc = made(`TB6612FNG with ${board}`),
      d = boot(dc, exportPython(dc, cat, 'dc').text);
    d.vm.run(0.2);
    assert.equal(d.vm.waves.size, 1, 'half speed');
  }
  const doc = made('ULN2003-board with Pico'),
    b = boot(doc, exportPython(doc, cat, 'uln').text);
  b.vm.run(0.62);
  const [motor] = b.vm.steppers;
  assert.ok(Math.abs(Math.abs(motor.angle) - 45) < 1, `an eighth of a turn, not ${motor.angle}`);
  assert.equal(motor.skips, false);
});

test('every library can be read', () => {
  for (const [name, texts] of Object.entries(LIBRARIES))
    for (const text of Object.values(texts)) assert.doesNotThrow(() => readPython(text, 'python'), name);
});

test('the pieces of a program are the program again', () => {
  const source = String(read('test/python/text.py'));
  assert.equal(
    scanPython(source)
      .map(({ v }) => v)
      .join(''),
    source,
  );
});

test('the language of a board and of a program', () => {
  assert.equal(brainOf(made('LED with Pico 2 W')).id, 'rpi-pico-2-w');
  const ino = 'void setup() {\n}\nvoid loop() {\n}\n',
    py = 'from machine import Pin\nled = Pin(2)\n';
  assert.deepEqual(
    ['arduino-nano', 'rpi-pico', 'rpi-5'].map(id => [speaks(id, ino), speaks(id, py), speaks(id, '')]),
    [
      [true, false, true],
      [false, true, true],
      [false, true, true],
    ],
  );
});

test('the GPIO header of every Raspberry Pi', () => {
  // from the documentation of Raspberry Pi and the pin tables of gpiozero 2.0.1
  const at = {
      1: '3V3',
      2: '5V',
      3: 'GP2',
      6: 'GND',
      7: 'GP4',
      8: 'GP14',
      11: 'GP17',
      12: 'GP18',
      13: 'GP27',
      19: 'GP10',
      26: 'GP7',
    },
    beyond = { 27: 'GP0', 28: 'GP1', 32: 'GP12', 33: 'GP13', 36: 'GP16', 37: 'GP26', 39: 'GND', 40: 'GP21' };
  const all = [...cat.byId.values()].filter(({ id }) => /^rpi-(?!pico)/.test(id));
  assert.equal(all.length, 16);
  for (const { id, pins } of all) {
    const old = /^rpi-1-[ab]$/.test(id);
    assert.equal(pins.length, old ? 26 : 40);
    for (const [n, name] of Object.entries({ ...at, ...(old ? {} : beyond) }))
      assert.equal(pins[n - 1].name, name, `${id} ${n}`);
    assert.equal(new Set(pins.filter(p => p.role === 'io').map(p => p.name)).size, old ? 17 : 28);
  }
  const names = id => cat.get(id).pins.map(p => p.name);
  for (const id of ['rpi-pico-w', 'rpi-pico-2', 'rpi-pico-2-w']) assert.deepEqual(names(id), names('rpi-pico'));
});

test('ESP32 pins above 29 work, and screens are wired and written on any of its pins', () => {
  assert.equal(
    alone('from machine import Pin\nPin(42, Pin.OUT).on()\nprint(Pin(42).value())', { board: 'esp32-s3-devkitc-1' })
      .out,
    '1\n',
  );
  for (const [what, kind] of [
    ['16x2 character LCD with ESP32-S3', 'lcd'],
    ['ST7735 with ESP32-S3', 'tft'],
  ]) {
    const doc = made(what),
      { vm } = boot(doc, exportPython(doc, cat).text);
    vm.run(2);
    const [screen] = vm.displays;
    assert.equal(screen?.kind, kind, what);
    if (kind === 'lcd') assert.match(screen.device.lines()[0], /^Hello/);
    else assert.ok(new Set(new Uint32Array(screen.device.picture().pixels.buffer)).size > 1, what);
  }
});

test('a 5 V part beside an ESP32 DevKit V1 is fed from its VIN pin and answers', () => {
  for (const id of ['lcd-1602-i2c', 'ds1307']) {
    const d = dropGrow(addPart(newDoc(70, 60), cat, 'esp32-devkit-v1', 2, 2), cat, id, 30, 10).doc,
      { net, vm } = boot(d, exportPython(d, cat, 't').text);
    assert.match(net.text, /V \d+ 0 5\n/, id);
    assert.doesNotThrow(() => vm.run(0.9), id);
  }
});

test('MicroPython: the DS1302 starter reads the clock', () => {
  const doc = wire(
      'ds1302',
      { VCC2: '3V3', VCC1: 'GND', GND: 'GND', CE: 'GP7', IO: 'GP6', SCLK: 'GP5' },
      { board: 'rpi-pico' },
    ),
    b = boot(doc, exportPython(doc, cat, 'clock').text);
  b.vm.run(0.5);
  assert.match(b.out(), /\[20\d\d, \d+, \d+, \d+, \d+, \d+, \d+\]/);
});

test('None stays None wherever it is kept', () => {
  const { out, error } = alone(`
g = None
class C:
    a = None
    def __init__(self):
        self.b = None
def read():
    global g
    return g
def closure():
    x = None
    def inner():
        return x
    return inner()
d = {'k': None}
print(g, read(), closure(), C.a, C().b, d.get('k', 5), d.pop('k', 5), [None][0], (lambda x=None: x)())
d.setdefault('z', None)
print(d.setdefault('z', 5), d)
`);
  assert.equal(error, null);
  assert.equal(out.replaceAll('\r', ''), "None None None None None None None None None\nNone {'z': None}\n");
});

test('a servo turns by the pulse range typed on the part', () => {
  const angle = value => {
    const doc = made('servo with Pico'),
      servo = doc.parts.find(p => p.id === 'servo-sg90');
    if (value) servo.value = value;
    const b = boot(
      doc,
      `from machine import Pin, PWM\nPWM(Pin(${wired(doc)[`${servo.ref}.SIG`]}), freq=50, duty_ns=1406000)`,
    );
    b.vm.run(0.3);
    b.vm.sense();
    return Math.round(b.vm.servos[0].angle);
  };
  assert.equal(angle(), 84);
  assert.equal(angle('600-2212'), 90);
});

test('a buzzer on a PWM pin keeps its pitch while the program is busy', () => {
  const doc = made('passive buzzer with Pico'),
    buzzer = doc.parts.find(p => p.id === 'buzzer-passive'),
    pins = wired(doc),
    pin = Object.entries(pins).find(([end]) => end.startsWith(`${buzzer.ref}.`))[1];
  const b = boot(doc, `from machine import Pin, PWM\nPWM(Pin(${pin}), freq=440, duty_u16=32768)`);
  b.vm.run(0.3);
  b.vm.cycles += 16e5; // a tenth of a second in one step, as a screen being written takes
  b.vm.sense();
  assert.equal(Math.round(b.vm.pitch(b.vm.tones[0])), 440);
});
