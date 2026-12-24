// The modules of MicroPython that reach the pins: machine, framebuf, and the inner parts of neopixel, dht and onewire.
import {
  Bound,
  Bytes,
  Float,
  Instance,
  Tuple,
  bytesOf,
  intOf,
  isInt,
  numberOf,
  raise,
  textOf,
  truthy,
} from './pyvalues.mjs';
import { native, take } from './pymodules.mjs';
import { letterColumn } from './font.mjs';
import { IN, OUT } from './runner.mjs';

const OPEN_DRAIN = 2,
  UP = 1,
  DOWN = 2,
  FALLING = 4,
  RISING = 8;
const has = (list, n) => list.includes(n);
const every = (from, step, end = 28) =>
  Array.from({ length: Math.floor((end - from) / step) + 1 }, (_, i) => from + i * step);
// which pins the hardware buses of an RP2040 and RP2350 come out at, by the number of the bus, and the usual ones
const I2C_PINS = [
  { sda: every(0, 4), scl: every(1, 4), usual: [4, 5] },
  { sda: every(2, 4), scl: every(3, 4), usual: [6, 7] },
];
const SPI_PINS = [
  { sck: [2, 6, 18, 22], mosi: [3, 7, 19, 23], miso: [0, 4, 16, 20], usual: [18, 19, 16] },
  { sck: [10, 14, 26], mosi: [11, 15, 27], miso: [8, 12, 24, 28], usual: [10, 11, 8] },
];

