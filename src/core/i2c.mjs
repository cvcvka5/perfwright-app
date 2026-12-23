// I2C for the emulated Arduino: the bus, displays and clocks.
// A device has write(byte) and read(), and optionally start(write) and stop(). It is addressed only when wired and powered.
import { isGround } from './names.mjs';
import { EXPANDERS } from './expanders.mjs';
import { CharacterDisplay } from './lcd.mjs';
import { SENSORS } from './sensors.mjs';

// 128 x 64 OLED. The SH1106 has the same commands for what is used here, but 132 columns and no automatic addressing modes.
class Oled {
  constructor(sh) {
    this.sh = sh;
    this.width = sh ? 132 : 128;
    this.ram = new Uint8Array(132 * 8);
    this.on = false;
    this.invert = false;
    this.all = false;
    this.remap = false;
    this.flip = false;
    this.mode = sh ? 2 : 2;
    this.col = this.page = 0;
    this.cols = [0, 127];
    this.pages = [0, 7];
    this.args = [];
    this.need = 0;
    this.line = 0;
    this.version = 0;
  }
  start() {
    this.control = true;
  }
  write(b) {
    if (this.control) {
      this.data = !!(b & 0x40);
      this.single = !!(b & 0x80);
      this.control = false;
      return true;
    }
    if (this.data) this.pixel(b);
    else this.command(b);
    if (this.single) this.control = true;
    return true;
  }
  read() {
    return this.on ? 0 : 0x40;
  }
  pixel(b) {
    this.ram[this.page * 132 + this.col] = b;
    this.version++;
    if (this.mode === 2) {
      this.col = Math.min(this.width - 1, this.col + 1);
      return;
    }
    const [c0, c1] = this.cols,
      [p0, p1] = this.pages,
      step = () => {
        this.page = this.page >= p1 ? p0 : this.page + 1;
      },
      side = () => {
        this.col = this.col >= c1 ? c0 : this.col + 1;
      };
    if (this.mode === 1) {
      const end = this.page >= p1;
      step();
      if (end) side();
    } else {
      const end = this.col >= c1;
      side();
      if (end) step();
    }
  }
  command(b) {
    this.version++;
    if (this.need) {
      this.args.push(b);
      if (--this.need) return;
      const [c, x, y] = this.args;
      if (c === 0x20 && !this.sh) this.mode = Math.min(2, x & 3);
      if (c === 0x21 && !this.sh) {
        this.cols = [x & 127, y & 127];
        this.col = x & 127;
      }
      if (c === 0x22 && !this.sh) {
        this.pages = [x & 7, y & 7];
        this.page = x & 7;
      }
      return;
    }
    const args = {
      0x20: 1,
      0x21: 2,
      0x22: 2,
      0x81: 1,
      0x8d: 1,
      0xa3: 2,
      0xa8: 1,
      0xad: 1,
      0xd3: 1,
      0xd5: 1,
      0xd9: 1,
      0xda: 1,
      0xdb: 1,
      0x26: 6,
      0x27: 6,
      0x29: 5,
      0x2a: 5,
    }[b];
    if (args && !(this.sh && b < 0x40)) {
      this.args = [b];
      this.need = args;
      return;
    }
    if (b < 0x10) this.col = (this.col & 0xf0) | b;
    else if (b < 0x20) this.col = (this.col & 15) | ((b & 15) << 4);
    else if (b >= 0x40 && b < 0x80) this.line = b & 63;
    else if (b >= 0xb0 && b < 0xb8) this.page = b & 7;
    else if (b === 0xa0 || b === 0xa1) this.remap = b === 0xa1;
    else if (b === 0xc0 || b === 0xc8) this.flip = b === 0xc8;
    else if (b === 0xa4 || b === 0xa5) this.all = b === 0xa5;
    else if (b === 0xa6 || b === 0xa7) this.invert = b === 0xa7;
    else if (b === 0xae || b === 0xaf) this.on = b === 0xaf;
    this.col = Math.min(this.col, this.width - 1);
  }
  // lit pixel at x, y as seen on the module with its pins on top
  lit(x, y) {
    if (!this.on) return false;
    const c = (this.remap ? x : 127 - x) + (this.sh ? 2 : 0),
      r = ((this.flip ? y : 63 - y) + this.line) & 63;
    return this.all || !!((this.ram[(r >> 3) * 132 + c] >> (r & 7)) & 1) !== this.invert;
  }
}

// The PCF8574 behind a character display: P0 RS, P1 RW, P2 E, P3 light, P4 to P7 data
class Backpack extends CharacterDisplay {
  constructor() {
    super(16, 2);
    this.port = 0xff;
  }
  write(b) {
    if (this.port & 4 && !(b & 4) && !(this.port & 2)) this.take(this.port & 0xf0, this.port & 1);
    if ((this.port ^ b) & 8) this.version++;
    this.port = b;
    return true;
  }
  read() {
    return this.port;
  }
  get light() {
    return !!(this.port & 8);
  }
}

