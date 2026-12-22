// Drawing the way Adafruit_GFX does it: into a memory of dots, or straight onto a colour display.
import { letterColumn } from './font.mjs';

// what both have; a subclass has box(x, y, w, h, colour)
class Canvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.x = 0;
    this.y = 0;
    this.size = 1;
    this.ink = 1;
    this.back = null;
    this.wrap = true;
  }
  dot(x, y, c) {
    this.box(x, y, 1, 1, c);
  }
  line(x0, y0, x1, y1, c) {
    const dx = Math.abs(x1 - x0),
      dy = -Math.abs(y1 - y0),
      sx = x0 < x1 ? 1 : -1,
      sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let n = 0; n < 4000; n++) {
      this.dot(x0, y0, c);
      if (x0 === x1 && y0 === y1) return;
      const e2 = 2 * e;
      if (e2 >= dy) {
        e += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        e += dx;
        y0 += sy;
      }
    }
  }
  round(x, y, w, h, r, c, fill) {
    r = Math.max(0, Math.min(r, Math.floor(w / 2), Math.floor(h / 2)));
    const inside = (i, j) => {
      if (i < 0 || j < 0 || i >= w || j >= h) return false;
      const dx = i < r ? r - i : i >= w - r ? i - (w - 1 - r) : 0,
        dy = j < r ? r - j : j >= h - r ? j - (h - 1 - r) : 0;
      return !(dx && dy) || dx * dx + dy * dy <= r * r + r;
    };
    for (let j = 0; j < h; j++) {
      if (fill) {
        let from = 0;
        while (from < w && !inside(from, j)) from++;
        this.box(x + from, y + j, w - 2 * from, 1, c);
        continue;
      }
      for (let i = 0; i < w; i++)
        if (inside(i, j) && (!inside(i - 1, j) || !inside(i + 1, j) || !inside(i, j - 1) || !inside(i, j + 1)))
          this.dot(x + i, y + j, c);
    }
  }
  text(s) {
    for (const ch of s) {
      const c = ch.charCodeAt(0),
        z = this.size;
      if (c === 10) {
        this.x = 0;
        this.y += 8 * z;
        continue;
      }
      if (c === 13) continue;
      if (this.wrap && this.x + 6 * z > this.w) {
        this.x = 0;
        this.y += 8 * z;
      }
      for (let i = 0; i < 6; i++) {
        const col = letterColumn(c, i);
        for (let j = 0; j < 8; j++)
          if ((col >> j) & 1) this.box(this.x + i * z, this.y + j * z, z, z, this.ink);
          else if (this.back !== null) this.box(this.x + i * z, this.y + j * z, z, z, this.back);
      }
      this.x += 6 * z;
    }
  }
}

// The memory of a display with one colour. Colour 2 turns a dot around.
export class DotCanvas extends Canvas {
  constructor(w, h) {
    super(w, h);
    this.bits = new Uint8Array(w * h);
    this.address = 0;
  }
  box(x, y, w, h, c) {
    for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++)
      for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) {
        const k = j * this.w + i;
        this.bits[k] = c === 2 ? this.bits[k] ^ 1 : c ? 1 : 0;
      }
  }
}

// The colour displays: what each library class sends to start them, and where it thinks the glass is in their memory.
// Commands and offsets as in Adafruit_ST7735, Adafruit_ST7789 and Adafruit_ILI9341.
// start: [command, data bytes, milliseconds to wait]. ways: the memory access byte for the rotations 0 to 3.
const start = way => [
  [0x01, [], 150],
  [0x11, [], 150],
  [0x3a, [0x55], 10],
  [0x36, [way], 0],
  [0x13, [], 10],
  [0x29, [], 100],
];
const SITRONIX = [0xc0, 0xa0, 0x00, 0x60];
export const ST7735 = {
  begin: 'initR(INITR_BLACKTAB)',
  glass: [128, 160],
  start: start(0xc0),
  // which tab the protective film had: 0 is green, 1 is red, 2 is black
  setUp: tab => ({
    ways: tab === 2 ? SITRONIX : SITRONIX.map(way => way | 8),
    offsets: Array(4).fill(tab === 0 ? [2, 1] : [0, 0]),
  }),
};
export const ST7789 = {
  begin: 'init(240, 240)',
  glass: [240, 320],
  start: [...start(0xc0), [0x21, [], 10]],
  setUp(w, h) {
    const x = (240 - w) >> 1,
      odd = (241 - w) >> 1,
      [y, y2] = w === 240 && h === 240 ? [80, 0] : [(320 - h) >> 1, (320 - h) >> 1];
    return {
      glass: [w, h],
      ways: SITRONIX,
      offsets: [
        [odd, y],
        [x, y],
        [x, y2],
        [odd, y2],
      ],
    };
  },
};
export const ILI9341 = {
  begin: 'begin()',
  glass: [240, 320],
  start: start(0x48),
  setUp: () => ({ ways: [0x48, 0x28, 0x88, 0xe8], offsets: Array(4).fill([0, 0]) }),
};

// Clock cycles for a byte. The graphicstest of the library fills a screen at 3.8 us a pixel on a 12 MHz board. Without the
// SPI hardware every bit is three calls that change a pin, about 60 cycles.
// The slow figure, for pins switched by the program, is an estimate.
const FAST = 22,
  SLOW = 500;
export class ColourCanvas extends Canvas {
  constructor(chip, pins) {
    super(...chip.glass);
    Object.assign(this, { chip, pins, screens: null, turn: 0, spent: 0 });
    this.cost = pins.sck === undefined ? FAST : SLOW;
  }
  setUp(...values) {
    Object.assign(this, { glass: this.chip.glass }, this.chip.setUp(...values));
    this.rotate(0);
  }
  rotate(turn) {
    this.turn = turn & 3;
    this.send(0x36, this.ways[this.turn]);
    [this.w, this.h] = this.turn & 1 ? [...this.glass].reverse() : this.glass;
  }
  send(command, ...data) {
    this.spent += (1 + data.length) * this.cost;
    for (const { device, ready } of this.screens || [])
      if (ready()) {
        device.take(command, false);
        for (const byte of data) device.take(byte, true);
      }
  }
  // the colours of a rectangle, row by row; one number paints it all
  box(x, y, w, h, colours) {
    const [x0, y0] = [Math.max(0, x), Math.max(0, y)],
      [x1, y1] = [Math.min(this.w, x + w) - 1, Math.min(this.h, y + h) - 1];
    if (x1 < x0 || y1 < y0) return;
    const [dx, dy] = this.offsets[this.turn],
      [left, top] = this.turn & 1 ? [dy, dx] : [dx, dy],
      two = n => [n >> 8, n & 255];
    this.send(0x2a, ...two(x0 + left), ...two(x1 + left));
    this.send(0x2b, ...two(y0 + top), ...two(y1 + top));
    this.send(0x2c);
    this.spent += (x1 - x0 + 1) * (y1 - y0 + 1) * 2 * this.cost;
    for (const { device, ready } of this.screens || [])
      if (ready())
        for (let j = y0; j <= y1; j++)
          for (let i = x0; i <= x1; i++) {
            const colour = colours.length ? colours[(j - y) * w + i - x] : colours;
            device.take(colour >> 8, true);
            device.take(colour & 255, true);
          }
  }
}
