// Part illustrations: one top-down drawing per part, used by the board, the library tiles, the preview and the ghost.
// Original artwork drawn from the footprint geometry; no manufacturer logos.
const n2 = v => Math.round(v * 100) / 100;
const R = (x, y, w, h, fill, rx = 0, extra = '') =>
  `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" rx="${n2(rx)}" fill="${fill}" ${extra}/>`;
const C = (x, y, r, fill, extra = '') => `<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}" fill="${fill}" ${extra}/>`;
const L = (x1, y1, x2, y2, stroke, w, extra = '') =>
  `<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}" stroke="${stroke}" stroke-width="${n2(w)}" stroke-linecap="round" ${extra}/>`;
const P = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const T = (x, y, s, size, fill, extra = '') =>
  `<text x="${n2(x)}" y="${n2(y)}" font-size="${n2(size)}" fill="${fill}" text-anchor="middle" dominant-baseline="central" font-family="Plex Mono, monospace" font-weight="500" ${extra}>${String(s).replace(/[<>&]/g, '')}</text>`;
import { UNIT, PITCH, bodyRect, partDef, pinHoles } from './doc.mjs';
export const METAL = '#c9d0d8',
  EPOXY = '#23272e';
const EDGE = 'stroke="#000" stroke-opacity=".45" stroke-width="1"';
// text that always fits along the long side of a box
const label = (cx, cy, w, h, s, fill = '#e8edf3') => {
  const vert = h > w * 1.25,
    long = Math.max(w, h),
    short = Math.min(w, h);
  const size = Math.min(short * 0.5, long / (String(s).length * 0.66), 13);
  return size < 3.2 ? '' : T(cx, cy, s, size, fill, vert ? `transform="rotate(90 ${n2(cx)} ${n2(cy)})"` : '');
};

// reads "4.7k" and the "4k7" form
export function ohms(v) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*([kKMR]?)(\d*)/.exec(v || '');
  return m
    ? parseFloat(m[1].replace(',', '.') + (m[3] && !/[.,]/.test(m[1]) ? '.' + m[3] : '')) *
        ({ k: 1e3, K: 1e3, M: 1e6 }[m[2]] || 1)
    : null;
}
const BAND = [
  '#111',
  '#7a4a1e',
  '#d8342c',
  '#f08a1d',
  '#f2d22e',
  '#2e9e4f',
  '#2b62c9',
  '#8a4cc2',
  '#8b8f96',
  '#f4f4f4',
];
export function bands(value) {
  const o = ohms(value) ?? 1000;
  if (o < 1) return ['#111', '#111', '#111'];
  let e = Math.floor(Math.log10(o)) - 1,
    m = Math.round(o / 10 ** e);
  if (m >= 100) {
    m = Math.round(m / 10);
    e++;
  }
  return [BAND[Math.floor(m / 10)], BAND[m % 10], e < 0 ? '#c9a23c' : BAND[e]];
}

const NAMES = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
// digit, digit, multiplier; empty when four bands cannot show the value exactly
export function bandNames(value) {
  const o = ohms(value);
  if (!o || o < 1) return '';
  let e = Math.floor(Math.log10(o)) - 1,
    m = Math.round(o / 10 ** e);
  if (m >= 100) {
    m /= 10;
    e++;
  }
  if (Math.abs(m * 10 ** e - o) > o * 1e-6 || e > 9) return '';
  return [NAMES[Math.floor(m / 10)], NAMES[m % 10], e < 0 ? 'gold' : NAMES[e]].join(' ');
}

export function kindOf(d) {
  const id = d.id,
    fp = d.fp;
  if (/^res-array/.test(id)) return 'resnet';
  if (/^res-/.test(id)) return 'resistor';
  if (/^(pot|rv09|bourns-3296)/.test(id)) return 'pot';
  if (/^bourns-78f|^ind-/.test(id)) return 'inductor';
  if (/ferrite/.test(id)) return 'ferrite';
  if (/^cap-elec|^supercap/.test(id)) return 'elcap';
  if (/^cap-film/.test(id)) return 'film';
  if (/^cap-tant/.test(id)) return 'tant';
  if (/^(cap-|varistor|ptc|thermistor|ntc)/.test(id)) return 'disc';
  if (/ldr|gl5528/.test(id)) return 'ldr';
  if (/^crystal|resonator|^osc/.test(id)) return 'crystal';
  if (/fuse/.test(id)) return 'fuse';
  if (d.cat === 'led' && d.pins.length >= 2 && /^led|rgb-led/.test(id)) return 'led';
  if (/^(photodiode|phototransistor)/.test(id)) return 'led';
  if (/sevenseg|^sa56|^sc56|^ca56|^cc56/.test(id)) return 'sevenseg';
  if (/lcd|oled|ssd1306|sh1106|st77|ili9341|nokia|tft/.test(id)) return 'screen';
  if (/max7219-matrix/.test(id)) return 'matrix';
  if (/tm1637-display/.test(id)) return 'sevenseg';
  if (/^dipsw/.test(id)) return 'dipsw';
  if (/^skt-dip|soic-adapter/.test(id)) return /soic/.test(id) ? 'adapter' : 'socket';
  if (/^dip\d+/.test(fp) || /^dip-\d+/.test(fp)) return 'ic';
  if (/^to220/.test(fp)) return 'to220';
  if (/^to92/.test(fp)) return 'to92';
  if (/^to126/.test(fp)) return 'to126';
  if (/^relay/.test(fp)) return 'relay';
  if (d.cat === 'diode') return 'diode';
  if (/terminal/.test(id) || /screw-terminal|^term/.test(fp)) return 'terminal';
  if (/battery|coin-holder/.test(id)) return 'battery';
  if (/^tact/.test(fp)) return 'tact';
  if (/buzzer|speaker|piezo/.test(id)) return 'buzzer';
  if (/hc-sr04/.test(id)) return 'sonar';
  if (/sr501|pir/.test(id)) return 'pir';
  if (/servo|motor|stepper|fan/.test(id) && d.cat === 'motor') return 'motor';
  if (/keypad/.test(id)) return 'keypad';
  if (/joystick|encoder/.test(id)) return 'knob';
  if (/slide|toggle|ss-12|sw-520/.test(id)) return 'slide';
  if (/^rpi-(?!pico)/.test(id)) return 'header'; // the GPIO header is all there is of a Raspberry Pi on the board
  if (d.cat === 'connector')
    return /^fhdr|female/.test(id)
      ? 'femhdr'
      : /^box-/.test(id)
        ? 'boxhdr'
        : /^jst|^kk254/.test(id)
          ? 'jst'
          : /usb|jack|sma|audio|rca|dc-/.test(id)
            ? 'port'
            : 'header';
  return 'module';
}
const LED_COLOURS = {
  red: '#ef4b4b',
  orange: '#f5872f',
  yellow: '#f2c230',
  green: '#2fbf63',
  blue: '#3d82f6',
  white: '#e8edf2',
};
// the colour written in an LED's value ("green"), else red
export const ledColour = (d, value) =>
  /ir-/.test(d.id)
    ? '#7b5cc0'
    : /photo/.test(d.id)
      ? '#4b5563'
      : LED_COLOURS[Object.keys(LED_COLOURS).find(c => new RegExp(c, 'i').test(value || d.name))] || LED_COLOURS.red;
