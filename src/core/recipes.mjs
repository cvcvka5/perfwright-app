// Turns a sentence such as "555 blinker 2 Hz" into a circuit.
import { newDoc, nextRef } from './doc.mjs';
import { nearestE12, fmtOhm, fmtF } from './names.mjs';
import { autoPlace } from './place.mjs';

const SUPPLY = /regulat|supply|(\d+(?:\.\d+)?)\s*v\b.*(from|out)/;
const FIXED = { 5: '7805', 6: '7806', 8: '7808', 9: '7809', 12: '7812', 15: '7815', 3.3: 'ld1117v33' };
const ledDrop = t => (/blue|white|green/.test(t) ? 3 : /yellow/.test(t) ? 2.1 : 2);
const rail = v => (v === 3.3 ? '3V3' : v + 'V');

// Each recipe: kind, an example to say, fits(sentence) and build(). The first that fits is used.
// build() gets the sentence `t` in lower case and these tools:
//   P(id, x, y, rot, value)   puts a part down and returns its reference
//   N(name, ...pins)          makes a net
//   pin(ref, name)            the pin with that name, such as "Q1.2"
//   num(pattern, usual), volts(usual), hertz(usual)   read a number from the sentence
//   notes                     what to tell the user about the values
// It may return { error } when the wish cannot be met.
export const RECIPES = [
  {
    kind: 'traffic light',
    say: 'traffic light',
    fits: t => /traffic/.test(t),
    build({ P, N, notes }) {
      const u = P('arduino-nano', 2, 2),
        gnd = [u + '.4'];
      ['red', 'yellow', 'green'].forEach((c, i) => {
        const r = P('res-quarter', 14, 3 + i * 4, 0, '330'),
          l = P('led-5mm', 22, 3 + i * 4, 0, c);
        N('D' + (i + 2), u + '.' + (i + 5), r + '.1');
        N(c.toUpperCase(), r + '.2', l + '.1');
        gnd.push(l + '.2');
      });
      N('GND', ...gnd);
      notes.push(
        'Red on D2, yellow on D3, green on D4, each through 330 ohm. Power the Nano over USB and switch the pins in your sketch.',
      );
    },
  },
  {
    kind: '555 astable',
    say: '555 blinker 2 Hz',
    fits: t => /555|blink|astable|flasher/.test(t),
    build({ P, N, num, notes }) {
      const f = num(/(\d+(?:\.\d+)?)\s*hz/, 2);
      const C = f >= 50 ? 100e-9 : f >= 5 ? 1e-6 : 10e-6;
      const R1 = 1000;
      const R2 = nearestE12(Math.max(1000, (1.44 / (f * C) - R1) / 2));
      const real = 1.44 / ((R1 + 2 * R2) * C);
      const duty = (R1 + R2) / (R1 + 2 * R2);
      const u = P('ne555', 10, 6),
        r1 = P('res-quarter', 4, 4, 0, fmtOhm(R1)),
        r2 = P('res-quarter', 4, 8, 0, fmtOhm(R2)),
        c1 = P(C >= 1e-6 ? 'cap-elec-6v3' : 'cap-disc', 4, 12, 0, fmtF(C)),
        c2 = P('cap-disc', 16, 6, 0, '10n'),
        r3 = P('res-quarter', 20, 4, 0, '470'),
        l = P('led-5mm', 22, 8),
        j = P('hdr-1x2', 4, 15),
        c3 = P('cap-disc', 14, 3, 0, '100n');
      N('VCC', u + '.8', u + '.4', r1 + '.1', j + '.1', c3 + '.1');
      N('GND', u + '.1', c1 + '.2', c2 + '.2', l + '.2', j + '.2', c3 + '.2');
      N('DIS', u + '.7', r1 + '.2', r2 + '.1');
      N('THR', u + '.6', u + '.2', r2 + '.2', c1 + '.1');
      N('CTRL', u + '.5', c2 + '.1');
      N('OUT', u + '.3', r3 + '.1');
      N('LEDA', r3 + '.2', l + '.1');
      notes.push(
        `Target ${f} Hz, built ${real.toFixed(2)} Hz at ${(duty * 100).toFixed(0)} % duty: R1 ${fmtOhm(R1)}, R2 ${fmtOhm(R2)} (E12), C ${fmtF(C)}. f = 1.44 / ((R1 + 2 R2) C).`,
      );
    },
  },
  {
    kind: 'load switch',
    say: 'MOSFET switch for a 12 V motor',
    fits: t => /mosfet|load switch|switch\b.*\b(motor|pump|relay|load|strip|fan)|\b(motor|pump|fan) switch/.test(t),
    build({ P, N, volts, pin, notes }) {
      const v = volts(12);
      const q = P('irlz44n', 14, 8),
        gate = P('res-quarter', 6, 8, 0, '220'),
        down = P('res-quarter', 6, 11, 0, '10k'),
        flyback = P('1n4007', 14, 4),
        power = P('terminal-2-508', 3, 3),
        load = P('terminal-2-508', 22, 4),
        signal = P('hdr-1x2', 3, 14);
      N(rail(v), power + '.1', load + '.1', pin(flyback, 'K'));
      N('LOAD', load + '.2', pin(q, 'D'), pin(flyback, 'A'));
      N('SIG', signal + '.1', gate + '.1');
      N('GATE', gate + '.2', pin(q, 'G'), down + '.1');
      N('GND', power + '.2', signal + '.2', down + '.2', pin(q, 'S'));
      notes.push(
        `A high level on SIG switches the load on. ${down} keeps it off while nothing drives SIG, and ${flyback} catches the voltage spike of a motor or a relay.`,
        'The IRLZ44N is specified from 4 V at the gate. A 3.3 V board switches small loads with it, not heavy ones.',
      );
    },
  },
  {
    kind: 'non-inverting amplifier',
    say: 'op amp gain 11',
    fits: t => /op.?amp|amplif/.test(t),
    build({ P, N, num, volts, pin, notes }) {
      const gain = Math.max(1.1, num(/(?:gain|by|times|x)\D*(\d+(?:\.\d+)?)/, 11)),
        v = volts(5);
      const R1 = 10000,
        R2 = nearestE12(R1 * (gain - 1));
      const u = P('lm358', 12, 6),
        r1 = P('res-quarter', 5, 4, 0, fmtOhm(R1)),
        r2 = P('res-quarter', 5, 7, 0, fmtOhm(R2)),
        bias = P('res-quarter', 5, 10, 0, '100k'),
        c = P('cap-disc', 18, 4, 0, '100n'),
        power = P('hdr-1x2', 3, 14),
        io = P('hdr-1x3', 20, 12);
      N(rail(v), power + '.1', pin(u, 'V+'), c + '.1');
      N('IN', io + '.1', pin(u, 'IN1+'), bias + '.1');
      N('OUT', io + '.2', pin(u, 'OUT1'), r2 + '.1');
      N('FB', pin(u, 'IN1-'), r2 + '.2', r1 + '.1');
      N('IDLE', pin(u, 'OUT2'), pin(u, 'IN2-'));
      N('GND', power + '.2', io + '.3', pin(u, 'V-'), pin(u, 'IN2+'), r1 + '.2', bias + '.2', c + '.2');
      notes.push(
        `Gain = 1 + R2 / R1 = ${(1 + R2 / R1).toFixed(1)} (target ${gain}). The second amplifier is not used, so it is wired to stay quiet.`,
        `The LM358 output stays about 1.5 V below its supply: with ${v} V it reaches ${(v - 1.5).toFixed(1)} V.`,
      );
    },
  },
  {
    kind: 'night light',
    say: 'night light',
    fits: t => /night.?light|\bdark|\bdusk/.test(t),
    build({ P, N, volts, pin, notes }) {
      const v = volts(5);
      const q = P('2n3904', 14, 8),
        trim = P('pot-trimmer-3296', 6, 4, 0, '100k'),
        least = P('res-quarter', 10, 3, 0, '4.7k'),
        ldr = P('ldr-gl5528', 8, 11),
        r = P('res-quarter', 18, 4, 0, fmtOhm(nearestE12((v - 2.2) / 0.01, true))),
        l = P('led-5mm', 22, 7),
        power = P('hdr-1x2', 3, 14);
      N(rail(v), power + '.1', least + '.1', r + '.1');
      N('TOP', least + '.2', trim + '.1');
      N('SENSE', trim + '.2', trim + '.3', ldr + '.1', pin(q, 'B'));
      N('LEDA', r + '.2', l + '.1');
      N('LEDK', l + '.2', pin(q, 'C'));
      N('GND', power + '.2', ldr + '.2', pin(q, 'E'));
      notes.push(
        `In the dark the resistance of ${ldr} rises, ${q} conducts and the LED lights. Turn ${trim} to choose how dark it must be.`,
      );
    },
  },
  {
    kind: 'LED strings',
    say: '6 white LEDs on 12 V',
    fits: t => /\b\d+\s+(?:\w+\s+)?leds\b/.test(t),
    build({ t, P, N, num, volts, notes }) {
      const n = Math.min(24, Math.max(1, num(/\b(\d+)\s+(?:\w+\s+)?leds\b/, 3))),
        v = volts(12),
        ma = num(/(\d+(?:\.\d+)?)\s*ma/, 15);
      const drop = ledDrop(t),
        most = Math.floor((v * 0.85) / drop); // the rest is left for the resistor, so the current stays steady
      if (most < 1) return { error: `One of these LEDs needs about ${drop} V and a resistor. ${v} V is too low.` };
      const strings = Math.ceil(n / most),
        power = P('hdr-1x2', 2, 17),
        supply = [power + '.1'],
        ground = [power + '.2'];
      const colour = /blue|white|green|yellow|red/.exec(t)?.[0] || 'red',
        values = [];
      for (let s = 0; s < strings; s++) {
        const length = Math.floor(n / strings) + (s < n % strings ? 1 : 0),
          R = nearestE12((v - length * drop) / (ma / 1000), true),
          r = P((v - length * drop) ** 2 / R > 0.125 ? 'res-half' : 'res-quarter', 2, 2 + s * 3, 0, fmtOhm(R));
        supply.push(r + '.1');
        let last = r + '.2';
        for (let k = 0; k < length; k++) {
          const l = P('led-5mm', 8 + k * 4, 2 + s * 3, 0, colour);
          N(`S${s + 1}${'ABCDEFGHIJKLMNOPQRSTUVWX'[k]}`, last, l + '.1');
          last = l + '.2';
        }
        ground.push(last);
        values.push(`${r} ${fmtOhm(R)} for ${length} (${(((v - length * drop) / R) * 1000).toFixed(1)} mA)`);
      }
      N(rail(v), ...supply);
      N('GND', ...ground);
      notes.push(
        `${n} LEDs in ${strings} ${strings > 1 ? 'strings' : 'string'} of up to ${most}, each with its own resistor: ${values.join(', ')}. Counted with ${drop} V per LED.`,
      );
    },
  },
  {
    kind: 'linear supply',
    say: '5 V regulator',
    fits: (t, { volts }) => SUPPLY.test(t) && !/led|lm317|adjustable/.test(t) && volts(5) in FIXED,
    build({ cat, P, N, volts, pin, notes }) {
      const v = volts(5);
      const id = FIXED[v];
      const u = P(id, 10, 6),
        ci = P('cap-disc', 6, 6, 0, '330n'),
        co = P('cap-disc', 16, 6, 0, '100n'),
        jin = P('hdr-1x2', 3, 12),
        jout = P('hdr-1x2', 20, 12);
      N('VIN', jin + '.1', ci + '.1', pin(u, 'IN'));
      N('GND', jin + '.2', ci + '.2', pin(u, 'GND'), co + '.2', jout + '.2');
      N(rail(v), pin(u, 'OUT'), co + '.1', jout + '.1');
      notes.push(
        `${cat.get(id).name}: needs about 2 V more input than output (LDO: about 1.2 V). Dissipation = (Vin - Vout) x I; heatsink above ~1 W.`,
      );
    },
  },
  {
    kind: 'adjustable supply',
    say: 'LM317 7.5 V',
    fits: t => /lm317|adjustable/.test(t) || (SUPPLY.test(t) && !/led/.test(t)),
    build({ P, N, volts, pin, notes }) {
      const v = volts(9);
      if (v < 1.25 || v > 37) return { error: `An LM317 gives 1.25 to 37 V, not ${v} V.` };
      // R2 is one resistor, or two in a row when no single value comes close
      const choices = [120, 150, 180, 220].flatMap(R1 => {
        const wanted = R1 * (v / 1.25 - 1),
          one = nearestE12(wanted),
          less = nearestE12(wanted * 0.92);
        return [[R1, one], ...(wanted - less >= 10 ? [[R1, less, nearestE12(wanted - less)]] : [])];
      });
      const gives = ([R1, ...R2]) => 1.25 * (1 + R2.reduce((sum, r) => sum + r, 0) / R1),
        off = choice => Math.abs(gives(choice) / v - 1);
      const best = list => list.sort((a, b) => off(a) - off(b))[0],
        single = best(choices.filter(choice => choice.length === 2)),
        chosen = off(single) < 0.02 ? single : best(choices);
      const [R1, ...R2] = v < 1.3 ? [120] : chosen;
      const u = P('lm317t', 12, 6),
        r1 = P('res-quarter', 17, 6, 0, fmtOhm(R1)),
        ci = P('cap-disc', 6, 6, 0, '100n'),
        co = P('cap-elec-6v3', 20, 9, 0, '10u'),
        input = P('hdr-1x2', 3, 12),
        output = P('hdr-1x2', 24, 12);
      const ground = [input + '.2', output + '.2', ci + '.2', co + '.2'];
      let end = [pin(u, 'ADJ'), r1 + '.2'];
      R2.forEach((ohms, i) => {
        const r = P('res-quarter', 12, 11 + 3 * i, 0, fmtOhm(ohms));
        N(i ? 'MID' : 'ADJ', ...end, r + '.1');
        end = [r + '.2'];
      });
      ground.push(...end);
      N('VIN', input + '.1', ci + '.1', pin(u, 'IN'));
      N(rail(v), pin(u, 'OUT'), r1 + '.1', co + '.1', output + '.1');
      N('GND', ...ground);
      notes.push(
        `Vout = 1.25 x (1 + R2 / R1) = ${gives([R1, ...R2]).toFixed(2)} V (target ${v} V) with R1 ${fmtOhm(R1)}${R2.length ? `, R2 ${R2.map(fmtOhm).join(' + ')}` : ''}.`,
        `It needs about 3 V more input than output. Dissipation = (Vin - Vout) x I; heatsink above ~1 W.`,
      );
    },
  },
  {
    kind: 'LED with resistor',
    say: 'LED from 5 V 10 mA',
    fits: t => /\bleds?\b/.test(t),
    build({ t, P, N, num, volts, notes }) {
      const vs = volts(5),
        ma = num(/(\d+(?:\.\d+)?)\s*ma/, 10);
      const vf = ledDrop(t);
      const R = nearestE12((vs - vf) / (ma / 1000), true);
      const r = P('res-quarter', 5, 5, 0, fmtOhm(R)),
        l = P('led-5mm', 10, 5),
        j = P('hdr-1x2', 3, 10);
      N(rail(vs), j + '.1', r + '.1');
      N('LEDNET', r + '.2', l + '.1');
      N('GND', l + '.2', j + '.2');
      notes.push(
        `R = (${vs} - ${vf}) / ${ma} mA = ${(((vs - vf) / ma) * 1000).toFixed(0)} ohm, next E12 up ${fmtOhm(R)}. Actual current ${(((vs - vf) / R) * 1000).toFixed(1)} mA.`,
      );
    },
  },
  {
    kind: 'voltage divider',
    say: 'divider 5 to 3.3',
    fits: t => /divid/.test(t),
    build({ P, N, num, notes }) {
      const vin = num(/(\d+(?:\.\d+)?)\s*v?\s*to/, 5),
        vout = num(/to\s*(\d+(?:\.\d+)?)/, 3.3);
      const R2 = 10000,
        R1 = nearestE12(R2 * (vin / vout - 1));
      const real = (vin * R2) / (R1 + R2);
      const a = P('res-quarter', 6, 4, 0, fmtOhm(R1)),
        b = P('res-quarter', 6, 8, 0, fmtOhm(R2)),
        j = P('hdr-1x3', 3, 13);
      N('VIN', j + '.1', a + '.1');
      N('VOUT', a + '.2', b + '.1', j + '.2');
      N('GND', b + '.2', j + '.3');
      notes.push(
        `Vout = Vin x R2 / (R1 + R2) = ${real.toFixed(2)} V (target ${vout} V). Load it with at least 10x R2 or the output sags.`,
      );
    },
  },
  {
    kind: 'RC high-pass',
    say: 'high pass 1 kHz',
    fits: t => /high.?pass/.test(t),
    build({ P, N, hertz, notes }) {
      const fc = hertz(1000),
        C = 100e-9;
      const R = nearestE12(1 / (2 * Math.PI * fc * C));
      const c = P('cap-disc', 6, 5, 0, '100n'),
        r = P('res-quarter', 12, 5, 0, fmtOhm(R)),
        j = P('hdr-1x3', 3, 10);
      N('IN', j + '.1', c + '.1');
      N('OUT', c + '.2', r + '.1', j + '.2');
      N('GND', r + '.2', j + '.3');
      notes.push(
        `fc = 1 / (2 pi R C) = ${(1 / (2 * Math.PI * R * C)).toFixed(0)} Hz with R ${fmtOhm(R)}, C 100n (target ${fc} Hz). It blocks DC, so OUT swings around ground.`,
      );
    },
  },
  {
    kind: 'RC low-pass',
    say: 'low pass 1 kHz',
    fits: t => /\brc\b|low.?pass|filter/.test(t),
    build({ P, N, hertz, notes }) {
      const fc = hertz(1000);
      const C = 100e-9;
      const R = nearestE12(1 / (2 * Math.PI * fc * C));
      const real = 1 / (2 * Math.PI * R * C);
      const r = P('res-quarter', 6, 5, 0, fmtOhm(R)),
        c = P('cap-disc', 12, 5, 0, '100n'),
        j = P('hdr-1x3', 3, 10);
      N('IN', j + '.1', r + '.1');
      N('OUT', r + '.2', c + '.1', j + '.2');
      N('GND', c + '.2', j + '.3');
      notes.push(`fc = 1 / (2 pi R C) = ${real.toFixed(0)} Hz with R ${fmtOhm(R)}, C 100n (target ${fc} Hz).`);
    },
  },
];

