// Text exports: netlist, SPICE, parts list, jumper list and check report.
import { netMap, refPrefix } from './doc.mjs';
import { cutOf, span } from './cutlist.mjs';
import { lvs, drc, erc } from './checks.mjs';

// always quoted, and a leading formula character is defused for spreadsheets
const csv = s =>
  `"${String(s || '')
    .replace(/^(?=[=@]|[+-](?!\d))/, "'")
    .replace(/"/g, '""')}"`;
export function exportNetlist(doc, cat) {
  const L = [
    '# Perfwright netlist',
    ...doc.parts.map(
      p => `part ${p.ref} ${p.id}${p.value ? ' value=' + p.value : ''} at ${p.x},${p.y} rot=${(p.rot || 0) * 90}`,
    ),
    ...doc.nets.map(n => `net ${n.name} ${n.pins.join(' ')}`),
  ];
  return L.join('\n');
}
export function exportSpice(doc, cat) {
  const L = ['* Perfwright SPICE-style netlist (two-pin passives only; ICs as subckt calls)'];
  const nm = netMap(doc);
  for (const p of doc.parts) {
    const def = cat.get(p.id);
    const nodes = def.pins.map(q => nm.get(p.ref + '.' + q.n) || 'NC_' + p.ref + '_' + q.n);
    const val = p.value || '';
    const pre = refPrefix(def);
    if (pre === 'R' || pre === 'C') L.push(`${p.ref} ${nodes[0]} ${nodes[1]} ${val || (pre === 'R' ? '1k' : '100n')}`);
    else if (def.cat === 'led' && def.pins.length === 2) L.push(`${p.ref} ${nodes[0]} ${nodes[1]} LED`);
    else L.push(`X${p.ref} ${nodes.join(' ')} ${def.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`);
  }
  return L.join('\n') + '\n.end';
}
export function exportBom(doc, cat) {
  const g = new Map();
  for (const p of doc.parts) {
    const k = p.id + '|' + (p.value || '');
    (g.get(k) || g.set(k, []).get(k)).push(p.ref);
  }
  return (
    'qty,refs,part,value,package\n' +
    [...g]
      .map(([k, refs]) => {
        const [id, v] = k.split('|');
        const def = cat.get(id);
        return [refs.length, csv(refs.join(' ')), csv(def.name), csv(v), csv(def.fp)].join(',');
      })
      .join('\n')
  );
}
// one row per jumper: the straight distance between its holes, and how to cut it
export function exportWires(doc) {
  return [
    'net,from_x,from_y,to_x,to_y,span_mm,cut_mm,colour',
    ...doc.routes.wires.map(w => {
      const { cut, colour } = cutOf(doc, w);
      return [csv(w.net), ...w.a, ...w.b, span(w.a, w.b).toFixed(1), cut, colour.name].join(',');
    }),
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
