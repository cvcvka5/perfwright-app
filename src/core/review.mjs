// Estimates about a finished design: supply load, risky controller pins, and a score.
import { allPins, netMap, pinHoles, bodyRect } from './doc.mjs';
import { boardOf } from './boards.mjs';
import { railVolts } from './names.mjs';
import { drc, erc } from './checks.mjs';
import { i2cModel } from './i2c.mjs';
import { routeStats } from './copper.mjs';

const TYPICAL_MA = {
  logic: 2,
  analog: 3,
  timer: 10,
  mcu: 15,
  board: 30,
  led: 10,
  display: 25,
  sensor: 5,
  module: 30,
  motor: 200,
  sound: 30,
  driver: 20,
  interface: 5,
  adc: 2,
  memory: 5,
  rtc: 1,
  opto: 10,
  'display-driver': 20,
};
export function typicalMa(def) {
  if (/relay/.test(def.id)) return 70;
  if (/servo/.test(def.id)) return 150;
  if (/stepper/.test(def.id)) return 240;
  if (/esp32/.test(def.id)) return 80;
  if (/lcd-1602$/.test(def.id)) return 3;
  if (/^ws2812/.test(def.id)) return 60;
  return TYPICAL_MA[def.cat] ?? 0;
}
export function powerBudget(doc, cat) {
  const pins = allPins(doc, cat),
    nm = netMap(doc),
    rails = new Map();
  for (const p of pins) {
    const n = nm.get(p.id);
    if (!n) continue;
    const part = doc.parts.find(q => q.ref === p.ref),
      def = cat.get(part.id);
    const hasSrc = pins.some(q => nm.get(q.id) === n && q.role === 'power-out');
    if (p.role === 'power' || (p.role === 'power-io' && hasSrc)) {
      const r =
        rails.get(n) ||
        rails.set(n, { net: n, volts: railVolts(n), loadMa: 0, loads: [], source: null, limitMa: null }).get(n);
      if (!r.loads.includes(p.ref)) {
        r.loads.push(p.ref);
        r.loadMa += typicalMa(def);
      }
    }
  }
  for (const p of pins) {
    const n = nm.get(p.id);
    if (
      !n ||
      (p.role !== 'power-out' &&
        !(p.role === 'power-io' && !pins.some(q => nm.get(q.id) === n && q.role === 'power-out')))
    )
      continue;
    const part = doc.parts.find(q => q.ref === p.ref),
      def = cat.get(part.id);
    const r =
      rails.get(n) ||
      rails.set(n, { net: n, volts: railVolts(n), loadMa: 0, loads: [], source: null, limitMa: null }).get(n);
    r.source = p.ref + ' (' + def.name + ')';
    const m = /(\d+(?:\.\d+)?)\s*(m?)A\b/.exec(def.desc || '');
    if (m) r.limitMa = parseFloat(m[1]) * (m[2] ? 1 : 1000);
    r.limitMa = boardOf(part.id)?.gives?.[p.name] ?? r.limitMa;
    const v = /([+-]?\d+(?:\.\d+)?)\s*V/.exec(def.desc || '');
    if (v && !r.volts) r.volts = Math.abs(parseFloat(v[1]));
  }
  return [...rails.values()].map(r => ({
    ...r,
    status:
      r.limitMa == null
        ? 'no rated source on this rail'
        : r.loadMa > r.limitMa
          ? 'OVERLOADED'
          : r.loadMa > 0.8 * r.limitMa
            ? 'tight'
            : 'ok',
  }));
}
export function mcuPinCheck(doc, cat) {
  const out = [];
  const nm = netMap(doc);
  const rules = [
    [
      /^esp32/,
      /^(IO0|GPIO0|IO2|GPIO2|IO12|GPIO12|IO15|GPIO15)$/i,
      'boot strapping pin: a pull-up/down here can stop the chip booting',
    ],
    [/^esp32/, /^(IO3[4-9]|GPIO3[4-9]|VP|VN|SVP|SVN)$/i, 'input-only pin: it cannot drive an output'],
    [
      /^arduino-(nano|uno)|^pro-mini|^pro-micro|^sparkfun-pro|^atmega328p/,
      /^(D0|D1|D0\/RX|D1\/TX|RXD|TXD|PD0|PD1)$/i,
      'shares the USB serial port: uploads fail while something loads this pin',
    ],
    [/^rpi-pico/, /^(GP2[3-5])$/i, 'used internally on the Pico (power mode, VBUS sense, LED)'],
    [/^rpi-(?!pico)/, /^GP[01]$/, 'reserved for the memory chip of a HAT; use another GPIO'],
  ];
  const byFn = new Map();
  for (const part of doc.parts)
    for (const h of pinHoles(part, cat)) {
      const n = nm.get(h.id);
      if (!n) continue;
      for (const [pr, nr, msg] of rules)
        if (pr.test(part.id) && nr.test(h.name))
          out.push({
            sev: 'warning',
            code: 'mcu-pin',
            msg: `${h.id} (${h.name}) is on ${n}: ${msg}`,
            refs: [part.ref],
          });
      const fn = /^(SDA|SCL|MOSI|MISO|SCK|TX|RX)$/i.exec(h.name);
      if (fn && ['mcu', 'board'].includes(cat.get(part.id).cat) === false) {
        const k = part.ref + ':' + fn[1].toUpperCase();
        byFn.set(k, (byFn.get(k) || 0) + 1);
      }
    }
  const addrNote = doc.parts
    .filter(p =>
      /bmp280|bme280|ssd1306|ads1115|mpu|adxl|vl53|hmc|qmc|bno055|pca9685|mcp4725|mcp23017|pcf8574/.test(p.id),
    )
    .map(p => p.ref);
  if (addrNote.length > 1 && doc.parts.some(p => addrNote.includes(p.ref) && !i2cModel(p.id)))
    out.push({
      sev: 'info',
      code: 'i2c-addresses',
      msg: `${addrNote.join(', ')} share one I2C bus: confirm each has its own address (jumpers/ADDR pins)`,
      refs: addrNote,
    });
  return out;
}
export function score(doc, cat) {
  const d = drc(doc, cat),
    e = erc(doc, cat);
  const st = routeStats(doc.routes);
  const errors = d.filter(x => x.sev === 'error').length,
    dw = d.filter(x => x.sev === 'warning').length,
    ew = e.filter(x => x.sev === 'warning').length,
    ee = e.filter(x => x.sev === 'error').length;
  const area = doc.board.cols * doc.board.rows;
  const used = doc.parts.reduce((s, p) => {
    if (p.onCase) return s;
    const r = bodyRect(p, cat);
    return s + (r.x1 - r.x0) * (r.y1 - r.y0);
  }, 0);
  const parts = {
    'DRC errors': -15 * errors,
    'DRC warnings': -4 * dw,
    'ERC errors': -10 * ee,
    'ERC warnings': -3 * ew,
    'Jumper wires': -1.5 * st.wires,
    'Long wires': -0.15 * st.wireLen,
    'Board crowding': used / area > 0.65 ? -10 : 0,
    'Empty board': used / area < 0.08 ? -10 : 0,
  };
  const total = Math.max(0, Math.round(100 + Object.values(parts).reduce((a, b) => a + b, 0)));
  return { total, parts, st, fill: +((used / area) * 100).toFixed(0) };
}
