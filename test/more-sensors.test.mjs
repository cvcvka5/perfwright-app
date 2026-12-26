// Angle, compass and colour sensors, read register by register as their datasheets lay them out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { i2cModel } from '../src/core/i2c.mjs';
import { isSimulated } from '../src/core/sim.mjs';
import { cat } from './helpers.mjs';

function chip(id, values) {
  const model = i2cModel(id),
    device = model.make(name => values[name]);
  return {
    model,
    read(register, count) {
      device.start(true);
      device.write(register);
      device.start(false);
      return Array.from({ length: count }, () => device.read());
    },
  };
}

test('AS5600 gives the angle in 4096 steps', () => {
  const sensor = chip('adafruit-as5600', { angle: 90 });
  assert.equal(sensor.model.address, 0x36);
  assert.deepEqual(sensor.read(0x0e, 2), [4, 0]);
  assert.deepEqual(sensor.read(0x0b, 1), [0x20]);
});
test('HMC5883L names itself and points where it is turned', () => {
  const sensor = chip('adafruit-hmc5883l', { heading: 90 });
  assert.deepEqual(sensor.read(0x0a, 3), [0x48, 0x34, 0x33]);
  const [xh, xl, , , yh, yl] = sensor.read(0x03, 6);
  assert.equal((xh << 8) | xl, 0);
  assert.equal((yh << 8) | yl, 218); // 0.2 gauss at 1090 to the gauss
});
test('TCS34725 takes the command bit and gives the low byte first', () => {
  const sensor = chip('adafruit-tcs34725', { red: 200, green: 100, blue: 0 });
  assert.deepEqual(sensor.read(0x80 | 0x12, 1), [0x44]);
  assert.deepEqual(sensor.read(0x80 | 0x14, 8), [0xb0, 4, 0x20, 3, 0x90, 1, 0, 0]);
});
test('the three boards count as simulated', () => {
  for (const id of ['adafruit-as5600', 'adafruit-hmc5883l', 'adafruit-tcs34725']) assert.ok(isSimulated(cat, id), id);
});
