import { allPins } from '../src/core/doc.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netMap } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { drc, lvs } from '../src/core/checks.mjs';
import { parseProject } from '../src/core/project.mjs';
import {
  importKicad,
  updateFromKicad,
  isUpdateOf,
  isKicad,
  readSexpr,
  mapPins,
  matchPart,
} from '../src/core/kicad.mjs';
// pin numbers and names below are those of the KiCad 7 symbol libraries
const comps = [
  ['U1', 'NE555P', 'Timer', 'NE555P'],
  ['R1', '1k', 'Device', 'R'],
  ['C1', '10u 16V', 'Device', 'C_Polarized'],
  ['D1', 'LED', 'Device', 'LED'],
  ['D2', '1N4007', 'Diode', '1N4007'],
  ['Q1', '2N3904', 'Transistor_BJT', '2N3904'],
  ['U2', 'LM7805_TO220', 'Regulator_Linear', 'LM7805_TO220'],
  ['A1', 'Arduino_Nano_v3.x', 'MCU_Module', 'Arduino_Nano_v3.x'],
  ['SW1', 'Start', 'Switch', 'SW_Push'],
  ['J1', 'Power', 'Connector_Generic', 'Conn_01x02'],
  ['U9', 'XC9572', 'CPLD', 'XC9572'],
  ['H1', 'MountingHole', 'Mechanical', 'MountingHole'],
];
const nets = {
  '+5V': 'U1.8.VCC U1.4.R R1.1. U2.3.VO A1.27.+5V',
  GND: 'U1.1.GND C1.2. D1.1.K U2.2.GND A1.29.GND A1.4.GND J1.2.Pin_2 Q1.1.E',
  '/osc/OUT': 'U1.3.Q D1.2.A A1.5.D2',
  'Net-(D2-K)': 'D2.1.K U2.1.VI',
  VIN: 'J1.1.Pin_1 D2.2.A',
  'Net-(U1-THR)': 'U1.6.THR U1.2.TR C1.1. R1.2.',
  BTN: 'SW1.1.1 A1.6.D3 Q1.2.B',
  LOAD: 'SW1.2.2 Q1.3.C',
  'unconnected-(A1-D4-Pad7)': 'A1.7.D4',
  X: 'U9.1.A R1.2.',
};
const file = `(export (version "E")
  (design (source "test.kicad_sch") (tool "Eeschema 7.0.11"))
  (components ${comps.map(([r, v, l, p]) => `(comp (ref "${r}") (value "${v}") (footprint "") (libsource (lib "${l}") (part "${p}") (description "a \\"quoted\\" word")))`).join('\n')})
  (nets ${Object.entries(nets)
    .map(
      ([n, x], i) =>
        `(net (code "${i + 1}") (name "${n}") ${x
          .split(' ')
          .map(q => {
            const [r, p, f] = q.split('.');
            return `(node (ref "${r}") (pin "${p}")${f ? ` (pinfunction "${f}")` : ''} (pintype "passive"))`;
          })
          .join(' ')})`,
    )
    .join('\n')}))`;

test('reads a KiCad netlist, places every known part and routes it', () => {
  assert.ok(isKicad(file));
  const r = importKicad(file, cat),
    id = ref => r.doc.parts.find(p => p.ref === ref)?.id;
  assert.deepEqual(['U1', 'R1', 'C1', 'D1', 'D2', 'Q1', 'U2', 'A1', 'SW1', 'J1'].map(id), [
    'ne555',
    'res-quarter',
    'cap-elec-16',
    'led-5mm',
    '1n4007',
    '2n3904',
    '7805',
    'arduino-nano',
    'tact-6x6',
    'hdr-1x2',
  ]);
  assert.deepEqual(
    r.skipped.map(s => s.ref),
    ['U9'],
  );
  assert.deepEqual(r.failed, []);
  assert.deepEqual(
    drc(r.doc, cat).filter(x => x.sev === 'error'),
    [],
  );
  assert.ok(lvs(r.doc, cat).ok);
  parseProject(JSON.stringify(r.doc), cat);
});
test('pins land on the right legs, by name where the numbering differs', () => {
  const { doc } = importKicad(file, cat),
    nm = netMap(doc),
    leg = (ref, name) => {
      const d = cat.get(doc.parts.find(p => p.ref === ref).id);
      return d.pins
        .filter(q => q.name === name)
        .map(q => nm.get(ref + '.' + q.n))
        .find(Boolean);
    };
  for (const [ref, name, net] of [
    ['D1', 'K', 'GND'],
    ['D1', 'A', 'OUT'],
    ['D2', 'K', 'D2-K'],
    ['D2', 'A', 'VIN'],
    ['C1', '+', 'U1-THR'],
    ['C1', '-', 'GND'],
    ['Q1', 'B', 'BTN'],
    ['Q1', 'C', 'LOAD'],
    ['Q1', 'E', 'GND'],
    ['U2', 'IN', 'D2-K'],
    ['U2', 'OUT', '+5V'],
    ['A1', '5V', '+5V'],
    ['A1', 'D2', 'OUT'],
    ['A1', 'D3', 'BTN'],
    ['U1', 'RESET', '+5V'],
    ['SW1', 'A1', 'BTN'],
    ['SW1', 'B1', 'LOAD'],
  ])
    assert.equal(leg(ref, name), net, ref + ' ' + name);
  assert.equal(
    doc.nets.find(n => n.name === 'GND').pins.filter(p => p.startsWith('A1.')).length,
    2,
    'both Nano grounds',
  );
});
test('a transistor whose legs are in another order is matched by letter', () => {
  const m = mapPins(cat.get('bc547'), [
    { pin: '1', fn: 'E' },
    { pin: '2', fn: 'B' },
    { pin: '3', fn: 'C' },
  ]);
  assert.deepEqual(
    [...m.values()].map(n => cat.get('bc547').pins.find(q => q.n === n).name),
    ['E', 'B', 'C'],
  );
});
test('damaged and hostile files are refused', () => {
  for (const bad of ['(export (version "E")', '(export)) (', '(kicad_sch (version 1))', '('.repeat(500), ''])
    assert.throws(() => importKicad(bad, cat));
  const evil = importKicad(file.replaceAll('10u 16V', '<img src=x>').replaceAll('VIN', '<b>'), cat);
  assert.ok(!/[<>]/.test(JSON.stringify(evil.doc)));
  assert.deepEqual(readSexpr('(a "x \\"y\\"" (b c))'), ['a', 'x "y"', ['b', 'c']]);
});

