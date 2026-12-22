import { artBody, bandNames } from './art.mjs';
// Perfwright engine: pure functions, no DOM. Units are board holes (2.54 mm pitch).
// A document is { board:{cols,rows,maxH}, parts:[{ref,id,x,y,rot,value?}], nets:[{name,pins:["U1.3",..]}], routes:{traces,wires} }.

export const PITCH = 2.54;
const key = (x, y) => x + ',' + y;
const rotXY = (dx, dy, rot) => [[dx, dy], [-dy, dx], [-dx, -dy], [dy, -dx]][((rot % 4) + 4) % 4];

export function makeCatalog(json) {
  const byId = new Map(json.parts.map(p => [p.id, p]));
  return { parts: json.parts, byId, get: id => byId.get(id) };
}

// With board.strip every row is a copper strip, and routes.cuts lists the holes where a strip is broken; see strip.mjs.
import { stripRoute, stripPlace, stripShorts, segments } from './strip.mjs';
export const newDoc = (cols = 40, rows = 24) => ({ board: { cols, rows, maxH: 0 }, parts: [], nets: [], routes: { traces: [], wires: [] } });
export const clone = d => JSON.parse(JSON.stringify(d));

// ---- geometry ----
export function pinHoles(part, cat) {
  const def = cat.get(part.id);
  return def.pins.map((p, i) => {
    const [dx, dy] = rotXY(def.g.pins[i][0], def.g.pins[i][1], part.rot || 0);
    return { ref: part.ref, pin: p.n, name: p.name, role: p.role, x: part.x + dx, y: part.y + dy, id: part.ref + '.' + p.n };
  });
}
export function bodyRect(part, cat) {
  const b = cat.get(part.id).g.body, c = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => rotXY(x, y, part.rot || 0));
  const xs = c.map(q => q[0]), ys = c.map(q => q[1]);
  return { x0: part.x + Math.min(...xs), y0: part.y + Math.min(...ys), x1: part.x + Math.max(...xs), y1: part.y + Math.max(...ys) };
}
const overlap = (a, b) => a.x0 < b.x1 - 0.05 && b.x0 < a.x1 - 0.05 && a.y0 < b.y1 - 0.05 && b.y0 < a.y1 - 0.05;

