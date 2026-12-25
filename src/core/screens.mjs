// Displays that listen to plain signal pins of the Arduino. edge(pin, high) tells one that a pin changed.
import { CharacterDisplay } from './lcd.mjs';

// `level` gives the voltage of a pin against ground, `wired` whether it is connected at all.
class ParallelLcd extends CharacterDisplay {
  constructor(id, { level, wired }) {
    super(...(/2004/.test(id) ? [20, 4] : [16, 2]));
    this.level = level;
    // Without a low voltage on this pin the letters are there, but too pale to see.
    this.contrast =
      wired.has('VO') || wired.has('V0')
        ? () => level('VDD') - level(wired.has('VO') ? 'VO' : 'V0') > 3.5
        : () => false;
    this.lit = false;
  }
  edge(pin, high) {
    if (pin !== 'E' || high || this.level('RW') > 2) return;
    const bit = name => (this.level(name) > 2 ? 1 : 0);
    let data = 0;
    for (let i = 7; i >= 0; i--) data = (data << 1) | bit('D' + i);
    this.take(data, bit('RS'));
  }
  // called now and then: light and contrast are plain voltages
  look() {
    const lit = this.level('A') - this.level('K') > 2,
      clear = this.contrast();
    if (lit !== this.lit || clear !== this.clear) this.version++;
    this.lit = lit;
    this.clear = clear;
  }
  get light() {
    return this.lit;
  }
  lines() {
    return this.clear ? super.lines() : super.lines().map(line => ' '.repeat(line.length));
  }
}

// Four digits. Two wires that look like I2C without addresses; it answers each byte by pulling DIO down.
class Tm1637 {
  constructor(_, { level, drive }) {
    this.level = level;
    this.drive = drive;
    this.digits = [0, 0, 0, 0];
    this.bright = -1;
    this.colon = true;
    this.at = 0;
    this.fixed = false;
    this.version = 0;
    this.busy = false;
  }
  edge(pin, high) {
    const clock = this.level('CLK') > 2;
    if (pin === 'DIO') {
      if (!clock) return;
      this.busy = !high; // falls: a message starts, rises: it ends
      this.bits = 0;
      this.byte = 0;
      this.first = true;
      return;
    }
    if (!this.busy) return;
    if (high) {
      if (this.bits < 8 && this.level('DIO') > 2) this.byte |= 1 << this.bits;
      this.bits++;
    } else if (this.bits === 8) {
      this.take(this.byte);
      this.drive('DIO', false);
    } else if (this.bits > 8) {
      this.drive('DIO', null);
      this.bits = 0;
      this.byte = 0;
    }
  }
  take(byte) {
    this.version++;
    if (!this.first) {
      if (this.at < 4) this.digits[this.at] = byte;
      if (!this.fixed) this.at++;
      return;
    }
    this.first = false;
    if (byte >> 6 === 1) this.fixed = !!(byte & 4);
    else if (byte >> 6 === 3) this.at = byte & 7;
    else if (byte >> 6 === 2) this.bright = byte & 8 ? byte & 7 : -1;
  }
  segments() {
    return this.bright < 0 ? [0, 0, 0, 0] : this.digits;
  }
}

// 8 x 8 dots, or eight digits: sixteen bits, taken over when CS goes up
const CODE_B = [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x01, 0x4f, 0x37, 0x0e, 0x67, 0];
class Max7219 {
  constructor(_, { level }) {
    this.level = level;
    this.rows = new Uint8Array(8);
    this.decode = 0;
    this.limit = 7;
    this.on = false;
    this.test = false;
    this.word = 0;
    this.version = 0;
  }
  edge(pin, high) {
    if (!high) return;
    if (pin === 'CLK') this.word = ((this.word << 1) | (this.level('DIN') > 2 ? 1 : 0)) & 0xffff;
    if (pin !== 'CS') return;
    const register = (this.word >> 8) & 15,
      data = this.word & 255;
    this.version++;
    if (register >= 1 && register <= 8) this.rows[register - 1] = data;
    else if (register === 9) this.decode = data;
    else if (register === 11) this.limit = data & 7;
    else if (register === 12) this.on = !!(data & 1);
    else if (register === 15) this.test = !!(data & 1);
  }
  // one byte per row, the leftmost dot is the highest bit
  dots() {
    if (this.test) return Array(8).fill(255);
    return Array.from(this.rows, (row, i) => {
      if (!this.on || i > this.limit) return 0;
      return (this.decode >> i) & 1 ? CODE_B[row & 15] | (row & 128) : row;
    });
  }
}