// a small design, so that one change at a time can be made to it
const design = (parts, nets) =>
  `(export (version "E") (components ${parts
    .map(([ref, value, sym]) => `(comp (ref "${ref}") (value "${value}") (libsource (lib "Device") (part "${sym}")))`)
    .join(' ')}) (nets ${nets
    .map(
      ([name, pins]) =>
        `(net (name "${name}") ${pins
          .split(' ')
          .map(p => `(node (ref "${p.split('.')[0]}") (pin "${p.split('.')[1]}"))`)
          .join(' ')})`,
    )
    .join(' ')}))`;
const lamp = [
  ['R1', '470', 'R'],
  ['D1', 'LED', 'LED'],
];
const first = design(lamp, [['SIG', 'R1.2 D1.2']]);
const at = (doc, ref) => {
  const p = doc.parts.find(q => q.ref === ref);
  return p && [p.id, p.x, p.y, p.rot];
};
// the board after its parts were moved by hand
const built = () => {
  const d = importKicad(first, cat).doc;
  Object.assign(
    d.parts.find(p => p.ref === 'R1'),
    { x: 3, y: 3, rot: 0 },
  );
  Object.assign(
    d.parts.find(p => p.ref === 'D1'),
    { x: 14, y: 12, rot: 0 },
  );
  return { ...d, routes: { traces: [], wires: [] } };
};

test('an unchanged netlist leaves the board as it was', () => {
  const old = built(),
    r = updateFromKicad(old, first, cat);
  assert.deepEqual(r.doc.parts, old.parts);
  assert.deepEqual([r.added, r.replaced, r.extra], [[], [], []]);
});

test('a changed netlist keeps placed parts, takes new values and places new parts clear of them', () => {
  const next = design(
    [['R1', '1k', 'R'], lamp[1], ['C1', '100n', 'C']],
    [
      ['SIG', 'R1.2 D1.2'],
      ['GND', 'D1.1 C1.1'],
    ],
  );
  const old = built(),
    r = updateFromKicad(old, next, cat);
  assert.deepEqual(at(r.doc, 'R1'), at(old, 'R1'));
  assert.deepEqual(at(r.doc, 'D1'), at(old, 'D1'));
  assert.equal(r.doc.parts.find(p => p.ref === 'R1').value, '1k');
  assert.deepEqual(r.added, ['C1']);
  assert.equal(r.doc.nets.length, 2);
  assert.deepEqual(
    drc(r.doc, cat).filter(x => x.sev === 'error'),
    [],
  );
});

test('a part that left the netlist stays, is named, and keeps its hand-made connection', () => {
  const old = built();
  old.parts.push({ ref: 'J1', id: 'hdr-1x2', x: 8, y: 18, rot: 0 });
  old.nets[0].pins.push('J1.1');
  const r = updateFromKicad(old, first, cat);
  assert.deepEqual(r.extra, ['J1']);
  assert.ok(r.doc.nets.find(n => n.pins.includes('R1.2')).pins.includes('J1.1'));
});

