// Parts that are mounted on the case: their pads, leads, checks, routing, drawing and build steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, allPins, bodyRect, connect, netMap, newDoc, pinHoles, removePart } from '../src/core/doc.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { cutList, cutSheet, leadList } from '../src/core/cutlist.mjs';
import { svg } from '../src/core/draw.mjs';
import { exportBom, exportWires } from '../src/core/exports.mjs';
import { extract, insertBlock, moveGroup } from '../src/core/group.mjs';
import { guide, marksOf } from '../src/core/guide.mjs';
import { guidebook } from '../src/core/guidebook.mjs';
import { dropLead, moveLead, toBoard, jumperTo, toCase, withNewLeads } from '../src/core/leads.mjs';
import { autoPlace, fitBoard } from '../src/core/place.mjs';
import { parseProject } from '../src/core/project.mjs';
import { route } from '../src/core/route.mjs';
import { toStrip } from '../src/core/strip.mjs';
import { cat, load } from './helpers.mjs';

const CASE = ['R1', 'R2', 'R3', 'J1', 'J2', 'SW1'];
const codes = list => list.filter(i => i.sev === 'error').map(i => i.code);

// three pots, two jacks and a switch on the case, three resistors on the board
function pedal(strip = false) {
  let d = newDoc(30, 20);
  if (strip) {
    d.board.strip = true;
    d.routes.cuts = [];
  }
  for (const [i, id] of [
    'pot-panel',
    'pot-panel',
    'pot-panel',
    'dc-jack-panel',
    'dc-jack-panel',
    'toggle-spdt',
  ].entries())
    d = addPart(d, cat, id, 2 + i * 4, 2, 0, id === 'pot-panel' ? '100k' : undefined);
  // the pots take the references of resistors, so the loose resistors follow them
  for (let i = 0; i < 3; i++) d = addPart(d, cat, 'res-quarter', 2, 8 + i * 3, 0, '10k');
  d.nets = [
    { name: 'VCC', pins: ['J1.1', 'SW1.2'] },
    { name: 'GND', pins: ['J1.2', 'J2.2', 'R1.1', 'R2.1', 'R3.1'] },
    { name: 'SIG', pins: ['SW1.1', 'R4.1'] },
    { name: 'A', pins: ['R4.2', 'R1.3'] },
    { name: 'B', pins: ['R1.2', 'R5.1'] },
    { name: 'C', pins: ['R5.2', 'R2.3', 'R2.2'] },
    { name: 'D', pins: ['R3.2', 'R6.1'] },
    { name: 'OUT', pins: ['R6.2', 'R3.3', 'J2.1'] },
  ];
  return d;
}
const onCase = d => CASE.reduce((doc, ref) => toCase(doc, cat, ref), d);
const built = strip => {
  const d = autoPlace(onCase(pedal(strip)), cat, { seed: 3 });
  const r = route(d, cat);
  return { doc: { ...d, routes: r.routes }, failed: r.failed };
};
const boards = { perfboard: built(false), stripboard: built(true) };

test('a part on the case takes no holes, only the pads of its leads', () => {
  const d = onCase(pedal()),
    pot = d.parts.find(p => p.ref === 'R1');
  assert.equal(pot.onCase, true);
  assert.deepEqual(Object.keys(pot.leads), ['1', '2', '3']);
  const holes = pinHoles(pot, cat);
  assert.deepEqual(
    holes.map(h => [h.id, h.x, h.y]),
    holes.map(h => [h.id, ...pot.leads[h.pin]]),
  );
  // a pin without a lead has no hole at all
  assert.equal(
    pinHoles(
      dropLead(d, 'R1', 2).parts.find(p => p.ref === 'R1'),
      cat,
    ).length,
    2,
  );
  const all = allPins(d, cat).map(p => `${p.x},${p.y}`);
  assert.equal(new Set(all).size, all.length, 'every pad and pin has its own hole');
});

test('moving a part to the case pads only the connected pins, and a pin gets its pad when connected', () => {
  const lonely = toCase(addPart(newDoc(), cat, 'toggle-spdt', 5, 5), cat, 'SW1');
  assert.deepEqual(lonely.parts[0].leads, {});
  const joined = withNewLeads(lonely, connect(addPart(lonely, cat, 'res-quarter', 9, 9), 'SW1.2', 'R1.1'), cat);
  assert.deepEqual(Object.keys(joined.parts[0].leads), ['2']);
  const d = onCase(pedal());
  assert.deepEqual(Object.keys(d.parts.find(p => p.ref === 'SW1').leads), ['1', '2']);
});

