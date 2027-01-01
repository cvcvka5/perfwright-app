// Parts mounted on the case: moving them off the board and back, and finding and moving the pads of their leads.
import { groupOf, holeExists, isRail } from './breadboard.mjs';
import { allPins, bodyRect, connect, keepManual, netMap, partDef } from './doc.mjs';
import { underScrew } from './mounts.mjs';
import { snap } from './smart.mjs';
import { stripRot } from './strip.mjs';
import { clone, key } from './util.mjs';

const under = (doc, cat, x, y, margin) =>
  doc.parts.find(p => {
    if (p.onCase) return false;
    const b = bodyRect(p, cat);
    return x > b.x0 - margin && x < b.x1 + margin && y > b.y0 - margin && y < b.y1 + margin;
  });
// What is in the way of a pad at (x, y), in words, or '' when the lead of pin `id` can be soldered there.
function obstacle(doc, cat, id, x, y) {
  if (x < 0 || y < 0 || x >= doc.board.cols || y >= doc.board.rows) return 'That is outside the board.';
  if (underScrew(doc.board, x, y)) return 'A mounting screw is there.';
  const plug = doc.board.bread;
  if (plug && !holeExists(doc.board, x, y)) return 'The breadboard has no hole there.';
  const pin = allPins(doc, cat).find(p => p.id !== id && p.x === x && p.y === y);
  if (pin) return `That hole is used by ${pin.id}.`;
  if (plug) {
    // a jumper fills its hole, and the row of five behind it must not belong to anything else
    if (doc.routes.wires.some(w => [w.a, w.b].some(([a, b]) => a === x && b === y)))
      return 'A jumper is plugged in there.';
    const nm = netMap(doc),
      group = groupOf(x, y),
      net = nm.get(id),
      joined = (p, other) => p !== id && groupOf(...other) === group && (!net || nm.get(p) !== net),
      other =
        allPins(doc, cat).find(p => joined(p.id, [p.x, p.y])) ||
        doc.routes.wires.find(w => w.net !== (net || null) && [w.a, w.b].some(q => groupOf(...q) === group));
    if (other) return `That hole is joined to ${other.id || 'a jumper of net ' + other.net} inside the breadboard.`;
  }
  const part = under(doc, cat, x, y, plug ? 0.4 : -0.05);
  return part ? `That hole is under ${part.ref}.` : '';
}
// The best free hole for the lead of pin `id`: near the pins it joins, towards the edge where leads leave the board,
// and with room around it for the soldering iron.
function freeHole(doc, cat, part, id) {
  const { cols, rows, strip } = doc.board,
    nm = netMap(doc),
    net = nm.get(id),
    pins = allPins(doc, cat).filter(p => p.id !== id),
    mates = pins.filter(p => net && nm.get(p.id) === net),
    copper = new Set(
      [
        ...doc.routes.traces.filter(t => t.net !== net).flatMap(t => t.cells),
        ...doc.routes.wires.filter(w => w.net !== net).flatMap(w => [w.a, w.b]),
      ].map(([x, y]) => key(x, y)),
    );
  // first a hole with room around it, then any free one
  for (const margin of [0.4, -0.05]) {
    let best = null,
      low = Infinity;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        if (copper.has(key(x, y)) || obstacle(doc, cat, id, x, y) || under(doc, cat, x, y, margin)) continue;
        // an unwired pin stays out of the power rails, where power added later would reach it
        if (doc.board.bread && !mates.length && isRail(y)) continue;
        // on stripboard a cut needs a free hole between two pins of a row
        const beside = strip ? pins.filter(p => p.y === y).map(p => Math.abs(p.x - x)) : [];
        if (margin > 0 && beside.some(dx => dx <= 1)) continue;
        const edge = Math.min(x, y, cols - 1 - x, rows - 1 - y),
          crowd = pins.filter(p => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1).length,
          far = mates.length
            ? Math.min(...mates.map(p => Math.abs(p.x - x) + Math.abs(p.y - y)))
            : Math.hypot(part.x - x, part.y - y) * 0.3,
          cost =
            far +
            Math.abs(edge - 1) * 1.2 +
            (rows - 1 - y) * 0.15 +
            crowd * 3 +
            beside.filter(dx => dx <= 3).length * 2;
        if (cost < low) {
          low = cost;
          best = [x, y];
        }
      }
    if (best) return best;
  }
  return null;
}
// gives the named pins of a case part their pads, in place; a pin that finds no hole stays without one
function pad(doc, cat, ref, pins) {
  const part = doc.parts.find(p => p.ref === ref);
  for (const n of pins) {
    const at = !part.leads[n] && freeHole(doc, cat, part, `${ref}.${n}`);
    if (at) part.leads[n] = at;
  }
}
const edit = (doc, ref) => {
  const d = clone(doc);
  return [d, d.parts.find(p => p.ref === ref)];
};

