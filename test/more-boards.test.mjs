// Boards added to the simulator: the Pro Mini, the XIAO RP2040 and the ESP8266 ones run their code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sketch } from '../src/core/arduino.mjs';
import { compile } from '../src/core/compile.mjs';
import { boardOf, codeName } from '../src/core/boards.mjs';
import { isSimulated } from '../src/core/sim.mjs';
import { cat, load, wire } from './helpers.mjs';

test('a Pro Mini blinks a pin like a Nano', () => {
  for (const board of ['pro-mini', 'sparkfun-pro-mini']) {
    const { net, sim, v } = load(wire('res-quarter', { 1: 'D9', 2: 'GND' }, { board, value: '1k' }));
    new Sketch(compile('void setup() { pinMode(9, OUTPUT); digitalWrite(9, HIGH); } void loop() {}'), sim, net.mcu).run(
      0.01,
    );
    assert.ok(v('D9') > 4.5, `${board} ${v('D9')}`);
  }
});
test('the new boards are known, with the GPIO behind each label', () => {
  for (const id of ['pro-mini', 'sparkfun-pro-mini', 'seeed-xiao-rp2040', 'nodemcu-devkit-1.0', 'wemos-d1-mini']) {
    assert.ok(boardOf(id), id);
    assert.ok(isSimulated(cat, id), id);
  }
  assert.equal(codeName('seeed-xiao-rp2040', 'D10/MOSI'), 'GP3');
  assert.equal(codeName('wemos-d1-mini', 'SCK/D5'), 'GP14');
  assert.equal(codeName('nodemcu-devkit-1.0', 'D1'), 'GP5');
});
