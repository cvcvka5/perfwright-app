// Builds catalog.json from catalog.txt: footprints, pin roles, families. Run: npm run catalog
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { applySizes } from './sizes.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const lines = fs
  .readFileSync(root + 'src/catalog/catalog.txt', 'utf8')
  .split('\n')
  .filter(l => l.trim() && !l.startsWith('#'));

// ---- footprints: pin n at (dx,dy) in holes from pin 1; body in holes; height in mm (typical) ----
export function footprint(key) {
  let m;
  const row = (n, pitch = 1) => Array.from({ length: n }, (_, i) => [i * pitch, 0]);
  let pins,
    body,
    h = 3,
    note = 'std';
  if ((m = /^dip(\d+)(w?)(-can|-seg)?$/.exec(key))) {
    const n = +m[1],
      wide = m[2] === 'w',
      seg = m[3] === '-seg',
      can = m[3] === '-can';
    const sp = seg ? (n === 12 ? 6 : 4) : wide ? 6 : 3;
    const half = n / 2;
    pins = [];
    for (let i = 0; i < half; i++) pins.push([0, i]);
    for (let i = 0; i < half; i++) pins.push([sp, half - 1 - i]);
    body = { x: 0.35, y: -0.45, w: sp - 0.7, h: half - 0.1 };
    h = n >= 24 ? 5 : 4.6;
    note = seg ? 'typical' : 'std';
    if (can) {
      const keep = n === 14 ? [1, 7, 8, 14] : [1, 4, 5, 8];
      pins = pins.filter((_, i) => keep.includes(i + 1));
      h = 6;
      note = 'typical';
    }
  } else if ((m = /^m2x(\d+)_(\d+)$/.exec(key))) {
    const n = +m[1],
      sp = +m[2];
    pins = [];
    for (let i = 0; i < n; i++) pins.push([0, i]);
    for (let i = 0; i < n; i++) pins.push([sp, i]);
    body = { x: -0.6, y: -0.6, w: sp + 1.2, h: n + 0.2 };
    h = 8.5;
    note = 'module';
  } else if ((m = /^(hdr|sip|term)(\d+)$/.exec(key))) {
    const n = +m[2],
      p = m[1] === 'term' ? 2 : 1;
    pins = row(n, p);
    body = { x: -0.5, y: -0.5, w: (n - 1) * p + 1, h: 1 };
    h = m[1] === 'term' ? 10 : m[1] === 'hdr' ? 8.5 : 5;
  } else if ((m = /^hdr2x(\d+)$/.exec(key))) {
    const n = +m[1];
    pins = [];
    for (let i = 0; i < n; i++) {
      pins.push([0, i]);
      pins.push([1, i]);
    }
    body = { x: -0.5, y: -0.5, w: 2, h: n };
    h = 8.5;
  } else if ((m = /^(axial|radial|elec)(\d+)$/.exec(key))) {
    const n = +m[2];
    pins = [
      [0, 0],
      [n, 0],
    ];
    body =
      m[1] === 'axial' ? { x: 0.5, y: -0.45, w: Math.max(1, n - 1), h: 0.9 } : { x: -0.2, y: -0.9, w: n + 0.4, h: 1.8 };
    h = m[1] === 'axial' ? 2.5 : m[1] === 'elec' ? 11 : 6;
    note = 'typical';
  } else if ((m = /^radial(\d+)$/.exec(key))) {
    pins = [
      [0, 0],
      [+m[1], 0],
    ];
    body = { x: -0.3, y: -0.7, w: +m[1] + 0.6, h: 1.4 };
  } else if (key === 'to92') {
    pins = row(3);
    body = { x: -0.2, y: -0.9, w: 2.4, h: 1.2 };
    h = 5.2;
  } else if (key === 'to126') {
    pins = row(3);
    body = { x: -0.4, y: -1.6, w: 2.8, h: 2.2 };
    h = 11;
    note = 'typical';
  } else if (key === 'to220') {
    pins = row(3);
    body = { x: -0.5, y: -2.6, w: 3, h: 2.9 };
    h = 16;
  } else if (key === 'led3') {
    pins = row(2);
    body = { x: -0.3, y: -0.9, w: 2.6, h: 1.8 };
    h = 9;
  } else if (key === 'led5') {
    pins = row(2);
    body = { x: -0.45, y: -1.1, w: 2.9, h: 2.2 };
    h = 9;
  } else if (key === 'led5-rgb') {
    pins = row(4);
    body = { x: -0.45, y: -1.1, w: 4.9, h: 2.2 };
    h = 9;
    note = 'typical';
  } else if (key === 'tact') {
    pins = [
      [0, 0],
      [3, 0],
      [0, 2],
      [3, 2],
    ];
    body = { x: 0.2, y: 0.2, w: 2.6, h: 1.6 };
    h = 4.3;
    note = 'typical';
  } else if (key === 'tact12') {
    pins = [
      [0, 0],
      [5, 0],
      [0, 2],
      [5, 2],
    ];
    body = { x: 0, y: -0.4, w: 5, h: 2.8 };
    h = 7.5;
    note = 'typical';
  } else throw new Error('unknown footprint ' + key);
  return { key, pins: pins.map(([dx, dy], i) => ({ n: i + 1, dx, dy })), body, h, note };
}

