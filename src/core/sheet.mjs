// The schematic as it is edited: where the symbols are, and drawing or deleting wires and labels.
//
// The nets of the document say what is connected, here as everywhere. doc.sheet only says how that is drawn:
//   symbols  { ref: [x, y, turns] }   a symbol that is not listed gets a place by itself
//   wires    [[pin, pin, corners?]]   pins of one net that are drawn with a line between them
//   stubs    { pin: [[x, y]] }        a free wire from a pin, with the name of its net at the far end
//   labels   [pin]                    pins whose wire was given the name of the net by hand
//   hand     true                     the drawing is a person's now, so nothing is wired by itself
import { addPart, connect, keepManual, netMap, pinHoles, renameNet, unusedNet } from './doc.mjs';
import { resized } from './mounts.mjs';
import { isGround, isSupply } from './names.mjs';
import { fits, links } from './smart.mjs';
import { stripRot } from './strip.mjs';
import { clone, cleanText } from './util.mjs';

export const SHEET_GRID = 10;
// how far from the top and left edge a symbol stays, so that its labels have room
const LEFT = 60,
  TOP = 40,
  FAR = 100000,
  CELL_WIDTH = 260;

export const turnPoint = (turns, x, y) =>
  [
    [x, y],
    [-y, x],
    [-x, -y],
    [y, -x],
  ][turns & 3];

// The symbol of a part before it is turned: its kind, its box and where each pin ends.
export function symbolShape(part, cat) {
  const def = cat.get(part.id),
    n = def.pins.length,
    two =
      n === 2 &&
      (/^res-/.test(part.id)
        ? 'R'
        : /^cap-|^supercap/.test(part.id)
          ? 'C'
          : def.cat === 'diode' || def.cat === 'led'
            ? 'D'
            : '');
  if (two)
    return {
      kind: two,
      led: def.cat === 'led',
      box: { x0: -40, y0: -16, x1: 40, y1: 16 },
      pins: def.pins.map((pin, i) => ({ n: pin.n, name: pin.name, x: i ? 40 : -40, y: 0, side: i ? 1 : -1 })),
      drop: 70,
      middle: 0,
    };
  const rows = Math.ceil(n / 2),
    middle = (rows - 1) * 10;
  return {
    kind: '',
    rows,
    middle,
    box: { x0: -60, y0: -middle - 14, x1: 60, y1: middle + 14 },
    pins: def.pins.map((pin, i) => ({
      n: pin.n,
      name: pin.name,
      x: i < rows ? -60 : 60,
      y: (i < rows ? i : n - 1 - i) * 20 - middle,
      side: i < rows ? -1 : 1,
    })),
    drop: rows * 20 + 46,
  };
}

// Where every symbol is: Map ref -> { x, y, turns }. Symbols without a stored place fill rows, below the others.
export function sheetLayout(doc, cat, { columns = 4 } = {}) {
  const stored = doc.sheet?.symbols || {},
    out = new Map(),
    rest = [];
  let top = 0;
  for (const part of doc.parts) {
    const at = Object.hasOwn(stored, part.ref) && stored[part.ref];
    if (!at) {
      rest.push(part);
      continue;
    }
    const [x, y, turns] = at;
    out.set(part.ref, { x, y, turns });
    const { box } = symbolShape(part, cat);
    top = Math.max(
      top,
      y + Math.max(...[turnPoint(turns, box.x0, box.y0), turnPoint(turns, box.x1, box.y1)].map(p => p[1])) + 50,
    );
  }
  top = Math.ceil(top / SHEET_GRID) * SHEET_GRID;
  for (let i = 0; i < rest.length; i += columns) {
    const row = rest.slice(i, i + columns).map(part => [part, symbolShape(part, cat)]);
    row.forEach(([part, shape], j) => {
      out.set(part.ref, { x: j * CELL_WIDTH + CELL_WIDTH / 2, y: top + 40 + shape.middle, turns: 0 });
    });
    // on the grid, so that wires meet the pins
    top += Math.ceil((Math.max(...row.map(([, shape]) => shape.drop)) + 12) / SHEET_GRID) * SHEET_GRID;
  }
  return out;
}

// ---- what is drawn ----
const pairKey = (a, b) => (a < b ? a + ' ' + b : b + ' ' + a);
// The pins that wires join to `pin`, itself included
function wiredTo(wires, pin) {
  const found = new Set([pin]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [a, b] of wires)
      if (found.has(a) !== found.has(b)) {
        found.add(a);
        found.add(b);
        grew = true;
      }
  }
  return found;
}
// the wires whose two pins are still on one net
function liveWires(doc) {
  const nets = netMap(doc);
  return (doc.sheet?.wires || []).filter(([a, b]) => a !== b && nets.has(a) && nets.get(a) === nets.get(b));
}
// a name a person chose, or one that draws a supply or ground symbol
const says = name => isGround(name) || isSupply(name) || !/^N\d+$|Pad\d+$/.test(name);

