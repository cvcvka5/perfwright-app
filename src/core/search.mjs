// Finding a part by what people type: its name, an everyday word, a value such as 220 ohm, or a near miss.
import { partMatches } from './doc.mjs';
import { isResistor } from './names.mjs';

const COLOURS = ['red', 'green', 'blue', 'yellow', 'white'];
const ALSO = [
  [/^tact-/, 'button push pushbutton key'],
  [/^pot-|^rv09-/, 'pot potentiometer knob'],
];
const textOf = p =>
  [p.id, p.name, p.desc, p.cat, ALSO.find(([ids]) => ids.test(p.id))?.[1] || '', ...p.pins.map(q => q.name)]
    .join(' ')
    .toLowerCase();

// "220 ohm", "4k7", "10uF": the kind of part and the value to give it
function readValue(word) {
  let m = /^(\d+(?:[.,]\d+)?)(k|m|meg|r|ohms?|Ω|kohms?|kΩ|mohms?)$/i.exec(word) || /^(\d+)(k)(\d+)$/i.exec(word);
  if (m) {
    const unit = /^k/i.test(m[2]) ? 'k' : /^m/i.test(m[2]) ? 'M' : '';
    return { kind: isResistor, value: m[1] + unit + (m[3] || '') };
  }
  m = /^(\d+(?:[.,]\d+)?)(p|n|u|µ)f?$/i.exec(word);
  return m && { kind: id => id.startsWith('cap-'), value: m[1] + m[2].toLowerCase().replace('µ', 'u') };
}
// one letter added, missing, changed or swapped with its neighbour
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x, y) => a.slice(i + x) === b.slice(i + y);
  return rest(1, 1) || rest(0, 1) || rest(1, 0) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(2, 2));
}

export function searchParts(parts, query) {
  let q = query
      .toLowerCase()
      .trim()
      .replace(/(\d)\s+(?=(ohms?|[kmunpµ]f?|[kµ]?Ω|[np]f|uf|r)\b)/g, '$1'),
    words = q.split(/\s+/).filter(Boolean),
    value = '',
    among = parts;
  const at = words.findIndex(readValue),
    colour = words.includes('led') && words.find(w => COLOURS.includes(w));
  if (at >= 0) {
    const read = readValue(words[at]);
    value = read.value;
    among = parts.filter(p => read.kind(p.id));
    words = words.filter((_, i) => i !== at);
  } else if (colour) {
    value = colour;
    among = parts.filter(p => /^led-[35]mm$/.test(p.id));
    words = words.filter(w => w !== colour);
  }
  const has = (p, w) => textOf(p).includes(w);
  let list = among.filter(p => !words.length || partMatches(p, words.join(' ')) || words.every(w => has(p, w)));
  if (!list.length)
    list = among.filter(p => {
      const known = textOf(p).split(/[^a-z0-9µ]+/);
      return words.every(w => has(p, w) || (w.length > 3 && known.some(k => near(w, k))));
    });
  if (/^cap-/.test(among[0]?.id) && value) {
    const big = /u$/.test(value) && parseFloat(value) >= 1,
      first = big ? /^cap-elec/ : /^cap-disc/;
    list = [...list].sort((a, b) => first.test(b.id) - first.test(a.id));
  }
  if (colour) list = [...list].sort((a, b) => (b.id === 'led-5mm') - (a.id === 'led-5mm'));
  return { list, value };
}