export const pcbColour = d =>
  /arduino|sparkfun/.test(d.id)
    ? /^sparkfun/.test(d.id)
      ? '#a8262f'
      : '#14588f'
    : /rpi|pico/.test(d.id)
      ? '#1e7a45'
      : /esp|nodemcu|wemos|seeed/.test(d.id)
        ? '#22262d'
        : /adafruit/.test(d.id)
          ? '#14588f'
          : /pololu/.test(d.id)
            ? '#1d6b3f'
            : '#1f4f8f';
const CHIP_TEXT = d => d.name.replace(/\s*\(.*\)/, '').replace(/^(Adafruit|SparkFun|Pololu|Seeed)\s+/i, '');

const digitCount = id => (/4d|56-12|tm1637/.test(id) ? 4 : 1);
// The glass of a display, in holes from pin 1: { x, y, w, h, body, turn }. With turn the picture is rotated around its
// middle by that many degrees; w and h are those of the upright picture. body is what surrounds it.
export function screenBox(d) {
  const b = d.g.body,
    xs = d.g.pins.map(q => q[0]),
    ys = d.g.pins.map(q => q[1]),
    tall = Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs);
  if (/tm1637|max7219-matrix/.test(d.id)) {
    const body = { x: b.x - 1, y: b.y - 5, w: b.w + 2, h: 5.5 };
    return { x: body.x + 0.4, y: body.y + 0.4, w: body.w - 0.8, h: 4.3, body };
  }
  // a row of lights along the upper edge of the module
  if (/ws2812/.test(d.id)) return { x: b.x + b.w / 2 - 3, y: b.y - 3.8, w: 6, h: 0.75, body: b };
  if (kindOf(d) === 'sevenseg') {
    // The pins sit in rows above and below the digits, pin 1 at the bottom left. In the part frame the rows are columns.
    const [w, h] = [b.h, b.w];
    return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h, turn: 90, body: b };
  }
  const w = Math.max(b.w, 8),
    h = Math.max(b.h, 5);
  return {
    x: b.x + b.w / 2 - w / 2 + 0.45,
    y: (tall ? b.y + b.h / 2 - h / 2 : Math.min(...ys) - 0.6) + 1.2,
    w: w - 0.9,
    h: h - 1.7,
    body: b,
  };
}