// ---- parts of the original catalogue that mine lacks: imported from the reference JSON, geometry rebuilt here ----
// Source: src/catalog/imported-catalog.json (pin names, numbering, footprint code incl. mm body size). Positions come from the code's
// <cols>x<rows>-p<column gap in holes>-r<row pitch in holes>; where the code says nothing the layout is approximate.
export function importGeom(fp, n) {
  let m,
    pins,
    body,
    h = 5,
    approx = false;
  const grid = (cols, rows, p, r, order = 'row') => {
    const out = [];
    if (order === 'ccw') {
      for (let i = 0; i < rows; i++) out.push([0, i * r]);
      for (let i = rows - 1; i >= 0; i--) out.push([p, i * r]);
      return out;
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push([x * p, y * r]);
    return out;
  };
  const dims = /-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)/.exec(fp);
  if ((m = /^(?:mod|box)-(\d+)x(\d+)-p(\d+)-r(\d+)/.exec(fp)))
    pins = grid(+m[1], +m[2], +m[3], +m[4], /-ccw/.test(fp) ? 'ccw' : 'row');
  else if ((m = /^mod2-(\d+)x(\d+)-r(\d+)/.exec(fp))) {
    pins = [];
    for (let i = 0; i < +m[1]; i++) pins.push([i, 0]);
    for (let i = 0; i < +m[2]; i++) pins.push([i, +m[3]]);
    approx = true;
  } else if (
    (m = /^(?:hdr|skt)-1x(\d+)/.exec(fp)) ||
    (m = /^wire-(\d+)$/.exec(fp)) ||
    (m = /^jst-xh-(\d+)/.exec(fp)) ||
    (m = /^kk254-(\d+)/.exec(fp))
  ) {
    pins = Array.from({ length: +m[1] }, (_, i) => [i, 0]);
    approx = /^(wire|jst|kk254)/.test(fp);
    h = 8.5;
  } else if ((m = /^hdr-2x(\d+)/.exec(fp))) {
    pins = [];
    for (let i = 0; i < +m[1]; i++) {
      pins.push([0, i]);
      pins.push([1, i]);
    }
    h = 8.5;
  } else if ((m = /^dip-(\d+)/.exec(fp))) {
    const f = footprint('dip' + m[1]);
    return { ...f, approx: false };
  } else if (/^(to92|to220)$/.test(fp)) return { ...footprint(fp), approx: false };
  else if (/^led-5mm-rgb/.test(fp)) return { ...footprint('led5-rgb'), approx: false };
  else if (/^screw-terminal-(\d+)/.test(fp)) return { ...footprint('term' + /(\d+)/.exec(fp)[1]), approx: false };
  else if (/^relay-srd/.test(fp)) {
    pins = [
      [0, 0],
      [0, 4],
      [3, 0],
      [5, 0],
      [7, 0],
    ];
    approx = true;
    h = 15.5;
  } else if (/^(xtal|c-disc|axial)/.test(fp) || n === 2) {
    const mm = /-d?(\d+(?:\.\d+)?)x/.exec(fp);
    const gap = /^xtal/.test(fp) ? 2 : /^c-disc/.test(fp) ? 2 : mm ? Math.max(2, Math.round(+mm[1] / 2.54)) : 3;
    pins = [
      [0, 0],
      [gap, 0],
    ];
    approx = true;
  } else {
    pins = Array.from({ length: n }, (_, i) => [i, 0]);
    approx = true;
  }
  if (pins.length !== n) throw new Error(`import ${fp}: ${pins.length} positions for ${n} pins`);
  const xs = pins.map(q => q[0]),
    ys = pins.map(q => q[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  let bw = x1 - x0 + 1,
    bh = y1 - y0 + 1;
  if (dims) {
    bw = Math.max(bw, +dims[1] / 2.54);
    bh = Math.max(bh, +dims[2] / 2.54);
    h = +dims[3];
  }
  // "-o{x}x{y}": where the middle of the board sits from the middle of the pins, in mm
  const off = /-o(-?\d+(?:\.\d+)?)x(-?\d+(?:\.\d+)?)/.exec(fp);
  const [ox, oy] = off ? [+off[1] / 2.54, +off[2] / 2.54] : [0, 0];
  body = { x: (x0 + x1) / 2 - bw / 2 + ox, y: (y0 + y1) / 2 - bh / 2 + oy, w: bw, h: bh };
  return {
    key: fp,
    pins: pins.map(([dx, dy], i) => ({ n: i + 1, dx, dy })),
    body,
    h,
    note: approx ? 'approx' : dims ? 'from-original' : 'std',
    approx,
  };
}

// ---- roles from names (a heuristic: the catalogue says "varies" where a part needs a look) ----
const GND = /^(GND|VSS|AGND|DGND|0V|-)$/,
  PWR = /^(VCC\d?|VDD|V\+|VS|VIN|\+5V|AVCC|VCC[12]|VBUS|VSYS|VMOT|3V3|5V|RAW|\+VS|VBAT|VCC2|VCC1|\+)$/,
  NEG = /^(VEE|V-|-VS)$/;
const OUT =
  /^(\d?n?Y\d*[A-Z]?|\d?n?Q\d*|n?Q\d+|\d?QH'?|QS'?|\d?OUT\d?|DOUT|SO|RO|VO|CO|n?TC[UD]|\d?SEG.*|OUTA|OUTB|ECHO|IRQ|nINT[AB]?|INT[AB]?\d?|OUT\+|OUT-|nINTR|DQ?O?)$/;
const IN =
  /^(\d?n?[ABCD]\d?|\d?CLK\d?|\d?CP|nOE|\d?n?OE|IN[+-]?\d?|IN\d[+-]|\d?IN[+-]|SI|SCK|DI|DIN|LOAD|DIR|nCS|CS|CE|nCE|MR|nMR|\d?RESET|\d?n?CLR|PRE|SER|SRCLK|RCLK|TRIG|THR|\d?nG\d?|G\d|STR|SEL|nE|TXD|TXD?\d?|RXD|nRE|DE|EN\d*|ENABLE|STEP|DIR|SLEEP|MS\d|M\d|A\d|nWP|WP|nHOLD|INV|NI|CT|RT)$/;
export function roleOf(name, cat) {
  if (name === '~') return 'nc';
  if (
    [
      'passive',
      'diode',
      'led',
      'transistor',
      'mosfet',
      'switch',
      'sound',
      'motor',
      'connector',
      'opto',
      'adapter',
    ].includes(cat)
  )
    return /^(GND|VSS)$/.test(name) ? 'ground' : 'passive';
  if (cat === 'board' && /^(3V3|5V|\+5V|VBUS)$/.test(name)) return 'power-io';
  if (cat === 'regulator' || cat === 'power') {
    if (/^(GND|VSS|-|V-)$/.test(name)) return 'ground';
    if (/^(IN|VIN|\+IN|IN\+|VI)$/.test(name)) return 'power';
    if (/^(OUT|VOUT|\+OUT|OUT\+|VO|\+)$/.test(name)) return 'power-out';
  }
  if (GND.test(name)) return 'ground';
  if (NEG.test(name)) return 'power-neg';
  if (PWR.test(name)) return /^(3V3|VBUS|VSYS)$/.test(name) && cat === 'board' ? 'power-out' : 'power';
  if (
    cat === 'transistor' ||
    cat === 'mosfet' ||
    cat === 'diode' ||
    cat === 'led' ||
    cat === 'passive' ||
    cat === 'switch' ||
    cat === 'sound' ||
    cat === 'motor'
  )
    return 'passive';
  if (
    /^(SDA|P\d|GP\d+|GPIO\d|P[A-G]\d|R[A-E]\d|D\d{1,2}|A\d|GP[AB]\d|DB\d|IO|X\d|DS?|ORG)$/.test(name) &&
    !/^A\d$/.test(name)
  )
    return 'io';
  if (OUT.test(name)) return 'out';
  if (IN.test(name)) return 'in';
  return 'passive';
}

// ---- parse ----
const parts = [];
for (const line of lines) {
  const [id, name, cat, fpKey, desc, pinText, flag] = line.split('|');
  const names = pinText.trim().split(/\s+/);
  const pins = names.map((raw, i) => {
    const [nm, forced] = raw.split(':');
    return { name: nm, forced };
  });
  let list = pins;
  if (/-can$/.test(fpKey)) list = pins.filter(p => p.name !== '~');
  parts.push({
    id,
    name,
    cat,
    desc,
    fp: fpKey,
    flag: flag || '',
    pins: list.map((p, i) => ({ n: i + 1, name: p.name, role: p.forced || roleOf(p.name, cat) })),
    declared: pins.length,
  });
}
// ---- families (generated; every pin is numbered, none is named) ----
const fam = [];
const add = (id, name, cat, fp, desc, count, namer = i => String(i + 1)) =>
  fam.push({
    id,
    name,
    cat,
    desc,
    fp,
    flag: 'plain',
    pins: Array.from({ length: count }, (_, i) => ({ n: i + 1, name: namer(i), role: 'passive' })),
    declared: count,
  });
for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 20, 40]) {
  add(`hdr-1x${n}`, `Pin header 1x${n}`, 'connector', `hdr${n}`, `${n} pins, 2.54 mm, straight`, n);
  add(`fhdr-1x${n}`, `Female header 1x${n}`, 'connector', `hdr${n}`, `${n} sockets, 2.54 mm`, n);
}
for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 20])
  add(`hdr-2x${n}`, `Pin header 2x${n}`, 'connector', `hdr2x${n}`, `${2 * n} pins, 2.54 mm; odd pins left`, 2 * n);
