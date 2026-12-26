// I2C sensors for the emulated Arduino, down to their registers, so code for the real chip reads them.
// Each gets `see`: see(name) is what the sensor measures now, and volts(pin) the voltage on one of its own pins.

// Registers with an address that moves on by itself: the first byte written picks one, more bytes fill them.
class Registers {
  start(write) {
    this.first = write;
    if (!write) this.sample();
  }
  sample() {} // called before the values are read
  write(byte) {
    if (this.first) {
      this.at = byte;
      this.first = false;
    } else this.set(this.at++ & 255, byte);
    return true;
  }
  set(at, byte) {
    this.memory[at] = byte;
  }
  read() {
    return this.memory[this.at++ & 255];
  }
  // a number over several bytes, the highest first
  put(at, value, bytes = 2) {
    for (let i = bytes - 1; i >= 0; i--) {
      this.memory[at + i] = value & 255;
      value = Math.floor(value / 256);
    }
  }
  constructor(see) {
    this.see = see;
    this.memory = new Uint8Array(256);
    this.at = 0;
  }
}

// ---- BMP280 and BME280: air pressure, temperature, and with the E humidity ----
// Trimming values of the example in the BMP280 datasheet. Those for humidity are common ones.
const TRIM = { T: [27504, 26435, -1000], P: [36477, -10685, 3024, 2855, 140, -7, 15500, -14600, 6000] };
const TRIM_H = { H1: 75, H2: 362, H3: 0, H4: 313, H5: 50, H6: 30 };
// the formulas of the datasheet: raw numbers to degrees, pascal and percent
export function bme280Values(rawT, rawP, rawH) {
  const [T1, T2, T3] = TRIM.T,
    [P1, P2, P3, P4, P5, P6, P7, P8, P9] = TRIM.P,
    { H1, H2, H3, H4, H5, H6 } = TRIM_H;
  const fine = (rawT / 16384 - T1 / 1024) * T2 + (rawT / 131072 - T1 / 8192) ** 2 * T3;
  let a = fine / 2 - 64000,
    b = (a * a * P6) / 32768 + a * P5 * 2;
  b = b / 4 + P4 * 65536;
  a = (1 + ((P3 * a * a) / 524288 + P2 * a) / 524288 / 32768) * P1;
  let p = ((1048576 - rawP - b / 4096) * 6250) / a;
  p += ((P9 * p * p) / 2147483648 + (p * P8) / 32768 + P7) / 16;
  let h = fine - 76800;
  h = (rawH - (H4 * 64 + (H5 / 16384) * h)) * ((H2 / 65536) * (1 + (H6 / 67108864) * h * (1 + (H3 / 67108864) * h)));
  return { t: fine / 5120, p, h: Math.max(0, Math.min(100, h * (1 - (H1 * h) / 524288))) };
}
// the raw number that gives a value, found by halving the range
function rawFor(value, top, read) {
  let low = 0,
    high = top;
  const rising = read(high) > read(low);
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (read(middle) < value === rising) low = middle;
    else high = middle;
  }
  return Math.abs(read(low) - value) < Math.abs(read(high) - value) ? low : high;
}
class Air extends Registers {
  constructor(see, humid) {
    super(see);
    this.humid = humid;
    this.reset();
  }
  reset() {
    this.memory.fill(0);
    this.memory[0xd0] = this.humid ? 0x60 : 0x58;
    const words = [...TRIM.T, ...TRIM.P];
    words.forEach((word, i) => {
      this.memory[0x88 + 2 * i] = word & 255;
      this.memory[0x89 + 2 * i] = (word >> 8) & 255;
    });
    for (const at of [0xf7, 0xfa]) this.put(at, 0x800000, 3);
    if (!this.humid) return;
    const { H1, H2, H3, H4, H5, H6 } = TRIM_H;
    this.memory[0xa1] = H1;
    this.memory.set([H2 & 255, H2 >> 8, H3, H4 >> 4, (H4 & 15) | ((H5 & 15) << 4), H5 >> 4, H6], 0xe1);
    this.put(0xfd, 0x8000);
  }
  set(at, byte) {
    if (at === 0xe0 && byte === 0xb6) this.reset();
    else if (at === 0xf2 || at === 0xf4 || at === 0xf5) this.memory[at] = byte;
    if (at === 0xf4 && byte & 3) this.measure();
  }
  // asleep the old values stay; a forced measurement goes back to sleep by itself
  sample() {
    if ((this.memory[0xf4] & 3) === 3) this.measure();
  }
  measure() {
    const rawT = rawFor(this.see('temperature'), 1048575, raw => bme280Values(raw, 0, 0).t),
      rawP = rawFor(this.see('pressure') * 100, 1048575, raw => bme280Values(rawT, raw, 0).p);
    this.put(0xf7, rawP << 4, 3);
    this.put(0xfa, rawT << 4, 3);
    if (this.humid)
      this.put(
        0xfd,
        rawFor(this.see('humidity'), 65535, raw => bme280Values(rawT, rawP, raw).h),
      );
    if ((this.memory[0xf4] & 3) !== 3) this.memory[0xf4] &= ~3;
  }
}