// Draw in the part's own frame: origin = pin 1 hole, u = pixels per hole.
// seen from above, a part on end is a disc over one hole with its bent lead running to the other
function standingBody(d, u, value) {
  const r = -d.g.body.x * u,
    diode = d.cat === 'diode';
  return [
    '<g class="standing">',
    L(0, 0, u, 0, '#aab3bd', u * 0.13),
    C(u * 0.08, u * 0.14, r, '#000', 'fill-opacity=".32"'),
    C(0, 0, r, diode ? '#2b2f36' : '#d9b98a', EDGE),
    // the colour you meet first: the top band of a resistor, the cathode ring of a diode
    C(
      0,
      0,
      r * 0.62,
      'none',
      `stroke="${diode ? '#c8ccd2' : (bands(value)[0] ?? '#c9a23c')}" stroke-width="${n2(r * 0.28)}"`,
    ),
    C(0, 0, r * 0.2, '#aab3bd'),
    '</g>',
  ].join('');
}
export function artBody(d, u, value) {
  if (d.up) return standingBody(d, u, value);
  const g = d.g,
    b = g.body,
    pins = g.pins.map(([x, y]) => [x * u, y * u]);
  let x = b.x * u,
    y = b.y * u,
    w = b.w * u,
    h = b.h * u;
  // sizes that are a part's own, not the holes it sits in, are so many mm on any spacing
  const s = (u * UNIT) / PITCH;
  const cx = x + w / 2,
    cy = y + h / 2,
    k = kindOf(d),
    o = [];
  const xs = pins.map(q => q[0]),
    ys = pins.map(q => q[1]),
    x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const vertical = y1 - y0 > x1 - x0;
  const leads = () => pins.forEach(q => o.push(L(q[0], q[1], cx, cy, '#aab3bd', u * 0.12)));
  const shadow = (sx, sy, sw, sh, rx) =>
    o.push(R(sx + u * 0.08, sy + u * 0.14, sw, sh, '#000', rx, 'fill-opacity=".32"'));
  // body of a two-lead axial part, aligned from pin to pin
  const axial = (len, th, inner) => {
    const [a, z] = [pins[0], pins[pins.length - 1]];
    const ang = (Math.atan2(z[1] - a[1], z[0] - a[0]) * 180) / Math.PI,
      dist = Math.hypot(z[0] - a[0], z[1] - a[1]);
    o.push(
      `<g transform="translate(${n2(a[0])} ${n2(a[1])}) rotate(${n2(ang)})">`,
      L(0, 0, dist, 0, '#aab3bd', u * 0.13),
      R((dist - len) / 2 + u * 0.06, -th / 2 + u * 0.12, len, th, '#000', th * 0.3, 'fill-opacity=".3"'),
      inner((dist - len) / 2, -th / 2, len, th),
      '</g>',
    );
  };
  const span = () => Math.hypot(pins.at(-1)[0] - pins[0][0], pins.at(-1)[1] - pins[0][1]);
  const mid = [(pins[0][0] + pins.at(-1)[0]) / 2, (pins[0][1] + pins.at(-1)[1]) / 2];
  if (k === 'resistor') {
    const len = Math.max(s * 1.5, span() * 0.66),
      th = s * (/2w/.test(d.id) ? 1 : /eighth/.test(d.id) ? 0.55 : 0.78);
    axial(
      len,
      th,
      (ax, ay) =>
        R(ax, ay, len, th, '#d9b98a', th * 0.42, EDGE) +
        bands(value)
          .map((c, i) => R(ax + len * (0.18 + i * 0.17), ay, len * 0.09, th, c))
          .join('') +
        R(ax + len * 0.76, ay, len * 0.08, th, '#c9a23c'),
    );
  } else if (k === 'diode') {
    const len = Math.max(s * 1.4, span() * 0.55),
      th = s * 0.8,
      glass = /4148|914|bzx|zener/i.test(d.id);
    axial(
      len,
      th,
      (ax, ay) =>
        R(ax, ay, len, th, glass ? '#e0652f' : '#2b2f36', th * 0.3, EDGE) +
        R(ax + len * (/^A$/i.test(d.pins[0].name) ? 0.74 : 0.14), ay, len * 0.12, th, glass ? '#1b1b1b' : '#d7dce2'),
    );
  } else if (k === 'inductor') {
    const len = Math.max(s * 1.5, span() * 0.62),
      th = s * 0.95;
    axial(
      len,
      th,
      (ax, ay) =>
        R(ax, ay, len, th, '#5f9d7a', th * 0.5, EDGE) +
        [0.28, 0.45, 0.62]
          .map((f, i) => R(ax + len * f, ay, len * 0.08, th, ['#7a4a1e', '#111', '#d8342c'][i]))
          .join(''),
    );
  } else if (k === 'ferrite') {
    const len = span() * 0.55,
      th = s;
    axial(len, th, (ax, ay) => R(ax, ay, len, th, '#3a3f47', u * 0.15, EDGE));
  } else if (k === 'fuse') {
    const len = span() * 0.82,
      th = s * 1.5;
    axial(
      len,
      th,
      (ax, ay) =>
        R(ax, ay, len, th, '#bfe3f2', th * 0.2, 'fill-opacity=".55" stroke="#dff3ff" stroke-width="1"') +
        R(ax, ay, len * 0.17, th, METAL, 2) +
        R(ax + len * 0.83, ay, len * 0.17, th, METAL, 2) +
        L(ax + len * 0.17, 0, ax + len * 0.83, 0, '#77828e', 1.2),
    );
  } else if (k === 'elcap') {
    const r = Math.min(w, h) / 2;
    leads();
    o.push(
      C(mid[0] + u * 0.1, mid[1] + u * 0.18, r, '#000', 'fill-opacity=".32"'),
      C(mid[0], mid[1], r, /super/.test(d.id) ? '#3b3f46' : '#1d3a63', EDGE),
      C(mid[0], mid[1], r * 0.72, METAL),
      P(
        `M${n2(mid[0] + r * 0.62)} ${n2(mid[1] - r * 0.78)} A${n2(r)} ${n2(r)} 0 0 1 ${n2(mid[0] + r * 0.62)} ${n2(mid[1] + r * 0.78)} Z`,
        '#dfe6ee',
      ),
      L(mid[0] - r * 0.45, mid[1], mid[0] + r * 0.25, mid[1], '#8d97a3', 1.2),
      L(mid[0] - r * 0.1, mid[1] - r * 0.35, mid[0] - r * 0.1, mid[1] + r * 0.35, '#8d97a3', 1.2),
      T(mid[0] - r * 0.02, mid[1] + r * 0.45, value || '', r * 0.3, '#3b4754'),
    );
  } else if (k === 'disc') {
    const r = Math.max(s * 0.62, Math.min(s * 1.2, span() * 0.6));
    leads();
    const col = /ntc|ptc|therm/.test(d.id) ? '#3d4652' : /varistor/.test(d.id) ? '#2563a8' : '#e39b2d';
    o.push(
      `<ellipse cx="${n2(mid[0])}" cy="${n2(mid[1])}" rx="${n2(vertical ? r * 0.7 : r * 1.15)}" ry="${n2(vertical ? r * 1.15 : r * 0.7)}" fill="${col}" ${EDGE}/>`,
      label(mid[0], mid[1], r * 2, r, value || (/cap/.test(d.id) ? 'C' : 'T'), '#1d1408'),
    );
  } else if (k === 'film') {
    const len = span() * 0.95 + u * 0.3,
      th = s * 1.2;
    axial(
      len,
      th,
      (ax, ay) =>
        R(ax, ay, len, th, '#c23b3b', u * 0.18, EDGE) + T(ax + len / 2, 0, value || 'film', th * 0.36, '#fff'),
    );
  } else if (k === 'tant') {
    leads();
    o.push(C(mid[0], mid[1], s * 0.8, '#e8b923', EDGE), T(mid[0], mid[1], '+', u * 0.7, '#3a2d05'));
  } else if (k === 'ldr') {
    leads();
    o.push(
      C(mid[0], mid[1], s * 1.05, '#e9d5a8', EDGE),
      P(
        `M${n2(mid[0] - u * 0.6)} ${n2(mid[1] - u * 0.5)} h${n2(u * 1.2)} v${n2(u * 0.25)} h-${n2(u * 1.2)} v${n2(u * 0.25)} h${n2(u * 1.2)} v${n2(u * 0.25)} h-${n2(u * 1.2)}`,
        'none',
        'stroke="#b4461f" stroke-width="1.6"',
      ),
    );
  } else if (k === 'crystal') {
    if (/osc/.test(d.id)) {
      shadow(x, y, w, h, u * 0.2);
      o.push(R(x, y, w, h, METAL, u * 0.3, EDGE), label(cx, cy, w, h, '16.000 MHz', '#2b323b'));
    } else {
      leads();
      const len = span() + u * 1.1,
        th = s * 1.15;
      axial(
        len,
        th,
        (ax, ay) =>
          R(ax, ay, len, th, METAL, th * 0.5, EDGE) +
          R(ax + 3, ay + 3, len - 6, th - 6, '#e6ebf0', th * 0.35) +
          T(ax + len / 2, 0, /32k/.test(d.id) ? '32k' : 'XTAL', th * 0.32, '#3a434e'),
      );
    }
  } else if (k === 'led') {
    const r = s * (/3mm/.test(d.id) ? 0.72 : 1.02),
      px = (x0 + x1) / 2,
      py = (y0 + y1) / 2;
    leads();
    if (d.pins.length > 2)
      o.push(
        C(px, py, r * 1.05, '#e8edf2', EDGE),
        C(px - r * 0.35, py - r * 0.1, r * 0.3, '#ef4b4b'),
        C(px + r * 0.35, py - r * 0.1, r * 0.3, '#2fbf63'),
        C(px, py + r * 0.42, r * 0.3, '#3d82f6'),
      );
    else {
      const col = ledColour(d, value);
      o.push(
        C(px, py, r * 1.35, col, 'fill-opacity=".18"'),
        C(px, py, r, col, EDGE),
        C(px, py, r * 0.66, '#fff', 'fill-opacity=".14"'),
        `<ellipse cx="${n2(px - r * 0.28)}" cy="${n2(py - r * 0.34)}" rx="${n2(r * 0.34)}" ry="${n2(r * 0.2)}" fill="#fff" fill-opacity=".75" transform="rotate(-35 ${n2(px - r * 0.28)} ${n2(py - r * 0.34)})"/>`,
      );
    }
  } else if (k === 'ic' || k === 'dipsw' || k === 'socket' || k === 'adapter') {
    const inset = u * 0.42,
      bx = x0 + inset,
      bw = Math.max(u, x1 - x0 - inset * 2),
      by = y0 - u * 0.45,
      bh = y1 - y0 + u * 0.9;
    pins.forEach(q =>
      o.push(R(q[0] < (x0 + x1) / 2 ? q[0] - u * 0.1 : bx + bw - 1, q[1] - u * 0.18, u * 0.55, u * 0.36, METAL, 1)),
    );
    shadow(bx, by, bw, bh, u * 0.15);
    if (k === 'socket')
      o.push(
        R(bx - u * 0.1, by, bw + u * 0.2, bh, '#30363f', u * 0.2, EDGE),
        R(bx + bw * 0.22, by + u * 0.5, bw * 0.56, bh - u, '#171b21', u * 0.12),
        label(cx, cy, bw * 0.56, bh - u, 'SOCKET', '#8b97a6'),
      );
    else if (k === 'adapter') {
      o.push(
        R(bx - u * 0.1, by, bw + u * 0.2, bh, '#1c6b45', u * 0.15, EDGE),
        R(cx - bw * 0.22, cy - bh * 0.2, bw * 0.44, bh * 0.4, EPOXY, 2),
        label(cx, by + bh * 0.14, bw, u, 'SOIC', '#cfe9db'),
      );
    } else if (k === 'dipsw') {
      o.push(R(bx, by, bw, bh, '#c0392f', u * 0.15, EDGE));
      for (let i = 0; i < pins.length / 2; i++)
        o.push(
          R(cx - bw * 0.3, i * u - u * 0.22, bw * 0.6, u * 0.44, '#7e221b', 2),
          R(cx - bw * (i % 2 ? 0.05 : 0.3), i * u - u * 0.2, bw * 0.34, u * 0.4, '#f4f1ea', 2),
        );
    } else
      o.push(
        R(bx, by, bw, bh, EPOXY, u * 0.14, EDGE),
        R(bx + 1.5, by + 1.5, bw - 3, u * 0.22, '#fff', 1, 'fill-opacity=".07"'),
        P(`M${n2(cx - u * 0.32)} ${n2(by)} a${n2(u * 0.32)} ${n2(u * 0.32)} 0 0 0 ${n2(u * 0.64)} 0`, '#0c0e12'),
        C(bx + u * 0.3, by + u * 0.55, u * 0.12, '#f2c14e'),
        label(cx, cy + u * 0.1, bw, bh - u, CHIP_TEXT(d)),
      );
  } else if (k === 'to92') {
    const r = u * 1.15,
      mx = x0 + u;
    leads();
    o.push(
      P(
        `M${n2(mx - r)} ${n2(y0 + u * 0.35)} L${n2(mx - r)} ${n2(y0 - u * 0.25)} A${n2(r)} ${n2(r)} 0 0 1 ${n2(mx + r)} ${n2(y0 - u * 0.25)} L${n2(mx + r)} ${n2(y0 + u * 0.35)} Z`,
        EPOXY,
        EDGE,
      ),
      label(mx, y0 - u * 0.5, r * 1.9, u * 0.9, d.name),
    );
  } else if (k === 'to220' || k === 'to126') {
    const mx = (x0 + x1) / 2,
      bw = x1 - x0 + u * 1.1,
      tabH = u * (k === 'to220' ? 1.1 : 0.5);
    pins.forEach(q => o.push(R(q[0] - u * 0.11, q[1] - u * 0.9, u * 0.22, u * 1.1, METAL, 1)));
    shadow(mx - bw / 2, y0 - u * 0.65 - u * 1.3 - tabH, bw, u * 1.3 + tabH, 3);
    o.push(
      R(mx - bw / 2, y0 - u * 1.95 - tabH, bw, tabH + 4, METAL, 3, EDGE),
      C(mx, y0 - u * 1.95 - tabH / 2, Math.min(u * 0.34, tabH * 0.36), '#4a535d'),
      R(mx - bw / 2, y0 - u * 1.95, bw, u * 1.45, EPOXY, 2, EDGE),
      label(mx, y0 - u * 1.22, bw, u * 1.3, d.name),
    );
  } else if (k === 'header' || k === 'femhdr' || k === 'resnet') {
    shadow(x0 - u * 0.5, y0 - u * 0.5, x1 - x0 + u, y1 - y0 + u, 3);
    if (k === 'resnet')
      o.push(
        R(x0 - u * 0.45, y0 - u * 0.5, x1 - x0 + u * 0.9, u, '#1f1f24', 4, EDGE),
        C(x0, y0 - u * 0.24, u * 0.09, '#fff'),
        label((x0 + x1) / 2, y0, x1 - x0, u, value || 'R-net'),
      );
    else {
      o.push(
        R(
          x0 - u * 0.5,
          y0 - u * 0.5,
          x1 - x0 + u,
          y1 - y0 + u,
          k === 'femhdr' ? '#20242b' : d.cat === 'board' ? '#1f6b3a' : '#1a1d23',
          3,
          EDGE,
        ),
      );
      pins.forEach((q, i) =>
        o.push(
          k === 'femhdr'
            ? R(q[0] - u * 0.26, q[1] - u * 0.26, u * 0.52, u * 0.52, '#05070a', 2, 'stroke="#596372" stroke-width="1"')
            : R(q[0] - u * 0.2, q[1] - u * 0.2, u * 0.4, u * 0.4, i ? '#e7c15a' : '#fff0b8', 1.5),
        ),
      );
    }
  } else if (k === 'boxhdr') {
    shadow(x0 - u, y0 - u * 0.9, x1 - x0 + 2 * u, y1 - y0 + 1.8 * u, 4);
    o.push(
      R(x0 - u, y0 - u * 0.9, x1 - x0 + 2 * u, y1 - y0 + 1.8 * u, '#4b535f', 4, EDGE),
      R(x0 - u * 0.55, y0 - u * 0.55, x1 - x0 + u * 1.1, y1 - y0 + u * 1.1, '#22262d', 3),
      R(x0 - u, (y0 + y1) / 2 - u * 0.6, u * 0.5, u * 1.2, '#22262d'),
    );
    pins.forEach(q => o.push(R(q[0] - u * 0.18, q[1] - u * 0.18, u * 0.36, u * 0.36, '#e7c15a', 1)));
  } else if (k === 'jst') {
    shadow(x0 - u * 0.7, y0 - u, x1 - x0 + 1.4 * u, u * 1.8, 3);
    o.push(
      R(x0 - u * 0.7, y0 - u, x1 - x0 + 1.4 * u, u * 1.8, '#efe9d8', 3, EDGE),
      R(x0 - u * 0.4, y0 - u * 0.65, x1 - x0 + 0.8 * u, u * 1.1, '#cfc7b0', 2),
    );
    pins.forEach(q => o.push(R(q[0] - u * 0.14, q[1] - u * 0.2, u * 0.28, u * 0.5, '#8d949d', 1)));
  } else if (k === 'port') {
    shadow(x, y - u, w, h + u, 4);
    o.push(
      R(x, y - u, w, h + u, METAL, 4, EDGE),
      R(x + u * 0.25, y - u * 0.75, Math.max(4, w - u * 0.5), u * 0.8, '#2a3038', 2),
      label(cx, y - u * 0.35, w - u * 0.6, u * 0.7, CHIP_TEXT(d), '#e8edf3'),
    );
  } else if (k === 'terminal') {
    const tx = x0 - u,
      tw = x1 - x0 + 2 * u;
    shadow(tx, y0 - u * 1.3, tw, u * 2.6, 4);
    o.push(R(tx, y0 - u * 1.3, tw, u * 2.6, '#1f8a5b', 4, EDGE), R(tx, y0 + u * 0.65, tw, u * 0.65, '#14603f', 2));
    pins.forEach(q =>
      o.push(
        C(q[0], q[1] - u * 0.25, u * 0.68, METAL, EDGE),
        L(q[0] - u * 0.4, q[1] - u * 0.65, q[0] + u * 0.4, q[1] + u * 0.15, '#55606c', 2.2),
      ),
    );
  } else if (k === 'tact') {
    pins.forEach(q => o.push(L(q[0], q[1], cx, q[1], METAL, u * 0.2)));
    const s = Math.min(w, h * 1.4);
    shadow(cx - s / 2, cy - s / 2, s, s, u * 0.25);
    o.push(
      R(cx - s / 2, cy - s / 2, s, s, '#3a414b', u * 0.25, EDGE),
      C(cx, cy, s * 0.3, '#15181d'),
      C(cx, cy, s * 0.23, /12x12/.test(d.id) ? '#e8b923' : '#e2574c'),
    );
  } else if (k === 'slide') {
    shadow(x0 - u * 0.6, y0 - u * 0.8, x1 - x0 + 1.2 * u, u * 1.6, 3);
    o.push(
      R(x0 - u * 0.6, y0 - u * 0.8, x1 - x0 + 1.2 * u, u * 1.6, METAL, 3, EDGE),
      R(x0, y0 - u * 0.35, x1 - x0, u * 0.7, '#2a3038', 3),
      R(x0, y0 - u * 0.5, (x1 - x0) * 0.45 + u * 0.2, u, '#1a1d22', 3, 'stroke="#fff" stroke-opacity=".2"'),
    );
  } else if (k === 'pot') {
    leads();
    const px = (x0 + x1) / 2,
      py = (y0 + y1) / 2 - u * 0.5;
    if (/3296|trimmer/.test(d.id)) {
      o.push(
        R(x0 - u * 0.6, y0 - u * 1.1, x1 - x0 + 1.2 * u, u * 1.9, '#2463b5', 3, EDGE),
        C(x0 + u * 0.1, y0 - u * 0.45, u * 0.42, '#e7c15a', EDGE),
        L(x0 - u * 0.2, y0 - u * 0.45, x0 + u * 0.4, y0 - u * 0.45, '#6b5012', 2),
      );
    } else {
      const r = u * 1.7;
      o.push(
        C(px + 1, py + 3, r, '#000', 'fill-opacity=".3"'),
        C(px, py, r, '#2f6fbd', EDGE),
        C(px, py, r * 0.68, '#cdd5de'),
        C(px, py, r * 0.5, '#e6ebf0', EDGE),
        L(px, py, px + r * 0.42, py - r * 0.42, '#2a3038', 3),
      );
    }
  } else if (k === 'buzzer') {
    const px = (x0 + x1) / 2,
      r = Math.max(u * 1.5, Math.min(w, h) / 2);
    leads();
    o.push(
      C(px + 1, y0 + 4, r, '#000', 'fill-opacity=".3"'),
      C(px, y0, r, /piezo/.test(d.id) ? '#c9a23c' : '#1b1e24', EDGE),
      C(px, y0, r * 0.7, 'none', 'stroke="#4b5563" stroke-width="1.5"'),
      C(px, y0, r * 0.22, '#05070a'),
      T(px - r * 0.5, y0 - r * 0.45, '+', u * 0.7, '#e8edf3'),
    );
  } else if (k === 'battery') {
    shadow(x - u * 0.2, y - u * 0.9, w + u * 0.4, h + u * 1.8, 6);
    o.push(
      R(x - u * 0.2, y - u * 0.9, w + u * 0.4, h + u * 1.8, '#2c3139', 6, EDGE),
      R(x + u * 0.1, y - u * 0.6, w - u * 0.2, h + u * 1.2, /coin/.test(d.id) ? '#8d97a3' : '#e0a526', 5),
      T(
        cx,
        cy,
        /9v/.test(d.id) ? '9V' : /aa/.test(d.id) ? 'AA' : /18650/.test(d.id) ? '18650' : 'CELL',
        Math.min(u * 1.1, h),
        '#2a1d02',
      ),
      T(x + u * 0.35, cy, '+', u, '#2a1d02'),
    );
  } else if (k === 'relay') {
    shadow(x, y, w, h, 4);
    o.push(
      R(x, y, w, h, '#2866c4', 4, EDGE),
      R(x + 3, y + 3, w - 6, h - 6, 'none', 3, 'stroke="#fff" stroke-opacity=".3"'),
      T(cx, cy - u * 0.4, 'RELAY', u * 0.75, '#fff'),
      T(cx, cy + u * 0.6, /12/.test(d.id) ? '12 VDC' : '5 VDC', u * 0.55, '#dbeafe'),
    );
  } else if (k === 'sevenseg') {
    const box = screenBox(d),
      digits = digitCount(d.id),
      dw = (box.w * u) / digits;
    shadow(box.body.x * u, box.body.y * u, box.body.w * u, box.body.h * u, 3);
    o.push(R(box.body.x * u, box.body.y * u, box.body.w * u, box.body.h * u, '#15171c', 3, EDGE));
    o.push(
      `<g transform="translate(${n2((box.x + box.w / 2) * u)} ${n2((box.y + box.h / 2) * u)}) rotate(${box.turn || 0})">`,
    );
    for (let i = 0; i < digits; i++)
      o.push(T((-box.w * u) / 2 + dw * (i + 0.5), 0, '8', Math.min(box.h * u * 0.9, dw * 1.5), '#ff4b3e'));
    o.push('</g>');
  } else if (k === 'matrix') {
    shadow(x - u, y - u * 5, w + 2 * u, u * 5.5, 3);
    o.push(R(x - u, y - u * 5, w + 2 * u, u * 5.5, '#14181e', 3, EDGE));
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 4; j++)
        o.push(C(x + (i * w) / 5, y - u * 4.3 + j * u * 1.1, u * 0.34, (i + j) % 3 ? '#4a1d1d' : '#ff4b3e'));
  } else if (k === 'screen') {
    const sw = Math.max(w, u * 8),
      sh = Math.max(h, u * 5),
      sx = cx - sw / 2,
      sy = vertical ? cy - sh / 2 : y0 - u * 0.6;
    shadow(sx, sy, sw, sh, 4);
    o.push(
      R(sx, sy, sw, sh, /lcd/.test(d.id) ? '#1f6b43' : '#17386b', 4, EDGE),
      R(sx + u * 0.45, sy + u * 1.2, sw - u * 0.9, sh - u * 1.7, /lcd-/.test(d.id) ? '#2f7de1' : '#06121f', 3),
      T(
        sx + sw / 2,
        sy + u * 1.2 + (sh - u * 1.7) / 2,
        /lcd-20/.test(d.id) ? 'HELLO WORLD' : 'HELLO',
        Math.min(u * 0.95, sw / 9),
        /lcd-/.test(d.id) ? '#eaf3ff' : '#5fd0ff',
      ),
    );
  } else if (k === 'keypad') {
    const s = u * 7.6,
      sx = (x0 + x1) / 2 - s / 2;
    shadow(sx, y0 - s - u * 0.4, s, s + u, 6);
    o.push(R(sx, y0 - s - u * 0.4, s, s + u, '#22262d', 6, EDGE));
    '123A456B789C*0#D'.split('').forEach((ch, i) => {
      const kx = sx + u * 0.4 + (i % 4) * u * 1.75,
        ky = y0 - s + (i >> 2) * u * 1.75;
      o.push(
        R(kx, ky, u * 1.45, u * 1.45, /[A-D]/.test(ch) ? '#c0392f' : '#3d82f6', 3),
        T(kx + u * 0.72, ky + u * 0.72, ch, u * 0.8, '#fff'),
      );
    });
  } else if (k === 'sonar') {
    const sw = u * 17,
      sh = u * 7.6,
      sx = (x0 + x1) / 2 - sw / 2,
      sy = y0 - sh + u * 0.6;
    shadow(sx, sy, sw, sh, 5);
    o.push(R(sx, sy, sw, sh, '#1f4f8f', 5, EDGE));
    [-1, 1].forEach(s => {
      const ex = sx + sw / 2 + s * u * 4.9,
        ey = sy + sh * 0.42;
      o.push(
        C(ex, ey, u * 3, METAL, EDGE),
        C(ex, ey, u * 2.3, '#59636f'),
        C(ex, ey, u * 1.3, '#23282f'),
        C(ex, ey, u * 2.3, 'none', 'stroke="#aab4bf" stroke-width="1" stroke-dasharray="2 2"'),
      );
    });
    o.push(T(sx + sw / 2, sy + u, 'HC-SR04', u * 0.75, '#dbeafe'));
  } else if (k === 'pir') {
    const r = u * 4;
    o.push(
      R((x0 + x1) / 2 - r * 1.2, y0 - r * 2 - u, r * 2.4, r * 2.2, '#1f6b43', 5, EDGE),
      C((x0 + x1) / 2, y0 - r - u * 0.3, r, '#eef1f4', EDGE),
    );
    for (let i = 1; i < 4; i++)
      o.push(C((x0 + x1) / 2, y0 - r - u * 0.3, (r * i) / 4, 'none', 'stroke="#c3cad3" stroke-width="1"'));
  } else if (k === 'motor') {
    const px = (x0 + x1) / 2;
    leads();
    if (/servo/.test(d.id)) {
      // a servo hangs on its cable, off the board: only its plug stands on the holes, with a small sign of it
      o.push(
        R(px - u * 1.4, y0 - u * 2.1, u * 2.8, u * 1.7, '#2866c4', 4, EDGE),
        C(px - u * 0.6, y0 - u * 1.25, u * 0.55, '#e8edf3', EDGE),
        R(px - u * 0.7, y0 - u * 1.4, u * 1.8, u * 0.3, '#f4f4f4', u * 0.15, EDGE),
      );
    } else {
      const r = u * 3.2;
      o.push(
        C(px + 2, y0 - r - u * 0.2, r, '#000', 'fill-opacity=".3"'),
        C(px, y0 - r - u * 0.6, r, METAL, EDGE),
        C(px, y0 - r - u * 0.6, r * 0.55, '#8d97a3'),
        C(px, y0 - r - u * 0.6, r * 0.2, '#3a434e'),
        ...(/fan/.test(d.id)
          ? [0, 72, 144, 216, 288].map(
              a =>
                `<path d="M${n2(px)} ${n2(y0 - r - u * 0.6)} q ${n2(r * 0.7)} ${n2(-r * 0.5)} ${n2(r * 0.85)} ${n2(r * 0.15)} Z" fill="#2a3038" transform="rotate(${a} ${n2(px)} ${n2(y0 - r - u * 0.6)})"/>`,
            )
          : []),
      );
    }
  } else if (k === 'knob') {
    const px = (x0 + x1) / 2,
      r = u * 2.2;
    shadow(px - u * 3, y0 - u * 5.6, u * 6, u * 6.1, 5);
    o.push(
      R(px - u * 3, y0 - u * 5.6, u * 6, u * 6.1, '#1b1e24', 5, EDGE),
      C(px, y0 - u * 3.1, r, '#3a414b', EDGE),
      C(px, y0 - u * 3.1, r * 0.65, '#5b6572'),
      /joystick/.test(d.id)
        ? C(px, y0 - u * 3.1, r * 0.35, '#15181d')
        : L(px, y0 - u * 3.1, px, y0 - u * 3.1 - r * 0.9, '#fff', 3),
    );
  } else {
    // modules, boards, breakouts
    let bx = x,
      by = y,
      bw = w,
      bh = h;
    if (bh < u * 2.5 || bw < u * 2.5) {
      if (x1 - x0 >= y1 - y0) {
        bw = Math.max(x1 - x0 + u * 1.2, u * 6);
        bh = Math.max(bh, u * 5.4);
        bx = (x0 + x1) / 2 - bw / 2;
        by = y0 - bh + u * 0.7;
      } else {
        bh = Math.max(y1 - y0 + u * 1.2, u * 6);
        bw = Math.max(bw, u * 5.4);
        bx = x0 - u * 0.7;
        by = (y0 + y1) / 2 - bh / 2;
      }
    }
    shadow(bx, by, bw, bh, 5);
    o.push(
      R(bx, by, bw, bh, pcbColour(d), 5, EDGE),
      R(bx + 2, by + 2, bw - 4, bh - 4, 'none', 4, 'stroke="#fff" stroke-opacity=".16"'),
    );
    pins.forEach(q => o.push(C(q[0], q[1], u * 0.34, '#d9b44a')));
    const board = d.cat === 'board' || /devkit|d1-mini|xiao|nodemcu|esp32-cam/.test(d.id),
      radio = /nrf24|esp|rc522|hc-0|hc-12|lora|rfm|wemos|nodemcu|pico-w/.test(d.id);
    const tall = bh >= bw,
      mx = bx + bw / 2,
      my = by + bh / 2;
    if (board)
      o.push(
        R(mx - u * 1.5, by - u * 0.35, u * 3, u * 1.8, METAL, 3, EDGE),
        R(mx - u * 0.9, by - u * 0.35, u * 1.8, u * 0.55, '#59636f', 1),
      );
    if (radio && board)
      o.push(
        R(mx - bw * 0.28, by + bh - u * 6, bw * 0.56, u * 4.2, METAL, 3, EDGE),
        P(
          `M${n2(mx - bw * 0.28)} ${n2(by + bh - u * 0.7)} v-${n2(u * 0.9)} h${n2(u * 0.8)} v${n2(u * 0.9)} h${n2(u * 0.8)} v-${n2(u * 0.9)} h${n2(u * 0.8)} v${n2(u * 0.9)}`,
          'none',
          'stroke="#e7c15a" stroke-width="1.6"',
        ),
      );
    // rows of pins above and below the middle carry names towards it: the chip and its title fit between them
    const ys = pins.map(q => q[1]),
      upper = Math.max(...ys.filter(y => y < my - u * 0.5), -Infinity),
      lower = Math.min(...ys.filter(y => y > my + u * 0.5), Infinity),
      top = upper + u * 2.3,
      bottom = lower - u * 2.3,
      cs = Math.max(u, Math.min(Math.min(bw, bh) * 0.36, bottom - top - u * 1.5)),
      want = board && radio ? my - u * 2 : my - (tall ? 0 : u * 0.4),
      chy = Math.max(Math.min(want, bottom - cs / 2 - u * 1.4), top + cs / 2);
    if (d.cat === 'sensor' && !board)
      o.push(
        R(mx - cs * 0.5, chy - cs * 0.5, cs, cs, METAL, 3, EDGE),
        C(mx - cs * 0.18, chy - cs * 0.18, cs * 0.12, '#2a3038'),
        C(mx + u * 0.1, chy + cs * 0.05, cs * 0.2, '#3d4652'),
      );
    else if (radio && !board)
      o.push(
        R(mx - cs * 0.55, chy - cs * 0.5, cs * 1.1, cs, EPOXY, 3, EDGE),
        [1, 2, 3]
          .map(i =>
            P(
              `M${n2(mx + cs * 0.7)} ${n2(chy - i * u * 0.45)} q ${n2(i * u * 0.5)} ${n2(i * u * 0.45)} 0 ${n2(i * u * 0.9)}`,
              'none',
              'stroke="#e7c15a" stroke-width="1.4"',
            ),
          )
          .join(''),
      );
    else
      o.push(
        R(mx - cs / 2, chy - cs / 2, cs, cs, EPOXY, 3, EDGE),
        C(mx - cs * 0.3, chy - cs * 0.3, cs * 0.07, '#aab4bf'),
      );
    o.push(label(mx, chy + cs / 2 + u * 0.75, bw - u * 1.6, u * 1.3, CHIP_TEXT(d), '#fff'));
  }
  return o.join('');
}

