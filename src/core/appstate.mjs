// Saved projects and command search. Pure functions, so node can test them.
export const UNTITLED = 'Untitled board';
export const emptyStore = () => ({ current: 'p1', items: {} });
export function readStore(text) {
  try {
    const s = JSON.parse(text);
    if (s && typeof s.current === 'string' && s.items && typeof s.items === 'object') return s;
  } catch {}
  return emptyStore();
}
export function newId(store) {
  let n = 1;
  while (store.items['p' + n] || store.current === 'p' + n) n++;
  return 'p' + n;
}
export const projectList = store =>
  Object.entries(store.items)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => b.updated - a.updated);
export function freeName(store, base) {
  const taken = new Set(Object.values(store.items).map(p => p.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = base + ' ' + n;
  return name;
}
export function duplicateProject(store, id, now) {
  const p = store.items[id];
  if (!p) return store;
  return {
    ...store,
    items: { ...store.items, [newId(store)]: { ...p, name: freeName(store, p.name + ' copy'), updated: now } },
  };
}
export function removeProject(store, id) {
  const items = { ...store.items };
  delete items[id];
  return { ...store, items };
}
// every word must appear; a title that starts with the query comes first, then a word that does
export function findCommands(commands, query) {
  const q = query.toLowerCase().trim(),
    words = q.split(/\s+/);
  if (!q) return commands;
  return commands
    .map((c, i) => {
      const title = c.title.toLowerCase(),
        all = `${title} ${c.group} ${c.keys || ''}`.toLowerCase();
      if (!words.every(w => all.includes(w))) return null;
      return [title.startsWith(q) ? 0 : title.split(/\s+/).some(w => w.startsWith(words[0])) ? 1 : 2, i, c];
    })
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(x => x[2]);
}