// ---- MPU6050: which way is down, and how fast it turns ----
class Motion extends Registers {
  constructor(see) {
    super(see);
    this.memory[0x6b] = 0x40; // it starts asleep
    this.memory[0x75] = 0x68;
  }
  set(at, byte) {
    if (at === 0x6b && byte & 0x80) {
      this.memory.fill(0);
      this.memory[0x6b] = 0x40;
      this.memory[0x75] = 0x68;
    } else if (at !== 0x75) this.memory[at] = byte;
  }
  sample() {
    if (this.memory[0x6b] & 0x40) return;
    const roll = (this.see('roll') * Math.PI) / 180,
      pitch = (this.see('pitch') * Math.PI) / 180;
    const g = 16384 >> ((this.memory[0x1c] >> 3) & 3),
      turn = 131 / (1 << ((this.memory[0x1b] >> 3) & 3));
    const word = (at, value) => this.put(at, Math.max(-32768, Math.min(32767, Math.round(value))));
    word(0x3b, -Math.sin(pitch) * g);
    word(0x3d, Math.sin(roll) * Math.cos(pitch) * g);
    word(0x3f, Math.cos(roll) * Math.cos(pitch) * g);
    word(0x41, (this.see('temperature') - 36.53) * 340);
    word(0x43, 0);
    word(0x45, 0);
    word(0x47, this.see('turn') * turn);
  }
}

// ---- ADXL345: which way is down, low byte first ----
class Accel extends Registers {
  constructor(see) {
    super(see);
    this.memory[0x00] = 0xe5;
  }
  set(at, byte) {
    if (at) this.memory[at] = byte;
  }
  sample() {
    if (!(this.memory[0x2d] & 8)) return; // measuring is off until asked for
    const roll = (this.see('roll') * Math.PI) / 180,
      pitch = (this.see('pitch') * Math.PI) / 180,
      format = this.memory[0x31],
      // full resolution keeps 256 steps to a g at every range
      g = format & 8 ? 256 : 256 >> (format & 3);
    [-Math.sin(pitch), Math.sin(roll) * Math.cos(pitch), Math.cos(roll) * Math.cos(pitch)].forEach((value, i) => {
      const raw = Math.round(value * g);
      this.memory[0x32 + 2 * i] = raw & 255;
      this.memory[0x33 + 2 * i] = (raw >> 8) & 255;
    });
  }
}

// ---- VL53L0X: time of flight distance. Only the registers that start a measurement and read it ----
class Ranger extends Registers {
  constructor(see) {
    super(see);
    this.memory[0xc0] = 0xee;
  }
  set(at, byte) {
    if (at === 0xc0) return;
    this.memory[at] = byte;
    if (at === 0x00 && byte & 7) this.memory[0x13] = 7; // a result is ready at once
    if (at === 0x0b && !(this.memory[0x00] & 6)) this.memory[0x13] = 0;
  }
  sample() {
    const mm = this.see('distance');
    this.put(0x1e, mm > 1200 ? 8190 : Math.round(mm)); // beyond its reach it says 8190
  }
}