// Bounding box of the drawing in the part frame (holes), generous enough for bodies that overhang the pins.
export function artBox(d) {
  const k = kindOf(d),
    g = d.g,
    xs = g.pins.map(p => p[0]),
    ys = g.pins.map(p => p[1]);
  let x0 = Math.min(...xs, g.body.x),
    x1 = Math.max(...xs, g.body.x + g.body.w),
    y0 = Math.min(...ys, g.body.y),
    y1 = Math.max(...ys, g.body.y + g.body.h);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2,
    top = Math.min(...ys);
  const ext = (a, b, c, e) => {
    x0 = Math.min(x0, a);
    y0 = Math.min(y0, b);
    x1 = Math.max(x1, c);
    y1 = Math.max(y1, e);
  };
  if (k === 'sonar') ext(mx - 8.6, top - 7.2, mx + 8.6, top + 1.2);
  else if (k === 'keypad') ext(mx - 3.9, top - 8.2, mx + 3.9, top + 0.7);
  else if (k === 'pir') ext(mx - 4.9, top - 9.2, mx + 4.9, top + 0.5);
  else if (/servo/.test(d.id)) ext(mx - 1.5, top - 2.3, mx + 1.5, top + 0.6);
  else if (k === 'motor') ext(mx - 4.6, top - 7.2, mx + 4.6, top + 0.6);
  else if (k === 'knob') ext(mx - 3.1, top - 5.7, mx + 3.1, top + 0.7);
  else if (k === 'matrix' || /tm1637/.test(d.id)) ext(x0 - 1, top - 5.1, x1 + 1, top + 0.7);
  else if (k === 'to220' || k === 'to126') ext(x0, top - 3.1, x1, y1);
  else if (k === 'elcap' || k === 'disc' || k === 'ldr' || k === 'led' || k === 'tant')
    ext(mx - 1.5, (top + Math.max(...ys)) / 2 - 1.5, mx + 1.5, (top + Math.max(...ys)) / 2 + 1.5);
  else if (k === 'buzzer') {
    const r = Math.max(1.6, Math.min(g.body.w, g.body.h) / 2);
    ext(mx - r, top - r, mx + r, top + r);
  } else if (k === 'pot') ext(mx - 1.9, top - 2.3, mx + 1.9, top + 0.7);
  else if (k === 'screen')
    ext(mx - Math.max(g.body.w, 8) / 2, top - 3, mx + Math.max(g.body.w, 8) / 2, top + Math.max(g.body.h, 5));
  else if (k === 'module') {
    if (g.body.h < 2.5 || g.body.w < 2.5) {
      if (Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - top) ext(mx - 3.2, top - 4.8, mx + 3.2, top + 0.8);
      else ext(x0 - 0.8, y0 - 1, x0 + 5.5, y1 + 1);
    }
  } else if (k === 'port') ext(x0, y0 - 1.1, x1, y1);
  if (k === 'battery') ext(g.body.x - 0.3, g.body.y - 1, g.body.x + g.body.w + 0.3, g.body.y + g.body.h + 1);
  if (k === 'boxhdr') ext(Math.min(...xs) - 1.1, top - 1.1, Math.max(...xs) + 1.1, Math.max(...ys) + 1.1);
  if (k === 'jst') ext(Math.min(...xs) - 0.8, top - 1.1, Math.max(...xs) + 0.8, top + 0.9);
  if (k === 'elcap') {
    const r = Math.min(g.body.w, g.body.h) / 2,
      cx = (xs[0] + xs.at(-1)) / 2,
      cy = (ys[0] + ys.at(-1)) / 2;
    ext(cx - r, cy - r, cx + r + 0.15, cy + r + 0.25);
  } else if (k === 'terminal') ext(Math.min(...xs) - 1.1, top - 1.4, Math.max(...xs) + 1.1, top + 1.4);
  return { x0: x0 - 0.35, y0: y0 - 0.35, x1: x1 + 0.45, y1: y1 + 0.5 };
}

