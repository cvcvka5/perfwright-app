// The same module comes with its pins in different orders. This changes a part to match the one on the desk.
import { PITCH } from './doc.mjs';
import { clone } from './util.mjs';

// parts whose holes all sit in one row or column, so any order fits the same place
export const canReorder = def => {
  const holes = def.g.pins,
    straight = holes.every(([x]) => x === holes[0][0]) || holes.every(([, y]) => y === holes[0][1]);
  return (
    straight &&
    def.pins.length > 2 &&
    new Set(def.pins.map(pin => pin.name)).size > 1 &&
    !['connector', 'passive'].includes(def.cat)
  );
};
// order: for each place the usual number of the pin that is there, such as [2, 1, 3, 4]
export const isOrder = (order, count) =>
  Array.isArray(order) && order.length === count && [...order].sort((a, b) => a - b).every((n, i) => n === i + 1);
const usual = order => order.every((n, i) => n === i + 1);

// Makes the catalogue answer with the pin orders a project uses. Everything else asks the catalogue, so nothing else changes.
const NONE = {};
export function usePinouts(cat, pinouts = NONE) {
  if (cat.pinouts === pinouts) return;
  cat.pinouts = pinouts;
  const plain = (cat.plain ||= id => {
    const def = cat.sized?.get(id) || cat.byId.get(id);
    if (!def || !cat.fit) return def;
    if (cat.fitted?.by !== PITCH) cat.fitted = { by: PITCH, defs: new Map() };
    if (cat.fitted.defs.get(id)?.from !== def) cat.fitted.defs.set(id, { from: def, def: cat.fit(def) });
    return cat.fitted.defs.get(id).def;
  });
  const changed = new Map();
  for (const [id, order] of Object.entries(pinouts)) {
    const def = plain(id);
    if (!def || !isOrder(order, def.pins.length)) continue;
    const pins = order.map((from, i) => ({ ...def.pins.find(pin => pin.n === from), n: i + 1 }));
    changed.set(id, { ...def, pins });
  }
  cat.get = id => changed.get(id) || plain(id);
}
export const orderOf = (doc, def) => doc.pinouts?.[def.id] || def.pins.map((_, i) => i + 1);

// Gives a part another pin order. Its nets follow the pin names; copper is dropped, because the pins moved.
export function setPinout(doc, cat, id, order) {
  const def = cat.byId.get(id);
  if (!def || !isOrder(order, def.pins.length)) return doc;
  const before = orderOf(doc, def);
  if (String(before) === String(order)) return doc;
  const next = clone(doc);
  const refs = new Set(doc.parts.filter(part => part.id === id).map(part => part.ref));
  for (const net of next.nets)
    net.pins = net.pins.map(pin => {
      const [ref, n] = pin.split('.');
      return refs.has(ref) ? `${ref}.${order.indexOf(before[n - 1]) + 1}` : pin;
    });
  const { [id]: _, ...others } = doc.pinouts || {};
  next.pinouts = usual(order) ? others : { ...others, [id]: [...order] };
  if (!Object.keys(next.pinouts).length) delete next.pinouts;
  if (refs.size) next.routes = { traces: [], wires: [], ...(next.routes.cuts ? { cuts: [] } : {}) };
  return next;
}

// A block brings parts of its own. Where the board has the same part already, the block follows the board; otherwise
// the board takes over the order of the block.
export function sharePinouts(doc, block, cat) {
  for (const id of new Set(block.parts.map(part => part.id))) {
    const def = cat.byId.get(id);
    if (!def) continue;
    if (doc.parts.some(part => part.id === id)) block = setPinout(block, cat, id, orderOf(doc, def));
    else doc = setPinout(doc, cat, id, orderOf(block, def));
  }
  return { doc, block };
}