export function netMap(doc) { const m = new Map(); for (const n of doc.nets) for (const p of n.pins) m.set(p, n.name); return m; }
export function allPins(doc, cat) { return doc.parts.flatMap(p => pinHoles(p, cat)); }
export function nextRef(doc, cat, id) {
  const def = cat.get(id); const pre = refPrefix(def); let n = 1;
  const used = new Set(doc.parts.map(p => p.ref)); while (used.has(pre + n)) n++; return pre + n;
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

// ---- editing (all return a new document) ----
export function addPart(doc, cat, id, x, y, rot = 0, value) {
  const d = clone(doc); d.parts.push({ ref: nextRef(d, cat, id), id, x, y, rot, ...(value ? { value } : {}) }); return d;
}
export const keepManual = r => ({ traces: r.traces.filter(t => t.manual), wires: r.wires.filter(w => w.manual), ...(r.cuts ? { cuts: r.cuts.filter(c => c.manual) } : {}) });
const unusedNet = nets => { let i = 1; while (nets.some(n => n.name === 'N' + i)) i++; return 'N' + i; };
export function connect(doc, a, b) {
  const d = clone(doc); const na = d.nets.find(n => n.pins.includes(a)), nb = d.nets.find(n => n.pins.includes(b));
  if (na && nb) { if (na === nb) return d; na.pins.push(...nb.pins); d.nets.splice(d.nets.indexOf(nb), 1); }
  else if (na) na.pins.push(b); else if (nb) nb.pins.push(a);
  else d.nets.push({ name: unusedNet(d.nets), pins: [a, b] });
  d.routes = keepManual(d.routes); return d;
}
export const cleanText = s => String(s ?? '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 40);
export function renameNet(doc, from, to) {
  const d = clone(doc), name = cleanText(to), n = d.nets.find(q => q.name === from); if (!n || !name || name === from) return d;
  const other = d.nets.find(q => q.name === name);
  if (other) { other.pins.push(...n.pins); d.nets.splice(d.nets.indexOf(n), 1); } else n.name = name;
  for (const c of [...d.routes.traces, ...d.routes.wires]) if (c.net === from) c.net = name;
  return d;
}
export function nameNet(doc, pin, name) { const n = doc.nets.find(q => q.pins.includes(pin)); return n ? renameNet(doc, n.name, name) : clone(doc); }
export function removePart(doc, ref) {
  const d = clone(doc); d.parts = d.parts.filter(p => p.ref !== ref);
  for (const n of d.nets) n.pins = n.pins.filter(p => !p.startsWith(ref + '.'));
  d.nets = d.nets.filter(n => n.pins.length > 1); d.routes = keepManual(d.routes); return d;
}

// ---- hand wiring ----
// Which holes are electrically joined by copper. Returns find(holeKey) -> group id.
function copperGroups(routes, strips = []) {
  const par = new Map(); const find = k => { if (!par.has(k)) par.set(k, k); while (par.get(k) !== k) { par.set(k, par.get(par.get(k))); k = par.get(k); } return k; };
  const uni = (a, b) => par.set(find(a), find(b));
  for (const t of routes.traces) for (let i = 1; i < t.cells.length; i++) uni(key(...t.cells[i - 1]), key(...t.cells[i]));
  for (const w of routes.wires) uni(key(...w.a), key(...w.b));
  for (const s of strips) for (let x = s.x0 + 1; x <= s.x1; x++) uni(key(x - 1, s.y), key(x, s.y));
  return find;
}
const headKey = c => key(...(c.cells ? c.cells[0] : c.a));
// Each conductor takes the name of the one net its copper reaches; '' when it reaches none or several.
export function relabel(doc, cat) {
  const d = clone(doc), find = copperGroups(d.routes, d.board.strip ? segments(d) : []), nm = netMap(d), nets = new Map();
  for (const p of allPins(d, cat)) { const n = nm.get(p.id); if (!n) continue; const g = find(key(p.x, p.y)); (nets.get(g) || nets.set(g, new Set()).get(g)).add(n); }
  for (const c of [...d.routes.traces, ...d.routes.wires]) { const s = nets.get(find(headKey(c))); if (c.manual) c.net = s?.size === 1 ? [...s][0] : ''; }
  return d;
}
// Orthogonal pad-to-pad path, horizontal leg first.
export function lPath([x, y], [tx, ty]) { const out = [[x, y]]; while (x !== tx) { x += Math.sign(tx - x); out.push([x, y]); } while (y !== ty) { y += Math.sign(ty - y); out.push([x, y]); } return out; }
export function addConductor(doc, cat, kind, [a, b]) {
  const { cols, rows } = doc.board; const inside = ([x, y]) => x >= 0 && y >= 0 && x < cols && y < rows;
  if (!inside(a) || !inside(b) || key(...a) === key(...b)) return clone(doc);
  const d = clone(doc); const c = kind === 'wire' ? { net: '', a: [...a], b: [...b], manual: true } : { net: '', cells: lPath(a, b), manual: true };
  d.routes[kind === 'wire' ? 'wires' : 'traces'].push(c);
  // Wiring pins together by hand also declares them as one net, unless that would merge two existing nets.
  const find = copperGroups(d.routes, d.board.strip ? segments(d) : []), g = find(headKey(c)), nm = netMap(d);
  const pins = allPins(d, cat).filter(p => find(key(p.x, p.y)) === g); const names = [...new Set(pins.map(p => nm.get(p.id)).filter(Boolean))];
  const loose = pins.filter(p => !nm.get(p.id)).map(p => p.id);
  if (names.length === 1) d.nets.find(n => n.name === names[0]).pins.push(...loose);
  else if (!names.length && loose.length > 1) d.nets.push({ name: unusedNet(d.nets), pins: loose });
  return relabel(d, cat);
}
export function removeConductor(doc, cat, kind, index) { const d = clone(doc); d.routes[{ wire: 'wires', trace: 'traces', cut: 'cuts' }[kind]].splice(index, 1); return relabel(d, cat); }

// Project files are untrusted input: keep only known fields, bounded numbers and markup-free strings.
export function parseProject(text, cat) {
  const j = typeof text === 'string' ? JSON.parse(text) : text; const fail = what => { throw new Error('Not a valid Perfwright project: ' + what); };
  const int = (v, lo, hi, what) => Number.isInteger(v) && v >= lo && v <= hi ? v : fail(what);
  const list = (v, max, what) => Array.isArray(v) && v.length <= max ? v : fail(what);
  if (!j?.board) fail('no board');
  const hole = c => [int(list(c, 2, 'hole')[0], 0, 199, 'hole'), int(c[1], 0, 199, 'hole')];
  const d = { board: { cols: int(j.board.cols, 6, 120, 'board size'), rows: int(j.board.rows, 6, 80, 'board size'), maxH: Number(j.board.maxH) || 0 }, parts: [], nets: [], routes: { traces: [], wires: [] } };
  for (const p of list(j.parts, 1000, 'parts')) {
    if (!cat.get(p.id)) fail('unknown part ' + cleanText(p.id));
    const q = { ref: /^[A-Za-z]{1,6}\d{1,4}$/.test(p.ref) ? p.ref : fail('part reference'), id: p.id, x: int(p.x, -200, 200, 'position'), y: int(p.y, -200, 200, 'position'), rot: int(p.rot ?? 0, 0, 3, 'rotation') };
    if (p.value != null) q.value = cleanText(p.value);
    if (/^[A-Za-z]{1,6}\d{1,4}$/.test(p.for)) q.for = p.for; if (p.supply === 'VCC' || p.supply === '3V3') q.supply = p.supply; d.parts.push(q);
  }
  for (const n of list(j.nets, 2000, 'nets')) d.nets.push({ name: cleanText(n.name) || unusedNet(d.nets), pins: list(n.pins, 2000, 'net pins').map(x => /^[A-Za-z]{1,6}\d{1,4}\.\d{1,3}$/.test(x) ? x : fail('pin id')) });
  const meta = c => ({ net: cleanText(c.net), ...(c.manual ? { manual: true } : {}) });
  for (const t of list(j.routes?.traces ?? [], 5000, 'traces')) d.routes.traces.push({ ...meta(t), cells: list(t.cells, 2000, 'trace').map(hole) });
  for (const w of list(j.routes?.wires ?? [], 5000, 'wires')) d.routes.wires.push({ ...meta(w), a: hole(w.a), b: hole(w.b) });
  if (j.board.strip === true) { d.board.strip = true; d.routes.cuts = list(j.routes?.cuts ?? [], 5000, 'track cuts').map(c => ({ x: int(c?.x, 0, 199, 'track cut'), y: int(c?.y, 0, 199, 'track cut'), ...(c.manual ? { manual: true } : {}) })); }
  if (typeof j.ran === 'string' && /^[a-z0-9]{1,10}$/.test(j.ran)) d.ran = j.ran;
  if (j.readings && typeof j.readings === 'object') { d.readings = {}; for (const [n, v] of Object.entries(j.readings).slice(0, 2000)) if (v === 'moving' || (Number.isFinite(v) && Math.abs(v) < 1000)) d.readings[cleanText(n)] = v; }
  if (typeof j.sketch === 'string' && j.sketch.length <= 100000) d.sketch = j.sketch;
  if (j.done != null) d.done = list(j.done, 4000, 'build progress').map(k => typeof k === 'string' && k.length <= 20000 ? k : fail('build progress'));
  if (j.name != null) d.name = cleanText(j.name).slice(0, 60);
  return { ...d, format: 1 };
}

export const ROUTE_PROFILES = {
  balanced: { wire: 6, bend: 0.15, maxJump: 12 },
  traces: { wire: 40, bend: 0.05, maxJump: 12 },
  fewbends: { wire: 12, bend: 1.2, maxJump: 10 },
  wires: { wire: 1.2, bend: 0.1, maxJump: 30 },
};
class Heap { constructor() { this.a = []; } push(v, p) { const a = this.a; a.push([p, v]); let i = a.length - 1; while (i) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } } pop() { const a = this.a, t = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (;;) { let m = i; const L = 2 * i + 1, R = L + 1; if (L < a.length && a[L][0] < a[m][0]) m = L; if (R < a.length && a[R][0] < a[m][0]) m = R; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return t[1]; } get size() { return this.a.length; } }

export function route(doc, cat, opts = {}) {
  if (doc.board.strip) return stripRoute(doc, cat);
  const prof = { ...ROUTE_PROFILES[opts.profile || 'balanced'], ...opts };
  const { cols, rows } = doc.board; const nm = netMap(doc);
  const owner = new Map(); // cell -> net name | '#' for unconnected pin holes
  const pinCells = new Map();
  for (const p of allPins(doc, cat)) { const k = key(p.x, p.y); owner.set(k, nm.get(p.id) || '#'); pinCells.set(p.id, [p.x, p.y]); }
  const hand = keepManual(doc.routes), find = copperGroups(hand), group = new Map();
  for (const c of [...hand.traces, ...hand.wires]) for (const q of c.cells || [c.a, c.b]) { const k = key(...q); if (!owner.has(k)) owner.set(k, c.net || '#'); }
  for (const k of new Set([...hand.traces.flatMap(t => t.cells), ...hand.wires.flatMap(w => [w.a, w.b])].map(q => key(...q)))) { const g = find(k); (group.get(g) || group.set(g, []).get(g)).push(k); }
  const joined = k => group.get(find(k)) || [k]; // holes already connected to k by hand
  const traces = [...hand.traces], wires = [...hand.wires], failed = [];
  const order = doc.nets.filter(n => n.pins.length > 1).map(n => {
    const c = n.pins.map(p => pinCells.get(p)).filter(Boolean); const xs = c.map(q => q[0]), ys = c.map(q => q[1]);
    return { n, span: (Math.max(...xs) - Math.min(...xs)) + (Math.max(...ys) - Math.min(...ys)), cells: c };
  }).sort((a, b) => a.span - b.span || a.n.name.localeCompare(b.n.name));
  const free = (x, y, net) => x >= 0 && y >= 0 && x < cols && y < rows && (!owner.has(key(x, y)) || owner.get(key(x, y)) === net);
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const { n, cells } of order) {
    if (cells.length < 2) continue;
    const mine = new Set(joined(key(...cells[0]))); let ok = true;
    // Connect the nearest remaining pin each round (Prim order).
    const targets = new Set(cells.slice(1).flatMap(c => joined(key(...c))).filter(k => !mine.has(k)));
    while (targets.size) {
      const start = [...mine].map(k => k.split(',').map(Number));
      const dist = new Map(), prev = new Map(), h = new Heap();
      for (const s of start) { const k = key(...s); dist.set(k, 0); h.push([s[0], s[1], -1], 0); }
      let hit = null;
      while (h.size) {
        const [x, y, dir] = h.pop(); const k = key(x, y), g = dist.get(k);
        if (targets.has(k)) { hit = k; break; }
        const tryTo = (nx, ny, cost, nd, mode) => {
          if (!free(nx, ny, n.name)) return; const nk = key(nx, ny), ng = g + cost;
          if (ng < (dist.get(nk) ?? 1e9)) { dist.set(nk, ng); prev.set(nk, [k, mode]); h.push([nx, ny, nd], ng); }
        };
        D4.forEach(([dx, dy], i) => tryTo(x + dx, y + dy, 1 + (dir >= 0 && dir !== i ? prof.bend : 0), i, 't'));
        if (!opts.noWire) D4.forEach(([dx, dy], i) => { for (let L = 2; L <= prof.maxJump; L++) tryTo(x + dx * L, y + dy * L, prof.wire + L * 0.4, i, 'w'); });
      }
      if (!hit) { ok = false; break; }
      let cur = hit; const path = [];
      while (!mine.has(cur)) { const [pk, mode] = prev.get(cur); path.push([pk, cur, mode]); cur = pk; }
      path.reverse();
      let run = null;
      for (const [a, b, mode] of path) {
        const A = a.split(',').map(Number), B = b.split(',').map(Number);
        if (mode === 'w') { run = null; wires.push({ net: n.name, a: A, b: B }); }
        else { if (!run) { run = { net: n.name, cells: [A] }; traces.push(run); } run.cells.push(B); }
        for (const q of [a, b]) { mine.add(q); if (!owner.has(q)) owner.set(q, n.name); }
      }
      for (const k of joined(hit)) { mine.add(k); targets.delete(k); }
    }
    if (!ok) failed.push(n.name);
  }
  return { routes: { traces, wires }, failed, stats: routeStats({ traces, wires }, failed) };
}
export function routeStats(r, failed = []) {
  const bridges = r.traces.reduce((s, t) => s + t.cells.length - 1, 0);
  const wireLen = r.wires.reduce((s, w) => s + Math.abs(w.a[0] - w.b[0]) + Math.abs(w.a[1] - w.b[1]), 0);
  return { cuts: r.cuts?.length || 0, traces: r.traces.length, bridges, wires: r.wires.length, wireLen, failed: failed.length };
}
export const withRoutes = (doc, routes) => ({ ...clone(doc), routes });

// ---- checks ----
export function lvs(doc, cat) {
  const par = new Map(); const find = k => { while (par.get(k) !== k) { par.set(k, par.get(par.get(k))); k = par.get(k); } return k; };
  const add = k => { if (!par.has(k)) par.set(k, k); return k; };
  const uni = (a, b) => par.set(find(add(a)), find(add(b)));
  const pins = allPins(doc, cat); const nm = netMap(doc);
  for (const p of pins) add(key(p.x, p.y));
  for (const t of doc.routes.traces) for (let i = 1; i < t.cells.length; i++) uni(key(...t.cells[i - 1]), key(...t.cells[i]));
  for (const w of doc.routes.wires) uni(key(...w.a), key(...w.b));
  if (doc.board.strip) for (const s of segments(doc)) for (let x = s.x0 + 1; x <= s.x1; x++) uni(key(x - 1, s.y), key(x, s.y));
  const opens = [], shorts = []; const groupNets = new Map();
  for (const p of pins) { const n = nm.get(p.id); if (!n) continue; const g = find(key(p.x, p.y)); (groupNets.get(g) || groupNets.set(g, new Set()).get(g)).add(n); }
  for (const [, s] of groupNets) if (s.size > 1) shorts.push([...s].sort());
  for (const n of doc.nets) { const g = new Set(n.pins.map(id => { const p = pins.find(q => q.id === id); return p && find(key(p.x, p.y)); })); if (g.size > 1) opens.push({ net: n.name, pieces: g.size }); }
  return { opens, shorts, ok: !opens.length && !shorts.length, matched: doc.nets.length - opens.length };
}

export function drc(doc, cat) {
  const out = []; const { cols, rows, maxH } = doc.board; const seen = new Map();
  const E = (code, msg, refs = []) => out.push({ sev: 'error', code, msg, refs }), W = (code, msg, refs = []) => out.push({ sev: 'warning', code, msg, refs });
  const refs = new Set();
  for (const p of doc.parts) {
    if (!cat.get(p.id)) { E('unknown-part', `${p.ref}: part "${p.id}" is not in the catalogue`, [p.ref]); continue; }
    if (refs.has(p.ref)) E('duplicate-ref', `${p.ref} is used twice`, [p.ref]); refs.add(p.ref);
    for (const h of pinHoles(p, cat)) {
      if (h.x < 0 || h.y < 0 || h.x >= cols || h.y >= rows) E('pin-off-board', `${h.id} sits at (${h.x},${h.y}), outside the ${cols}x${rows} board`, [p.ref]);
      const k = key(h.x, h.y); if (seen.has(k)) E('shared-hole', `${h.id} and ${seen.get(k)} use the same hole (${h.x},${h.y})`, [p.ref]); else seen.set(k, h.id);
    }
    const b = bodyRect(p, cat); if (b.x0 < -0.51 || b.y0 < -0.51 || b.x1 > cols - 0.49 || b.y1 > rows - 0.49) W('body-overhang', `${p.ref} sticks out past the board edge; move it inward or check that your case has room`, [p.ref]);
    const def = cat.get(p.id); if (maxH && def.g.h > maxH) W('too-tall', `${p.ref} is ${def.g.h} mm tall, over the ${maxH} mm limit`, [p.ref]);
  }
  for (let i = 0; i < doc.parts.length; i++) for (let j = i + 1; j < doc.parts.length; j++) {
    const a = doc.parts[i], b = doc.parts[j]; if (!cat.get(a.id) || !cat.get(b.id)) continue;
    if (overlap(bodyRect(a, cat), bodyRect(b, cat))) E('body-overlap', `${a.ref} and ${b.ref} overlap`, [a.ref, b.ref]);
  }
  const nm = netMap(doc); const known = new Set(doc.parts.map(p => p.ref));
  for (const n of doc.nets) for (const pin of n.pins) if (!known.has(pin.split('.')[0])) E('dangling-pin', `net ${n.name} lists ${pin} but that part does not exist`);
  const cellNet = new Map();
  for (const c of [...doc.routes.traces.flatMap(t => t.cells), ...doc.routes.wires.flatMap(w => [w.a, w.b])]) if (c[0] < 0 || c[1] < 0 || c[0] >= cols || c[1] >= rows) E('copper-off-board', `wiring at (${c}) is outside the board`);
  for (const t of doc.routes.traces) if (t.net) for (const c of t.cells) { const k = key(...c), o = cellNet.get(k); if (o && o !== t.net) E('trace-short', `traces of ${o} and ${t.net} meet at (${c})`); cellNet.set(k, t.net); }
  if (doc.board.strip) for (const s of stripShorts(doc, cat)) if (!(nm.get(s.a.id) && nm.get(s.b.id))) E('strip-short', `${s.a.id} and ${s.b.id} share a strip on row ${s.y}; cut it between them or move one part`, [s.a.ref, s.b.ref]);
  const l = lvs(doc, cat); for (const o of l.opens) W('unrouted', `net ${o.net} is in ${o.pieces} separate pieces`); for (const s of l.shorts) E('net-short', `nets ${s.join(' and ')} are joined by copper`);
  return out;
}

const NUMV = s => { const m = /(\d+(?:[.,]\d+)?)\s*v/i.exec(s) || /^(?:\+)?(\d)v(\d)$/i.exec(s) && [0, RegExp.$1 + '.' + RegExp.$2]; return m ? parseFloat(String(m[1]).replace(',', '.')) : null; };
export const railVolts = name => { const m = /^\+?(\d+)V(\d+)?$/i.exec(name); if (m) return parseFloat(m[1] + (m[2] ? '.' + m[2] : '')); return NUMV(name); };
export function parseValue(text, fallback) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*([pnuµmkKMG]|R)?(\d*)/.exec(text || ''); if (!m) return fallback;
  const scale = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, R: 1 }[m[2]] || 1;
  const x = parseFloat(m[1].replace(',', '.') + (m[3] && !m[1].match(/[.,]/) ? '.' + m[3] : '')) * scale;
  return x > 0 ? x : fallback;
}

