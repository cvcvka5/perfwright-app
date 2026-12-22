// Sensors that share one signal wire with the Arduino: DHT11, DHT22 and DS18B20. Times are in microseconds.
// The board tells a device about every edge on its wire: edge(high, now). The device answers by filling `plan`
// with [time, low] pairs: from then on it pulls the wire down, or lets go of it.

const bits = (bytes, lowestFirst) =>
  bytes.flatMap(byte => Array.from({ length: 8 }, (_, i) => (byte >> (lowestFirst ? i : 7 - i)) & 1));

// The Arduino holds the wire down for a millisecond or more. Then 40 bits come: a short high for 0, a long one for 1.
class Dht {
  constructor(see, bytes) {
    this.see = see;
    this.bytes = bytes;
    this.plan = [];
    this.fell = Infinity;
  }
  edge(high, now) {
    if (!high) this.fell = now;
    else if (now - this.fell > 800 && !this.plan.length) this.answer(now + 30);
  }
  answer(at) {
    const data = this.bytes(this.see('temperature'), this.see('humidity'));
    const low = (from, long) => this.plan.push([from, true], [from + long, false]);
    low(at, 80);
    at += 160;
    for (const bit of bits([...data, data.reduce((sum, byte) => sum + byte, 0) & 255])) {
      low(at, 50);
      at += 50 + (bit ? 70 : 26);
    }
    low(at, 50);
  }
}
const dht11 = (t, h) => {
  const tenths = Math.round(Math.max(0, Math.min(50, t)) * 10);
  return [Math.round(Math.max(20, Math.min(90, h))), 0, Math.floor(tenths / 10), tenths % 10];
};
const dht22 = (t, h) => {
  const wet = Math.round(h * 10),
    warm = Math.round(Math.abs(t) * 10);
  return [wet >> 8, wet & 255, (warm >> 8) | (t < 0 ? 128 : 0), warm & 255];
};

const crc = bytes =>
  bytes.reduce((sum, byte) => {
    for (let i = 0; i < 8; i++) {
      const odd = (sum ^ (byte >> i)) & 1;
      sum = (sum >> 1) ^ (odd ? 0x8c : 0);
    }
    return sum;
  }, 0);
// Every bit starts with the Arduino pulling the wire down. Up again soon means 1, late means 0, very late means reset.
class Ds18b20 {
  constructor(see, number) {
    this.see = see;
    this.plan = [];
    const body = [0x28, number & 255, number >> 8, 0x50, 0x57, 0, 0];
    this.rom = [...body, crc(body)];
    this.high = 75; // the alarm values and the resolution of a new one
    this.low = 70;
    this.config = 0x7f;
    this.raw = 85 * 16; // what it reads before the first measurement
    this.fell = 0;
    this.sleep();
  }
  sleep() {
    this.next = null; // gives the next bit to send
    this.got = null; // takes the bits that come in
  }
  edge(high, now) {
    if (!high) {
      this.fell = now;
      this.sending = !!this.next;
      if (this.next && !this.next(now)) this.plan.push([now, true], [now + 30, false]);
      return;
    }
    const long = now - this.fell;
    if (long > 450) {
      this.sleep();
      this.listen(byte => this.pick(byte));
      this.plan = [
        [now + 30, true],
        [now + 150, false],
      ];
    } else if (!this.sending && this.got) this.got(long < 16 ? 1 : 0, now);
  }
  listen(done, count = 1) {
    const bytes = [];
    let taken = 0;
    this.next = null;
    this.got = (bit, now) => {
      if (!(taken & 7)) bytes.push(0);
      bytes[taken >> 3] |= bit << (taken & 7);
      if (++taken < 8 * count) return;
      this.got = null;
      done(...bytes, now);
    };
  }
  say(bytes) {
    const out = bits(bytes, true);
    this.next = () => out.shift() ?? 1;
  }
  // which of the sensors on the wire is meant
  pick(command) {
    const act = () => this.listen((byte, now) => this.act(byte, now));
    if (command === 0xcc) act();
    else if (command === 0x33) this.say(this.rom);
    else if (command === 0x55)
      this.listen((...bytes) => (this.rom.every((byte, i) => byte === bytes[i]) ? act() : this.sleep()), 8);
    else if (command === 0xf0) this.search(bits(this.rom, true), act);
    else this.sleep();
  }
  // each bit of the number is sent plain and turned over; the Arduino answers with the branch it follows
  search(rest, act) {
    if (!rest.length) return act();
    const [bit, ...others] = rest,
      out = [bit, 1 - bit];
    this.next = () => {
      const value = out.shift();
      if (!out.length) {
        this.next = null;
        this.got = way => (way === bit ? this.search(others, act) : this.sleep());
      }
      return value;
    };
  }
  act(command, now) {
    this.sleep();
    if (command === 0x44) {
      const step = 3 - ((this.config >> 5) & 3), // bits left out at a lower resolution
        ready = now + 750000 / (1 << step);
      this.raw = (Math.round(this.see('temperature') * 16) >> step) << step;
      this.next = at => (at >= ready ? 1 : 0);
    } else if (command === 0xbe) {
      const data = [this.raw & 255, (this.raw >> 8) & 255, this.high, this.low, this.config, 0xff, 0x0c, 0x10];
      this.say([...data, crc(data)]);
    } else if (command === 0x4e)
      this.listen((high, low, config) => {
        Object.assign(this, { high, low, config: (config & 0x60) | 0x1f });
      }, 3);
    else if (command === 0xb4) this.next = () => 1; // it has a supply of its own
  }
}

const TEMPERATURE = { name: 'temperature', label: '°C', min: -20, max: 60, step: 0.5, usual: 21 },
  HUMIDITY = { name: 'humidity', label: '% humidity', min: 0, max: 100, step: 1, usual: 45 };
const MODELS = [
  { test: /^dht11$/, make: see => new Dht(see, dht11), knobs: [TEMPERATURE, HUMIDITY] },
  { test: /^dht22$/, make: see => new Dht(see, dht22), knobs: [TEMPERATURE, HUMIDITY] },
  {
    test: /^ds18b20$/,
    make: (see, number) => new Ds18b20(see, number),
    knobs: [{ ...TEMPERATURE, min: -55, max: 125 }],
  },
];
// { make(see, number), knobs } for a part, or undefined. The number tells sensors of one kind apart.
export const wireModel = id => MODELS.find(({ test }) => test.test(id));
