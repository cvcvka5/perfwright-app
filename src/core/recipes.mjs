// Turns a sentence such as "555 blinker 2 Hz" into a circuit.
import { newDoc, nextRef } from './doc.mjs';
import { nearestE12, fmtOhm, fmtF } from './names.mjs';
import { autoPlace } from './place.mjs';
import { erc } from './checks.mjs';
import { BOARD_WORDS } from './smart.mjs';

const SUPPLY = /regulat|supply|(\d+(?:\.\d+)?)\s*v\b.*(from|out)/;
const FIXED = { 5: '7805', 6: '7806', 8: '7808', 9: '7809', 12: '7812', 15: '7815', 3.3: 'ld1117v33' };
const ledDrop = t => (/blue|white|green/.test(t) ? 3 : /yellow/.test(t) ? 2.1 : 2);
// a supply or a current no 5 mm LED circuit is built for, said instead of a wrong part
function ledTrouble(volts, ma, drop) {
  if (volts > 48) return `${volts} V is too high to build on perfboard. Use 48 V or less.`;
  if (volts <= drop) return `One of these LEDs needs about ${drop} V and a resistor. ${volts} V is too low.`;
  if (!(ma > 0 && ma <= 100)) return `A 5 mm LED takes above 0 and up to 100 mA, not ${ma} mA.`;
  return null;
}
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
    kind: '555 one-shot',
    say: '555 timer 5 s',
    fits: t => /one.?shot|monostable|timer\b.*\b\d+(\.\d+)?\s*s(ec|econds?)?\b|delay.?off/.test(t),
    build({ P, N, num, notes }) {
      const s = Math.min(100, Math.max(0.1, num(/(\d+(?:\.\d+)?)\s*s/, 5))),
        C = s >= 3 ? 100e-6 : 10e-6,
        R = nearestE12(s / (1.1 * C));
      const u = P('ne555', 10, 6),
        r = P('res-quarter', 4, 4, 0, fmtOhm(R)),
        c = P('cap-elec-6v3', 4, 8, 0, fmtF(C)),
        ctrl = P('cap-disc', 16, 6, 0, '10n'),
        cv = P('cap-disc', 14, 3, 0, '100n'),
        up = P('res-quarter', 4, 12, 0, '10k'),
        key = P('tact-6x6', 8, 13),
        out = P('res-quarter', 20, 4, 0, '470'),
        l = P('led-5mm', 22, 8),
        j = P('hdr-1x2', 3, 16);
      N('VCC', u + '.8', u + '.4', r + '.1', up + '.1', cv + '.1', j + '.1');
      N('THR', u + '.6', u + '.7', r + '.2', c + '.1');
      N('TRIG', u + '.2', up + '.2', key + '.1');
      N('CTRL', u + '.5', ctrl + '.1');
      N('OUT', u + '.3', out + '.1');
      N('LEDA', out + '.2', l + '.1');
      N('GND', u + '.1', c + '.2', ctrl + '.2', cv + '.2', key + '.2', l + '.2', j + '.2');
      notes.push(
        `Press the button and the LED stays on for about ${(1.1 * R * C).toFixed(1)} s: t = 1.1 R C with R ${fmtOhm(R)}, C ${fmtF(C)}. Electrolytic capacitors vary by 20 % or more. Power it from 5 to 9 V.`,
      );
    },
  },
  {
    kind: '555 tone',
    say: '555 tone 1 kHz',
    fits: t => /\btone\b|siren|beeper/.test(t),
    build({ P, N, hertz, notes }) {
      const f = Math.min(8000, Math.max(100, hertz(1000))),
        C = 100e-9,
        R1 = 1000,
        R2 = nearestE12(Math.max(1000, (1.44 / (f * C) - R1) / 2));
      const u = P('ne555', 10, 6),
        r1 = P('res-quarter', 4, 4, 0, fmtOhm(R1)),
        r2 = P('res-quarter', 4, 8, 0, fmtOhm(R2)),
        c1 = P('cap-disc', 4, 12, 0, fmtF(C)),
        c2 = P('cap-disc', 16, 6, 0, '10n'),
        cv = P('cap-disc', 14, 3, 0, '100n'),
        cs = P('cap-elec-6v3', 18, 10, 0, '10u'),
        rs = P('res-half', 20, 4, 0, '100'),
        sp = P('speaker-8r', 22, 10),
        j = P('hdr-1x2', 3, 16);
      N('VCC', u + '.8', u + '.4', r1 + '.1', cv + '.1', j + '.1');
      N('DIS', u + '.7', r1 + '.2', r2 + '.1');
      N('THR', u + '.6', u + '.2', r2 + '.2', c1 + '.1');
      N('CTRL', u + '.5', c2 + '.1');
      N('OUT', u + '.3', cs + '.1');
      N('AC', cs + '.2', rs + '.1');
      N('SPK', rs + '.2', sp + '.1');
      N('GND', u + '.1', c1 + '.2', c2 + '.2', cv + '.2', sp + '.2', j + '.2');
      notes.push(
        `A tone of about ${(1.44 / ((R1 + 2 * R2) * C)).toFixed(0)} Hz. ${rs} keeps the current of the speaker low. Power it from 5 to 9 V.`,
      );
    },
  },
  {
    kind: 'two transistor flasher',
    say: 'two transistor flasher',
    fits: t => /(two|2).?transistor|multivibrator|flip.?flop (flasher|blink)/.test(t),
    build({ P, N, pin, hertz, notes }) {
      const f = Math.min(10, Math.max(1, hertz(1.5))),
        C = 10e-6,
        R = nearestE12(1 / (1.39 * f * C));
      const q1 = P('2n3904', 8, 10),
        q2 = P('2n3904', 18, 10),
        a = P('res-quarter', 4, 3, 0, '470'),
        b = P('res-quarter', 22, 3, 0, '470'),
        rb1 = P('res-quarter', 10, 3, 0, fmtOhm(R)),
        rb2 = P('res-quarter', 16, 3, 0, fmtOhm(R)),
        l1 = P('led-5mm', 4, 7),
        l2 = P('led-5mm', 22, 7),
        c1 = P('cap-elec-6v3', 10, 7, 0, fmtF(C)),
        c2 = P('cap-elec-6v3', 16, 7, 0, fmtF(C)),
        j = P('hdr-1x2', 3, 14);
      N('5V', j + '.1', a + '.1', b + '.1', rb1 + '.1', rb2 + '.1');
      N('A', a + '.2', l1 + '.1');
      N('C1', l1 + '.2', pin(q1, 'C'), c1 + '.1');
      N('B2', c1 + '.2', rb2 + '.2', pin(q2, 'B'));
      N('B', b + '.2', l2 + '.1');
      N('C2', l2 + '.2', pin(q2, 'C'), c2 + '.1');
      N('B1', c2 + '.2', rb1 + '.2', pin(q1, 'B'));
      N('GND', j + '.2', pin(q1, 'E'), pin(q2, 'E'));
      notes.push(
        `The two LEDs blink in turn about ${(1 / (1.39 * R * C)).toFixed(1)} times a second. Power it from 5 V.`,
      );
    },
  },
  {
    kind: 'LED chaser',
    say: 'LED chaser',
    size: [44, 20],
    fits: t => /chaser|running (led|light)|4017|knight rider/.test(t),
    build({ P, N, pin, notes, hold }) {
      const u = P('ne555', 6, 6),
        n = P('cd4017', 16, 6),
        r1 = P('res-quarter', 2, 2, 0, '1k'),
        r2 = P('res-quarter', 2, 5, 0, '47k'),
        c1 = P('cap-elec-6v3', 2, 9, 0, '2.2u'),
        cv = P('cap-disc', 10, 2, 0, '100n'),
        cv2 = P('cap-disc', 18, 2, 0, '100n'),
        r = P('res-quarter', 30, 20, 0, '470'),
        j = P('hdr-1x2', 2, 16);
      const cathodes = [];
      ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9'].forEach((name, i) => {
        const l = hold(P('led-5mm', 2 + i * 4, 3));
        N(name, pin(n, name), l + '.1');
        cathodes.push(l + '.2');
      });
      N('5V', u + '.8', u + '.4', r1 + '.1', cv + '.1', pin(n, 'VDD'), cv2 + '.1', j + '.1');
      N('DIS', u + '.7', r1 + '.2', r2 + '.1');
      N('THR', u + '.6', u + '.2', r2 + '.2', c1 + '.1');
      N('CLK', u + '.3', pin(n, 'CLK'));
      N('LEDK', ...cathodes, r + '.1');
      N(
        'GND',
        u + '.1',
        c1 + '.2',
        cv + '.2',
        cv2 + '.2',
        r + '.2',
        pin(n, 'VSS'),
        pin(n, 'CLKINH'),
        pin(n, 'RESET'),
        j + '.2',
      );
      notes.push(
        'One LED at a time runs along the row, about 7 steps a second. One resistor serves them all, because only one is lit.',
      );
    },
  },
  {
    kind: 'shift register LEDs',
    say: '8 LEDs on a shift register',
    size: [40, 27],
    fits: t => /leds?\b.*(shift.?register|595)|(shift.?register|595).*leds?\b/.test(t),
    build({ P, N, pin, notes, hold }) {
      const u = P('74hc595', 14, 8),
        c = P('cap-disc', 14, 3, 0, '100n'),
        j = P('hdr-1x5', 3, 6),
        ground = [];
      ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'].forEach((name, i) => {
        const r = P('res-quarter', 24, 2 + i * 3, 0, '680'),
          l = hold(P('led-5mm', 34, 2 + i * 3));
        N(name, pin(u, name), r + '.1');
        N('L' + (i + 1), r + '.2', l + '.1');
        ground.push(l + '.2');
      });
      N('5V', j + '.1', pin(u, 'VCC'), pin(u, 'nSRCLR'), c + '.1');
      N('DATA', j + '.2', pin(u, 'SER'));
      N('CLOCK', j + '.3', pin(u, 'SRCLK'));
      N('LATCH', j + '.4', pin(u, 'RCLK'));
      N('GND', j + '.5', pin(u, 'GND'), pin(u, 'nOE'), c + '.2', ...ground);
      notes.push('The header is 5 V, DATA, CLOCK, LATCH, GND: three pins of a board drive eight LEDs.');
    },
  },
  {
    kind: 'relay driver',
    say: 'relay driver',
    fits: t => /relay driver|transistor.*relay|relay.*transistor/.test(t),
    build({ P, N, volts, pin, notes }) {
      const v = volts(5) >= 9 ? 12 : 5;
      const k = P(v === 12 ? 'srd-12vdc-sl-c' : 'srd-05vdc-sl-c', 16, 6),
        q = P('2n3904', 10, 10),
        rb = P('res-quarter', 4, 8, 0, v === 12 ? '2.2k' : '1k'),
        down = P('res-quarter', 4, 11, 0, '10k'),
        d = P('1n4148', 10, 3),
        j = P('hdr-1x3', 3, 14),
        out = P('terminal-3-508', 24, 12);
      N(rail(v), j + '.1', k + '.2', pin(d, 'K'));
      N('COIL', k + '.5', pin(q, 'C'), pin(d, 'A'));
      N('SIG', j + '.2', rb + '.1');
      N('BASE', rb + '.2', pin(q, 'B'), down + '.1');
      N('GND', j + '.3', down + '.2', pin(q, 'E'));
      N('COM', pin(k, 'COM'), out + '.1');
      N('NO', pin(k, 'NO'), out + '.2');
      N('NC', pin(k, 'NC'), out + '.3');
      notes.push(
        `The header is ${v} V, signal, GND. A high signal (3.3 or 5 V) pulls the relay in, and ${d} catches the spike when it lets go.`,
        'Keep mains voltage off perfboard: the holes are too close together for it.',
      );
    },
  },
  {
    kind: 'H-bridge',
    say: 'motor driver for two motors',
    size: [44, 30],
    fits: t => /h.?bridge|motor driver for|l293/.test(t),
    build({ P, N, pin, notes }) {
      const u = P('l293d', 16, 8),
        j = P('hdr-1x6', 3, 8),
        pw = P('hdr-1x3', 3, 18),
        a = P('terminal-2-508', 30, 6),
        b = P('terminal-2-508', 30, 14),
        c1 = P('cap-disc', 16, 3, 0, '100n'),
        c2 = P('cap-elec-6v3', 24, 3, 0, '100u');
      N('EN1', j + '.1', pin(u, 'EN12'));
      N('IN1', j + '.2', pin(u, '1A'));
      N('IN2', j + '.3', pin(u, '2A'));
      N('EN2', j + '.4', pin(u, 'EN34'));
      N('IN3', j + '.5', pin(u, '3A'));
      N('IN4', j + '.6', pin(u, '4A'));
      N('OUT1', pin(u, '1Y'), a + '.1');
      N('OUT2', pin(u, '2Y'), a + '.2');
      N('OUT3', pin(u, '3Y'), b + '.1');
      N('OUT4', pin(u, '4Y'), b + '.2');
      N('5V', pw + '.1', pin(u, 'VSS'), c1 + '.1');
      N('VM', pw + '.2', pin(u, 'VS'), c2 + '.1');
      N('GND', pw + '.3', u + '.4', u + '.5', u + '.12', u + '.13', c1 + '.2', c2 + '.2');
      notes.push(
        'Power header: 5 V logic, motor supply, GND. Signal header: enable and two inputs for each motor. Up to 600 mA a motor.',
      );
    },
  },
  {
    kind: 'stepper driver',
    say: 'ULN2003 stepper driver',
    fits: t => /uln2003|stepper driver circuit/.test(t),
    build({ P, N, pin, notes }) {
      const u = P('uln2003', 12, 6),
        j = P('hdr-1x4', 3, 6),
        m = P('hdr-1x5', 24, 6),
        pw = P('hdr-1x2', 3, 14);
      for (let i = 1; i <= 4; i++) {
        N('IN' + i, `${j}.${i}`, pin(u, i + 'B'));
        N('OUT' + i, pin(u, i + 'C'), `${m}.${i}`);
      }
      N('5V', pw + '.1', m + '.5', pin(u, 'COM'));
      N('GND', pw + '.2', pin(u, 'GND'), pin(u, '5B'), pin(u, '6B'), pin(u, '7B'));
      notes.push('The five pin header takes a 28BYJ-48 motor: blue, pink, yellow, orange, red.');
    },
  },
  {
    kind: 'button with pull-up',
    say: 'debounced button',
    fits: t => /debounc|button with pull/.test(t),
    build({ P, N, notes }) {
      const key = P('tact-6x6', 10, 8),
        r = P('res-quarter', 5, 4, 0, '10k'),
        c = P('cap-disc', 16, 8, 0, '100n'),
        j = P('hdr-1x3', 3, 13);
      N('VCC', j + '.1', r + '.1');
      N('OUT', r + '.2', key + '.1', c + '.1', j + '.2');
      N('GND', j + '.3', key + '.2', c + '.2');
      notes.push(
        'OUT is high until the button is pressed. The capacitor and resistor smooth the contact bounce over about 1 ms.',
      );
    },
  },
  {
    kind: 'reverse polarity protection',
    say: 'reverse polarity protection',
    fits: t => /reverse|polarity/.test(t),
    build({ P, N, pin, notes }) {
      const i = P('terminal-2-508', 3, 4),
        d = P('1n5819', 10, 4),
        c = P('cap-elec-6v3', 16, 8, 0, '100u'),
        r = P('res-quarter', 16, 3, 0, '1k'),
        l = P('led-5mm', 22, 3),
        o = P('terminal-2-508', 22, 10);
      N('VIN', i + '.1', pin(d, 'A'));
      N('VOUT', pin(d, 'K'), c + '.1', r + '.1', o + '.1');
      N('LEDA', r + '.2', l + '.1');
      N('GND', i + '.2', c + '.2', l + '.2', o + '.2');
      notes.push(
        'A battery the wrong way round gets no current through. The 1N5819 takes about 0.4 V and passes up to 1 A.',
      );
    },
  },
  {
    kind: 'zener reference',
    say: '5.1 V zener',
    fits: t => /zener/.test(t),
    build({ P, N, num, pin, notes }) {
      const wanted = num(/(\d+(?:\.\d+)?)\s*v/, 5.1),
        all = { 3.3: 'bzx55c3v3', 5.1: 'bzx55c5v1', 12: 'bzx55c12', 15: 'bzx55c15' };
      if (!all[wanted]) return { error: `Zeners here give ${Object.keys(all).join(', ')} V, not ${wanted} V.` };
      const vin = wanted < 5 ? 9 : wanted < 10 ? 12 : 24,
        R = nearestE12((vin - wanted) / 0.01, true);
      const r = P('res-half', 6, 5, 0, fmtOhm(R)),
        d = P(all[wanted], 12, 5),
        j = P('hdr-1x3', 3, 10);
      N('VIN', j + '.1', r + '.1');
      N('VREF', r + '.2', pin(d, 'K'), j + '.2');
      N('GND', pin(d, 'A'), j + '.3');
      notes.push(
        `With ${vin} V in, ${fmtOhm(R)} gives the zener about 10 mA. It holds a reference; it does not power a load.`,
      );
    },
  },
  {
    kind: 'audio amplifier',
    say: 'LM386 audio amplifier',
    size: [44, 30],
    fits: t => /386|audio amp|speaker amp/.test(t),
    build({ P, N, pin, notes }) {
      const u = P('lm386', 16, 8),
        vol = P('pot-9mm', 6, 8, 0, '10k'),
        input = P('hdr-1x2', 3, 16),
        pw = P('hdr-1x2', 3, 3),
        cs = P('cap-disc', 16, 3, 0, '100n'),
        cb = P('cap-elec-6v3', 24, 3, 0, '10u'),
        co = P('cap-elec-10', 26, 10, 0, '220u'),
        rz = P('res-quarter', 24, 16, 0, '10'),
        cz = P('cap-disc', 30, 16, 0, '47n'),
        sp = P('speaker-8r', 34, 6);
      N('9V', pw + '.1', pin(u, 'VS'), cs + '.1');
      N('IN', input + '.1', vol + '.1');
      N('WIPER', vol + '.2', pin(u, 'IN+'));
      N('BYPASS', pin(u, 'BYPASS'), cb + '.1');
      N('OUT', pin(u, 'OUT'), co + '.1', rz + '.1');
      N('ZOBEL', rz + '.2', cz + '.1');
      N('SPK', co + '.2', sp + '.1');
      N(
        'GND',
        pw + '.2',
        input + '.2',
        vol + '.3',
        pin(u, 'IN-'),
        pin(u, 'GND'),
        cs + '.2',
        cb + '.2',
        cz + '.2',
        sp + '.2',
      );
      notes.push('Gain 20, from 9 V into an 8 ohm speaker. The pot is the volume.');
    },
  },
  {
    kind: 'comparator',
    say: 'voltage comparator',
    fits: t => /comparator|393/.test(t),
    build({ P, N, pin, notes }) {
      const u = P('lm393', 14, 8),
        trim = P('pot-trimmer-3296', 6, 4, 0, '10k'),
        up = P('res-quarter', 20, 3, 0, '10k'),
        rl = P('res-quarter', 20, 6, 0, '1k'),
        l = P('led-5mm', 24, 10),
        c = P('cap-disc', 14, 3, 0, '100n'),
        j = P('hdr-1x4', 3, 12);
      N('5V', j + '.1', trim + '.1', up + '.1', rl + '.1', pin(u, 'V+'), c + '.1', pin(u, 'IN2-'));
      N('REF', trim + '.2', pin(u, 'IN1-'));
      N('IN', j + '.2', pin(u, 'IN1+'));
      N('OUT', pin(u, 'OUT1'), up + '.2', l + '.2', j + '.3');
      N('LEDA', rl + '.2', l + '.1');
      N('GND', j + '.4', trim + '.3', pin(u, 'GND'), c + '.2', pin(u, 'IN2+'));
      notes.push(
        'The header is 5 V, IN, OUT, GND. OUT goes low and the LED lights while IN is below the level set on the trimmer.',
      );
    },
  },
  {
    kind: 'level shifter',
    say: '3.3 V to 5 V level shifter',
    fits: t => /level.?(shift|convert|translat)/.test(t),
    build({ P, N, pin, notes }) {
      const lo = P('hdr-1x4', 3, 6),
        hi = P('hdr-1x4', 24, 6),
        gates = [],
        low = [],
        high = [];
      ['A', 'B'].forEach((ch, i) => {
        const q = P('2n7000', 13, 5 + i * 8),
          a = P('res-quarter', 7, 3 + i * 8, 0, '10k'),
          b = P('res-quarter', 17, 3 + i * 8, 0, '10k');
        N('LV' + ch, `${lo}.${i + 2}`, pin(q, 'S'), a + '.2');
        N('HV' + ch, `${hi}.${i + 2}`, pin(q, 'D'), b + '.2');
        gates.push(pin(q, 'G'));
        low.push(a + '.1');
        high.push(b + '.1');
      });
      N('3V3', lo + '.1', ...gates, ...low);
      N('5V', hi + '.1', ...high);
      N('GND', lo + '.4', hi + '.4');
      notes.push(
        'Two channels, both ways, good for I2C and serial. Left header: 3.3 V, A, B, GND. Right header: 5 V, A, B, GND. A 2N7000 may need up to 3 V to turn on: if yours does not switch at 3.3 V, use a level shifter module.',
      );
    },
  },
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
    // "blink" with a microcontroller named asks for that board and an LED, not for a timer
    fits: t => /555|astable/.test(t) || (/blink|flasher/.test(t) && !BOARD_WORDS.some(([name]) => name.test(t))),
    build({ P, N, hertz, notes }) {
      const f = hertz(2);
      if (!(f > 0 && f <= 100e3)) return { error: `This 555 circuit runs above 0 and up to 100 kHz, not at ${f} Hz.` };
      // smaller for fast ones, so the resistor stays well above its smallest value
      const C = f >= 20000 ? 1e-9 : f >= 2000 ? 10e-9 : f >= 50 ? 100e-9 : f >= 5 ? 1e-6 : 10e-6;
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
    fits: t => /op.?amp|(?<!(load cell|thermocouple) )amplif/.test(t),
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
      const trouble = ledTrouble(v, ma, drop);
      if (trouble) return { error: trouble };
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
      const trouble = ledTrouble(vs, ma, vf);
      if (trouble) return { error: trouble };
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
      if (!(vin > 0)) return { error: 'A divider needs a supply above 0 V.' };
      if (!(vout > 0 && vout < vin))
        return { error: `A divider only lowers a voltage: from ${vin} V it gives more than 0 and less than ${vin} V.` };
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
      if (!(fc >= 0.2 && fc <= 100e3)) return { error: `This filter works from 0.2 Hz to 100 kHz, not at ${fc} Hz.` };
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
      if (!(fc >= 0.2 && fc <= 100e3)) return { error: `This filter works from 0.2 Hz to 100 kHz, not at ${fc} Hz.` };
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

// whether a sentence asks for a whole circuit, not for parts to add to the open design
export function circuitAsked(text) {
  const t = text.toLowerCase().trim();
  if (/^(add|also|plus|and)\b/.test(t)) return false;
  if (/\bleds on\b/.test(t) || RECIPES.some(r => r.say.toLowerCase() === t)) return true;
  const volts = () => parseFloat(/(\d+(?:\.\d+)?)\s*v/.exec(t)?.[1] ?? 5),
    found = RECIPES.find(r => r.fits(t, { volts }));
  // "a LED" and "3 LEDs" are parts
  return !!found && found.kind !== 'LED with resistor' && found.kind !== 'LED strings';
}
export function generate(text, cat) {
  const t = text.toLowerCase();
  const d = newDoc(30, 20),
    notes = [];
  const held = new Set();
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
    hertz(usual) {
      // the sign and the exponent are read too, so that a silly number is refused and not taken for another one
      const m = /(-?\d+(?:\.\d+)?(?:e\d+)?)\s*([km]?)hz/.exec(t);
      return m ? parseFloat(m[1]) * ({ k: 1e3, m: 1e6 }[m[2]] || 1) : usual;
    },
    P(id, x, y, rot = 0, value) {
      const ref = nextRef(d, cat, id);
      d.parts.push({ ref, id, x, y, rot, ...(value ? { value } : {}) });
      return ref;
    },
    // a part whose place is part of the circuit, such as one LED in a row of them
    hold(ref) {
      held.add(ref);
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
    const examples = ['555 blinker 2 Hz', 'LED chaser', 'relay driver', '5 V regulator', 'HC-SR04 with Arduino'];
    return {
      ok: false,
      error: `Try: ${examples.map(say => `"${say}"`).join(', ')}, or pick one from the list in the box.`,
    };
  }
  if (recipe.size) [d.board.cols, d.board.rows] = recipe.size;
  const failed = recipe.build(tools);
  if (failed) return { ok: false, refused: true, error: failed.error };
  for (const p of d.parts) if (held.has(p.ref)) p.fixed = true;
  // a layout that leaves a capacitor far from its chip is tried again from another start
  let doc;
  for (const seed of [7, 11, 13, 17]) {
    doc = autoPlace(d, cat, { iters: 2500, seed });
    if (!erc(doc, cat).some(x => x.code === 'decoupling-far')) break;
  }
  for (const p of doc.parts) if (held.has(p.ref)) delete p.fixed;
  return { ok: true, kind: recipe.kind, notes, doc };
}