// The room a part takes on the board as it is drawn. Many modules reach well past the strip under their pins, and
// the layout tools keep others out from under them.
export function roomRect(part, cat) {
  if (part.onCase) return bodyRect(part, cat);
  if (part.side === 'bottom') {
    // the drawing on the solder side is the mirror image of the one on the component side
    const r = roomRect({ ...part, side: undefined }, cat);
    return { x0: 2 * part.x - r.x1, y0: r.y0, x1: 2 * part.x - r.x0, y1: r.y1 };
  }
  const r = roomAt(part, cat);
  return { x0: r.x0 + part.x, y0: r.y0 + part.y, x1: r.x1 + part.x, y1: r.y1 + part.y };
}
// kept for each part and quarter turn, because the searches ask thousands of times
const rooms = new WeakMap();
function roomAt(part, cat) {
  const def = partDef(part, cat),
    rot = part.rot || 0;
  if (!rooms.has(def)) rooms.set(def, []);
  return (rooms.get(def)[rot] ||= measureRoom({ ...part, x: 0, y: 0 }, def, cat));
}
function measureRoom(part, def, cat) {
  const body = bodyRect(part, cat),
    art = artBox(def),
    turn = ([x, y]) =>
      [
        [x, y],
        [-y, x],
        [-x, -y],
        [y, -x],
      ][part.rot || 0],
    // the drawing without the margin artBox leaves round it
    [a, b] = [
      [art.x0 + 0.35, art.y0 + 0.35],
      [art.x1 - 0.45, art.y1 - 0.5],
    ].map(turn),
    pins = pinHoles(part, cat),
    xs = pins.map(p => p.x),
    ys = pins.map(p => p.y),
    base = {
      x0: Math.min(body.x0, ...xs),
      y0: Math.min(body.y0, ...ys),
      x1: Math.max(body.x1, ...xs),
      y1: Math.max(body.y1, ...ys),
    },
    drawn = {
      x0: Math.min(a[0], b[0], base.x0),
      y0: Math.min(a[1], b[1], base.y0),
      x1: Math.max(a[0], b[0], base.x1),
      y1: Math.max(a[1], b[1], base.y1),
    },
    past = Math.max(base.x0 - drawn.x0, base.y0 - drawn.y0, drawn.x1 - base.x1, drawn.y1 - base.y1);
  // a hole of slack is only the drawing being generous
  return past > 1 ? drawn : body;
}

// Standalone picture of a part, fitted into w x h pixels.
export function thumb(d, w, h, value) {
  const u = 20,
    b = artBox(d),
    vw = (b.x1 - b.x0) * u,
    vh = (b.y1 - b.y0) * u,
    turn = vh > vw * 1.25 && w > h;
  const dots = d.g.pins
    .map(([x, y], i) => C(x * u, y * u, u * 0.15, i ? '#e9d08a' : '#fff', 'stroke="#000" stroke-opacity=".5"'))
    .join('');
  const inner = artBody(d, u, value) + dots;
  const box = turn
    ? `${n2(b.y0 * u)} ${n2(-b.x1 * u)} ${n2(vh)} ${n2(vw)}`
    : `${n2(b.x0 * u)} ${n2(b.y0 * u)} ${n2(vw)} ${n2(vh)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${turn ? `<g transform="rotate(-90)">${inner}</g>` : inner}</svg>`;
}
