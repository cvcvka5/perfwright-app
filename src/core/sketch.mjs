// Writes an Arduino sketch with this board's pin numbers and a small test for what is wired to them.
import { netMap } from './doc.mjs';
import { addressOn, busPin, i2cModel } from './i2c.mjs';
import { isGround, isSupply, isResistor } from './names.mjs';

const BOARDS = {
  'arduino-nano': 'Arduino Nano',
  'pro-mini': 'Arduino Pro Mini',
  'pro-micro': 'Arduino Pro Micro',
  'rpi-pico': 'Raspberry Pi Pico',
  'rpi-pico-w': 'Raspberry Pi Pico W',
};
// catalogue pin name -> how a sketch writes it, or null for power and the like
export function pinCode(board, name) {
  if (/pico/.test(board)) {
    const m = /^GP(\d+)$/.exec(name);
    return !m ? null : +m[1] >= 26 && +m[1] <= 28 ? 'A' + (m[1] - 26) : m[1];
  }
  if (board === 'pro-micro' && /^(SDA|SCL)$/.test(name)) return name === 'SDA' ? '2' : '3';
  const m = /^(?:D(\d+)|(A\d))$/.exec(name);
  return m ? (m[1] ?? m[2]) : null;
}

// How to read a sensor with its usual library: the header, the class, extra setup, and what to print.
// `it` is the name of the object. before: lines that fetch the values first.
const EVENTS = it => [`sensors_event_t a_${it}, g_${it}, t_${it};`, `${it}.getEvent(&a_${it}, &g_${it}, &t_${it});`];
const READERS = [
  [
    /bme280/,
    'Adafruit_BME280',
    it => [
      ['temperature', `${it}.readTemperature()`],
      ['humidity', `${it}.readHumidity()`],
      ['hPa', `${it}.readPressure() / 100`],
    ],
  ],
  [
    /bmp280/,
    'Adafruit_BMP280',
    it => [
      ['temperature', `${it}.readTemperature()`],
      ['hPa', `${it}.readPressure() / 100`],
    ],
  ],
  [
    /sht31/,
    'Adafruit_SHT31',
    it => [
      ['temperature', `${it}.readTemperature()`],
      ['humidity', `${it}.readHumidity()`],
    ],
  ],
  [
    /aht20/,
    'Adafruit_AHTX0',
    it => [
      ['temperature', `t_${it}.temperature`],
      ['humidity', `h_${it}.relative_humidity`],
    ],
    { fixed: true, before: it => [`sensors_event_t h_${it}, t_${it};`, `${it}.getEvent(&h_${it}, &t_${it});`] },
  ],
  [
    /mpu6050/,
    'Adafruit_MPU6050',
    it => ['x', 'y', 'z'].map(axis => [axis, `a_${it}.acceleration.${axis}`]),
    { before: EVENTS },
  ],
  [
    /ina219/,
    'Adafruit_INA219',
    it => [
      ['mA', `${it}.getCurrent_mA()`],
      ['V', `${it}.getBusVoltage_V()`],
    ],
    { fixed: true },
  ],
  [
    /ads1115/,
    'Adafruit_ADS1115',
    it => [0, 1, 2, 3].map(k => [`A${k} V`, `${it}.computeVolts(${it}.readADC_SingleEnded(${k}))`]),
    { header: 'Adafruit_ADS1X15' },
  ],
  [
    /bh1750/,
    'BH1750',
    it => [['lux', `${it}.readLightLevel()`]],
    { begin: address => `BH1750::CONTINUOUS_HIGH_RES_MODE, ${address}` },
  ],
];
// the sensors on the bus of this board, each with its reader
function busSensors(doc, cat, nm, refs) {
  return doc.parts.flatMap(part => {
    const model = refs.has(part.ref) && i2cModel(part.id),
      reader = model && READERS.find(([test]) => test.test(part.id));
    if (!reader) return [];
    const [, type, values, { header = type, fixed, before, begin } = {}] = reader,
      name = 'sensor' + part.ref,
      address =
        '0x' +
        addressOn(
          model,
          pin =>
            cat
              .get(part.id)
              .pins.filter(q => pin.test(q.name))
              .map(q => nm.get(`${part.ref}.${q.n}`))[0],
        )
          .toString(16)
          .toUpperCase();
    const open = fixed ? '' : begin ? begin(address) : address;
    return {
      ref: part.ref,
      headers: [header],
      declare: [`${type} ${name};`],
      setup: [`if (!${name}.begin(${open})) Serial.println("${part.ref} does not answer");`],
      before: before?.(name) || [],
      values: values(name),
    };
  });
}
// a sensor on a wire of its own; `pin` is the constant with its number
const wireSensor = ({ ref, name: pin, type }) =>
  type === 'ds18b20'
    ? {
        ref,
        headers: ['OneWire', 'DallasTemperature'],
        declare: [`OneWire wire${ref}(${pin});`, `DallasTemperature dallas${ref}(&wire${ref});`],
        setup: [`dallas${ref}.begin();`],
        before: [`dallas${ref}.requestTemperatures();`],
        values: [['temperature', `dallas${ref}.getTempCByIndex(0)`]],
      }
    : {
        ref,
        headers: ['DHT'],
        declare: [`DHT dht${ref}(${pin}, ${type.toUpperCase()});`],
        setup: [`dht${ref}.begin();`],
        before: [],
        values: [
          ['temperature', `dht${ref}.readTemperature()`],
          ['humidity', `dht${ref}.readHumidity()`],
        ],
      };

