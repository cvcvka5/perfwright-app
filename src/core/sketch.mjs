// Writes an Arduino sketch with this board's pin numbers and a small test for what is wired to them.
import { boardOf } from './boards.mjs';
import { addressOn, i2cModel } from './i2c.mjs';
import { programName, reach, rolesOf } from './roles.mjs';

const BOARDS = {
  'arduino-nano': 'Arduino Nano',
  'arduino-uno': 'Arduino Uno',
  atmega328p: 'ATmega328P',
  attiny85: 'ATtiny85',
  'pro-mini': 'Arduino Pro Mini',
  'pro-micro': 'Arduino Pro Micro',
  'rpi-pico': 'Raspberry Pi Pico',
  'rpi-pico-w': 'Raspberry Pi Pico W',
  'rpi-pico-2': 'Raspberry Pi Pico 2',
  'rpi-pico-2-w': 'Raspberry Pi Pico 2 W',
};
// catalogue pin name -> how a sketch writes it, or null for power and the like
export function pinCode(board, name) {
  name = boardOf(board)?.code?.[name] || name;
  if (/^rpi-pico/.test(board)) {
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
    /adxl345/,
    'Adafruit_ADXL345_Unified',
    it => ['x', 'y', 'z'].map(axis => [axis, `e_${it}.acceleration.${axis}`]),
    { header: 'Adafruit_ADXL345_U', before: it => [`sensors_event_t e_${it};`, `${it}.getEvent(&e_${it});`] },
  ],
  [/vl53l0x/, 'Adafruit_VL53L0X', it => [['mm', `${it}.readRange()`]]],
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
const oledLoop = it => [
  `${it}.clearDisplay();`,
  `${it}.setTextSize(2);`,
  `${it}.setCursor(0, 0);`,
  `${it}.print("Hello");`,
  `${it}.setCursor(0, 24);`,
  `${it}.print(count);`,
  `${it}.display();`,
];
// displays on the bus get something written on them, so that the screen is not left blank
const BUS_DISPLAYS = [
  [
    /^lcd-1602-i2c$/,
    (it, address) => ({
      headers: ['LiquidCrystal_I2C'],
      declare: [`LiquidCrystal_I2C ${it}(${address}, 16, 2);`],
      setup: [`${it}.init();`, `${it}.backlight();`, `${it}.print("Hello");`],
      loop: [`${it}.setCursor(0, 1);`, `${it}.print(count);`],
    }),
  ],
  [
    /^sh1106-oled$/,
    (it, address) => ({
      headers: ['Adafruit_GFX', 'Adafruit_SH110X'],
      declare: [`Adafruit_SH1106G ${it}(128, 64, &Wire, -1);`],
      setup: [`${it}.begin(${address}, true);`, `${it}.setTextColor(SH110X_WHITE);`],
      loop: oledLoop(it),
    }),
  ],
  [
    /^ssd1306-i2c/,
    (it, address) => ({
      headers: ['Adafruit_GFX', 'Adafruit_SSD1306'],
      declare: [`Adafruit_SSD1306 ${it}(128, 64, &Wire, -1);`],
      setup: [`${it}.begin(SSD1306_SWITCHCAPVCC, ${address});`, `${it}.setTextColor(SSD1306_WHITE);`],
      loop: oledLoop(it),
    }),
  ],
];
const busAddress = (part, model, cat, nm) =>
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
function busDisplays(doc, cat, nm, refs) {
  return doc.parts.flatMap(part => {
    const known = refs.has(part.ref) && BUS_DISPLAYS.find(([test]) => test.test(part.id));
    if (!known) return [];
    const written = known[1]('display' + part.ref, busAddress(part, i2cModel(part.id), cat, nm));
    return { ref: part.ref, before: [], values: [], ...written };
  });
}
// the sensors on the bus of this board, each with its reader
function busSensors(doc, cat, nm, refs) {
  return doc.parts.flatMap(part => {
    const model = refs.has(part.ref) && i2cModel(part.id),
      reader = model && READERS.find(([test]) => test.test(part.id));
    if (!reader) return [];
    const [, type, values, { header = type, fixed, before, begin } = {}] = reader,
      name = 'sensor' + part.ref,
      address = busAddress(part, model, cat, nm);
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
    test: /^ds1302$/,
    needs: ['CE', 'IO', 'SCLK'],
    write: (it, at) => ({
      headers: ['DS1302'],
      declare: [`DS1302 ${it}(${at('CE')}, ${at('IO')}, ${at('SCLK')});`],
      setup: ['Serial.begin(9600);'],
      loop: [
        `Time t_${it} = ${it}.getTime();`,
        `Serial.print(t_${it}.hour);`,
        `Serial.print(":");`,
        `Serial.print(t_${it}.min);`,
        `Serial.print(":");`,
        `Serial.println(t_${it}.sec);`,
      ],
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
  ...[
    [/^st7735-tft-18$/, 'Adafruit_ST7735', ['CS', 'A0', 'SDA', 'SCK', 'RESET'], 'initR(INITR_BLACKTAB)'],
    [/^st7789-13$/, 'Adafruit_ST7789', ['CS', 'DC', 'SDA', 'SCL', 'RES'], 'init(240, 240)'],
    [/^adafruit-tft-1-14$/, 'Adafruit_ST7789', ['TFTCS', 'DC', 'MOSI', 'SCK', 'RST'], 'init(135, 240)'],
    [/^adafruit-ili9341-tft$/, 'Adafruit_ILI9341', ['CS', 'D/C', 'MOSI', 'CLK', 'RST'], 'begin()'],
  ].map(([test, type, legs, begin]) => ({
    test,
    needs: legs.slice(0, 4),
    write(it, at) {
      const [cs, dc, data, clock, reset = '-1'] = legs.map(at),
        hardware = data === '11' && clock === '13'; // the SPI pins of a Nano
      return {
        headers: ['Adafruit_GFX', type],
        declare: [
          `${type} ${it}(${[cs, dc, ...(hardware ? [] : [data, clock]), reset].join(', ')}); // CS, DC, ${hardware ? '' : 'data, clock, '}reset`,
        ],
        setup: [
          `${it}.${begin};`,
          `${it}.setRotation(1); // 0 to 3, a quarter turn each`,
          `${it}.fillScreen(0x0000);`,
          `${it}.setTextColor(0xFFE0, 0x0000); // yellow on black: five bits red, six green, five blue`,
          `${it}.setTextSize(3);`,
        ],
        loop: [`${it}.setCursor(10, 10);`, `${it}.print(count);`],
      };
    },
  })),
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
    test: /a4988$|drv8825$/,
    name: 'motor',
    needs: ['STEP', 'DIR'],
    write: (it, at, { ref }) => ({
      headers: [],
      declare: [`const int step${ref} = ${at('STEP')}, direction${ref} = ${at('DIR')};`],
      setup: [`pinMode(step${ref}, OUTPUT);`, `pinMode(direction${ref}, OUTPUT);`],
      loop: [
        `digitalWrite(direction${ref}, count % 2);`,
        `for (int i = 0; i < 100; i++) { // half a turn when it makes full steps`,
        `  digitalWrite(step${ref}, HIGH);`,
        '  delayMicroseconds(10);',
        `  digitalWrite(step${ref}, LOW);`,
        '  delay(4);',
        '}',
      ],
    }),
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
function onPins(doc, cat, nm, used) {
  const wired = reach(doc, cat, nm, used);
  return doc.parts.flatMap(part => {
    const known = ON_PINS.find(({ test }) => test.test(part.id)),
      at = name => wired(part, name);
    if (!known || !known.needs.every(at)) return [];
    return { ref: part.ref, before: [], values: [], ...known.write((known.name || 'display') + part.ref, at, part) };
  });
}

// Returns { name, text } or { error }
export function exportSketch(doc, cat, title = 'board', ref) {
  const isFor = p => BOARDS[p.id] && (!ref || p.ref === ref);
  const board = doc.parts.find(isFor);
  if (!board) return { error: 'Add an Arduino Nano, Pro Mini, Pro Micro or Raspberry Pi Pico first.' };
  const { nm, used, roles, all, onBus, sonar, chips } = rolesOf(doc, cat, board, name => {
    const code = pinCode(board.id, name);
    return code === null ? null : { code, measures: code[0] === 'A' };
  });
  if (!used.length) return { error: `Nothing is wired to a signal pin of ${board.ref} yet.` };
  const leds = all('led'),
    buttons = all('button'),
    analog = all('analog'),
    inputs = all('in'),
    outs = all('out'),
    tones = all('tone'),
    servos = all('servo'),
    i2c = all('i2c').length > 0,
    sensors = [
      ...busDisplays(doc, cat, nm, onBus),
      ...busSensors(doc, cat, nm, onBus),
      ...all('wire').map(wireSensor),
      ...onPins(doc, cat, nm, used),
    ];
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
  return { name: programName(title) + '.ino', text: L.join('\n') };
}