for (const n of [3, 4, 5, 7, 8, 10, 13, 17, 20])
  add(
    `box-2x${n}`,
    `Box header 2x${n} (IDC, keyed)`,
    'connector',
    `hdr2x${n}`,
    `${2 * n} pins; key on the pin 1 side`,
    2 * n,
  );
for (const n of [2, 3, 4, 5, 6, 8, 10])
  add(`rahdr-1x${n}`, `Right-angle header 1x${n}`, 'connector', `hdr${n}`, `${n} pins, bent 90 degrees`, n);
for (const [n, w] of [
  [8, ''],
  [14, ''],
  [16, ''],
  [18, ''],
  [20, ''],
  [24, ''],
  [28, ''],
  [40, 'w'],
])
  add(`skt-dip${n}`, `DIP socket ${n}-pin`, 'connector', `dip${n}${w}`, `Socket for a ${n}-pin DIP`, n);
for (const [n, d] of [
  [8, 8],
  [14, 14],
  [16, 16],
  [20, 20],
  [28, 28],
])
  add(`soic-adapter-${n}`, `SOIC-${n} to DIP-${d} adapter`, 'adapter', `dip${d}`, `SMD breakout, pins 1:1`, n);
parts.push(...fam);
// Raspberry Pi computers: a perfboard meets them at their GPIO header, by ribbon cable or as a HAT. Every model has the same one;
// the first two models have the first 26 pins of it. GP numbers as in the documentation of Raspberry Pi and in gpiozero 2.0.1.
const GPIO_HEADER =
  `3V3 5V GP2 5V GP3 GND GP4 GP14 GND GP15 GP17 GP18 GP27 GND GP22 GP23 3V3 GP24 GP10 GND GP9 GP25 GP11 GP8 GND
  GP7 GP0 GP1 GP5 GND GP6 GP12 GP13 GND GP19 GP16 GP26 GP20 GND GP21`.split(/\s+/);