// Until someone draws, signal nets of a few pins are drawn as wires; supply, ground and busy nets keep their names.
export function autoDrawn(doc) {
  if (doc.sheet?.hand || doc.sheet?.wires || doc.sheet?.labels) return doc;
  const wires = doc.nets
    .filter(n => n.pins.length > 1 && n.pins.length <= 4 && !isGround(n.name) && !isSupply(n.name))
    .flatMap(n => n.pins.slice(1).map((pin, i) => [n.pins[i], pin]));
  return wires.length ? withSheet(doc, { hand: true, wires }) : doc;
}

// { wires: [[pin, pin]], labels: Map pin -> net name } as they appear on the sheet.
// A pin without a wire shows its net. A group of wired pins shows it once, where that is needed.
export function shownDrawing(doc) {
  const wires = liveWires(doc),
    marked = new Set(doc.sheet?.labels || []),
    labels = new Map();
  // a small net that was joined on the board has no name of its own and no line yet: it is drawn as wires,
  // not as N1 written beside every pin
  for (const { name, pins } of doc.nets)
    if (!says(name) && pins.length > 1 && pins.length <= 4 && !pins.some(p => marked.has(p)))
      if (!wires.some(([a]) => pins.includes(a)))
        for (let i = 1; i < pins.length; i++) wires.push([pins[i - 1], pins[i]]);
  for (const net of doc.nets) {
    const done = new Set();
    for (const pin of net.pins) {
      if (done.has(pin)) continue;
      const group = wiredTo(wires, pin);
      group.forEach(p => done.add(p));
      const own = [...group].filter(p => marked.has(p));
      if (own.length) for (const p of own) labels.set(p, net.name);
      else if (group.size === 1 || group.size < net.pins.length || says(net.name)) labels.set(pin, net.name);
    }
  }
  return { wires, labels };
}

// ---- changing it ----
// Drops what speaks of parts and connections that are gone. Returns the document itself when nothing is.
export function pruneSheet(doc) {
  if (!doc.sheet) return doc;
  const refs = new Set(doc.parts.map(p => p.ref)),
    nets = netMap(doc),
    symbols = Object.entries(doc.sheet.symbols || {}).filter(([ref]) => refs.has(ref)),
    wires = liveWires(doc),
    labels = (doc.sheet.labels || []).filter(pin => nets.has(pin)),
    stubs = Object.entries(doc.sheet.stubs || {}).filter(([pin]) => labels.includes(pin)),
    sheet = {
      ...(stubs.length ? { stubs: Object.fromEntries(stubs) } : {}),
      ...(symbols.length ? { symbols: Object.fromEntries(symbols) } : {}),
      ...(wires.length ? { wires } : {}),
      ...(labels.length ? { labels } : {}),
      ...(doc.sheet.hand ? { hand: true } : {}),
    };
  if (Object.keys(sheet).length && JSON.stringify(sheet) === JSON.stringify(doc.sheet)) return doc;
  const d = { ...doc, sheet };
  if (!Object.keys(sheet).length) delete d.sheet;
  return d;
}
// the drawing with other references; `now` gives the new one for an old one
export function renameOnSheet(sheet, now) {
  // a schematic without stubs stays without
  const stubs = sheet.stubs && Object.entries(sheet.stubs).map(([id, at]) => [id.replace(/^[^.]+/, now), at]);
  const pin = id => id.replace(/^[^.]+/, now);
  return {
    ...(sheet.symbols
      ? { symbols: Object.fromEntries(Object.entries(sheet.symbols).map(([ref, at]) => [now(ref), at])) }
      : {}),
    ...(sheet.wires ? { wires: sheet.wires.map(([a, b, ...rest]) => [pin(a), pin(b), ...rest]) } : {}),
    ...(stubs ? { stubs: Object.fromEntries(stubs) } : {}),
    ...(sheet.labels ? { labels: sheet.labels.map(pin) } : {}),
    ...(sheet.hand ? { hand: true } : {}),
  };
}

