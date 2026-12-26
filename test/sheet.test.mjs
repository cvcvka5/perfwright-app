// Editing the schematic: symbol positions, wires and labels. All of it edits the one document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPart, connect, netMap, newDoc, removePart, renameNet } from '../src/core/doc.mjs';
import { drc, erc, lvs } from '../src/core/checks.mjs';
import { autoPlace } from '../src/core/place.mjs';
import { route } from '../src/core/route.mjs';
import { parseProject } from '../src/core/project.mjs';
import { importKicad, updateFromKicad } from '../src/core/kicad.mjs';
import { readSchematic } from '../src/core/kicadsch.mjs';
import { schematic } from '../src/core/schematic.mjs';
import {
  slide,
  stubLabel,
  addFromSheet,
  autoDrawn,
  drawWire,
  eraseLabel,
  eraseWire,
  labelPin,
  moveSymbol,
  pruneSheet,
  sheetLayout,
  shownDrawing,
  tidySheet,
  turnSymbol,
} from '../src/core/sheet.mjs';
import { cat } from './helpers.mjs';
import * as s from './schematics.mjs';

const resistors = n => {
  let d = newDoc(40, 24);
  for (let i = 0; i < n; i++) d = addPart(d, cat, 'res-quarter', 3, 3 + 3 * i);
  return d;
};
const nets = d => d.nets.map(n => `${n.name}: ${[...n.pins].sort().join(' ')}`).sort();
const labels = d => Object.fromEntries(shownDrawing(d).labels);

test('a drawn wire joins two pins, and replaces their labels', () => {
  const d = drawWire(resistors(2), 'R1.2', 'R2.1');
  assert.deepEqual(nets(d), ['N1: R1.2 R2.1']);
  assert.deepEqual(shownDrawing(d).wires, [['R1.2', 'R2.1']]);
  assert.deepEqual(labels(d), {});
  // between pins that are on one net already it changes the drawing only
  const same = { ...resistors(2), nets: [{ name: 'A', pins: ['R1.1', 'R2.1'] }] };
  same.routes = { traces: [], wires: [{ net: 'A', a: [1, 1], b: [2, 2] }] };
  const wired = drawWire(same, 'R1.1', 'R2.1');
  assert.deepEqual([wired.nets, wired.routes], [same.nets, same.routes]);
});

test('a wire keeps the name that says something', () => {
  let d = labelPin(resistors(3), 'R3.1', 'GND');
  d = drawWire(d, 'R1.1', 'R2.1');
  d = drawWire(d, 'R2.1', 'R3.1');
  assert.deepEqual(nets(d), ['GND: R1.1 R2.1 R3.1']);
});

test('equal labels are one net, and a label moves its whole wire to that net', () => {
  let d = labelPin(resistors(3), 'R1.1', 'OUT');
  d = labelPin(d, 'R2.1', 'OUT');
  assert.deepEqual(nets(d), ['OUT: R1.1 R2.1']);
  d = drawWire(d, 'R2.1', 'R3.1');
  d = labelPin(d, 'R3.1', 'IN');
  assert.deepEqual(nets(d), ['IN: R2.1 R3.1', 'OUT: R1.1']);
  assert.equal(labelPin(d, 'R1.1', ' <> '), d);
});

test('deleting a wire disconnects what it joined, unless a label keeps both ends', () => {
  let d = drawWire(drawWire(resistors(3), 'R1.1', 'R2.1'), 'R2.1', 'R3.1');
  d = eraseWire(d, 0);
  assert.deepEqual(nets(d), ['N1: R2.1 R3.1']);
  d = eraseWire(d, 0);
  assert.deepEqual(nets(d), []);
  // a loop: the other way round still joins them
  d = drawWire(drawWire(drawWire(resistors(3), 'R1.1', 'R2.1'), 'R2.1', 'R3.1'), 'R3.1', 'R1.1');
  assert.deepEqual(nets(eraseWire(d, 0)), ['N1: R1.1 R2.1 R3.1']);
  // both ends labelled
  d = labelPin(labelPin(resistors(2), 'R1.1', 'VCC'), 'R2.1', 'VCC');
  d = eraseWire(drawWire(d, 'R1.1', 'R2.1'), 0);
  assert.deepEqual(nets(d), ['VCC: R1.1 R2.1']);
});

