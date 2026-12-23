// What to watch when a part is soldered: which leg goes in which hole, how the part is marked, and what heat does to it.
// Marks: learn.sparkfun.com/tutorials/polarity, tantalum: KEMET T350 datasheet. LED and heat: Kingbright, "Application
// notes for through-hole LEDs". Joints: learn.adafruit.com/adafruit-guide-excellent-soldering.
import { cutList } from './cutlist.mjs';
import { PITCH, allPins } from './doc.mjs';

export const JOINT =
  'Heat the pad and the leg together, then let the solder flow onto both. Take the iron away and keep the joint still until it is hard.';
const EITHER_WAY = /^(res-(?!array)|cap-(disc|mlcc|film)|ind-axial|ferrite|crystal-)/;
const PLUG_IN = ['module', 'board', 'sensor', 'display', 'driver', 'regulator', 'power', 'display-driver', 'ic', 'rtc'];

// def: the part in the catalogue. pins: its legs on the board, from pinHoles. '' when there is nothing to say.
export function solderTip(def, pins) {
  const goes = pin => `(${pin.x},${pin.y})`;
  const leg = (...names) => pins.find(pin => names.includes(pin.name));
  const legs = `Legs: ${pins.map(pin => `${pin.name} in ${goes(pin)}`).join(', ')}.`;
  const [plus, minus, anode, cathode] = [leg('+'), leg('-'), leg('A'), leg('K')];
  if (EITHER_WAY.test(def.id)) return 'It works either way round.';
  if (/^led-/.test(def.id) && pins.length === 2)
    return `The longer leg is plus and goes in ${goes(anode)}. The leg at the flat edge is minus and goes in ${goes(cathode)}. Heat each leg for 3 seconds at most, and do not push on the LED while it is hot.`;
  if (def.cat === 'diode' && pins.length === 2 && cathode)
    return `The ring marks the K end, which goes in ${goes(cathode)}.`;
  if (def.id === 'cap-tantalum')
    return `The + printed on it marks the plus leg, which goes in ${goes(plus)}. It must not go in the wrong way round.`;
  if (/^elec/.test(def.fp) && /^cap-/.test(def.id))
    return `The stripe with the - marks the minus leg, which goes in ${goes(minus)}. The longer leg is plus and goes in ${goes(plus)}. The wrong way round it can burst.`;
  if (/^dip-?\d+w?$/.test(def.fp) && !['connector', 'switch', 'adapter'].includes(def.cat))
    return `The notch or dot is at pin 1, in ${goes(pins[0])}. A socket keeps the heat away: solder that, and push the chip in at the end.`;
  if (/^skt-dip/.test(def.id)) return `Put the notch at pin 1, in ${goes(pins[0])}. The chip goes in at the end.`;
  if (def.fp === 'to92') return `${legs} The flat side sits as in the picture. Let it cool between the legs.`;
  if (/^to(126|220)$/.test(def.fp)) return `${legs} The metal side sits as in the picture.`;
  if (plus && minus && pins.length === 2) return `Plus goes in ${goes(plus)}, minus in ${goes(minus)}.`;
  const supply = pins.find(pin => /^power(?!-neg|-out)/.test(pin.role)),
    ground = pins.find(pin => pin.role === 'ground');
  if (PLUG_IN.includes(def.cat) && supply && ground)
    return `${supply.name} goes in ${goes(supply)}, ${ground.name} in ${goes(ground)}. Compare that with the names printed on yours before you solder.`;
  return pins.length < 5 && pins.some(pin => ['K', 'E', 'G'].includes(pin.name)) ? legs : '';
}

// What to have on the table: parts, wire by colour, bare wire for the long bridges, and how many joints there are.
export function materials(doc, cat) {
  if (!doc.parts.length) return '';
  const cm = mm => `${Math.ceil(mm / 10)} cm`;
  const long = doc.routes.traces.filter(needsBareWire),
    bare = long.reduce((sum, trace) => sum + (trace.cells.length - 1) * PITCH, 0);
  const list = [
    `${doc.parts.length} part${doc.parts.length > 1 ? 's' : ''}`,
    ...cutList(doc, cat).totals.map(({ colour, mm }) => `${cm(mm)} of ${colour} wire`),
    ...(bare
      ? [`${cm(bare)} of bare wire for ${long.length > 1 ? `${long.length} long bridges` : 'one long bridge'}`]
      : []),
  ];
  return `Have ready: ${list.join(', ')}. ${allPins(doc, cat).length} legs to solder. ${JOINT}`;
}
// A blob of solder spans a hole or two. Further than that, a wire carries the solder.
export const needsBareWire = trace => trace.cells.length > 3;
