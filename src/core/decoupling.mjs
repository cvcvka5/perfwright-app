// The decoupling rule: each chip with a supply pin wants a capacitor on that net close by.
// The checks report it and the breadboard auto-place works to it.
export const REACH = 8; // holes

const CHIPS = ['logic', 'analog', 'timer', 'mcu', 'interface', 'adc', 'memory', 'rtc', 'driver'];

// The id of the supply pin of a chip, such as "U1.8", or '' for any other part
export function supplyPin(part, cat) {
  const def = cat.get(part.id);
  if (!def || !CHIPS.includes(def.cat)) return '';
  const pin = def.pins.find(p => p.role === 'power');
  return pin ? part.ref + '.' + pin.n : '';
}