// DS1307 and DS3231: seconds, minutes, hours, weekday, date, month, year in BCD. Starts at the computer's time and can be set.
class Clock {
  constructor(now = () => Date.now()) {
    this.now = now;
    this.offset = 0;
    this.at = 0;
    this.extra = new Uint8Array(64);
  }
  start(write) {
    this.first = write;
    const d = new Date(this.now() + this.offset);
    this.set = null;
    this.snap = [
      d.getSeconds(),
      d.getMinutes(),
      d.getHours(),
      d.getDay() + 1,
      d.getDate(),
      d.getMonth() + 1,
      d.getFullYear() % 100,
    ].map(n => (Math.floor(n / 10) << 4) | (n % 10));
  }
  write(b) {
    if (this.first) {
      this.at = b & 63;
      this.first = false;
    } else {
      if (this.at < 7) (this.set ||= [...this.snap])[this.at] = b;
      else this.extra[this.at] = b;
      this.at = (this.at + 1) & 63;
    }
    return true;
  }
  read() {
    const v = this.at < 7 ? this.snap[this.at] : this.extra[this.at];
    this.at = (this.at + 1) & 63;
    return v;
  }
  stop() {
    if (!this.set) return;
    const n = b => (b >> 4) * 10 + (b & 15),
      [s, m, h, , d, mo, y] = this.set;
    this.offset = new Date(2000 + n(y), n(mo & 31) - 1, n(d), n(h & 63), n(m), n(s & 127)).getTime() - this.now();
    this.set = null;
  }
}

// Displays and clocks; the rest is in sensors.mjs and expanders.mjs. Address: the usual one of the module, or how a pin of it decides.
const MODELS = [
  [/^ssd1306-i2c/, 0x3c, 'oled', () => new Oled(false)],
  [/^sh1106-oled$/, 0x3c, 'oled', () => new Oled(true)],
  [/^lcd-1602-i2c$/, 0x27, 'lcd', () => new Backpack()],
  [/^(ds1307|ds3231)(-|$)/, 0x68, 'clock', (_, now) => new Clock(now)],
].map(([test, address, kind, make]) => ({ test, address, kind, make, knobs: [] }));
// { address, kind, make(see, now), knobs } for a part, or undefined
export const i2cModel = id => [...MODELS, ...SENSORS, ...EXPANDERS].find(({ test }) => test.test(id));

// Is this pin of a part its I2C data or clock? 'SDA', 'SCL' or null. Displays and card readers on SPI use the same
// letters for other things, and the sensors that can do both print SDI and SCK.
export function busPin(def, name) {
  if (/^st77/.test(def.id) || def.pins.some(pin => /^(MOSI|DC)$/.test(pin.name))) return null;
  const both = i2cModel(def.id);
  if (/SDA/i.test(name) || (both && name === 'SDI')) return 'SDA';
  return /SCL(?!K)/i.test(name) || (both && name === 'SCK') ? 'SCL' : null;
}

// the address a part has in a finished circuit. netOf(pattern): the net of its pin with a name like that
export function addressOn({ address }, netOf) {
  if (typeof address === 'number') return address;
  if (address.pins)
    return (
      address.base + address.pins.reduce((sum, pin, i) => sum + (netOf(pin) && !isGround(netOf(pin)) ? 1 << i : 0), 0)
    );
  const net = netOf(address.pin);
  if (!net) return address.open;
  if (net === netOf(/^SD[AI]/)) return address.sda;
  if (net === netOf(/^SC[LK]/)) return address.scl;
  return isGround(net) ? address.low : address.high;
}

// The bus as avr8js wants it. devices: [{ address, device, ready() }]; ready says whether it is wired to the bus and has power.
export class Bus {
  constructor(twi, devices) {
    this.twi = twi;
    this.devices = devices;
    this.active = [];
  }
  start() {
    this.twi.completeStart();
  }
  stop() {
    for (const d of this.active) d.device.stop?.();
    this.active = [];
    this.twi.completeStop();
  }
  connectToSlave(address, write) {
    for (const d of this.active) d.device.stop?.();
    this.active = this.devices.filter(d => d.address === address && d.ready());
    for (const d of this.active) d.device.start?.(write);
    this.twi.completeConnect(this.active.length > 0);
  }
  writeByte(b) {
    let ack = false;
    for (const d of this.active) ack = d.device.write(b) || ack;
    this.twi.completeWrite(ack);
  }
  readByte() {
    let v = 255;
    for (const d of this.active) v &= d.device.read();
    this.twi.completeRead(v);
  }
}