for (const [name, { doc, failed }] of Object.entries(boards)) {
  test(`${name}: three pots, two jacks and a switch pass the checks and match the nets`, () => {
    assert.deepEqual(failed, []);
    assert.deepEqual(codes(drc(doc, cat)), []);
    assert.equal(lvs(doc, cat).ok, true);
    assert.equal(doc.parts.filter(p => p.onCase).length, 6);
  });

  test(`${name}: the simulator treats them as before`, () => {
    const { net } = load(doc);
    assert.ok(net.text.length > 0);
    assert.equal(net.text, load(pedal()).net.text);
  });

  test(`${name}: every lead is listed, on the cut sheet and in the printed guide`, () => {
    const leads = leadList(doc, cat);
    const pads = doc.parts.reduce((n, p) => n + Object.keys(p.leads || {}).length, 0);
    assert.equal(leads.length, pads);
    assert.ok(leads.length >= 13);
    for (const lead of leads) assert.ok(lead.length === 100 && lead.cut === 106 && lead.colour.name, lead.label);
    assert.equal(cutList(doc, cat).leads.length, leads.length);
    const sheet = cutSheet(doc, 'pedal', cat);
    for (const lead of leads)
      assert.ok(sheet.includes(lead.label + ' ') || sheet.includes(lead.label + '<'), lead.label);
    const { steps } = guide(doc, cat);
    assert.equal(steps.filter(s => s.phase === 'Flying leads').length, leads.length);
    assert.equal(steps.filter(s => s.phase === 'Case parts').length, 6);
    assert.ok(!steps.some(s => /^Insert (R1|J1|SW1) /.test(s.text)));
    for (const step of steps) assert.ok(marksOf(step, doc, cat).points, step.key);
    const page = guidebook(doc, cat, steps, 'pedal');
    assert.match(page, /<h2>Wiring<\/h2>/);
    for (const lead of leads) assert.ok(page.includes(`<td>${lead.label}</td>`), lead.label);
  });
}

test('a connected pin without a lead is reported, and so is a pad under another part', () => {
  const { doc } = boards.perfboard;
  const cut = dropLead(doc, 'R1', 2);
  const missing = drc(cut, cat).find(i => i.code === 'missing-lead');
  assert.equal(missing.sev, 'error');
  assert.match(missing.msg, /R1\.2/);
  assert.equal(lvs(cut, cat).ok, false);
  const under = structuredClone(doc),
    body = bodyRect(
      under.parts.find(p => p.ref === 'R4'),
      cat,
    );
  under.parts.find(p => p.ref === 'R1').leads[1] = [
    Math.round((body.x0 + body.x1) / 2),
    Math.round((body.y0 + body.y1) / 2),
  ];
  assert.ok(codes(drc(under, cat)).includes('pad-under-part'));
});

test('the electrical checks still see a case part that has lost a lead', () => {
  let d = addPart(addPart(newDoc(), cat, 'led-5mm', 4, 4), cat, 'battery-9v', 10, 4);
  d.nets = [
    { name: 'VCC', pins: ['D1.1', 'J1.1'] },
    { name: 'GND', pins: ['D1.2', 'J1.2'] },
  ];
  const before = erc(d, cat).map(i => i.code);
  assert.ok(before.includes('led-without-resistor'));
  d = dropLead(toCase(d, cat, 'J1'), 'J1', 1);
  assert.deepEqual(
    erc(d, cat).map(i => i.code),
    before,
  );
});

test('pads can be moved to a free hole and to nowhere else', () => {
  const d = onCase(pedal()),
    moved = moveLead(d, cat, 'R1', 1, 20, 15);
  assert.deepEqual(moved.doc.parts.find(p => p.ref === 'R1').leads[1], [20, 15]);
  assert.match(moveLead(d, cat, 'R1', 1, 2, 8).error, /used/);
  assert.match(moveLead(d, cat, 'R1', 1, 40, 2).error, /board/);
});

test('a new connection to a case part gets a pad, a removed lead stays away', () => {
  const d = dropLead(onCase(pedal()), 'R1', 2),
    next = structuredClone(d);
  next.nets.push({ name: 'N1', pins: ['SW1.3', 'R4.1'] });
  const wired = withNewLeads(d, next, cat);
  assert.ok(wired.parts.find(p => p.ref === 'SW1').leads[3]);
  assert.equal(wired.parts.find(p => p.ref === 'R1').leads[2], undefined);
});

test('a part can come back to the board', () => {
  const d = onCase(pedal()),
    back = toBoard(d, cat, 'R1').doc,
    pot = back.parts.find(p => p.ref === 'R1');
  assert.equal(pot.onCase, undefined);
  assert.equal(pot.leads, undefined);
  assert.equal(pinHoles(pot, cat).length, 3);
  assert.ok(!codes(drc(back, cat)).some(c => ['shared-hole', 'body-overlap', 'pin-off-board'].includes(c)));
});

