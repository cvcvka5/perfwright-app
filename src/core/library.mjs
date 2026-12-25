// The Arduino functions and libraries a sketch can use in the simulator. compile.mjs reads the descriptions, arduino.mjs runs them.
// run(vm, a): a holds the values in order; for a method, a[0] is the object. cost is in clock cycles, close to what the real function takes.
import { ColourCanvas, DotCanvas, ILI9341, ST7735, ST7789 } from './gfx.mjs';
const f32 = Math.fround,
  F = (params, ret, run, cost) => ({ params, ret, run, cost });
// the colours these libraries name, five bits red, six green, five blue
const tftColours = (prefix, orange) =>
  Object.fromEntries(
    Object.entries({
      BLACK: 0,
      WHITE: 0xffff,
      RED: 0xf800,
      GREEN: 0x07e0,
      BLUE: 0x001f,
      CYAN: 0x07ff,
      MAGENTA: 0xf81f,
      YELLOW: 0xffe0,
      ORANGE: orange,
    }).map(([name, colour]) => [prefix + name, [colour, 'u16']]),
  );
export const CONSTANTS = {
  HIGH: [1, 'i16'],
  LOW: [0, 'i16'],
  INPUT: [0, 'i16'],
  OUTPUT: [1, 'i16'],
  INPUT_PULLUP: [2, 'i16'],
  LED_BUILTIN: [13, 'i16'],
  true: [1, 'b'],
  false: [0, 'b'],
  NULL: [0, 'i16'],
  nullptr: [0, 'i16'],
  CHANGE: [1, 'i16'],
  FALLING: [2, 'i16'],
  RISING: [3, 'i16'],
  LSBFIRST: [0, 'i16'],
  MSBFIRST: [1, 'i16'],
  DEC: [10, 'i16'],
  HEX: [16, 'i16'],
  OCT: [8, 'i16'],
  BIN: [2, 'i16'],
  PI: [f32(Math.PI), 'f'],
  HALF_PI: [f32(Math.PI / 2), 'f'],
  TWO_PI: [f32(Math.PI * 2), 'f'],
  M_PI: [f32(Math.PI), 'f'],
  DEG_TO_RAD: [f32(Math.PI / 180), 'f'],
  RAD_TO_DEG: [f32(180 / Math.PI), 'f'],
  SDA: [18, 'i16'],
  SCL: [19, 'i16'],
  SS: [10, 'i16'],
  MOSI: [11, 'i16'],
  MISO: [12, 'i16'],
  SCK: [13, 'i16'],
  NOT_AN_INTERRUPT: [-1, 'i16'],
  DEFAULT: [1, 'i16'],
  EXTERNAL: [0, 'i16'],
  INTERNAL: [3, 'i16'],
  INT_MAX: [32767, 'i16'],
  INT_MIN: [-32768, 'i16'],
  UINT_MAX: [65535, 'u16'],
  LONG_MAX: [2147483647, 'i32'],
  NAN: [NaN, 'f'],
  INFINITY: [Infinity, 'f'],
  RAND_MAX: [32767, 'i16'],
  SERIAL_8N1: [6, 'i16'],
  SPI_MODE0: [0, 'i16'],
  SPI_MODE1: [4, 'i16'],
  SPI_MODE2: [8, 'i16'],
  SPI_MODE3: [12, 'i16'],
  SPI_CLOCK_DIV4: [0, 'i16'],
  CONTINUOUS_HIGH_RES_MODE: [0x10, 'i16'],
  CONTINUOUS_HIGH_RES_MODE_2: [0x11, 'i16'],
  CONTINUOUS_LOW_RES_MODE: [0x13, 'i16'],
  ONE_TIME_HIGH_RES_MODE: [0x20, 'i16'],
  NEO_GRB: [0x52, 'i16'],
  NEO_RGB: [0x06, 'i16'],
  NEO_KHZ800: [0, 'i16'],
  NEO_KHZ400: [0x100, 'i16'],
  SSD1306_SWITCHCAPVCC: [2, 'i16'],
  SSD1306_EXTERNALVCC: [1, 'i16'],
  SSD1306_WHITE: [1, 'i16'],
  SSD1306_BLACK: [0, 'i16'],
  SSD1306_INVERSE: [2, 'i16'],
  SH110X_WHITE: [1, 'i16'],
  SH110X_BLACK: [0, 'i16'],
  SH110X_INVERSE: [2, 'i16'],
  ...tftColours('ST77XX_', 0xfc00),
  ...tftColours('ST7735_', 0xfc00),
  ...tftColours('ILI9341_', 0xfd20),
  ILI9341_NAVY: [0x000f, 'u16'],
  ILI9341_DARKGREEN: [0x03e0, 'u16'],
  ILI9341_DARKCYAN: [0x03ef, 'u16'],
  ILI9341_MAROON: [0x7800, 'u16'],
  ILI9341_PURPLE: [0x780f, 'u16'],
  ILI9341_OLIVE: [0x7be0, 'u16'],
  ILI9341_LIGHTGREY: [0xc618, 'u16'],
  ILI9341_DARKGREY: [0x7bef, 'u16'],
  ILI9341_GREENYELLOW: [0xafe5, 'u16'],
  ILI9341_PINK: [0xfc18, 'u16'],
  ILI9341_TFTWIDTH: [240, 'i16'],
  ILI9341_TFTHEIGHT: [320, 'i16'],
  INITR_GREENTAB: [0, 'i16'],
  INITR_REDTAB: [1, 'i16'],
  INITR_BLACKTAB: [2, 'i16'],
  WHITE: [1, 'i16'],
  BLACK: [0, 'i16'],
  INVERSE: [2, 'i16'],
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['A' + i, [14 + i, 'i16']])),
};

