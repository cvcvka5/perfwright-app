// Turns a sentence such as "555 blinker 2 Hz" into a circuit.
import { newDoc, nextRef } from './doc.mjs';
import { nearestE12, fmtOhm, fmtF } from './names.mjs';
import { autoPlace } from './place.mjs';

export function generate(text, cat) {
  const t = text.toLowerCase();
  const d = newDoc(30, 20);
  const P = (id, x, y, rot = 0, value) => {
    const ref = nextRef(d, cat, id);
    d.parts.push({ ref, id, x, y, rot, ...(value ? { value } : {}) });
    return ref;
  };
  const N = (name, ...pins) => d.nets.push({ name, pins });
  const num = (re, dflt) => {
    const m = re.exec(t);
    return m ? parseFloat(m[1]) : dflt;
  };
  const notes = [];
  let kind = null;
  if (/traffic/.test(t)) {
    kind = 'traffic light';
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
  } else if (/555|blink|astable|flasher/.test(t)) {
    kind = '555 astable';
    const f = num(/(\d+(?:\.\d+)?)\s*hz/, 2);
    const C = f >= 50 ? 100e-9 : f >= 5 ? 1e-6 : 10e-6;
    const R1 = 1000;
    const R2 = nearestE12(Math.max(1000, (1.44 / (f * C) - R1) / 2));
    const real = 1.44 / ((R1 + 2 * R2) * C);
    const duty = (R1 + R2) / (R1 + 2 * R2);
    const u = P('ne555', 10, 6),
      r1 = P('res-quarter', 4, 4, 0, fmtOhm(R1)),
      r2 = P('res-quarter', 4, 8, 0, fmtOhm(R2)),
      c1 = P(C >= 1e-6 ? 'cap-elec-16' : 'cap-disc', 4, 12, 0, fmtF(C)),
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
  } else if (/regulat|supply|(\d+(?:\.\d+)?)\s*v\b.*(from|out)/.test(t) && !/led/.test(t)) {
    kind = 'linear supply';
    const v = num(/(\d+(?:\.\d+)?)\s*v/, 5);
    const map = { 5: '7805', 6: '7806', 8: '7808', 9: '7809', 12: '7812', 15: '7815', 3.3: 'ld1117v33' };
    const id = map[v] || '7805';
    if (!map[v]) notes.push(`No fixed ${v} V regulator in my table; used 7805. Use an LM317 for other voltages.`);
    const u = P(id, 10, 6),
      ci = P('cap-disc', 6, 6, 0, '330n'),
      co = P('cap-disc', 16, 6, 0, '100n'),
      jin = P('hdr-1x2', 3, 12),
      jout = P('hdr-1x2', 20, 12);
    const inP = cat.get(id).pins.find(p => p.name === 'IN').n,
      gP = cat.get(id).pins.find(p => p.name === 'GND').n,
      oP = cat.get(id).pins.find(p => p.name === 'OUT').n;
    N('VIN', jin + '.1', ci + '.1', u + '.' + inP);
    N('GND', jin + '.2', ci + '.2', u + '.' + gP, co + '.2', jout + '.2');
    N(v === 3.3 ? '3V3' : v + 'V', u + '.' + oP, co + '.1', jout + '.1');
    notes.push(
      `${cat.get(id).name}: needs about 2 V more input than output (LDO: about 1.2 V). Dissipation = (Vin - Vout) x I; heatsink above ~1 W.`,
    );
  } else if (/led/.test(t)) {
    kind = 'LED with resistor';
    const vs = num(/(\d+(?:\.\d+)?)\s*v/, 5),
      ma = num(/(\d+(?:\.\d+)?)\s*ma/, 10);
    const vf = /blue|white|green/.test(t) ? 3 : /yellow/.test(t) ? 2.1 : 2;
    const R = nearestE12((vs - vf) / (ma / 1000), true);
    const r = P('res-quarter', 5, 5, 0, fmtOhm(R)),
      l = P('led-5mm', 10, 5),
      j = P('hdr-1x2', 3, 10);
    const n = vs === 3.3 ? '3V3' : vs + 'V';
    N(n, j + '.1', r + '.1');
    N('LEDNET', r + '.2', l + '.1');
    N('GND', l + '.2', j + '.2');
    notes.push(
      `R = (${vs} - ${vf}) / ${ma} mA = ${(((vs - vf) / ma) * 1000).toFixed(0)} ohm, next E12 up ${fmtOhm(R)}. Actual current ${(((vs - vf) / R) * 1000).toFixed(1)} mA.`,
    );
  } else if (/divid/.test(t)) {
    kind = 'voltage divider';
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
  } else if (/rc|low.?pass|filter/.test(t)) {
    kind = 'RC low-pass';
    const fc = num(/(\d+(?:\.\d+)?)\s*(?:k?hz)/, 1000) * (/khz/.test(t) ? 1000 : 1);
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
  } else
    return {
      ok: false,
      error:
        'Try: "555 blinker 2 Hz", "LED from 5 V 10 mA", "5 V regulator", "divider 5 to 3.3", "low pass 1 kHz", "traffic light", "HC-SR04 with Arduino".',
    };
  const placed = autoPlace(d, cat, { iters: 2500 });
  return { ok: true, kind, notes, doc: placed };
}
