// The controllers of colour displays on SPI: ST7735, ST7789 and ILI9341. Takes commands and pixels, keeps the picture.
// Commands from the data sheets of Sitronix and Ilitek, which share them. Reading back is left out.

// size: the memory of the chip. view: the part of it behind the glass, as left, top, width, height.
// bgr, inverted, mirrored: what the glass needs to look right. pins: what the module calls them. dark: no light while its light pin is loose
const PANELS = [
  {
    test: /^st7735-tft-18$/, // as Adafruit_ST7735 expects it for INITR_BLACKTAB
    size: [128, 160],
    view: [0, 0, 128, 160],
    pins: { cs: 'CS', dc: 'A0', rst: 'RESET', sck: 'SCK', mosi: 'SDA', light: 'LED' },
    supply: 'VCC',
    dark: true,
  },
  {
    test: /^st7789-13$/,
    size: [240, 320],
    view: [0, 0, 240, 240],
    inverted: true,
    pins: { cs: 'CS', dc: 'DC', rst: 'RES', sck: 'SCL', mosi: 'SDA', light: 'BLK' },
    supply: 'VCC',
  },
  {
    test: /^adafruit-tft-1-14$/,
    size: [240, 320],
    view: [52, 40, 135, 240],
    inverted: true,
    pins: { cs: 'TFTCS', dc: 'DC', rst: 'RST', sck: 'SCK', mosi: 'MOSI', light: 'LIT' },
    supply: 'VIN',
  },
  {
    test: /^adafruit-ili9341-tft$/,
    size: [240, 320],
    view: [0, 0, 240, 320],
    bgr: true,
    mirrored: true,
    pins: { cs: 'CS', dc: 'D/C', rst: 'RST', sck: 'CLK', mosi: 'MOSI', light: 'Lite' },
    supply: 'Vin',
  },
];
const panelOf = id => PANELS.find(({ test }) => test.test(id));
const [MY, MX, MV, BGR] = [0x80, 0x40, 0x20, 0x08];

export class Tft {
  constructor(id, { level, wired }) {
    Object.assign(this, panelOf(id));
    this.level = level;
    this.lit = !this.dark;
    this.hasLight = wired.has(this.pins.light);
    this.ram = new Uint16Array(this.size[0] * this.size[1]);
    this.version = 0;
    this.taken = 0; // bytes so far
    this.reset();
  }
  reset() {
    this.awake = this.on = this.flipped = false;
    this.way = 0;
    this.format = 6;
    this.columns = [0, this.size[0] - 1];
    this.rows = [0, this.size[1] - 1];
    this.command = 0;
    this.got = [];
    this.count = 0;
    this.version++;
  }
  edge(pin, high) {
    const { cs, rst, sck, mosi, dc } = this.pins;
    if (pin === rst && !high) this.reset();
    if (pin === cs) this.count = 0;
    if (pin !== sck || !high || this.level(cs) > 2) return;
    this.byte = ((this.byte << 1) | (this.level(mosi) > 2 ? 1 : 0)) & 255;
    if (++this.count < 8) return;
    this.count = 0;
    this.take(this.byte, this.level(dc) > 2);
  }
  // the rest of a long transfer, without its pins
  feed(bytes) {
    const data = this.level(this.pins.dc) > 2;
    for (const byte of bytes) this.take(byte, data);
  }
  // whether the usual commands arrived as commands, and their data as data
  get started() {
    return this.on && this.awake && this.format === 5;
  }
  // now and then: the light is a plain voltage
  look() {
    const lit = this.hasLight ? this.level(this.pins.light) > 2 : !this.dark;
    if (lit !== this.lit) this.version++;
    this.lit = lit;
  }
  take(byte, data) {
    this.taken++;
    if (!data) return this.start(byte);
    if (this.command === 0x2c) {
      this.got.push(byte);
      if (this.format === 5 && this.got.length === 2) this.dot((this.got[0] << 8) | byte);
      else if (this.format === 6 && this.got.length === 3)
        this.dot(((this.got[0] & 0xf8) << 8) | ((this.got[1] & 0xfc) << 3) | (byte >> 3));
      else return;
      this.got = [];
      return;
    }
    this.got.push(byte);
    const [a, b, c, d] = this.got;
    if (this.command === 0x36) this.way = a;
    else if (this.command === 0x3a) this.format = a & 7;
    else if ((this.command === 0x2a || this.command === 0x2b) && this.got.length === 4)
      this[this.command === 0x2a ? 'columns' : 'rows'] = [(a << 8) | b, (c << 8) | d];
    else return;
    this.version++;
  }
  start(command) {
    this.command = command;
    this.got = [];
    if (command === 0x01) this.reset();
    else if (command === 0x10 || command === 0x11) this.awake = command === 0x11;
    else if (command === 0x20 || command === 0x21) this.flipped = command === 0x21;
    else if (command === 0x28 || command === 0x29) this.on = command === 0x29;
    else if (command === 0x2c) [this.x, this.y] = [this.columns[0], this.rows[0]];
    else return;
    this.version++;
  }
  // where a column and row of the program are in the memory
  place(x, y) {
    const [w, h] = this.size,
      [column, row] = this.way & MV ? [y, x] : [x, y];
    if (column < 0 || row < 0 || column >= w || row >= h) return -1;
    return (this.way & MY ? h - 1 - row : row) * w + (this.way & MX ? w - 1 - column : column);
  }
  dot(colour) {
    const at = this.place(this.x, this.y);
    if (at >= 0) this.ram[at] = colour;
    if (++this.x > this.columns[1]) {
      this.x = this.columns[0];
      if (++this.y > this.rows[1]) this.y = this.rows[0];
    }
    this.version++;
  }
  // What is on the glass, seen the way up the program writes: { width, height, pixels: red, green, blue, 255 for each }
  picture() {
    const [left, top, w, h] = this.view,
      turned = this.way & MV,
      [width, height] = turned ? [h, w] : [w, h],
      // an odd number of turns and flips more than the glass has shows writing from behind
      behind = ((!!(this.way & MX) !== !!(this.way & MY)) !== !!turned) !== !!this.mirrored,
      pixels = new Uint8ClampedArray(width * height * 4).fill(255),
      shown = this.on && this.awake && this.lit,
      swapped = !!(this.way & BGR) !== !!this.bgr,
      negative = this.flipped !== !!this.inverted;
    for (let y = 0, k = 0; y < height; y++)
      for (let x = 0; x < width; x++, k += 4) {
        const across = behind ? width - 1 - x : x;
        let [column, row] = turned ? [y, across] : [across, y];
        if (this.way & MX) column = w - 1 - column;
        if (this.way & MY) row = h - 1 - row;
        let colour = shown ? this.ram[(top + row) * this.size[0] + left + column] : 0;
        if (shown && negative) colour ^= 0xffff;
        const red = (colour >> 11) * 8.226,
          blue = (colour & 31) * 8.226;
        pixels[k] = swapped ? blue : red;
        pixels[k + 1] = ((colour >> 5) & 63) * 4.048;
        pixels[k + 2] = swapped ? red : blue;
      }
    return { width, height, pixels };
  }
}
export const TFTS = PANELS.map(({ test, supply }) => ({
  test,
  kind: 'tft',
  Make: Tft,
  supply,
  ground: 'GND',
  held: [],
  driven: [],
  knobs: [],
}));