const LOW_V = /^(rpi-pico|rpi-pico-w|esp32|esp-?01|esp32|seeed-xiao|nodemcu|wemos|esp32-|nrf24|adafruit-.*-3v3|sparkfun-pro-mini-3)/;

export function erc(doc, cat) {
  const out = []; const W = (code, msg, refs = []) => out.push({ sev: 'warning', code, msg, refs }), E = (code, msg, refs = []) => out.push({ sev: 'error', code, msg, refs });
  const pins = allPins(doc, cat); const nm = netMap(doc); const byId = new Map(pins.map(p => [p.id, p]));
  const netPins = new Map(doc.nets.map(n => [n.name, n.pins.map(i => byId.get(i)).filter(Boolean)]));
  const defOf = ref => cat.get(doc.parts.find(p => p.ref === ref).id);
  // contention: two push-pull-looking outputs tied together
  for (const [name, ps] of netPins) {
    const outs = ps.filter(p => p.role === 'out' && !/^(C|DIS|OUT[A-Z]?)$/.test('') && !defOf(p.ref).cat.match(/regulator/));
    const real = outs.filter(p => !/OC|DRAIN|COL/i.test(p.name));
    if (real.length > 1) W('output-contention', `net ${name} ties ${real.length} outputs together (${real.map(p => p.id).join(', ')}); fine only for open-collector or tri-state outputs`, real.map(p => p.ref));
    const srcs = ps.filter(p => p.role === 'power-out' || p.role === 'power-io').length > 1 && ps.filter(p => p.role === 'power-out').length > 1 ? ps.filter(p => p.role === 'power-out') : [];
    if (srcs.length > 1) W('supply-contention', `net ${name} has ${srcs.length} supply outputs (${srcs.map(p => p.id).join(', ')})`, srcs.map(p => p.ref));
  }
  // power pins with no source on their net
  for (const [name, ps] of netPins) {
    const needs = ps.filter(p => p.role === 'power'), gives = ps.filter(p => p.role === 'power-out' || p.role === 'power-io' || (defOf(p.ref).cat === 'connector' && true) || /^(battery|dc-jack|power-)/.test(doc.parts.find(q => q.ref === p.ref).id));
    if (needs.length && !gives.length) W('no-supply-source', `net ${name} powers ${needs.map(p => p.id).join(', ')} but nothing on it is a supply, regulator, battery or connector`, needs.map(p => p.ref));
  }
  // supply pins and inputs left floating
  const conn = new Set(nm.keys());
  for (const p of pins) {
    const def = defOf(p.ref);
    if ((p.role === 'power' || p.role === 'ground' || p.role === 'power-neg') && !conn.has(p.id) && ['logic', 'analog', 'timer', 'mcu', 'interface', 'adc', 'memory', 'rtc', 'driver', 'display-driver'].includes(def.cat) && !pins.some(q => q.ref === p.ref && q.name === p.name && q.id !== p.id && conn.has(q.id))) E('supply-pin-open', `${p.id} (${p.name}) is a supply pin and is not connected`, [p.ref]);
    else if (p.role === 'in' && !conn.has(p.id) && ['logic', 'analog', 'timer', 'mcu', 'interface', 'driver', 'adc'].includes(def.cat) && !/^(OE|nOE|G|n?G\d|EN\d*|nE|nCS|CS|CE|RESET|nRESET|MR|nMR|CLR|nCLR|SET|PRE|CLKINH|NC|IN[+-]\d?|\dIN[+-]|.*\d[A-Z]?)$/i.test(p.name)) W('floating-input', `${p.id} (${p.name}) is an input and is not connected`, [p.ref]);
  }
  // LED across a supply with no resistor
  for (const part of doc.parts) {
    const def = cat.get(part.id); if (!def || !(def.cat === 'led' && def.pins.length === 2 && def.pins[0].name === 'A')) continue;
    const a = nm.get(part.ref + '.1'), k = nm.get(part.ref + '.2'); if (!a || !k) continue;
    const isV = n => railVolts(n) != null || /^(VCC|VDD|V\+|VIN|VBUS)$/i.test(n), isG = n => /^(GND|0V|VSS|-)$/i.test(n);
    const touchesPart = (n, rx) => netPins.get(n).some(p => rx.test(doc.parts.find(q => q.ref === p.ref).id) && p.ref !== part.ref);
    if (isV(a) && isG(k)) W('led-without-resistor', `${part.ref} sits directly across ${a} and ${k}; add a series resistor (about ${Math.ceil(((railVolts(a) || 5) - 2) / 0.01 / 10) * 10} ohm)`, [part.ref]);
    else if (!touchesPart(a, /^res-/) && !touchesPart(k, /^res-/) && !netPins.get(a).some(p => p.role === 'out' || p.role === 'io') && !netPins.get(k).some(p => p.role === 'out' || p.role === 'io' || defOf(p.ref).cat === 'transistor' || defOf(p.ref).cat === 'mosfet'))
      W('led-without-resistor', `${part.ref} has no resistor on either lead and is not driven from a limited output`, [part.ref]);
  }
  // polarised parts put across a supply the wrong way round
  const isPos = n => !!n && !n.startsWith('-') && (railVolts(n) > 0 || /^(VCC|VDD|V\+|VIN|VBUS)$/i.test(n)), isGnd = n => !!n && /^(GND|0V|VSS|-)$/i.test(n);
  for (const part of doc.parts) {
    const def = cat.get(part.id); if (!def || def.pins.length !== 2 || part.id === 'photodiode-5mm') continue;
    const net = name => { const q = def.pins.find(z => z.name === name); return q && nm.get(part.ref + '.' + q.n); };
    if (isGnd(net('+')) && isPos(net('-'))) E('reversed-polarity', `${part.ref} is in backwards: + is on ${net('+')} and - is on ${net('-')}; swap them before powering the board`, [part.ref]);
    else if (def.cat === 'led' && isGnd(net('A')) && isPos(net('K'))) W('reversed-polarity', `${part.ref} is in backwards and will not light: anode on ${net('A')}, cathode on ${net('K')}`, [part.ref]);
    else if (def.cat === 'diode' && isPos(net('A')) && isGnd(net('K'))) E('diode-across-supply', `${part.ref} conducts straight from ${net('A')} to ${net('K')} and shorts the supply; turn it round if it is there for protection`, [part.ref]);
  }
  // a resistor straight between two rails of known voltage burns V*V/R
  const RATED_W = { 'res-eighth': 0.125, 'res-quarter': 0.25, 'res-half': 0.5, 'res-1w': 1, 'res-2w': 2 };
  const rail = n => !n ? null : /^(GND|0V|VSS)$/i.test(n) ? 0 : railVolts(n) == null ? null : (n.startsWith('-') ? -1 : 1) * railVolts(n);
  for (const part of doc.parts) {
    const max = RATED_W[part.id], ohm = parseValue(part.value, null); if (!max || !ohm) continue;
    const a = rail(nm.get(part.ref + '.1')), b = rail(nm.get(part.ref + '.2')); if (a == null || b == null) continue;
    const w = (a - b) ** 2 / ohm;
    if (w > max) W('resistor-overload', `${part.ref} (${part.value}) dissipates ${+w.toFixed(2)} W but is rated ${max} W; use a higher value or a bigger resistor`, [part.ref]);
  }
  // a capacitor whose value names a voltage rating ("100u 16V", "6V3") must survive the rails it sits across
  for (const part of doc.parts) {
    const r = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*V(\d*)(?![a-z])/i.exec(part.value || ''); if (!r || !/^cap-/.test(part.id)) continue;
    const max = parseFloat(r[1].replace(',', '.') + (r[2] ? '.' + r[2] : ''));
    const a = rail(nm.get(part.ref + '.1')), b = rail(nm.get(part.ref + '.2')); if (a == null || b == null) continue;
    if (Math.abs(a - b) > max) E('cap-overvoltage', `${part.ref} is rated ${max} V but sits across ${+Math.abs(a - b).toFixed(1)} V; use a higher voltage rating`, [part.ref]);
  }
  // both leads on one net: the part does nothing
  for (const part of doc.parts) {
    const def = cat.get(part.id); if (!def || def.pins.length !== 2 || !(/^(res-|cap-|ind-)/.test(part.id) || def.cat === 'led' || def.cat === 'diode')) continue;
    const n = nm.get(part.ref + '.1'); if (n && n === nm.get(part.ref + '.2')) W('part-shorted', `both leads of ${part.ref} are on ${n}, so it does nothing; move one lead to another net`, [part.ref]);
  }
  // decoupling: each IC with a supply pin wants a capacitor on the same rail, near it
  for (const part of doc.parts) {
    const def = cat.get(part.id); if (!def || !['logic', 'analog', 'timer', 'mcu', 'interface', 'adc', 'memory', 'rtc', 'driver'].includes(def.cat)) continue;
    const pw = pinHoles(part, cat).find(p => p.role === 'power'); if (!pw) continue; const net = nm.get(pw.id); if (!net) continue;
    const caps = (netPins.get(net) || []).filter(p => /^cap-/.test(doc.parts.find(q => q.ref === p.ref).id));
    const near = caps.some(c => Math.hypot(c.x - pw.x, c.y - pw.y) <= 8);
    if (!caps.length) W('no-decoupling', `${part.ref} has no capacitor on ${net}; add 100 nF between ${net} and ground close to ${pw.id}`, [part.ref]);
    else if (!near) W('decoupling-far', `the capacitor on ${net} is more than 8 holes (20 mm) from ${pw.id}`, [part.ref]);
  }
  // coils switched by a transistor want a flyback diode
  const nets2 = ref => [1, 2].map(n => nm.get(ref + '.' + n));
  for (const part of doc.parts) {
    const def = cat.get(part.id); if (!def || !(def.cat === 'relay' || part.id === 'motor-dc')) continue;
    const coil = def.pins.filter(p => p.name === 'COIL'), ends = (coil.length ? coil : def.pins).map(p => nm.get(part.ref + '.' + p.n)).filter(Boolean);
    const switched = ends.some(n => netPins.get(n).some(p => ['transistor', 'mosfet'].includes(defOf(p.ref).cat)));
    const clamped = doc.parts.some(q => cat.get(q.id).cat === 'diode' && ends.length === 2 && nets2(q.ref).every(n => ends.includes(n)));
    if (switched && !clamped) W('no-flyback', `${part.ref} is switched by a transistor without a flyback diode; put one (1N4148 or 1N4007) across it, cathode to the supply side`, [part.ref]);
  }
  // a MOSFET gate with no resistor to anything can float and turn on by itself
  for (const part of doc.parts) {
    const def = cat.get(part.id); if (!def || def.cat !== 'mosfet') continue;
    const gate = def.pins.find(p => p.name === 'G'); const net = gate && nm.get(part.ref + '.' + gate.n); if (!net) continue;
    const held = netPins.get(net).some(p => /^res-/.test(doc.parts.find(q => q.ref === p.ref).id) && (nm.get(p.ref + '.' + (p.pin === 1 ? 2 : 1)) || '').match(/^(GND|0V|VSS|VCC|VDD|VIN|V\+|\+?\d+V\d*)$/i));
    if (!held) W('floating-gate', `${part.ref} gate has no pull resistor; add about 100k from the gate to its source`, [part.ref]);
  }
  // I2C lines want pull-ups
  for (const [name, ps] of netPins) {
    if (!ps.some(p => /^(SDA|SCL)$/i.test(p.name)) || ps.length < 2) continue;
    const hasPull = ps.some(p => { const q = doc.parts.find(z => z.ref === p.ref); if (!/^res-/.test(q.id)) return false; const other = nm.get(p.ref + '.' + (p.pin === 1 ? 2 : 1)); return other && (railVolts(other) != null || /^(VCC|VDD)$/i.test(other)); });
    if (!hasPull) W('i2c-no-pullup', `net ${name} carries I2C but has no pull-up resistor to a supply (most breakout boards already have one; check yours)`, ps.map(p => p.ref)), out.at(-1).net = name;
  }
  // 5 V logic driving 3.3 V-only boards
  for (const [name, ps] of netPins) {
    const low = ps.filter(p => LOW_V.test(doc.parts.find(q => q.ref === p.ref).id) && (p.role === 'io' || p.role === 'in' || /^GP|^D\d|^IO|^P/.test(p.name)));
    if (!low.length) continue;
    for (const o of ps.filter(p => p.role === 'out' || p.role === 'io')) {
      if (low.includes(o)) continue;
      const pw = pinHoles(doc.parts.find(q => q.ref === o.ref), cat).find(z => z.role === 'power'); const v = pw && railVolts(nm.get(pw.id) || '');
      if (v && v > 3.6) W('level-mismatch', `${o.id} is powered from ${v} V and drives ${low[0].id}, a 3.3 V pin; add a divider or level shifter`, [o.ref, low[0].ref]);
    }
  }
  return out;
}