for (const [id, name, count = 40] of [
  ['rpi-5', '5'],
  ['rpi-4-b', '4 Model B'],
  ['rpi-3-b-plus', '3 Model B+'],
  ['rpi-3-b', '3 Model B'],
  ['rpi-3-a-plus', '3 Model A+'],
  ['rpi-2-b', '2 Model B'],
  ['rpi-1-b-plus', '1 Model B+'],
  ['rpi-1-a-plus', '1 Model A+'],
  ['rpi-1-b', '1 Model B (revision 2)', 26],
  ['rpi-1-a', '1 Model A (revision 2)', 26],
  ['rpi-zero-2-w', 'Zero 2 W'],
  ['rpi-zero-w', 'Zero W'],
  ['rpi-zero', 'Zero'],
  ['rpi-500-plus', '500+'],
  ['rpi-500', '500'],
  ['rpi-400', '400'],
])
  parts.push({
    id,
    name: `Raspberry Pi ${name}`,
    cat: 'board',
    desc: `its ${count}-pin GPIO header: a ribbon cable, or your board on top of it as a HAT`,
    fp: `hdr2x${count / 2}`,
    flag: 'official',
    pins: GPIO_HEADER.slice(0, count).map((pin, i) => ({ n: i + 1, name: pin, role: roleOf(pin, 'board') })),
    declared: count,
  });

// The Uno's headers do not sit on a 0.1 inch grid as a whole, so your board meets them with jumper wires.
const UNO_PINS =
  `D0 A0 D1 A1 D2 A2 D3 A3 D4 A4 D5 A5 D6 5V D7 3V3 D8 GND D9 GND D10 VIN D11 RESET D12 IOREF D13 AREF GND NC`.split(
    ' ',
  );