test('a part that changed its kind is placed again and named', () => {
  const next = design([lamp[0], ['D1', 'D', 'D']], [['SIG', 'R1.2 D1.2']]);
  const r = updateFromKicad(built(), next, cat);
  assert.deepEqual(r.replaced, ['D1']);
  assert.equal(at(r.doc, 'D1')[0], '1n4148');
});

test('hand-laid copper stays, and no new part is put on it', () => {
  const old = built(),
    cells = Array.from({ length: old.board.cols }, (_, x) => [x, 10]);
  old.routes = { traces: [{ net: '', cells, manual: true }], wires: [] };
  const r = updateFromKicad(old, design([...lamp, ['C1', '100n', 'C']], [['SIG', 'R1.2 D1.2']]), cat);
  assert.deepEqual(r.doc.routes.traces.filter(t => t.manual)[0].cells, cells);
  const c1 = allPins(r.doc, cat).filter(p => p.ref === 'C1');
  assert.ok(c1.length && c1.every(p => p.y !== 10));
});

test('a netlist counts as an update only when half of its parts are on the board', () => {
  assert.ok(isUpdateOf(built(), first, cat));
  assert.ok(!isUpdateOf(importKicad(first, cat).doc, design([['U7', 'NE555', 'NE555']], []), cat));
});

test('older KiCad names and other 74 families find their part', () => {
  const to = (part, value, highest) => matchPart({ part, value }, cat, highest)?.id;
  assert.equal(to('CONN_4X2', 'CONN_4X2', 8), 'hdr-2x4');
  assert.equal(to('CRYSTAL', '8MHz', 2), 'crystal-hc49');
  assert.equal(to('FUSE', 'FUSE', 2), 'fuse-5x20');
  assert.equal(to('DIODESCH', 'BAT46', 2), '1n5819');
  assert.equal(to('74LS245', '74LS245', 20), '74hc245');
  assert.match(matchPart({ part: '74LS245', value: '74LS245' }, cat, 20).note, /voltage/);
  assert.equal(to('74AHC1G14', '74AHC1G14', 5), undefined);
});

// the same design with KiCad's lasting part numbers, so a part can be followed through renumbering
const tagged = (parts, nets) =>
  design(
    parts.map(([ref, value, sym]) => [ref, value, sym]),
    nets,
  ).replace(/\(comp \(ref "(\w+)"\)/g, (all, ref) => `${all} (tstamps "id-${parts.find(p => p[0] === ref)[3]}")`);
const two = tagged(
  [
    ['R1', '470', 'R', 'a'],
    ['R2', '1k', 'R', 'b'],
  ],
  [['SIG', 'R1.2 R2.2']],
);

test('a renumbered part keeps its place', () => {
  const old = importKicad(two, cat).doc,
    swapped = tagged(
      [
        ['R7', '470', 'R', 'a'],
        ['R1', '1k', 'R', 'b'],
      ],
      [['SIG', 'R7.2 R1.2']],
    );
  const r = updateFromKicad(old, swapped, cat);
  assert.deepEqual(at(r.doc, 'R7'), at(old, 'R1'));
  assert.deepEqual(at(r.doc, 'R1'), at(old, 'R2'));
  assert.deepEqual(r.renamed.sort(), ['R1 is now R7', 'R2 is now R1']);
  assert.deepEqual([r.added, r.replaced, r.extra, r.dropped], [[], [], [], []]);
  assert.deepEqual(parseProject(JSON.stringify(r.doc), cat).parts, r.doc.parts);
});

test('a renumbered part keeps its place on the case', () => {
  const old = importKicad(two, cat).doc;
  old.enclosure = { box: '1590B', place: { R1: { face: 'top', x: 5, y: 0 } } };
  const swapped = tagged(
    [
      ['R7', '470', 'R', 'a'],
      ['R1', '1k', 'R', 'b'],
    ],
    [['SIG', 'R7.2 R1.2']],
  );
  assert.deepEqual(updateFromKicad(old, swapped, cat).doc.enclosure.place, { R7: { face: 'top', x: 5, y: 0 } });
});

test('a hand-added part gives up its reference to a netlist part and stays', () => {
  const old = importKicad(two, cat).doc;
  old.parts.push({ ref: 'R7', id: 'res-quarter', x: 2, y: 2, rot: 0 });
  const r = updateFromKicad(old, two.replace('"R1"', '"R7"').replace('R1") (pin', 'R7") (pin'), cat);
  assert.deepEqual(at(r.doc, 'R7'), at(old, 'R1'));
  assert.equal(new Set(r.doc.parts.map(p => p.ref)).size, 3);
  assert.equal(r.extra.length, 1);
});

test('connections the netlist no longer has are named', () => {
  const r = updateFromKicad(built(), design(lamp, []), cat);
  assert.deepEqual(r.dropped, ['R1.2 and D1.1']);
});
