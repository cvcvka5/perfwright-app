import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drc, erc } from '../src/core/checks.mjs';
import { newDoc, addPart } from '../src/core/doc.mjs';
import { svg } from '../src/core/draw.mjs';
import { exportNetlist, exportBom, exportSpice, exportWires, exportReport } from '../src/core/exports.mjs';
import { cat, gen } from './helpers.mjs';

test('exports are non-empty and mention every part', () => {
  const g = gen('555 blinker 2 Hz');
  const nl = exportNetlist(g.doc, cat),
    bom = exportBom(g.doc, cat),
    sp = exportSpice(g.doc, cat);
  for (const p of g.doc.parts) assert.ok(nl.includes(p.ref) && sp.includes(p.ref));
  assert.ok(bom.split('\n').length > 3);
  assert.ok(svg(g.doc, cat).startsWith('<svg'));
});
test('jumper list: one row per wire, span in millimetres, net names quoted', () => {
  const d = newDoc(20, 12);
  d.routes.wires = [
    { a: [0, 0], b: [3, 4], net: '+5V' },
    { a: [1, 1], b: [1, 5], net: '=a,"b"' },
  ];
  assert.deepEqual(exportWires(d).split('\n'), [
    'net,from_x,from_y,to_x,to_y,span_mm,cut_mm,colour',
    '"+5V",0,0,3,4,12.7,19,red',
    '"\'=a,""b""",1,1,1,5,10.2,17,yellow',
  ]);
});
test('check report: lists every finding and the wiring result', () => {
  let d = addPart(newDoc(20, 12), cat, 'res-quarter', 4, 4, 0, '100');
  d.nets = [
    { name: '12V', pins: ['R1.1'] },
    { name: 'GND', pins: ['R1.2'] },
  ];
  const out = exportReport(d, cat);
  for (const i of [...drc(d, cat), ...erc(d, cat)]) assert.ok(out.includes(i.msg));
  assert.ok(out.includes('Electrical (1)') && out.includes('Wiring against nets: 2/2 match, 0 open, 0 short'), out);
});
test('BOM: every row has five columns, even when a part name has commas', () => {
  let d = addPart(newDoc(30, 20), cat, 'gy-bme280-3v3', 2, 2);
  d = addPart(d, cat, 'res-quarter', 2, 10, 0, '=1,5k');
  const rows = exportBom(d, cat).split('\n').slice(1);
  for (const r of rows)
    assert.equal(r.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g).filter((x, i, a) => i < a.length - 1 || x).length, 5, r);
  assert.ok(rows.some(r => r.includes(`"'=1,5k"`)));
});
