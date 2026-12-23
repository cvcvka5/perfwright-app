// Reads a KiCad schematic (.kicad_sch, KiCad 6 and newer) and works out which pins are connected.
// The result has the shape of a KiCad netlist, so import and update work as they do for netlists.
import { readSexpr } from './kicad.mjs';

export const isSchematic = text => /^\s*\(kicad_sch\b/.test(text);
// the files of KiCad 5 and older
export const isOldSchematic = text => /^\s*EESchema Schematic File/.test(text);

const MOST_SHEETS = 200,
  MOST_ITEMS = 100000; // pins, wires and labels, counted once for every use of a sheet
const OLD =
  'This is a schematic of KiCad 5 or older (.sch). Open it in KiCad 6 or newer, save it, and choose the .kicad_sch file.';

const kids = (node, tag) => node.filter(x => Array.isArray(x) && x[0] === tag),
  kid = (node, tag) => node.find(x => Array.isArray(x) && x[0] === tag),
  word = (node, tag) => String(kid(node, tag)?.[1] ?? '');
const bad = what => {
  throw new Error('This schematic is damaged: ' + what + '.');
};
// millimetres as whole steps of 0.1 um, so that equal places compare equal
const unit = v => {
  const n = Math.round(Number(v) * 1e4);
  return Number.isFinite(n) && Math.abs(n) < 1e9 ? n : bad('a position is not a number');
};
const place = node => {
  const at = kid(node, 'at');
  return at ? [unit(at[1]), unit(at[2])] : bad('something has no position');
};
const textOf = node => (typeof node[1] === 'string' ? node[1] : bad('something has no name'));
const property = (node, ...names) => String(kids(node, 'property').find(p => names.includes(p[1]))?.[2] ?? '');
const hidden = node => node.includes('hide') || word(node, 'hide') === 'yes';

function parse(text, file) {
  if (isOldSchematic(text)) throw new Error(OLD);
  if (!isSchematic(text)) throw new Error(`${file || 'This file'} is not a KiCad schematic.`);
  const top = readSexpr(text, 'schematic');
  if (top?.[0] !== 'kicad_sch') throw new Error(`${file || 'This file'} is not a KiCad schematic.`);
  return top;
}

// a slash in a name is not a step in the sheet path, KiCad writes it this way
const escaped = name => name.replaceAll('/', '{slash}');
const fileName = path => path.replaceAll('\\', '/').split('/').pop();
// the file a sheet names, among the files that were chosen
function findFile(files, from, wanted) {
  const parts = from.replaceAll('\\', '/').split('/').slice(0, -1);
  for (const step of wanted.replaceAll('\\', '/').split('/'))
    if (step === '..') parts.pop();
    else if (step !== '.') parts.push(step);
  const path = parts.join('/');
  if (files.has(path)) return path;
  const same = [...files.keys()].filter(name => fileName(name) === fileName(wanted));
  return same.length === 1 ? same[0] : null;
}
const sheetsOf = top =>
  kids(top, 'sheet').map(sheet => ({
    name: property(sheet, 'Sheetname', 'Sheet name'),
    file: property(sheet, 'Sheetfile', 'Sheet file'),
    uuid: word(sheet, 'uuid'),
    pins: kids(sheet, 'pin').map(pin => ({ name: textOf(pin), at: place(pin) })),
  }));
// the one file that no other one uses as a sheet
function rootOf(files, parsed) {
  const used = new Set();
  for (const [name, top] of parsed)
    for (const sheet of sheetsOf(top)) {
      const file = findFile(files, name, sheet.file);
      if (file && file !== name) used.add(file);
    }
  const roots = [...parsed.keys()].filter(name => !used.has(name));
  if (roots.length === 1) return roots[0];
  // files that were chosen along with the others and are not part of them: the one with sheets is meant
  const main = roots.filter(name => sheetsOf(parsed.get(name)).length);
  if (main.length === 1) return main[0];
  if (!roots.length) throw new Error('These sheets use each other in a circle.');
  throw new Error(
    `These are separate schematics: ${roots.map(fileName).join(', ')}. Choose the files of one project only.`,
  );
}

// ---- symbols ----
// "[1,2,5-7]" stands for several pins at one place
function numbers(text) {
  const inner = /^\[([\w ,-]+)\]$/.exec(text);
  if (!inner) return [text];
  return inner[1].split(',').flatMap(piece => {
    const range = /^\s*([A-Za-z]*)(\d+)\s*-\s*\1(\d+)\s*$/.exec(piece);
    if (!range) return [piece.trim()];
    const [, letters, from, to] = range;
    if (to - from > 1000) bad('a pin range is too long');
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => letters + (+from + i));
  });
}
function readSymbol(node) {
  const pins = [];
  for (const sub of kids(node, 'symbol')) {
    const [, unitNo = '0', style = '0'] = /_(\d+)_(\d+)$/.exec(textOf(sub)) || [];
    for (const pin of kids(sub, 'pin'))
      pins.push({
        unit: +unitNo,
        style: +style,
        type: String(pin[1]),
        hidden: hidden(pin),
        at: place(pin),
        name: word(pin, 'name'),
        number: word(pin, 'number'),
      });
  }
  const power = kid(node, 'power');
  return { power: !!power, localPower: power?.[1] === 'local', pins };
}
// where a pin of a symbol is on the sheet: the library has y upwards, then the symbol is turned and mirrored
function turned([px, py], angle, mirror) {
  let x = px,
    y = -py;
  for (let turns = (((Math.round(angle / 90) % 4) + 4) % 4) | 0; turns; turns--) [x, y] = [y, -x];
  if (mirror === 'x') y = -y;
  if (mirror === 'y') x = -x;
  return [x, y];
}

