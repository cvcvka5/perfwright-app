// Findings the person has chosen not to hear about again. Kept with the project.

// one finding, however the part has moved since
export const findingKey = f => f.code + '|' + f.msg.replace(/\(-?\d+,\s*-?\d+\)|\d+(\.\d+)? mm/g, '').slice(0, 250);
// Wording that has changed since a project may have stored it, as [before, after].
const REWORDED = [
  [/\|net (?=.* (?:lists|ties|has|powers|carries|is in) )/, '|Net '],
  [/\|(a|nets|the|traces|wiring|both)(?= )/, (_, word) => `|${word[0].toUpperCase()}${word.slice(1)}`],
  [
    / ties (\d+) outputs together (\(.*?\)); fine only for open-collector or tri-state outputs/,
    ' joins $1 outputs $2; safe only if they are open-collector or tri-state',
  ],
  [
    / but nothing on it is a supply, regulator, battery or connector/,
    ' but has no supply, regulator, battery or connector',
  ],
  [
    / carries I2C but has no pull-up resistor to a supply \(most breakout boards already have one; check yours\)/,
    ' carries I2C with no pull-up resistor; check whether your breakout board has one',
  ],
  [/, but stands ([^:]+):/, ', above its $1 limit:'],
  [/ ohm\b/g, ' Ω'],
  [/add about 100k /, 'add about 100 kΩ '],
  [/(\d+)x(\d+) board/, '$1 × $2 board'],
];
const reworded = key => REWORDED.reduce((said, [before, after]) => said.replace(before, after), key);
export const isIgnored = (doc, f) => {
  const now = findingKey(f);
  return !!doc.ignored?.some(key => key === f.code || reworded(key) === now);
};

// the heading of a finding; a code without its own reads as words
const TITLES = {
  'bread-short': 'Pins joined by a row',
  'body-overhang': 'Part past the edge',
  'body-overlap': 'Parts overlap',
  'cap-overvoltage': 'Capacitor voltage too low',
  'copper-off-board': 'Wiring off the board',
  'dangling-pin': 'Missing part in net',
  'decoupling-far': 'Decoupling capacitor too far',
  'diode-across-supply': 'Diode shorts the supply',
  'duplicate-ref': 'Name used twice',
  'floating-gate': 'Floating gate',
  'floating-input': 'Floating input',
  'hole-taken': 'Hole used twice',
  'hot-neighbour': 'Sensor near a warm part',
  'i2c-addresses': 'Check I2C addresses',
  'i2c-no-pullup': 'No I2C pull-up',
  'i2c-same-address': 'Same I2C address',
  'led-without-resistor': 'LED without resistor',
  'level-mismatch': 'Voltage level mismatch',
  'mcu-pin': 'Special microcontroller pin',
  'missing-lead': 'Missing lead',
  'mount-blocked': 'Part blocks a screw',
  'mount-copper': 'Wiring under a screw',
  'mount-off-board': 'Mounting hole too close to edge',
  'mount-wire': 'Jumper under a screw',
  'net-short': 'Nets shorted',
  'no-decoupling': 'No decoupling capacitor',
  'no-flyback': 'No flyback diode',
  'no-hole': 'No hole here',
  'no-supply-source': 'No power source',
  'output-contention': 'Outputs tied together',
  'pad-under-part': 'Pad under a part',
  'part-shorted': 'Part shorted out',
  'pin-off-board': 'Pin off the board',
  'pin-overload': 'Pin current too high',
  'pin-overvoltage': 'Pin voltage too high',
  'pins-overload': 'Total pin current too high',
  'resistor-overload': 'Resistor power too high',
  'reversed-polarity': 'Reversed polarity',
  'value-unreadable': 'Value not understood',
  'shared-hole': 'Two pins in one hole',
  'solder-on-breadboard': 'Solder on a breadboard',
  'strip-short': 'Pins joined by a strip',
  'supply-contention': 'Supplies tied together',
  'supply-pin-open': 'Supply pin not connected',
  'thin-wire': 'Wire too thin',
  'too-tall': 'Part too tall',
  'trace-short': 'Traces shorted',
  'unknown-part': 'Unknown part',
  unrouted: 'Net not fully wired',
  'wire-under-part': 'Jumper under a part',
};
export const findingTitle = code => TITLES[code] ?? code.replace(/-/g, ' ');
export const notIgnored = (doc, list) => list.filter(f => !isIgnored(doc, f));
export function ignore(doc, key) {
  return { ...doc, ignored: [...new Set([...(doc.ignored || []), key])] };
}
export function restore(doc, key) {
  const next = { ...doc, ignored: (doc.ignored || []).filter(k => k !== key) };
  if (!next.ignored.length) delete next.ignored;
  return next;
}