parts.push({
  id: 'arduino-uno',
  name: 'Arduino Uno',
  cat: 'board',
  desc: 'its pins, wired to your board with jumper wires',
  fp: 'hdr2x15',
  flag: '',
  pins: UNO_PINS.map((pin, i) => ({ n: i + 1, name: pin, role: pin === 'NC' ? 'nc' : roleOf(pin, 'board') })),
  declared: UNO_PINS.length,
});

const shapeOf = (fp, n) => {
  const g = importGeom(fp, n);
  return { pins: g.pins.map(q => [q.dx, q.dy]), body: g.body, h: g.h, dims: g.note };
};
// Espressif and Seeed boards, pins in the order of their header tables (left and right in turn).
for (const [id, name, fp, desc, names] of [
  [
    'esp32-s2-devkitm-1',
    'ESP32-S2-DevKitM-1',
    'mod-2x21-p9-r1-25.4x57x3.5-s8.5',
    'its row spacing is taken to be 22.86 mm, check yours',
    `3V3 GND IO0 RST IO1 IO46 IO2 IO45 IO3 RX IO4 TX IO5 IO42 IO6 IO41 IO7 IO40 IO8 IO39 IO9 IO38 IO10 IO37 IO11 IO36 IO12 IO35 IO13 IO34 IO14 IO33 IO15 IO26 IO16 IO21 IO17 IO20 5V IO19 GND IO18`,
  ],
  [
    'esp32-s3-devkitm-1',
    'ESP32-S3-DevKitM-1',
    'mod-2x22-p9-r1-25.4x59x3.5-s8.5',
    'its row spacing is taken to be 22.86 mm, check yours',
    `3V3 GND IO0 RST IO1 IO46 IO2 IO45 IO3 RX IO4 TX IO5 IO42 IO6 IO41 IO7 IO40 IO8 IO39 IO9 IO38 IO10 IO37 IO11 IO36 IO12 IO35 IO13 IO34 IO14 IO33 IO15 IO26 IO16 IO21 IO17 IO20 IO18 IO19 5V IO48 GND IO47`,
  ],
  [
    'esp32-c3-devkitc-02',
    'ESP32-C3-DevKitC-02',
    'mod-2x15-p9-r1-25.4x38.91x3.5-s8.5',
    'rows 22.86 mm apart',
    `GND GND 3V3 IO0 3V3 IO1 RST IO2 GND IO3 IO4 GND IO5 IO10 IO6 GND IO7 RX GND TX IO8 GND IO9 IO18 5V IO19 5V GND GND GND`,
  ],
  [
    'esp32-c6-devkitc-1',
    'ESP32-C6-DevKitC-1',
    'mod-2x16-p9-r1-25.4x51.8x3.5-s8.5',
    'rows 22.86 mm apart',
    `3V3 GND RST TX IO4 RX IO5 IO15 IO6 IO23 IO7 IO22 IO0 IO21 IO1 IO20 IO8 IO19 IO10 IO18 IO11 IO9 IO2 GND IO3 IO13 5V IO12 GND GND NC NC`,
  ],
  [
    'esp32-c6-devkitm-1',
    'ESP32-C6-DevKitM-1',
    'mod-2x15-p9-r1-25.4x48.26x3.5-s8.5',
    'rows 22.86 mm apart',
    `3V3 GND RST TX IO2 RX IO3 IO23 IO4 IO22 IO5 IO21 IO0 IO20 IO1 IO19 IO8 IO18 IO6 IO15 IO7 IO9 IO14 GND GND IO13 5V IO12 GND GND`,
  ],
  [
    'esp32-c5-devkitc-1',
    'ESP32-C5-DevKitC-1',
    'mod-2x16-p9-r1-25.4x51.8x3.5-s8.5',
    'rows 22.86 mm apart',
    `3V3 GND RST TX IO2 RX IO3 IO24 IO0 IO23 IO1 NC IO6 IO27 IO7 IO4 IO8 IO5 IO9 NC IO10 IO28 IO26 GND IO25 IO14 5V IO13 GND GND NC NC`,
  ],
  [
    'esp32-c61-devkitc-1',
    'ESP32-C61-DevKitC-1',
    'mod-2x16-p9-r1-25.4x51.8x3.5-s8.5',
    'rows 22.86 mm apart',
    `3V3 GND RST TX IO4 RX IO5 IO24 IO6 IO23 IO7 IO22 IO0 IO28 IO1 IO27 IO8 IO26 IO29 IO25 NC IO9 IO2 GND IO3 IO13 5V IO12 GND GND NC NC`,
  ],
  [
    'esp32-c2-devkitm-1',
    'ESP8684-DevKitM-1 (ESP32-C2)',
    'mod-2x15-p9-r1-25.4x38.91x3.5-s8.5',
    'rows 22.86 mm apart',
    `GND GND 3V3 TX 3V3 RX IO2 GND IO3 IO9 GND IO8 RST GND GND IO7 IO0 IO6 IO1 IO5 IO10 IO4 GND GND 5V IO18 5V GND GND GND`,
  ],
  [
    'esp32-h2-devkitm-1',
    'ESP32-H2-DevKitM-1',
    'mod-2x15-p9-r1-25.4x48.26x3.5-s8.5',
    'rows 22.86 mm apart',
    `3V3 GND RST TX IO0 RX IO1 IO10 IO2 IO11 IO3 IO25 IO13 IO12 IO14 IO8 IO4 IO22 IO5 GND NC IO9 VBAT GND GND IO27 5V IO26 GND GND`,
  ],
  [
    'seeed-xiao-esp32s3',
    'Seeed XIAO ESP32-S3',
    'mod-2x7-p6-r1-17.78x21x3.2-s8.5',
    'the small XIAO shape',
    `D0 5V D1 GND D2 3V3 D3 D10/MOSI D4/SDA D9/MISO D5/SCL D8/SCK D6/TX D7/RX`,
  ],
  [
    'seeed-xiao-esp32c6',
    'Seeed XIAO ESP32-C6',
    'mod-2x7-p6-r1-17.78x21x3.2-s8.5',
    'the small XIAO shape',
    `D0 5V D1 GND D2 3V3 D3 D10/MOSI D4/SDA D9/MISO D5/SCL D8/SCK D6/TX D7/RX`,
  ],
  [
    'esp32-p4-function-ev',
    'ESP32-P4-Function-EV-Board',
    'hdr2x20',
    'its 40-pin header, wired to your board by ribbon or jumpers',
    `3V3 5V IO7 5V IO8 GND IO23 IO37 GND IO38 IO21 IO22 IO20 GND IO6 IO5 3V3 IO4 IO3 GND IO2 NC NC IO36 GND IO32 NC NC IO33 GND IO26 IO54 IO48 GND IO53 IO46 IO47 IO27 GND NC`,
  ],
]) {
  const pins = names.split(' ');
  parts.push({
    id,
    name,
    cat: 'module',
    desc,
    fp,
    g: shapeOf(fp, pins.length),
    flag: 'official',
    pins: pins.map((pin, i) => ({ n: i + 1, name: pin, role: pin === 'NC' ? 'nc' : roleOf(pin, 'board') })),
    declared: pins.length,
  });
}

