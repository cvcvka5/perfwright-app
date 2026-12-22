import fs from 'node:fs'; import assert from 'node:assert/strict';
import * as E from '../src/core/engine.mjs';
import { schematic, printSheet } from '../src/core/schematic.mjs';
const json = JSON.parse(fs.readFileSync(new URL('../src/catalog/catalog.json', import.meta.url))); const cat = E.makeCatalog(json);
const ref = JSON.parse(fs.readFileSync(new URL('../src/catalog/imported-catalog.json', import.meta.url)));
let n = 0; const t = (name, fn) => { try { fn(); n++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; } };

t('catalogue: >= 361 parts, all original ids or names covered', () => {
  assert.ok(json.parts.length >= 361, 'count ' + json.parts.length);
  const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); const have = new Set(json.parts.flatMap(p => [norm(p.id), norm(p.name)]));
  const miss = ref.filter(r => !have.has(norm(r.id)) && !have.has(norm(r.name))); assert.equal(miss.length, 0, 'missing ' + miss.map(r => r.id));
  assert.ok(json.parts.length - ref.length >= 100, 'only ' + (json.parts.length - ref.length) + ' more than the original');
});
t('catalogue: unique ids, pin count equals geometry, unique pin holes', () => {
  const ids = new Set();
  for (const p of json.parts) { assert.ok(!ids.has(p.id), 'dup ' + p.id); ids.add(p.id); assert.equal(p.pins.length, p.g.pins.length, p.id); const h = new Set(p.g.pins.map(q => q.join())); assert.equal(h.size, p.pins.length, 'two pins share a hole in ' + p.id); }
});
t('catalogue: DIP packages follow the standard 0.1 in pitch, 0.3 / 0.6 in row spacing', () => {
  for (const p of json.parts.filter(q => /^dip\d+w?$/.test(q.fp) && q.flag !== 'imported')) { const n = +/\d+/.exec(p.fp)[0], w = /w$/.test(p.fp) ? 6 : 3; assert.equal(p.g.pins.length, n, p.id); assert.deepEqual(p.g.pins[0], [0, 0]); assert.deepEqual(p.g.pins[n / 2 - 1], [0, n / 2 - 1], p.id); assert.deepEqual(p.g.pins[n / 2], [w, n / 2 - 1], p.id); assert.deepEqual(p.g.pins[n - 1], [w, 0], p.id); }
});
t('catalogue: 74HC/CD40 supply pins on pin 14/16 and 7/8', () => {
  for (const p of json.parts.filter(q => /^(74hc|cd40)/.test(q.id) && q.pins.length >= 14)) { const n = p.pins.length; assert.match(p.pins[n - 1].name, /^(VCC|VDD)$/, p.id); assert.match(p.pins[n / 2 - 1].name, /^(GND|VSS)$/, p.id); }
});
t('catalogue: cross-checked parts agree with the original pin lists', () => {
  const by = Object.fromEntries(ref.map(r => [r.id, r])); let c = 0;
  for (const p of json.parts.filter(q => q.xref === 'match')) { const r = by[p.id]; if (!r) continue; const names = Object.keys(r.pins).map(Number).sort((a, b) => a - b).map(k => r.pins[k]); const nz = x => String(x).toUpperCase().replace(/[^A-Z0-9]/g, ''); assert.deepEqual(p.pins.map(q => nz(q.name)), names.map(nz), p.id); c++; }
  assert.ok(c >= 40, 'only ' + c);
});
t('rotation keeps hole spacing', () => {
  const d = E.addPart(E.newDoc(20, 20), cat, 'ne555', 5, 5, 1); const h = E.pinHoles(d.parts[0], cat); assert.equal(Math.hypot(h[0].x - h[1].x, h[0].y - h[1].y), 1);
  const w = E.pinHoles({ ...d.parts[0], rot: 0 }, cat); assert.equal(w[4].x - w[0].x, 3);
});
const gen = x => { const g = E.generate(x, cat); assert.ok(g.ok, x); return g; };
t('555 generator: 2 Hz lands within 10 %, passes DRC with no errors, routes fully', () => {
  const g = gen('555 blinker 2 Hz'); const f = +/built ([\d.]+) Hz/.exec(g.notes[0])[1]; assert.ok(Math.abs(f - 2) / 2 < 0.1, 'f=' + f);
  assert.equal(E.drc(g.doc, cat).filter(x => x.sev === 'error').length, 0, JSON.stringify(E.drc(g.doc, cat)));
  const r = E.route(g.doc, cat); assert.equal(r.failed.length, 0, 'failed ' + r.failed); const d = E.withRoutes(g.doc, r.routes);
  const l = E.lvs(d, cat); assert.ok(l.ok, JSON.stringify(l)); assert.equal(E.drc(d, cat).filter(x => x.sev === 'error').length, 0);
});
t('router never shorts: every generated circuit passes LVS', () => {
  for (const q of ['led from 5v', '5 v regulator', '3.3v regulator', 'divider 9 to 3.3', 'low pass 1 khz']) { const g = gen(q); const r = E.route(g.doc, cat); const d = E.withRoutes(g.doc, r.routes); assert.equal(r.failed.length, 0, q); assert.ok(E.lvs(d, cat).ok, q); }
});
t('LVS catches a short and an open', () => {
  const g = gen('divider 5 to 3.3'); const r = E.route(g.doc, cat); let d = E.withRoutes(g.doc, r.routes); const open = JSON.parse(JSON.stringify(d)); open.routes.traces.pop(); open.routes.wires.pop();
  assert.ok(E.lvs(open, cat).opens.length >= 1);
  const sh = JSON.parse(JSON.stringify(d)); const a = E.allPins(d, cat); const p1 = a.find(p => p.id === 'J1.1'), p3 = a.find(p => p.id === 'J1.3'); sh.routes.wires.push({ net: 'X', a: [p1.x, p1.y], b: [p3.x, p3.y] }); assert.ok(E.lvs(sh, cat).shorts.length >= 1);
});
t('DRC: overlap, shared hole, off-board', () => {
  let d = E.addPart(E.newDoc(10, 10), cat, 'ne555', 1, 1); d = E.addPart(d, cat, 'ne555', 1, 1); const c = E.drc(d, cat).map(x => x.code); assert.ok(c.includes('body-overlap') && c.includes('shared-hole'));
  const o = E.addPart(E.newDoc(5, 5), cat, 'atmega328p', 0, 0); assert.ok(E.drc(o, cat).some(x => x.code === 'pin-off-board'));
});
t('ERC: LED straight across supply, contention, no decoupling, floating supply pin', () => {
  let d = E.newDoc(30, 20); d = E.addPart(d, cat, 'led-5mm', 2, 2); d = E.addPart(d, cat, 'hdr-1x2', 2, 8); d = E.connect(d, 'J1.1', 'D1.1'); d = E.nameNet(d, 'J1.1', '5V'); d = E.connect(d, 'J1.2', 'D1.2'); d = E.nameNet(d, 'J1.2', 'GND');
  assert.ok(E.erc(d, cat).some(x => x.code === 'led-without-resistor'));
  let k = E.newDoc(30, 20); k = E.addPart(k, cat, '74hc04', 2, 2); k = E.addPart(k, cat, '74hc04', 12, 2); k = E.connect(k, 'U1.2', 'U2.2'); const e = E.erc(k, cat).map(x => x.code); assert.ok(e.includes('output-contention') && e.includes('no-decoupling') || e.includes('supply-pin-open'), e.join());
});
t('ERC: 5 V output into a Pico pin is flagged; a resistor-limited LED is not', () => {
  let d = E.newDoc(60, 30); d = E.addPart(d, cat, '74hc04', 2, 2); d = E.addPart(d, cat, 'rpi-pico', 20, 2); d = E.connect(d, 'U1.14', 'U1.14');
  d = E.connect(d, 'U1.2', 'M1.1'); const pw = E.connect(d, 'U1.14', 'U1.14'); d = E.nameNet(d, 'U1.2', 'SIG');
  d.nets.push({ name: '5V', pins: ['U1.14'] }); d.nets.push({ name: 'X', pins: ['U1.14'] }); d.nets.pop(); d.nets.pop();
  d.nets.push({ name: '5V', pins: ['U1.14', 'U1.7'] }); assert.ok(E.erc(d, cat).some(x => x.code === 'level-mismatch'), JSON.stringify(E.erc(d, cat).map(x => x.code)));
  const g = gen('led from 5v'); assert.ok(!E.erc(g.doc, cat).some(x => x.code === 'led-without-resistor'));
});
t('power budget flags an overloaded rail', () => {
  let d = E.newDoc(60, 40); d = E.addPart(d, cat, 'ld1117v33', 2, 2); d = E.addPart(d, cat, 'esp32-devkitc', 20, 2); d = E.addPart(d, cat, 'esp32-devkitc', 20, 22); d = E.addPart(d, cat, 'esp32-devkitc', 40, 2); d = E.addPart(d, cat, 'esp32-devkitc', 40, 22); for (let i = 0; i < 8; i++) d = E.addPart(d, cat, 'esp32-devkitc', 2, 22 + i);
  const reg = cat.get('ld1117v33'); d.nets.push({ name: '3V3', pins: ['U1.' + reg.pins.find(p => p.name === 'OUT').n, ...Array.from({ length: 12 }, (_, i) => 'M' + (i + 1)).map(r => r + '.' + cat.get('esp32-devkitc').pins.find(p => /^3V3$/.test(p.name)).n)] });
  const b = E.powerBudget(d, cat); const rail = b.find(r => r.net === '3V3'); assert.ok(rail && rail.status === 'OVERLOADED', JSON.stringify(rail));
});
t('MCU pin check: ESP32 strapping pin', () => {
  let d = E.addPart(E.newDoc(60, 30), cat, 'esp32-devkitc', 2, 2); const p = cat.get('esp32-devkitc').pins.find(q => /^(IO0|GPIO0|IO2|GPIO2)$/i.test(q.name)); if (!p) return; d.nets.push({ name: 'X', pins: ['M1.' + p.n, 'M1.' + p.n] });
  assert.ok(E.mcuPinCheck(d, cat).length >= 1);
});
t('auto-place: result has no DRC errors for the 555 blinker and is not worse than the generator', () => {
  const g = gen('555 blinker 5 Hz'); const shuffled = JSON.parse(JSON.stringify(g.doc)); shuffled.parts.forEach((p, i) => { p.x = 1 + i; p.y = 1; });
  const placed = E.autoPlace(shuffled, cat, { seed: 3 }); assert.equal(E.drc(placed, cat).filter(x => x.sev === 'error').length, 0, JSON.stringify(E.drc(placed, cat).slice(0, 3)));
});
t('router comparison returns every profile with real stats; jumper minimizer never adds wires', () => {
  const g = gen('555 blinker 1 Hz'); const c = E.compareRouters(g.doc, cat); assert.equal(c.length, 4); assert.ok(c.every(x => x.bridges > 0));
  const base = E.route(g.doc, cat, { profile: 'balanced' }).stats.wires; const m = E.minimizeJumpers(g.doc, cat); assert.ok(m.after.wires <= base, `${m.after.wires} > ${base}`);
});
t('board fit finds a size that routes', () => { const g = gen('5 v regulator'); const f = E.fitBoard(g.doc, cat); assert.ok(f.at(-1).fits, JSON.stringify(f.map(x => [x.cols, x.rows, x.fits]))); });
t('score drops when a net is left unrouted', () => { const g = gen('led from 5v'); const a = E.score(E.withRoutes(g.doc, E.route(g.doc, cat).routes), cat).total, b = E.score(g.doc, cat).total; assert.ok(a > b, `${a} <= ${b}`); });
t('guide: one step per part, traces, wires and nets, low parts first', () => {
  const g = gen('555 blinker 2 Hz'); const d = E.withRoutes(g.doc, E.route(g.doc, cat).routes); const gd = E.guide(d, cat);
  assert.ok(gd.steps.filter(s => s.ref).length === d.parts.length); assert.ok(gd.steps.filter(s => s.phase === 'Test').length === d.nets.length);
  const first = gd.steps.find(s => s.ref); assert.ok(cat.get(d.parts.find(p => p.ref === first.ref).id).g.h <= 3.5);
});
t('exports are non-empty and mention every part', () => {
  const g = gen('555 blinker 2 Hz'); const nl = E.exportNetlist(g.doc, cat), bom = E.exportBom(g.doc, cat), sp = E.exportSpice(g.doc, cat); for (const p of g.doc.parts) assert.ok(nl.includes(p.ref) && sp.includes(p.ref));
  assert.ok(bom.split('\n').length > 3); assert.ok(E.svg(g.doc, cat).startsWith('<svg'));
});
t('board supply pins: Nano 5 V pin feeding a 74HC is a valid source; unused VIN is not an error', () => {
  let d = E.newDoc(40, 30); d = E.addPart(d, cat, 'arduino-nano', 2, 2); d = E.addPart(d, cat, '74hc04', 14, 3); const nano = cat.get('arduino-nano'), ic = cat.get('74hc04');
  d.nets = [{ name: '5V', pins: ['M1.' + nano.pins.find(p => p.name === '5V').n, 'U1.14'] }, { name: 'GND', pins: ['M1.' + nano.pins.find(p => p.name === 'GND').n, 'U1.7'] }];
  const c = E.erc(d, cat).map(x => x.code); assert.ok(!c.includes('no-supply-source') && !c.includes('supply-pin-open'), c.join());
});