// Displays, keys and motors on plain pins. at(name): the Arduino pin a pin of the part is wired to.
const ON_PINS = [
  {
    test: /^ws2812b-strip$/,
    name: 'strip',
    needs: ['DIN'],
    write: (it, at, { value }) => ({
      headers: ['Adafruit_NeoPixel'],
      declare: [`Adafruit_NeoPixel ${it}(${parseInt(value) || 8}, ${at('DIN')}, NEO_GRB + NEO_KHZ800);`],
      setup: [`${it}.begin();`, `${it}.setBrightness(40); // the whole strip at full power needs 60 mA per LED`],
      loop: [
        `for (int i = 0; i < ${it}.numPixels(); i++)`,
        `  ${it}.setPixelColor(i, ${it}.ColorHSV((count * 2000 + i * 6000) % 65536));`,
        `${it}.show();`,
      ],
    }),
  },
  {
    test: /^mcp3008$/,
    name: 'converter',
    needs: ['nCS', 'DIN', 'DOUT', 'CLK'],
    write: (it, at) => ({
      headers: ['Adafruit_MCP3008'],
      declare: [`Adafruit_MCP3008 ${it};`],
      setup: [`${it}.begin(${['CLK', 'DIN', 'DOUT', 'nCS'].map(at).join(', ')});`],
      values: [0, 1, 2, 3, 4, 5, 6, 7].map(n => [`CH${n}`, `${it}.readADC(${n})`]),
      loop: [],
    }),
  },
  {
    test: /^max6675$/,
    name: 'thermo',
    needs: ['SCK', 'CS', 'SO'],
    write: (it, at) => ({
      headers: ['max6675'],
      declare: [`MAX6675 ${it}(${['SCK', 'CS', 'SO'].map(at).join(', ')});`],
      setup: [],
      values: [['temperature', `${it}.readCelsius()`]],
      loop: [],
    }),
  },
  {
    test: /^adafruit-max31855$/,
    name: 'thermo',
    needs: ['CLK', 'CS', 'DO'],
    write: (it, at) => ({
      headers: ['Adafruit_MAX31855'],
      declare: [`Adafruit_MAX31855 ${it}(${['CLK', 'CS', 'DO'].map(at).join(', ')});`],
      setup: [`${it}.begin();`],
      values: [['temperature', `${it}.readCelsius()`]],
      loop: [],
    }),
  },
  {
    test: /^hx711$/,
    name: 'scale',
    needs: ['DT', 'SCK'],
    write: (it, at) => ({
      headers: ['HX711'],
      declare: [`HX711 ${it};`],
      setup: [
        `${it}.begin(${at('DT')}, ${at('SCK')});`,
        `${it}.set_scale(420); // counts per gram, different for every load cell`,
      ],
      values: [['g', `${it}.get_units()`]],
      loop: [],
    }),
  },
  {
    test: /^lcd-(1602|2004)$/,
    needs: ['RS', 'E', 'D4', 'D5', 'D6', 'D7'],
    write: (it, at, { id }) => ({
      headers: ['LiquidCrystal'],
      declare: [`LiquidCrystal ${it}(${['RS', 'E', 'D4', 'D5', 'D6', 'D7'].map(at).join(', ')});`],
      setup: [`${it}.begin(${/2004/.test(id) ? '20, 4' : '16, 2'});`, `${it}.print("Hello");`],
      loop: [`${it}.setCursor(0, 1);`, `${it}.print(count);`],
    }),
  },
  {
    test: /^tm1637-display$/,
    needs: ['CLK', 'DIO'],
    write: (it, at) => ({
      headers: ['TM1637Display'],
      declare: [`TM1637Display ${it}(${at('CLK')}, ${at('DIO')});`],
      setup: [`${it}.setBrightness(5);`],
      loop: [`${it}.showNumberDec(count);`],
    }),
  },
  {
    test: /^max7219-matrix$/,
    needs: ['DIN', 'CLK', 'CS'],
    write: (it, at) => ({
      headers: ['LedControl'],
      declare: [`LedControl ${it}(${at('DIN')}, ${at('CLK')}, ${at('CS')}, 1);`],
      setup: [`${it}.shutdown(0, false);`, `${it}.setIntensity(0, 4);`, `${it}.clearDisplay(0);`],
      loop: [`${it}.setRow(0, count % 8, 1 << (count / 8 % 8)); // one dot wanders over the matrix`],
    }),
  },
  {
    test: /^keypad-4x4$/,
    name: 'keypad',
    needs: ['R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4'],
    write: (it, at, { ref }) => ({
      headers: ['Keypad'],
      declare: [
        `char keys${ref}[4][4] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};`,
        `byte rows${ref}[4] = {${['R1', 'R2', 'R3', 'R4'].map(at).join(', ')}};`,
        `byte columns${ref}[4] = {${['C1', 'C2', 'C3', 'C4'].map(at).join(', ')}};`,
        `Keypad ${it}(makeKeymap(keys${ref}), rows${ref}, columns${ref}, 4, 4);`,
      ],
      setup: [],
      loop: [],
      always: [`char key${ref} = ${it}.getKey();`, `if (key${ref}) Serial.println(key${ref});`],
    }),
  },
  {
    test: /^(ky-040|ec11)-encoder$/,
    name: 'knob',
    needs: [],
    write(it, at, { ref }) {
      const [first, second] = at('CLK') ? ['CLK', 'DT'] : ['A', 'B'];
      return {
        headers: [],
        declare: [
          `const int first${ref} = ${at(first)}, second${ref} = ${at(second)};`,
          `int turns${ref} = 0, last${ref} = HIGH;`,
        ],
        setup: [`pinMode(first${ref}, INPUT_PULLUP);`, `pinMode(second${ref}, INPUT_PULLUP);`],
        loop: [],
        always: [
          `int now${ref} = digitalRead(first${ref});`,
          `if (now${ref} == LOW && last${ref} == HIGH) {`,
          `  turns${ref} += digitalRead(second${ref}) == HIGH ? 1 : -1;`,
          `  Serial.println(turns${ref});`,
          '}',
          `last${ref} = now${ref};`,
        ],
      };
    },
  },
  {
    test: /^uln2003-board$/,
    name: 'motor',
    needs: ['IN1', 'IN2', 'IN3', 'IN4'],
    write: (it, at) => ({
      headers: ['Stepper'],
      declare: [`Stepper ${it}(2048, ${['IN1', 'IN3', 'IN2', 'IN4'].map(at).join(', ')}); // 2048 steps are one turn`],
      setup: [`${it}.setSpeed(10); // turns per minute`],
      loop: [`${it}.step(count % 8 < 4 ? 128 : -128);`],
    }),
  },
];
// the net on the other side of a resistor, for data wires that have one
function behindResistor(doc, nm, net) {
  for (const pin of doc.nets.find(n => n.name === net)?.pins || []) {
    const [ref, k] = pin.split('.');
    if (isResistor(doc.parts.find(p => p.ref === ref)?.id)) return nm.get(`${ref}.${3 - k}`);
  }
}
function onPins(doc, cat, nm, used) {
  const codeOn = new Map(used.map(({ id, code }) => [nm.get(id), code]));
  return doc.parts.flatMap(part => {
    const known = ON_PINS.find(({ test }) => test.test(part.id)),
      netOf = name => nm.get(`${part.ref}.${cat.get(part.id).pins.find(q => q.name === name)?.n}`),
      at = name => codeOn.get(netOf(name)) ?? codeOn.get(behindResistor(doc, nm, netOf(name)));
    if (!known || !known.needs.every(at)) return [];
    return { ref: part.ref, before: [], values: [], ...known.write((known.name || 'display') + part.ref, at, part) };
  });
}