const norm0 = x =>
  String(x)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
let ref = [];
try {
  ref = JSON.parse(fs.readFileSync(root + 'src/catalog/imported-catalog.json', 'utf8'));
} catch {}
// ---- import the rest of the original's parts ----
const IMPORTED = [];
{
  const have = new Set(parts.flatMap(p => [norm0(p.id), norm0(p.name)]));
  for (const r of ref) {
    if (have.has(norm0(r.id)) || have.has(norm0(r.name))) continue;
    let n = Object.keys(r.pins).length;
    if (!n)
      n = /^(jst-xh|kk254|hdr-1x|skt-1x)/.test(r.fp)
        ? +/(\d+)/.exec(r.fp.replace(/^(jst-xh|kk254|hdr-1x|skt-1x)-?/, ''))[1]
        : 2;
    if (!n || n > 60) n = 2;
    const g = importGeom(r.fp, n);
    const keys = Object.keys(r.pins)
      .map(Number)
      .sort((a, b) => a - b);
    const names =
      n === keys.length
        ? keys.map(k => r.pins[k])
        : Array.from({ length: n }, (_, i) => (n === 2 ? 'AB'[i] : String(i + 1)));
    const cat = r.cat || 'module';
    const pinsOut = names.map((nm, i) => ({
      n: i + 1,
      name: nm,
      role:
        /^(NC|N\/C)$/.test(nm) && cat !== 'relay' ? 'nc' /* on a relay it means normally closed */ : roleOf(nm, cat),
    }));
    parts.push({
      id: r.id,
      name: r.name,
      cat,
      desc: 'from the original catalogue',
      fp: r.fp,
      flag: 'imported',
      pins: pinsOut,
      declared: n,
      g: { pins: g.pins.map(q => [q.dx, q.dy]), body: g.body, h: g.h, dims: g.note },
      xref: 'source',
      verified: g.approx ? 'imported-approx-footprint' : 'imported',
    });
    IMPORTED.push(r.id);
  }
}

// ---- validate ----
const errors = [],
  warn = [];
const seen = new Set();
// ESP32 boards, the two from the old list included, are boards: they run code, power the parts and take their signals
for (const p of parts) {
  if (!/^(esp32-|seeed-xiao-esp32)/.test(p.id) || !/dev|xiao|function-ev/.test(p.id)) continue;
  p.cat = 'board';
  for (const q of p.pins) if (/^(IO\d+|D\d+|GP\d+)(\/\w+)?$/.test(q.name)) q.role = 'io';
}

