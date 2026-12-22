import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netMap } from '../src/core/doc.mjs';
import { cat } from './helpers.mjs';
import { drc, lvs } from '../src/core/checks.mjs';
import { parseProject } from '../src/core/project.mjs';
import { importKicad, isKicad, readSexpr, mapPins } from '../src/core/kicad.mjs';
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