// ---- numbers as text, the way the Arduino core writes them ----
export function formatFloat(v, digits = 2) {
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return 'inf';
  if (Math.abs(v) > 4294967040) return 'ovf';
  let out = v < 0 ? '-' : '',
    x = f32(Math.abs(v)),
    round = 0.5;
  for (let i = 0; i < digits; i++) round = f32(round / 10);
  x = f32(x + round);
  const whole = Math.trunc(x);
  let rest = f32(x - whole);
  out += whole;
  if (digits > 0) out += '.';
  for (let i = 0; i < digits; i++) {
    rest = f32(rest * 10);
    const d = Math.trunc(rest);
    out += d;
    rest = f32(rest - d);
  }
  return out;
}
export function format(v, type, base) {
  if (type.c === 7) return formatFloat(v, base ?? 2);
  if (type.char && base == null) return String.fromCharCode(v & 255);
  if (!(base > 1)) base = 10;
  if (base === 10) return String(v);
  return (v < 0 ? v >>> 0 : v).toString(base).toUpperCase();
}
function sprintf(vm, fmt, args, kinds) {
  let k = 0;
  return fmt.replace(/%([-+ 0#]*)(\*|\d+)?(?:\.(\d+))?([lh]*)([a-zA-Z%])/g, (all, flags, width, prec, long, c) => {
    if (c === '%') return '%';
    if (width === '*') width = args[k++];
    const kind = kinds[k];
    let v = args[k++],
      s;
    if (v === undefined) return '';
    if (kind?.c === 7) {
      if ('di'.includes(c)) vm.hint('snprintf cannot print a float with %d. Use dtostrf() or String(value).');
      if (/[feg]/i.test(c)) {
        vm.hint('snprintf cannot print a float on an Arduino Nano, it writes a ?. Use dtostrf() or String(value).');
        return '?';
      }
    }
    if (!long && kind?.k === 'n' && (kind.c === 5 || kind.c === 6) && 'dux'.includes(c)) {
      vm.hint(`A long needs %l${c} in snprintf, not %${c}.`);
      v = c === 'd' ? (v << 16) >> 16 : v & 65535;
    }
    if (c === 'd' || c === 'i') s = String(Math.abs(v));
    else if (c === 'u') s = String(v < 0 ? (long ? v >>> 0 : v & 65535) : v);
    else if (c === 'x' || c === 'X') {
      s = (v < 0 ? (long ? v >>> 0 : v & 65535) : v).toString(16);
      if (c === 'X') s = s.toUpperCase();
    } else if (c === 'o') s = (v >>> 0).toString(8);
    else if (c === 'c') s = String.fromCharCode(v & 255);
    else if (c === 's') {
      s = vm.cstr(v);
      if (prec !== undefined) s = s.slice(0, prec);
    } else return all;
    const sign = 'di'.includes(c) ? (v < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') : '';
    if (prec !== undefined && 'diuxX'.includes(c)) s = s.padStart(+prec, '0');
    const w = +(width || 0);
    if (flags.includes('-')) return (sign + s).padEnd(w);
    return flags.includes('0') && c !== 's' ? sign + s.padStart(w - sign.length, '0') : (sign + s).padStart(w);
  });
}
const toInt = s => {
    const m = /^\s*([+-]?\d+)/.exec(s);
    return m ? +m[1] | 0 : 0;
  },
  toFloat = s => {
    const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s);
    return m ? f32(parseFloat(m[0])) : 0;
  };
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0),
  letters = re => F(['i16'], 'b', (_, [c]) => +re.test(String.fromCharCode(c & 255)), 12),
  math = (fn, n = 1) => F(Array(n).fill('f'), 'f', (_, a) => f32(fn(...a)), 1600);