test('deleting a label takes its wire off the net', () => {
  let d = labelPin(labelPin(resistors(3), 'R1.1', 'A'), 'R2.1', 'A');
  d = drawWire(d, 'R2.1', 'R3.1');
  assert.deepEqual(nets(eraseLabel(d, 'R2.1')), ['A: R1.1', 'N1: R2.1 R3.1']);
  assert.deepEqual(nets(eraseLabel(d, 'R1.1')), ['A: R2.1 R3.1']);
  // the only name of a wired net goes, the wire stays
  const only = eraseLabel(drawWire(labelPin(resistors(2), 'R1.1', 'A'), 'R1.1', 'R2.1'), 'R1.1');
  assert.deepEqual(nets(only), ['N1: R1.1 R2.1']);
});

test('without a stored drawing every pin is where the automatic drawing has it', () => {
  const d = resistors(5),
    auto = sheetLayout(d, cat, { columns: 4 });
  assert.equal(auto.size, 5);
  assert.ok(auto.get('R5').y > auto.get('R1').y);
  assert.equal(d.sheet, undefined);
});

test('moving or turning a symbol keeps every symbol where it was seen', () => {
  const d = resistors(3),
    before = sheetLayout(d, cat, { columns: 2 });
  const moved = moveSymbol(d, cat, 'R2', 503, 207, { columns: 2 });
  assert.deepEqual(moved.sheet.symbols.R2, [500, 210, 0]);
  assert.deepEqual(moved.sheet.symbols.R3, [before.get('R3').x, before.get('R3').y, 0]);
  assert.equal(turnSymbol(moved, cat, 'R2').sheet.symbols.R2[2], 1);
  assert.deepEqual(moveSymbol(d, cat, 'R1', -500, -500).sheet.symbols.R1, [60, 40, 0]);
  assert.equal(tidySheet(moved).sheet, undefined);
  // a part added later goes below what was arranged
  const later = sheetLayout(addPart(moved, cat, 'res-quarter', 20, 3), cat);
  assert.ok(later.get('R4').y > 210);
});

test('the drawing forgets what is gone', () => {
  let d = drawWire(labelPin(resistors(3), 'R1.1', 'A'), 'R1.1', 'R2.1');
  d = moveSymbol(d, cat, 'R1', 300, 300);
  d = pruneSheet(removePart(d, 'R1'));
  assert.deepEqual(Object.keys(d.sheet.symbols), ['R2', 'R3']);
  assert.equal(d.sheet.wires, undefined);
  assert.equal(d.sheet.labels, undefined);
  const plain = resistors(1);
  assert.equal(pruneSheet(plain), plain);
});

test('the drawing is saved in the project and checked when it is read', () => {
  let d = drawWire(labelPin(resistors(2), 'R1.1', 'A'), 'R1.1', 'R2.1');
  d = moveSymbol(d, cat, 'R1', 300, 300);
  assert.deepEqual(parseProject(JSON.stringify(d), cat).sheet, d.sheet);
  assert.equal(parseProject(JSON.stringify(resistors(1)), cat).sheet, undefined);
  for (const sheet of [
    7,
    { symbols: { R1: [1, 2] } },
    { symbols: { R1: [1, 2, 9] } },
    { symbols: { R1: ['<', 2, 0] } },
    { wires: [['R1.1']] },
    { wires: [['R1.1', 'x"y']] },
    { labels: ['<img>'] },
  ])
    assert.throws(() => parseProject(JSON.stringify({ ...d, sheet }), cat), /Not a valid Perfwright project/);
});

