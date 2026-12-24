import assert from 'node:assert/strict';
import test from 'node:test';
import { probeOf } from '../src/core/probe.mjs';

const simNet = {
  nodes: { GND: 0, VCC: 1 },
  holes: { 'R1.1': 1, 'R1.2': 2, 'C1.1': 2, 'C1.2': 0, 'U1.3': 5 },
  items: [{ ref: 'R1', kind: 'res', index: 1 }],
  text: 'V 1 0 5\nR 1 2 1000',
};
const two = () => ({ pins: [{ n: 1 }, { n: 2 }] });

test('a net and a lone pin read against ground', () => {
  assert.deepEqual(probeOf(simNet, two, 'VCC'), { label: 'VCC', a: 1, b: null, index: null });
  assert.equal(probeOf(simNet, two, 'pin:U1.3').a, 5);
  assert.equal(probeOf(simNet, two, 'pin:U1.4'), null);
  assert.equal(probeOf(simNet, two, 'gone'), null);
});

test('a part reads across its two ends, with current where the simulator has it', () => {
  assert.deepEqual(probeOf(simNet, two, 'part:R1'), { label: 'R1 across', a: 1, b: 2, index: 1 });
  assert.deepEqual(probeOf(simNet, two, 'part:C1'), { label: 'C1 across', a: 2, b: 0, index: null });
  assert.equal(
    probeOf(simNet, () => ({ pins: [1, 2, 3] }), 'part:U9'),
    null,
  );
});