// ---- 16-bit registers: ADS1115 and INA219 ----
class Words {
  constructor(see) {
    this.see = see;
    this.at = 0;
    this.words = [];
  }
  start(write) {
    this.first = write;
    this.half = null;
    if (!write) this.out = this.value(this.at) & 65535;
    this.low = false;
  }
  write(byte) {
    if (this.first) {
      this.at = byte & 7;
      this.first = false;
    } else if (this.half === null) this.half = byte;
    else {
      this.put(this.at, (this.half << 8) | byte);
      this.half = null;
    }
    return true;
  }
  put(at, word) {
    this.words[at] = word;
  }
  value(at) {
    return this.words[at] || 0;
  }
  read() {
    const byte = this.low ? this.out & 255 : this.out >> 8;
    this.low = !this.low;
    return byte;
  }
}
// ADS1115: measures the voltages on A0 to A3 of the board itself
const PAIRS = [['A0', 'A1'], ['A0', 'A3'], ['A1', 'A3'], ['A2', 'A3'], ['A0'], ['A1'], ['A2'], ['A3']];
const RANGES = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256, 0.256, 0.256];
class Adc extends Words {
  constructor(see) {
    super(see);
    this.words = [0, 0x8583, 0x8000, 0x7fff];
  }
  put(at, word) {
    if (at === 1) {
      this.words[1] = word | 0x8000;
      if (word & 0x8000 || !(word & 0x100)) this.convert();
    } else if (at > 1) this.words[at] = word;
  }
  value(at) {
    if (at === 0 && !(this.words[1] & 0x100)) this.convert();
    return this.words[at & 3];
  }
  convert() {
    const [plus, minus] = PAIRS[(this.words[1] >> 12) & 7],
      volts = this.see.volts(plus) - (minus ? this.see.volts(minus) : 0);
    const steps = Math.round((volts / RANGES[(this.words[1] >> 9) & 7]) * 32768);
    this.words[0] = Math.max(-32768, Math.min(32767, steps)) & 65535;
  }
}
// INA219: the voltage across its 0.1 ohm resistor, and from VIN- to ground
export const INA219_OHMS = 0.1;
class Power extends Words {
  constructor(see) {
    super(see);
    this.words = [0x399f, 0, 0, 0, 0, 0];
  }
  put(at, word) {
    if (at === 0 && word & 0x8000) this.words = [0x399f, 0, 0, 0, 0, 0];
    else if (at === 0 || at === 5) this.words[at] = word;
  }
  value(at) {
    const most = 4000 << ((this.words[0] >> 11) & 3),
      across = Math.round((this.see.volts('VIN+') - this.see.volts('VIN-')) / 1e-5),
      shunt = Math.max(-most, Math.min(most, across));
    const bus = Math.max(0, Math.min(8000, Math.round(this.see.volts('VIN-') / 0.004))),
      current = Math.trunc((shunt * this.words[5]) / 4096);
    if (at === 1) return shunt;
    if (at === 2) return (bus << 3) | 2;
    if (at === 3) return Math.trunc(Math.abs(current * bus) / 5000);
    if (at === 4) return current;
    return this.words[at] || 0;
  }
}

// ---- humidity: AHT20 and SHT31 ----
const crc8 = bytes =>
  bytes.reduce((crc, byte) => {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 128 ? ((crc << 1) ^ 0x31) & 255 : crc << 1;
    return crc;
  }, 255);
