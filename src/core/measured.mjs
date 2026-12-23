// The size a part really has on your desk: your own measurements take the place of the catalogue's.
// Pin names and everything a part does stay as they are, so wiring and simulation work as before.
// A project keeps them as doc.measured = { id: { spacing?, width, length, height } }: spacing in holes, sizes in mm.
import { UNIT, PITCH, setPitch } from './doc.mjs';
import { dimsOf } from './dims.mjs';
import { usePinouts } from './pinout.mjs';
import { clone } from './util.mjs';

const values = (pins, axis) => [...new Set(pins.map(p => p[axis]))].sort((a, b) => a - b);
// Which pin spacing can be measured: between neighbours in one row, or between two rows
function spacingOf(def) {
  const pins = def.g.pins,
    across = [values(pins, 0), values(pins, 1)];
  for (const axis of [0, 1]) {
    const along = across[axis],
      step = along[1] - along[0];
    if (across[1 - axis].length === 1 && along.length > 1 && along.every((v, i) => v === along[0] + i * step))
      return { kind: 'row', holes: step, axis };
  }
  for (const axis of [0, 1])
    if (across[axis].length === 2 && across[1 - axis].length > 1)
      return { kind: 'rows', holes: across[axis][1] - across[axis][0], axis };
  return null;
}
export const measurable = def => {
  const found = spacingOf(def);
  return found && { kind: found.kind, holes: found.holes };
};

const range = (v, lo, hi, what) =>
  typeof v === 'number' && v >= lo && v <= hi ? v : fail(`${what} must be between ${lo} and ${hi} mm`);
const fail = what => {
  throw new Error(what);
};
// a part definition with the measurements in it
export function measuredDef(def, size) {
  const width = range(size?.width, 1, 200, 'Width'),
    length = range(size?.length, 1, 200, 'Length'),
    height = range(size?.height, 0.5, 150, 'Height');
  const found = spacingOf(def);
  let pins = def.g.pins;
  if (found && size.spacing !== undefined) {
    const holes = size.spacing;
    if (!Number.isInteger(holes) || holes < 1 || holes > 40) fail('The pin spacing must be 1 to 40 whole holes');
    const low = values(pins, found.axis)[0];
    pins = pins.map(p => {
      const q = [...p];
      q[found.axis] = low + ((p[found.axis] - low) / found.holes) * holes;
      return q;
    });
    const [dx, dy] = pins[0];
    pins = pins.map(([x, y]) => [x - dx, y - dy]); // pin 1 stays where the part is
  }
  // the body keeps its place beside the pins: the middle of the one stays as far from the middle of the other
  const middle = (list, axis) => (Math.min(...list.map(p => p[axis])) + Math.max(...list.map(p => p[axis]))) / 2,
    b = def.g.body,
    w = width / UNIT,
    h = length / UNIT,
    cx = b.x + b.w / 2 - middle(def.g.pins, 0) + middle(pins, 0),
    cy = b.y + b.h / 2 - middle(def.g.pins, 1) + middle(pins, 1);
  return {
    ...def,
    measured: true,
    g: { pins, body: { x: cx - w / 2, y: cy - h / 2, w, h }, h: height, dims: 'measured' },
  };
}
// the numbers to show in the form: what the document says, or what the catalogue has
export function sizeOf(doc, def) {
  const round = v => Math.round(v * 10) / 10,
    spacing = spacingOf(def);
  return (
    doc.measured?.[def.id] || {
      ...(spacing ? { spacing: spacing.holes } : {}),
      width: round(def.g.body.w * UNIT),
      length: round(def.g.body.h * UNIT),
      height: def.g.h,
    }
  );
}
// only known parts and numbers in range: project files are untrusted
export function cleanSizes(sizes, cat) {
  const out = {};
  for (const [id, size] of Object.entries(sizes && typeof sizes === 'object' ? sizes : {})) {
    const def = cat.byId.get(id);
    if (!def || def.cat === 'own') continue;
    try {
      const { width, length, height, spacing } = size;
      measuredDef(def, size);
      out[id] = { ...(spacing !== undefined && spacingOf(def) ? { spacing } : {}), width, length, height };
    } catch {}
  }
  return Object.keys(out).length ? out : null;
}
// Makes the catalogue answer with the sizes and then the pin orders a document uses
// A body is so many mm, so it covers more or fewer holes on a board with another spacing.
function atPitch(def) {
  const k = UNIT / PITCH,
    b = def.g.body,
    middle = axis => (Math.min(...def.g.pins.map(p => p[axis])) + Math.max(...def.g.pins.map(p => p[axis]))) / 2,
    scale = (start, side, axis) => middle(axis) + (b[start] + b[side] / 2 - middle(axis)) * k - (b[side] * k) / 2;
  return {
    ...def,
    g: { ...def.g, body: { x: scale('x', 'w', 0), y: scale('y', 'h', 1), w: b.w * k, h: b.h * k } },
  };
}
export function useParts(cat, doc) {
  if (doc.board) {
    const { pitch } = dimsOf(doc.board);
    if (pitch !== PITCH) {
      setPitch(pitch);
      cat.pinouts = null;
    }
    cat.fit = pitch === UNIT ? null : atPitch;
  }
  const sizes = doc.measured;
  if (cat.sizes !== sizes) {
    cat.sizes = sizes;
    cat.sized = new Map(Object.entries(sizes || {}).map(([id, size]) => [id, measuredDef(cat.byId.get(id), size)]));
    cat.pinouts = null;
  }
  usePinouts(cat, doc.pinouts);
}
// Records the measurements of a part, or forgets them with null. Copper goes when pins of a placed part move.
export function setMeasured(doc, cat, id, size) {
  const def = cat.byId.get(id),
    next = clone(doc);
  const sizes = { ...next.measured };
  if (size) sizes[id] = cleanSizes({ [id]: size }, cat)?.[id] || measuredDef(def, size);
  else delete sizes[id];
  if (Object.keys(sizes).length) next.measured = sizes;
  else delete next.measured;
  const holes = all => String(all?.[id] ? measuredDef(def, all[id]).g.pins : def.g.pins);
  if (holes(doc.measured) !== holes(next.measured) && next.parts.some(part => part.id === id))
    next.routes = { traces: [], wires: [], ...(next.routes.cuts ? { cuts: [] } : {}) };
  return next;
}
// A block brings the sizes of its parts. A part the board already has keeps the board's size.
export function shareMeasured(doc, block) {
  const taken = new Set(doc.parts.map(part => part.id));
  const added = Object.entries(block.measured || {}).filter(([id]) => !taken.has(id) && !doc.measured?.[id]);
  return added.length ? { ...doc, measured: { ...doc.measured, ...Object.fromEntries(added) } } : doc;
}
