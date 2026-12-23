// Reads a KiCad netlist (Schematic Editor: File > Export > Netlist) and lays it out on perfboard.
import { arrange, MOST_PARTS } from './arrange.mjs';
import { allPins, keepManual, newDoc, nextRef, unusedNet, withRoutes } from './doc.mjs';
import { relabel } from './copper.mjs';
import { canGrow, resized } from './mounts.mjs';
import { route } from './route.mjs';
import { pruneSheet, renameOnSheet } from './sheet.mjs';
import { snap } from './smart.mjs';
import { stripRot } from './strip.mjs';
import { clone, cleanText } from './util.mjs';

export const isKicad = text => /^\s*\(export\b/.test(text);
// S-expressions as nested arrays of strings
export function readSexpr(text, what = 'netlist') {
  if (text.length > 2e7 || (what === 'netlist' && text.length > 5e6)) throw new Error(`This ${what} is too large.`);
  const root = [],
    stack = [root],
    re = /\s*(?:([()])|"((?:[^"\\]|\\.)*)"|([^\s()"]+))/gy;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] === '(') {
      const a = [];
      stack.at(-1).push(a);
      stack.push(a);
      if (stack.length > 60) throw new Error(`This is not a KiCad ${what}.`);
    } else if (m[1] === ')') {
      stack.pop();
      if (!stack.length) throw new Error(`This is not a KiCad ${what}.`);
    } else stack.at(-1).push(m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[3]);
  }
  if (stack.length !== 1) throw new Error(`This ${what} is cut off.`);
  return root[0];
}
const kids = (n, tag) => (n || []).filter(x => Array.isArray(x) && x[0] === tag),
  kid = (n, tag) => kids(n, tag)[0],
  word = (n, tag) => String(kid(n, tag)?.[1] ?? '');
// The number KiCad gives a symbol for good, so it can be followed when references change.
// Sheets that are used twice share it, so the sheet's own path goes in front.
function lasting(c) {
  const own = (kid(c, 'tstamps') || []).slice(1).sort()[0],
    id = own && (word(kid(c, 'sheetpath'), 'tstamps') || '/') + own;
  return id && /^[\w/-]{1,200}$/.test(id) ? id : undefined;
}
export function readNetlist(text) {
  const top = readSexpr(text);
  if (top?.[0] !== 'export') throw new Error('This is not a KiCad netlist.');
  const comps = kids(kid(top, 'components'), 'comp').map(c => ({
    ref: word(c, 'ref'),
    value: word(c, 'value'),
    footprint: word(c, 'footprint'),
    uid: lasting(c),
    lib: word(kid(c, 'libsource'), 'lib'),
    part: word(kid(c, 'libsource'), 'part'),
  }));
  const nets = kids(kid(top, 'nets'), 'net').map(n => ({
    name: word(n, 'name'),
    nodes: kids(n, 'node').map(x => ({ ref: word(x, 'ref'), pin: word(x, 'pin'), fn: word(x, 'pinfunction') })),
  }));
  if (!comps.length) throw new Error('This netlist has no parts.');
  return { comps, nets };
}

const norm = s =>
  String(s)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