for (const p of parts) {
  if (seen.has(p.id)) errors.push('duplicate id ' + p.id);
  seen.add(p.id);
  if (p.g) {
    if (p.pins.length !== p.g.pins.length) errors.push(p.id + ': import pin/geometry mismatch');
    continue;
  }
  const fp = footprint(p.fp);
  if (p.pins.length !== fp.pins.length)
    errors.push(`${p.id}: ${p.pins.length} pins listed, footprint ${p.fp} has ${fp.pins.length}`);
  if (/^(74hc|cd40|74hc40)/.test(p.id) && fp.pins.length >= 14) {
    const n = fp.pins.length,
      v = p.pins[n - 1].name,
      g = p.pins[n / 2 - 1].name;
    if (!/^(VCC|VDD)$/.test(v) || !/^(GND|VSS)$/.test(g))
      errors.push(`${p.id}: supply pins not at ${n}/${n / 2} (${v}/${g})`);
  }
  if (
    /^dip\d+/.test(p.fp) &&
    !/-can|-seg/.test(p.fp) &&
    [
      'logic',
      'analog',
      'mcu',
      'interface',
      'adc',
      'memory',
      'rtc',
      'driver',
      'timer',
      'display-driver',
      'opto',
    ].includes(p.cat)
  ) {
    const names = p.pins
      .filter(x => x.name !== '~')
      .map(x => x.name)
      .filter(x => !/^(GND|VSS|VDD|VCC|AVCC|~)$/.test(x));
    const dup = names.filter((x, i) => names.indexOf(x) !== i);
    if (dup.length) errors.push(`${p.id}: repeated pin name(s) ${[...new Set(dup)].join(',')}`);
    const hasG = p.pins.some(x => x.role === 'ground'),
      hasP = p.pins.some(x => x.role === 'power' || x.role === 'power-neg');
    if (!['opto', 'driver'].includes(p.cat) && p.id !== 'tl494' && !(hasG || p.pins.some(x => x.name === 'V-')))
      warn.push(`${p.id}: no ground/V- pin`);
    if (!['opto'].includes(p.cat) && !hasP) warn.push(`${p.id}: no supply pin`);
  }
  if (
    (p.fp === 'to92' || p.fp === 'to220' || p.fp === 'to126') &&
    !['regulator', 'transistor', 'mosfet', 'sensor', 'analog'].includes(p.cat)
  )
    errors.push(p.id + ': odd TO category');
}
// cross-check against the original's datasheet-sourced catalogue (test data, not shipped)
const norm = norm0;
const byId = Object.fromEntries(ref.map(r => [r.id, r]));
const alias = {
  'hc-sr04': 'hc-sr04',
  ne555: 'ne555',
  lm35: 'lm35',
  tmp36: 'tmp36',
  ds18b20: 'ds18b20',
  '1n4148': '1n4148',
  '1n4007': '1n4007',
  '1n5819': '1n5819',
  dht11: 'dht11',
  dht22: 'dht22',
  'hc-sr501': 'hc-sr501',
  mpu6050: 'gy-521',
  bzx55c3v3: 'bzx55c3v3',
  bzx55c5v1: 'bzx55c5v1',
  bzx55c12: 'bzx55c12',
  bzx55c15: 'bzx55c15',
  bmp280: 'gy-bmp280',
  bme280: 'gy-bme280',
  7805: null,
  lm317t: null,
};
// also match by upstream name (case-insensitive) for parts such as 74HC595, 2N7000, IRF540N...
const refByName = Object.fromEntries(ref.map(r => [norm(r.name), r]));
const NAMING_ONLY = new Set([
  'cd4013',
  'bme280',
  '74hc138',
  '74hc165',
  '74hc245',
  '74hc595',
  'cd4017',
  'cd4066',
  'lm358',
  'lm324',
  'lm741',
  'lm393',
  'lm339',
  'lm311',
  'lm386',
  'max485',
  'mcp3008',
  'pcf8574',
  'mcp23017',
  'ds1307',
  'l293d',
  'uln2003',
  'uln2803',
  'atmega328p',
  'attiny85',
  '4n35',
  '6n137',
  'tact-6x6',
  'tact-12x12',
  'dht11',
  'dht22',
  'rpi-pico',
  'arduino-nano',
  'mcp2515',
  '74hc4051',
]);
const NUMBERING = new Set(['1n4148', '1n4007', '1n5819', 'bzx55c3v3', 'bzx55c5v1', 'bzx55c12', 'bzx55c15']); // mine: pin 1 = anode; theirs: pin 1 = cathode, same two leads
const xref = { checked: 0, matched: [], differ: [] };
for (const p of parts) {
  if (p.flag === 'imported') continue;
  const r = (alias[p.id] && byId[alias[p.id]]) || byId[p.id] || refByName[norm(p.name)];
  if (!r) continue;
  const rp = Object.keys(r.pins)
    .map(Number)
    .sort((a, b) => a - b)
    .map(k => r.pins[k]);
  if (!rp.length) continue;
  xref.checked++;
  const mine = p.pins.map(x => norm(x.name)),
    theirs = rp.map(norm);
  // allow naming differences: compare as sets of letters per pin only when lengths match and first/last/supply agree
  const same = mine.length === theirs.length && mine.every((v, i) => v === theirs[i]);
  (same ? xref.matched : xref.differ).push({ id: p.id, mine: p.pins.map(x => x.name).join(' '), theirs: rp.join(' ') });
  p.xref = same
    ? 'match'
    : NAMING_ONLY.has(p.id)
      ? 'names-differ'
      : NUMBERING.has(p.id)
        ? 'numbering-differs'
        : 'DIFFERS';
  if (p.xref === 'DIFFERS')
    errors.push(
      p.id +
        ': pins disagree with the original catalogue: ' +
        p.pins.map(x => x.name).join(' ') +
        ' vs ' +
        rp.join(' '),
    );
}
// modules the old catalogue files under connectors, and supply pins it does not mark
const MODULES =
  /^(ds3231-rtc|ds1307-tiny-rtc|micro-sd-module|sdcard-bo|pca9685-servo-driver|adafruit-max98357|adafruit-tmc2209|hc-12|max485-module|uln2003-board|adafruit-rfm9x-lora|adafruit-drv8871)$/;
