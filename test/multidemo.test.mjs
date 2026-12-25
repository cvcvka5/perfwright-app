import test from 'node:test';
import assert from 'node:assert/strict';
import { twoBoards, simNetlist, lvs, programOf } from '../src/core/index.mjs';
import { compile, Sketch, runTogether, linkSerial } from '../src/core/mcu.mjs';
import { cat, engine } from './helpers.mjs';

for (const kind of ['serial', 'wire'])
  test(`two boards, ${kind}: the second board's LED pin follows the first`, () => {
    const doc = twoBoards(kind, cat);
    assert.ok(lvs(doc, cat).ok);
    const net = simNetlist(doc, cat, {}, { mcu: ['M1', 'M2'] }),
      bytes = new TextEncoder().encode(net.text),
      at = engine.sim_buffer(bytes.length);
    new Uint8Array(engine.memory.buffer, at, bytes.length).set(bytes);
    assert.equal(engine.sim_load(), 0);
    const volts = () => new Float64Array(engine.memory.buffer, engine.sim_voltages(), 600);
    const sim = { step: s => engine.sim_step(1, s), pin: (e, v, o) => engine.sim_pin(e, v, o), volts };
    const boards = net.mcus.map(m => new Sketch(compile(programOf(doc, m.ref)), sim, m, () => {}));
    linkSerial(boards);
    const out = () => volts()[net.nodes.OUT];
    runTogether(boards, sim, 0.2);
    assert.ok(out() > 3, 'on in the first half second');
    runTogether(boards, sim, 0.5);
    assert.ok(out() < 1, 'off in the second');
  });
