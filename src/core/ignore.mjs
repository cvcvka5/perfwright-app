// Findings the person has chosen not to hear about again. Kept with the project.

// one finding, however the part has moved since
export const findingKey = f => f.code + '|' + f.msg.replace(/\(-?\d+,\s*-?\d+\)|\d+(\.\d+)? mm/g, '').slice(0, 250);
export const isIgnored = (doc, f) => !!doc.ignored?.some(key => key === f.code || key === findingKey(f));
export const notIgnored = (doc, list) => list.filter(f => !isIgnored(doc, f));
export function ignore(doc, key) {
  return { ...doc, ignored: [...new Set([...(doc.ignored || []), key])] };
}
export function restore(doc, key) {
  const next = { ...doc, ignored: (doc.ignored || []).filter(k => k !== key) };
  if (!next.ignored.length) delete next.ignored;
  return next;
}