// every word of the query must appear somewhere in the part's text, in any order
export function partMatches(p, query) {
  const text = [p.id, p.name, p.desc, p.cat, ...p.pins.map(q => q.name)].join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every(w => text.includes(w));
}

// ---- smart features ----
const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
export const nearestE12 = (v, up = false) => { let best = null; for (let d = -1; d <= 7; d++) for (const m of E12) { const c = m * 10 ** d; if (up ? c >= v * 0.999 : true) if (best == null || Math.abs(Math.log(c / v)) < Math.abs(Math.log(best / v))) best = c; } return best; };
export const fmtOhm = v => v >= 1e6 ? +(v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(2) + 'k' : +v.toFixed(1) + '';
export const fmtF = v => v >= 1e-6 ? +(v * 1e6).toFixed(2) + 'u' : v >= 1e-9 ? +(v * 1e9).toFixed(1) + 'n' : +(v * 1e12).toFixed(0) + 'p';

const TYPICAL_MA = { logic: 2, analog: 3, timer: 10, mcu: 15, board: 30, led: 10, display: 25, sensor: 5, module: 30, motor: 200, sound: 30, driver: 20, interface: 5, adc: 2, memory: 5, rtc: 1, opto: 10, 'display-driver': 20 };
export function typicalMa(def) {
  if (/relay/.test(def.id)) return 70; if (/servo/.test(def.id)) return 150; if (/stepper/.test(def.id)) return 240; if (/esp32/.test(def.id)) return 80; if (/lcd-1602$/.test(def.id)) return 3; if (/^ws2812/.test(def.id)) return 60;
  return TYPICAL_MA[def.cat] ?? 0;
}
export function powerBudget(doc, cat) {
  const pins = allPins(doc, cat), nm = netMap(doc), rails = new Map();
  for (const p of pins) {
    const n = nm.get(p.id); if (!n) continue; const part = doc.parts.find(q => q.ref === p.ref), def = cat.get(part.id);
    const hasSrc = pins.some(q => nm.get(q.id) === n && q.role === 'power-out');
    if (p.role === 'power' || (p.role === 'power-io' && hasSrc)) { const r = rails.get(n) || rails.set(n, { net: n, volts: railVolts(n), loadMa: 0, loads: [], source: null, limitMa: null }).get(n); if (!r.loads.includes(p.ref)) { r.loads.push(p.ref); r.loadMa += typicalMa(def); } }
  }
  for (const p of pins) {
    const n = nm.get(p.id); if (!n || (p.role !== 'power-out' && !(p.role === 'power-io' && !pins.some(q => nm.get(q.id) === n && q.role === 'power-out')))) continue; const part = doc.parts.find(q => q.ref === p.ref), def = cat.get(part.id);
    const r = rails.get(n) || rails.set(n, { net: n, volts: railVolts(n), loadMa: 0, loads: [], source: null, limitMa: null }).get(n);
    r.source = p.ref + ' (' + def.name + ')'; const m = /(\d+(?:\.\d+)?)\s*(m?)A\b/.exec(def.desc || ''); if (m) r.limitMa = parseFloat(m[1]) * (m[2] ? 1 : 1000);
    const v = /([+-]?\d+(?:\.\d+)?)\s*V/.exec(def.desc || ''); if (v && !r.volts) r.volts = Math.abs(parseFloat(v[1]));
  }
  return [...rails.values()].map(r => ({ ...r, status: r.limitMa == null ? 'no rated source on this rail' : r.loadMa > r.limitMa ? 'OVERLOADED' : r.loadMa > 0.8 * r.limitMa ? 'tight' : 'ok' }));
}

export function mcuPinCheck(doc, cat) {
  const out = []; const nm = netMap(doc);
  const rules = [[/^esp32/, /^(IO0|GPIO0|IO2|GPIO2|IO12|GPIO12|IO15|GPIO15)$/i, 'boot strapping pin: a pull-up/down here can stop the chip booting'], [/^esp32/, /^(IO3[4-9]|GPIO3[4-9]|VP|VN|SVP|SVN)$/i, 'input-only pin: it cannot drive an output'], [/^arduino-nano|^pro-mini|^pro-micro|^sparkfun-pro|^atmega328p/, /^(D0|D1|D0\/RX|D1\/TX|RXD|TXD|PD0|PD1)$/i, 'shares the USB serial port: uploads fail while something loads this pin'], [/^rpi-pico/, /^(GP2[3-5])$/i, 'used internally on the Pico (power mode, VBUS sense, LED)']];
  const byFn = new Map();
  for (const part of doc.parts) for (const h of pinHoles(part, cat)) {
    const n = nm.get(h.id); if (!n) continue;
    for (const [pr, nr, msg] of rules) if (pr.test(part.id) && nr.test(h.name)) out.push({ sev: 'warning', code: 'mcu-pin', msg: `${h.id} (${h.name}) is on ${n}: ${msg}`, refs: [part.ref] });
    const fn = /^(SDA|SCL|MOSI|MISO|SCK|TX|RX)$/i.exec(h.name); if (fn && ['mcu', 'board'].includes(cat.get(part.id).cat) === false) {
      const k = part.ref + ':' + fn[1].toUpperCase(); byFn.set(k, (byFn.get(k) || 0) + 1);
    }
  }
  const spi = doc.parts.filter(p => !['mcu', 'board'].includes(cat.get(p.id).cat) && pinHoles(p, cat).some(h => /^(MOSI|SDI|DIN)$/i.test(h.name))).length;
  const addrNote = doc.parts.filter(p => /bmp280|bme280|ssd1306|ads1115|mpu|adxl|vl53|hmc|qmc|bno055|pca9685|mcp4725|mcp23017|pcf8574/.test(p.id)).map(p => p.ref);
  if (addrNote.length > 1) out.push({ sev: 'info', code: 'i2c-addresses', msg: `${addrNote.join(', ')} share one I2C bus: confirm each has its own address (jumpers/ADDR pins)`, refs: addrNote });
  return out;
}

export function score(doc, cat) {
  const d = drc(doc, cat), e = erc(doc, cat); const st = routeStats(doc.routes);
  const errors = d.filter(x => x.sev === 'error').length, dw = d.filter(x => x.sev === 'warning').length, ew = e.filter(x => x.sev === 'warning').length, ee = e.filter(x => x.sev === 'error').length;
  const area = doc.board.cols * doc.board.rows; const used = doc.parts.reduce((s, p) => { const r = bodyRect(p, cat); return s + (r.x1 - r.x0) * (r.y1 - r.y0); }, 0);
  const parts = {
    'DRC errors': -15 * errors, 'DRC warnings': -4 * dw, 'ERC errors': -10 * ee, 'ERC warnings': -3 * ew,
    'Jumper wires': -1.5 * st.wires, 'Long wires': -0.15 * st.wireLen, 'Board crowding': used / area > 0.65 ? -10 : 0, 'Empty board': used / area < 0.08 ? -10 : 0,
  };
  const total = Math.max(0, Math.round(100 + Object.values(parts).reduce((a, b) => a + b, 0)));
  return { total, parts, st, fill: +(used / area * 100).toFixed(0) };
}

// ---- placement ----
export function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hpwl(doc, cat) {
  const pins = new Map(allPins(doc, cat).map(p => [p.id, p])); let s = 0;
  for (const n of doc.nets) { const ps = n.pins.map(i => pins.get(i)).filter(Boolean); if (ps.length < 2) continue; const xs = ps.map(p => p.x), ys = ps.map(p => p.y); s += Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys); }
  return s;
}
export function layoutPenalty(doc, cat) {
  let pen = 0; const rects = doc.parts.map(p => bodyRect(p, cat)); const seen = new Set();
  doc.parts.forEach((p, i) => { for (const h of pinHoles(p, cat)) { const k = key(h.x, h.y); if (seen.has(k)) pen += 12; seen.add(k); rects.forEach((r, j) => { if (j !== i && h.x > r.x0 + 0.05 && h.x < r.x1 - 0.05 && h.y > r.y0 + 0.05 && h.y < r.y1 - 0.05) pen += 6; }); } });
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]; pen += Math.max(0, -r.x0) + Math.max(0, -r.y0) + Math.max(0, r.x1 - doc.board.cols) + Math.max(0, r.y1 - doc.board.rows);
    const hs = pinHoles(doc.parts[i], cat); for (const h of hs) if (h.x < 0 || h.y < 0 || h.x >= doc.board.cols || h.y >= doc.board.rows) pen += 2;
    for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (ox > 0.05 && oy > 0.05) pen += ox * oy + 3; else if (ox > -1 && oy > -1) pen += 0.4; }
  }
  return pen;
}
export function autoPlace(doc, cat, opts = {}) {
  if (doc.board.strip) return stripPlace(doc, cat, { seed: opts.seed });
  let best = null, bestE = 1e9; const seed0 = opts.seed ?? 7;
  for (let k = 0; k < 6; k++) { const d = autoPlace1(doc, cat, { ...opts, seed: seed0 + k * 101 }); const e = drc(d, cat).filter(x => x.sev === 'error').length; if (e < bestE) { best = d; bestE = e; } if (!e) break; }
  return best;
}
function autoPlace1(doc, cat, { seed = 7, iters = 0, margin = 1 } = {}) {
  const d = clone(doc); d.routes = { traces: [], wires: [] }; const rnd = mulberry32(seed);
  const order = d.parts.map((p, i) => i).sort((a, b) => { const ra = bodyRect(d.parts[a], cat), rb = bodyRect(d.parts[b], cat); return (rb.x1 - rb.x0) * (rb.y1 - rb.y0) - (ra.x1 - ra.x0) * (ra.y1 - ra.y0); });
  let cx = margin, cy = margin, rowH = 0;
  for (const i of order) { const p = d.parts[i]; p.rot = 0; const r = bodyRect(p, cat); const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1; if (cx + w > d.board.cols - margin) { cx = margin; cy += rowH; rowH = 0; } p.x += Math.round(cx - r.x0); p.y += Math.round(cy - r.y0); cx += w; rowH = Math.max(rowH, h); }
  const n = iters || Math.min(30000, 600 * d.parts.length + 1500);
  const cost = x => hpwl(x, cat) + 6 * layoutPenalty(x, cat);
  let cur = cost(d), best = clone(d), bestC = cur, T = 6;
  for (let it = 0; it < n && d.parts.length > 1; it++, T = Math.max(0.02, T * (1 - 4 / n))) {
    const i = Math.floor(rnd() * d.parts.length), p = d.parts[i], old = { x: p.x, y: p.y, rot: p.rot }; let j = -1, oj;
    const mv = rnd();
    if (mv < 0.55) { p.x += Math.round((rnd() - 0.5) * 6); p.y += Math.round((rnd() - 0.5) * 6); }
    else if (mv < 0.7) p.rot = (p.rot + 1) % 4;
    else if (mv < 0.9) { j = Math.floor(rnd() * d.parts.length); if (j === i) continue; const q = d.parts[j]; oj = { x: q.x, y: q.y }; [p.x, q.x] = [q.x, p.x]; [p.y, q.y] = [q.y, p.y]; }
    else { const k = d.nets[Math.floor(rnd() * d.nets.length)]; if (k) { const o = d.parts.find(z => z.ref === k.pins[Math.floor(rnd() * k.pins.length)].split('.')[0]); if (o && o !== p) { p.x = o.x + Math.round((rnd() - 0.5) * 8); p.y = o.y + Math.round((rnd() - 0.5) * 8); } } }
    const c = cost(d);
    if (c <= cur || rnd() < Math.exp((cur - c) / T)) { cur = c; if (c < bestC) { bestC = c; best = clone(d); } }
    else { Object.assign(p, old); if (j >= 0) Object.assign(d.parts[j], oj); }
  }
  return best;
}

