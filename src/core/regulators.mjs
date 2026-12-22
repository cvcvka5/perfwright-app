// Voltage regulators: how much input they need, how much current they give and how warm they get.

// volts: output against GND, or against ADJ with `adjustable`. drop: how far the input must be above the output at full
// load. amps: where the current limit sets in. idle: what it takes for itself. most: the highest input against ground, or
// against the output. warms: degrees for each watt without a heat sink.
// From the data sheets of the LM340/LM7805, LM79xx, UA78L, LM317, LM337, LM1117, LM2940 (Texas Instruments), LD1117 (ST),
// AMS1117 (Advanced Monolithic Systems) and MCP1700 (Microchip), typical values.
const REGULATORS = [
  [/^78\d\d$/, { drop: 2, amps: 2.4, idle: 0.005, most: 35, warms: 60 }],
  [/^7905$/, { drop: 1.1, amps: 2.2, idle: 0.001, most: 25, warms: 60 }],
  [/^79\d\d$/, { drop: 1.1, amps: 2.2, idle: 0.001, most: 35, warms: 60 }],
  // the limit of this one is not in the data sheet: it is made for 100 mA
  [/^78l\d\d$/, { drop: 1.7, amps: 0.14, idle: 0.0036, most: 30, warms: 144 }],
  [/^lm317t$/, { volts: 1.25, adjustable: true, drop: 2, amps: 2.2, most: 40, warms: 60 }],
  [/^lm337t$/, { volts: -1.25, adjustable: true, drop: 2, amps: 2.2, most: 40, warms: 60 }],
  [/^lm1117t33$/, { volts: 3.3, drop: 1.2, amps: 1.2, idle: 0.005, most: 20, warms: 50 }],
  [/^ld1117v33$/, { volts: 3.3, drop: 1.1, amps: 0.95, idle: 0.005, most: 15, warms: 50 }],
  [/^ams1117-33-module$/, { volts: 3.3, drop: 1.1, amps: 1.1, idle: 0.005, most: 15, warms: 110 }],
  [/^lm2940t5$/, { volts: 5, drop: 0.5, amps: 1.9, idle: 0.01, most: 26, warms: 50 }],
  [/^mcp1700-3302$/, { volts: 3.3, drop: 0.178, amps: 0.25, idle: 1.6e-6, most: 6, warms: 92 }],
];
export function regulatorOf(id) {
  const found = REGULATORS.find(([test]) => test.test(id))?.[1];
  return found && { volts: (id.startsWith('79') ? -1 : 1) * Number(id.slice(-2)), ...found };
}

const ROOM = 25, // degrees around it
  HOTTEST = 125; // inside the part
const say = (volts, digits = 1) => `${+volts.toFixed(digits)} V`;
// What a regulator is doing: { text, bad }. input, output: volts against ground, amps: what it gives.
export function regulatorState({ volts, adjustable, drop, amps: limit, most, warms }, input, output, amps) {
  const sign = Math.sign(volts),
    [vin, vout, given] = [input, output, amps].map(n => n * sign),
    heat = Math.max(0, vin - vout) * given,
    inside = ROOM + heat * warms,
    out = `${say(output, 2)}, ${Math.round(given * 1000)} mA`;
  const bad = text => ({ text, bad: true });
  if (vin < 0.5) return bad('no input voltage');
  if ((adjustable ? vin - vout : vin) > most)
    return bad(
      `${say(input)} at the input ${adjustable ? 'is too far from the output' : 'is too much'}, ${most} V is the limit`,
    );
  if (given > limit * 0.99) return bad(`${out}: at its current limit`);
  if (vin - vout < drop + 0.02 && (adjustable || vout < Math.abs(volts) * 0.98))
    return bad(`${out}: the input of ${say(input)} is too low, it must be ${say(drop)} above the output`);
  if (inside > HOTTEST)
    return bad(
      `${out}, ${heat.toFixed(1)} W of heat: needs a heat sink, about ${Math.round(inside)} °C inside without`,
    );
  return { text: `${out}${heat > 0.05 ? `, ${heat.toFixed(1)} W of heat` : ''}`, bad: false };
}
// a usual supply that is high enough for a regulator that gives `volts`
export const enoughFor = ({ drop, most }, volts) => {
  const needs = Math.abs(volts) + drop + 0.5,
    usual = [5, 9, 12, 15, 18, 24, 30].find(supply => supply >= needs) ?? Math.ceil(needs);
  return Math.sign(volts) * Math.min(usual, most);
};
