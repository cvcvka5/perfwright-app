// Pictures of the displays while the circuit runs: on the board, and larger in the panel.

// Seven-segment digits are plain LEDs. Often only one digit is lit at a time, faster than the eye sees, so their
// current is averaged: { glow: charge per LED, since: seconds, shown: { ref: display } }
let segments = null;
const SEGMENT_HOLD = 0.04, // seconds to average over
  SEGMENT_LIT = 2e-4; // amps on average that can be seen
function resetSegments() {
  const items = simNet.items.filter(item => item.kind === 'segment');
  segments = items.length ? { items, glow: new Float64Array(items.length), since: 0, shown: new Map() } : null;
  for (const { ref, digits } of items) segments.shown.set(ref, { ref, kind: 'digits', device: segmentDevice(digits) });
}
function segmentDevice(digits) {
  let bytes = Array(digits).fill(0);
  return {
    version: 0,
    segments: () => bytes,
    show(next) {
      if (next.join() !== bytes.join()) this.version++;
      bytes = next;
    },
  };
}
// called after every step of `seconds`
function watchSegments(seconds) {
  if (!segments) return;
  const amps = simAmps(),
    { items, glow, shown } = segments;
  items.forEach((item, k) => (glow[k] += Math.max(0, amps[item.index]) * seconds));
  segments.since += seconds;
  if (segments.since < SEGMENT_HOLD) return;
  const next = new Map([...shown.values()].map(({ ref, device }) => [ref, device.segments().map(() => 0)]));
  items.forEach(({ ref, digit, bit }, k) => {
    if (glow[k] / segments.since > SEGMENT_LIT) next.get(ref)[digit] |= 1 << bit;
  });
  for (const [ref, bytes] of next) shown.get(ref).device.show(bytes);
  glow.fill(0);
  segments.since = 0;
}
const displays = () => [...runners().flatMap(n => n.displays), ...(segments?.shown.values() || [])];

const LED_ON = '#ff4b3e',
  LED_OFF = '#331a1a';
