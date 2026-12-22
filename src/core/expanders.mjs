// I2C chips with pins of their own on the board: port expanders, EEPROMs and converters, down to their registers.
// `see.volts(pin)` measures one of their pins, `see.drive(pin, volts, ohms)` puts a voltage on it; null lets go.
const STRONG = 40;
const range = (count, make) => Array.from({ length: count }, (_, i) => make(i));

// PCF8574: a 1 is only a weak pull-up, so the same pin can be read
class Pcf8574 {
  constructor(see) {
    this.see = see;
    this.show(255);
  }
  show(byte) {
    this.byte = byte;
    range(8, i => ((byte >> i) & 1 ? this.see.drive(`P${i}`, 'supply', 50000) : this.see.drive(`P${i}`, 0, STRONG)));
  }
  write(byte) {
    this.show(byte);
    return true;
  }
  read() {
    return range(8, i => (this.see.volts(`P${i}`) > 2 ? 1 << i : 0)).reduce((sum, bit) => sum | bit, 0);
  }
}

// MCP23017: registers in pairs, A and then B
const DIRECTION = 0x00,
  INVERT = 0x02,
  PULL_UP = 0x0c,
  PORT = 0x12,
  LATCH = 0x14;
class Mcp23017 {
  constructor(see) {
    this.see = see;
    this.memory = new Uint8Array(0x16);
    this.memory[DIRECTION] = this.memory[DIRECTION + 1] = 255;
    this.at = 0;
  }
  start(write) {
    this.first = write;
  }
  write(byte) {
    if (this.first) {
      this.at = byte % 0x16;
      this.first = false;
      return true;
    }
    this.memory[(this.at & ~1) === PORT ? this.at + 2 : this.at] = byte;
    this.show(this.at & 1);
    this.next();
    return true;
  }
  next() {
    this.at = (this.at + 1) % 0x16;
  }
  show(port) {
    const get = register => this.memory[register + port];
    for (let i = 0; i < 8; i++) {
      const pin = `GP${'AB'[port]}${i}`,
        on = register => (get(register) >> i) & 1;
      if (!on(DIRECTION)) this.see.drive(pin, on(LATCH) ? 'supply' : 0, STRONG);
      else this.see.drive(pin, on(PULL_UP) ? 'supply' : null, 100000);
    }
  }
  read() {
    const at = this.at,
      port = at & 1;
    this.next();
    if ((at & ~1) !== PORT) return this.memory[at];
    const levels = range(8, i => (this.see.volts(`GP${'AB'[port]}${i}`) > 2 ? 1 << i : 0));
    return levels.reduce((sum, bit) => sum | bit, 0) ^ this.memory[INVERT + port];
  }
}

// 24LC64 and 24LC256: two address bytes, then data. Writing wraps around inside a page.
class Eeprom {
  constructor(see, size, page) {
    this.see = see;
    this.memory = new Uint8Array(size).fill(255);
    this.page = page;
    this.at = 0;
  }
  start(write) {
    this.head = write ? 0 : 2;
    if (write) this.next = 0;
  }
  write(byte) {
    if (this.head < 2) {
      this.next = (this.next << 8) | byte;
      if (++this.head === 2) this.at = this.next % this.memory.length;
      return true;
    }
    if (this.see.volts('WP') < 2) this.memory[this.at] = byte;
    this.at = (this.at & ~(this.page - 1)) | ((this.at + 1) & (this.page - 1));
    return true;
  }
  read() {
    const byte = this.memory[this.at];
    this.at = (this.at + 1) % this.memory.length;
    return byte;
  }
}

// MCP4725: 12 bits, as two bytes at once or after a command
class Mcp4725 {
  constructor(see) {
    this.see = see;
    this.code = 2048;
    this.show();
  }
  show() {
    this.see.drive('VOUT', ['share', this.code / 4096], 1);
  }
  start(write) {
    this.got = [];
    this.out = write ? [] : [0xc0, this.code >> 4, (this.code & 15) << 4];
  }
  write(byte) {
    this.got.push(byte);
    const [first, second, third] = this.got;
    if (first >> 6 === 0 && this.got.length === 2) this.code = ((first & 15) << 8) | second;
    else if (first >> 6 !== 0 && this.got.length === 3) this.code = (second << 4) | (third >> 4);
    else return true;
    this.show();
    return true;
  }
  read() {
    return this.out.shift() ?? 255;
  }
}

// PCF8591: four inputs and one output, 8 bits against VREF. A read gives the result of the measurement before.
class Pcf8591 {
  constructor(see) {
    this.see = see;
    this.control = 0;
    this.last = 128;
  }
  start(write) {
    this.first = write;
    if (!write) this.channel = this.control & 3;
  }
  write(byte) {
    if (this.first) this.control = byte;
    else if (this.control & 0x40) this.see.drive('AOUT', (this.see.volts('VREF') * byte) / 256, 100);
    this.first = false;
    return true;
  }
  read() {
    const before = this.last,
      full = this.see.volts('VREF') || 1;
    this.last = Math.max(0, Math.min(255, Math.round((this.see.volts(`AIN${this.channel}`) / full) * 255)));
    if (this.control & 4) this.channel = (this.channel + 1) & 3;
    return before;
  }
}

// `count` pins, A0 upwards, add to the address
const plus = (base, count) => ({ base, pins: range(count, i => new RegExp(`^A${i}$`)) });
const pins = (count, name) => range(count, i => name + i);
export const EXPANDERS = [
  [/^(adafruit-)?pcf8574(-qt)?$/, plus(0x20, 3), see => new Pcf8574(see), pins(8, 'P')],
  [/^mcp23017$/, plus(0x20, 3), see => new Mcp23017(see), [...pins(8, 'GPA'), ...pins(8, 'GPB')]],
  [/^24lc256$/, plus(0x50, 3), see => new Eeprom(see, 32768, 64), []],
  [/^24lc64$/, plus(0x50, 3), see => new Eeprom(see, 8192, 32), []],
  [/^adafruit-mcp4725$/, plus(0x62, 1), see => new Mcp4725(see), ['VOUT']],
  [/^pcf8591$/, plus(0x48, 3), see => new Pcf8591(see), ['AOUT']],
].map(([test, address, make, driven]) => ({ test, address, make, driven, kind: 'expander', knobs: [] }));