// symbols that stand for any part of a kind: [pattern on the symbol name, catalogue id, note]
const GENERIC = [
  [/^R(_Small|_US|_Small_US|_\d+)?$/i, 'res-quarter'],
  [/^(C_Polarized|CP|C_Polarised)/i, 'cap-elec-16'],
  [/^(C(_?Small|_\d+)?|CAP)$/i, 'cap-disc'],
  [/^(L(_Small|_Core.*)?|INDUCTOR)$/i, 'ind-axial'],
  [/^LED(_Small)?$/i, 'led-5mm'],
  [/^D(_Small|_ALT|_\d+)?$/, '1n4148', 'an ordinary 1N4148 diode'],
  [/^D_Schottky/, '1n5819', 'a 1N5819 Schottky diode'],
  [/^(Jumper(_2_Open)?|JUMPER)$/, 'hdr-1x2', 'a 2-pin header'],
  [/^(R_Potentiometer|POT|R_POT)/, 'pot-trimmer-3296'],
  [/^SW_(Push|MEC_5G)$/i, 'tact-6x6'],
  [/^SW_SPDT/, 'slide-spdt'],
  [/^Crystal(_Small)?$/i, 'crystal-hc49'],
  [/^Fuse(_Small)?$/i, 'fuse-5x20'],
  [/^DIODESCH$/i, '1n5819', 'a 1N5819 Schottky diode'],
  [/^(Battery(_Cell)?)$/, 'hdr-1x2', 'a 2-pin header for the battery'],
  [/^Arduino_Nano/, 'arduino-nano'],
  [/^(RaspberryPi_Pico|Pico)$/i, 'rpi-pico'],
  [/^RaspberryPi_Pico_W$/i, 'rpi-pico-w'],
  [/^RaspberryPi_Pico_?2$/i, 'rpi-pico-2'],
  [/^RaspberryPi_Pico_?2_?W$/i, 'rpi-pico-2-w'],
  [/^Raspberry_Pi_/i, 'rpi-4-b'],
];
// Returns { id, note } or null. `highest` is the largest pin number the nets use.
export function matchPart(c, cat, highest = 0) {
  const size = id => {
    const d = cat.get(id);
    return d && d.pins.length >= highest ? id : null;
  };
  const term = /^Screw_Terminal_01x0?(\d+)$/.exec(c.part),
    one = /^Conn_(?:0?1x)?0?(\d+)(?![\dx])/i.exec(c.part),
    two = /^Conn_0?2x0?(\d+)/i.exec(c.part) || /^CONN_(\d+)X2$/i.exec(c.part);
  if (term) return size(`terminal-${term[1]}-508`) && { id: `terminal-${term[1]}-508` };
  if (one) return size(`hdr-1x${one[1]}`) && { id: `hdr-1x${one[1]}` };
  if (two) return size(`hdr-2x${two[1]}`) && { id: `hdr-2x${two[1]}` };
  // a real part number, in the value or the symbol: exact first, then with a package suffix (NE555P, LM358N)
  for (const want of [c.value, c.part]
    .flatMap(s => [norm(s), norm(s.replace(/_(TO|SOT|SOIC|DIP|SO|TSSOP)-?\d+.*$/i, ''))])
    .flatMap(w => {
      const bare = w.replace(/^(LM|MC|UA|L)(?=78|79)/, '').replace(/^Q(?=2N)/, '');
      return [w, bare, bare + 'A'];
    })) {
    if (want.length < 4) continue;
    const exact = cat.parts.find(p => (norm(p.id) === want || norm(p.name) === want) && p.pins.length >= highest);
    if (exact) return { id: exact.id };
    const stem = cat.parts
      .filter(
        p =>
          norm(p.id).length >= 5 &&
          /\d/.test(p.id) &&
          want.startsWith(norm(p.id)) &&
          want.length - norm(p.id).length <= 3 &&
          p.pins.length >= highest,
      )
      .sort((a, b) => b.id.length - a.id.length)[0];
    if (stem) return { id: stem.id };
  }
  // the other 74 families have the same pins for the same number
  const family = /^(?:SN)?74(?:LS|HCT|HC|AHCT|AHC|ACT|AC|ALS|F|S)?(\d{2,4})[A-Z]{0,2}$/.exec(norm(c.value)),
    hc = family && size(`74hc${family[1]}`);
  if (hc) return { id: hc, note: `${cat.get(hc).name}: same pins, check the voltage levels` };
  const g = GENERIC.find(([re]) => re.test(c.part));
  return g && size(g[1]) ? { id: g[1], note: g[2] } : null;
}

const ALIAS = { VI: 'IN', VO: 'OUT', RESET: 'RST', ANODE: 'A', CATHODE: 'K', NRST: 'RST' };
const names = s =>
  String(s)
    .replace(/~\{([^}]*)\}/g, '$1')
    .split('/')
    .map(x => {
      const n = x
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .replace(/^GPIO(\d+)$/, 'GP$1');
      return n.length > 1 || /^[A-Z]$/.test(n) ? n : '';
    })
    .filter(Boolean);