export function compareRouters(doc, cat) {
  return Object.keys(ROUTE_PROFILES).map(profile => {
    const r = route(doc, cat, { profile }); const d = withRoutes(doc, r.routes);
    const sc = score(d, cat); return { profile, ...r.stats, score: sc.total, routes: r.routes };
  }).sort((a, b) => a.failed - b.failed || b.score - a.score);
}
export function minimizeJumpers(doc, cat) {
  let best = route(doc, cat, { profile: 'traces' }); const first = compareRouters(doc, cat)[0];
  const cand = [best, route(doc, cat, { profile: 'traces', noWire: true })].filter(r => !r.failed.length);
  if (!cand.length) cand.push(best);
  cand.sort((a, b) => a.stats.wires - b.stats.wires || a.stats.bridges - b.stats.bridges);
  return { before: first ? { wires: first.wires, bridges: first.bridges } : null, after: cand[0].stats, routes: cand[0].routes, failed: cand[0].failed };
}
export function fitBoard(doc, cat, sizes) {
  sizes = sizes || [[20, 14], [24, 18], [30, 20], [36, 24], [40, 30], [50, 30], [60, 40], [74, 52], [90, 60]];
  const rows = [];
  for (const [cols, r] of sizes) {
    const d = clone(doc); d.board = { ...d.board, cols, rows: r }; const placed = autoPlace(d, cat, { iters: 1500 });
    const issues = drc(placed, cat).filter(x => x.sev === 'error').length;
    if (issues) { rows.push({ cols, rows: r, fits: false }); continue; }
    const rt = route(placed, cat, { profile: 'balanced' }); rows.push({ cols, rows: r, fits: !rt.failed.length, wires: rt.stats.wires, bridges: rt.stats.bridges, doc: !rt.failed.length ? withRoutes(placed, rt.routes) : null });
    if (!rt.failed.length) break;
  }
  return rows;
}

