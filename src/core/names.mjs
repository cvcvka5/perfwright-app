// What names and values mean: supply and ground nets, resistor and capacitor values.

const NUMV = s => {
  const m = /(\d+(?:[.,]\d+)?)\s*v/i.exec(s) || (/^(?:\+)?(\d)v(\d)$/i.exec(s) && [0, RegExp.$1 + '.' + RegExp.$2]);
  return m ? parseFloat(String(m[1]).replace(',', '.')) : null;
};
export const railVolts = name => {
  const m = /^\+?(\d+)V(\d+)?$/i.exec(name);
  if (m) return parseFloat(m[1] + (m[2] ? '.' + m[2] : ''));
  return NUMV(name);
};
// Every part of the app asks these two, so a net name means the same everywhere.
export const isGround = net => /^(GND|0V|VSS)$/i.test(net || '');
export const isSupply = net => !!net && (railVolts(net) != null || /^(VCC|VDD|V\+|VIN|VBUS)$/i.test(net));
// a loose resistor with two leads, not an array or a potentiometer
export const isResistor = id => /^res-(eighth|quarter|half|1w|2w)$/.test(id);
export function parseValue(text, fallback) {
  // "meg" is tried first: to SPICE users "1meg" is a million, and its "m" alone would read as a thousandth
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(meg|Meg|MEG|[pnuµmkKMG]|R)?(\d*)/.exec(text || '');
  if (!m) return fallback;
  const scale =
    { p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, R: 1 }[m[2]] ||
    (m[2]?.length === 3 ? 1e6 : 1);
  const x = parseFloat(m[1].replace(',', '.') + (m[3] && !m[1].match(/[.,]/) ? '.' + m[3] : '')) * scale;
  return x > 0 ? x : fallback;
}
const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
export const nearestE12 = (v, up = false) => {
  let best = null;
  for (let d = -1; d <= 7; d++)
    for (const m of E12) {
      const c = m * 10 ** d;
      if (up ? c >= v * 0.999 : true)
        if (best == null || Math.abs(Math.log(c / v)) < Math.abs(Math.log(best / v))) best = c;
    }
  return best;
};
export const fmtOhm = v =>
  v >= 1e6 ? +(v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(2) + 'k' : +v.toFixed(1) + '';
export const fmtF = v =>
  v >= 1e-6 ? +(v * 1e6).toFixed(2) + 'u' : v >= 1e-9 ? +(v * 1e9).toFixed(1) + 'n' : +(v * 1e12).toFixed(0) + 'p';
// the voltage an LED keeps for itself, from a text that names its colour
const LED_VOLTS = { red: 2, yellow: 2.1, green: 2.2, blue: 3, white: 3 };
export const ledVolts = text =>
  LED_VOLTS[Object.keys(LED_VOLTS).find(colour => new RegExp(colour, 'i').test(text))] ?? LED_VOLTS.red;

// "pin 1 (VCC)", and not "pin 1 (1)" for a pin whose name is its number
export const named = ({ name, pin }) => (name && String(name) !== String(pin) ? ` (${name})` : '');