// what one board pin does: { kind, name, pin, note, low } where low means "on" is LOW
function roleOf(doc, cat, nm, board, pinId, code) {
  const seen = new Set([board.ref]),
    near = [],
    look = (net, viaResistor) => {
      for (const id of doc.nets.find(n => n.name === net)?.pins || []) {
        const [ref, k] = id.split('.'),
          p = doc.parts.find(q => q.ref === ref);
        if (!p || seen.has(ref)) continue;
        const def = cat.get(p.id);
        if (isResistor(p.id)) {
          if (viaResistor) continue;
          seen.add(ref);
          const other = nm.get(ref + '.' + (k === '1' ? 2 : 1));
          if (other && !isGround(other) && !isSupply(other)) look(other, ref);
          continue;
        }
        near.push({ p, def, name: def.pins.find(q => q.n === +k).name, net, via: viaResistor });
      }
    };
  look(nm.get(pinId), null);
  const other = (x, leg) => nm.get(x.p.ref + '.' + x.def.pins.find(q => q.name === leg)?.n),
    make = (kind, x, name, more = {}) => ({
      kind,
      name: name + x.p.ref,
      pin: code,
      ref: x.p.ref,
      note: `${x.p.ref} ${x.def.name}${x.via ? ' through ' + x.via : ''}`,
      ...more,
    });
  for (const x of near) {
    const { p, def, name } = x,
      id = p.id;
    if (def.cat === 'led' && def.pins.length === 2) return make('led', x, 'led', { low: name === 'K' });
    if (/^tact-/.test(id)) {
      const far = other(x, name[0] === 'A' ? 'B1' : 'A1') || other(x, name[0] === 'A' ? 'B2' : 'A2');
      return make('button', x, 'button', { low: !isSupply(far) });
    }
    if (/^(SW|SEL)$/.test(name)) return make('button', x, 'button', { low: true });
    if (/^(slide|toggle|ss-12)/.test(id)) return make('button', x, 'switch', { low: true });
    if (id === '74hc595' && { SER: 1, SRCLK: 1, RCLK: 1 }[name])
      return make('shift', x, { SER: 'data', SRCLK: 'clock', RCLK: 'latch' }[name], { leg: name });
    if (name === 'TRIG' && def.cat === 'sensor') return make('trig', x, 'trig');
    if (name === 'ECHO') return make('echo', x, 'echo');
    if (/^buzzer|^speaker|^piezo/.test(id)) return make(id === 'buzzer-active' ? 'out' : 'tone', x, 'buzzer');
    if (/servo/.test(id) && name === 'SIG') return make('servo', x, 'servo');
    const bus = busPin(def, name);
    if (bus) return make('i2c', x, bus.toLowerCase());
    if ((def.cat === 'transistor' && name === 'B') || (def.cat === 'mosfet' && name === 'G'))
      return make('out', x, 'drive');
    if (/^relay-module/.test(id) && name === 'IN') return make('out', x, 'relay');
    if (/^(dht|ds18b20)/.test(id)) return make('wire', x, 'pin', { type: id });
    if (
      code[0] === 'A' &&
      (/^(pot|rv09|bourns-3296)/.test(id) ||
        /ldr|gl5528|thermistor|ntc/.test(id) ||
        /^(VRx|VRy|HORZ|VERT)$/.test(name) ||
        (def.cat === 'sensor' && /^(AO|A0|VOUT|OUT|SIG|S)$/.test(name)))
    )
      return make('analog', x, 'level', /^(VRx|VRy|HORZ|VERT)$/.test(name) ? { label: `${p.ref} ${name}` } : {});
    if (def.cat === 'sensor' && /^(OUT|DO|D0|SIG|S)$/.test(name)) return make('in', x, 'sensor');
  }
  return {
    kind: 'other',
    name: 'pin' + code,
    pin: code,
    note: near.map(x => `${x.p.ref}.${x.name}`).join(', ') || 'nothing yet',
    refs: near.map(x => x.p.ref),
  };
}

