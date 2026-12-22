// The parts a board needs, with equal ones on one line.
export function partList(doc, cat) {
  const lines = new Map();
  for (const { id, ref, value = '' } of doc.parts) {
    const key = `${id}|${value}`;
    if (!lines.has(key)) lines.set(key, { id, def: cat.get(id), value, refs: [] });
    lines.get(key).refs.push(ref);
  }
  return [...lines.values()];
}