// Takes a part off the board. Only connected pins get a pad; another pin gets one when it is connected (withNewLeads).
export function toCase(doc, cat, ref) {
  const [d, part] = edit(doc, ref);
  if (part.onCase) return d;
  const nm = netMap(d),
    used = partDef(part, cat)
      .pins.map(p => p.n)
      .filter(n => nm.has(`${ref}.${n}`));
  delete part.up;
  part.onCase = true;
  part.leads = {};
  d.routes = keepManual(d.routes);
  pad(d, cat, ref, used);
  return d;
}
// Puts a case part back on the board, near where it was. Returns { doc } or { error }.
export function toBoard(doc, cat, ref) {
  const [d, part] = edit(doc, ref),
    others = { ...d, parts: d.parts.filter(p => p !== part) },
    rot = d.board.strip ? stripRot(cat.get(part.id), part.rot) : part.rot,
    spot = snap(others, cat, part.id, part.x, part.y, rot, ref, undefined, undefined, part.side);
  if (!spot) return { error: `There is no free space for ${ref} on the board. Enlarge the board.` };
  Object.assign(part, { x: spot.x, y: spot.y, rot: spot.rot });
  delete part.onCase;
  delete part.leads;
  delete part.lead;
  delete d.enclosure?.place?.[ref];
  d.routes = keepManual(d.routes);
  return { doc: d };
}
// Moves the pad of a pin, or makes one there. Returns { doc } or { error }.
export function moveLead(doc, cat, ref, pin, x, y) {
  const error = obstacle(doc, cat, `${ref}.${pin}`, x, y);
  if (error) return { error };
  const [d, part] = edit(doc, ref);
  part.leads[pin] = [x, y];
  d.routes = keepManual(d.routes);
  return { doc: d };
}
// A jumper by hand from the pin of a case part to a hole. A free hole takes the lead itself; the hole of a part on the
// board gets a pad nearby and a jumper from it, and the two pins are one net. Returns { doc } or { error }.
export function jumperTo(doc, cat, id, x, y) {
  const [ref, pin] = id.split('.'),
    target = allPins(doc, cat).find(p => p.x === x && p.y === y && p.ref !== ref);
  if (!target) return moveLead(doc, cat, ref, +pin, x, y);
  const onCase = doc.parts.find(p => p.ref === target.ref).onCase,
    d = connect(clone(doc), id, target.id),
    part = d.parts.find(p => p.ref === ref);
  pad(d, cat, ref, [+pin]);
  const from = part.leads[pin];
  if (!from) return { error: 'There is no free hole for another pad.' };
  // to the pad of another case part, or to the pin itself
  if (!onCase || String(from) !== String([x, y]))
    d.routes = {
      ...d.routes,
      wires: [...d.routes.wires, { net: netMap(d).get(id), a: [...from], b: [x, y], manual: true }],
    };
  return { doc: d };
}
// A lead for a pin that has none. Returns { doc } or { error }.
export function addLead(doc, cat, ref, pin) {
  const [d, part] = edit(doc, ref);
  pad(d, cat, ref, [pin]);
  return part.leads[pin] ? { doc: d } : { error: 'There is no free hole for another pad.' };
}
export function dropLead(doc, ref, pin) {
  const [d, part] = edit(doc, ref);
  delete part.leads[pin];
  d.routes = keepManual(d.routes);
  return d;
}
export function setLeadLength(doc, ref, mm) {
  const [d, part] = edit(doc, ref);
  if (mm >= 10 && mm <= 2000) part.lead = Math.round(mm);
  else delete part.lead;
  return d;
}
// After an edit: a case pin that has just been connected gets its pad. A lead that was taken away stays away.
export function withNewLeads(before, after, cat) {
  const had = netMap(before),
    now = netMap(after),
    fresh = after.parts.flatMap(part => {
      if (!part.onCase || !before.parts.some(p => p.ref === part.ref && p.onCase)) return [];
      const pins = partDef(part, cat)
        .pins.map(p => p.n)
        .filter(n => now.has(`${part.ref}.${n}`) && !had.has(`${part.ref}.${n}`) && !part.leads[n]);
      return pins.length ? [{ ref: part.ref, pins }] : [];
    });
  if (!fresh.length) return after;
  const d = clone(after);
  for (const { ref, pins } of fresh) pad(d, cat, ref, pins);
  return d;
}
// Runs a placement on the parts of the board alone, then puts the pads of the case parts into what is left.
// A case part that is kept in place keeps its pads.
export function aroundCase(doc, cat, place) {
  const loose = new Map(doc.parts.filter(p => p.onCase && !p.fixed).map(p => [p.ref, p]));
  if (!loose.size) return place(doc);
  const placed = place({
      ...doc,
      parts: doc.parts.filter(p => !loose.has(p.ref)),
      nets: doc.nets
        .map(n => ({ ...n, pins: n.pins.filter(id => !loose.has(id.split('.')[0])) }))
        .filter(n => n.pins.length),
    }),
    at = new Map(placed.parts.map(p => [p.ref, p])),
    d = {
      ...placed,
      nets: clone(doc.nets),
      parts: doc.parts.map(p => at.get(p.ref) || { ...clone(p), leads: {} }),
    };
  for (const [ref, part] of loose) pad(d, cat, ref, Object.keys(part.leads).map(Number));
  return d;
}