// ---- buses ----
// The names of a bus: D[0..7], {SDA SCL}, USB{DP DM} or an alias. Returns null for the name of a wire.
function members(text, aliases, depth = 0) {
  if (depth > 3) return null;
  const vector = /^(.*[^~_^])\[(\d+)\.\.(\d+)\]$/.exec(text);
  if (vector) {
    const [, name, a, b] = vector,
      from = Math.min(a, b),
      count = Math.abs(a - b) + 1;
    if (count > 256) bad('a bus is too wide');
    return Array.from({ length: count }, (_, i) => name + (from + i));
  }
  const group = /^([^{}]*?)\{(.+)\}$/.exec(text);
  if (group && !/[~_^]$/.test(group[1])) {
    const inside = group[2].split(' ').filter(Boolean);
    if (inside.length < 2 && !aliases.has(inside[0])) return null;
    const list = inside.flatMap(
      one => (aliases.has(one) ? aliases.get(one) : members(one, aliases, depth + 1)) || [one],
    );
    if (list.length > 256) bad('a bus is too wide');
    return group[1] ? list.map(one => `${group[1]}.${one}`) : list;
  }
  return null;
}

// ---- connections ----
function joiner() {
  const parent = new Map();
  const find = key => {
    if (!parent.has(key)) parent.set(key, key);
    while (parent.get(key) !== key) {
      parent.set(key, parent.get(parent.get(key)));
      key = parent.get(key);
    }
    return key;
  };
  return { find, join: (a, b) => parent.set(find(a), find(b)) };
}
const onSegment = ([x, y], [[ax, ay], [bx, by]]) =>
  x >= Math.min(ax, bx) &&
  x <= Math.max(ax, bx) &&
  y >= Math.min(ay, by) &&
  y <= Math.max(ay, by) &&
  (bx - ax) * (y - ay) === (by - ay) * (x - ax);
const segments = (top, tag) =>
  kids(top, tag).map(line => {
    const ends = kids(kid(line, 'pts') || [], 'xy').map(p => [unit(p[1]), unit(p[2])]);
    return ends.length === 2 ? ends : bad('a wire has no two ends');
  });

const LABELS = ['label', 'global_label', 'hierarchical_label'];
// which name wins when a net has several
const RANK = { global: 4, power: 3, local: 2, sheet: 1 };