export const machine = vm => {
  const { board } = vm,
    isEsp = !!board.esp,
    isPico = board.language === 'micropython' && !isEsp;
  // the number of a pin from what a program writes for it
  const pinNumber = p => {
    if (p instanceof Instance && p.cls.is(Pin)) return p.pin;
    const name = isInt(p) ? 'GP' + p : textOf(p).toUpperCase(),
      n = name === 'LED' && board.led ? vm.number[board.led] : vm.number[name.replace('GPIO', 'GP')];
    if (n === undefined) raise('ValueError', isInt(p) ? 'invalid pin' : `unknown named pin "${p}"`);
    if (isPico && board.led === 'LED' && name === 'GP25')
      vm.hint("On the W models the LED is not on GPIO 25. Write Pin('LED', Pin.OUT).");
    return n;
  };
  const read = n => {
    if (vm.mode[n] !== OUT && !vm.pulls[n]) vm.loose(n);
    return vm.mode[n] === OUT ? vm.out[n] : vm.level[n];
  };
  const setUp = (n, { mode, pull, value, usual }) => {
    if (!usual) vm.known(n);
    if (value !== null) vm.latch[n] = truthy(value) ? 1 : 0;
    if (mode !== null) {
      vm.waves.delete(n);
      vm.drains[n] = mode === OPEN_DRAIN ? 1 : 0;
      vm.mode[n] = mode === IN ? IN : OUT;
    }
    if (pull !== undefined) vm.pulls[n] = pull ?? 0;
    vm.out[n] = vm.latch[n];
    vm.changed = true;
  };
  const write = (n, v) => {
    vm.latch[n] = v ? 1 : 0;
    if (vm.mode[n] !== OUT)
      return vm.hint(`${vm.names[n]} is an input, so writing to it does nothing yet. Make it with Pin.OUT.`);
    vm.waves.delete(n);
    if (vm.out[n] !== vm.latch[n]) {
      vm.out[n] = vm.latch[n];
      vm.changed = true;
    }
  };
  const level = (_, [self, v]) => {
    if (v === undefined) return read(self.pin);
    write(self.pin, truthy(v));
    return null;
  };
  const Pin = native('Pin', {
    __init__(_, [self, id, ...args], named) {
      const [mode, pull, value] = take(
        args,
        new Map([...(named || [])].filter(([k]) => k !== 'drive' && k !== 'alt')),
        ['mode', 'pull', 'value'],
      );
      self.pin = pinNumber(id);
      if (mode !== null || value !== null || pull !== null)
        setUp(self.pin, {
          mode: mode === -1 ? null : mode,
          pull: pull === null && mode === null ? undefined : pull,
          value,
        });
      return null;
    },
    init(_, [self, ...args], named) {
      const [mode, pull, value] = take(args, named, ['mode', 'pull', 'value']);
      setUp(self.pin, { mode: mode === -1 ? null : mode, pull, value });
      return null;
    },
    value: level,
    __call__: level,
    on: (_, [self]) => level(_, [self, 1]),
    off: (_, [self]) => level(_, [self, 0]),
    high: (_, [self]) => level(_, [self, 1]),
    low: (_, [self]) => level(_, [self, 0]),
    toggle: (_, [self]) => level(_, [self, !vm.latch[self.pin]]),
    irq(_, [self, ...args], named) {
      const [handler, trigger] = take(args, named, ['handler', 'trigger', 'hard'], { trigger: FALLING | RISING });
      vm.known(self.pin);
      if (handler === null) vm.handlers.delete(self.pin);
      else vm.handlers.set(self.pin, { fn: handler, trigger: intOf(trigger), args: [self] });
      return self;
    },
    __repr__(_, [self]) {
      const n = self.pin,
        pull = vm.pulls[n] ? `, pull=PULL_${vm.pulls[n] === UP ? 'UP' : 'DOWN'}` : '';
      return `Pin(${vm.names[n] === 'LED' ? 'EXT_GPIO0' : 'GPIO' + n}, mode=${vm.drains[n] ? 'OPEN_DRAIN' : vm.mode[n] === OUT ? 'OUT' : 'IN'}${pull})`;
    },
  });
  for (const [name, v] of Object.entries({
    IN: 0,
    OUT: 1,
    OPEN_DRAIN,
    ALT: 3,
    PULL_UP: UP,
    PULL_DOWN: DOWN,
    IRQ_RISING: RISING,
    IRQ_FALLING: FALLING,
  }))
    Pin.dict.set(name, v);

  // ---- signals that run by themselves ----
  const slice = n => (n >> 1) & 7;
  const runWave = self => {
    const { pin, hz, share } = self;
    if (!hz || share === null) return;
    vm.mode[pin] = OUT;
    vm.drains[pin] = 0;
    const all = Math.max(4, Math.round(16e6 / hz)),
      high = Math.round(all * share);
    if (high <= 0 || high >= all) {
      vm.waves.delete(pin);
      vm.out[pin] = high > 0 ? 1 : 0;
      vm.changed = true;
    } else vm.wave(pin, { high, all });
  };
  const PWM = native('PWM', {
    __init__(_, [self, pin, ...args], named) {
      self.pin = pinNumber(pin);
      if (vm.names[self.pin] === 'LED') raise('ValueError', 'this pin has no PWM');
      Object.assign(self, { hz: 0, share: null });
      vm.known(self.pin);
      set(self, take(args, named, ['freq', 'duty_u16', 'duty_ns', 'invert']));
      return null;
    },
    init(_, [self, ...args], named) {
      set(self, take(args, named, ['freq', 'duty_u16', 'duty_ns', 'invert']));
      return null;
    },
    freq: (_, [self, hz]) => (hz === undefined ? self.hz : (set(self, [hz, null, null]), null)),
    duty_u16: (_, [self, v]) =>
      v === undefined ? Math.round((self.share || 0) * 65535) : (set(self, [null, v, null]), null),
    duty_ns: (_, [self, v]) =>
      v === undefined ? Math.round(((self.share || 0) * 1e9) / self.hz) : (set(self, [null, null, v]), null),
    deinit(_, [self]) {
      vm.waves.delete(self.pin);
      vm.mode[self.pin] = IN;
      self.share = null;
      vm.changed = true;
      return null;
    },
    __repr__: (_, [self]) => `<PWM slice=${slice(self.pin)} channel=${self.pin & 1} invert=0>`,
  });
  const pwms = new Map();
  const set = (self, [hz, u16, ns]) => {
    if (hz !== null) {
      self.hz = Math.round(numberOf(hz));
      if (isPico && self.hz < 8) raise('ValueError', 'freq too small');
      const other =
        isPico &&
        [...pwms.values()].find(
          p =>
            p !== self &&
            p.pin !== self.pin &&
            slice(p.pin) === slice(self.pin) &&
            p.hz !== self.hz &&
            p.share !== null,
        );
      if (other) {
        vm.hint(`GP${self.pin} and GP${other.pin} share one PWM, so both now run at ${self.hz} Hz.`);
        other.hz = self.hz;
        runWave(other);
      }
      if (self.time) self.share = Math.min(1, (self.time * self.hz) / 1e9);
    }
    if (u16 !== null) {
      self.time = 0;
      self.share = Math.max(0, Math.min(65535, intOf(u16))) / 65535;
    }
    if (ns !== null) {
      self.time = intOf(ns);
      self.share = self.hz ? Math.min(1, (self.time * self.hz) / 1e9) : 0;
    }
    pwms.set(self.pin, self);
    runWave(self);
  };

  const ADC = native('ADC', {
    __init__(_, [self, pin]) {
      if (isEsp) {
        const n = pinNumber(pin);
        if (!board.analog.includes(vm.names[n])) raise('ValueError', 'invalid ADC pin');
        Object.assign(self, { channel: n, pin: n });
        vm.known(n);
        vm.mode[n] = IN;
        vm.pulls[n] = 0;
        vm.changed = true;
        return null;
      }
      if (isInt(pin) && pin < 26) {
        if (pin > 4) raise('ValueError', "Pin doesn't have ADC capabilities");
        self.channel = Number(pin);
      } else {
        const n = pinNumber(pin);
        if (n < 26 || n > 29) raise('ValueError', "Pin doesn't have ADC capabilities");
        self.channel = n - 26;
      }
      if (self.channel < 4) {
        self.pin = 26 + self.channel;
        vm.known(self.pin);
        vm.mode[self.pin] = IN;
        vm.pulls[self.pin] = 0;
        vm.changed = true;
      }
      return null;
    },
    __repr__: (_, [self]) => `<ADC channel=${self.channel}>`,
    read_u16(_, [self]) {
      vm.cycles += 5 * 16;
      // the sensor in the chip: 0.706 V at 27 °C, 1.721 mV less for each degree more
      if (isEsp) {
        vm.loose(self.pin);
        const share = Math.max(0, Math.min(4095, Math.floor((vm.analog[self.pin] / board.top) * 4096)));
        return (share << 4) | (share >> 8);
      }
      const volts = self.channel === 4 ? 0.706 - (21 - 27) * 0.001721 : vm.analog[self.pin];
      if (self.channel < 4) vm.loose(self.pin);
      const raw = Math.max(0, Math.min(4095, Math.floor((volts / board.top) * 4096)));
      return (raw << 4) | (raw >> 8);
    },
  });
  ADC.dict.set('CORE_TEMP', 4);

  // ---- I2C ----
  const answers = self => {
    vm.useBus({ SDA: 'GP' + self.sda, SCL: 'GP' + self.scl });
  };
  const transfer = (self, address, out, count) => {
    answers(self);
    const back = vm.talk(intOf(address), out, count);
    vm.changed = true;
    return back ?? raise('OSError', self.soft ? 19 : 5);
  };
  const place = (at, size) =>
    Array.from({ length: intOf(size ?? 8) / 8 }, (_, i) => (intOf(at) >> (8 * i)) & 255).reverse();
  const memory = (args, named, last) => take(args, named, ['addr', 'memaddr', last, 'addrsize'], { addrsize: 8 });
  const busMethods = {
    scan(_, [self]) {
      answers(self);
      const found = new Set(vm.devices.filter(d => d.ready()).map(d => d.address));
      vm.cycles += 112 * 25 * 16;
      if (!found.size && vm.devices.length) vm.hint(vm.explainSilence(vm.devices[0].address));
      return [...found].filter(a => a >= 8 && a < 120).sort((a, b) => a - b);
    },
    writeto(_, [self, address, data]) {
      const out = bytesOf(data);
      transfer(self, address, [...out], 0);
      return out.length;
    },
    writevto(_, [self, address, list]) {
      const out = [...(list.a ?? list)].flatMap(part => [...bytesOf(part)]);
      transfer(self, address, out, 0);
      return out.length;
    },
    readfrom: (_, [self, address, count]) => new Bytes(Uint8Array.from(transfer(self, address, [], intOf(count)))),
    readfrom_into(_, [self, address, into]) {
      const b = bytesOf(into);
      b.set(transfer(self, address, [], b.length));
      return null;
    },
    readfrom_mem(_, [self, ...args], named) {
      const [address, at, count, size] = memory(args, named, 'nbytes');
      return new Bytes(Uint8Array.from(transfer(self, address, place(at, size), intOf(count))));
    },
    readfrom_mem_into(_, [self, ...args], named) {
      const [address, at, into, size] = memory(args, named, 'buf'),
        b = bytesOf(into);
      b.set(transfer(self, address, place(at, size), b.length));
      return null;
    },
    writeto_mem(_, [self, ...args], named) {
      const [address, at, data, size] = memory(args, named, 'buf');
      transfer(self, address, [...place(at, size), ...bytesOf(data)], 0);
      return null;
    },
    deinit: () => null,
  };
  const openBus = (self, sda, scl) => {
    Object.assign(self, { sda, scl });
    for (const n of [sda, scl]) {
      vm.known(n);
      vm.waves.delete(n);
      vm.mode[n] = IN;
      vm.pulls[n] = UP;
    }
    vm.changed = true;
    return null;
  };
  const start = (_, [self, id, ...args], named) => {
    const [scl, sda] = take(args, named, ['scl', 'sda', 'freq', 'timeout']),
      n = intOf(id),
      pins = I2C_PINS[n];
    if (isEsp) {
      // any pin can carry the bus of an ESP32, so the program says which
      if (sda === null || scl === null) raise('ValueError', 'on an ESP32 give sda=Pin(..) and scl=Pin(..)');
      self.id = n;
      return openBus(self, pinNumber(sda), pinNumber(scl));
    }
    if (!isPico) return openBus(self, 2, 3);
    if (!pins) raise('ValueError', `I2C(${n}) doesn't exist`);
    const [a, b] = [sda === null ? pins.usual[0] : pinNumber(sda), scl === null ? pins.usual[1] : pinNumber(scl)];
    if (!has(pins.scl, b)) raise('ValueError', 'bad SCL pin');
    if (!has(pins.sda, a)) raise('ValueError', 'bad SDA pin');
    self.id = n;
    return openBus(self, a, b);
  };
  const I2C = native('I2C', {
    ...busMethods,
    __init__: start,
    init: (_, args, named) => start(_, [args[0], args[0].id ?? 0, ...args.slice(1)], named),
    __repr__: (_, [self]) => `I2C(${self.id}, freq=400000, scl=${self.scl}, sda=${self.sda}, timeout=50000)`,
  });
  const SoftI2C = native('SoftI2C', {
    ...busMethods,
    __init__(_, [self, ...args], named) {
      const [scl, sda] = take(args, named, ['scl', 'sda', 'freq', 'timeout']);
      self.soft = true;
      return openBus(self, pinNumber(sda), pinNumber(scl));
    },
  });

  // ---- SPI: every bit goes over the pins, so that whatever is wired to them sees it ----
  function* pause(cycles) {
    vm.changed = true;
    vm.hold({ at: vm.cycles + cycles });
    yield;
  }
  function* shift(self, bytes) {
    const back = new Uint8Array(bytes.length),
      half = Math.max(2, Math.round(8e6 / self.baud)),
      { sck, mosi, miso, polarity, phase } = self;
    const clock = v => {
      vm.out[sck] = v;
    };
    const before = bytes.length > 8 ? vm.heard() : null;
    for (const [k, byte] of bytes.entries()) {
      // a screen full of pixels goes to the display at once, only the time passes
      const lane = k === 1 && before && vm.follow(before);
      if (lane) {
        for (const device of lane) device.feed(bytes.slice(1));
        yield* pause((bytes.length - 1) * 16 * half);
        return back;
      }
      for (let bit = 7; bit >= 0; bit--) {
        const sample = () => {
          if (miso !== null) back[k] |= vm.level[miso] << bit;
        };
        if (phase) clock(1 - polarity);
        if (mosi !== null) vm.out[mosi] = (byte >> bit) & 1;
        yield* pause(half);
        if (!phase) sample();
        clock(phase ? polarity : 1 - polarity);
        yield* pause(half);
        if (phase) sample();
        else clock(polarity);
      }
    }
    if (!phase) yield* pause(half);
    return back;
  }
  const spiMethods = {
    *write(_, [self, data]) {
      yield* shift(self, [...bytesOf(data)]);
      return null;
    },
    *read(_, [self, count, fill = 0]) {
      return new Bytes(yield* shift(self, new Array(intOf(count)).fill(intOf(fill))));
    },
    *readinto(_, [self, into, fill = 0]) {
      const b = bytesOf(into);
      b.set(yield* shift(self, new Array(b.length).fill(intOf(fill))));
      return null;
    },
    *write_readinto(_, [self, data, into]) {
      bytesOf(into).set(yield* shift(self, [...bytesOf(data)]));
      return null;
    },
    deinit: () => null,
  };
  const FIELDS = ['baudrate', 'polarity', 'phase', 'bits', 'firstbit', 'sck', 'mosi', 'miso'];
  const openSpi = (self, [baud, polarity, phase, , , sck, mosi, miso]) => {
    const pin = v => (v === null ? null : pinNumber(v));
    if (baud !== null) self.baud = intOf(baud);
    if (polarity !== null) self.polarity = intOf(polarity);
    if (phase !== null) self.phase = intOf(phase);
    if (sck !== null) self.sck = pin(sck);
    if (mosi !== null) self.mosi = pin(mosi);
    if (miso !== null) self.miso = pin(miso);
    for (const n of [self.sck, self.mosi])
      if (n !== null) setUp(n, { mode: 1, pull: null, value: n === self.sck && self.polarity ? 1 : 0 });
    if (self.miso !== null) setUp(self.miso, { mode: 0, pull: undefined, value: null, usual: miso === null });
    return null;
  };
  const SPI = native('SPI', {
    ...spiMethods,
    __init__(_, [self, id, ...args], named) {
      const values = take(args, named, FIELDS);
      if (isEsp) {
        ['sck', 'mosi', 'miso'].forEach((name, i) => (self[name] = null));
        Object.assign(self, { baud: 1e6, polarity: 0, phase: 0 });
        if (values[5] === null || values[6] === null)
          raise('ValueError', 'on an ESP32 give sck=Pin(..) and mosi=Pin(..)');
        return openSpi(self, values);
      }
      const pins = isPico ? SPI_PINS[intOf(id)] : { sck: [11], mosi: [10], miso: [9], usual: [11, 10, 9] };
      if (!pins) raise('ValueError', `SPI(${intOf(id)}) doesn't exist`);
      const names = ['sck', 'mosi', 'miso'];
      names.forEach((name, i) => {
        const v = values[5 + i];
        if (v !== null && !has(pins[name], pinNumber(v))) raise('ValueError', `bad ${name.toUpperCase()} pin`);
        self[name] = pins.usual[i];
      });
      Object.assign(self, { baud: 1e6, polarity: 0, phase: 0 });
      return openSpi(self, values);
    },
    init: (_, [self, ...args], named) => openSpi(self, take(args, named, FIELDS)),
  });
  const SoftSPI = native('SoftSPI', {
    ...spiMethods,
    __init__(_, [self, ...args], named) {
      Object.assign(self, { baud: 5e5, polarity: 0, phase: 0, sck: null, mosi: null, miso: null });
      return openSpi(self, take(args, named, FIELDS));
    },
    init: (_, [self, ...args], named) => openSpi(self, take(args, named, FIELDS)),
  });
  for (const cls of [SPI, SoftSPI]) cls.dict.set('MSB', 0).set('LSB', 1);

  // nothing in the simulator listens to these pins, but a program may still talk to them
  const UART = native('UART', {
    __init__(_, [self, id, ...args], named) {
      const v = take(args, named, [
        'baudrate',
        'bits',
        'parity',
        'stop',
        'tx',
        'rx',
        'timeout',
        'timeout_char',
        'txbuf',
        'rxbuf',
      ]);
      for (const pin of [v[4], v[5]]) if (pin !== null) vm.known(pinNumber(pin));
      vm.hint('No part in the simulator talks over UART, so nothing answers here.');
      return null;
    },
    init: () => null,
    any: () => 0,
    read: () => null,
    readline: () => null,
    readinto: () => null,
    write: (_, [, data]) => bytesOf(data).length,
    flush: () => null,
    deinit: () => null,
  });

  // ---- time ----
  const Timer = native('Timer', {
    __init__(_, [self, id, ...args], named) {
      if (id !== undefined && !isInt(id)) raise('TypeError', "can't convert to int");
      if (id !== undefined && id !== -1 && isPico)
        raise('ValueError', "Timer doesn't exist. On a Pico it is Timer(-1) or Timer()");
      return args.length || named?.size ? run(self, args, named) : null;
    },
    init: (_, [self, ...args], named) => run(self, args, named),
    deinit: (_, [self]) => (vm.timers.delete(self), null),
  });
  const run = (self, args, named) => {
    const [mode, fn, period, hz] = take(
        args,
        new Map([...(named || [])].filter(([k]) => k !== 'tick_hz' && k !== 'hard')),
        ['mode', 'callback', 'period', 'freq'],
        { mode: 1 },
      ),
      ms = hz === null ? intOf(period ?? -1) : 1000 / numberOf(hz);
    if (ms <= 0) raise('ValueError', 'a timer needs period= in milliseconds, or freq=');
    vm.timers.set(self, { fn, args: [self], every: mode === 0 ? 0 : ms * 16000, next: vm.cycles + ms * 16000 });
    return null;
  };
  Timer.dict.set('ONE_SHOT', 0).set('PERIODIC', 1);
  const RTC = native('RTC', {
    __init__: () => null,
    datetime(_, [, to]) {
      if (to === undefined) {
        const d = new Date(vm.now() + vm.cycles / 16000);
        return new Tuple([
          d.getUTCFullYear(),
          d.getUTCMonth() + 1,
          d.getUTCDate(),
          (d.getUTCDay() + 6) % 7,
          d.getUTCHours(),
          d.getUTCMinutes(),
          d.getUTCSeconds(),
          0,
        ]);
      }
      const [y, mo, day, , h, mi, s] = [...to.a].map(intOf);
      vm.setNow(Date.UTC(y, mo - 1, day, h, mi, s) - vm.cycles / 16000);
      return null;
    },
  });
  const WDT = native('WDT', {
    __init__(_, [self, ...args], named) {
      const [, ms] = take(args, named, ['id', 'timeout'], { timeout: 5000 });
      vm.watchdog = { ms: intOf(ms), until: vm.cycles + intOf(ms) * 16000 };
      return null;
    },
    feed: () => ((vm.watchdog.until = vm.cycles + vm.watchdog.ms * 16000), null),
  });

  const sleep = (_, [ms]) => {
    if (ms === undefined) vm.hold({ poll: () => undefined });
    else vm.hold({ at: vm.cycles + intOf(ms) * 16000 });
    return null;
  };
  // ---- wires with a timing of their own ----
  const drive = (n, v) => {
    vm.out[n] = v;
    vm.latch[n] = v;
  };
  function* readDht(pin, into) {
    const n = pinNumber(pin),
      b = bytesOf(into),
      late = () => raise('OSError', 110);
    vm.known(n);
    vm.mode[n] = OUT;
    drive(n, 0);
    yield* pause(18000 * 16);
    vm.mode[n] = IN;
    vm.pulls[n] = UP;
    yield* pause(10 * 16);
    b.fill(0);
    // the first pulse is the answer, then come 40 bits
    for (let i = -1; i < 40; i++) {
      vm.pulse(n, 1, 200, [-2, -1], i < 0);
      const us = yield;
      if (us < 0) late();
      if (i >= 0 && us > 48) b[i >> 3] |= 128 >> (i & 7);
    }
    return null;
  }
  const release = n => (vm.out[n] = 1);
  const wire = {
    *reset(_, [pin]) {
      const n = pinNumber(pin);
      vm.known(n);
      vm.out[n] = 0;
      yield* pause(480 * 16);
      release(n);
      yield* pause(70 * 16);
      const there = !vm.level[n];
      yield* pause(410 * 16);
      return there;
    },
    *readbit(_, [pin]) {
      const n = pinNumber(pin);
      vm.out[n] = 0;
      yield* pause(2 * 16);
      release(n);
      yield* pause(8 * 16);
      const bit = vm.level[n];
      yield* pause(50 * 16);
      return bit;
    },
    *writebit(_, [pin, v]) {
      const n = pinNumber(pin);
      vm.out[n] = 0;
      yield* pause((truthy(v) ? 6 : 60) * 16);
      release(n);
      yield* pause((truthy(v) ? 54 : 10) * 16);
      return null;
    },
    *readbyte(_, [pin]) {
      let byte = 0;
      for (let i = 0; i < 8; i++) byte |= (yield* wire.readbit(_, [pin])) << i;
      return byte;
    },
    *writebyte(_, [pin, v]) {
      for (let i = 0; i < 8; i++) yield* wire.writebit(_, [pin, (intOf(v) >> i) & 1]);
      return null;
    },
  };

  let masks = 0;
  return {
    Pin,
    PWM,
    ADC,
    I2C,
    SoftI2C,
    SPI,
    SoftSPI,
    UART,
    Timer,
    RTC,
    WDT,
    Signal: native('Signal', {
      __init__(_, [self, pin, ...args], named) {
        Object.assign(self, { pin: pinNumber(pin), turned: truthy(named?.get('invert') ?? false) });
        return null;
      },
      value: (_, [self, v]) =>
        v === undefined ? +(!!read(self.pin) !== self.turned) : (write(self.pin, truthy(v) !== self.turned), null),
      on: (_, [self]) => (write(self.pin, !self.turned), null),
      off: (_, [self]) => (write(self.pin, self.turned), null),
    }),
    *_until(_, [pin, want, limit]) {
      const from = vm.cycles,
        end = from + intOf(limit) * 16,
        n = pinNumber(pin);
      vm.hold({
        step: 160,
        poll: () =>
          vm.level[n] === (truthy(want) ? 1 : 0) ? (vm.cycles - from) / 16 : vm.cycles >= end ? -1 : undefined,
      });
      return Math.round(yield);
    },
    *time_pulse_us(_, [pin, want, limit = 1000000]) {
      const n = pinNumber(pin);
      vm.known(n);
      vm.pulse(n, truthy(want), intOf(limit), [-2, -1], false);
      return yield;
    },
    // the colours of a light strip, as the bytes G R B (W) for each LED
    bitstream(_, [pin, , , data]) {
      const b = bytesOf(data),
        colours = [];
      for (let i = 0; i + 2 < b.length; i += 3) colours.push((b[i + 1] << 16) | (b[i] << 8) | b[i + 2]);
      vm.lights(pinNumber(pin), colours);
      return null;
    },
    freq: (_, [hz]) => (hz === undefined ? (/2/.test(board.name) ? 150000000 : 125000000) : null),
    unique_id: () => new Bytes(Uint8Array.of(0xe6, 0x60, 0x58, 0x38, 0x83, 0x3b, 0x2f, 0x21)),
    reset: () => vm.restart(),
    soft_reset: () => vm.restart(),
    reset_cause: () => 1,
    idle: () => null,
    lightsleep: sleep,
    deepsleep: sleep,
    disable_irq: () => ((vm.masked = true), masks++),
    enable_irq: () => ((vm.masked = false), (vm.asks = vm.pending.length > 0), null),
    _dht: (_, [pin, into]) => readDht(pin, into),
    ...Object.fromEntries(Object.entries(wire).map(([name, fn]) => ['_wire_' + name, fn])),
    _parameters: (_, [fn]) => Math.max(0, ((fn?.fn ?? fn)?.code?.needed ?? 0) - (fn instanceof Bound ? 1 : 0)),
    // the GPIO at a place of the header
    _header(_, [place]) {
      const pin = vm.wiring.def?.pins.find(q => q.n === intOf(place)),
        n = pin && /^GP(\d+)$/.exec(pin.name)?.[1];
      return n === undefined ? null : Number(n);
    },
  };
};

