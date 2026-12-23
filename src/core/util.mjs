// Small helpers without any knowledge of boards or parts.

export const key = (x, y) => x + ',' + y;
export const clone = d => JSON.parse(JSON.stringify(d));
export const cleanText = s =>
  String(typeof s === 'object' ? '' : (s ?? '')) // an object can carry its own toString
    .replace(/[<>&"'`\\]/g, '')
    .trim()
    .slice(0, 40);
export function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// text made safe to put into HTML or SVG
export const esc = s =>
  String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
