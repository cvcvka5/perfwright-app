// The document: a catalogue, an empty board, and editing parts and nets. Every edit returns a new document.
import { isResistor } from './names.mjs';
import { clone, cleanText } from './util.mjs';

// Positions are in holes. The catalogue draws its bodies in holes of UNIT mm; PITCH is what the open board has.
// A document is { board:{cols,rows,maxH}, parts:[{ref,id,x,y,rot,value?,side?}], nets:[{name,pins:["U1.3",..]}], routes:{traces,wires} }.
// A part on the solder side (side: "bottom") is turned over: its pins and its body are mirrored in x on the
// component side's grid, so that it reads the right way round when the board is looked at from that side.
export const UNIT = 2.54;
export let PITCH = UNIT;
export const setPitch = mm => (PITCH = mm);
const rotXY = (dx, dy, rot) =>
  [
    [dx, dy],
    [-dy, dx],
    [-dx, -dy],
    [dy, -dx],
  ][((rot % 4) + 4) % 4];
export function makeCatalog(json) {
  const byId = new Map(json.parts.map(p => [p.id, p]));
  return { parts: json.parts, byId, get: id => byId.get(id) };
}
export const newDoc = (cols = 40, rows = 24) => ({
  board: { cols, rows, maxH: 0 },
  parts: [],
  nets: [],
  routes: { traces: [], wires: [] },
});
export const canStand = def => !!def && /^axial/.test(def.fp) && (def.cat === 'diode' || isResistor(def.id));
// A resistor or diode stood on end: the body sits over pin 1 and the other lead bends down into the next hole.
export function partDef(part, cat) {
  const def = cat.get(part.id);
  if (!part.up || !canStand(def)) return def;
  const r = Math.max(0.45, def.g.body.h / 2);
  const g = {
    pins: [
      [0, 0],
      [1, 0],
    ],
    body: { x: -r, y: -r, w: r + 1.2, h: 2 * r },
    h: Math.round(def.g.body.w * PITCH + 3), // the body end to end, plus the bend
    dims: def.g.dims,
  };
  return { ...def, up: true, g };
}
const pinInfo = (part, p) => ({ ref: part.ref, pin: p.n, name: p.name, role: p.role, id: part.ref + '.' + p.n });
// Every pin with the hole it is soldered to. A part on the case (part.onCase) takes no holes for itself: a pin of it
// has one only where a lead comes down to the board, at part.leads[pin].
export function pinHoles(part, cat) {
  const def = partDef(part, cat);
  if (part.onCase)
    return def.pins.flatMap(p => {
      const pad = part.leads?.[p.n];
      return pad ? [{ ...pinInfo(part, p), x: pad[0], y: pad[1] }] : [];
    });
  const bottom = part.side === 'bottom';
  return def.pins.map((p, i) => {
    let [dx, dy] = rotXY(def.g.pins[i][0], def.g.pins[i][1], part.rot || 0);
    if (bottom) dx = -dx; // the same part seen from the other side is its mirror image
    return { ...pinInfo(part, p), x: part.x + dx, y: part.y + dy };
  });
}
// The pins of the circuit, also those of a case part that have no pad yet (they have no x and y).
export const circuitPins = (doc, cat) =>
  doc.parts.flatMap(part => {
    if (!part.onCase) return pinHoles(part, cat);
    const placed = new Map(pinHoles(part, cat).map(h => [h.pin, h]));
    return partDef(part, cat).pins.map(p => placed.get(p.n) || pinInfo(part, p));
  });