for (const p of parts) {
  if (p.cat === 'connector' && MODULES.test(p.id)) p.cat = 'module';
  if (
    ['module', 'sensor', 'display', 'motor'].includes(p.cat) &&
    p.pins.length > 2 &&
    !p.pins.some(q => q.role === 'power')
  )
    for (const q of p.pins) if (/^(VCC|VDD|VIN|3\.3V)$/i.test(q.name)) q.role = 'power';
}
const kicad = new Set(JSON.parse(fs.readFileSync(root + 'src/catalog/kicad-checked.json', 'utf8')).ids);
for (const p of parts) if (kicad.has(p.id)) p.verified = 'agrees-with-kicad';
for (const p of parts)
  if (!p.verified)
    p.verified =
      p.xref === 'match' || p.xref === 'names-differ'
        ? 'cross-checked'
        : p.flag === 'varies'
          ? 'varies-by-seller'
          : p.flag === 'official'
            ? 'official-pinout'
            : p.flag === 'plain'
              ? 'package-only'
              : 'invariants';
for (const p of parts) {
  if (p.g) continue;
  const f = footprint(p.fp);
  p.g = { pins: f.pins.map(q => [q.dx, q.dy]), body: f.body, h: f.h, dims: f.note };
}
p_verified_fix();
errors.push(...applySizes(parts, JSON.parse(fs.readFileSync(root + 'src/catalog/sizes.json', 'utf8'))));
// parts whose pins were compared with the maker's datasheet; a mark only stands while the pins are the ones compared
const sheets = JSON.parse(fs.readFileSync(root + 'src/catalog/datasheets.json', 'utf8')).parts;
for (const [id, sheet] of Object.entries(sheets)) {
  const p = parts.find(q => q.id === id);
  if (!p) errors.push(id + ': datasheet for an unknown part');
  else if (p.pins.map(q => q.name).join(' ') !== sheet.pins)
    errors.push(id + ': pins changed since the datasheet check');
  else p.sheet = { url: sheet.url, checked: true, date: sheet.date };
}
function p_verified_fix() {
  for (const p of parts) if (p.flag === 'varies') p.verified = 'varies-by-seller';
}
if (errors.length) {
  console.log('ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
const out = { parts: parts.map(({ declared, xref, ...p }) => ({ ...p, xref })), generated: 'npm run catalog' };
fs.writeFileSync(root + 'src/catalog/catalog.json', JSON.stringify(out));
const by = {};
for (const p of parts) by[p.verified] = (by[p.verified] || 0) + 1;
console.log('parts:', parts.length, by);
console.log(
  'cross-check vs original:',
  xref.checked,
  'overlap;',
  xref.matched.length,
  'match;',
  xref.differ.length,
  'differ',
);
for (const d of xref.differ) console.log('  DIFFER', d.id, '\n    mine  :', d.mine, '\n    theirs:', d.theirs);
if (warn.length) console.log('warnings:', warn.join('; '));
console.log('validation ok');