// KiCad's pin numbers for parts that have two or three legs and no useful pin names
const BY_NUMBER = { led: ['K', 'A'], diode: ['K', 'A'], '+': ['+', '-'], tact: ['A1', 'B1'] };
// nodes: [{ pin, fn }] of one part. Returns Map(kicad pin -> catalogue pin number); pins that cannot be placed are left out.
export function mapPins(def, nodes) {
  const out = new Map(),
    used = new Set(),
    take = q => {
      if (q) used.add(q.n);
      return q;
    };
  const chip = /^dip\d/.test(def.fp) || /^own-/.test(def.id),
    numbered =
      chip ||
      def.pins.every((q, i) => q.name === String(i + 1)) ||
      /^(pot|bourns|slide|toggle|dc-jack)/.test(def.id) ||
      def.pins.some(q => q.name === String(q.n));
  const legs =
    BY_NUMBER[def.cat] && def.pins.length === 2
      ? BY_NUMBER[def.cat]
      : def.pins[0].name === '+'
        ? BY_NUMBER['+']
        : /^tact/.test(def.id)
          ? BY_NUMBER.tact
          : null;
  for (const { pin, fn } of nodes) {
    const k = +pin;
    let q = null;
    if (numbered && Number.isInteger(k)) q = def.pins.find(x => x.n === k);
    if (!q)
      for (const w of names(fn)) {
        const same = def.pins.filter(x => {
          const n = x.name.toUpperCase();
          return n === w || n === ALIAS[w] || ALIAS[n] === w;
        });
        q = same.find(x => !used.has(x.n)) || same[0];
        if (q) break;
      }
    if (!q && legs && legs[k - 1]) q = def.pins.find(x => x.name === legs[k - 1]);
    if (!q && !fn && def.pins.length === 2) q = def.pins.find(x => x.n === k);
    if (take(q)) out.set(pin, q.n);
  }
  return out;
}
const netName = raw => {
  const n = raw
    .replace(/^Net-\((.*)\)$/, '$1')
    .split('/')
    .pop()
    .replace(/~\{([^}]*)\}/g, 'n$1');
  return cleanText(n) || 'N';
};