// A part moved by whole holes. The pads of a case part move with it.
export const shifted = (part, dx, dy) => ({
  ...part,
  x: part.x + dx,
  y: part.y + dy,
  ...(part.leads
    ? { leads: Object.fromEntries(Object.entries(part.leads).map(([n, [x, y]]) => [n, [x + dx, y + dy]])) }
    : {}),
});
// The room a part takes on the board. For a part on the case that is no body, only the box around its pads:
// checks that are about bodies must leave such a part out.
// a pin past the edge of the board has no hole under it
export const hanging = ({ cols, rows }, { x, y }) => x < 0 || y < 0 || x >= cols || y >= rows;
export function bodyRect(part, cat) {
  if (part.onCase) {
    const pads = Object.values(part.leads || {}),
      xs = pads.length ? pads.map(p => p[0]) : [part.x],
      ys = pads.length ? pads.map(p => p[1]) : [part.y];
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  const b = partDef(part, cat).g.body,
    c = [
      [b.x, b.y],
      [b.x + b.w, b.y],
      [b.x, b.y + b.h],
      [b.x + b.w, b.y + b.h],
    ].map(([x, y]) => rotXY(x, y, part.rot || 0));
  const mirror = part.side === 'bottom' ? -1 : 1,
    xs = c.map(q => q[0] * mirror),
    ys = c.map(q => q[1]);
  return {
    x0: part.x + Math.min(...xs),
    y0: part.y + Math.min(...ys),
    x1: part.x + Math.max(...xs),
    y1: part.y + Math.max(...ys),
  };
}
export const overlap = (a, b) => a.x0 < b.x1 - 0.05 && b.x0 < a.x1 - 0.05 && a.y0 < b.y1 - 0.05 && b.y0 < a.y1 - 0.05;
export function netMap(doc) {
  const m = new Map();
  for (const n of doc.nets) for (const p of n.pins) m.set(p, n.name);
  return m;
}
export function allPins(doc, cat) {
  return doc.parts.flatMap(p => pinHoles(p, cat));
}
// a part goes by its reference, or by the name it was given: no other part may answer to the same one
export const nameOf = p => p.name || p.ref;
export const nameTaken = (doc, ref, name) =>
  doc.parts.some(p => p.ref !== ref && [p.ref, p.name].some(n => n?.toLowerCase() === name.toLowerCase()));
export function nextRef(doc, cat, id) {
  const def = cat.get(id);
  const pre = refPrefix(def);
  let n = 1;
  while (nameTaken(doc, '', pre + n)) n++;
  return pre + n;
}
export function refPrefix(def) {
  if (/^res-(?!array)/.test(def.id) || /^pot|^bourns/.test(def.id)) return 'R';
  if (/^cap-|^supercap/.test(def.id)) return 'C';
  if (def.cat === 'led' && def.pins.length === 2) return 'D';
  if (def.cat === 'diode') return 'D';
  if (def.cat === 'transistor' || def.cat === 'mosfet') return 'Q';
  if (def.cat === 'connector' || def.cat === 'power') return 'J';
  if (def.cat === 'switch') return 'SW';
  if (/^crystal|^osc|^resonator/.test(def.id)) return 'Y';
  if (def.cat === 'module' || def.cat === 'board' || def.cat === 'sensor' || def.cat === 'display') return 'M';
  return 'U';
}
export function addPart(doc, cat, id, x, y, rot = 0, value, side) {
  const d = clone(doc);
  d.parts.push({
    ref: nextRef(d, cat, id),
    id,
    x,
    y,
    rot,
    ...(value ? { value } : {}),
    ...(side === 'bottom' ? { side } : {}),
  });
  return d;
}
export const keepManual = r => ({
  traces: r.traces.filter(t => t.manual),
  wires: r.wires.filter(w => w.manual),
  ...(r.cuts ? { cuts: r.cuts.filter(c => c.manual) } : {}),
});
export const unusedNet = nets => {
  let i = 1;
  while (nets.some(n => n.name === 'N' + i)) i++;
  return 'N' + i;
};
// how the wires of a net look and what they carry; a net that takes in another one keeps what it does not say itself
export const lookOf = ({ colour, awg, amps }) => ({
  ...(colour ? { colour } : {}),
  ...(awg ? { awg } : {}),
  ...(amps ? { amps } : {}),
});
export function connect(doc, a, b) {
  const d = clone(doc);
  const na = d.nets.find(n => n.pins.includes(a)),
    nb = d.nets.find(n => n.pins.includes(b));
  if (na && nb) {
    if (na === nb) return d;
    na.pins.push(...nb.pins);
    Object.assign(na, { ...lookOf(nb), ...lookOf(na) });
    d.nets.splice(d.nets.indexOf(nb), 1);
  } else if (na) na.pins.push(b);
  else if (nb) nb.pins.push(a);
  else d.nets.push({ name: unusedNet(d.nets), pins: [a, b] });
  d.routes = keepManual(d.routes);
  return d;
}
export function renameNet(doc, from, to) {
  const d = clone(doc),
    name = cleanText(to),
    n = d.nets.find(q => q.name === from);
  if (!n || !name || name === from) return d;
  const other = d.nets.find(q => q.name === name);
  if (other) {
    other.pins.push(...n.pins);
    Object.assign(other, { ...lookOf(n), ...lookOf(other) });
    d.nets.splice(d.nets.indexOf(n), 1);
  } else n.name = name;
  for (const c of [...d.routes.traces, ...d.routes.wires]) if (c.net === from) c.net = name;
  return d;
}
export function nameNet(doc, pin, name) {
  const n = doc.nets.find(q => q.pins.includes(pin));
  return n ? renameNet(doc, n.name, name) : clone(doc);
}
export function removePart(doc, ref) {
  const d = clone(doc);
  d.parts = d.parts.filter(p => p.ref !== ref);
  delete d.enclosure?.place?.[ref]; // its hole in the case goes with it
  for (const n of d.nets) n.pins = n.pins.filter(p => !p.startsWith(ref + '.'));
  d.nets = d.nets.filter(n => n.pins.length > 1);
  d.routes = keepManual(d.routes);
  return d;
}
// A part kept in place is one automatic placement must not move. Moving it by hand still works.
export function toggleFixed(doc, ref) {
  const d = clone(doc),
    p = d.parts.find(q => q.ref === ref);
  if (p.fixed) delete p.fixed;
  else p.fixed = true;
  return d;
}
export const withRoutes = (doc, routes) => ({ ...clone(doc), routes });
// every word of the query must appear somewhere in the part's text, in any order
export function partMatches(p, query) {
  const text = [p.id, p.name, p.desc, p.cat, ...p.pins.map(q => q.name)].join(' ').toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every(w => text.includes(w));
}