class Aht20 {
  constructor(see) {
    this.see = see;
    this.data = [0x18, 0x80, 0, 8, 0, 0];
  }
  start(write) {
    if (write) this.got = [];
    else this.out = [...this.data, crc8(this.data)];
  }
  write(byte) {
    this.got.push(byte);
    if (this.got.length !== 3 || this.got[0] !== 0xac) return true;
    const h = Math.min(1048575, Math.round((this.see('humidity') / 100) * 1048576)),
      t = Math.min(1048575, Math.round(((this.see('temperature') + 50) / 200) * 1048576));
    this.data = [0x18, h >> 12, (h >> 4) & 255, ((h & 15) << 4) | (t >> 16), (t >> 8) & 255, t & 255];
    return true;
  }
  read() {
    return this.out.shift() ?? 255;
  }
}
class Sht31 {
  constructor(see) {
    this.see = see;
    this.out = [];
  }
  start(write) {
    if (write) this.got = [];
  }
  write(byte) {
    this.got.push(byte);
    if (this.got.length !== 2) return true;
    const word = value => [value >> 8, value & 255],
      checked = value => [...word(value), crc8(word(value))];
    const [high, low] = this.got;
    if (high === 0xf3 && low === 0x2d) this.out = checked(0);
    else if (high === 0x24 || high === 0x2c || high === 0xe0)
      this.out = [
        ...checked(Math.round(((this.see('temperature') + 45) / 175) * 65535)),
        ...checked(Math.round((this.see('humidity') / 100) * 65535)),
      ];
    return true;
  }
  read() {
    return this.out.shift() ?? 255;
  }
}

// ---- BH1750: any measurement command, then two bytes of lux x 1.2 ----
class Light {
  constructor(see) {
    this.see = see;
    this.at = 0;
    this.on = false;
  }
  start() {
    this.at = 0;
    if (this.on) this.raw = Math.min(65535, Math.round(this.see('light') * 1.2));
  }
  write(byte) {
    this.on = byte !== 0;
    return true;
  }
  read() {
    return this.on ? (this.at++ ? this.raw & 255 : this.raw >> 8) : 0;
  }
}

// ---- AS5600: the angle of a magnet, 4096 steps to a turn ----
class Angle extends Registers {
  sample() {
    const steps = Math.round((this.see('angle') / 360) * 4096) & 4095;
    this.memory[0x0b] = 0x20; // a magnet is there
    this.put(0x0c, steps); // raw
    this.put(0x0e, steps);
  }
}

// ---- HMC5883L: a compass held level in a field of 0.2 gauss along the ground and 0.4 down ----
const LSB_PER_GAUSS = [1370, 1090, 820, 660, 440, 390, 330, 230];
class Compass extends Registers {
  constructor(see) {
    super(see);
    this.memory.set([0x10, 0x20, 0x01]);
    this.memory.set([0x48, 0x34, 0x33], 0x0a); // "H43"
  }
  sample() {
    const scale = LSB_PER_GAUSS[this.memory[1] >> 5],
      heading = (this.see('heading') * Math.PI) / 180;
    const axes = [0.2 * Math.cos(heading), -0.4, 0.2 * Math.sin(heading)]; // the chip's order: X, Z, Y
    axes.forEach((gauss, i) => this.put(3 + 2 * i, Math.round(gauss * scale) & 0xffff));
    this.memory[9] = 1;
  }
}

// ---- TCS34725: every address goes with the command bit; clear, red, green and blue, low byte first ----
class Colour extends Registers {
  constructor(see) {
    super(see);
    this.memory[0x12] = 0x44;
  }
  write(byte) {
    if (!this.first) return super.write(byte);
    if (byte & 0x80) this.at = byte & 0x1f;
    this.first = false;
    return true;
  }
  sample() {
    const colours = ['red', 'green', 'blue'].map(name => this.see(name) * 4),
      clear = colours.reduce((sum, v) => sum + v, 0);
    [clear, ...colours].forEach((count, i) => {
      this.memory[0x14 + 2 * i] = count & 255;
      this.memory[0x15 + 2 * i] = count >> 8;
    });
    this.memory[0x13] = 1; // a reading is there
  }
}