test('a project keeps its case parts, and an old file is read as before', () => {
  const d = onCase(pedal());
  d.parts[0].lead = 250;
  assert.deepEqual(parseProject(JSON.stringify(d), cat).parts, d.parts);
  const old = pedal();
  assert.deepEqual(parseProject(JSON.stringify(old), cat).parts, old.parts);
  const bad = change => {
    const x = structuredClone(d);
    change(x.parts[0]);
    return () => parseProject(JSON.stringify(x), cat);
  };
  assert.throws(
    bad(p => (p.leads = { 9: [1, 1] })),
    /lead/,
  );
  assert.throws(
    bad(p => (p.leads = { 1: [1, -4] })),
    /hole/,
  );
  assert.throws(
    bad(p => (p.lead = 5)),
    /lead length/,
  );
});

test('deleting a part takes its leads and pads with it', () => {
  const { doc } = boards.perfboard,
    less = removePart(doc, 'R1');
  assert.ok(!allPins(less, cat).some(p => p.ref === 'R1'));
  assert.ok(!leadList(less, cat).some(l => l.ref === 'R1'));
});

test('Auto-place leaves a kept case part and its pads where they are', () => {
  const d = onCase(pedal());
  const pot = d.parts.find(p => p.ref === 'R1');
  pot.fixed = true;
  const placed = autoPlace(d, cat, { seed: 2 });
  assert.deepEqual(placed.parts.find(p => p.ref === 'R1').leads, pot.leads);
  assert.deepEqual(
    placed.parts.map(p => p.ref),
    d.parts.map(p => p.ref),
  );
  assert.deepEqual(placed.nets, d.nets);
});

test('the smallest board and the change to stripboard work with case parts', () => {
  const d = onCase(pedal());
  assert.ok(fitBoard(d, cat, [[30, 20]]).some(r => r.fits));
  const strip = toStrip(d, true, cat, { autoPlace, route });
  assert.deepEqual(strip.failed, []);
});

test('moving and copying a group takes the pads along', () => {
  const d = onCase(pedal()),
    refs = d.parts.map(p => p.ref),
    pad = d.parts[0].leads[1];
  const moved = moveGroup({ ...d, board: { ...d.board, cols: 40 } }, cat, refs, 1, 0);
  assert.deepEqual(moved.parts[0].leads[1], [pad[0] + 1, pad[1]]);
  const block = extract(d, cat, ['R1']);
  const [x, y] = block.parts[0].leads[1];
  assert.ok(x >= 0 && y >= 0 && x < block.board.cols && y < block.board.rows);
  const copy = insertBlock(d, cat, block, 20, 14);
  const added = copy.doc.parts.at(-1);
  assert.equal(added.onCase, true);
  assert.deepEqual(
    codes(drc(copy.doc, cat)).filter(c => c === 'shared-hole'),
    [],
  );
});

test('the drawing has a wiring view below the board with every lug and wire length', () => {
  const { doc } = boards.perfboard,
    plain = svg(doc, cat),
    wired = svg(doc, cat, { tray: true });
  const height = text => +/viewBox="0 0 \d+ (\d+(?:\.\d+)?)"/.exec(text)[1];
  assert.ok(height(wired) > height(plain));
  for (const lead of leadList(doc, cat)) assert.ok(wired.includes(`data-pin="${lead.ref}.${lead.pin}"`));
  assert.ok(wired.includes('100 mm'));
  for (const ref of CASE) assert.ok(wired.includes(`data-ref="${ref}"`));
});

test('the exports list the leads', () => {
  const { doc } = boards.perfboard,
    rows = exportWires(doc, cat).split('\n');
  assert.equal(rows.length, 1 + doc.routes.wires.length + leadList(doc, cat).length);
  assert.match(exportBom(doc, cat), /Hook-up wire/);
  assert.doesNotMatch(exportBom(pedal(), cat), /Hook-up wire/);
});

test('a jumper can run from an off-board pin to a hole, or to the pin of a part on the board', () => {
  let d = addPart(newDoc(30, 20), cat, 'tact-6x6', 3, 3);
  d = addPart(d, cat, 'res-quarter', 14, 6);
  d = toCase(d, cat, 'SW1');
  // a free hole takes the lead itself
  const free = jumperTo(d, cat, 'SW1.1', 20, 10).doc;
  assert.deepEqual(free.parts[0].leads[1], [20, 10]);
  // a pin on the board: the two are one net, joined by a lead and a jumper
  const r1 = pinHoles(d.parts[1], cat)[0],
    joined = jumperTo(d, cat, 'SW1.2', r1.x, r1.y).doc,
    pad = joined.parts[0].leads[2];
  assert.equal(netMap(joined).get('SW1.2'), netMap(joined).get('R1.1'));
  assert.ok(
    joined.routes.wires.some(w => String(w.a) === String(pad) && String(w.b) === `${r1.x},${r1.y}` && w.manual),
  );
  assert.equal(netMap(joined).get('R1.1'), joined.routes.wires[0].net);
  assert.match(jumperTo(d, cat, 'SW1.1', -1, 4).error, /outside/);
});