export const FUNCTIONS = {
  pinMode: F(['u8', 'u8'], 'v', (vm, [p, m]) => vm.pinMode(p, m), 60),
  digitalWrite: F(['u8', 'u8'], 'v', (vm, [p, v]) => vm.digitalWrite(p, v), 60),
  digitalRead: F(['u8'], 'i16', (vm, [p]) => vm.digitalRead(p), 52),
  analogRead: F(['u8'], 'i16', (vm, [p]) => vm.analogRead(p), 1792),
  analogWrite: F(['u8', 'i16'], 'v', (vm, [p, v]) => vm.analogWrite(p, v), 110),
  analogReference: F(['u8'], 'v', () => {}),
  delay: F(['u32'], 'v', (vm, [ms]) => vm.hold({ at: vm.cycles + ms * 16000 })),
  delayMicroseconds: F(['u16'], 'v', (vm, [us]) => vm.hold({ at: vm.cycles + us * 16 }), 4),
  _delay_ms: F(['f'], 'v', (vm, [ms]) => vm.hold({ at: vm.cycles + ms * 16000 })),
  millis: F([], 'u32', vm => Math.floor(vm.cycles / 16000) >>> 0, 24),
  micros: F([], 'u32', vm => (Math.floor(vm.cycles / 64) * 4) >>> 0, 48),
  pulseIn: F(['u8', 'u8', 'u32?'], 'u32', (vm, [p, level, limit = 1e6]) => vm.pulseIn(p, level, limit)),
  tone: F(['u8', 'u16', 'u32?'], 'v', (vm, [p, hz, ms]) => vm.tone(p, hz, ms), 200),
  noTone: F(['u8'], 'v', (vm, [p]) => vm.noTone(p), 60),
  attachInterrupt: F(['u8', 'fn', 'i16'], 'v', (vm, [n, fn, mode]) => vm.attach(n, fn, mode)),
  detachInterrupt: F(['u8'], 'v', (vm, [n]) => vm.attach(n, 0)),
  digitalPinToInterrupt: F(['u8'], 'i16', (_, [p]) => (p === 2 ? 0 : p === 3 ? 1 : -1), 1),
  noInterrupts: F(
    [],
    'v',
    vm => {
      vm.masked = true;
    },
    1,
  ),
  interrupts: F(
    [],
    'v',
    vm => {
      vm.masked = false;
    },
    1,
  ),
  cli: F(
    [],
    'v',
    vm => {
      vm.masked = true;
    },
    1,
  ),
  sei: F(
    [],
    'v',
    vm => {
      vm.masked = false;
    },
    1,
  ),
  yield: F([], 'v', () => {}, 4),
  min: F(['A', 'A'], 'A', (_, [a, b]) => Math.min(a, b), 8),
  max: F(['A', 'A'], 'A', (_, [a, b]) => Math.max(a, b), 8),
  constrain: F(['A', 'A', 'A'], 'A', (_, [x, a, b]) => (x < a ? a : x > b ? b : x), 12),
  abs: F(['A'], 'A', (_, [a]) => Math.abs(a), 6),
  sq: F(['A'], 'A', (_, [a]) => a * a, 20),
  labs: F(['i32'], 'i32', (_, [a]) => Math.abs(a), 8),
  map: F(
    ['i32', 'i32', 'i32', 'i32', 'i32'],
    'i32',
    (vm, [x, a, b, c, d]) => {
      if (a === b) vm.stop('map() needs two different numbers for the input range.');
      return Math.trunc(Math.imul(x - a, d - c) / (b - a)) + c;
    },
    700,
  ),
  round: F(['f'], 'i32', (_, [x]) => Math.trunc(x >= 0 ? x + 0.5 : x - 0.5), 120),
  random: F(
    ['i32', 'i32?'],
    'i32',
    (vm, [a, b]) => {
      const [lo, hi] = b === undefined ? [0, a] : [a, b];
      return hi <= lo ? lo : lo + (vm.random() % (hi - lo));
    },
    900,
  ),
  randomSeed: F(['u32'], 'v', (vm, [s]) => {
    if (s) vm.seed = s & 0x7fffffff || 1;
  }),
  sqrt: math(Math.sqrt),
  pow: math(Math.pow, 2),
  sin: math(Math.sin),
  cos: math(Math.cos),
  tan: math(Math.tan),
  asin: math(Math.asin),
  acos: math(Math.acos),
  atan: math(Math.atan),
  atan2: math(Math.atan2, 2),
  exp: math(Math.exp),
  log: math(Math.log),
  log10: math(Math.log10),
  floor: math(Math.floor),
  ceil: math(Math.ceil),
  trunc: math(Math.trunc),
  fabs: math(Math.abs),
  fmod: math((a, b) => a % b, 2),
  radians: math(x => x * f32(Math.PI / 180)),
  degrees: math(x => x * f32(180 / Math.PI)),
  isnan: F(['f'], 'b', (_, [x]) => +Number.isNaN(x), 8),
  isinf: F(['f'], 'b', (_, [x]) => +(Math.abs(x) === Infinity), 8),
  bitRead: F(['u32', 'u8'], 'i16', (_, [x, n]) => (x >>> n) & 1, 10),
  bit: F(['u8'], 'u32', (_, [n]) => (1 << n) >>> 0, 8),
  highByte: F(['u16'], 'u8', (_, [x]) => x >> 8, 2),
  lowByte: F(['u16'], 'u8', (_, [x]) => x & 255, 2),
  word: F(['u8', 'u8'], 'u16', (_, [a, b]) => (a << 8) | b, 4),
  isDigit: letters(/\d/),
  isdigit: letters(/\d/),
  isAlpha: letters(/[a-z]/i),
  isalpha: letters(/[a-z]/i),
  isAlphaNumeric: letters(/[a-z\d]/i),
  isalnum: letters(/[a-z\d]/i),
  isSpace: letters(/\s/),
  isspace: letters(/\s/),
  isWhitespace: letters(/[ \t]/),
  isUpperCase: letters(/[A-Z]/),
  isLowerCase: letters(/[a-z]/),
  isPunct: letters(/[!-/:-@[-`{-~]/),
  isHexadecimalDigit: letters(/[\da-f]/i),
  isPrintable: letters(/[ -~]/),
  isAscii: F(['i16'], 'b', (_, [c]) => +(c >= 0 && c < 128), 4),
  isControl: letters(/[\0-\x1f\x7f]/),
  isGraph: letters(/[!-~]/),
  toUpperCase: F(['i16'], 'i16', (_, [c]) => (c >= 97 && c < 123 ? c - 32 : c), 8),
  toupper: F(['i16'], 'i16', (_, [c]) => (c >= 97 && c < 123 ? c - 32 : c), 8),
  toLowerCase: F(['i16'], 'i16', (_, [c]) => (c >= 65 && c < 91 ? c + 32 : c), 8),
  tolower: F(['i16'], 'i16', (_, [c]) => (c >= 65 && c < 91 ? c + 32 : c), 8),
  strlen: F(['z'], 'u16', (vm, [s]) => vm.cstr(s).length, 60),
  strcmp: F(['z', 'z'], 'i16', (vm, [a, b]) => order(vm.cstr(a), vm.cstr(b)), 80),
  strncmp: F(['z', 'z', 'u16'], 'i16', (vm, [a, b, n]) => order(vm.cstr(a).slice(0, n), vm.cstr(b).slice(0, n)), 80),
  strcasecmp: F(['z', 'z'], 'i16', (vm, [a, b]) => order(vm.cstr(a).toLowerCase(), vm.cstr(b).toLowerCase()), 80),
  strcpy: F(['z', 'z'], 'z', (vm, [d, s]) => vm.put(d, vm.cstr(s)), 100),
  strcat: F(
    ['z', 'z'],
    'z',
    (vm, [d, s]) => {
      vm.put(d + vm.cstr(d).length, vm.cstr(s));
      return d;
    },
    120,
  ),
  strncpy: F(
    ['z', 'z', 'u16'],
    'z',
    (vm, [d, s, n]) => {
      const t = vm.cstr(s);
      for (let i = 0; i < n; i++) vm.mem[d + i] = t.charCodeAt(i) || 0;
      return d;
    },
    120,
  ),
  strchr: F(
    ['z', 'i16'],
    'z',
    (vm, [s, c]) => {
      const i = vm.cstr(s).indexOf(String.fromCharCode(c));
      return i < 0 ? 0 : s + i;
    },
    60,
  ),
  strstr: F(
    ['z', 'z'],
    'z',
    (vm, [s, t]) => {
      const i = vm.cstr(s).indexOf(vm.cstr(t));
      return i < 0 ? 0 : s + i;
    },
    100,
  ),
  memset: F(
    ['p', 'i16', 'u16'],
    'p',
    (vm, [d, v, n]) => {
      vm.mem.fill(v, d, d + n);
      return d;
    },
    60,
  ),
  memcpy: F(
    ['p', 'p', 'u16'],
    'p',
    (vm, [d, s, n]) => {
      vm.mem.copyWithin(d, s, s + n);
      return d;
    },
    60,
  ),
  memmove: F(
    ['p', 'p', 'u16'],
    'p',
    (vm, [d, s, n]) => {
      vm.mem.copyWithin(d, s, s + n);
      return d;
    },
    60,
  ),
  atoi: F(['z'], 'i16', (vm, [s]) => toInt(vm.cstr(s)), 200),
  atol: F(['z'], 'i32', (vm, [s]) => toInt(vm.cstr(s)), 300),
  atof: F(['z'], 'f', (vm, [s]) => toFloat(vm.cstr(s)), 900),
  itoa: F(['i16', 'z', 'i16'], 'z', (vm, [v, d, b]) => vm.put(d, (b === 10 ? v : v & 65535).toString(b)), 400),
  utoa: F(['u16', 'z', 'i16'], 'z', (vm, [v, d, b]) => vm.put(d, v.toString(b)), 400),
  ltoa: F(['i32', 'z', 'i16'], 'z', (vm, [v, d, b]) => vm.put(d, (b === 10 ? v : v >>> 0).toString(b)), 800),
  ultoa: F(['u32', 'z', 'i16'], 'z', (vm, [v, d, b]) => vm.put(d, v.toString(b)), 800),
  dtostrf: F(
    ['f', 'i8', 'u8', 'z'],
    'z',
    (vm, [v, w, p, d]) => {
      const s = Number.isFinite(v) ? v.toFixed(p) : 'NAN';
      return vm.put(d, w < 0 ? s.padEnd(-w) : s.padStart(w));
    },
    1500,
  ),
  sprintf: {
    ...F(
      ['z', 'z'],
      'i16',
      (vm, [d, fmt, ...a], c) => {
        const s = sprintf(vm, vm.cstr(fmt), a, c.kinds);
        vm.put(d, s);
        return s.length;
      },
      2500,
    ),
    rest: true,
  },
  snprintf: {
    ...F(
      ['z', 'u16', 'z'],
      'i16',
      (vm, [d, n, fmt, ...a], c) => {
        const s = sprintf(vm, vm.cstr(fmt), a, c.kinds);
        if (n) vm.put(d, s.slice(0, n - 1));
        return s.length;
      },
      2500,
    ),
    rest: true,
  },
  pgm_read_byte: F(['p'], 'u8', (vm, [p]) => vm.mem[p], 3),
  pgm_read_byte_near: F(['p'], 'u8', (vm, [p]) => vm.mem[p], 3),
  pgm_read_word: F(['p'], 'u16', (vm, [p]) => vm.view.getUint16(p, true), 6),
  pgm_read_word_near: F(['p'], 'u16', (vm, [p]) => vm.view.getUint16(p, true), 6),
  pgm_read_dword: F(['p'], 'u32', (vm, [p]) => vm.view.getUint32(p, true), 12),
  pgm_read_float: F(['p'], 'f', (vm, [p]) => vm.view.getFloat32(p, true), 12),
};
// written in the sketch language itself, because other parts have to see every step on the pins
const each = 'for (uint8_t i = 0; i < 8; i++) {';
export const PRELUDE = {
  shiftOut: `void shiftOut(uint8_t data, uint8_t clock, uint8_t order, uint8_t v) { ${each} digitalWrite(data, order == LSBFIRST ? (v >> i) & 1 : (v >> (7 - i)) & 1); digitalWrite(clock, HIGH); digitalWrite(clock, LOW); } }`,
  shiftIn: `uint8_t shiftIn(uint8_t data, uint8_t clock, uint8_t order) { uint8_t v = 0; ${each} digitalWrite(clock, HIGH); if (digitalRead(data)) v |= order == LSBFIRST ? 1 << i : 1 << (7 - i); digitalWrite(clock, LOW); } return v; }`,
};
const BITS = {
  bitSet: ['', 'x |= 1UL << n;'],
  bitClear: ['', 'x &= ~(1UL << n);'],
  bitWrite: [', uint8_t v', 'if (v) x |= 1UL << n; else x &= ~(1UL << n);'],
  bitToggle: ['', 'x ^= 1UL << n;'],
};
for (const [name, [more, body]] of Object.entries(BITS))
  PRELUDE[name] = ['byte', 'int8_t', 'char', 'int', 'unsigned int', 'long', 'unsigned long']
    .map(t => `void ${name}(${t} &x, uint8_t n${more}) { ${body} }`)
    .join('\n');

// ---- libraries ----
const printer = write => ({
  print: F(['x', 'base?'], 'u16', (vm, [o, s]) => write(vm, o, s), 200),
  println: F(['x?', 'base?'], 'u16', (vm, [o, s = '']) => write(vm, o, s + '\r\n'), 240),
});
const serialOut = (vm, _, s) => vm.print(s),
  noop = () => {};
const bcd = n => (Math.floor(n / 10) << 4) | (n % 10),
  dec = b => (b >> 4) * 10 + (b & 15);
const ago = (y, m, d, h, i, s) => Date.UTC(y, m - 1, d, h, i, s),
  date = ms => ({ ms }),
  months = 'JanFebMarAprMayJunJulAugSepOctNovDec';
const scale = (colour, bright) =>
  [16, 8, 0].reduce((sum, shift) => sum | (Math.round((((colour >> shift) & 255) * bright) / 255) << shift), 0);
const i2c = (vm, ...transfer) => vm.talk(...transfer);
// the display behind a backpack, one half byte at a time
const lcd = (vm, o, b, rs) => {
  const p = n => (n << 4) | (o.light ? 8 : 0) | rs,
    out = [];
  for (const n of [b >> 4, b & 15]) out.push(p(n) | 4, p(n));
  if (o.begun) i2c(vm, o.address, out);
  else vm.hint('The display needs lcd.init() in setup().');
};
const LCD_ROW = [0, 64, 20, 84];
const XY = ['i16', 'i16'],
  NOT_BEGUN = 'The display needs display.begin(SSD1306_SWITCHCAPVCC, 0x3C) in setup().';
// what the displays have in common. ready(vm, canvas): whether it was started; done(vm, canvas, value) comes after drawing
const drawing = (ready, done = (_, __, value) => value) => {
  const draw = (params, run, cost = 2000) =>
      F(params, 'v', (vm, [o, ...a]) => ready(vm, o) && (run(o, ...a, vm), done(vm, o)), cost),
    write = (vm, o, s) => {
      if (!ready(vm, o)) return 0;
      vm.cycles += s.length * 5000;
      o.text(s);
      return done(vm, o, s.length);
    };
  return {
    setTextSize: F(['u8', 'u8?'], 'v', (_, [o, n]) => {
      o.size = Math.max(1, n);
    }),
    setTextColor: F(['u16', 'u16?'], 'v', (_, [o, c, b]) => {
      o.ink = c;
      o.back = b === undefined ? null : b;
    }),
    setCursor: F(XY, 'v', (_, [o, x, y]) => {
      o.x = x;
      o.y = y;
    }),
    setTextWrap: F(['b'], 'v', (_, [o, w]) => {
      o.wrap = !!w;
    }),
    getCursorX: F([], 'i16', (_, [o]) => o.x),
    getCursorY: F([], 'i16', (_, [o]) => o.y),
    width: F([], 'i16', (_, [o]) => o.w),
    height: F([], 'i16', (_, [o]) => o.h),
    cp437: F(['b?'], 'v', noop),
    drawPixel: draw([...XY, 'u16'], (o, x, y, c) => o.dot(x, y, c), 200),
    drawLine: draw([...XY, ...XY, 'u16'], (o, ...a) => o.line(...a.slice(0, 5))),
    drawFastHLine: draw([...XY, 'i16', 'u16'], (o, x, y, w, c) => o.box(x, y, w, 1, c)),
    drawFastVLine: draw([...XY, 'i16', 'u16'], (o, x, y, h, c) => o.box(x, y, 1, h, c)),
    fillScreen: draw(['u16'], (o, c) => o.box(0, 0, o.w, o.h, c), 4000),
    fillRect: draw([...XY, ...XY, 'u16'], (o, x, y, w, h, c) => o.box(x, y, w, h, c), 6000),
    drawRect: draw([...XY, ...XY, 'u16'], (o, x, y, w, h, c) => o.round(x, y, w, h, 0, c, false)),
    drawRoundRect: draw([...XY, ...XY, 'i16', 'u16'], (o, x, y, w, h, r, c) => o.round(x, y, w, h, r, c, false)),
    fillRoundRect: draw([...XY, ...XY, 'i16', 'u16'], (o, x, y, w, h, r, c) => o.round(x, y, w, h, r, c, true), 6000),
    drawCircle: draw([...XY, 'i16', 'u16'], (o, x, y, r, c) =>
      o.round(x - r, y - r, 2 * r + 1, 2 * r + 1, r, c, false),
    ),
    fillCircle: draw(
      [...XY, 'i16', 'u16'],
      (o, x, y, r, c) => o.round(x - r, y - r, 2 * r + 1, 2 * r + 1, r, c, true),
      6000,
    ),
    drawTriangle: draw(
      [...XY, ...XY, ...XY, 'u16'],
      (o, a, b, c, d, e, f, k) => {
        o.line(a, b, c, d, k);
        o.line(c, d, e, f, k);
        o.line(e, f, a, b, k);
      },
      6000,
    ),
    drawBitmap: draw(
      [...XY, 'p', ...XY, 'u16', 'u16?'],
      (o, x, y, p, w, h, c, bg, vm) => {
        const row = Math.floor((w + 7) / 8);
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++)
            if ((vm.mem[p + j * row + (i >> 3)] >> (7 - (i & 7))) & 1) o.dot(x + i, y + j, c);
            else if (bg !== undefined) o.dot(x + i, y + j, bg);
      },
      20000,
    ),
    ...printer(write),
    write: F(['w'], 'u16', (vm, [o, s]) => write(vm, o, s)),
  };
};
// ---- SPI ----
// Works through steps one at a time, so that the parts on the pins see each: [pin, level], milliseconds to wait, or a function
const play = (vm, steps, done) => {
  let i = 0,
    until = 0;
  const wait = {
    poll() {
      wait.step = 0; // nothing changes: the circuit may take a long step
      if (vm.cycles < until) return;
      while (typeof steps[i] === 'function') steps[i++]();
      if (i === steps.length) return done() ?? 0;
      const next = steps[i++];
      if (!Array.isArray(next)) until = vm.cycles + next * 16000;
      else {
        vm.digitalWrite(...next);
        wait.step = 8;
      }
    },
  };
  vm.hold(wait);
};
const bits = (byte, mosi, sck, read) =>
  [7, 6, 5, 4, 3, 2, 1, 0].flatMap(bit => [
    [mosi, (byte >> bit) & 1],
    [sck, 1],
    ...(read ? [() => read(bit)] : []),
    [sck, 0],
  ]);
// bytes at the SPI pins of a Nano; gives back the number that came in
const shift = (vm, bytes) => {
  if (vm.lane) {
    for (const device of vm.lane) device.feed(bytes);
    vm.cycles += 24 * bytes.length;
    return 0;
  }
  const before = vm.heard();
  let back = 0;
  play(
    vm,
    bytes.flatMap(byte => bits(byte, 11, 13, () => (back = back * 2 + vm.level[12]))),
    () => {
      if (bytes.length === 1) vm.follow(before);
      return back;
    },
  );
};
// ---- colour displays ----
// Sends the commands that start a display over the pins. The displays that heard all of them get the drawing directly:
// a full screen is more than a million changes of a pin, and the circuit would have to be solved for each.
const starts = (params, values) =>
  F(params, 'v', (vm, [o, ...a]) => {
    const { cs, dc, rst, sck = 13, mosi = 11 } = o.pins,
      screens = vm.listeners.filter(({ kind }) => kind === 'tft'),
      before = screens.map(({ device }) => device.taken),
      steps = [];
    const put = (byte, data) => {
      steps.push([dc, data]);
      steps.push(...bits(byte, mosi, sck));
    };
    for (const pin of [cs, dc, rst, sck, mosi]) if (pin >= 0) vm.pinMode(pin, 1);
    if (cs >= 0) steps.push([cs, 1]);
    if (rst >= 0) steps.push([rst, 1], 100, [rst, 0], 100, [rst, 1], 200);
    if (cs >= 0) steps.push([cs, 0]);
    let count = 0;
    for (const [command, data, ms] of o.chip.start) {
      put(command, 0);
      for (const byte of data) put(byte, 1);
      count += 1 + data.length;
      if (ms) steps.push(ms);
    }
    if (cs >= 0) steps.push([cs, 1]);
    play(vm, steps, () => {
      o.screens = screens.filter(({ device }, i) => device.started && device.taken - before[i] === count);
      if (!o.screens.length) vm.hint(vm.explainScreen({ cs, dc, rst, sck, mosi }));
      o.setUp(...values(...a));
      o.spent = 0;
    });
  });
const colourDisplay = (chip, methods) => {
  const ready = (vm, o) => !!o.screens || vm.hint(`The display needs ${chip.begin} in setup().`),
    done = (vm, o, value) => {
      vm.hold({ at: vm.cycles + o.spent, value });
      o.spent = 0;
    },
    command = (params, code) =>
      F(params, 'v', (vm, [o, ...a]) => {
        if (!ready(vm, o)) return;
        code(o, ...a);
        done(vm, o);
      });
  return {
    copy: true,
    make: {
      params: ['i16', 'i16', 'i16?', 'i16?', 'i16?', 'i16?'],
      // with four pins or more the third and fourth are data and clock
      run: (_, [cs, dc, a = -1, sck, rst = -1]) =>
        new ColourCanvas(chip, sck === undefined ? { cs, dc, rst: a } : { cs, dc, rst, mosi: a, sck }),
    },
    methods: {
      ...drawing(ready, done),
      ...methods,
      setRotation: command(['u8'], (o, turn) => o.rotate(turn)),
      invertDisplay: command(['b'], (o, on) => o.send(on ? 0x21 : 0x20)),
      enableDisplay: command(['b'], (o, on) => o.send(on ? 0x29 : 0x28)),
      enableSleep: command(['b'], (o, on) => o.send(on ? 0x10 : 0x11)),
      setSPISpeed: F(['u32'], 'v', noop),
      startWrite: F([], 'v', noop),
      endWrite: F([], 'v', noop),
      getRotation: F([], 'u8', (_, [o]) => o.turn),
      color565: F(['u8', 'u8', 'u8'], 'u16', (_, [, r, g, b]) => ((r & 248) << 8) | ((g & 252) << 3) | (b >> 3)),
      drawRGBBitmap: F([...XY, 'p', ...XY], 'v', (vm, [o, x, y, p, w, h]) => {
        if (!ready(vm, o)) return;
        o.box(
          x,
          y,
          w,
          h,
          Array.from({ length: w * h }, (_, i) => vm.view.getUint16(p + 2 * i, true)),
        );
        done(vm, o);
      }),
    },
  };
};
const clock = {
  begin: F(['_?'], 'b', vm => +!!i2c(vm, 0x68)),
  now: F([], 'DateTime', vm => {
    const r = i2c(vm, 0x68, [0], 7);
    return r
      ? date(ago(2000 + dec(r[6]), dec(r[5] & 31), dec(r[4]), dec(r[2] & 63), dec(r[1]), dec(r[0] & 127)))
      : date(ago(2000, 1, 1, 0, 0, 0));
  }),
  adjust: F(['o'], 'v', (vm, [, t]) => {
    const d = new Date(t.ms);
    i2c(vm, 0x68, [
      0,
      bcd(d.getUTCSeconds()),
      bcd(d.getUTCMinutes()),
      bcd(d.getUTCHours()),
      d.getUTCDay() + 1,
      bcd(d.getUTCDate()),
      bcd(d.getUTCMonth() + 1),
      bcd(d.getUTCFullYear() - 2000),
    ]);
  }),
};
const part = fn => F([], 'u8', (_, [o]) => fn(new Date(o.ms)), 8),
  two = n => String(n).padStart(2, '0');
const str = (params, ret, run) => F(params, ret, (vm, [s, ...a]) => run(s, ...a, vm), 80),
  change = (params, run) => ({ ...str(params, 's', run), mut: true });
const readText = (vm, stop) => {
  const from = vm.cycles;
  let s = '',
    last = from;
  return vm.hold({
    poll: () => {
      while (vm.inbox.length) {
        const c = vm.inbox.shift();
        if (c === stop) return s;
        s += String.fromCharCode(c);
        last = vm.cycles;
      }
      return vm.cycles - last >= vm.patience * 16000 ? s : undefined;
    },
  });
};
const readNumber = (vm, re, make) => {
  let s = '',
    last = vm.cycles;
  return vm.hold({
    poll: () => {
      while (vm.inbox.length) {
        const c = String.fromCharCode(vm.inbox[0]);
        if (re.test(c)) {
          s += c;
          vm.inbox.shift();
          last = vm.cycles;
        } else if (s) return make(s);
        else {
          vm.inbox.shift();
          last = vm.cycles;
        }
      }
      return vm.cycles - last >= vm.patience * 16000 ? make(s) : undefined;
    },
  });
};

export const CLASSES = {
  String: {
    methods: {
      length: str([], 'u16', s => s.length),
      charAt: str(['u16'], 'c', (s, i) => (s.charCodeAt(i) << 24) >> 24 || 0),
      indexOf: str(['t', 'u16?'], 'i16', (s, t, from) => s.indexOf(t, from)),
      lastIndexOf: str(['t', 'u16?'], 'i16', (s, t, from) => s.lastIndexOf(t, from ?? Infinity)),
      substring: str(['u16', 'u16?'], 's', (s, a, b = s.length) => s.slice(Math.min(a, b), Math.max(a, b))),
      startsWith: str(['t', 'u16?'], 'b', (s, t, at = 0) => +s.startsWith(t, at)),
      endsWith: str(['t'], 'b', (s, t) => +s.endsWith(t)),
      equals: str(['t'], 'b', (s, t) => +(s === t)),
      equalsIgnoreCase: str(['t'], 'b', (s, t) => +(s.toLowerCase() === t.toLowerCase())),
      compareTo: str(['t'], 'i16', (s, t) => order(s, t)),
      toInt: str([], 'i32', toInt),
      toFloat: str([], 'f', toFloat),
      c_str: str([], 'z', (s, vm) => vm.lend(s)),
      isEmpty: str([], 'b', s => +!s),
      trim: change([], s => s.replace(/^[\s]+|[\s]+$/g, '')),
      toUpperCase: change([], s => s.replace(/[a-z]+/g, x => x.toUpperCase())),
      toLowerCase: change([], s => s.replace(/[A-Z]+/g, x => x.toLowerCase())),
      replace: change(['t', 't'], (s, a, b) => (a ? s.split(a).join(b) : s)),
      remove: change(['u16', 'u16?'], (s, i, n = s.length) => s.slice(0, i) + s.slice(i + n)),
      concat: change(['x', 'base?'], (s, t) => s + t),
      setCharAt: change(['u16', 'i8'], (s, i, c) =>
        i < s.length ? s.slice(0, i) + String.fromCharCode(c & 255) + s.slice(i + 1) : s,
      ),
      reserve: str(['u16'], 'v', noop),
      toCharArray: str(['z', 'u16'], 'v', (s, d, n, vm) => {
        if (n) vm.put(d, s.slice(0, n - 1));
      }),
    },
  },
  Hardware: {
    methods: {
      begin: F(['u32', 'u8?'], 'v', (vm, [, baud]) => {
        vm.baud = baud || 9600;
      }),
      end: F([], 'v', noop),
      ...printer(serialOut),
      write: F(['w', 'u16?'], 'u16', (vm, [, s, n]) => vm.print(n === undefined ? s : s.slice(0, n))),
      available: F([], 'i16', vm => Math.min(63, vm.inbox.length), 20),
      availableForWrite: F([], 'i16', () => 63),
      read: F([], 'i16', vm => vm.inbox.shift() ?? -1, 24),
      peek: F([], 'i16', vm => vm.inbox[0] ?? -1, 20),
      flush: F([], 'v', vm => vm.hold({ at: vm.sent })),
      setTimeout: F(['u32'], 'v', (vm, [, ms]) => {
        vm.patience = ms;
      }),
      readString: F([], 's', vm => readText(vm, -1)),
      readStringUntil: F(['c'], 's', (vm, [, c]) => readText(vm, c & 255)),
      parseInt: F([], 'i32', vm => readNumber(vm, /[-\d]/, toInt)),
      parseFloat: F([], 'f', vm => readNumber(vm, /[-.\d]/, toFloat)),
    },
  },
  Wire: {
    methods: {
      // with an address the board is a device that another board talks to
      begin: F(['u8?'], 'v', (vm, [, address]) => {
        vm.wireAddress = address ?? null;
      }),
      onReceive: F(['fn'], 'v', (vm, [, fn]) => {
        vm.onWire.receive = vm.p.funcs[fn - 1];
      }),
      onRequest: F(['fn'], 'v', (vm, [, fn]) => {
        vm.onWire.request = vm.p.funcs[fn - 1];
      }),
      setClock: F(['u32'], 'v', noop),
      end: F([], 'v', noop),
      beginTransmission: F(['u8'], 'v', (vm, [, a]) => {
        vm.wire = { to: a, out: [], back: [] };
      }),
      write: F(['_', 'u16?'], 'u16', (vm, [, v, n]) => {
        if (n === undefined) {
          vm.wire.out.push(v & 255);
          return 1;
        }
        for (let i = 0; i < n; i++) vm.wire.out.push(vm.mem[v + i]);
        return n;
      }),
      endTransmission: F(['b?'], 'u8', vm => (i2c(vm, vm.wire.to, vm.wire.out) ? 0 : 2)),
      requestFrom: F(['u8', 'u8', 'b?'], 'u8', (vm, [, a, n]) => {
        const board = vm.peer(a);
        if (!board) {
          vm.wire.back = i2c(vm, a, [], n) || [];
          return vm.wire.back.length;
        }
        // the other board has to run its onRequest before there is anything to read
        const asked = { kind: 'request' },
          until = vm.cycles + 1600000;
        board.wireQueue.push(asked);
        vm.hold({
          step: 160,
          poll() {
            if (!asked.done && vm.cycles < until) return;
            vm.wire.back = (asked.reply ?? []).slice(0, n);
            return vm.wire.back.length;
          },
        });
        return 0;
      }),
      available: F([], 'i16', vm => vm.wire.back.length),
      read: F([], 'i16', vm => vm.wire.back.shift() ?? -1),
    },
  },
  Spi: {
    methods: {
      begin: F([], 'v', vm => {
        vm.pinMode(13, 1);
        vm.pinMode(11, 1);
      }),
      end: F([], 'v', noop),
      transfer: F(['u8'], 'u8', (vm, [, byte]) => shift(vm, [byte])),
      transfer16: F(['u16'], 'u16', (vm, [, word]) => shift(vm, [word >> 8, word & 255])),
      beginTransaction: F(['_'], 'v', noop),
      endTransaction: F([], 'v', noop),
      setBitOrder: F(['u8'], 'v', noop),
      setDataMode: F(['u8'], 'v', noop),
      setClockDivider: F(['u8'], 'v', noop),
    },
  },
  Eeprom: {
    methods: {
      read: F(['i16'], 'u8', (vm, [, i]) => vm.eeprom[i & 1023]),
      write: F(['i16', 'u8'], 'v', (vm, [, i, v]) => {
        vm.eeprom[i & 1023] = v;
        vm.hold({ at: vm.cycles + 3.4 * 16000 });
      }),
      update: F(['i16', 'u8'], 'v', (vm, [, i, v]) => {
        vm.eeprom[i & 1023] = v;
      }),
      length: F([], 'u16', () => 1024),
      put: F(['i16', '&'], 'v', (vm, [, i, at, n]) => {
        let slow = 0;
        for (let k = 0; k < n; k++) {
          if (vm.eeprom[(i + k) & 1023] !== vm.mem[at + k]) slow++;
          vm.eeprom[(i + k) & 1023] = vm.mem[at + k];
        }
        vm.hold({ at: vm.cycles + slow * 3.4 * 16000 });
      }),
      get: F(['i16', '&'], 'v', (vm, [, i, at, n]) => {
        for (let k = 0; k < n; k++) vm.mem[at + k] = vm.eeprom[(i + k) & 1023];
      }),
    },
  },
  Servo: {
    make: { params: [], run: () => ({ us: 1500, pin: -1 }) },
    methods: {
      attach: F(['u8', 'i16?', 'i16?'], 'u8', (vm, [o, p, lo = 544, hi = 2400]) => {
        Object.assign(o, { pin: p, lo, hi });
        vm.pinMode(p, 1);
        vm.servo(o);
        return 1;
      }),
      write: F(['i16'], 'v', (vm, [o, v]) => {
        o.us = v < 200 ? (o.lo ?? 544) + (Math.max(0, Math.min(180, v)) / 180) * ((o.hi ?? 2400) - (o.lo ?? 544)) : v;
        o.angle = v;
        if (o.pin < 0) vm.hint('The servo needs attach(pin) before it moves.');
      }),
      writeMicroseconds: F(['i16'], 'v', (_, [o, v]) => {
        o.us = v;
      }),
      read: F([], 'i16', (_, [o]) => Math.round(((o.us - (o.lo ?? 544)) / ((o.hi ?? 2400) - (o.lo ?? 544))) * 180)),
      attached: F([], 'b', (_, [o]) => +(o.pin >= 0)),
      detach: F([], 'v', (vm, [o]) => {
        vm.wave(o.pin, null);
        o.pin = -1;
      }),
    },
  },
  LiquidCrystal_I2C: {
    make: { params: ['u8', 'u8', 'u8'], run: (_, [address, cols, rows]) => ({ address, cols, rows, light: false }) },
    methods: (() => {
      const start = F(['u8?', 'u8?'], 'v', (vm, [o]) => {
          o.begun = true;
          i2c(vm, o.address, [0x34, 0x30, 0x34, 0x30, 0x34, 0x30, 0x24, 0x20]);
          for (const c of [0x28, 0x0c, 0x06, 0x01]) lcd(vm, o, c, 0);
        }),
        c = (code, cost) => F([], 'v', (vm, [o]) => lcd(vm, o, code, 0), cost),
        light = on =>
          F([], 'v', (vm, [o]) => {
            o.light = on;
            i2c(vm, o.address, [on ? 8 : 0]);
          }),
        write = (vm, o, s) => {
          for (const ch of s) lcd(vm, o, ch.charCodeAt(0), 1);
          return s.length;
        };
      return {
        init: start,
        begin: start,
        clear: c(1, 32000),
        home: c(2, 32000),
        display: c(0x0c),
        noDisplay: c(0x08),
        cursor: c(0x0e),
        noCursor: c(0x0c),
        blink: c(0x0d),
        noBlink: c(0x0c),
        scrollDisplayLeft: c(0x18),
        scrollDisplayRight: c(0x1c),
        backlight: light(true),
        noBacklight: light(false),
        setCursor: F(['u8', 'u8'], 'v', (vm, [o, x, y]) => lcd(vm, o, 0x80 | (LCD_ROW[y & 3] + x), 0)),
        createChar: F(['u8', 'p'], 'v', (vm, [o, n, p]) => {
          lcd(vm, o, 0x40 | ((n & 7) << 3), 0);
          for (let i = 0; i < 8; i++) lcd(vm, o, vm.mem[p + i], 1);
          lcd(vm, o, 0x80, 0);
        }),
        ...printer(write),
        print: F(['x', 'base?'], 'u16', (vm, [o, s]) => write(vm, o, s)),
        write: F(['w'], 'u16', (vm, [o, s]) => write(vm, o, s)),
      };
    })(),
  },
  Adafruit_SSD1306: {
    make: {
      params: ['i16', 'i16', '_?', 'i16?'],
      run: (_, [w, h]) => new DotCanvas(Math.max(1, Math.min(128, w)), Math.max(1, Math.min(64, h))),
    },
    methods: {
      begin: F(['i16?', 'u8?'], 'b', (vm, [o, , a = 0x3c]) => {
        if (vm.free() < (o.w * o.h) / 8) {
          vm.hint(
            `The display needs ${(o.w * o.h) / 8} bytes of memory, but only ${Math.max(0, vm.free())} are free. Use fewer or smaller variables.`,
          );
          return 0;
        }
        o.address = a;
        i2c(vm, a, [
          0,
          0xae,
          0x20,
          0x00,
          0x8d,
          0x14,
          0xa1,
          0xc8,
          0xda,
          o.h === 64 ? 0x12 : 0x02,
          0xa8,
          o.h - 1,
          0xa4,
          0xa6,
          0xaf,
        ]);
        return 1;
      }),
      display: F([], 'v', (vm, [o]) => {
        if (!o.address) return vm.hint(NOT_BEGUN);
        const out = [0x40];
        for (let p = 0; p < o.h / 8; p++)
          for (let x = 0; x < o.w; x++) {
            let b = 0;
            for (let j = 0; j < 8; j++) b |= o.bits[(p * 8 + j) * o.w + x] << j;
            out.push(b);
          }
        const at = vm.cycles;
        i2c(vm, o.address, [0, 0x21, 0, 127, 0x22, 0, 7]);
        i2c(vm, o.address, out);
        vm.cycles = at + 26 * 16000;
      }),
      clearDisplay: F(
        [],
        'v',
        (_, [o]) => {
          o.bits.fill(0);
        },
        4000,
      ),
      setRotation: F(['u8'], 'v', (vm, [, r]) => {
        if (r) vm.hint('setRotation() has no effect in the simulator.');
      }),
      invertDisplay: F(['b'], 'v', (vm, [o, v]) => {
        i2c(vm, o.address, [0, v ? 0xa7 : 0xa6]);
      }),
      dim: F(['b'], 'v', noop),
      ...drawing((vm, o) => o.address || vm.hint(NOT_BEGUN)),
    },
  },
  Adafruit_ST7735: colourDisplay(ST7735, {
    initR: starts(['u8?'], tab => [tab ?? 0]),
  }),
  Adafruit_ST7789: colourDisplay(ST7789, {
    init: starts(['u16', 'u16', 'u8?'], (w, h) => [w, h]),
  }),
  Adafruit_ILI9341: colourDisplay(ILI9341, {
    begin: starts(['u32?'], () => []),
  }),
  DateTime: {
    copy: true,
    make: {
      params: ['_?', '_?', 'u8?', 'u8?', 'u8?', 'u8?'],
      run: (vm, [y, m, d, h = 0, i = 0, s = 0]) => {
        if (y === undefined) return date(ago(2000, 1, 1, 0, 0, 0));
        if (d !== undefined) return date(ago(y < 100 ? y + 2000 : y, m, d, h, i, s));
        if (m === undefined) return date(y * 1000);
        const a = vm.cstr(y),
          t = vm.cstr(m).split(':').map(Number);
        return date(ago(+a.slice(7), months.indexOf(a.slice(0, 3)) / 3 + 1, +a.slice(4, 6), ...t));
      },
    },
    methods: {
      year: F([], 'u16', (_, [o]) => new Date(o.ms).getUTCFullYear()),
      month: part(d => d.getUTCMonth() + 1),
      day: part(d => d.getUTCDate()),
      hour: part(d => d.getUTCHours()),
      minute: part(d => d.getUTCMinutes()),
      second: part(d => d.getUTCSeconds()),
      dayOfTheWeek: part(d => d.getUTCDay()),
      twelveHour: part(d => d.getUTCHours() % 12 || 12),
      isPM: part(d => +(d.getUTCHours() > 11)),
      unixtime: F([], 'u32', (_, [o]) => Math.floor(o.ms / 1000)),
      timestamp: F([], 's', (_, [o]) => {
        const d = new Date(o.ms);
        return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}T${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
      }),
    },
  },
  RTC_DS3231: { make: { params: [], run: () => ({}) }, methods: { ...clock, lostPower: F([], 'b', () => 0) } },
  RTC_DS1307: {
    make: { params: [], run: () => ({}) },
    methods: { ...clock, isrunning: F([], 'b', vm => +!!i2c(vm, 0x68)) },
  },
  Adafruit_NeoPixel: {
    make: {
      params: ['u16', 'i16', 'u16?'],
      run: (_, [count, pin]) => ({ pin, colours: Array(Math.min(500, count)).fill(0), bright: 255 }),
    },
    methods: (() => {
      const set = (o, i, colour) => {
        if (i < o.colours.length) o.colours[i] = colour & 0xffffff;
      };
      const mix = (r, g, b) => (((r & 255) << 16) | ((g & 255) << 8) | (b & 255)) >>> 0;
      return {
        begin: F([], 'v', noop),
        show: F([], 'v', (vm, [o]) =>
          vm.lights(
            o.pin,
            o.colours.map(colour => scale(colour, o.bright)),
          ),
        ),
        clear: F([], 'v', (_, [o]) => o.colours.fill(0)),
        setBrightness: F(['u8'], 'v', (_, [o, bright]) => (o.bright = bright)),
        getBrightness: F([], 'u8', (_, [o]) => o.bright),
        numPixels: F([], 'u16', (_, [o]) => o.colours.length),
        setPin: F(['i16'], 'v', (_, [o, pin]) => (o.pin = pin)),
        setPixelColor: F(['u16', 'u32', 'u8?', 'u8?', 'u8?'], 'v', (_, [o, i, r, g, b]) =>
          set(o, i, b === undefined ? r : mix(r, g, b)),
        ),
        getPixelColor: F(['u16'], 'u32', (_, [o, i]) => o.colours[i] || 0),
        fill: F(['u32?', 'u16?', 'u16?'], 'v', (_, [o, colour = 0, first = 0, count = 0]) => {
          for (let i = first; i < (count ? first + count : o.colours.length); i++) set(o, i, colour);
        }),
        Color: F(['u8', 'u8', 'u8', 'u8?'], 'u32', (_, [, r, g, b]) => mix(r, g, b)),
        ColorHSV: F(['u16', 'u8?', 'u8?'], 'u32', (_, [, hue, s = 255, v = 255]) => {
          const part = n => {
            const k = (n + (hue / 65536) * 6) % 6;
            return Math.round(v * (1 - (s / 255) * Math.max(0, Math.min(k, 4 - k, 1))));
          };
          return mix(part(5), part(3), part(1));
        }),
        gamma32: F(['u32'], 'u32', (_, [, colour]) => {
          const bend = shift => Math.round(((colour >> shift) & 255) ** 2.6 / 255 ** 1.6) << shift;
          return (bend(16) | bend(8) | bend(0)) >>> 0;
        }),
      };
    })(),
  },
  BH1750: {
    make: { params: ['u8?'], run: (_, [address = 0x23]) => ({ address }) },
    methods: {
      begin: F(['u8?', 'u8?', '_?'], 'b', (vm, [o, mode = 0x10, address]) => {
        if (address !== undefined) o.address = address;
        return +!!i2c(vm, o.address, [mode]);
      }),
      readLightLevel: F([], 'f', (vm, [o]) => {
        const r = i2c(vm, o.address, [], 2);
        return r ? f32(((r[0] << 8) | r[1]) / 1.2) : -1;
      }),
      measurementReady: F(['b?'], 'b', () => 1),
    },
  },
};
// The SH1106 of the 1.3 inch screens: the same drawing, but it is filled one page at a time, from its third column.
const sh1106 = CLASSES.Adafruit_SSD1306.methods;
CLASSES.Adafruit_SH1106G = {
  make: CLASSES.Adafruit_SSD1306.make,
  methods: {
    ...sh1106,
    begin: F(['u8?', 'b?'], 'b', (vm, [o, a = 0x3c]) => {
      o.address = a;
      i2c(vm, a, [0, 0xae, 0xa1, 0xc8, 0xaf]);
      return 1;
    }),
    display: F([], 'v', (vm, [o]) => {
      if (!o.address) return vm.hint('The display needs display.begin(0x3C) in setup().');
      const at = vm.cycles;
      for (let p = 0; p < o.h / 8; p++) {
        const out = [0x40];
        for (let x = 0; x < o.w; x++) {
          let b = 0;
          for (let j = 0; j < 8; j++) b |= o.bits[(p * 8 + j) * o.w + x] << j;
          out.push(b);
        }
        i2c(vm, o.address, [0, 0xb0 + p, 0x02, 0x10]);
        i2c(vm, o.address, out);
      }
      vm.cycles = at + 26 * 16000;
    }),
  },
};
export const INSTANCES = {
  Serial: { cls: 'Hardware' },
  Wire: { cls: 'Wire', need: 'Wire.h' },
  SPI: { cls: 'Spi', need: 'SPI.h' },
  EEPROM: { cls: 'Eeprom', need: 'EEPROM.h' },
};
