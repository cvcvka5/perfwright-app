// Reads a KiCad netlist (Schematic Editor: File > Export > Netlist) and lays it out on perfboard.
import { newDoc, nextRef, bodyRect, withRoutes } from './doc.mjs';
import { autoPlace } from './place.mjs';
import { route } from './route.mjs';
import { drc } from './checks.mjs';
import { cleanText } from './util.mjs';

export const isKicad = text => /^\s*\(export\b/.test(text);
// S-expressions as nested arrays of strings
export function readSexpr(text) {
  if (text.length > 5e6) throw new Error('This netlist is too large.');
  const root = [],
    stack = [root],
    re = /\s*(?:([()])|"((?:[^"\\]|\\.)*)"|([^\s()"]+))/gy;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] === '(') {
      const a = [];
      stack.at(-1).push(a);
      stack.push(a);
      if (stack.length > 60) throw new Error('This is not a KiCad netlist.');
    } else if (m[1] === ')') {
      stack.pop();
      if (!stack.length) throw new Error('This is not a KiCad netlist.');
    } else stack.at(-1).push(m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[3]);
  }
  if (stack.length !== 1) throw new Error('This netlist is cut off.');
  return root[0];
}
const kids = (n, tag) => (n || []).filter(x => Array.isArray(x) && x[0] === tag),
  kid = (n, tag) => kids(n, tag)[0],
  word = (n, tag) => String(kid(n, tag)?.[1] ?? '');
export function readNetlist(text) {
  const top = readSexpr(text);
  if (top?.[0] !== 'export') throw new Error('This is not a KiCad netlist.');
  const comps = kids(kid(top, 'components'), 'comp').map(c => ({
    ref: word(c, 'ref'),
    value: word(c, 'value'),
    footprint: word(c, 'footprint'),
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
  [/^Crystal(_Small)?$/, 'crystal-hc49'],
  [/^Fuse(_Small)?$/, 'fuse-5x20'],
  [/^(Battery(_Cell)?)$/, 'hdr-1x2', 'a 2-pin header for the battery'],
  [/^Arduino_Nano/, 'arduino-nano'],
  [/^(RaspberryPi_Pico|Pico)$/i, 'rpi-pico'],
];
// Returns { id, note } or null. `highest` is the largest pin number the nets use.
export function matchPart(c, cat, highest = 0) {
  const size = id => {
    const d = cat.get(id);
    return d && d.pins.length >= highest ? id : null;
  };
  const term = /^Screw_Terminal_01x0?(\d+)$/.exec(c.part),
    one = /^Conn_(?:0?1x)?0?(\d+)(?![\dx])/i.exec(c.part),
    two = /^Conn_0?2x0?(\d+)/i.exec(c.part);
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

// Returns { doc, notes, skipped: [{ ref, what, why }], failed: [net] }
export function importKicad(text, cat) {
  const { comps, nets } = readNetlist(text),
    notes = [],
    skipped = [],
    pinsOf = new Map(),
    refs = new Map(),
    pinMap = new Map();
  for (const n of nets) for (const x of n.nodes) (pinsOf.get(x.ref) || pinsOf.set(x.ref, []).get(x.ref)).push(x);
  if (comps.length > 150) throw new Error(`This netlist has ${comps.length} parts. Perfwright can take up to 150.`);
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
    d.parts.push({ ref, id: m.id, x: 0, y: 0, rot: 0, ...(value ? { value } : {}) });
    refs.set(c.ref, ref);
    pinMap.set(c.ref, map);
    if (m.note) notes.push(`${c.ref} (${c.part}) became ${m.note}.`);
  }
  if (!d.parts.length) throw new Error('None of the parts in this netlist are in the catalogue.');
  for (const n of nets) {
    const pins = [
      ...new Set(n.nodes.filter(x => pinMap.has(x.ref)).map(x => `${refs.get(x.ref)}.${pinMap.get(x.ref).get(x.pin)}`)),
    ];
    if (pins.length < 2) continue;
    let name = netName(n.name);
    for (let k = 2; d.nets.some(q => q.name === name); k++) name = netName(n.name).slice(0, 36) + '_' + k;
    d.nets.push({ name, pins });
  }
  // start with about three times the area of the parts, and enlarge until it places and routes
  const area = d.parts.reduce((s, p) => {
    const r = bodyRect(p, cat);
    return s + (r.x1 - r.x0 + 2) * (r.y1 - r.y0 + 2);
  }, 0);
  let best = null;
  for (let grow = 2.2; grow < 12; grow *= 1.5) {
    const cols = Math.min(120, Math.max(20, Math.ceil(Math.sqrt(area * grow * 1.6)))),
      rows = Math.min(80, Math.max(14, Math.ceil(cols / 1.6)));
    const placed = autoPlace({ ...d, board: { cols, rows, maxH: 0 } }, cat, {
        iters: Math.min(20000, 400 * d.parts.length + 1500),
      }),
      r = route(placed, cat),
      bad = drc(placed, cat).filter(x => x.sev === 'error').length + r.failed.length;
    if (!best || bad < best.bad) best = { bad, doc: withRoutes(placed, r.routes), failed: r.failed };
    if (!bad || cols === 120) break;
  }
  return { doc: best.doc, notes, skipped, failed: best.failed };
}
