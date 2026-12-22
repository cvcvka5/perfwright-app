// What several tests need.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Sketch } from '../src/core/arduino.mjs';
import { compile } from '../src/core/compile.mjs';
import { addPart, makeCatalog, newDoc } from '../src/core/doc.mjs';
import { generate } from '../src/core/recipes.mjs';
import { simNetlist } from '../src/core/sim.mjs';

export const read = file => fs.readFileSync(new URL('../' + file, import.meta.url));
export const catalogFile = JSON.parse(read('src/catalog/catalog.json'));
export const cat = makeCatalog(catalogFile);

// a circuit made from a sentence
export const gen = text => {
  const made = generate(text, cat);
  assert.ok(made.ok, text);
  return made;
};

// the simulator itself
export const engine = (
  await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {})
).instance.exports;
const volts = () => new Float64Array(engine.memory.buffer, engine.sim_voltages(), 600);
// A circuit in the simulator, with what a program needs to work in it
export function load(doc, state = {}) {
  const net = simNetlist(doc, cat, state, { mcu: true }),
    bytes = new TextEncoder().encode(net.text),
    at = engine.sim_buffer(bytes.length);
  assert.deepEqual(net.skipped, []);
  new Uint8Array(engine.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(engine.sim_load(), 0, net.text);
  const sim = { step: s => assert.equal(engine.sim_step(1, s), 0), pin: (e, v, o) => engine.sim_pin(e, v, o), volts };
  return { net, sim, v: name => volts()[net.nodes[name]] };
}
// A board and one part. wires: pin of the part to pin of the board, or to a net with another name.
export function wire(id, wires, { board = 'arduino-nano', value } = {}) {
  const doc = addPart(addPart(newDoc(90, 60), cat, board, 2, 2), cat, id, 30, 20, 0, value),
    [brain, part] = doc.parts,
    pin = (p, name) => `${p.ref}.${cat.get(p.id).pins.find(q => q.name === name).n}`,
    nets = new Map();
  const onBoard = to => (cat.get(board).pins.some(q => q.name === to) ? [pin(brain, to)] : []);
  for (const [name, to] of Object.entries(wires)) nets.set(to, [...(nets.get(to) || onBoard(to)), pin(part, name)]);
  doc.nets = [...nets].map(([name, pins]) => ({ name, pins }));
  return doc;
}
// runs a sketch on that and returns it
export function runSketch(id, wires, source, seconds) {
  const { net, sim } = load(wire(id, wires)),
    out = [],
    sketch = new Sketch(compile(source), sim, net.mcu, byte => out.push(byte));
  sketch.run(seconds);
  sketch.said = String.fromCharCode(...out);
  return sketch;
}
// the display after the sketch ran
export const show = (...circuit) => runSketch(...circuit).displays[0].device;