function drawDigits(g, w, h, bytes, colon) {
  const wide = w / bytes.length,
    t = Math.min(wide * 0.13, h * 0.09), // thickness of a segment
    left = wide * 0.2,
    right = wide * 0.74,
    top = h * 0.12,
    bottom = h * 0.88,
    middle = h / 2;
  const bar = (on, x0, y0, x1, y1) => {
    g.strokeStyle = on ? LED_ON : LED_OFF;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  const dot = (on, x, y) => {
    g.fillStyle = on ? LED_ON : LED_OFF;
    g.beginPath();
    g.arc(x, y, t * 0.7, 0, 7);
    g.fill();
  };
  g.lineWidth = t;
  g.lineCap = 'round';
  bytes.forEach((byte, i) => {
    const x = i * wide,
      on = bit => (byte >> bit) & 1,
      gap = t * 0.9;
    bar(on(0), x + left + gap, top, x + right - gap, top);
    bar(on(1), x + right, top + gap, x + right, middle - gap);
    bar(on(2), x + right, middle + gap, x + right, bottom - gap);
    bar(on(3), x + left + gap, bottom, x + right - gap, bottom);
    bar(on(4), x + left, middle + gap, x + left, bottom - gap);
    bar(on(5), x + left, top + gap, x + left, middle - gap);
    bar(on(6), x + left + gap, middle, x + right - gap, middle);
    // on a clock module the point of the second digit is the colon
    if (colon && i === 1) for (const y of [0.36, 0.64]) dot(on(7), x + wide, h * y);
    else if (!colon) dot(on(7), x + wide * 0.9, bottom);
  });
}
// each kind of display: the size of its picture, and how to draw it
const DRAW_DISPLAY = {
  oled: {
    size: () => [256, 128],
    draw(g, w, h, device) {
      g.fillStyle = '#04080c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#7fe0ff';
      for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) if (device.lit(x, y)) g.fillRect(x * 2, y * 2, 2, 2);
    },
  },
  lcd: {
    size: ({ columns, rows }) => [16 + columns * 20, 6 + rows * 35],
    draw(g, w, h, device) {
      g.fillStyle = device.light ? '#2f7de1' : '#16345f';
      g.fillRect(0, 0, w, h);
      g.font = "500 28px 'Plex Mono', monospace";
      g.textBaseline = 'middle';
      g.fillStyle = device.light ? '#eef6ff' : '#4d6f9d';
      device.lines().forEach((line, r) => [...line].forEach((ch, k) => g.fillText(ch, 10 + k * 20, 21 + r * 35)));
    },
  },
  digits: {
    size: device => [90 * device.segments().length, 150],
    draw(g, w, h, device) {
      g.fillStyle = '#15171c';
      g.fillRect(0, 0, w, h);
      drawDigits(g, w, h, device.segments(), device.colon);
    },
  },
  strip: {
    size: ({ count }) => [24 * Math.min(count, 16), 24 * Math.ceil(count / 16)],
    draw(g, w, h, device) {
      g.fillStyle = '#14181e';
      g.fillRect(0, 0, w, h);
      device.colours.forEach((colour, i) => {
        // even a dim LED is easy to see, so the picture is brighter than the numbers
        const channel = shift => Math.round(255 * (((colour >> shift) & 255) / 255) ** 0.45);
        g.fillStyle = colour ? `rgb(${channel(16)} ${channel(8)} ${channel(0)})` : '#2a2f37';
        g.beginPath();
        g.arc(12 + 24 * (i % 16), 12 + 24 * Math.floor(i / 16), 9, 0, 7);
        g.fill();
      });
    },
  },
  tft: {
    size: ({ view: [, , w, h], way }) => (way & 32 ? [h, w] : [w, h]),
    draw(g, w, h, device) {
      g.putImageData(new ImageData(device.picture().pixels, w, h), 0, 0);
    },
  },
  dots: {
    size: () => [160, 160],
    draw(g, w, h, device) {
      g.fillStyle = '#14181e';
      g.fillRect(0, 0, w, h);
      device.dots().forEach((row, y) => {
        for (let x = 0; x < 8; x++) {
          g.fillStyle = (row << x) & 128 ? LED_ON : LED_OFF;
          g.beginPath();
          g.arc(10 + 20 * x, 10 + 20 * y, 8, 0, 7);
          g.fill();
        }
      });
    },
  },
};
// drawn once per change
const pictures = new Map();
function screenshot({ ref, kind, device }) {
  const old = pictures.get(ref);
  if (old?.device === device && old.version === device.version) return old.url;
  const canvas = document.createElement('canvas'),
    { size, draw } = DRAW_DISPLAY[kind];
  [canvas.width, canvas.height] = size(device);
  draw(canvas.getContext('2d'), canvas.width, canvas.height, device);
  const url = canvas.toDataURL();
  pictures.set(ref, { device, version: device.version, url });
  return url;
}
const caption = ({ ref, address, device }) =>
  ref +
  (address ? ` at 0x${address.toString(16)}` : '') +
  (device.clear === false ? '. The letters are too pale to see: lower the voltage on its contrast pin' : '');
const displaysOnBoard = () =>
  displays().flatMap(display => {
    const p = doc.parts.find(q => q.ref === display.ref),
      box = screenBox(cat.get(p.id)),
      url = screenshot(display),
      img = document.querySelector(`:is(#panel, #rshow) img[data-screen="${display.ref}"]`),
      [x, y, w, h] = [box.x, box.y, box.w, box.h].map(n => n * CELL);
    if (img && img.src !== url) {
      img.src = url;
      document.querySelector(`[data-caption="${display.ref}"]`).textContent = caption(display);
    }
    if (p.onCase) return []; // off the board: its place on the board holds nothing
    const turn = box.turn ? ` rotate(${box.turn} ${x + w / 2} ${y + h / 2})` : '';
    const attributes = {
      x,
      y,
      width: w,
      height: h,
      transform: `translate(${p.x * CELL + CELL / 2} ${p.y * CELL + CELL / 2}) rotate(${(p.rot || 0) * 90})${turn}`,
    };
    const picture = { ref: display.ref, href: url, attributes };
    // a colour display keeps its proportions, on a dark glass; the others fill it
    if (display.kind !== 'tft') return { ...picture, attributes: { ...attributes, preserveAspectRatio: 'none' } };
    return [{ ref: display.ref + ' glass', tag: 'rect', attributes: { ...attributes, fill: '#05070a' } }, picture];
  });
const displayPanel = () =>
  displays()
    .map(display => {
      return `<figure class="screen"><img data-screen="${display.ref}" src="${screenshot(display)}" alt="What display ${display.ref} shows"><figcaption data-caption="${display.ref}">${caption(display)}</figcaption></figure>`;
    })
    .join('');