const onGrid = (v, low) => Math.max(low, Math.min(FAR, Math.round(v / SHEET_GRID) * SHEET_GRID));
// Writes down where every symbol is seen now, so that changing one leaves the others
function fixed(doc, cat, options) {
  const d = clone(doc),
    symbols = {};
  for (const [ref, { x, y, turns }] of sheetLayout(doc, cat, options)) symbols[ref] = [x, y, turns];
  d.sheet = { ...d.sheet, symbols };
  return d;
}
export function moveSymbol(doc, cat, ref, x, y, options) {
  const d = fixed(doc, cat, options);
  d.sheet.symbols[ref] = [onGrid(x, LEFT), onGrid(y, TOP), d.sheet.symbols[ref][2]];
  return d;
}
export function turnSymbol(doc, cat, ref, options) {
  const d = fixed(doc, cat, options);
  d.sheet.symbols[ref][2] = (d.sheet.symbols[ref][2] + 1) % 4;
  return d;
}
// back to the automatic places; wires and labels stay
export function tidySheet(doc) {
  if (!doc.sheet?.symbols) return doc;
  const d = clone(doc);
  delete d.sheet.symbols;
  // corners and free wires were drawn round the old places
  delete d.sheet.stubs;
  if (d.sheet.wires) d.sheet.wires = d.sheet.wires.map(([a, b]) => [a, b]);
  return pruneSheet(d);
}

const withSheet = (doc, changes) => ({ ...doc, sheet: { ...doc.sheet, ...changes } });
// Draws a wire between two pins. Pins that were apart are on one net afterwards.
export function drawWire(doc, a, b, via = []) {
  if (a === b) return doc;
  const nets = netMap(doc),
    from = nets.get(a),
    to = nets.get(b);
  let d = clone(doc);
  if (from === undefined || from !== to) {
    d = connect(d, a, b);
    // of two names the one that says more stays
    const rank = name => (name === undefined ? 0 : isGround(name) || isSupply(name) ? 3 : says(name) ? 2 : 1);
    if (from !== undefined && rank(to) > rank(from)) d = renameNet(d, netMap(d).get(a), to);
  }
  const wires = liveWires(d);
  const same = wires.findIndex(([p, q]) => pairKey(p, q) === pairKey(a, b)),
    wire = via.length ? [a, b, via] : [a, b];
  if (same < 0) wires.push(wire);
  else if (via.length) wires[same] = wire;
  return pruneSheet(withSheet(d, { wires }));
}