// ---- build guide ----
const PHASE = def => def.g.h <= 3.5 ? [1, 'Low parts'] : /^dip|sip/.test(def.fp) && def.g.h < 6 ? [2, 'ICs and sockets'] : def.g.h <= 12 ? [3, 'Medium parts'] : [4, 'Tall parts'];
const bandText = (def, value) => { const b = /^res-(eighth|quarter|half|1w|2w)$/.test(def.id) && bandNames(value); return b ? ', bands ' + b : ''; };
export function guide(doc, cat) {
  const steps = [];
  steps.push({ phase: 'Prepare', key: 'prepare', side: 'parts', text: `Take a ${doc.board.cols} x ${doc.board.rows} hole ${doc.board.strip ? 'stripboard with the strips running left to right' : 'perfboard'} (${(doc.board.cols * PITCH).toFixed(0)} x ${(doc.board.rows * PITCH).toFixed(0)} mm). Hole (0,0) is the top-left corner seen from the component side.` });
  const items = doc.parts.map(p => ({ p, def: cat.get(p.id) })).filter(x => x.def).sort((a, b) => PHASE(a.def)[0] - PHASE(b.def)[0] || a.p.ref.localeCompare(b.p.ref, undefined, { numeric: true }));
  for (const { p, def } of items) {
    const holes = pinHoles(p, cat); const ph = PHASE(def)[1];
    const polar = def.pins.some(q => ['+', 'A', 'K', 'C', 'E', 'B', 'D', 'S', 'G'].includes(q.name) || /VCC|GND/.test(q.name));
    steps.push({ phase: ph, ref: p.ref, key: `part:${p.ref}:${p.id}:${p.x},${p.y},${p.rot || 0}`, side: 'parts', text: `Insert ${p.ref} (${def.name}${p.value ? ', ' + p.value : ''}${bandText(def, p.value)}) from the top: pin 1 (${holes[0].name}) at hole (${holes[0].x},${holes[0].y})${holes.length > 1 ? `, last pin (${holes[holes.length - 1].name}) at (${holes[holes.length - 1].x},${holes[holes.length - 1].y})` : ''}.${polar ? ' Check the orientation before soldering.' : ''} Solder ${holes.length} joint${holes.length > 1 ? 's' : ''}.` });
  }
  if (doc.board.strip) { // cut before anything is in the way; one step per row
    const rows = new Map(); for (const c of doc.routes.cuts || []) (rows.get(c.y) || rows.set(c.y, []).get(c.y)).push(c.x);
    steps.splice(1, 0, ...[...rows].sort((a, b) => a[0] - b[0]).map(([y, xs]) => ({ phase: 'Track cuts', key: `cut:${y}:${xs.sort((a, b) => a - b)}`, side: 'solder', holes: xs.map(x => [x, y]), text: `Row ${y}: cut the strip at hole${xs.length > 1 ? 's' : ''} ${xs.map(x => `(${x},${y})`).join(', ')}. Turn a 4 mm drill bit in the hole by hand until no copper joins the two sides.` })));
  }
  for (const t of doc.routes.traces) steps.push({ phase: 'Solder bridges', key: 'trace:' + t.cells.join(';'), side: 'solder', cells: t.cells, text: `${t.net ? 'Net ' + t.net : 'Unconnected'}: bridge the pads (${t.cells.map(c => c.join(',')).join(') -> (')}) with solder${t.cells.length > 3 ? ' or a bare wire' : ''}.` });
  for (const w of doc.routes.wires) steps.push({ phase: 'Jumper wires', key: `wire:${w.a};${w.b}`, side: 'solder', cells: [w.a, w.b], text: `${w.net ? 'Net ' + w.net : 'Unconnected'}: solder a jumper wire from (${w.a}) to (${w.b}), ${Math.abs(w.a[0] - w.b[0]) + Math.abs(w.a[1] - w.b[1])} holes long, on the solder side.` });
  for (const n of doc.nets) steps.push({ phase: 'Test', key: `test:${n.name}:${n.pins.join()}`, side: 'solder', pins: n.pins, text: `Continuity: ${n.name} should beep between ${n.pins.join(', ')}. No beep to any other net.` });
  const phases = [...new Set(steps.map(s => s.phase))];
  return { steps, phases, count: steps.length };
}

