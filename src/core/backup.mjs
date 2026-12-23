// One file with everything a browser holds, and putting it back without overwriting anything.
// The file is untrusted input, like a project.
import { freeName, newId } from './appstate.mjs';
import { addOwn, freeOwnId, makeOwn, ownParts } from './parts.mjs';
import { parseProject } from './project.mjs';
import { readStock, setStock, stockOf } from './stock.mjs';
import { cleanSizes } from './measured.mjs';
import { canReorder, isOrder } from './pinout.mjs';
import { cleanText } from './util.mjs';

// have: { store, blocks, stock, measured, pins }
export const makeBackup = ({ store, blocks, stock, measured, pins }, cat) =>
  JSON.stringify({
    perfwright: 'backup',
    version: 1,
    projects: Object.values(store.items),
    own: ownParts(cat).map(p => ({ id: p.id, ...p.spec })),
    blocks,
    stock,
    measured,
    pins,
  });

export const isBackup = text => /^\s*\{\s*"perfwright"\s*:\s*"backup"/.test(text);

const list = v => (Array.isArray(v) ? v : []);
const object = v => (v && typeof v === 'object' ? v : {});

// Returns what the browser should now hold, what was added, and the new own parts (already in cat).
export function readBackup(text, have, cat) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This backup file is cut off or not JSON.');
  }
  if (file?.perfwright !== 'backup') throw new Error('This is not a Perfwright backup.');
  const added = { projects: 0, parts: 0, blocks: 0, drawer: 0, skipped: 0 };

  // own parts first, because boards name them. A number that is taken by another part gets a new one.
  const ids = new Map(),
    newParts = [];
  for (const spec of list(file.own)) {
    try {
      if (!/^own-\d{1,6}$/.test(spec.id)) throw new Error('id');
      const wanted = JSON.stringify(makeOwn(spec, spec.id).spec),
        same = ownParts(cat).find(p => JSON.stringify(p.spec) === wanted);
      const id = same ? same.id : cat.get(spec.id) ? freeOwnId(cat) : spec.id;
      if (!same) {
        addOwn(cat, makeOwn(spec, id));
        newParts.push(id);
        added.parts++;
      }
      ids.set(spec.id, id);
    } catch {
      added.skipped++;
    }
  }

  const own = id => {
    if (!/^own-/.test(id)) return id;
    if (!ids.has(id)) throw new Error('a part that is not in the backup');
    return ids.get(id);
  };
  const board = raw => {
    const parts = raw.parts.map(p => ({ ...p, id: own(p.id) }));
    const pinouts = Object.fromEntries(Object.entries(object(raw.pinouts)).map(([id, o]) => [ids.get(id) ?? id, o]));
    const doc = parseProject({ ...raw, parts, pinouts }, cat);
    delete doc.name;
    return doc;
  };
  // the same board written the same way, or null for one that no longer reads
  const print = doc => {
    try {
      const d = parseProject(doc, cat);
      delete d.name;
      return JSON.stringify(d);
    } catch {
      return null;
    }
  };

  let store = have.store;
  for (const item of list(file.projects)) {
    let next;
    try {
      next = {
        name: cleanText(item.name) || 'Restored board',
        updated: Number(item.updated) || 0,
        doc: board(item.doc),
      };
    } catch {
      added.skipped++;
      continue;
    }
    const versions = list(item.versions).flatMap(v => {
      try {
        return [{ name: cleanText(v.name) || 'Version', at: Number(v.at) || 0, doc: board(v.doc) }];
      } catch {
        added.skipped++;
        return [];
      }
    });
    const written = JSON.stringify(next.doc);
    const [id, mine] =
      Object.entries(store.items).find(([, p]) => p.name === next.name && print(p.doc) === written) ?? [];
    if (mine) {
      const known = new Set((mine.versions ?? []).map(v => `${v.at} ${v.name}`)),
        more = versions.filter(v => !known.has(`${v.at} ${v.name}`));
      if (!more.length) continue;
      const all = [...(mine.versions ?? []), ...more].sort((a, b) => a.at - b.at);
      store = { ...store, items: { ...store.items, [id]: { ...mine, versions: all } } };
    } else {
      const entry = { ...next, name: freeName(store, next.name), scratch: item.scratch === true && !versions.length };
      if (versions.length) entry.versions = versions;
      store = { ...store, items: { ...store.items, [newId(store)]: entry } };
    }
    added.projects++;
  }

  const blocks = [...have.blocks],
    seen = new Set(blocks.map(b => b.name + print(b.doc)));
  for (const b of list(file.blocks)) {
    try {
      const block = { name: cleanText(b.name) || 'Block', doc: board(b.doc) },
        key = block.name + JSON.stringify(block.doc);
      if (seen.has(key)) continue;
      seen.add(key);
      blocks.push(block);
      added.blocks++;
    } catch {
      added.skipped++;
    }
  }

  let stock = have.stock;
  const theirs = list(file.stock).map(e => ({ ...e, id: ids.get(e?.id) ?? e?.id }));
  for (const { id, value, count } of readStock(JSON.stringify(theirs), cat))
    if (!stockOf(stock, id, value)) {
      stock = setStock(stock, id, value, count);
      added.drawer++;
    }

  // what was measured or set here wins over the file
  const measured = { ...cleanSizes(file.measured, cat), ...have.measured };
  const pins = { ...have.pins };
  for (const [id, order] of Object.entries(object(file.pins))) {
    const def = cat.byId.get(id);
    if (!pins[id] && def && canReorder(def) && isOrder(order, def.pins.length)) pins[id] = order;
  }
  return { store, blocks, stock, measured, pins, added, newParts };
}