// Takes the pins of `group` off their net. Two or more of them stay together on a new one.
function leave(d, net, group) {
  net.pins = net.pins.filter(p => !group.has(p));
  if (group.size > 1) d.nets.push({ name: unusedNet(d.nets), pins: [...group] });
  if (!net.pins.length || (net.pins.length === 1 && !(d.sheet?.labels || []).includes(net.pins[0])))
    d.nets.splice(d.nets.indexOf(net), 1);
  d.routes = keepManual(d.routes);
}
// Deletes the wire at `index` of shownDrawing().wires. What it joined comes apart, unless a label keeps it.
export function eraseWire(doc, index) {
  const { wires, labels } = shownDrawing(doc);
  if (!wires[index]) return doc;
  const [a, b] = wires[index],
    rest = wires.filter((_, i) => i !== index),
    d = withSheet(clone(doc), { wires: rest }),
    one = wiredTo(rest, a);
  if (one.has(b)) return pruneSheet(d);
  const other = wiredTo(rest, b),
    named = group => [...group].some(p => labels.has(p));
  if (named(one) && named(other)) return pruneSheet(d);
  // the side without a label goes; with none on either side, the smaller one
  const goes = named(one) ? other : named(other) ? one : one.size < other.size ? one : other,
    net = d.nets.find(n => n.pins.includes(a));
  leave(d, net, goes);
  return pruneSheet(d);
}
// The corners of the wire at `index` of shownDrawing().wires, as it was drawn or dragged
export function bendWire(doc, index, via) {
  const { wires } = shownDrawing(doc);
  if (!wires[index]) return doc;
  const [a, b] = wires[index];
  wires[index] = via.length ? [a, b, via] : [a, b];
  return pruneSheet(withSheet(doc, { hand: true, wires }));
}
// A free wire: it runs from a pin over `points`, and its end carries the name, which joins it to the same name
export function stubLabel(doc, pin, points, name) {
  const d = labelPin(doc, pin, name);
  if (d === doc || !points.length) return d;
  return withSheet(d, { stubs: { ...d.sheet?.stubs, [pin]: points } });
}
// A pull on a schematic wire moves the straight piece that was taken hold of, sideways. The pins stay put, so a
// piece at an end grows a corner. `path` and the answer are corner points.
export function slide(path, at, to) {
  const far = i => {
    const [ax, ay] = path[i],
      [bx, by] = path[i + 1],
      x = Math.max(Math.min(ax, bx), Math.min(at[0], Math.max(ax, bx))),
      y = Math.max(Math.min(ay, by), Math.min(at[1], Math.max(ay, by)));
    return Math.hypot(at[0] - x, at[1] - y);
  };
  let i = 0;
  for (let k = 1; k < path.length - 1; k++) if (far(k) < far(i)) i = k;
  const out = path.map(p => [...p]),
    axis = out[i][1] === out[i + 1][1] ? 1 : 0,
    value = Math.round(to[axis] / SHEET_GRID) * SHEET_GRID;
  if (i + 1 === out.length - 1) out.push([...out[i + 1]]);
  if (i === 0) {
    out.unshift([...out[0]]);
    i = 1;
  }
  out[i][axis] = value;
  out[i + 1][axis] = value;
  return out
    .filter((p, k) => !k || String(p) !== String(out[k - 1]))
    .filter((p, k, all) => {
      const a = all[k - 1],
        b = all[k + 1];
      return !a || !b || !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
    });
}
// Removes the label at a pin: the wire it sits on is no longer on that net.
export function eraseLabel(doc, pin) {
  const d = clone(doc),
    net = d.nets.find(n => n.pins.includes(pin));
  if (!net) return doc;
  const group = wiredTo(liveWires(d), pin);
  d.sheet = { ...d.sheet, labels: (d.sheet?.labels || []).filter(p => !group.has(p)) };
  if (group.size < net.pins.length) leave(d, net, group);
  else if (group.size < 2) {
    d.nets.splice(d.nets.indexOf(net), 1);
    d.routes = keepManual(d.routes);
  } else if (says(net.name)) return pruneSheet(renameNet(d, net.name, unusedNet(d.nets)));
  return pruneSheet(d);
}
// Names the wire at a pin. It joins the net of that name; the same name elsewhere is the same net.
export function labelPin(doc, pin, text) {
  const name = cleanText(text);
  if (!name) return doc;
  let d = clone(doc);
  const net = d.nets.find(n => n.pins.includes(pin)),
    group = wiredTo(liveWires(d), pin),
    marks = [...(d.sheet?.labels || []).filter(p => !group.has(p)), pin];
  d.sheet = { ...d.sheet, labels: marks };
  if (!net) {
    const target = d.nets.find(n => n.name === name);
    if (target) target.pins.push(pin);
    else d.nets.push({ name, pins: [pin] });
    d.routes = keepManual(d.routes);
  } else if (net.name !== name) {
    const target = d.nets.find(n => n.name === name);
    if (group.size >= net.pins.length) {
      d = renameNet(d, net.name, name);
      if (target) d.routes = keepManual(d.routes);
    } else {
      net.pins = net.pins.filter(p => !group.has(p));
      if (target) target.pins.push(...group);
      else d.nets.push({ name, pins: [...group] });
      if (net.pins.length === 1 && !marks.includes(net.pins[0])) d.nets.splice(d.nets.indexOf(net), 1);
      d.routes = keepManual(d.routes);
    }
  }
  return pruneSheet(d);
}

// A free place on the board where no pin touches another. The board grows until there is one.
function freePlace(doc, cat, id) {
  const rot = doc.board.strip ? stripRot(cat.get(id)) : 0;
  for (let board = doc.board; ; board = resized(board, Math.min(120, board.cols + 6), Math.min(80, board.rows + 4))) {
    const d = { ...doc, board };
    for (let y = 1; y < board.rows; y++)
      for (let x = 1; x < board.cols; x++) {
        const part = { ref: '?', id, x, y, rot };
        if (fits(d, cat, part) && !links(d, cat, part).length && pinHoles(part, cat).length)
          return { board, x, y, rot };
      }
    if (board.cols >= 120 && board.rows >= 80) return null;
  }
}
// Adds a part at (x, y) of the sheet. It gets a place on the board too; nothing is connected.
// Returns { doc, ref } or { error }.
export function addFromSheet(doc, cat, id, x, y, options) {
  const spot = freePlace(doc, cat, id);
  if (!spot) return { error: 'There is no room left on the board.' };
  const d = addPart({ ...fixed(doc, cat, options), board: spot.board }, cat, id, spot.x, spot.y, spot.rot),
    ref = d.parts.at(-1).ref;
  d.sheet.symbols[ref] = [onGrid(x, LEFT), onGrid(y, TOP), 0];
  return { doc: d, ref };
}