// What the netlist describes, not yet placed: { d, notes, skipped: [{ ref, what, why }] }
// source: the text of a netlist, or { comps, nets } as read from a schematic
function readDesign(source, cat) {
  const kind = typeof source === 'string' ? 'netlist' : 'schematic',
    { comps, nets } = typeof source === 'string' ? readNetlist(source) : source,
    notes = [],
    skipped = [],
    pinsOf = new Map(),
    refs = new Map(),
    pinMap = new Map();
  for (const n of nets) for (const x of n.nodes) (pinsOf.get(x.ref) || pinsOf.set(x.ref, []).get(x.ref)).push(x);
  if (comps.length > MOST_PARTS)
    throw new Error(`This ${kind} has ${comps.length} parts. Perfwright can take up to ${MOST_PARTS}.`);
  let d = newDoc(40, 24);
  for (const c of comps) {
    if (
      /^(MountingHole|Mounting_Hole|Fiducial|TestPoint|Logo)/i.test(c.part) ||
      /^mounting.?hole/i.test(c.value) ||
      /^#/.test(c.ref)
    )
      continue;
    const nodes = pinsOf.get(c.ref) || [],
      what = [c.ref, c.value, c.part !== c.value && `(${c.part})`].filter(Boolean).join(' ');
    const m = matchPart(c, cat, Math.max(0, ...nodes.map(x => +x.pin).filter(Number.isInteger)));
    if (!m) {
      skipped.push({ ref: c.ref, what, why: 'not in the catalogue' });
      continue;
    }
    const def = cat.get(m.id),
      map = mapPins(def, nodes),
      lost = nodes.filter(x => !map.has(x.pin));
    if (lost.length) {
      skipped.push({
        ref: c.ref,
        what,
        why: `its pin${lost.length > 1 ? 's' : ''} ${lost.map(x => x.fn || x.pin).join(', ')} do not match ${def.name}`,
      });
      continue;
    }
    const ref =
      /^[A-Za-z]{1,6}\d{1,4}$/.test(c.ref) && !d.parts.some(p => p.ref === c.ref) ? c.ref : nextRef(d, cat, m.id);
    const value =
      /^(res|cap|ind|pot|led|crystal|fuse)/.test(m.id) && !/^(R|C|L|LED|CP?)$/i.test(c.value) ? cleanText(c.value) : '';
    d.parts.push({ ref, id: m.id, x: 0, y: 0, rot: 0, ...(value ? { value } : {}), ...(c.uid ? { uid: c.uid } : {}) });
    refs.set(c.ref, ref);
    pinMap.set(c.ref, map);
    if (m.note) notes.push(`${c.ref} (${c.part}) became ${m.note}.`);
  }
  if (!d.parts.length) throw new Error(`None of the parts in this ${kind} are in the catalogue.`);
  for (const n of nets) {
    const pins = [
      ...new Set(n.nodes.filter(x => pinMap.has(x.ref)).map(x => `${refs.get(x.ref)}.${pinMap.get(x.ref).get(x.pin)}`)),
    ];
    if (pins.length < 2) continue;
    let name = netName(n.name);
    for (let k = 2; d.nets.some(q => q.name === name); k++) name = netName(n.name).slice(0, 36) + '_' + k;
    d.nets.push({ name, pins });
  }
  return { d, notes, skipped };
}
// Returns { doc, notes, skipped, failed: [net] }
export function importKicad(source, cat) {
  const { d, notes, skipped } = readDesign(source, cat),
    { doc, failed } = arrange(d, cat);
  return { doc, notes, skipped, failed };
}
// Is this netlist a newer version of the board? Yes if half of its parts are already on it.
export function isUpdateOf(doc, source, cat) {
  const { d } = readDesign(source, cat),
    same = d.parts.filter(p => doc.parts.some(q => q.ref === p.ref && q.id === p.id));
  return same.length > 0 && same.length * 2 >= d.parts.length;
}

const holes = routes =>
  new Set([...routes.traces.flatMap(t => t.cells), ...routes.wires.flatMap(w => [w.a, w.b])].map(String));
