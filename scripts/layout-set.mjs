// The fixed set of 20 circuits the layout optimiser is measured on, and how a layout is measured.
import { pinHoles, bodyRect } from '../src/core/doc.mjs';
import { routeStats } from '../src/core/copper.mjs';
import { drc, erc } from '../src/core/checks.mjs';
import { generate } from '../src/core/recipes.mjs';
import { withBoard } from '../src/core/smart.mjs';

// every recipe, and boards with a module on them
export const SENTENCES = [
  'traffic light',
  '555 blinker 2 Hz',
  'MOSFET switch for a 12 V motor',
  'op amp gain 11',
  'night light',
  '6 white LEDs on 12 V',
  '5 V regulator',
  'LM317 7.5 V',
  'LED from 5 V 10 mA',
  'divider 5 to 3.3',
  'high pass 1 kHz',
  'low pass 1 kHz',
  'HC-SR04 with Arduino',
  'BME280 with Pico',
  'LCD1602 with Arduino',
  '74HC595 with Arduino',
  'keypad 4x4 with Arduino',
  'DHT22 with Arduino',
  'servo SG90 with Pico',
  'rotary encoder ky-040 with Arduino',
];

export function circuits(cat) {
  return SENTENCES.map(say => {
    const made = withBoard(say, cat) || generate(say, cat);
    if (!made?.doc) throw new Error('no circuit for ' + say);
    return { say, doc: made.doc };
  });
}

// wire: holes of copper laid, solder bridges and jumpers together. area: the holes of the rectangle the layout fills.
export function measureLayout(doc, cat) {
  const st = routeStats(doc.routes),
    xs = [],
    ys = [];
  for (const p of doc.parts) {
    for (const h of pinHoles(p, cat)) (xs.push(h.x), ys.push(h.y));
    const b = bodyRect(p, cat);
    (xs.push(Math.ceil(b.x0), Math.floor(b.x1)), ys.push(Math.ceil(b.y0), Math.floor(b.y1)));
  }
  for (const c of [...doc.routes.traces.flatMap(t => t.cells), ...doc.routes.wires.flatMap(w => [w.a, w.b])])
    (xs.push(c[0]), ys.push(c[1]));
  return {
    wire: st.bridges + st.wireLen,
    jumpers: st.wires,
    area: (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1),
    errors: [...drc(doc, cat), ...erc(doc, cat)].filter(x => x.sev === 'error').length,
  };
}
export const median = list => {
  const s = [...list].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
