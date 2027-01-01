// Text exports: netlist, SPICE, parts list, jumper list and check report.
import { wirePaths } from './wirepath.mjs';
import { partList } from './bom.mjs';
import { compareStock } from './stock.mjs';
import { netMap, refPrefix } from './doc.mjs';
import { cutOf, leadList, span } from './cutlist.mjs';
import { lvs, drc, erc } from './checks.mjs';

// always quoted, and a leading formula character is defused for spreadsheets
const csv = s =>
  `"${String(s || '')
    .replace(/^(?=[=@]|[+-](?![\d.]+ ?[A-Za-zµΩ]{0,3}\d*$))/, "'") // +5V and -12 stay, a formula does not
    .replace(/"/g, '""')}"`;
export function exportNetlist(doc, cat) {
  const L = [
    '# Perfwright netlist',
    ...doc.parts.map(
      p => `part ${p.ref} ${p.id}${p.value ? ' value=' + p.value : ''} at ${p.x},${p.y} rot=${(p.rot || 0) * 90}`,
    ),
    // a name with a space in it is quoted, or it would read as a pin
    ...doc.nets.map(n => `net ${/\s/.test(n.name) ? `"${n.name}"` : n.name} ${n.pins.join(' ')}`),
  ];
  return L.join('\n');
}
export function exportSpice(doc, cat) {
  const L = ['* Perfwright SPICE-style netlist (two-pin passives only; ICs as subckt calls)'];
  const nm = netMap(doc),
    node = new Map(); // SPICE splits a line at spaces, so a node name cannot have any
  for (const { name } of doc.nets) {
    const plain = name.replace(/[^\w+.-]+/g, '_') || 'N';
    let as = plain;
    for (let n = 2; [...node.values()].includes(as); n++) as = `${plain}_${n}`;
    node.set(name, as);
  }
  for (const p of doc.parts) {
    const def = cat.get(p.id);
    const nodes = def.pins.map(q => node.get(nm.get(p.ref + '.' + q.n)) || 'NC_' + p.ref + '_' + q.n);
    const val = (p.value || '').replace(/\s+/g, '');
    const pre = refPrefix(def);
    if (pre === 'R' || pre === 'C') L.push(`${p.ref} ${nodes[0]} ${nodes[1]} ${val || (pre === 'R' ? '1k' : '100n')}`);
    else if (def.cat === 'led' && def.pins.length === 2) L.push(`${p.ref} ${nodes[0]} ${nodes[1]} LED`);
    else L.push(`X${p.ref} ${nodes.join(' ')} ${def.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`);
  }
  return L.join('\n') + '\n.end';
}
export function exportBom(doc, cat) {
  // hook-up wire for the leads of the case parts, one row for each colour
  const wire = new Map();
  for (const { colour, cut } of leadList(doc, cat)) wire.set(colour.name, [...(wire.get(colour.name) || []), cut]);
  return [
    'qty,refs,part,value,package',
    ...partList(doc, cat).map(({ def, value, refs }) =>
      [refs.length, csv(refs.join(' ')), csv(def.name), csv(value), csv(def.fp)].join(','),
    ),
    ...[...wire].map(([colour, cuts]) => {
      const total = cuts.reduce((sum, mm) => sum + mm, 0);
      return [1, csv(''), csv(`Hook-up wire, ${colour}`), csv(`${total} mm`), csv('')].join(',');
    }),
  ].join('\n');
}
// what the drawer does not cover
export function exportShopping(doc, cat, stock) {
  const missing = compareStock(partList(doc, cat), stock).lines.filter(line => line.missing);
  return [
    'buy,part,value,package,for',
    ...missing.map(({ missing: n, def, value, refs }) =>
      [n, csv(def.name), csv(value), csv(def.fp), csv(refs.join(' '))].join(','),
    ),
  ].join('\n');
}
// one row per jumper: the straight distance between its holes, and how to cut it. With a catalogue, the leads of
// the case parts follow: from their pad to the pin they go to.
export function exportWires(doc, cat) {
  const paths = cat ? wirePaths(doc, cat) : [];
  const rows = [
    ...doc.routes.wires.map((w, i) => {
      const { cut, colour, awg } = cutOf(doc, w, paths[i]);
      return [[csv(w.net), ...w.a, ...w.b, span(w.a, w.b).toFixed(1), cut, colour.name], awg];
    }),
    ...(cat ? leadList(doc, cat) : []).map(l => [
      [csv(l.net), ...l.pad, csv(`${l.ref}.${l.pin}`), '', l.length, l.cut, l.colour.name],
      l.awg,
    ]),
  ];
  // the thickness gets a column only when one was given
  const awg = rows.some(([, g]) => g);
  return [
    `net,from_x,from_y,to_x,to_y,span_mm,cut_mm,colour${awg ? ',awg' : ''}`,
    ...rows.map(([cells, g]) => [...cells, ...(awg ? [g || ''] : [])].join(',')),
  ].join('\n');
}
// the Checks tab as plain text, to keep or send with a question
export function exportReport(doc, cat) {
  const list = (title, items) => [`${title} (${items.length})`, ...items.map(i => `- ${i.sev}: ${i.msg}`), ''];
  const l = lvs(doc, cat);
  return [
    'Perfwright check report',
    `Board ${doc.board.cols} x ${doc.board.rows}, ${doc.parts.length} parts, ${doc.nets.length} nets`,
    '',
    ...list('Board rules', drc(doc, cat)),
    ...list('Electrical', erc(doc, cat)),
    `Wiring against nets: ${l.matched}/${doc.nets.length} match, ${l.opens.length} open, ${l.shorts.length} short`,
  ].join('\n');
}
