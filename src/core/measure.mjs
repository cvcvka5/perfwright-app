// Reads a curve like a meter with a frequency range: mean, lowest, highest, period and duty.
export const MOVES = 0.3; // volts; anything smaller is ripple

// values taken at the given times, in seconds. period is 0 when it cannot be told. duty: share of a period spent high.
// lastRise: time of the last rising edge, or null.
export function measure(values, times) {
  let sum = 0,
    min = Infinity,
    max = -Infinity;
  for (const v of values) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const found = { mean: sum / values.length, min, max, period: 0, duty: null, lastRise: null };
  if (max - min < MOVES) return found;
  // rising crossings of the middle, with a band so ripple is not counted
  const middle = (min + max) / 2,
    up = middle + (max - min) * 0.1,
    down = middle - (max - min) * 0.1;
  let low = false,
    first = null,
    turns = 0,
    high = 0, // time spent high since the first rise
    highAtRise = 0;
  for (let k = 0; k < values.length; k++) {
    if (first !== null && k && values[k - 1] > middle) high += times[k] - times[k - 1];
    if (values[k] < down) low = true;
    else if (low && values[k] > up) {
      low = false;
      if (first === null) {
        first = times[k];
        high = 0;
      } else turns++;
      found.lastRise = times[k];
      highAtRise = high;
    }
  }
  if (turns) {
    found.period = (found.lastRise - first) / turns;
    found.duty = highAtRise / (found.lastRise - first);
  }
  return found;
}
