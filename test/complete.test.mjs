import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARDUINO_HELP, PYTHON_HELP } from '../src/core/codehelp.mjs';
import { callAt, suggest } from '../src/core/complete.mjs';
import { boardPins } from '../src/core/roles.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { cat } from './helpers.mjs';

const PINS = [{ code: '2', note: 'D1 LED' }];
// text with | where the cursor is
const at = (board, text, pins = PINS) => {
  const r = suggest(text.replace('|', ''), text.indexOf('|'), board, pins);
  return { ...r, names: r.list.map(({ name }) => name) };
};
const PICO = 'rpi-pico',
  PI = 'rpi-5',
  NANO = 'arduino-nano';

test('Python: what an object, a module and a class have', () => {
  const pin = at(PICO, 'from machine import Pin\nled = Pin(2, Pin.OUT)\nled.to|');
  assert.deepEqual(pin.names, ['toggle']);
  assert.match(pin.list[0].help, /other level/);
  assert.deepEqual(at(PICO, 'import time\ntime.sl|').names, ['sleep', 'sleep_ms', 'sleep_us']);
  assert.deepEqual(at(PI, 'import time\ntime.sl|').names, ['sleep']);
  assert.deepEqual(at(PICO, 'from machine import PW|').names, ['PWM']);
  assert.deepEqual(at(PICO, 'import picoz|').names, ['picozero']);
  assert.deepEqual(at(PI, 'import picoz|').names, []);
  assert.deepEqual(at(PI, 'from gpiozero import Button\nb = Button(2)\nb.when_p|').names, ['when_pressed']);
  assert.ok(at(PICO, 'from picozero import LED\nled = LED(2)\nled.b|').names.includes('brightness'));
  assert.deepEqual(at(PICO, 'x = "a"\nx.upp|').names, ['upper']);
  assert.deepEqual(at(PICO, 'nope.|').names, []);
});

test('Python: names and classes of the program, also when it is not finished', () => {
  const lamp =
    'class Lamp:\n    def __init__(self, pin):\n        self.level = 0\n    # makes it brighter\n    def up(self, by=1):\n        pass\n';
  const mine = at(PICO, lamp + 'l = Lamp(2)\nl.|');
  assert.deepEqual(mine.names, ['level', 'up']);
  assert.deepEqual([mine.list[1].sign, mine.list[1].help], ['(by=1)', 'makes it brighter']);
  assert.deepEqual(at(PICO, lamp + '    def off(self):\n        self.le|').names, ['level']);
  assert.deepEqual(at(PICO, lamp + 'sel|').names, []);
  assert.deepEqual(at(PICO, 'broken(((\nbrightness = 5\nbri|').names, ['brightness']);
  for (const quiet of ['# the pri|', 'print("pri|', '"""\npri|']) assert.deepEqual(at(PICO, quiet).names, [], quiet);
});

test('pins of the board where a pin is asked for, with what hangs on them', () => {
  for (const [board, text] of [
    [PICO, 'from machine import Pin\nPin(|'],
    [PI, 'from gpiozero import LED\nLED(|'],
    [PI, 'from gpiozero import DistanceSensor\nDistanceSensor(echo=|'],
    [PI, 'import RPi.GPIO as GPIO\nGPIO.setup(|'],
    [NANO, 'void setup() {\n  pinMode(|'],
  ])
    assert.deepEqual(at(board, text).list, [{ name: '2', kind: 'pin', sign: null, help: 'D1 LED' }], text);
  assert.ok(!at(PICO, 'from machine import Pin\nPin(2, |').names.includes('2'));
  assert.ok(!at(PI, 'import RPi.GPIO as GPIO\nGPIO.setmode(GPIO.BOARD)\nGPIO.setup(|').names.includes('2'));
  for (const [what, code] of [
    ['LED with Pico', '2'],
    ['LED with Arduino', '2'],
  ]) {
    const { doc } = withBoard(what, cat),
      board = doc.parts.find(p => /pico|nano/.test(p.id)),
      pins = boardPins(doc, cat, board);
    assert.equal(pins.length, 1);
    assert.equal(pins[0].code, code, what);
    assert.match(pins[0].note, /LED/);
  }
});

test('the function around the cursor', () => {
  assert.deepEqual(callAt('a = Pin(2, Pin.OUT, '), { callee: 'Pin', index: 2, key: null, start: 8 });
  assert.equal(callAt('f(g(1, 2), value=').key, 'value');
  assert.equal(callAt('f(g(1, 2), ').index, 1);
  for (const none of ['a = (1, ', 'f(1) ', 'def f(', 'f(1); ']) assert.equal(callAt(none), null, none);
  assert.equal(at(PICO, 'def beat(n, m=2):\n    pass\nbeat(1, |').call.sign, '(n, m=2)');
  assert.match(at(PICO, 'import time\ntime.sleep_ms(5|').call.help, /milliseconds/);
});

test('Arduino: functions, libraries and names of the sketch', () => {
  assert.deepEqual(at(NANO, 'void loop() {\n  digitalW|').names, ['digitalWrite']);
  assert.deepEqual(at(NANO, 'void loop() {\n  Serial.printl|').names, ['println']);
  assert.ok(at(NANO, '#include <Servo.h>\nServo arm;\nvoid loop() {\n  arm.|').names.includes('write'));
  assert.deepEqual(at(NANO, '#include <Adafruit_BME280.h>\nAdafruit_BME280 air;\nvoid loop() {\n  air.readT|').names, [
    'readTemperature',
  ]);
  const own = at(NANO, 'void blinkLed(int n) {\n}\nvoid loop() {\n  blinkL|').list;
  assert.deepEqual(own, [{ name: 'blinkLed', kind: 'function', sign: '(int n)', help: '' }]);
  assert.deepEqual(at(NANO, 'void loop() {\n  Serial.print("dig|').names, []);
});

test('the help is about things the simulator has', () => {
  // the owner of a name, and a program that makes one
  const micro = { machine: '', time: '', random: '', neopixel: '', dht: '', picozero: '' },
    objects = { Pin: 'Pin(2)', PWM: 'PWM(2)', ADC: 'ADC(26)', I2C: 'I2C(0)', Timer: 'Timer()' };
  for (const name of PYTHON_HELP.keys()) {
    const [owner, member] = name.split('.'),
      ask = (board, text) => at(board, text).names.includes(member ?? owner);
    const found = !member
      ? ask(PICO, name + '|')
      : objects[owner]
        ? ask(PICO, `from machine import *\nx = ${objects[owner]}\nx.${member}|`)
        : owner === 'Button'
          ? ask(PI, `from gpiozero import Button\nx = Button(2)\nx.${member}|`)
          : (owner in micro && ask(PICO, `import ${owner}\n${name}|`)) || ask(PI, `import ${owner}\n${name}|`);
    assert.ok(found, name);
  }
  for (const name of ARDUINO_HELP.keys())
    assert.ok(at(NANO, `void loop() {\n  ${name}|`).names.includes(name.split('.').at(-1)), name);
});
