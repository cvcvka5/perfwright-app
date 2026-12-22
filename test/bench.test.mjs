import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withRoutes } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { generate } from '../src/core/recipes.mjs';
import { route } from '../src/core/route.mjs';
import { guide } from '../src/core/guide.mjs';
import { makeRunner, expected, testPlan, faults, findFault, sayVolts } from '../src/core/bench.mjs';
import { simNetlist } from '../src/core/sim.mjs';
const read = f => fs.readFileSync(new URL(f, import.meta.url));
const run = makeRunner(
  (await WebAssembly.instantiate(read('../sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {})).instance
    .exports,
);
const board = text => {
  const d = generate(text, cat).doc;
  return withRoutes(d, route(d, cat).routes);
};
const solve = (doc, readings) => {
  const g = findFault(doc, cat, readings, run);
  let r;
  do r = g.next();
  while (!r.done);
  return r.value;
};
const round = v => Math.round(v * 100) / 100;
// what a meter would show on a board with this fault
function measure(fault, nets) {
  const net = simNetlist(fault.doc, cat),
    s = run(net.text, Math.max(...Object.values(net.nodes), ...Object.values(net.holes)));
  return Object.fromEntries(
    nets.map(n => {
      const e = s[net.nodes[fault.alias?.[n] || n]] || { mean: 0, min: 0, max: 0 };
      return [n, e.max - e.min > 0.3 ? 'moving' : round(e.mean)];
    }),
  );
}

test('a working LED board: rail and LED voltages', () => {
  const v = expected(board('LED from 5 V 10 mA'), cat, run).volts;
  assert.ok(Math.abs(v['5V'].mean - 5) < 0.01);
  assert.ok(v.LEDNET.mean > 1.7 && v.LEDNET.mean < 2.3, String(v.LEDNET.mean));
});
test('the 555 blinker is seen moving at about its design rate', () => {
  const v = expected(board('555 blinker 2 Hz'), cat, run).volts;
  assert.match(sayVolts(v.OUT), /moving/);
  assert.ok(Math.abs(v.OUT.period - 0.5) < 0.1, String(v.OUT.period));
});
test('test plan: shorts first, then voltages, and only with a supply', () => {
  const d = board('555 blinker 2 Hz'),
    off = testPlan(d, cat),
    on = testPlan(d, cat, expected(d, cat, run).volts);
  assert.ok(off.length && off.every(s => s.phase === 'Before power'));
  assert.match(off[0].text, /VCC.*GND.*must not/);
  assert.ok(
    on.some(s => s.phase === 'Power on' && /VCC should read 5\.00 V/.test(s.text)),
    on.map(s => s.text).join('\n'),
  );
  assert.equal(
    new Set(
      guide(d, cat)
        .steps.concat(on)
        .map(s => s.key),
    ).size,
    guide(d, cat).steps.length + on.length,
    'keys are unique',
  );
});
test('readings from a good board are called good', () => {
  assert.equal(solve(board('LED from 5 V 10 mA'), { '5V': 5.02, LEDNET: 2 }).healthy, true);
});
test('a backwards LED is found', () => {
  const r = solve(board('LED from 5 V 10 mA'), { '5V': 5, LEDNET: 5 });
  assert.ok(r.found[0].texts.includes('D1 is in backwards'), JSON.stringify(r.found.map(f => f.texts)));
  assert.ok(
    r.found[0].texts.some(t => /Bad joint at D1/.test(t)),
    'an open LED joint reads the same and is listed with it',
  );
});
test('no supply is found', () => {
  assert.match(solve(board('LED from 5 V 10 mA'), { '5V': 0, LEDNET: 0 }).found[0].texts.join(), /No supply on 5V/);
});
test('the answer always names the supply joints of the chips', () => {
  assert.deepEqual(solve(board('555 blinker 2 Hz'), { VCC: 5, OUT: 0 }).chips, [
    { ref: 'U1', pins: ['U1.1 (GND)', 'U1.8 (VCC)'] },
  ]);
});
test('every single fault on the divider and the blinker that changes a reading is in the answer', () => {
  for (const text of ['divider 9 to 3.3', '555 blinker 2 Hz']) {
    const doc = board(text),
      nets = doc.nets.map(n => n.name).filter(n => n !== 'GND'),
      bad = [];
    let tried = 0;
    for (const f of faults(doc, cat).filter(x => x.doc)) {
      const m = measure(f, nets),
        r = solve(doc, m);
      if (r.healthy) continue;
      tried++;
      if (!r.found.some(g => g.texts.includes(f.text)))
        bad.push(f.text + ' ' + JSON.stringify(m) + ' -> ' + JSON.stringify(r.found.map(g => g.texts)));
    }
    assert.ok(tried >= 4, text + ' tried ' + tried);
    assert.deepEqual(bad, [], text);
  }
});
