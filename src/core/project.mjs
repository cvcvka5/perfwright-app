// Reads project files. They are untrusted input, so only known fields and bounded values get through.
import { pickFiles, validName, MOST_TEXT } from './sources.mjs';
import { readDims } from './dims.mjs';
import { cleanSizes } from './measured.mjs';
import { canReorder, isOrder } from './pinout.mjs';
import { cleanText } from './util.mjs';
import { brainOf } from './boards.mjs';
import { canStand, unusedNet, nameTaken } from './doc.mjs';
import { MAX_NOTES, TAG_REACH } from './notes.mjs';
import { BREAD } from './breadboard.mjs';
import { readEnclosure } from './enclosure.mjs';
import { WIRE_COLOURS, WIRE_GAUGES } from './cutlist.mjs';

// What the page never writes but a hand-made file can hold: two parts of one reference, a pin that is not there,
// two nets of one name, one pin in two nets. Nothing is refused for it; the file opens with each of them put right.
function mend(d, cat) {
  const pins = new Map();
  for (const part of d.parts) {
    if (pins.has(part.ref)) {
      const pre = part.ref.replace(/\d+$/, '');
      let n = 1;
      while (d.parts.some(p => p.ref === pre + n)) n++;
      part.ref = pre + n;
    }
    pins.set(part.ref, new Set(cat.get(part.id).pins.map(pin => String(pin.n))));
  }
  const nets = [],
    at = new Map(); // pin -> the net that has it
  for (const net of d.nets) {
    const mine = [...new Set(net.pins)].filter(id => {
      const [ref, pin] = id.split('.');
      return pins.get(ref)?.has(pin);
    });
    // a pin in two nets joins them
    const into = mine.map(id => at.get(id)).find(Boolean);
    const target = into || { ...net, pins: [] };
    if (!into) {
      for (let n = 2; nets.some(q => q.name === target.name); n++) target.name = `${net.name} ${n}`;
      nets.push(target);
    }
    for (const id of mine)
      if (!at.has(id)) {
        at.set(id, target);
        target.pins.push(id);
      }
  }
  d.nets = nets;
}

