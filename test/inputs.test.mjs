import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sketch } from '../src/core/arduino.mjs';
import { compile } from '../src/core/compile.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { exportSketch } from '../src/core/sketch.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { cat, read } from './helpers.mjs';

const { instance } = await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {});
const x = instance.exports;
function boot(doc, source, state = {}) {
  const net = simNetlist(doc, cat, state, { mcu: true }),
    bytes = new TextEncoder().encode(net.text),
    at = x.sim_buffer(bytes.length);
  assert.deepEqual(net.skipped, []);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0, net.text);
  let out = '';
  const sim = {
    step: s => assert.equal(x.sim_step(1, s), 0),
    pin: (e, v, o) => x.sim_pin(e, v, o),
    volts: () => new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
  };
  const nano = new Sketch(compile(source), sim, net.mcu, b => (out += String.fromCharCode(b)));
  return { net, nano, said: () => out.trim().split(/\s+/).filter(Boolean) };
}
const wired = (what, state) => {
  const { doc } = withBoard(what, cat);
  return boot(doc, exportSketch(doc, cat).text, state);
};
test('keypad: every key prints its own label', () => {
  const { net, nano, said } = wired('keypad 4x4 with Arduino'),
    keys = net.items.filter(item => item.kind === 'key');
  nano.run(0.05);
  for (const { index } of keys) {
    x.sim_switch(index, 1);
    nano.run(0.04);
    x.sim_switch(index, 0);
    nano.run(0.04);
  }
  assert.equal(said().join(''), '123A456B789C*0#D');
});
test('encoder: right counts up, left counts down', () => {
  for (const what of ['KY-040 with Arduino', 'EC11 with Arduino']) {
    const { net, nano, said } = wired(what),
      { index } = net.items.find(item => item.kind === 'encoder');
    const turn = steps => {
      for (const [first, second] of steps) {
        x.sim_switch(index, first);
        x.sim_switch(index + 1, second);
        nano.run(0.01);
      }
    };
    nano.run(0.05);
    const right = [
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ];
    turn(right);
    turn(right);
    turn(right.map(([a, b]) => [b, a]));
    assert.deepEqual(said(), ['1', '2', '1'], what);
  }
});
test('joystick: both axes and its button', () => {
  const { doc } = withBoard('joystick with Arduino', cat),
    { ref } = doc.parts.at(-1);
  const { nano, said } = boot(doc, exportSketch(doc, cat).text, {
    [`${ref}:VRx`]: 0.2,
    [`${ref}:VRy`]: 0.8,
    [ref]: true,
  });
  nano.run(0.6);
  const words = said();
  const after = name => +words[words.indexOf(name) + 1];
  assert.ok(Math.abs(after('VRx') - 205) < 6, words.join(' '));
  assert.ok(Math.abs(after('VRy') - 818) < 6, words.join(' '));
  assert.ok(words.includes('closed'));
});
const STEPS = (rpm, steps) =>
  `#include <Stepper.h>\nStepper motor(2048, 8, 10, 9, 11);\nvoid setup() { motor.setSpeed(${rpm}); motor.step(${steps}); }\nvoid loop() { }`;
test('stepper motor on its driver board: turns by the steps, both ways, and stalls when they come too fast', () => {
  const { doc } = withBoard('uln2003-board with Arduino', cat);
  const after = (rpm, steps, seconds) => {
    const { nano } = boot(doc, STEPS(rpm, steps));
    nano.run(seconds);
    return nano.steppers[0];
  };
  const quarter = after(12, 512, 1.4);
  assert.ok(Math.abs(Math.abs(quarter.angle) - 90) < 0.5, String(quarter.angle));
  const back = after(12, -512, 1.4);
  assert.ok(Math.abs(back.angle + quarter.angle) < 0.5, String(back.angle));
  const rushed = after(60, 512, 0.5);
  assert.ok(rushed.skips && Math.abs(rushed.angle) < 5, String(rushed.angle));
});
test('L293D: a motor turns forwards, backwards and not at all', () => {
  const across = (one, two, enable) => {
    let doc = addPart(newDoc(60, 40), cat, 'l293d', 5, 5);
    doc = addPart(doc, cat, 'motor-dc', 30, 20);
    const [chip, motor] = doc.parts.map(p => p.ref),
      pin = name => `${chip}.${cat.get('l293d').pins.find(q => q.name === name).n}`;
    const grounds = cat
      .get('l293d')
      .pins.filter(q => q.name === 'GND')
      .map(q => `${chip}.${q.n}`);
    doc.nets = [
      { name: '5V', pins: [pin('VSS')] },
      { name: '9V', pins: [pin('VS')] },
      { name: 'GND', pins: grounds },
      { name: 'X', pins: [pin('1Y'), `${motor}.1`] },
      { name: 'Y', pins: [pin('2Y'), `${motor}.2`] },
    ];
    for (const [name, high] of [
      ['1A', one],
      ['2A', two],
      ['EN12', enable],
    ])
      doc.nets[high ? 0 : 2].pins.push(pin(name));
    const net = simNetlist(doc, cat),
      bytes = new TextEncoder().encode(net.text),
      at = x.sim_buffer(bytes.length);
    new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
    assert.equal(x.sim_load(), 0, net.text);
    assert.equal(x.sim_step(200, 1e-4), 0);
    const v = new Float64Array(x.memory.buffer, x.sim_voltages(), 60);
    return v[net.nodes.X] - v[net.nodes.Y];
  };
  assert.ok(across(true, false, true) > 5.5, String(across(true, false, true)));
  assert.ok(across(false, true, true) < -5.5);
  assert.ok(Math.abs(across(true, true, true)) < 0.1);
  assert.ok(Math.abs(across(true, false, false)) < 0.1);
});

test('a board without a net called GND takes the ground of the Nano', () => {
  const { net } = wired('keypad 4x4 with Arduino');
  assert.deepEqual(net.notes, []);
  assert.ok(Object.values(net.holes).includes(0));
  assert.match(simNetlist(withBoard('keypad 4x4 with Arduino', cat).doc, cat).notes.join(), /No ground/);
});
