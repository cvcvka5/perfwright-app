// The parts drawer: what the user owns, compared with what a board needs.
import { isResistor, parseValue } from './names.mjs';
import { cleanText } from './util.mjs';

// The drawer is a list of { id, value, count }. Equal parts share a line.
const NEAR = 0.1; // a value this close may stand in for the printed one

const isMeasured = id => isResistor(id) || /^(cap|ind)-/.test(id);
const size = value => parseValue(value, null);
const rating = value => +(/(\d+(?:[.,]\d+)?)\s*V\b/i.exec(value || '')?.[1].replace(',', '.') ?? 0); // volts, 0 when not given
const plain = value => (value || '').trim().toLowerCase();

// Does this one from the drawer do for a part with that value? 1k and 1000 are the same. A capacitor may be rated higher.
function serves(entry, id, value) {
  if (entry.id !== id) return false;
  if (!plain(value) || plain(entry.value) === plain(value)) return true;
  if (!isMeasured(id) || size(value) === null || size(entry.value) === null) return false;
  return Math.abs(size(entry.value) / size(value) - 1) < 1e-6 && rating(entry.value) >= rating(value);
}

// Sorts the lines of partList() by what the drawer covers.
// Each gets have, missing, and near: { value, count, refs, off } when a close value is there instead.
export function compareStock(lines, stock) {
  const left = stock.map(entry => ({ ...entry }));
  const out = lines.map(line => ({ ...line, have: 0, missing: line.refs.length, near: null }));
  const take = (line, entry) => {
    const n = Math.min(line.missing, entry.count);
    line.have += n;
    line.missing -= n;
    entry.count -= n;
  };
  // exact wishes first, so "any LED" does not use up the red one
  for (const line of [...out].sort((a, b) => !plain(a.value) - !plain(b.value)))
    for (const entry of left) if (line.missing && serves(entry, line.id, line.value)) take(line, entry);
  for (const line of out) {
    const wanted = isMeasured(line.id) ? size(line.value) : null;
    if (!line.missing || wanted === null) continue;
    const off = entry => size(entry.value) / wanted - 1;
    const [best] = left
      .filter(entry => entry.id === line.id && entry.count >= line.missing && size(entry.value) !== null)
      .filter(entry => Math.abs(off(entry)) <= NEAR + 1e-9 && rating(entry.value) >= rating(line.value))
      .sort((a, b) => Math.abs(off(a)) - Math.abs(off(b)));
    if (!best) continue;
    line.near = { value: best.value, refs: line.refs.slice(-line.missing), off: off(best) };
    best.count -= line.missing; // not offered twice
  }
  return { lines: out, left };
}

export const stockOf = (stock, id, value) =>
  stock.find(entry => entry.id === id && plain(entry.value) === plain(value))?.count || 0;
export function setStock(stock, id, value, count) {
  const others = stock.filter(entry => entry.id !== id || plain(entry.value) !== plain(value));
  const kept = Math.max(0, Math.min(99999, Math.floor(count) || 0));
  return kept ? [...others, { id, value: (value || '').trim(), count: kept }] : others;
}
// what stays in the drawer after building the board
export const useUp = (lines, stock) => compareStock(lines, stock).left.filter(entry => entry.count > 0);

// reads a saved drawer and drops what is not a part
export function readStock(text, cat) {
  let saved;
  try {
    saved = JSON.parse(text);
  } catch {}
  if (!Array.isArray(saved)) return [];
  return saved
    .filter(entry => cat.byId.has(entry?.id))
    .reduce((stock, { id, value, count }) => setStock(stock, id, cleanText(value || ''), count), []);
}
