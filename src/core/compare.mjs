// Compares the serial output of the simulator with that of the real board, line by line and number by number.
import { readPlot } from './plot.mjs';

const NUMBER = /[-+]?\d+(\.\d+)?(e[-+]?\d+)?/gi;
// sensors and clocks are never exact: this much apart still counts as the same
const near = (a, b) => Math.abs(a - b) <= Math.max(0.05 * Math.abs(a), 0.05);
const shape = line => line.replace(NUMBER, '#').replace(/\s+/g, ' ').trim();
const sameLine = (a, b) => {
  const numbers = line => (line.match(NUMBER) || []).map(Number),
    theirs = numbers(b);
  return shape(a) === shape(b) && numbers(a).every((n, i) => near(n, theirs[i]));
};
const complete = text => text.split('\n').slice(0, -1);

// lines: { sim, real, same }, same being null while only one side has the line. rows: the numbers, for the curves.
export function compareOutput(simText, realText) {
  const sim = complete(simText).map(l => l.replace(/\r$/, '')),
    real = complete(realText).map(l => l.replace(/\r$/, '')),
    lines = Array.from({ length: Math.max(sim.length, real.length) }, (_, i) => ({
      sim: sim[i] ?? null,
      real: real[i] ?? null,
      same: i < sim.length && i < real.length ? sameLine(sim[i], real[i]) : null,
    })),
    a = readPlot(simText, Infinity),
    b = readPlot(realText, Infinity),
    names = [...new Set([...a.names, ...b.names])].slice(0, 6),
    pick = (plot, row) =>
      names.map(name => (row < plot.rows.length ? (plot.rows[row][plot.names.indexOf(name)] ?? null) : null)),
    rows = Array.from({ length: Math.max(a.rows.length, b.rows.length) }, (_, row) => {
      const s = pick(a, row),
        r = pick(b, row);
      return { sim: s, real: r, differ: s.some((v, i) => v !== null && r[i] !== null && !near(v, r[i])) };
    });
  return { lines, differing: lines.filter(l => l.same === false).length, names, rows };
}