// What the user can set: [name, label, lowest, highest, step, at the start]
const TEMPERATURE = ['temperature', '°C', -20, 60, 0.5, 21],
  HUMIDITY = ['humidity', '% humidity', 0, 100, 1, 45],
  PRESSURE = ['pressure', 'hPa', 950, 1050, 1, 1013];
const TILT = [
  ['roll', '° tilt sideways', -180, 180, 1, 0],
  ['pitch', '° tilt forward', -90, 90, 1, 0],
  ['turn', '°/s turning', -250, 250, 5, 0],
];
// Address pins: [pin, address when it is not connected, on ground, on the supply, on SDA, on SCL]
const byPin = (pin, open, low, high, sda = low, scl = high) => ({ pin, open, low, high, sda, scl });
// catalogue id -> kind, address (a number or byPin), make(see), knobs
export const SENSORS = [
  [
    /^(adafruit-)?bh1750$/,
    'light',
    byPin(/^ADDR$/, 0x23, 0x23, 0x5c),
    see => new Light(see),
    [['light', 'lux', 0, 5000, 10, 300]],
  ],
  [
    /^(gy-)?bme280(-3v3)?$/,
    'air',
    byPin(/^SDO$/, 0x76, 0x76, 0x77),
    see => new Air(see, true),
    [TEMPERATURE, HUMIDITY, PRESSURE],
  ],
  [
    /^adafruit-bme280$/,
    'air',
    byPin(/^SDO$/, 0x77, 0x76, 0x77),
    see => new Air(see, true),
    [TEMPERATURE, HUMIDITY, PRESSURE],
  ],
  [/^(gy-)?bmp280$/, 'air', byPin(/^SDO$/, 0x76, 0x76, 0x77), see => new Air(see, false), [TEMPERATURE, PRESSURE]],
  [/^adafruit-bmp280/, 'air', byPin(/^SDO$/, 0x77, 0x76, 0x77), see => new Air(see, false), [TEMPERATURE, PRESSURE]],
  [/^mpu6050$/, 'motion', byPin(/^AD0$/, 0x68, 0x68, 0x69), see => new Motion(see), [...TILT, TEMPERATURE]],
  [/^(adafruit-)?adxl345$/, 'motion', byPin(/^SDO$/, 0x53, 0x53, 0x1d), see => new Accel(see), TILT.slice(0, 2)],
  [/^(adafruit-)?vl53l0x$/, 'distance', 0x29, see => new Ranger(see), [['distance', 'mm', 30, 2000, 10, 300]]],
  [/^(adafruit-|ky-053-)?ads1115$/, 'adc', byPin(/^ADDR$/, 0x48, 0x48, 0x49, 0x4a, 0x4b), see => new Adc(see), []],
  [/^(adafruit-)?ina219(-stemma-qt)?$/, 'power', 0x40, see => new Power(see), []],
  [/^adafruit-aht20$/, 'humidity', 0x38, see => new Aht20(see), [TEMPERATURE, HUMIDITY]],
  [/^adafruit-as5600$/, 'angle', 0x36, see => new Angle(see), [['angle', '° of the magnet', 0, 359, 1, 90]]],
  [/^adafruit-hmc5883l$/, 'compass', 0x1e, see => new Compass(see), [['heading', '° heading', 0, 359, 1, 0]]],
  [
    /^adafruit-tcs34725$/,
    'colour',
    0x29,
    see => new Colour(see),
    ['red', 'green', 'blue'].map(c => [c, `${c} light`, 0, 255, 1, 128]),
  ],
  [/^adafruit-sht31$/, 'humidity', byPin(/^ADR$/, 0x44, 0x44, 0x45), see => new Sht31(see), [TEMPERATURE, HUMIDITY]],
].map(([test, kind, address, make, knobs]) => ({
  test,
  kind,
  address,
  make,
  knobs: knobs.map(([name, label, min, max, step, usual]) => ({ name, label, min, max, step, usual })),
}));
