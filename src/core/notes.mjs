// Notes written on the board, and name tags moved by hand. Both are positions in holes, seen from the component side.
import { clone, cleanText } from './util.mjs';

export const MAX_NOTES = 200;
// a tag stays near its part
export const TAG_REACH = 20;
const quarter = v => Math.max(-TAG_REACH, Math.min(TAG_REACH, Math.round(v * 4) / 4));

const withNotes = (doc, notes) => {
  const d = clone(doc);
  if (notes.length) d.notes = notes;
  else delete d.notes;
  return d;
};
export function addNote(doc, x, y, text) {
  const t = cleanText(text),
    notes = doc.notes || [];
  return t && notes.length < MAX_NOTES ? withNotes(doc, [...notes, { x, y, text: t }]) : doc;
}
// changes one note; a note left without text is removed
export function setNote(doc, i, change) {
  const notes = (doc.notes || []).map((n, at) => (at === i ? { ...n, ...change } : n));
  return withNotes(
    doc,
    notes.map(n => ({ ...n, text: cleanText(n.text) })).filter(n => n.text),
  );
}
// at is where the tag starts, in holes from the part; null lets the drawing choose again
export function moveTag(doc, ref, at) {
  const d = clone(doc),
    part = d.parts.find(p => p.ref === ref);
  if (!part) return doc;
  if (at) part.tag = at.map(quarter);
  else delete part.tag;
  return d;
}