// a free spot near the parts it connects to; the board grows until there is one
function place(doc, part, cat) {
  const refs = new Set(doc.nets.filter(n => n.pins.some(p => p.startsWith(part.ref + '.'))).flatMap(n => n.pins)),
    near = allPins(doc, cat).filter(p => refs.has(p.id)),
    mid = (k, size) => Math.round(near.length ? near.reduce((sum, p) => sum + p[k], 0) / near.length : size / 2),
    rot = doc.board.strip ? stripRot(cat.get(part.id)) : 0,
    taken = holes(doc.routes);
  for (let board = doc.board; ; board = resized(board, Math.min(120, board.cols + 6), Math.min(80, board.rows + 4))) {
    const spot = snap(
      { ...doc, board },
      cat,
      part.id,
      mid('x', board.cols),
      mid('y', board.rows),
      rot,
      part.ref,
      taken,
    );
    if (spot) return { board, part: { ...part, x: spot.x, y: spot.y, rot: spot.rot } };
    if (!canGrow(board)) throw new Error(`There is no room left on the board for ${part.ref}.`);
  }
}
// Gives the parts of the board the references the netlist has for them now.
function renumber(old, parts) {
  const byUid = new Map(old.parts.filter(p => p.uid).map(p => [p.uid, p])),
    to = new Map(),
    renamed = [];
  for (const p of parts) {
    const q = byUid.get(p.uid);
    if (q && q.ref !== p.ref) to.set(q.ref, p.ref);
  }
  const targets = new Set(to.values()),
    used = new Set([...old.parts, ...parts].map(p => p.ref));
  renamed.push(...[...to].map(([from, now]) => `${from} is now ${now}`));
  // a part in the way, added by hand or gone from the netlist, moves to a free reference
  for (const p of old.parts) {
    if (to.has(p.ref) || !targets.has(p.ref)) continue;
    const letters = p.ref.replace(/\d+$/, '');
    let n = 1;
    while (used.has(letters + n)) n++;
    used.add(letters + n);
    to.set(p.ref, letters + n);
    renamed.push(`${p.ref} is now ${letters + n}`);
  }
  const now = ref => to.get(ref) || ref,
    board = clone(old);
  for (const p of board.parts) {
    p.ref = now(p.ref);
    if (p.for) p.for = now(p.for);
  }
  for (const n of board.nets) n.pins = n.pins.map(pin => pin.replace(/^[^.]+/, now));
  if (board.sheet) board.sheet = renameOnSheet(board.sheet, now);
  if (board.enclosure)
    board.enclosure.place = Object.fromEntries(
      Object.entries(board.enclosure.place).map(([ref, at]) => [now(ref), at]),
    );
  return { board, renamed };
}
// Connections between parts that stayed, which the new nets no longer make
function parted(before, after, stayed) {
  const netOf = new Map(after.flatMap((n, i) => n.pins.map(pin => [pin, i])));
  return before.flatMap(n => {
    const pins = n.pins.filter(pin => stayed.has(pin.split('.')[0])),
      [first, ...rest] = pins,
      lost = rest.filter(pin => netOf.get(pin) === undefined || netOf.get(pin) !== netOf.get(first));
    return lost.length ? [`${first} and ${lost.join(', ')}`] : [];
  });
}
// The board as it is, brought up to a newer netlist. Placed parts and hand-laid copper stay.
// Parts the netlist does not know stay too, because they may be your own work; they are named in `extra`.
// Returns { doc, notes, skipped, failed, added: [ref], replaced: [ref], extra: [ref], renamed, dropped }
export function updateFromKicad(before, source, cat) {
  const { d, notes, skipped } = readDesign(source, cat),
    { board: old, renamed } = renumber(before, d.parts),
    was = new Map(old.parts.map(p => [p.ref, p])),
    wanted = new Set(d.parts.map(p => p.ref)),
    added = [],
    replaced = [],
    fresh = [];
  const kept = [];
  for (const p of d.parts) {
    const q = was.get(p.ref);
    if (q?.id === p.id) kept.push({ ...q, ...(p.value ? { value: p.value } : {}), ...(p.uid ? { uid: p.uid } : {}) });
    else {
      fresh.push(p);
      (q ? replaced : added).push(p.ref);
    }
  }
  const extras = old.parts.filter(p => !wanted.has(p.ref)),
    extra = extras.map(p => p.ref),
    isExtra = pin => extra.includes(pin.split('.')[0]),
    nets = d.nets;
  // connections made by hand to those extra parts carry over to the net they belonged to
  for (const n of old.nets) {
    const own = n.pins.filter(isExtra);
    if (!own.length) continue;
    const to = nets.find(q => q.pins.some(pin => n.pins.includes(pin)));
    if (to) to.pins.push(...own);
    else if (own.length > 1) nets.push({ name: unusedNet(nets), pins: own });
  }
  // keep the order of the parts on the board, so an unchanged netlist changes nothing
  const order = new Map(old.parts.map((p, i) => [p.ref, i]));
  let doc = {
    ...clone(old),
    parts: clone([...kept, ...extras]).sort((a, b) => order.get(a.ref) - order.get(b.ref)),
    nets,
    routes: keepManual(old.routes),
  };
  for (const p of fresh) {
    const { board, part } = place(doc, p, cat);
    doc = { ...doc, board, parts: [...doc.parts, part] };
  }
  doc = relabel(doc, cat);
  let failed = [];
  // a board that had no copper yet is left without
  if (old.routes.traces.length + old.routes.wires.length) {
    const r = route(doc, cat);
    doc = withRoutes(doc, r.routes);
    failed = r.failed;
  }
  doc = pruneSheet(doc); // wires of the schematic that the netlist no longer makes
  const dropped = parted(old.nets, nets, new Set(kept.map(p => p.ref)));
  return { doc, notes, skipped, failed, added, replaced, extra, renamed, dropped };
}
