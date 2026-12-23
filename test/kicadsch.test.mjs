// The KiCad schematic reader, on small schematics written for these tests. KiCad 7 reads them the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netMap } from '../src/core/doc.mjs';
import { isOldSchematic, isSchematic, readSchematic } from '../src/core/kicadsch.mjs';
import { importKicad, isUpdateOf, updateFromKicad } from '../src/core/kicad.mjs';
import { cat } from './helpers.mjs';
import * as s from './schematics.mjs';

// the nets as "R1.1 R2.2", with the name when there are two or more pins
const joined = read =>
  read.nets
    .filter(n => n.nodes.length > 1)
    .map(n => [
      n.name,
      n.nodes
        .map(x => `${x.ref}.${x.pin}`)
        .sort()
        .join(' '),
    ])
    .sort((a, b) => (a[1] < b[1] ? -1 : 1));
const pinsOnly = read => joined(read).map(n => n[1]);

test('knows a schematic from a netlist, a project and an old schematic', () => {
  assert.ok(isSchematic('(kicad_sch (version 20230121))'));
  assert.ok(!isSchematic('(export (version "E"))'));
  assert.ok(isOldSchematic('EESchema Schematic File Version 4'));
});

test('wires join at their ends, and in the middle only with a junction or a label', () => {
  const plain = readSchematic(s.crossing(false));
  assert.deepEqual(pinsOnly(plain), ['R1.1 R2.1']);
  const dotted = readSchematic(s.crossing(true));
  assert.deepEqual(pinsOnly(dotted), ['R1.1 R2.1 R3.1']);
});

test('labels and power symbols join what is not wired, a power flag and no-connects do not', () => {
  assert.deepEqual(joined(readSchematic(s.named())), [
    ['/SIG', 'R1.1 R2.1'],
    ['GND', 'R1.2 R2.2'],
    ['VCC', 'R3.1 R4.1'],
  ]);
});

test('every pin is listed, with the names and values a netlist would give', () => {
  const read = readSchematic(s.named()),
    r1 = read.comps.find(c => c.ref === 'R1');
  assert.deepEqual([r1.value, r1.lib, r1.part], ['1k', 'Device', 'R']);
  assert.equal(r1.uid, '/' + s.uuid('R1'));
  assert.equal(read.nets.flatMap(n => n.nodes).length, 8);
  assert.ok(read.nets.some(n => n.name === 'unconnected-(R3-Pad2)'));
});

test('a symbol turned and mirrored has its pins where KiCad draws them', () => {
  // each of the twelve symbols has its three pins on three labels of its own
  const read = readSchematic(s.turnedSymbols());
  const net = new Map(read.nets.flatMap(n => n.nodes.map(x => [`${x.ref}.${x.pin}`, n.name])));
  for (let i = 1; i <= 12; i++) for (const pin of [1, 2, 3]) assert.equal(net.get(`U${i}.${pin}`), `/U${i}_${pin}`);
});

test('units of one symbol are one part, and a hidden supply pin is on its supply', () => {
  const read = readSchematic(s.units());
  assert.equal(read.comps.filter(c => c.ref === 'U1').length, 1);
  assert.deepEqual(joined(read), [
    ['/A', 'R1.1 U1.1'],
    ['/B', 'R2.1 U1.3'],
    ['VCC', 'R3.1 U1.5'],
  ]);
});

test('sheets: sheet pins, a sheet used twice and global names', () => {
  const read = readSchematic(s.sheets());
  assert.deepEqual(joined(read), [
    ['/IN_A', 'R1.1 R11.1'],
    ['BUSY', 'R11.2 R21.2'],
    ['/IN_B', 'R2.1 R21.1'],
  ]);
  // the id of a part in a sheet carries the sheet, as in a netlist
  assert.equal(read.comps.find(c => c.ref === 'R21').uid, `/${s.uuid('sheet-b')}/${s.uuid('R11')}`);
});

test('a bus carries its wires into a sheet one by one, also under another name', () => {
  for (const outside of ['D', 'PORT']) {
    const read = readSchematic(s.busSheet(outside));
    assert.deepEqual(pinsOnly(read), ['R1.1 R11.1', 'R11.2 R2.1'], outside);
  }
  assert.throws(() => readSchematic(s.busSheet('PORT', 3)), /bus at the sheet pin .D\[0\.\.1\]. of .Child./);
});

test('a missing sheet, a circle of sheets and two projects are refused by name', () => {
  const files = s.sheets();
  files.delete('child.kicad_sch');
  assert.throws(() => readSchematic(files), /sheet .A. is in the file child\.kicad_sch/);
  assert.throws(() => readSchematic(files.get('main.kicad_sch')), /child\.kicad_sch/);
  assert.throws(() => readSchematic(s.circle()), /circle|contains itself/);
  const two = new Map([
    ['one.kicad_sch', s.named()],
    ['two.kicad_sch', s.units()],
  ]);
  assert.throws(() => readSchematic(two), /separate schematics: one\.kicad_sch, two\.kicad_sch/);
});

test('broken files give a plain message', () => {
  const good = s.named();
  for (const [text, message] of [
    [good.slice(0, good.length / 2), /cut off/],
    ['(kicad_sch (version 20230121)))', /not a KiCad schematic/],
    ['EESchema Schematic File Version 4', /KiCad 5 or older/],
    ['(export (version "E"))', /not a KiCad schematic/],
    [good.replace(/\(at [\d.]+ [\d.]+/, '(at x y'), /damaged/],
    [good.replace(/\(lib_symbols[\s\S]*?\n {2}\)\n/, ''), /damaged.*not stored/],
    [s.sheet([], { parts: false }), /no parts/],
    [good.replaceAll('"R1"', '"R?"'), /[Aa]nnotate/],
  ])
    assert.throws(() => readSchematic(text), message);
});

test('a schematic is imported and updated like a netlist', () => {
  const read = readSchematic(s.named()),
    { doc, skipped, failed } = importKicad(read, cat);
  assert.deepEqual([skipped, failed], [[], []]);
  assert.equal(doc.parts.length, 4);
  assert.equal(netMap(doc).get('R1.1'), 'SIG');
  assert.ok(isUpdateOf(doc, read, cat));
  const again = updateFromKicad(doc, read, cat);
  assert.deepEqual(again.doc.parts, doc.parts);
  assert.deepEqual(again.added, []);
});