test('the drawing shows wires, moved symbols and the marked net', () => {
  let d = drawWire(resistors(3), 'R1.2', 'R2.1');
  d = labelPin(d, 'R3.1', 'OUT');
  const out = schematic(d, cat, { mark: { net: 'N1' } });
  assert.equal(out.match(/data-wire="/g).length, 1);
  assert.equal(out.match(/data-ref="/g).length, 3);
  assert.match(out, /data-label="R3\.1"/);
  assert.doesNotMatch(out, /data-label="R1\.2"/);
  assert.match(out, /data-wire="0" data-net="N1" data-marked/);
  assert.doesNotMatch(out, /tabindex/);
  assert.match(schematic(d, cat, { edit: true }), /data-pin-of="R1\.1" tabindex="0"/);
  assert.match(schematic(moveSymbol(d, cat, 'R1', 900, 700), cat), /translate\(900 700\)/);
});

test('a part added from the sheet gets a free place on the board and joins nothing', () => {
  let d = newDoc(8, 8);
  for (let i = 0; i < 6; i++) d = addFromSheet(d, cat, 'res-quarter', 100 + 100 * i, 100).doc;
  assert.equal(d.parts.length, 6);
  assert.deepEqual(d.nets, []);
  assert.deepEqual(
    drc(d, cat).filter(x => x.sev === 'error'),
    [],
  );
  assert.deepEqual(d.sheet.symbols.R6, [600, 100, 0]);
});

test('a 555 blinker drawn from an empty sheet is placed, routed and passes the checks', () => {
  let d = newDoc(40, 24),
    x = 0;
  const add = (id, value) => {
    const made = addFromSheet(d, cat, id, 150 + 250 * (x % 4), 100 + 250 * Math.floor(x++ / 4));
    d = made.doc;
    if (value) d.parts.find(p => p.ref === made.ref).value = value;
    return made.ref;
  };
  const u = add('ne555'),
    r1 = add('res-quarter', '1k'),
    r2 = add('res-quarter', '33k'),
    c1 = add('cap-elec-16', '10u'),
    c2 = add('cap-disc', '10n'),
    r3 = add('res-quarter', '470'),
    led = add('led-5mm'),
    j = add('hdr-1x2'),
    c3 = add('cap-disc', '100n');
  for (const [name, ...pins] of [
    ['VCC', `${u}.8`, `${u}.4`, `${r1}.1`, `${j}.1`, `${c3}.1`],
    ['GND', `${u}.1`, `${c1}.2`, `${c2}.2`, `${led}.2`, `${j}.2`, `${c3}.2`],
  ])
    for (const pin of pins) d = labelPin(d, pin, name);
  for (const [a, b] of [
    [`${u}.7`, `${r1}.2`],
    [`${r1}.2`, `${r2}.1`],
    [`${u}.6`, `${u}.2`],
    [`${u}.2`, `${r2}.2`],
    [`${r2}.2`, `${c1}.1`],
    [`${u}.5`, `${c2}.1`],
    [`${u}.3`, `${r3}.1`],
    [`${r3}.2`, `${led}.1`],
  ])
    d = drawWire(d, a, b);
  assert.equal(d.nets.length, 7);
  d = autoPlace(d, cat);
  const r = route(d, cat);
  d = { ...d, routes: r.routes };
  assert.deepEqual(r.failed, []);
  assert.ok(lvs(d, cat).ok);
  assert.deepEqual(
    [...drc(d, cat), ...erc(d, cat)].filter(f => f.sev === 'error'),
    [],
  );
});

test('an update from KiCad keeps the drawing with the part when it is renumbered', () => {
  const read = readSchematic(s.named());
  let d = importKicad(read, cat).doc;
  d = moveSymbol(d, cat, 'R1', 700, 500);
  const renumbered = {
    comps: read.comps.map(c => (c.ref === 'R1' ? { ...c, ref: 'R9' } : c)),
    nets: read.nets.map(n => ({ ...n, nodes: n.nodes.map(x => (x.ref === 'R1' ? { ...x, ref: 'R9' } : x)) })),
  };
  const out = updateFromKicad(d, renumbered, cat).doc;
  assert.deepEqual(out.sheet.symbols.R9, [700, 500, 0]);
  assert.equal(netMap(out).get('R9.1'), 'SIG');
});

test('wires go round symbols and do not run along the wires of another net', () => {
  let d = resistors(3);
  d = moveSymbol(d, cat, 'R1', 200, 100);
  d = moveSymbol(d, cat, 'R2', 400, 100);
  d = moveSymbol(d, cat, 'R3', 600, 100);
  // R1.2 to R3.1: R2 lies in the way
  const out = schematic(drawWire(d, 'R1.2', 'R3.1'), cat),
    points = /data-wire="0"[^>]*><polyline points="([^"]+)"/
      .exec(out)[1]
      .split(' ')
      .map(p => p.split(',').map(Number));
  assert.deepEqual(points[0], [240, 100]);
  assert.deepEqual(points.at(-1), [560, 100]);
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    assert.ok(ax === bx || ay === by, 'straight pieces only');
    assert.ok(
      !(Math.min(ax, bx) < 440 && Math.max(ax, bx) > 360 && Math.min(ay, by) <= 100 && Math.max(ay, by) >= 100),
      `${points}`,
    );
  }
});

test('a file that wires a pin the part does not have is still drawn', () => {
  const d = { ...resistors(2), nets: [{ name: 'A', pins: ['R1.9', 'R2.1'] }], sheet: { wires: [['R1.9', 'R2.1']] } };
  assert.doesNotMatch(schematic(d, cat), /data-wire|NaN|undefined/);
});

test('an untouched drawing wires signal nets and names supply and ground', () => {
  let d = addPart(newDoc(), cat, 'res-quarter', 3, 3);
  d = addPart(d, cat, 'res-quarter', 12, 3);
  d = connect(d, 'R1.2', 'R2.1');
  d = renameNet(connect(d, 'R1.1', 'R2.2'), 'N2', '5V');
  const drawn = autoDrawn(d);
  assert.deepEqual(drawn.sheet, { hand: true, wires: [['R1.2', 'R2.1']] });
  assert.equal(autoDrawn(drawn), drawn);
  assert.match(schematic(d, cat), /data-wire="0"/);
  assert.equal([...schematic(d, cat).matchAll(/data-label=/g)].length, 2);
  // a wire taken away stays away
  const bare = eraseWire(drawn, 0);
  assert.equal(autoDrawn(bare), bare);
  assert.doesNotMatch(schematic(bare, cat), /data-wire=/);
});

test('a ground symbol at a side pin hangs clear of the pin below', () => {
  let d = addPart(newDoc(), cat, 'ne555', 5, 5);
  d = addPart(d, cat, 'res-quarter', 15, 5);
  d = renameNet(connect(d, 'U1.1', 'R1.1'), 'N1', 'GND');
  const out = schematic(d, cat),
    at = /data-pin-of="U1\.1"[^>]*cx="(\d+)"/.exec(out)[1];
  assert.match(out, new RegExp(`M${at} \\d+h-14v6`));
});

test('wires stay on the sheet', () => {
  let d = addPart(newDoc(44, 30), cat, 'rpi-pico', 3, 3);
  d = addPart(d, cat, 'res-quarter', 25, 3);
  d = addPart(d, cat, 'res-quarter', 25, 8);
  d = connect(connect(d, 'M1.6', 'R1.1'), 'M1.7', 'R2.1');
  const points = [...schematic(d, cat).matchAll(/polyline points="([^"]*)"/g)].flatMap(m =>
    m[1].split(' ').map(p => p.split(',').map(Number)),
  );
  assert.ok(points.length && points.every(([x, y]) => x > 0 && y > 0), JSON.stringify(points));
});

test('a schematic wire keeps the corners it was given, and a free wire carries a name', () => {
  let d = addPart(addPart(newDoc(30, 20), cat, 'res-quarter', 2, 2), cat, 'res-quarter', 2, 8);
  d = drawWire(d, 'R1.1', 'R2.1', [[100, 400]]);
  assert.deepEqual(parseProject(JSON.stringify(d), cat).sheet.wires, [['R1.1', 'R2.1', [[100, 400]]]]);
  d = stubLabel(d, 'R1.2', [[500, 500]], 'SIG');
  assert.deepEqual(d.sheet.stubs['R1.2'], [[500, 500]]);
  assert.ok(schematic(d, cat).includes('data-free="SIG"'));
  assert.deepEqual(parseProject(JSON.stringify(d), cat).sheet.stubs, d.sheet.stubs);
});
test('a pull moves one straight piece of a wire sideways', () => {
  assert.deepEqual(
    slide(
      [
        [0, 0],
        [100, 0],
        [100, 100],
      ],
      [100, 50],
      [160, 50],
    ),
    [
      [0, 0],
      [160, 0],
      [160, 100],
      [100, 100],
    ],
  );
});