// ---- text to circuit ----
export function generate(text, cat) {
  const t = text.toLowerCase(); const d = newDoc(30, 20); const P = (id, x, y, rot = 0, value) => { const ref = nextRef(d, cat, id); d.parts.push({ ref, id, x, y, rot, ...(value ? { value } : {}) }); return ref; };
  const N = (name, ...pins) => d.nets.push({ name, pins }); const num = (re, dflt) => { const m = re.exec(t); return m ? parseFloat(m[1]) : dflt; };
  const notes = []; let kind = null;
  if (/traffic/.test(t)) {
    kind = 'traffic light';
    const u = P('arduino-nano', 2, 2), gnd = [u + '.4'];
    ['red', 'yellow', 'green'].forEach((c, i) => { const r = P('res-quarter', 14, 3 + i * 4, 0, '330'), l = P('led-5mm', 22, 3 + i * 4, 0, c); N('D' + (i + 2), u + '.' + (i + 5), r + '.1'); N(c.toUpperCase(), r + '.2', l + '.1'); gnd.push(l + '.2'); });
    N('GND', ...gnd);
    notes.push('Red on D2, yellow on D3, green on D4, each through 330 ohm. Power the Nano over USB and switch the pins in your sketch.');
  } else if (/555|blink|astable|flasher/.test(t)) {
    kind = '555 astable'; const f = num(/(\d+(?:\.\d+)?)\s*hz/, 2); const C = f >= 50 ? 100e-9 : f >= 5 ? 1e-6 : 10e-6; const R1 = 1000; const R2 = nearestE12(Math.max(1000, (1.44 / (f * C) - R1) / 2)); const real = 1.44 / ((R1 + 2 * R2) * C); const duty = (R1 + R2) / (R1 + 2 * R2);
    const u = P('ne555', 10, 6), r1 = P('res-quarter', 4, 4, 0, fmtOhm(R1)), r2 = P('res-quarter', 4, 8, 0, fmtOhm(R2)), c1 = P(C >= 1e-6 ? 'cap-elec-16' : 'cap-disc', 4, 12, 0, fmtF(C)), c2 = P('cap-disc', 16, 6, 0, '10n'), r3 = P('res-quarter', 20, 4, 0, '470'), l = P('led-5mm', 22, 8), j = P('hdr-1x2', 4, 15), c3 = P('cap-disc', 14, 3, 0, '100n');
    N('VCC', u + '.8', u + '.4', r1 + '.1', j + '.1', c3 + '.1'); N('GND', u + '.1', c1 + '.2', c2 + '.2', l + '.2', j + '.2', c3 + '.2'); N('DIS', u + '.7', r1 + '.2', r2 + '.1'); N('THR', u + '.6', u + '.2', r2 + '.2', c1 + '.1'); N('CTRL', u + '.5', c2 + '.1'); N('OUT', u + '.3', r3 + '.1'); N('LEDA', r3 + '.2', l + '.1');
    notes.push(`Target ${f} Hz, built ${real.toFixed(2)} Hz at ${(duty * 100).toFixed(0)} % duty: R1 ${fmtOhm(R1)}, R2 ${fmtOhm(R2)} (E12), C ${fmtF(C)}. f = 1.44 / ((R1 + 2 R2) C).`);
  } else if (/regulat|supply|(\d+(?:\.\d+)?)\s*v\b.*(from|out)/.test(t) && !/led/.test(t)) {
    kind = 'linear supply'; const v = num(/(\d+(?:\.\d+)?)\s*v/, 5); const map = { 5: '7805', 6: '7806', 8: '7808', 9: '7809', 12: '7812', 15: '7815', 3.3: 'ld1117v33' }; const id = map[v] || '7805'; if (!map[v]) notes.push(`No fixed ${v} V regulator in my table; used 7805. Use an LM317 for other voltages.`);
    const u = P(id, 10, 6), ci = P('cap-disc', 6, 6, 0, '330n'), co = P('cap-disc', 16, 6, 0, '100n'), jin = P('hdr-1x2', 3, 12), jout = P('hdr-1x2', 20, 12);
    const inP = cat.get(id).pins.find(p => p.name === 'IN').n, gP = cat.get(id).pins.find(p => p.name === 'GND').n, oP = cat.get(id).pins.find(p => p.name === 'OUT').n;
    N('VIN', jin + '.1', ci + '.1', u + '.' + inP); N('GND', jin + '.2', ci + '.2', u + '.' + gP, co + '.2', jout + '.2'); N(v === 3.3 ? '3V3' : v + 'V', u + '.' + oP, co + '.1', jout + '.1');
    notes.push(`${cat.get(id).name}: needs about 2 V more input than output (LDO: about 1.2 V). Dissipation = (Vin - Vout) x I; heatsink above ~1 W.`);
  } else if (/led/.test(t)) {
    kind = 'LED with resistor'; const vs = num(/(\d+(?:\.\d+)?)\s*v/, 5), ma = num(/(\d+(?:\.\d+)?)\s*ma/, 10); const vf = /blue|white|green/.test(t) ? 3 : /yellow/.test(t) ? 2.1 : 2; const R = nearestE12((vs - vf) / (ma / 1000), true);
    const r = P('res-quarter', 5, 5, 0, fmtOhm(R)), l = P('led-5mm', 10, 5), j = P('hdr-1x2', 3, 10); const n = vs === 3.3 ? '3V3' : vs + 'V';
    N(n, j + '.1', r + '.1'); N('LEDNET', r + '.2', l + '.1'); N('GND', l + '.2', j + '.2');
    notes.push(`R = (${vs} - ${vf}) / ${ma} mA = ${((vs - vf) / ma * 1000).toFixed(0)} ohm, next E12 up ${fmtOhm(R)}. Actual current ${(((vs - vf) / R) * 1000).toFixed(1)} mA.`);
  } else if (/divid/.test(t)) {
    kind = 'voltage divider'; const vin = num(/(\d+(?:\.\d+)?)\s*v?\s*to/, 5), vout = num(/to\s*(\d+(?:\.\d+)?)/, 3.3); const R2 = 10000, R1 = nearestE12(R2 * (vin / vout - 1)); const real = vin * R2 / (R1 + R2);
    const a = P('res-quarter', 6, 4, 0, fmtOhm(R1)), b = P('res-quarter', 6, 8, 0, fmtOhm(R2)), j = P('hdr-1x3', 3, 13);
    N('VIN', j + '.1', a + '.1'); N('VOUT', a + '.2', b + '.1', j + '.2'); N('GND', b + '.2', j + '.3');
    notes.push(`Vout = Vin x R2 / (R1 + R2) = ${real.toFixed(2)} V (target ${vout} V). Load it with at least 10x R2 or the output sags.`);
  } else if (/rc|low.?pass|filter/.test(t)) {
    kind = 'RC low-pass'; const fc = num(/(\d+(?:\.\d+)?)\s*(?:k?hz)/, 1000) * (/khz/.test(t) ? 1000 : 1); const C = 100e-9; const R = nearestE12(1 / (2 * Math.PI * fc * C)); const real = 1 / (2 * Math.PI * R * C);
    const r = P('res-quarter', 6, 5, 0, fmtOhm(R)), c = P('cap-disc', 12, 5, 0, '100n'), j = P('hdr-1x3', 3, 10);
    N('IN', j + '.1', r + '.1'); N('OUT', r + '.2', c + '.1', j + '.2'); N('GND', c + '.2', j + '.3'); notes.push(`fc = 1 / (2 pi R C) = ${real.toFixed(0)} Hz with R ${fmtOhm(R)}, C 100n (target ${fc} Hz).`);
  } else return { ok: false, error: 'Try: "555 blinker 2 Hz", "LED from 5 V 10 mA", "5 V regulator", "divider 5 to 3.3", "low pass 1 kHz", "traffic light", "HC-SR04 with Arduino".' };
  const placed = autoPlace(d, cat, { iters: 2500 }); return { ok: true, kind, notes, doc: placed };
}

// ---- exports ----
// always quoted, and a leading formula character is defused for spreadsheets
const csv = s => `"${String(s || '').replace(/^(?=[=@]|[+-](?!\d))/, "'").replace(/"/g, '""')}"`;
export function exportNetlist(doc, cat) {
  const L = ['# Perfwright netlist', ...doc.parts.map(p => `part ${p.ref} ${p.id}${p.value ? ' value=' + p.value : ''} at ${p.x},${p.y} rot=${(p.rot || 0) * 90}`), ...doc.nets.map(n => `net ${n.name} ${n.pins.join(' ')}`)]; return L.join('\n');
}
export function exportSpice(doc, cat) {
  const L = ['* Perfwright SPICE-style netlist (two-pin passives only; ICs as subckt calls)']; const nm = netMap(doc);
  for (const p of doc.parts) { const def = cat.get(p.id); const nodes = def.pins.map(q => nm.get(p.ref + '.' + q.n) || 'NC_' + p.ref + '_' + q.n); const val = p.value || ''; const pre = refPrefix(def);
    if (pre === 'R' || pre === 'C') L.push(`${p.ref} ${nodes[0]} ${nodes[1]} ${val || (pre === 'R' ? '1k' : '100n')}`); else if (def.cat === 'led' && def.pins.length === 2) L.push(`${p.ref} ${nodes[0]} ${nodes[1]} LED`); else L.push(`X${p.ref} ${nodes.join(' ')} ${def.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`); }
  return L.join('\n') + '\n.end';
}
export function exportBom(doc, cat) {
  const g = new Map(); for (const p of doc.parts) { const k = p.id + '|' + (p.value || ''); (g.get(k) || g.set(k, []).get(k)).push(p.ref); }
  return 'qty,refs,part,value,package\n' + [...g].map(([k, refs]) => { const [id, v] = k.split('|'); const def = cat.get(id); return [refs.length, csv(refs.join(' ')), csv(def.name), csv(v), csv(def.fp)].join(','); }).join('\n');
}