// Returns { name, text } or { error }
export function exportSketch(doc, cat, title = 'board') {
  const board = doc.parts.find(p => BOARDS[p.id]);
  if (!board) return { error: 'Add an Arduino Nano, Pro Mini, Pro Micro or Raspberry Pi Pico first.' };
  const nm = netMap(doc),
    used = cat
      .get(board.id)
      .pins.filter(q => nm.has(board.ref + '.' + q.n) && pinCode(board.id, q.name) != null)
      .map(q => ({ code: pinCode(board.id, q.name), id: board.ref + '.' + q.n }));
  if (!used.length) return { error: `Nothing is wired to a signal pin of ${board.ref} yet.` };
  const roles = used.map(u => roleOf(doc, cat, nm, board, u.id, u.code)),
    all = k => roles.filter(r => r.kind === k),
    seen = new Set();
  for (const r of roles) {
    let n = r.name;
    for (let i = 2; seen.has(n); i++) n = r.name + '_' + i;
    r.name = n;
    seen.add(n);
  }
  // everything on a net with a bus pin of the board
  const onBus = new Set(
    used
      .filter((_, i) => roles[i].kind === 'i2c')
      .flatMap(({ id }) => doc.nets.find(net => net.pins.includes(id)).pins.map(pin => pin.split('.')[0])),
  );
  const leds = all('led'),
    buttons = all('button'),
    analog = all('analog'),
    inputs = all('in'),
    outs = all('out'),
    tones = all('tone'),
    servos = all('servo'),
    i2c = all('i2c').length > 0,
    sensors = [...busSensors(doc, cat, nm, onBus), ...all('wire').map(wireSensor), ...onPins(doc, cat, nm, used)];
  const pair = (kind, ref) => roles.find(r => r.kind === kind && r.ref === ref),
    sonar = all('trig')
      .map(t => [t, pair('echo', t.ref)])
      .filter(x => x[1]);
  const chips = [...new Set(all('shift').map(r => r.ref))]
    .map(ref => ['SER', 'SRCLK', 'RCLK'].map(leg => roles.find(r => r.ref === ref && r.leg === leg)))
    .filter(c => c.every(Boolean));
  const L = [],
    loop = [],
    setup = [],
    on = r => (r.low ? 'LOW' : 'HIGH'),
    off = r => (r.low ? 'HIGH' : 'LOW');
  L.push(
    `// ${title.replace(/[^\w .,+-]/g, '')}: pins for ${board.ref}, ${BOARDS[board.id]}`,
    '// Written from the wiring in Perfwright. It tests each connection; replace loop() with your own code.',
    '',
  );
  if (i2c) L.push('#include <Wire.h>');
  for (const header of new Set(sensors.flatMap(sensor => sensor.headers))) L.push(`#include <${header}.h>`);
  if (servos.length) L.push('#include <Servo.h>');
  if (i2c || servos.length || sensors.length) L.push('');
  const inDisplays = new Set(sensors.filter(sensor => sensor.loop || sensor.always).map(sensor => sensor.ref));
  for (const r of roles.filter(
    x => x.kind !== 'i2c' && !(x.kind === 'other' && x.refs?.some(ref => inDisplays.has(ref))),
  ))
    L.push(
      `const int ${r.name} = ${r.pin}; // ${r.note}${/^[01]$/.test(r.pin) && !/pico|pro-micro/.test(board.id) ? '. Shared with USB serial, so unplug it while uploading' : ''}`,
    );
  for (const r of servos) L.push(`Servo motor${r.ref};`);
  for (const { declare } of sensors) L.push(...declare);
  L.push('', 'unsigned long lastStep = 0;', 'unsigned int count = 0;', '');
  for (const [t, e] of sonar)
    L.push(
      `// distance in cm, or -1 when nothing answers`,
      `long distance${t.ref}() {`,
      `  digitalWrite(${t.name}, LOW);`,
      '  delayMicroseconds(2);',
      `  digitalWrite(${t.name}, HIGH);`,
      '  delayMicroseconds(10);',
      `  digitalWrite(${t.name}, LOW);`,
      `  unsigned long us = pulseIn(${e.name}, HIGH, 30000);`,
      '  return us ? us / 58 : -1;',
      '}',
      '',
    );
  setup.push('Serial.begin(9600);');
  for (const r of [...leds, ...outs]) setup.push(`pinMode(${r.name}, OUTPUT);`);
  for (const r of outs) setup.push(`digitalWrite(${r.name}, LOW); // stays off until your code turns it on`);
  for (const r of tones) setup.push(`pinMode(${r.name}, OUTPUT);`, `tone(${r.name}, 880, 150);`);
  for (const r of buttons)
    setup.push(`pinMode(${r.name}, ${r.low ? 'INPUT_PULLUP' : 'INPUT'}); // reads ${on(r)} when closed`);
  for (const r of inputs) setup.push(`pinMode(${r.name}, INPUT);`);
  for (const [t, e] of sonar) setup.push(`pinMode(${t.name}, OUTPUT);`, `pinMode(${e.name}, INPUT);`);
  for (const c of chips) for (const r of c) setup.push(`pinMode(${r.name}, OUTPUT);`);
  for (const r of servos) setup.push(`motor${r.ref}.attach(${r.name});`, `motor${r.ref}.write(90);`);
  if (i2c)
    setup.push(
      'Wire.begin();',
      'for (byte a = 8; a < 120; a++) {',
      '  Wire.beginTransmission(a);',
      '  if (Wire.endTransmission() == 0) {',
      '    Serial.print("I2C device at 0x");',
      '    Serial.println(a, HEX);',
      '  }',
      '}',
    );
  for (const sensor of sensors) setup.push(...sensor.setup);
  for (const { always = [] } of sensors) loop.push(...always);
  loop.push('if (millis() - lastStep < 500) return;', 'lastStep = millis();', 'count++;');
  leds.forEach((r, i) =>
    loop.push(
      `digitalWrite(${r.name}, ${leds.length > 1 ? `count % ${leds.length} == ${i}` : 'count % 2'} ? ${on(r)} : ${off(r)});`,
    ),
  );
  for (const [d, c, l] of chips)
    loop.push(
      `digitalWrite(${l.name}, LOW);`,
      `shiftOut(${d.name}, ${c.name}, MSBFIRST, 1 << (count % 8)); // one output at a time`,
      `digitalWrite(${l.name}, HIGH);`,
    );
  for (const r of buttons) loop.push(`if (digitalRead(${r.name}) == ${on(r)}) Serial.println("${r.ref} is closed");`);
  const show = (label, expr) => loop.push(`Serial.print("${label} ");`, `Serial.println(${expr});`);
  for (const r of analog) show(r.label || r.ref, `analogRead(${r.name})`);
  for (const r of inputs) show(r.ref, `digitalRead(${r.name})`);
  for (const { ref, before, values, loop: more = [] } of sensors) {
    loop.push(...before, ...more);
    for (const [what, expression] of values) show(`${ref} ${what}`, expression);
  }
  for (const [t] of sonar) show(t.ref + ' cm', `distance${t.ref}()`);
  L.push('void setup() {', ...setup.map(s => '  ' + s), '}', '', 'void loop() {', ...loop.map(s => '  ' + s), '}', '');
  return {
    name:
      (title
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'board') + '.ino',
    text: L.join('\n'),
  };
}
