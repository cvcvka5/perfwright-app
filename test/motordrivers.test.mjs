// Motor drivers: H-bridges for DC motors, and STEP and DIR drivers for stepper motors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { compile } from '../src/core/compile.mjs';
import { exportSketch } from '../src/core/sketch.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { cat, load, runSketch } from './helpers.mjs';

// a driver with a DC motor on one bridge; high: the pins at 3.3 V. Returns the volts across the motor.
function drive(id, supplies, outputs, high, motor = '6V') {
  let doc = addPart(addPart(newDoc(80, 40), cat, id, 30, 10), cat, 'motor-dc', 5, 5);
  const [driver, load_] = doc.parts,
    pin = name => `${driver.ref}.${cat.get(id).pins.find(q => q.name === name).n}`;
  doc = {
    ...doc,
    nets: [
      { name: motor, pins: [pin(supplies[0])] },
      { name: '3V3', pins: [...supplies.slice(1), ...high].map(pin) },
      { name: 'GND', pins: [pin('GND')] },
      { name: 'X', pins: [pin(outputs[0]), `${load_.ref}.1`] },
      { name: 'Y', pins: [pin(outputs[1]), `${load_.ref}.2`] },
    ],
  };
  const { sim, v } = load(doc);
  for (let i = 0; i < 20; i++) sim.step(1e-4);
  return { across: v('X') - v('Y'), x: v('X'), y: v('Y') };
}
const near = (a, b, by = 0.05) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('TB6612FNG: forward, backward, brake, off and standby', () => {
  const run = (...high) => drive('sparkfun-tb6612fng', ['VM', 'VCC'], ['A01', 'A02'], high);
  // 6 V over 20 ohm and two transistors of 0.25 ohm
  near(run('STBY', 'PWMA', 'AIN1').across, 5.85);
  near(run('STBY', 'PWMA', 'AIN2').across, -5.85);
  const brake = run('STBY', 'PWMA', 'AIN1', 'AIN2');
  near(brake.x, 0);
  near(brake.y, 0);
  near(run('STBY', 'AIN1').across, 0);
  near(run('STBY', 'PWMA').across, 0);
  near(run('PWMA', 'AIN1').across, 0);
});
test('DRV8833: runs without SLP and without a logic supply, with 3.3 V signals from a 9 V motor supply', () => {
  const run = (...high) => drive('pololu-drv8833', ['VIN'], ['BOUT1', 'BOUT2'], high, '9V');
  near(run('BIN1').across, 8.84);
  near(run('BIN2').across, -8.84);
  near(run('BIN1', 'BIN2').across, 0);
  near(run().across, 0);
});

// fifty steps one way and one back
const turn = (id, wires) =>
  runSketch(
    id,
    { GND: 'GND', STEP: 'D3', DIR: 'D2', ...wires },
    `void setup() {
       pinMode(3, OUTPUT); pinMode(2, OUTPUT); digitalWrite(2, HIGH);
       for (int i = 0; i < 50; i++) { digitalWrite(3, HIGH); delayMicroseconds(5); digitalWrite(3, LOW); delay(1); }
       digitalWrite(2, LOW); digitalWrite(3, HIGH); delay(1); digitalWrite(3, LOW);
     }
     void loop() { }`,
    0.08,
  ).listeners[0].device;
const AWAKE = { VDD: '5V', VMOT: '12V', RESET: 'S', SLEEP: 'S' };
test('A4988 and DRV8825 count steps, in the size their pins say', () => {
  for (const [id, wires, size] of [
    ['pololu-a4988', AWAKE, 1],
    ['a4988', { ...AWAKE, MS1: '5V', MS2: '5V', MS3: '5V' }, 16],
    ['drv8825', { VMOT: '12V', RESET: '5V', SLEEP: '5V', M2: '5V' }, 16],
    ['pololu-drv8825', { VMOT: '12V', RST: '5V', SLP: '5V', M0: '5V', M2: '5V' }, 32],
  ]) {
    const device = turn(id, wires);
    near(device.angle, (49 * 1.8) / size, 1e-6);
    assert.equal(device.state().bad, false, device.state().text);
  }
});
test('why a stepper driver does nothing', () => {
  const { RESET, ...open } = AWAKE;
  assert.ok(RESET);
  for (const [id, wires, reason] of [
    ['a4988', open, /RESET is low or open, connect it to a high level or to SLEEP/],
    ['a4988', { ...AWAKE, ENABLE: '5V' }, /ENABLE is high/],
    ['a4988', { ...AWAKE, VMOT: '5V' }, /VMOT has 5\.0 V and needs at least 8 V/],
    ['a4988', { ...AWAKE, MS3: '5V' }, /a step size that does not exist/],
    ['drv8825', { VMOT: '12V', RESET: '5V' }, /SLEEP is low/],
  ]) {
    const device = turn(id, wires);
    assert.equal(device.angle, 0);
    assert.match(device.state().text, reason);
    assert.ok(device.state().bad);
  }
});
test('Auto wires a stepper driver, and the starter sketch turns it', () => {
  const { doc, notes } = withBoard('Pololu A4988 with Arduino', cat),
    { text } = exportSketch(doc, cat);
  assert.match(notes.join(), /Left for you to wire:.*VMOT/);
  assert.match(text, /const int stepM2 = 3, directionM2 = 2;/);
  compile(text);
});
