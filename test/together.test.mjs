// Several boards with programs on one circuit and one clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addPart, newDoc, simNetlist } from '../src/core/index.mjs';
import { compile, Sketch, runTogether, linkSerial, linkI2c } from '../src/core/mcu.mjs';
import { cat, engine } from './helpers.mjs';

const pin = (ref, name) => `${ref}.${cat.get('arduino-nano').pins.find(p => p.name === name).n}`;

// `count` Nanos in a row: D2 of each goes to D3 of the next
function chain(count, grounded = true) {
  let doc = newDoc(120, 80);
  for (let i = 0; i < count; i++) doc = addPart(doc, cat, 'arduino-nano', 2 + (i % 5) * 22, 2 + Math.floor(i / 5) * 24);
  const refs = doc.parts.map(p => p.ref);
  doc.nets = refs.slice(1).map((ref, i) => ({ name: 'L' + i, pins: [pin(refs[i], 'D2'), pin(ref, 'D3')] }));
  if (grounded) doc.nets.push({ name: 'GND', pins: refs.map(ref => pin(ref, 'GND')) });
  return { doc, refs };
}

function start({ doc, refs }, sources) {
  const net = simNetlist(doc, cat, {}, { mcu: refs });
  const bytes = new TextEncoder().encode(net.text),
    at = engine.sim_buffer(bytes.length);
  new Uint8Array(engine.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(engine.sim_load(), 0, net.text);
  const sim = {
    step: s => assert.equal(engine.sim_step(1, s), 0),
    pin: (e, v, o) => engine.sim_pin(e, v, o),
    volts: () => new Float64Array(engine.memory.buffer, engine.sim_voltages(), 2000),
  };
  const said = refs.map(() => []);
  const boards = net.mcus.map((mcu, i) => new Sketch(compile(sources(i)), sim, mcu, b => said[i].push(b)));
  return { net, sim, boards, text: i => String.fromCharCode(...said[i]) };
}

const blink = `void setup() { pinMode(2, OUTPUT); }
void loop() { digitalWrite(2, HIGH); delay(10); digitalWrite(2, LOW); delay(10); }`;
// passes what comes in on D3 to D2, and prints when the fifth rise arrives
const relay = `int was = 0, rises = 0;
void setup() { pinMode(2, OUTPUT); pinMode(3, INPUT); Serial.begin(9600); }
void loop() {
  int now = digitalRead(3);
  digitalWrite(2, now);
  if (now && !was) { rises++; if (rises == 5) Serial.println(millis()); }
  was = now;
}`;

for (const count of [2, 3, 8])
  test(`${count} boards pass a signal along on one clock`, () => {
    const run = start(chain(count), i => (i ? relay : blink));
    assert.equal(run.net.mcus.length, count);
    runTogether(run.boards, run.sim, 0.12);
    for (let i = 1; i < count; i++) {
      // the fifth rise of a 20 ms square wave is 80 ms after the first
      const ms = Number(run.text(i).trim());
      assert.ok(ms >= 79 && ms <= 82, `board ${i + 1} saw it at ${run.text(i)}`);
    }
    const clocks = run.boards.map(b => b.cycles);
    assert.ok(Math.max(...clocks) - Math.min(...clocks) <= 2000, `clocks apart: ${clocks}`);
  });

test('a breakpoint on one board stops them all', () => {
  const run = start(chain(2), i => (i ? relay : blink));
  run.boards[0].breaks = new Set([2]);
  runTogether(run.boards, run.sim, 0.05);
  assert.ok(run.boards[0].paused);
  assert.ok(run.boards[1].cycles < 0.001 * 16e6);
});

test('boards without a common ground are joined, and told so', () => {
  const { net } = start(chain(2, false), () => blink);
  assert.match(net.notes.join(' '), /ground of M2 is not wired/);
});

test('asking for one board wires only that one', () => {
  const { doc } = chain(2);
  assert.deepEqual(
    simNetlist(doc, cat, {}, { mcu: true }).mcus.map(m => m.ref),
    ['M1'],
  );
  assert.deepEqual(
    simNetlist(doc, cat, {}, { mcu: 'M2' }).mcus.map(m => m.ref),
    ['M2'],
  );
});

test('serial goes from D1 of one board to D0 of the other', () => {
  const two = chain(2);
  two.doc.nets = [{ name: 'TX', pins: [pin('M1', 'D1'), pin('M2', 'D0')] }, two.doc.nets.at(-1)];
  const talker = `void setup() { Serial.begin(9600); delay(5); Serial.print("ping"); } void loop() {}`;
  const listener = `void setup() { Serial.begin(9600); pinMode(13, OUTPUT); }
    void loop() { if (Serial.available()) { char c = Serial.read(); Serial.write(c); } }`;
  const run = start(two, i => (i ? listener : talker));
  linkSerial(run.boards);
  runTogether(run.boards, run.sim, 0.03);
  assert.equal(run.text(1), 'ping');
});

test('one board is an I2C device for the other', () => {
  const two = chain(2);
  two.doc.nets = [
    { name: 'SDA', pins: [pin('M1', 'A4'), pin('M2', 'A4')] },
    { name: 'SCL', pins: [pin('M1', 'A5'), pin('M2', 'A5')] },
    two.doc.nets.at(-1),
  ];
  const master = `#include <Wire.h>
    void setup() { Serial.begin(9600); Wire.begin(); delay(5);
      Wire.beginTransmission(8); Wire.write('h'); Wire.write('i'); Wire.endTransmission(); delay(5);
      Wire.requestFrom(8, 2); while (Wire.available()) { char c = Wire.read(); Serial.write(c); } }
    void loop() {}`;
  const device = `#include <Wire.h>
    char got[3];
    void take(int n) { for (int i = 0; i < n; i++) got[i] = Wire.read(); }
    void give() { Wire.write(got[1]); Wire.write(got[0]); }
    void setup() { Wire.begin(8); Wire.onReceive(take); Wire.onRequest(give); }
    void loop() { delay(100); }`;
  const run = start(two, i => (i ? device : master));
  linkI2c(run.boards);
  runTogether(run.boards, run.sim, 0.1);
  assert.equal(run.text(0), 'ih');
});