// WS2812B LEDs in a row: 24 bits for each, green first. A long high is a 1, and a pause shows what has come.
class Strip {
  constructor(_, { value }) {
    this.count = Math.max(1, Math.min(144, parseInt(value) || 8));
    this.colours = Array(this.count).fill(0);
    this.version = 0;
    this.bits = [];
  }
  edge(_, high, now) {
    if (high) {
      if (now - this.fell > 4e-5) this.bits = [];
      this.rose = now;
      return;
    }
    this.bits.push(now - this.rose > 5.5e-7 ? 1 : 0);
    this.fell = now;
  }
  look(now) {
    if (this.bits.length < 24 || now - this.fell < 4e-5) return;
    const colours = [];
    for (let i = 0; i + 24 <= this.bits.length; i += 24) {
      const [green, red, blue] = [0, 8, 16].map(at =>
        this.bits.slice(i + at, i + at + 8).reduce((n, bit) => n * 2 + bit, 0),
      );
      colours.push((red << 16) | (green << 8) | blue);
    }
    this.bits = [];
    this.show(colours);
  }
  // colours: 0xRRGGBB for each LED; those beyond the end of the data keep theirs
  show(colours) {
    colours.slice(0, this.count).forEach((colour, i) => (this.colours[i] = colour));
    this.version++;
  }
}

// Clock chip on three wires of its own: a command byte, then the data, the lowest bit first.
const bcd = n => (Math.floor(n / 10) << 4) | (n % 10),
  plain = b => (b >> 4) * 10 + (b & 15);
class Ds1302 {
  constructor(_, { level, drive }) {
    this.level = level;
    this.drive = drive;
    this.offset = 0; // from the computer's clock
    this.halted = null; // the time it stopped at
    this.locked = false;
    this.ram = new Uint8Array(31);
    this.version = 0;
    this.busy = false;
  }
  time() {
    return this.halted ?? Date.now() + this.offset;
  }
  // seconds, minutes, hours, date, month, day, year, write protect
  clock() {
    const d = new Date(this.time()),
      fields = [d.getSeconds(), d.getMinutes(), d.getHours(), d.getDate(), d.getMonth() + 1, d.getDay() + 1];
    return [...fields, d.getFullYear() % 100].map(bcd).concat(this.locked ? 128 : 0);
  }
  edge(pin, high) {
    if (pin === 'CE') {
      this.busy = high;
      this.command = null;
      this.byte = this.bits = 0;
      this.drive('IO', null);
      return;
    }
    if (pin !== 'SCLK' || !this.busy) return;
    const reading = this.command !== null && this.command & 1;
    if (!high) {
      if (reading) this.drive('IO', !!((this.byte >> this.bits++) & 1));
      if (this.bits === 8) this.next = true;
      return;
    }
    if (reading) {
      if (this.next) this.load();
      return;
    }
    if (this.level('IO') > 2) this.byte |= 1 << this.bits;
    if (++this.bits < 8) return;
    if (this.command === null) this.begin(this.byte);
    else this.store(this.byte);
  }
  begin(command) {
    this.byte = this.bits = 0;
    if (!(command & 128)) return;
    this.command = command;
    this.memory = !!(command & 64);
    this.burst = ((command >> 1) & 31) === 31;
    this.at = this.burst ? 0 : (command >> 1) & 31;
    this.snap = this.clock();
    if (command & 1) this.load();
  }
  // the next byte to send
  load() {
    this.byte = (this.memory ? this.ram : this.snap)[this.at] ?? 0;
    this.bits = 0;
    this.next = false;
    if (this.burst) this.at++;
  }
  store(byte) {
    const at = this.at;
    if (this.burst) this.at++;
    this.byte = this.bits = 0;
    this.version++;
    if (!this.memory && at === 7) this.locked = !!(byte & 128);
    else if (this.locked) return;
    else if (this.memory) this.ram[at] = byte;
    else this.set(at, byte);
  }
  set(at, byte) {
    if (at > 6) return;
    const now = this.time(),
      d = new Date(now);
    if (at === 0) d.setSeconds(plain(byte & 127));
    if (at === 1) d.setMinutes(plain(byte));
    if (at === 2) d.setHours(plain(byte & 63));
    if (at === 3) d.setDate(plain(byte));
    if (at === 4) d.setMonth(plain(byte) - 1);
    if (at === 6) d.setFullYear(2000 + plain(byte));
    const stop = at === 0 ? !!(byte & 128) : this.halted !== null;
    this.halted = stop ? d.getTime() : null;
    this.offset = d.getTime() - Date.now();
  }
}

export const SCREENS = [
  { test: /^lcd-(1602|2004)$/, kind: 'lcd', Make: ParallelLcd, supply: 'VDD', ground: 'VSS', held: [] },
  { test: /^tm1637-display$/, kind: 'digits', Make: Tm1637, supply: 'VCC', ground: 'GND', held: ['CLK', 'DIO'] },
  { test: /^max7219-matrix$/, kind: 'dots', Make: Max7219, supply: 'VCC', ground: 'GND', held: [] },
  { test: /^ws2812b-strip$/, kind: 'strip', Make: Strip, supply: '+5V', ground: 'GND', held: [] },
  { test: /^ds1302$/, kind: 'clock', Make: Ds1302, supply: 'VCC2', ground: 'GND', held: [], driven: ['IO'] },
].map(model => ({ driven: ['DIO'], knobs: [], ...model }));