// ---- pictures in memory ----
const MONO_VLSB = 0,
  RGB565 = 1,
  GS4 = 2,
  MONO_HLSB = 3,
  MONO_HMSB = 4,
  GS2 = 5,
  GS8 = 6;
export const framebuf = () => {
  const at = (self, x, y) => {
    const { b, stride, form } = self;
    switch (form) {
      case MONO_VLSB:
        return { i: (y >> 3) * stride + x, shift: y & 7, mask: 1 };
      case MONO_HLSB:
        return { i: (y * stride + x) >> 3, shift: 7 - (x & 7), mask: 1 };
      case MONO_HMSB:
        return { i: (y * stride + x) >> 3, shift: x & 7, mask: 1 };
      case GS2:
        return { i: (y * stride + x) >> 2, shift: (x & 3) << 1, mask: 3 };
      case GS4:
        return { i: (y * stride + x) >> 1, shift: x & 1 ? 0 : 4, mask: 15 };
      case GS8:
        return { i: y * stride + x, shift: 0, mask: 255 };
    }
    return { i: (y * stride + x) * 2, two: true, b };
  };
  const inside = (self, x, y) => x >= 0 && y >= 0 && x < self.w && y < self.h;
  const get = (self, x, y) => {
    const { i, shift, mask, two } = at(self, x, y);
    return two ? self.b[i] | (self.b[i + 1] << 8) : (self.b[i] >> shift) & mask;
  };
  const put = (self, x, y, c) => {
    if (!inside(self, x, y)) return;
    const { i, shift, mask, two } = at(self, x, y);
    if (two) {
      self.b[i] = c;
      self.b[i + 1] = c >> 8;
    } else self.b[i] = (self.b[i] & ~(mask << shift)) | (((mask === 1 ? (c ? 1 : 0) : c) & mask) << shift);
  };
  const box = (self, x, y, w, h, c) => {
    for (let j = Math.max(0, y); j < Math.min(self.h, y + h); j++)
      for (let i = Math.max(0, x); i < Math.min(self.w, x + w); i++) put(self, i, j, c);
  };
  // pixels cost time as well
  const draw =
    work =>
    (vm, [self, ...args]) => {
      const numbers = args.map(v =>
        isInt(v) ? intOf(v) : v instanceof Float ? raise('TypeError', "can't convert float to int") : v,
      );
      vm.cycles += 80 + (work(self, ...numbers) || 0);
      return null;
    };
  const FrameBuffer = native('FrameBuffer', {
    __init__(_, [self, buffer, w, h, form, stride = w]) {
      Object.assign(self, { b: bytesOf(buffer), w: intOf(w), h: intOf(h), form: intOf(form), stride: intOf(stride) });
      if (self.form > 6) raise('ValueError', 'invalid format');
      if (self.form === MONO_HLSB || self.form === MONO_HMSB) self.stride = (self.stride + 7) & ~7;
      const last = at(self, self.w - 1, self.h - 1);
      if (last.i + (last.two ? 1 : 0) >= self.b.length) raise('ValueError');
      return null;
    },
    fill: draw((self, c) => (box(self, 0, 0, self.w, self.h, c), self.w * self.h)),
    pixel(vm, [self, x, y, c]) {
      if (c === undefined) return inside(self, intOf(x), intOf(y)) ? get(self, intOf(x), intOf(y)) : null;
      vm.cycles += 40;
      put(self, intOf(x), intOf(y), intOf(c));
      return null;
    },
    hline: draw((self, x, y, w, c) => (box(self, x, y, w, 1, c), w)),
    vline: draw((self, x, y, h, c) => (box(self, x, y, 1, h, c), h)),
    fill_rect: draw((self, x, y, w, h, c) => (box(self, x, y, w, h, c), w * h)),
    rect: draw((self, x, y, w, h, c, full = false) => {
      if (truthy(full)) box(self, x, y, w, h, c);
      else {
        box(self, x, y, w, 1, c);
        box(self, x, y + h - 1, w, 1, c);
        box(self, x, y, 1, h, c);
        box(self, x + w - 1, y, 1, h, c);
      }
      return w + h;
    }),
    line: draw((self, x, y, x2, y2, c) => {
      const [dx, dy] = [Math.abs(x2 - x), -Math.abs(y2 - y)],
        [sx, sy] = [x < x2 ? 1 : -1, y < y2 ? 1 : -1];
      for (let e = dx + dy; ;) {
        put(self, x, y, c);
        if (x === x2 && y === y2) break;
        const e2 = 2 * e;
        if (e2 >= dy) {
          e += dy;
          x += sx;
        }
        if (e2 <= dx) {
          e += dx;
          y += sy;
        }
      }
      return (dx - dy) * 4;
    }),
    ellipse: draw((self, x, y, rx, ry, c, full = false) => {
      for (let j = -ry; j <= ry; j++) {
        const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry || 1))));
        if (truthy(full)) box(self, x - half, y + j, 2 * half + 1, 1, c);
        else for (const i of [-half, half]) put(self, x + i, y + j, c);
      }
      if (!truthy(full))
        for (let i = -rx; i <= rx; i++) {
          const half = Math.round(ry * Math.sqrt(Math.max(0, 1 - (i * i) / (rx * rx || 1))));
          for (const j of [-half, half]) put(self, x + i, y + j, c);
        }
      return rx * ry;
    }),
    text: draw((self, s, x, y, c = 1) => {
      [...textOf(s)].forEach((sign, k) => {
        for (let i = 0; i < 5; i++) {
          const column = letterColumn(sign.codePointAt(0), i);
          for (let j = 0; j < 8; j++) if ((column >> j) & 1) put(self, x + k * 8 + i + 1, y + j, c);
        }
      });
      return s.length * 64;
    }),
    scroll: draw((self, dx, dy) => {
      const old = Array.from({ length: self.h }, (_, y) => Array.from({ length: self.w }, (__, x) => get(self, x, y)));
      old.forEach((row, y) => row.forEach((c, x) => put(self, x + dx, y + dy, c)));
      return self.w * self.h;
    }),
    blit: draw((self, from, x, y, key = -1) => {
      for (let j = 0; j < from.h; j++)
        for (let i = 0; i < from.w; i++) {
          const c = get(from, i, j);
          if (c !== key) put(self, x + i, y + j, c);
        }
      return from.w * from.h;
    }),
  });
  return { FrameBuffer, MONO_VLSB, RGB565, GS4_HMSB: GS4, MONO_HLSB, MONO_HMSB, GS2_HMSB: GS2, GS8 };
};