// Project files are untrusted input: keep only known fields, bounded numbers and markup-free strings.
export function parseProject(text, cat) {
  const fail = what => {
    throw new Error('Not a valid Perfwright project: ' + what);
  };
  let j = text;
  try {
    if (typeof text === 'string') j = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    fail('the file is cut off or not JSON');
  }
  const int = (v, lo, hi, what) => (Number.isInteger(v) && v >= lo && v <= hi ? v : fail(what));
  const list = (v, max, what) => (Array.isArray(v) && v.length <= max ? v : fail(what));
  if (!j?.board) fail('no board');
  const entry = (v, what) => (v && typeof v === 'object' ? v : fail(what));
  const hole = c => [int(list(c, 2, 'hole')[0], 0, 199, 'hole'), int(c[1], 0, 199, 'hole')];
  const d = {
    board: {
      cols: int(j.board.cols, 6, 120, 'board size'),
      rows: int(j.board.rows, 6, 80, 'board size'),
      maxH: Number(j.board.maxH) || 0,
      ...readDims(j.board),
    },
    parts: [],
    nets: [],
    routes: { traces: [], wires: [] },
  };
  for (const p of list(j.parts, 1000, 'parts')) {
    entry(p, 'parts');
    if (!cat.get(p.id)) fail('unknown part ' + cleanText(p.id));
    const q = {
      ref: /^[A-Za-z]{1,6}\d{1,4}$/.test(p.ref) ? p.ref : fail('part reference'),
      id: p.id,
      x: int(p.x, -200, 200, 'position'),
      y: int(p.y, -200, 200, 'position'),
      rot: int(p.rot ?? 0, 0, 3, 'rotation'),
    };
    if (p.fixed === true) q.fixed = true;
    if (p.value != null) q.value = cleanText(p.value);
    if (p.name != null && cleanText(p.name)) q.name = cleanText(p.name).slice(0, 24);
    if (p.up === true && canStand(cat.get(p.id))) q.up = true;
    if (typeof p.uid === 'string' && /^[\w/-]{1,200}$/.test(p.uid)) q.uid = p.uid;
    if (/^[A-Za-z]{1,6}\d{1,4}$/.test(p.for)) q.for = p.for;
    if (p.supply === 'VCC' || p.supply === '3V3') q.supply = p.supply;
    if (p.onCase === true) {
      // on the case: no holes of its own, a pad on the board for each lead
      const pins = new Set(cat.get(p.id).pins.map(pin => String(pin.n)));
      delete q.up;
      q.onCase = true;
      q.leads = Object.fromEntries(
        Object.entries(entry(p.leads ?? {}, 'leads')).map(([n, at]) => [
          pins.has(n) ? n : fail('lead of a pin the part does not have'),
          hole(at),
        ]),
      );
      if (p.lead != null) q.lead = int(p.lead, 10, 2000, 'lead length');
    }
    if (p.tag != null) {
      const near = v => (Number.isFinite(v) && Math.abs(v) <= TAG_REACH ? v : fail('name tag'));
      q.tag = [near(list(p.tag, 2, 'name tag')[0]), near(p.tag[1])];
    }
    d.parts.push(q);
  }
  // a colour the app does not know is dropped
  const colour = c => ({
    ...(Object.hasOwn(WIRE_COLOURS, c.colour) ? { colour: c.colour } : {}),
    ...(Object.hasOwn(WIRE_GAUGES, c.awg) ? { awg: +c.awg } : {}),
    ...(Number.isFinite(c.amps) && c.amps > 0 && c.amps <= 1000 ? { amps: c.amps } : {}),
  });
  for (const n of list(j.nets, 2000, 'nets').map(n => entry(n, 'nets')))
    d.nets.push({
      ...colour(n),
      name: cleanText(n.name) || unusedNet(d.nets),
      pins: list(n.pins, 2000, 'net pins').map(x => (/^[A-Za-z]{1,6}\d{1,4}\.\d{1,3}$/.test(x) ? x : fail('pin id'))),
    });
  mend(d, cat);
  const meta = c => ({ net: cleanText(c.net), ...(c.manual ? { manual: true } : {}) });
  for (const t of list(j.routes?.traces ?? [], 5000, 'traces').map(t => entry(t, 'traces'))) {
    const cells = list(t.cells, 2000, 'trace').map(hole);
    if (cells.length) d.routes.traces.push({ ...meta(t), cells });
  }
  for (const w of list(j.routes?.wires ?? [], 5000, 'wires').map(w => entry(w, 'wires')))
    d.routes.wires.push({
      ...meta(w),
      ...colour(w),
      ...(w.locked === 'hand' || w.locked === 'routed' ? { locked: w.locked, manual: true } : {}),
      a: hole(w.a),
      b: hole(w.b),
      ...(w.via?.length ? { via: list(w.via, 200, 'wire corners').map(hole) } : {}),
    });
  if (j.board.strip === true) {
    d.board.strip = true;
    d.routes.cuts = list(j.routes?.cuts ?? [], 5000, 'track cuts').map(c => ({
      x: int(c?.x, 0, 199, 'track cut'),
      y: int(c?.y, 0, 199, 'track cut'),
      ...(c.between === true ? { between: true } : {}),
      ...(c.manual ? { manual: true } : {}),
    }));
  }
  if (j.board.bread === true) {
    // breadboards come in two sizes, have no holes to drill and are never stripboard
    if (!BREAD.sizes.includes(d.board.cols) || d.board.rows !== BREAD.rows || j.board.strip === true)
      fail('no breadboard of that size');
    d.board.bread = true;
  }
  const mounts = list(d.board.bread ? [] : (j.board.mounts ?? []), 40, 'mounting holes').map(hole);
  if (mounts.length) d.board.mounts = mounts;
  if (typeof j.ran === 'string' && /^[a-z0-9]{1,10}$/.test(j.ran)) d.ran = j.ran;
  if (j.readings && typeof j.readings === 'object') {
    d.readings = {};
    for (const [n, v] of Object.entries(j.readings).slice(0, 2000))
      if (v === 'moving' || (Number.isFinite(v) && Math.abs(v) < 1000)) d.readings[cleanText(n)] = v;
  }
  if (j.sheet != null) {
    const sheet = entry(j.sheet, 'schematic'),
      pin = x => (typeof x === 'string' && /^[A-Za-z]{1,6}\d{1,4}\.\d{1,3}$/.test(x) ? x : fail('schematic pin'));
    d.sheet = {};
    const symbols = Object.entries(entry(sheet.symbols ?? {}, 'schematic symbols'));
    if (symbols.length > 1000) fail('schematic symbols');
    if (symbols.length)
      d.sheet.symbols = Object.fromEntries(
        symbols.map(([ref, at]) => {
          const [x, y, turns] = list(at, 3, 'symbol place');
          if (!/^[A-Za-z]{1,6}\d{1,4}$/.test(ref)) fail('part reference');
          return [
            ref,
            [int(x, 0, 1e5, 'symbol place'), int(y, 0, 1e5, 'symbol place'), int(turns, 0, 3, 'symbol turn')],
          ];
        }),
      );
    const points = v =>
      list(v, 60, 'schematic corners').map(c =>
        list(c, 2, 'schematic corner').map(n => int(n, 0, 1e5, 'schematic corner')),
      );
    const wires = list(sheet.wires ?? [], 4000, 'schematic wires').map(w => {
      const [a, b, via] = list(w, 3, 'schematic wire');
      return via ? [pin(a), pin(b), points(via)] : [pin(a), pin(b)];
    });
    const stubs = Object.entries(entry(sheet.stubs ?? {}, 'schematic free wires'));
    if (stubs.length > 1000) fail('schematic free wires');
    if (stubs.length) d.sheet.stubs = Object.fromEntries(stubs.map(([at, way]) => [pin(at), points(way)]));
    if (wires.length) d.sheet.wires = wires;
    const labels = list(sheet.labels ?? [], 4000, 'schematic labels').map(pin);
    if (labels.length) d.sheet.labels = labels;
    if (sheet.hand === true) d.sheet.hand = true;
    if (!Object.keys(d.sheet).length) delete d.sheet;
  }
  for (const p of d.parts) if (p.name && nameTaken(d, p.ref, p.name)) delete p.name;
  if (j.pinouts && typeof j.pinouts === 'object') {
    const valid = Object.entries(j.pinouts).filter(([id, order]) => {
      const def = cat.byId.get(id);
      return def && canReorder(def) && isOrder(order, def.pins.length);
    });
    if (valid.length) d.pinouts = Object.fromEntries(valid);
  }
  const sizes = cleanSizes(j.measured, cat);
  if (sizes) d.measured = sizes;
  // one program per board; older files have one `sketch`, which is the first board's
  const fits = text => typeof text === 'string' && text.length <= MOST_TEXT;
  const programs = Object.entries(j.programs && typeof j.programs === 'object' ? j.programs : {})
    .filter(([ref, text]) => /^([A-Za-z]{1,6}\d{1,4})?$/.test(ref) && fits(text))
    .slice(0, 1000);
  if (!programs.length && fits(j.sketch) && j.sketch) programs.push([brainOf(d)?.ref ?? '', j.sketch]);
  if (programs.length) d.programs = Object.fromEntries(programs);
  const files = Object.entries(j.files && typeof j.files === 'object' ? j.files : {})
    .filter(([ref]) => /^[A-Za-z]{1,6}\d{1,4}$/.test(ref))
    .slice(0, 1000)
    .map(([ref, mine]) => [
      ref,
      pickFiles(
        Object.entries(mine && typeof mine === 'object' ? mine : {}),
        (name, text) => (validName(name, 'arduino') || validName(name, 'python')) && fits(text),
      ).files,
    ])
    .filter(([, mine]) => Object.keys(mine).length);
  if (files.length) d.files = Object.fromEntries(files);
  if (j.done != null)
    d.done = list(j.done, 4000, 'build progress').map(k =>
      typeof k === 'string' && k.length <= 20000 ? k : fail('build progress'),
    );
  const ignored = list(j.ignored ?? [], 500, 'ignored findings').filter(k => typeof k === 'string' && k.length <= 300);
  if (ignored.length) d.ignored = ignored;
  // what the datasheet says about the project
  const info = Object.entries({ name: 80, description: 600, author: 60, version: 20 }).flatMap(([key, most]) =>
    // line breaks stay; other control characters would stop the datasheet drawing from opening
    typeof j.info?.[key] === 'string' && j.info[key]
      ? [
          [
            key,
            j.info[key]
              .replace(/[\x00-\x08\x0b-\x1f\x7f\ufffe\uffff]+/g, ' ')
              .slice(0, most)
              .toWellFormed(),
          ],
        ]
      : [],
  );
  if (info.length) d.info = Object.fromEntries(info);
  if (j.enclosure != null) d.enclosure = readEnclosure(j.enclosure, fail);
  const notes = list(j.notes ?? [], MAX_NOTES, 'notes').flatMap(n => {
    entry(n, 'note');
    const [x, y] = [int(n.x, 0, 199, 'note'), int(n.y, 0, 199, 'note')],
      text = cleanText(n.text);
    return text ? [{ x, y, text }] : [];
  });
  if (notes.length) d.notes = notes;
  if (j.name != null) d.name = cleanText(j.name).slice(0, 60);
  return { ...d, format: 1 };
}
