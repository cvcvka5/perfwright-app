// Finds the numbers in serial output, so they can be drawn as curves. Works with the same formats as the Arduino plotter.

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
// One line: "23.5", "1,2,3", "temp:21.5 hum:40" or "Distance: 20 cm". Returns [[name, value]]; name is '' without a label.
export function readLine(line) {
  const found = [];
  const labelled = /([A-Za-z_][\w ]*?)\s*[:=]\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(?![\w.])/gi;
  for (const [, name, value] of line.matchAll(labelled)) found.push([name.trim().split(/\s+/).at(-1), +value]);
  if (found.length) return found;
  const words = line.split(/[\s,;]+/).filter(Boolean);
  for (const word of words) if (NUMBER.test(word)) found.push(['', +word]);
  // "M2 cm 20": text and one number
  if (found.length === 1 && words.length > 1) {
    const label = words.filter(word => !NUMBER.test(word)).join(' ');
    return [[label, found[0][1]]];
  }
  return found.length === words.length ? found : [];
}
// Whole output -> { names, rows: [[value or null, ...]] }, the last `keep` lines that hold numbers. An unfinished last line waits.
export function readPlot(text, keep = 400) {
  const names = [],
    rows = [];
  for (const line of text
    .split('\n')
    .slice(0, -1)
    .slice(-keep * 2)) {
    const row = [];
    readLine(line).forEach(([label, value], i) => {
      const name = label || `Value ${i + 1}`;
      if (!names.includes(name) && names.length < 6) names.push(name);
      if (names.includes(name)) row[names.indexOf(name)] = value;
    });
    if (row.length) rows.push(row);
  }
  return { names, rows: rows.slice(-keep).map(row => names.map((_, i) => row[i] ?? null)) };
}
