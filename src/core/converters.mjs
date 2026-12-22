// Chips that hand a measured number to the Arduino bit by bit on a clock: MCP3008, MAX6675, MAX31855 and HX711.
// edge(pin, high) tells one that a pin changed. drive(pin, high) sets its data pin, null lets go of it.

// MCP3008: a start bit, single or difference, three bits for the channel, then ten bits come back
class Mcp3008 {
  constructor(_, { level, drive }) {
    this.level = level;
    this.drive = drive;
    this.idle();
  }
  idle() {
    this.sent = [];
    this.out = null;
    this.drive('DOUT', null);
  }
  measure([single, a, b, c]) {
    const n = (a << 2) | (b << 1) | c,
      volts = pin => this.level(`CH${pin}`);
    const across = single ? volts(n) : volts(n) - volts(n ^ 1);
    const code = Math.max(0, Math.min(1023, Math.floor((across / (this.level('VREF') || 1)) * 1024)));
    this.out = [0, ...Array.from({ length: 10 }, (_, i) => (code >> (9 - i)) & 1)];
  }
  edge(pin, high) {
    if (pin === 'nCS') return high ? this.idle() : undefined;
    if (pin !== 'CLK' || this.level('nCS') > 2) return;
    if (high) {
      const bit = this.level('DIN') > 2 ? 1 : 0;
      if (this.out || (!this.sent.length && !bit)) return;
      this.sent.push(bit);
      if (this.sent.length === 5) this.ready = true;
    } else if (this.ready) {
      // the sample is taken during one more clock
      this.ready = false;
      this.measure(this.sent.slice(1));
    } else if (this.out) this.drive('DOUT', (this.out.shift() ?? 0) === 1);
  }
}

// MAX6675 and MAX31855: the whole word is ready when the chip is selected, the highest bit first
class Thermocouple {
  constructor(id, { level, drive, see }) {
    Object.assign(this, { level, drive, see });
    this.large = /31855/.test(id);
    this.data = this.large ? 'DO' : 'SO';
    this.clock = this.large ? 'CLK' : 'SCK';
    this.drive(this.data, null);
  }
  word() {
    const celsius = this.see('temperature'),
      steps = Math.round(celsius * 4);
    if (!this.large) return [...Array(16).keys()].map(i => ((Math.max(0, Math.min(4095, steps)) << 3) >> (15 - i)) & 1);
    const inside = 21 * 16,
      whole = (((steps & 0x3fff) << 18) | ((inside & 0xfff) << 4)) >>> 0;
    return [...Array(32).keys()].map(i => (whole >>> (31 - i)) & 1);
  }
  edge(pin, high) {
    if (pin === 'CS') {
      this.bits = high ? null : this.word();
      this.drive(this.data, high ? null : this.bits[0] === 1);
    } else if (pin === this.clock && !high && this.bits) {
      this.bits.shift();
      this.drive(this.data, this.bits[0] === 1);
    }
  }
}

// HX711: data goes low when a number is ready; 24 clocks fetch it, one to three more choose the gain
export const HX711_PER_GRAM = 420;
class Hx711 {
  constructor(id, { level, drive, see }) {
    Object.assign(this, { level, drive, see });
    this.data = /sparkfun/.test(id) ? 'DAT' : 'DT';
    this.count = 0;
    this.rest = 0;
    this.drive(this.data, true);
  }
  edge(pin, high) {
    if (pin !== 'SCK' || !high || !this.word) return;
    if (this.count < 24) this.drive(this.data, ((this.word >> (23 - this.count)) & 1) === 1);
    else this.drive(this.data, true);
    this.count++;
    this.since = this.now;
  }
  // ten measurements a second
  look(now) {
    this.now = now;
    if (this.word && this.count >= 24 && now - this.since > 0.0002) this.word = null;
    if (this.word || now < this.rest) return;
    this.rest = now + 0.1;
    this.count = 0;
    this.word = (Math.round(this.see('weight') * HX711_PER_GRAM) + 0x1000000) & 0xffffff || 1;
    this.drive(this.data, false);
  }
}

const knob = (name, label, min, max, step, usual) => ({ name, label, min, max, step, usual });
export const CONVERTERS = [
  { test: /^mcp3008$/, Make: Mcp3008, supply: 'VDD', ground: 'DGND', driven: ['DOUT'] },
  {
    test: /^max6675$/,
    Make: Thermocouple,
    supply: 'VCC',
    ground: 'GND',
    driven: ['SO'],
    knobs: [knob('temperature', '°C', 0, 1000, 1, 21)],
  },
  {
    test: /^adafruit-max31855$/,
    Make: Thermocouple,
    supply: 'Vin',
    ground: 'GND',
    driven: ['DO'],
    knobs: [knob('temperature', '°C', -200, 1300, 1, 21)],
  },
  {
    test: /^hx711$/,
    Make: Hx711,
    supply: 'VCC',
    ground: 'GND',
    driven: ['DT'],
    knobs: [knob('weight', 'g', 0, 5000, 10, 500)],
  },
  {
    test: /^sparkfun-hx711$/,
    Make: Hx711,
    supply: 'VCC',
    ground: 'GND',
    driven: ['DAT'],
    knobs: [knob('weight', 'g', 0, 5000, 10, 500)],
  },
].map(model => ({ kind: 'converter', held: [], knobs: [], ...model }));
