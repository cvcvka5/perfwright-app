import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drc, lvs } from '../src/core/checks.mjs';
import { makeCatalog, netMap, withRoutes } from '../src/core/doc.mjs';
import { canReorder, isOrder, setPinout, usePinouts } from '../src/core/pinout.mjs';
import { extract, insertBlock } from '../src/core/group.mjs';
import { parseProject } from '../src/core/project.mjs';
import { route } from '../src/core/route.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { catalogFile } from './helpers.mjs';

const fresh = () => makeCatalog(structuredClone(catalogFile));
test('which parts can be changed', () => {
  const cat = fresh();
  for (const id of ['ssd1306-i2c-gnd-vcc', 'hc-sr501', 'soil-moisture', 'servo-sg90', 'bmp280'])
    assert.ok(canReorder(cat.get(id)), id);
  for (const id of ['ne555', 'arduino-nano', 'hdr-1x4', 'res-quarter', 'nrf24l01'])
    assert.ok(!canReorder(cat.get(id)), id);
  assert.ok(isOrder([2, 1, 3], 3));
  for (const bad of [[1, 1, 2], [1, 2], [0, 1, 2], ['1', 2, 3], null, [1, 2, 9]])
    assert.ok(!isOrder(bad, 3), String(bad));
});
test('nets follow the pin names, so GND stays on GND, and the simulator still finds the part', () => {
  const cat = fresh(),
    made = withBoard('SSD1306 OLED 0.96in I2C (GND VCC SCL SDA) with Arduino', cat).doc,
    id = 'ssd1306-i2c-gnd-vcc',
    oled = made.parts.find(p => p.id === id);
  const named = doc =>
    Object.fromEntries(cat.get(id).pins.map(pin => [pin.name, netMap(doc).get(`${oled.ref}.${pin.n}`)]));
  const before = named(made),
    next = setPinout(made, cat, id, [2, 1, 4, 3]);
  usePinouts(cat, next.pinouts);
  assert.deepEqual(
    cat.get(id).pins.map(p => [p.n, p.name]),
    [
      [1, 'VCC'],
      [2, 'GND'],
      [3, 'SDA'],
      [4, 'SCL'],
    ],
  );
  assert.deepEqual(named(next), { VCC: before.VCC, GND: before.GND, SDA: before.SDA, SCL: before.SCL });
  const routed = withRoutes(next, route(next, cat).routes);
  assert.ok(lvs(routed, cat).ok);
  assert.deepEqual(
    drc(routed, cat).filter(x => x.sev === 'error'),
    [],
  );
  assert.equal(simNetlist(routed, cat, {}, { mcu: true }).mcu.i2c.length, 1);
  // and back again
  const back = setPinout(next, cat, id, [1, 2, 3, 4]);
  usePinouts(cat, back.pinouts);
  assert.equal(back.pinouts, undefined);
  assert.deepEqual(named(back), before);
});
test('the order is kept in the project file, and nonsense is dropped', () => {
  const cat = fresh(),
    doc = { board: { cols: 20, rows: 14 }, parts: [], nets: [] };
  const read = pinouts => parseProject(JSON.stringify({ ...doc, pinouts }), cat).pinouts;
  assert.deepEqual(read({ 'hc-sr501': [3, 2, 1] }), { 'hc-sr501': [3, 2, 1] });
  for (const bad of [{ 'hc-sr501': [1, 1, 1] }, { nothing: [1, 2] }, { ne555: [2, 1, 3, 4, 5, 6, 7, 8] }, 'x', [1]])
    assert.equal(read(bad), undefined, JSON.stringify(bad));
});
test('one catalogue serves projects with different orders', () => {
  const cat = fresh(),
    first = () => cat.get('hc-sr501').pins[0].name;
  usePinouts(cat, { 'hc-sr501': [3, 2, 1] });
  assert.equal(first(), 'GND');
  usePinouts(cat, undefined);
  assert.equal(first(), 'VCC');
});

test('a block keeps its pin orders, and follows the board where the board has the part already', () => {
  const cat = fresh(),
    id = 'ssd1306-i2c-gnd-vcc',
    order = [2, 1, 4, 3];
  const plain = withBoard('SSD1306 OLED 0.96in I2C (GND VCC SCL SDA) with Arduino', cat).doc,
    oled = plain.parts.find(p => p.id === id).ref;
  const swapped = setPinout(plain, cat, id, order);
  const block = extract(swapped, cat, [oled]);
  assert.deepEqual(block.pinouts, { [id]: order });
  assert.equal(extract(swapped, cat, [plain.parts.find(p => p.id !== id).ref]).pinouts, undefined);
  const empty = { ...structuredClone(plain), parts: [], nets: [], routes: { traces: [], wires: [] } };
  assert.deepEqual(insertBlock(empty, cat, block, 1, 1).doc.pinouts, { [id]: order });
  const both = insertBlock(plain, cat, block, 1, 1);
  assert.equal(both.doc.pinouts, undefined);
  const gnd = both.doc.nets.find(net => net.pins.includes(`${oled}.1`));
  assert.ok(gnd.pins.includes(`${both.refs[0]}.1`), 'GND of the copy is on pin 1 again');
});