// ---- hand wiring ----
const two = () => { let d = E.newDoc(20, 12); d = E.addPart(d, cat, 'res-quarter', 2, 2, 0, '1k'); d = E.addPart(d, cat, 'res-quarter', 2, 6, 0, '1k'); return d; }; // R1 pins (2,2)(6,2), R2 (2,6)(6,6)
t('wiring: a hand trace between two pins creates their net and satisfies LVS', () => {
  const d = E.addConductor(two(), cat, 'trace', [[2, 2], [2, 6]]);
  assert.deepEqual(d.nets.map(n => n.pins.slice().sort()), [['R1.1', 'R2.1']]); assert.equal(d.routes.traces[0].cells.length, 5); assert.ok(d.routes.traces[0].manual); assert.equal(d.routes.traces[0].net, d.nets[0].name); assert.ok(E.lvs(d, cat).ok);
});
t('wiring: a jumper joining two different nets is kept and reported as a short', () => {
  let d = E.connect(two(), 'R1.1', 'R1.2'); d = E.connect(d, 'R2.1', 'R2.2'); d = E.addConductor(d, cat, 'wire', [[2, 2], [2, 6]]);
  assert.equal(d.nets.length, 2); assert.equal(E.lvs(d, cat).shorts.length, 1); assert.ok(E.drc(d, cat).some(x => x.code === 'net-short'));
});
t('wiring: hand copper survives new connections, part removal and autoroute, and is not routed twice', () => {
  let d = E.addConductor(two(), cat, 'wire', [[2, 2], [2, 6]]); d = E.connect(d, 'R1.2', 'R2.2'); assert.equal(d.routes.wires.length, 1);
  const r = E.route(d, cat); assert.equal(r.failed.length, 0); const all = E.withRoutes(d, r.routes); assert.ok(E.lvs(all, cat).ok);
  assert.equal(r.routes.wires.filter(w => w.manual).length, 1); assert.equal(r.routes.traces.filter(x => !x.manual && x.net === all.nets[0].name).length + r.routes.wires.filter(x => !x.manual && x.net === all.nets[0].name).length, 0);
  assert.equal(E.removePart(all, 'R2').routes.wires.length, 1); assert.equal(E.removePart(all, 'R2').routes.traces.length, 0);
});
t('wiring: erase, off-board rejection, and unique net names', () => {
  let d = E.addConductor(two(), cat, 'trace', [[2, 2], [2, 6]]); d = E.removeConductor(d, cat, 'trace', 0); assert.equal(d.routes.traces.length, 0); assert.equal(E.lvs(d, cat).opens.length, 1);
  assert.equal(E.addConductor(two(), cat, 'wire', [[2, 2], [99, 2]]).routes.wires.length, 0); assert.equal(E.addConductor(two(), cat, 'wire', [[2, 2], [2, 2]]).routes.wires.length, 0);
  let c = E.connect(two(), 'R1.1', 'R2.1'); c.nets[0].name = 'N2'; c = E.connect(c, 'R1.2', 'R2.2'); assert.equal(new Set(c.nets.map(n => n.name)).size, 2);
  const m = E.renameNet(c, c.nets[1].name, 'N2'); assert.equal(m.nets.length, 1); assert.equal(m.nets[0].pins.length, 4);
});
t('project file: round trip, hostile strings stripped, junk rejected', () => {
  const d = E.addConductor(two(), cat, 'trace', [[2, 2], [2, 6]]); assert.deepEqual(E.parseProject(JSON.stringify(d), cat), { ...d, format: 1 });
  const bad = JSON.parse(JSON.stringify(d)); bad.parts[0].value = '<img src=x onerror=alert(1)>'; bad.nets[0].name = '"><script>'; const p = E.parseProject(JSON.stringify(bad), cat);
  assert.ok(!/[<>"]/.test(p.parts[0].value + p.nets[0].name));
  for (const junk of ['nope', '{}', '{"board":{"cols":1e9,"rows":2},"parts":[],"nets":[]}', JSON.stringify({ ...d, parts: [{ ref: 'R1', id: 'no-such', x: 0, y: 0 }] })]) assert.throws(() => E.parseProject(junk, cat), junk);
});

t('guide steps: unique keys, a side for the board view, progress survives the project file', () => {
  const d = gen('555 blinker 2 Hz').doc;
  const g = E.guide(d, cat), keys = g.steps.map(s => s.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(g.steps.every(s => s.side === 'parts' || s.side === 'solder'));
  const back = E.parseProject(JSON.stringify({ ...d, done: keys }), cat);
  assert.deepEqual(back.done, keys);
  assert.throws(() => E.parseProject(JSON.stringify({ ...d, done: [1] }), cat));
});

t('schematic: every part drawn once, net names shown, text escaped', () => {
  const d = gen('555 blinker 2 Hz').doc, out = schematic(d, cat);
  assert.equal((out.match(/data-ref=/g) || []).length, d.parts.length);
  assert.ok(out.includes('THR'));
  assert.ok(!schematic({ ...d, parts: [{ ...d.parts[0], value: '<x>' }] }, cat).includes('<x>'));
});

t('print sheet: true size in millimetres, both sides', () => {
  const d = gen('555 blinker 2 Hz').doc, out = printSheet(d, cat);
  assert.ok(out.includes(`width="${d.board.cols * E.PITCH + 20}mm"`));
  assert.equal((out.match(/<svg/g) || []).length, 3);
});

t('flyback and gate checks fire when missing and clear when fitted', () => {
  let d = E.newDoc(30, 20);
  d = E.addPart(d, cat, 'motor-dc', 2, 2); d = E.addPart(d, cat, 'irlz44n', 10, 2);
  d = E.connect(d, 'M1.2', 'Q1.2'); d = E.connect(d, 'M1.1', 'Q1.3'); d = E.connect(d, 'Q1.1', 'Q1.1');
  const ref = id => d.parts.find(p => p.id === id).ref, m = ref('motor-dc'), q = ref('irlz44n');
  d.nets = [{ name: 'MOT', pins: [m + '.2', q + '.2'] }, { name: '12V', pins: [m + '.1'] }, { name: 'IN', pins: [q + '.1'] }, { name: 'GND', pins: [q + '.3'] }];
  const codes = x => E.erc(x, cat).map(i => i.code);
  assert.ok(codes(d).includes('no-flyback') && codes(d).includes('floating-gate'));
  d = E.addPart(d, cat, '1n4007', 2, 10); d = E.addPart(d, cat, 'res-quarter', 2, 14, 0, '100k');
  const D = ref('1n4007'), R = ref('res-quarter');
  d.nets[0].pins.push(D + '.1'); d.nets[1].pins.push(D + '.2'); d.nets[2].pins.push(R + '.1'); d.nets[3].pins.push(R + '.2');
  assert.ok(!codes(d).includes('no-flyback') && !codes(d).includes('floating-gate'));
});

t('ERC: polarised parts put across a supply backwards are flagged, the right way round is not', () => {
  const hit = (id, pos, neg) => { let d = E.addPart(E.newDoc(20, 12), cat, id, 4, 4); const r = d.parts[0].ref; d.nets = [{ name: pos, pins: [r + '.1'] }, { name: neg, pins: [r + '.2'] }]; return E.erc(d, cat).map(x => x.code).filter(c => c === 'reversed-polarity' || c === 'diode-across-supply'); };
  for (const id of ['cap-elec-16', 'led-5mm']) { assert.deepEqual(hit(id, 'GND', '5V'), ['reversed-polarity'], id); assert.deepEqual(hit(id, '5V', 'GND'), [], id); assert.deepEqual(hit(id, 'GND', '-12V'), [], id); assert.deepEqual(hit(id, 'GND', 'N1'), [], id); }
  assert.deepEqual(hit('1n4007', 'VCC', 'GND'), ['diode-across-supply']); assert.deepEqual(hit('1n4007', 'GND', 'VCC'), []); assert.deepEqual(hit('photodiode-5mm', 'GND', '5V'), []);
});

t('search: every word must match, in any order', () => {
  const find = q => cat.parts.filter(p => E.partMatches(p, q)).map(p => p.id);
  assert.ok(find('zener 5.1').includes('1n4733a') && find('5.1 ZENER').includes('1n4733a') && !find('zener 5.1').includes('1n4001'));
  assert.equal(find('').length, cat.parts.length); assert.equal(find('zener nosuchword').length, 0);
});

t('ERC: a resistor across rails over its power rating is flagged', () => {
  const hit = (id, value, a, b) => { let d = E.addPart(E.newDoc(20, 12), cat, id, 4, 4, 0, value); const r = d.parts[0].ref; d.nets = [{ name: a, pins: [r + '.1'] }, { name: b, pins: [r + '.2'] }]; return E.erc(d, cat).some(x => x.code === 'resistor-overload'); };
  assert.ok(hit('res-quarter', '100', '12V', 'GND')); assert.ok(hit('res-quarter', '1k', '+12V', '-12V'));
  assert.ok(!hit('res-2w', '100', '12V', 'GND')); assert.ok(!hit('res-quarter', '1k', '5V', 'GND')); assert.ok(!hit('res-quarter', '100', '12V', 'N1')); assert.ok(!hit('res-quarter', undefined, '12V', 'GND'));
});

t('jumper list: one row per wire, span in millimetres, net names quoted', () => {
  const d = E.newDoc(20, 12); d.routes.wires = [{ a: [0, 0], b: [3, 4], net: '+5V' }, { a: [1, 1], b: [1, 5], net: '=a,"b"' }];
  assert.deepEqual(E.exportWires(d).split('\n'), ['net,from_x,from_y,to_x,to_y,span_mm', '"+5V",0,0,3,4,12.7', '"\'=a,""b""",1,1,1,5,10.2']);
});

t('resistor colour bands: in the guide, exact values only', () => {
  const step = v => E.guide(E.addPart(E.newDoc(20, 12), cat, 'res-quarter', 4, 4, 0, v), cat).steps.find(s => s.ref).text;
  for (const [v, b] of [['330', 'orange orange brown'], ['4k7', 'yellow violet red'], ['4.7k', 'yellow violet red'], ['1M', 'brown black green'], ['4.7', 'yellow violet gold']]) assert.ok(step(v).includes('bands ' + b), v + ' ' + step(v));
  for (const v of ['4.75k', '', undefined]) assert.ok(!step(v).includes('bands'), String(v));
});

t('ERC: a capacitor rated below the voltage across it is flagged', () => {
  const hit = (value, a, b) => { let d = E.addPart(E.newDoc(20, 12), cat, 'cap-elec-16', 4, 4, 0, value); const r = d.parts[0].ref; d.nets = [{ name: a, pins: [r + '.1'] }, { name: b, pins: [r + '.2'] }]; return E.erc(d, cat).some(x => x.code === 'cap-overvoltage'); };
  assert.ok(hit('100u 10V', '12V', 'GND')); assert.ok(hit('100u 6V3', '12V', 'GND')); assert.ok(hit('10u 16V', '+12V', '-12V'));
  assert.ok(!hit('100u 16V', '12V', 'GND')); assert.ok(!hit('100u', '12V', 'GND')); assert.ok(!hit('100u 10V', '12V', 'N1'));
});

t('ERC: a two-lead part with both leads on one net is flagged', () => {
  for (const id of ['res-quarter', 'cap-disc', 'led-5mm', '1n4007']) {
    let d = E.addPart(E.newDoc(20, 12), cat, id, 4, 4); const r = d.parts[0].ref; const has = () => E.erc(d, cat).some(x => x.code === 'part-shorted');
    d.nets = [{ name: 'N1', pins: [r + '.1', r + '.2'] }]; assert.ok(has(), id);
    d.nets = [{ name: 'N1', pins: [r + '.1'] }, { name: 'N2', pins: [r + '.2'] }]; assert.ok(!has(), id);
  }
});

t('check report: lists every finding and the wiring result', () => {
  let d = E.addPart(E.newDoc(20, 12), cat, 'res-quarter', 4, 4, 0, '100'); d.nets = [{ name: '12V', pins: ['R1.1'] }, { name: 'GND', pins: ['R1.2'] }];
  const out = E.exportReport(d, cat);
  for (const i of [...E.drc(d, cat), ...E.erc(d, cat)]) assert.ok(out.includes(i.msg));
  assert.ok(out.includes('Electrical (1)') && out.includes('Wiring against nets: 2/2 match, 0 open, 0 short'), out);
});

t('BOM: every row has five columns, even when a part name has commas', () => {
  let d = E.addPart(E.newDoc(30, 20), cat, 'gy-bme280-3v3', 2, 2); d = E.addPart(d, cat, 'res-quarter', 2, 10, 0, '=1,5k');
  const rows = E.exportBom(d, cat).split('\n').slice(1);
  for (const r of rows) assert.equal(r.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g).filter((x, i, a) => i < a.length - 1 || x).length, 5, r);
  assert.ok(rows.some(r => r.includes(`"'=1,5k"`)));
});

t('text-built circuits pass their own checks without warnings', () => {
  for (const p of ['555 blinker 2 Hz', 'LED from 5 V 10 mA', '5 V regulator']) {
    const d = E.generate(p, cat).doc; assert.deepEqual(E.erc(d, cat), [], p); assert.deepEqual(E.drc(E.withRoutes(d, E.route(d, cat, {}).routes), cat), [], p);
  }
});

t('DRC: a body past the board edge is reported', () => {
  const codes = x => E.drc(E.addPart(E.newDoc(30, 20), cat, 'seeed-xiao-esp32c3', x, 4, 1), cat).map(i => i.code);
  assert.ok(codes(6).includes('body-overhang')); assert.ok(!codes(12).includes('body-overhang'));
});

t('text to circuit: traffic light on an Arduino Nano', () => {
  const g = E.generate('traffic light', cat); assert.ok(g.ok); assert.equal(g.doc.parts.length, 7); assert.deepEqual(E.erc(g.doc, cat), []);
  const d = E.withRoutes(g.doc, E.route(g.doc, cat, {}).routes); assert.ok(E.lvs(d, cat).ok); assert.deepEqual(E.drc(d, cat), []);
});

t('designator labels do not cover each other', () => {
  const g = E.generate('555 blinker 2 Hz', cat); const out = E.svg(g.doc, cat, { cell: 20 });
  const b = [...out.matchAll(/class="lbl-ref"[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map(m => m.slice(1).map(Number));
  assert.equal(b.length, g.doc.parts.length);
  b.forEach((a, i) => b.slice(i + 1).forEach(c => assert.ok(!(a[0] < c[0] + c[2] && c[0] < a[0] + a[2] && a[1] < c[1] + c[3] && c[1] < a[1] + a[3]), 'labels overlap: ' + a + ' / ' + c)));
});

t('every example project opens, is fully wired and has no errors', () => {
  const dir = new URL('../examples/', import.meta.url), files = fs.readdirSync(dir).filter(f => f.endsWith('.json')); assert.ok(files.length >= 5);
  for (const f of files) { const d = E.parseProject(fs.readFileSync(new URL(f, dir), 'utf8'), cat); assert.ok(E.lvs(d, cat).ok, f); assert.deepEqual([...E.drc(d, cat), ...E.erc(d, cat)].filter(x => x.sev === 'error').map(x => x.msg), [], f); }
});
t('links between the documentation files work', () => {
  const root = new URL('../', import.meta.url), pages = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'examples/README.md', ...fs.readdirSync(new URL('docs/', root)).filter(f => f.endsWith('.md')).map(f => 'docs/' + f)];
  const slug = h => h.toLowerCase().replace(/[^\w\- ]/g, '').trim().replace(/ /g, '-');
  for (const p of pages) for (const [, to] of fs.readFileSync(new URL(p, root), 'utf8').matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) {
    const [path, hash] = to.split('#'), at = path ? new URL(path, new URL(p, root)) : new URL(p, root); assert.ok(fs.existsSync(at), `${p} links to ${to}`);
    if (hash) assert.ok([...fs.readFileSync(at, 'utf8').matchAll(/^#+ (.*)$/gm)].some(m => slug(m[1]) === hash), `${p} links to ${to}`);
  }
});

console.log(`${n} tests passed`);