// one row per jumper, straight-line distance between its holes; cut a little longer
export function exportWires(doc) {
  return ['net,from_x,from_y,to_x,to_y,span_mm', ...doc.routes.wires.map(w => [csv(w.net), ...w.a, ...w.b, (Math.hypot(w.a[0] - w.b[0], w.a[1] - w.b[1]) * PITCH).toFixed(1)].join(','))].join('\n');
}

// the Checks tab as plain text, to keep or send with a question
export function exportReport(doc, cat) {
  const list = (title, items) => [`${title} (${items.length})`, ...items.map(i => `- ${i.sev}: ${i.msg}`), ''];
  const l = lvs(doc, cat);
  return ['Perfwright check report', `Board ${doc.board.cols} x ${doc.board.rows}, ${doc.parts.length} parts, ${doc.nets.length} nets`, '', ...list('Board rules', drc(doc, cat)), ...list('Electrical', erc(doc, cat)),
    `Wiring against nets: ${l.matched}/${doc.nets.length} match, ${l.opens.length} open, ${l.shorts.length} short`].join('\n');
}

// keep printed markings readable: flip any text that would end up upside down or reading top-to-bottom
const upright = (art, rot) => art.replace(/<text [^>]*>[^<]*<\/text>/g, t => { const own = /rotate\((-?\d+)/.exec(t); const a = (rot * 90 + (own ? +own[1] : 0) + 360) % 360; return a === 180 || a === 270 ? `<g style="transform-box:fill-box;transform-origin:center;transform:rotate(180deg)">${t}</g>` : t; });
// first spot around the part that hides no other label or part: above, below, right, left, on the body.
// r and the avoided boxes are {x0, y0, x1, y1} in pixels; the chosen box is added to `taken`.
export function placeLabel(r, w, h, taken, bodies, W, H) {
  const spots = [[r.x0, r.y0 - h], [r.x0, r.y1], [r.x1, r.y0], [r.x0 - w, r.y0], [r.x0, r.y0]].map(([x, y]) => ({ x0: x, y0: y, x1: x + w, y1: y + h }));
  const clear = (a, list) => !list.some(b => b !== r && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1);
  const inside = a => a.x0 >= 0 && a.y0 >= 0 && a.x1 <= W && a.y1 <= H;
  const spot = spots.find(a => inside(a) && clear(a, taken) && clear(a, bodies)) || spots.find(a => inside(a) && clear(a, taken)) || spots[0];
  taken.push(spot); return spot;
}
export function svg(doc, cat, { view = 'top', cell = 18, labels = true, erase = false } = {}) {
  const W = doc.board.cols * cell, H = doc.board.rows * cell, bottom = view === 'bottom'; const X = x => (bottom ? doc.board.cols - 1 - x : x) * cell + cell / 2, Y = y => y * cell + cell / 2;
  const colour = n => { if (!n) return '#9aa9bc'; let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 72% 58%)`; };
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<defs><pattern id="pad" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.25}" fill="${bottom ? '#cfd5db' : '#c99c3f'}"/><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.11}" fill="#0d1f16"/></pattern></defs>`,
    `<rect width="${W}" height="${H}" rx="${cell * 0.5}" fill="${doc.board.strip ? bottom ? '#a8794a' : '#c39a68' : '#17503a'}"/>`];
  if (doc.board.strip) for (const s of segments(doc)) { const a = X(bottom ? s.x1 : s.x0), b = X(bottom ? s.x0 : s.x1); o.push(`<rect x="${a - cell * .45}" y="${Y(s.y) - cell * .38}" width="${b - a + cell * .9}" height="${cell * .76}" rx="${cell * .08}" fill="${bottom ? '#d98b52' : '#a87d4c'}" fill-opacity="${bottom ? 1 : .45}"/>`); }
  o.push(doc.board.strip ? `<defs><pattern id="hole" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.13}" fill="#2a1a0c"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#hole)"/>` : `<rect width="${W}" height="${H}" fill="url(#pad)"/>`);
  if (doc.board.strip) (doc.routes.cuts || []).forEach((c, i) => { const r = cell * .4, k = r * .55; o.push(`<g ${erase ? `class="cu" data-c="cut:${i}"` : ''}><circle cx="${X(c.x)}" cy="${Y(c.y)}" r="${r}" fill="${bottom ? '#6b4a2a' : '#7d5a35'}" stroke="#2a1a0c" stroke-width="${cell * .05}"/><path d="M${X(c.x) - k} ${Y(c.y) - k}l${2 * k} ${2 * k}m0 ${-2 * k}l${-2 * k} ${2 * k}" stroke="#ffd9a8" stroke-width="${cell * .09}" stroke-linecap="round"/></g>`); });
  if (bottom || view === 'both') for (const t of doc.routes.traces) { const pts = t.cells.map(c => X(c[0]) + ',' + Y(c[1])).join(' '); o.push(`<polyline points="${pts}" fill="none" stroke="#7d8791" stroke-width="${cell * 0.46}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${pts}" fill="none" stroke="#e9eef3" stroke-width="${cell * 0.26}" stroke-linecap="round" stroke-linejoin="round"/>`); }
  const wires = () => { for (const w of doc.routes.wires) { const l = `x1="${X(w.a[0])}" y1="${Y(w.a[1])}" x2="${X(w.b[0])}" y2="${Y(w.b[1])}" stroke-linecap="round"`; o.push(`<line ${l} stroke="#000" stroke-opacity=".4" stroke-width="${cell * 0.3}"/><line ${l} stroke="${colour(w.net)}" stroke-width="${cell * 0.19}"/>`); } };
  if (bottom) wires();
  if (!bottom) {
    for (const p of doc.parts) {
      const def = cat.get(p.id); if (!def) continue; const r = bodyRect(p, cat);
      const hit = `<rect class="hit" x="${(r.x0 + 0.5) * cell}" y="${(r.y0 + 0.5) * cell}" width="${(r.x1 - r.x0) * cell}" height="${(r.y1 - r.y0) * cell}" rx="4" fill="#000" fill-opacity="0"/>`;
      o.push(`<g data-ref="${p.ref}">${hit}<g transform="translate(${X(p.x)} ${Y(p.y)}) rotate(${(p.rot || 0) * 90})">${upright(artBody(def, cell, p.value), p.rot || 0)}</g>`);
      for (const h of pinHoles(p, cat)) o.push(`<circle data-pin="${h.id}" cx="${X(h.x)}" cy="${Y(h.y)}" r="${cell * 0.19}" fill="${h.pin === 1 ? '#fff3c4' : '#e7c15a'}" stroke="#3a2c08" stroke-width="1"><title>${h.id} ${h.name}</title></circle>`);
      o.push('</g>');
    }
    wires();
    if (labels) {
      const known = doc.parts.filter(p => cat.get(p.id)), px = v => (v + 0.5) * cell, taken = [];
      const boxes = known.map(p => { const r = bodyRect(p, cat); return { x0: px(r.x0), y0: px(r.y0), x1: px(r.x1), y1: px(r.y1) }; });
      known.forEach((p, i) => {
        const txt = p.ref + (p.value ? ' ' + p.value : ''), fs = cell * 0.48, at = placeLabel(boxes[i], txt.length * fs * 0.62 + 8, fs + 5, taken, boxes, W, H);
        o.push(`<g class="lbl-ref" pointer-events="none"><rect x="${at.x0}" y="${at.y0}" width="${at.x1 - at.x0}" height="${at.y1 - at.y0}" rx="3" fill="#0b0f14" fill-opacity=".82"/><text x="${at.x0 + 4}" y="${at.y1 - 4}" font-size="${fs}" fill="#ffe9ad" font-family="Plex Mono, monospace">${txt}</text></g>`);
      });
    }
  }
  if (erase) { const hit = `fill="none" stroke="#ff6b5e" stroke-opacity="0" stroke-width="${cell * 0.7}" stroke-linecap="round" pointer-events="stroke"`;
    doc.routes.traces.forEach((t, i) => o.push(`<polyline class="cu" data-c="trace:${i}" points="${t.cells.map(c => X(c[0]) + ',' + Y(c[1])).join(' ')}" ${hit}/>`));
    doc.routes.wires.forEach((w, i) => o.push(`<line class="cu" data-c="wire:${i}" x1="${X(w.a[0])}" y1="${Y(w.a[1])}" x2="${X(w.b[0])}" y2="${Y(w.b[1])}" ${hit}/>`)); }
  o.push('</svg>'); return o.join('');
}