export function generate(text, cat) {
  const t = text.toLowerCase();
  const d = newDoc(30, 20),
    notes = [];
  const num = (re, usual) => {
    const m = re.exec(t);
    return m ? parseFloat(m[1]) : usual;
  };
  const tools = {
    t,
    cat,
    notes,
    num,
    volts: usual => num(/(\d+(?:\.\d+)?)\s*v/, usual),
    hertz: usual => num(/(\d+(?:\.\d+)?)\s*(?:k?hz)/, usual) * (/khz/.test(t) ? 1000 : 1),
    P(id, x, y, rot = 0, value) {
      const ref = nextRef(d, cat, id);
      d.parts.push({ ref, id, x, y, rot, ...(value ? { value } : {}) });
      return ref;
    },
    N: (name, ...pins) => d.nets.push({ name, pins }),
    pin(ref, name) {
      const { id } = d.parts.find(p => p.ref === ref);
      return `${ref}.${cat.get(id).pins.find(p => p.name === name).n}`;
    },
  };
  const recipe = RECIPES.find(({ fits }) => fits(t, tools));
  if (!recipe) {
    const examples = [...RECIPES.map(({ say }) => say), 'HC-SR04 with Arduino'];
    return { ok: false, error: `Try: ${examples.map(say => `"${say}"`).join(', ')}.` };
  }
  const failed = recipe.build(tools);
  if (failed) return { ok: false, error: failed.error };
  return { ok: true, kind: recipe.kind, notes, doc: autoPlace(d, cat, { iters: 2500 }) };
}