// text: the schematic, or a Map from file name to text when it has several sheets.
// Returns { comps, nets, root: the name of the top file }.
export function readSchematic(input) {
  const files = typeof input === 'string' ? new Map([['', input]]) : input,
    parsed = new Map();
  if (!files.size) throw new Error('There is no schematic in these files.');
  if (files.size > MOST_SHEETS) throw new Error('There are too many files.');
  for (const [name, text] of files) parsed.set(name, parse(text, fileName(name)));
  const root = rootOf(files, parsed),
    rootTop = parsed.get(root),
    version = +word(rootTop, 'version'),
    rootId = word(rootTop, 'uuid');
  // KiCad 6 keeps the references of all sheets in the root file
  const old = new Map(
    kids(kid(rootTop, 'symbol_instances') || [], 'path').map(p => [
      textOf(p),
      { ref: word(p, 'reference'), unit: +word(p, 'unit') },
    ]),
  );
  const wires = joiner(),
    buses = joiner(),
    pins = [], // { key, ref, number, fn }
    names = [], // { key, kind, name, depth }
    comps = new Map(),
    sheets = [],
    unannotated = new Set();
  let items = 0,
    looked = 0; // wires compared with junctions and labels
  const count = n => {
    if ((items += n) > MOST_ITEMS) throw new Error('This schematic is too large.');
  };

  const walk = (file, path, ids, above) => {
    if (sheets.length >= MOST_SHEETS) throw new Error('This schematic has too many sheets.');
    const top = parsed.get(file),
      here = sheets.length,
      key = ([x, y]) => `${here}|${x},${y}`,
      local = name => `L${here}|${name}`,
      aliases = new Map(kids(top, 'bus_alias').map(a => [textOf(a), (kid(a, 'members') || []).slice(1).map(String)])),
      sheet = { here, aliases, buses: new Map(), local };
    sheets.push(sheet);

    const lines = segments(top, 'wire'),
      busLines = segments(top, 'bus'),
      junctions = kids(top, 'junction').map(place);
    count(lines.length + busLines.length);
    for (const [a, b] of lines) wires.join(key(a), key(b));
    for (const [a, b] of busLines) buses.join(key(a), key(b));
    // a junction or a label also connects in the middle of a wire; a pin and the end of another wire do not
    const tap = (at, list, graph) => {
      let found = false;
      if ((looked += list.length) > 5e7) throw new Error('This schematic is too large.');
      for (const line of list)
        if (onSegment(at, line)) {
          graph.join(key(at), key(line[0]));
          found = true;
        }
      return found;
    };
    for (const at of junctions) {
      tap(at, lines, wires);
      tap(at, busLines, buses);
    }
    // what is written on one bus: the same members under other names
    const onBus = (at, entry) => {
      const id = buses.find(key(at));
      (sheet.buses.get(id) || sheet.buses.set(id, []).get(id)).push(entry);
    };

    for (const tag of LABELS)
      for (const label of kids(top, tag)) {
        count(1);
        const at = place(label),
          name = textOf(label),
          list = members(name, aliases),
          global = tag === 'global_label';
        if (list) {
          tap(at, busLines, buses);
          onBus(at, { list });
          for (const one of list) {
            if (global) wires.join(local(one), `G|${one}`);
            names.push({
              key: local(one),
              kind: global ? 'global' : 'local',
              name: global ? one : path + escaped(one),
              depth: ids.length,
            });
          }
          continue;
        }
        tap(at, lines, wires);
        const id = global ? `G|${name}` : local(name);
        wires.join(key(at), id);
        names.push({
          key: id,
          kind: global ? 'global' : 'local',
          name: global ? name : path + escaped(name),
          depth: ids.length,
        });
      }

    const library = new Map(kids(kid(top, 'lib_symbols') || [], 'symbol').map(s => [textOf(s), readSymbol(s)]));
    for (const symbol of kids(top, 'symbol')) {
      const libId = word(symbol, 'lib_id'),
        def = library.get(word(symbol, 'lib_name') || libId);
      if (!def) bad(`the symbol ${libId || '?'} is not stored in the file`);
      const uuid = word(symbol, 'uuid'),
        mine = '/' + ids.join('/'),
        used = kids(kid(symbol, 'instances') || [], 'project')
          .flatMap(project => kids(project, 'path'))
          .find(p => p[1] === mine),
        older = old.get('/' + [...ids.slice(1), uuid].join('/')),
        ref = (used && word(used, 'reference')) || older?.ref || property(symbol, 'Reference'),
        unitNo = +((used && word(used, 'unit')) || older?.unit || word(symbol, 'unit') || 1),
        style = +(word(symbol, 'body_style') || word(symbol, 'convert') || 1),
        value = property(symbol, 'Value'),
        at = place(symbol),
        angle = Number(kid(symbol, 'at')[3]) || 0,
        mirror = word(symbol, 'mirror'),
        alternates = new Map(kids(symbol, 'pin').map(p => [String(p[1]), word(p, 'alternate')]));
      // power symbols and flags start with # and are not parts
      const part = !def.power && !ref.startsWith('#') && word(symbol, 'on_board') !== 'no';
      if (part) {
        if (!ref || /\?$/.test(ref)) unannotated.add(ref || value);
        const comp = comps.get(ref) || {
          ref,
          value,
          footprint: property(symbol, 'Footprint'),
          lib: libId.split(':')[0],
          part: libId.slice(libId.indexOf(':') + 1),
          path: ids.length > 1 ? `/${ids.slice(1).join('/')}/` : '/',
          uuids: [],
        };
        comp.uuids.push(uuid);
        comps.set(ref, comp);
      }
      for (const pin of def.pins) {
        if ((pin.unit && pin.unit !== unitNo) || (pin.style && pin.style !== style)) continue;
        count(1);
        const [x, y] = turned(pin.at, angle, mirror),
          where = key([at[0] + x, at[1] + y]);
        wires.find(where);
        if (def.power) {
          if (pin.type !== 'power_in') continue; // a power flag names nothing
          // from KiCad 8 the value of a power symbol names the net, before that the name of its pin
          const name = version >= 20231120 ? value : pin.name,
            id = def.localPower ? local(name) : `G|${name}`;
          wires.join(where, id);
          names.push({ key: id, kind: 'power', name, depth: ids.length });
          continue;
        }
        // a hidden supply pin is on the supply of the same name, without a wire
        if (pin.hidden && pin.type === 'power_in') {
          wires.join(where, `G|${pin.name}`);
          names.push({ key: `G|${pin.name}`, kind: 'power', name: pin.name, depth: ids.length });
        }
        if (!part) continue;
        const name = alternates.get(pin.number) || pin.name;
        for (const number of numbers(pin.number)) pins.push({ key: where, ref, number, fn: name === '~' ? '' : name });
      }
    }

    for (const child of sheetsOf(top)) {
      const target = findFile(files, file, child.file);
      if (!target)
        throw new Error(
          `The sheet “${child.name}” is in the file ${fileName(child.file)}, which was not chosen. Choose all .kicad_sch files of the project together, or a zip of it.`,
        );
      if (above.includes(target) || target === file) throw new Error(`The sheet “${child.name}” contains itself.`);
      const below = walk(target, `${path}${child.name}/`, [...ids, child.uuid], [...above, file]);
      for (const pin of child.pins) {
        count(1);
        const list = members(pin.name, aliases);
        if (!list) {
          const id = below.local(pin.name);
          tap(pin.at, lines, wires);
          wires.join(key(pin.at), id);
          names.push({ key: id, kind: 'sheet', name: below.path + escaped(pin.name), depth: ids.length + 1 });
          continue;
        }
        // a bus: the members go to the sheet below one by one, under the names they have there
        tap(pin.at, busLines, buses);
        const outside = sheet.buses.get(buses.find(key(pin.at))) || [];
        // the wires of that bus may have other names outside: then they go in order, as KiCad takes them
        for (const label of outside.length ? outside : [{ list }]) {
          if (label.list.length !== list.length)
            throw new Error(
              `The bus at the sheet pin “${pin.name}” of “${child.name}” has ${label.list.length} wires outside the sheet and ${list.length} inside. Perfwright cannot follow that: give both the same name in KiCad.`,
            );
          list.forEach((one, i) => wires.join(local(label.list[i]), below.local(one)));
        }
      }
    }
    return { local, path };
  };
  walk(root, '/', [rootId], []);

  // two bus names on one bus: the members are the same wires, one after the other
  for (const sheet of sheets)
    for (const labels of sheet.buses.values())
      for (const label of labels.slice(1))
        if (label.list.length === labels[0].list.length)
          label.list.forEach((one, i) => wires.join(sheet.local(one), sheet.local(labels[0].list[i])));

  if (unannotated.size)
    throw new Error(
      `Some parts have no number yet (${[...unannotated].slice(0, 5).join(', ')}). Annotate the schematic in KiCad first (Tools > Annotate Schematic).`,
    );
  if (!comps.size) throw new Error('This schematic has no parts.');

  const nets = new Map(),
    netAt = key => {
      const id = wires.find(key);
      return nets.get(id) || nets.set(id, { nodes: new Map(), name: null }).get(id);
    };
  for (const pin of pins)
    netAt(pin.key).nodes.set(`${pin.ref}.${pin.number}`, { ref: pin.ref, pin: pin.number, fn: pin.fn });
  const better = (a, b) =>
    RANK[b.kind] - RANK[a.kind] || a.depth - b.depth || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const label of names.sort(better)) {
    const net = netAt(label.key);
    net.name ??= label.name;
  }
  const out = [];
  for (const { nodes, name } of nets.values()) {
    if (!nodes.size) continue;
    const list = [...nodes.values()],
      first = list.reduce((a, b) => (`${a.ref} ${a.pin}` < `${b.ref} ${b.pin}` ? a : b)),
      after = first.fn || `Pad${first.pin}`;
    out.push({ name: name ?? `${list.length > 1 ? 'Net' : 'unconnected'}-(${first.ref}-${after})`, nodes: list });
  }
  return {
    comps: [...comps.values()].map(({ path, uuids, ...comp }) => {
      // the same id that a netlist export gives, so a board can be updated from either
      const own = uuids.sort()[0],
        uid = own && path + own;
      return { ...comp, uid: uid && /^[\w/-]{1,200}$/.test(uid) ? uid : undefined };
    }),
    nets: out,
    root,
  };
}
