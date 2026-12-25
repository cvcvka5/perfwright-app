// Writes a Python program with this board's pin numbers and a small test for what is wired to them.
import { boardOf, codeName } from './boards.mjs';
import { addressOn, i2cModel } from './i2c.mjs';
import { programName, reach, rolesOf } from './roles.mjs';

// ---- sensors and displays on I2C, with send(address, ...bytes) and receive(address, count) ----
// setup: lines before the loop, each: lines in the loop, show: what is printed. a is the address, it a name for the part.
const BUS_PARTS = [
  [
    /bme280|bmp280/,
    (it, a) => ({
      from: ['struct'],
      setup: [`send(${a}, 0xf4, 0x27)`, `send(${a}, 0x88)`, `t1, t2, t3 = struct.unpack('<Hhh', receive(${a}, 6))`],
      each: [
        `send(${a}, 0xfa)`,
        `d = receive(${a}, 3)`,
        'raw = d[0] << 12 | d[1] << 4 | d[2] >> 4',
        'x = raw / 131072 - t1 / 8192',
        `${it} = ((raw / 16384 - t1 / 1024) * t2 + x * x * t3) / 5120`,
      ],
      show: [['temperature', `round(${it}, 1)`]],
    }),
  ],
  [
    /sht31/,
    (it, a) => ({
      setup: [],
      each: [`send(${a}, 0x24, 0x00)`, 'time.sleep(0.02)', `d = receive(${a}, 6)`],
      show: [
        ['temperature', 'round((d[0] << 8 | d[1]) * 175 / 65535 - 45, 1)'],
        ['humidity', 'round((d[3] << 8 | d[4]) * 100 / 65535)'],
      ],
    }),
  ],
  [
    /aht20/,
    (it, a) => ({
      setup: [`send(${a}, 0xbe, 0x08, 0x00)`, 'time.sleep(0.01)'],
      each: [`send(${a}, 0xac, 0x33, 0x00)`, 'time.sleep(0.08)', `d = receive(${a}, 6)`],
      show: [
        ['temperature', 'round(((d[3] & 15) << 16 | d[4] << 8 | d[5]) * 200 / 1048576 - 50, 1)'],
        ['humidity', 'round((d[1] << 12 | d[2] << 4 | d[3] >> 4) * 100 / 1048576)'],
      ],
    }),
  ],
  [
    /mpu6050/,
    (it, a) => ({
      from: ['struct'],
      setup: [`send(${a}, 0x6b, 0)  # wakes it up`],
      each: [`send(${a}, 0x3b)`, `x, y, z = struct.unpack('>hhh', receive(${a}, 6))`],
      show: [['x y z in g', 'round(x / 16384, 2), round(y / 16384, 2), round(z / 16384, 2)']],
    }),
  ],
  [
    /adxl345/,
    (it, a) => ({
      from: ['struct'],
      setup: [`send(${a}, 0x2d, 0x08)  # starts measuring`],
      each: [`send(${a}, 0x32)`, `x, y, z = struct.unpack('<hhh', receive(${a}, 6))`],
      show: [['x y z in g', 'round(x / 256, 2), round(y / 256, 2), round(z / 256, 2)']],
    }),
  ],
  [
    /vl53l0x/,
    (it, a) => ({
      setup: [],
      each: [
        `send(${a}, 0x00, 0x01)  # one measurement`,
        'time.sleep(0.03)',
        `send(${a}, 0x1e)`,
        `d = receive(${a}, 2)`,
      ],
      show: [['mm', 'd[0] << 8 | d[1]']],
    }),
  ],
  [
    /bh1750/,
    (it, a) => ({
      setup: [`send(${a}, 0x10)`],
      each: [`d = receive(${a}, 2)`],
      show: [['lux', 'round((d[0] << 8 | d[1]) / 1.2)']],
    }),
  ],
  [
    /ina219/,
    (it, a) => ({
      from: ['struct'],
      setup: [],
      each: [
        `send(${a}, 1)`,
        `shunt, = struct.unpack('>h', receive(${a}, 2))`,
        `send(${a}, 2)`,
        `d = receive(${a}, 2)`,
      ],
      show: [
        ['mA', 'shunt / 10'],
        ['V', '((d[0] << 8 | d[1]) >> 3) * 0.004'],
      ],
    }),
  ],
  [
    /ads1115/,
    (it, a) => ({
      from: ['struct'],
      setup: [],
      each: [
        'volts = []',
        'for channel in range(4):',
        `    send(${a}, 1, 0xc3 | channel << 4, 0x83)`,
        '    time.sleep(0.01)',
        `    send(${a}, 0)`,
        `    volts.append(round(struct.unpack('>h', receive(${a}, 2))[0] * 4.096 / 32768, 2))`,
      ],
      show: [['A0 to A3 in V', 'volts']],
    }),
  ],
  [
    /ds1307|ds3231/,
    (it, a) => ({
      setup: [],
      each: [`send(${a}, 0)`, `second, minute, hour = receive(${a}, 3)`],
      show: [['time', "f'{hour & 0x3f:02x}:{minute:02x}:{second & 0x7f:02x}'"]],
    }),
  ],
];
// displays on I2C, with the libraries for MicroPython
const BUS_DISPLAYS = [
  [/^ssd1306-i2c/, 'ssd1306', 'SSD1306_I2C'],
  [/^sh1106-oled$/, 'sh1106', 'SH1106_I2C'],
].map(([test, library, name]) => [
  test,
  (it, a) => ({
    library,
    imports: [`from ${library} import ${name}`],
    setup: [`${it} = ${name}(128, 64, i2c, addr=${a})`],
    each: [`${it}.fill(0)`, `${it}.text('Hello', 0, 0)`, `${it}.text(str(count), 0, 16)`, `${it}.show()`],
  }),
]);
BUS_DISPLAYS.push([
  /^lcd-1602-i2c$/,
  (it, a) => ({
    library: 'pico_i2c_lcd',
    imports: ['from pico_i2c_lcd import I2cLcd'],
    setup: [`${it} = I2cLcd(i2c, ${a}, 2, 16)`, `${it}.putstr('Hello')`],
    each: [`${it}.move_to(0, 1)`, `${it}.putstr(str(count))`],
  }),
]);

// ---- MicroPython ----
const SCK = [2, 6, 18, 22, 10, 14, 26],
  MOSI = [3, 7, 19, 23, 11, 15, 27];
// on an ESP32 any pins will do; a Pico has its two buses on fixed ones
const spiOf = (at, sck, mosi, miso) => {
  const more = miso === undefined ? '' : `, miso=Pin(${miso})`;
  if (at.anyPins) return `SPI(1, sck=Pin(${sck}), mosi=Pin(${mosi})${more})`;
  const [a, b] = [SCK.indexOf(+sck) >> 2, MOSI.indexOf(+mosi) >> 2];
  return SCK.includes(+sck) && MOSI.includes(+mosi) && a === b
    ? `SPI(${a}, sck=Pin(${sck}), mosi=Pin(${mosi})${more})`
    : null;
};
// colour displays: how the program names their pins, width, height, the first column and row, the way they are written, and
// whether they show colours turned over
const COLOUR = [
  [/^st7735-tft-18$/, ['SCK', 'SDA', 'CS', 'A0', 'RESET'], [128, 160, 0, 0], 0xc0, false],
  [/^st7789-13$/, ['SCL', 'SDA', 'CS', 'DC', 'RES'], [240, 240, 0, 0], 0x00, true],
  [/^adafruit-tft-1-14$/, ['SCK', 'MOSI', 'TFTCS', 'DC', 'RST'], [135, 240, 52, 40], 0x00, true],
  [/^adafruit-ili9341-tft$/, ['CLK', 'MOSI', 'CS', 'D/C', 'RST'], [240, 320, 0, 0], 0x48, false],
].map(([test, pins, [width, height, left, top], way, turned]) => [
  test,
  pins,
  (it, at) => {
    const [sck, mosi, cs, dc, reset] = pins.map(at),
      spi = spiOf(at, sck, mosi);
    return (
      spi && {
        need: ['Pin', 'SPI'],
        imports: ['import framebuf'],
        setup: [
          `spi = ${spi.slice(0, -1)}, baudrate=20000000)`,
          `select, isdata, reset = Pin(${cs}, Pin.OUT, value=1), Pin(${dc}, Pin.OUT), Pin(${reset}, Pin.OUT, value=1)`,
        ],
        helpers: [
          "def command(code, data=b''):",
          '    select.value(0)',
          '    isdata.value(0)',
          '    spi.write(bytes((code,)))',
          '    isdata.value(1)',
          '    if data:',
          '        spi.write(data)',
          '    select.value(1)',
          '',
          '# x and y in dots from the top left, colour as 0xRRGGBB',
          'def show(text, x, y, colour):',
          '    red, green, blue = colour >> 16, colour >> 8 & 255, colour & 255',
          '    dots = (red & 0xf8) << 8 | (green & 0xfc) << 3 | blue >> 3',
          '    width = 8 * len(text)',
          '    picture = bytearray(width * 16)',
          '    area = framebuf.FrameBuffer(picture, width, 8, framebuf.RGB565)',
          '    area.text(text, 0, 0, (dots & 255) << 8 | dots >> 8)  # the display wants the high byte first',
          `    command(0x2a, struct.pack('>HH', x${left ? ` + ${left}` : ''}, x + width - 1${left ? ` + ${left}` : ''}))`,
          `    command(0x2b, struct.pack('>HH', y${top ? ` + ${top}` : ''}, y + 7${top ? ` + ${top}` : ''}))`,
          '    command(0x2c, picture)',
          '',
          'reset.value(0)',
          'time.sleep(0.01)',
          'reset.value(1)',
          'time.sleep(0.12)',
          'command(0x11)  # wakes it up',
          'time.sleep(0.12)',
          "command(0x3a, b'\\x55')  # 16 bits for each dot",
          `command(0x36, b'\\x${way.toString(16).padStart(2, '0')}')`,
          ...(turned ? ['command(0x21)'] : []),
          'command(0x29)',
          `for y in range(0, ${height}, 8):  # clears it`,
          `    show(' ' * ${Math.ceil(width / 8)}, 0, y, 0)`,
        ],
        from: ['struct'],
        each: ["show('Hello', 8, 8, 0xffffff)", "show('{:5}'.format(count), 8, 24, 0xffc000)"],
      }
    );
  },
]);
const LCD = ['RS', 'E', 'D4', 'D5', 'D6', 'D7'];
const COILS = ['IN1', 'IN2', 'IN3', 'IN4'];
const MICRO = {
  led: r => ({ need: ['Pin'], make: `Pin(${r.pin}, Pin.OUT)` }),
  out: r => ({ need: ['Pin'], make: `Pin(${r.pin}, Pin.OUT, value=0)` }),
  shift: r => ({ need: ['Pin'], make: `Pin(${r.pin}, Pin.OUT)` }),
  button: r => ({
    need: ['Pin'],
    make: `Pin(${r.pin}, Pin.IN, Pin.PULL_${r.low ? 'UP' : 'DOWN'})`,
    each: [`if ${r.name}.value() == ${r.low ? 0 : 1}:`, `    print('${r.ref} is closed')`],
  }),
  in: r => ({ need: ['Pin'], make: `Pin(${r.pin}, Pin.IN)`, each: [`print('${r.ref}', ${r.name}.value())`] }),
  analog: r => ({
    need: ['Pin', 'ADC'],
    make: `ADC(Pin(${r.pin}))`,
    each: [`print('${r.label || r.ref}', ${r.name}.read_u16())  # 0 to 65535`],
  }),
  tone: r => ({
    need: ['Pin', 'PWM'],
    make: `PWM(Pin(${r.pin}), freq=880, duty_u16=32768)`,
    setup: ['time.sleep(0.15)', `${r.name}.duty_u16(0)`],
  }),
  servo: r => ({
    need: ['Pin', 'PWM'],
    make: `PWM(Pin(${r.pin}), freq=50, duty_ns=1500000)`,
    each: [`${r.name}.duty_ns(1000000 if count % 4 < 2 else 2000000)  # 1 to 2 ms, end to end`],
  }),
  wire: r =>
    r.type === 'ds18b20'
      ? {
          need: ['Pin'],
          imports: ['import ds18x20', 'import onewire'],
          make: `ds18x20.DS18X20(onewire.OneWire(Pin(${r.pin})))`,
          each: [
            `${r.name}.convert_temp()`,
            'time.sleep(0.75)',
            `for rom in ${r.name}.scan():`,
            `    print('${r.ref} temperature', ${r.name}.read_temp(rom))`,
          ],
        }
      : {
          need: ['Pin'],
          imports: ['import dht'],
          make: `dht.${r.type.toUpperCase()}(Pin(${r.pin}))`,
          each: [
            `${r.name}.measure()`,
            `print('${r.ref} temperature', ${r.name}.temperature(), 'humidity', ${r.name}.humidity())`,
          ],
        },
  sonar: (trig, echo) => ({
    need: ['Pin', 'time_pulse_us'],
    setup: [
      `${trig.name} = Pin(${trig.pin}, Pin.OUT, value=0)  # ${trig.note}`,
      `${echo.name} = Pin(${echo.pin}, Pin.IN)  # ${echo.note}`,
    ],
    each: [
      `${trig.name}.value(1)`,
      'time.sleep_us(10)',
      `${trig.name}.value(0)`,
      `print('${trig.ref} cm', time_pulse_us(${echo.name}, 1, 30000) / 58)`,
    ],
  }),
  shiftOut: ([data, clock, latch]) => ({
    each: [
      'for bit in range(7, -1, -1):  # one output at a time',
      `    ${data.name}.value((1 << count % 8) >> bit & 1)`,
      `    ${clock.name}.value(1)`,
      `    ${clock.name}.value(0)`,
      `${latch.name}.value(1)`,
      `${latch.name}.value(0)`,
    ],
  }),
  write: (r, on) => `${r.name}.value(${on})`,
  bus: ({ sda, scl }) => ({
    need: ['Pin', scl % 2 && sda === scl - 1 ? 'I2C' : 'SoftI2C'],
    setup: [
      scl % 2 && sda === scl - 1
        ? `i2c = I2C(${(sda >> 1) & 1}, sda=Pin(${sda}), scl=Pin(${scl}))`
        : `i2c = SoftI2C(sda=Pin(${sda}), scl=Pin(${scl}))`,
      "print('I2C devices at', [hex(address) for address in i2c.scan()])",
    ],
    helpers: [
      'def send(address, *data):',
      '    i2c.writeto(address, bytes(data))',
      '',
      'def receive(address, count):',
      '    return i2c.readfrom(address, count)',
    ],
  }),
  parts: [
    ...COLOUR,
    [
      /a4988$|drv8825$/,
      ['STEP', 'DIR'],
      (it, at) => ({
        need: ['Pin'],
        setup: [`${it}step = Pin(${at('STEP')}, Pin.OUT)`, `${it}way = Pin(${at('DIR')}, Pin.OUT)`],
        each: [
          `${it}way.value(count % 2)`,
          'for i in range(100):  # half a turn when it makes full steps',
          `    ${it}step.value(1)`,
          '    time.sleep_us(10)',
          `    ${it}step.value(0)`,
          '    time.sleep_ms(4)',
        ],
      }),
    ],
    [
      /^uln2003-board$/,
      COILS,
      (it, at) => ({
        need: ['Pin'],
        setup: [`${it} = [Pin(n, Pin.OUT) for n in (${COILS.map(at).join(', ')})]`],
        each: [
          'for i in range(512):  # 4096 half steps are one turn',
          `    for n, coil in enumerate(${it}):`,
          '        coil.value((0b10000011, 0b00001110, 0b00111000, 0b11100000)[n] >> i % 8 & 1)',
          '    time.sleep_ms(1)',
        ],
      }),
    ],
    [
      /^sparkfun-tb6612fng$/,
      ['AIN1', 'AIN2', 'PWMA'],
      (it, at) => ({
        need: ['Pin', 'PWM'],
        setup: [
          `${it}first, ${it}second = Pin(${at('AIN1')}, Pin.OUT), Pin(${at('AIN2')}, Pin.OUT)`,
          `${it}speed = PWM(Pin(${at('PWMA')}), freq=1000, duty_u16=32768)  # half speed`,
        ],
        each: [`${it}first.value(count % 4 < 2)  # one way, then the other`, `${it}second.value(count % 4 >= 2)`],
      }),
    ],
    [
      /^ws2812b-strip$/,
      ['DIN'],
      (it, at, { value }) => ({
        need: ['Pin'],
        imports: ['from neopixel import NeoPixel'],
        setup: [`${it} = NeoPixel(Pin(${at('DIN')}), ${parseInt(value) || 8})`],
        each: [
          `for i in range(len(${it})):`,
          `    ${it}[i] = ((40, 0, 0), (0, 40, 0), (0, 0, 40))[(i + count) % 3]  # full power needs 60 mA per LED`,
          `${it}.write()`,
        ],
      }),
    ],
    [
      /^lcd-(1602|2004)$/,
      LCD,
      (it, at, { id }) => ({
        need: ['Pin'],
        library: 'gpio_lcd',
        imports: ['from gpio_lcd import GpioLcd'],
        setup: [
          `${it} = GpioLcd(${LCD.map((leg, i) => `${['rs', 'enable', 'd4', 'd5', 'd6', 'd7'][i]}_pin=Pin(${at(leg)})`).join(', ')}, num_lines=${/2004/.test(id) ? 4 : 2}, num_columns=${/2004/.test(id) ? 20 : 16})`,
          `${it}.putstr('Hello')`,
        ],
        each: [`${it}.move_to(0, 1)`, `${it}.putstr(str(count))`],
      }),
    ],
    [
      /^tm1637-display$/,
      ['CLK', 'DIO'],
      (it, at) => ({
        need: ['Pin'],
        library: 'tm1637',
        imports: ['from tm1637 import TM1637'],
        setup: [`${it} = TM1637(clk=Pin(${at('CLK')}), dio=Pin(${at('DIO')}))`],
        each: [`${it}.number(count)`],
      }),
    ],
    [
      /^ds1302$/,
      ['CE', 'IO', 'SCLK'],
      (it, at) => ({
        need: ['Pin'],
        library: 'ds1302',
        imports: ['from ds1302 import DS1302'],
        setup: [`${it} = DS1302(clk=Pin(${at('SCLK')}), dio=Pin(${at('IO')}), cs=Pin(${at('CE')}))`],
        each: [`print(${it}.date_time())`],
      }),
    ],
    [
      /^max7219-matrix$/,
      ['DIN', 'CLK', 'CS'],
      (it, at) =>
        spiOf(at, at('CLK'), at('DIN')) && {
          need: ['Pin', 'SPI'],
          library: 'max7219',
          imports: ['from max7219 import Matrix8x8'],
          setup: [
            `${it} = Matrix8x8(${spiOf(at, at('CLK'), at('DIN'))}, Pin(${at('CS')}, Pin.OUT), 1)`,
            `${it}.brightness(4)`,
          ],
          each: [
            `${it}.fill(0)`,
            `${it}.pixel(count % 8, count // 8 % 8, 1)  # one dot wanders over the matrix`,
            `${it}.show()`,
          ],
        },
    ],
    [
      /^mcp3008$/,
      ['nCS', 'DIN', 'DOUT', 'CLK'],
      (it, at) =>
        spiOf(at, at('CLK'), at('DIN'), at('DOUT')) && {
          need: ['Pin', 'SPI'],
          setup: [
            `${it} = ${spiOf(at, at('CLK'), at('DIN'), at('DOUT'))}`,
            `select = Pin(${at('nCS')}, Pin.OUT, value=1)`,
          ],
          each: [
            'for channel in range(8):',
            '    answer = bytearray(3)',
            '    select.value(0)',
            `    ${it}.write_readinto(bytes((1, 0x80 | channel << 4, 0)), answer)`,
            '    select.value(1)',
            "    print('CH', channel, (answer[1] & 3) << 8 | answer[2])",
          ],
        },
    ],
  ],
  displays: BUS_DISPLAYS,
};

// ---- Python on a Raspberry Pi with Linux ----
const zero =
  (cls, more = '') =>
  r => ({ zero: [cls], make: `${cls}(${r.pin}${more})` });
const FULL = {
  led: r => ({ zero: ['LED'], make: `LED(${r.pin}${r.low ? ', active_high=False' : ''})` }),
  out: zero('OutputDevice'),
  shift: zero('OutputDevice'),
  button: r => ({
    zero: ['Button'],
    make: `Button(${r.pin}${r.low ? '' : ', pull_up=False'})`,
    each: [`if ${r.name}.is_pressed:`, `    print('${r.ref} is closed')`],
  }),
  in: r => ({ zero: ['InputDevice'], make: `InputDevice(${r.pin})`, each: [`print('${r.ref}', ${r.name}.value)`] }),
  tone: r => ({
    zero: ['PWMOutputDevice'],
    make: `PWMOutputDevice(${r.pin}, frequency=880, initial_value=0.5)`,
    setup: ['time.sleep(0.15)', `${r.name}.off()`],
  }),
  servo: r => ({ zero: ['Servo'], make: `Servo(${r.pin})`, each: [`${r.name}.value = -1 if count % 4 < 2 else 1`] }),
  wire: r =>
    r.type === 'ds18b20'
      ? {
          imports: ['from w1thermsensor import W1ThermSensor'],
          make: 'W1ThermSensor()',
          each: [`print('${r.ref} temperature', ${r.name}.get_temperature())`],
        }
      : {
          imports: ['import adafruit_dht', 'import board'],
          make: `adafruit_dht.${r.type.toUpperCase()}(board.D${r.pin})`,
          each: [`print('${r.ref} temperature', ${r.name}.temperature, 'humidity', ${r.name}.humidity)`],
        },
  sonar: (trig, echo) => ({
    zero: ['DistanceSensor'],
    setup: [
      `${trig.ref.toLowerCase()} = DistanceSensor(echo=${echo.pin}, trigger=${trig.pin}, max_distance=4)  # ${trig.note}`,
    ],
    each: [`print('${trig.ref} cm', ${trig.ref.toLowerCase()}.distance * 100)`],
  }),
  shiftOut: ([data, clock, latch]) => ({
    each: [
      'for bit in range(7, -1, -1):  # one output at a time',
      `    ${data.name}.value = (1 << count % 8) >> bit & 1`,
      `    ${clock.name}.on()`,
      `    ${clock.name}.off()`,
      `${latch.name}.on()`,
      `${latch.name}.off()`,
    ],
  }),
  write: (r, on) => `${r.name}.value = ${on}`,
  bus: () => ({
    imports: ['from smbus2 import SMBus, i2c_msg'],
    setup: ['bus = SMBus(1)'],
    helpers: [
      'def send(address, *data):',
      '    bus.i2c_rdwr(i2c_msg.write(address, data))',
      '',
      'def receive(address, count):',
      '    message = i2c_msg.read(address, count)',
      '    bus.i2c_rdwr(message)',
      '    return bytes(message)',
    ],
  }),
  parts: [
    [
      /a4988$|drv8825$/,
      ['STEP', 'DIR'],
      (it, at) => ({
        zero: ['OutputDevice'],
        setup: [`${it}step = OutputDevice(${at('STEP')})`, `${it}way = OutputDevice(${at('DIR')})`],
        each: [
          `${it}way.value = count % 2`,
          'for i in range(100):  # half a turn when it makes full steps',
          `    ${it}step.on()`,
          '    time.sleep(0.00001)',
          `    ${it}step.off()`,
          '    time.sleep(0.004)',
        ],
      }),
    ],
    [
      /^sparkfun-tb6612fng$/,
      ['AIN1', 'AIN2', 'PWMA'],
      (it, at) => ({
        zero: ['Motor'],
        setup: [`${it} = Motor(forward=${at('AIN1')}, backward=${at('AIN2')}, enable=${at('PWMA')})`],
        each: [`${it}.value = 0.5 if count % 4 < 2 else -0.5  # half speed, one way, then the other`],
      }),
    ],
    [
      /^mcp3008$/,
      ['nCS', 'DIN', 'DOUT', 'CLK'],
      (it, at) =>
        [at('nCS'), at('DIN'), at('DOUT'), at('CLK')].join() === '8,10,9,11' && {
          zero: ['MCP3008'],
          setup: [`${it} = [MCP3008(channel=n) for n in range(8)]`],
          each: [`print([round(channel.value, 2) for channel in ${it}])`],
        },
    ],
  ],
  displays: [],
};

// Returns { name, text } or { error }
export function exportPython(doc, cat, title = 'board', ref) {
  const board = doc.parts.find(
    p => (!ref || p.ref === ref) && ['micropython', 'python'].includes(boardOf(p.id)?.language),
  );
  if (!board) return { error: 'Add a Raspberry Pi or a Raspberry Pi Pico first.' };
  const { language, analog, bus: usualBus } = boardOf(board.id),
    isPico = language === 'micropython',
    say = isPico ? MICRO : FULL;
  const { nm, used, roles, all, onBus, sonar, chips } = rolesOf(doc, cat, board, name => {
    const pin = /^GP(\d+)$/.exec(codeName(board.id, name));
    return pin && { code: pin[1], measures: analog.includes(name) };
  });
  if (!used.length) return { error: `Nothing is wired to a signal pin of ${board.ref} yet.` };
  const wired = reach(doc, cat, nm, used),
    pieces = [];
  const inPairs = new Set(sonar.flatMap(pair => pair.map(r => r.name)));

  // the bus, and what hangs on it
  if (onBus.size) {
    const pinOf = signal =>
        +(all('i2c').find(r => r.name.startsWith(signal))?.pin ?? usualBus[signal.toUpperCase()].slice(2)),
      piece = say.bus({ sda: pinOf('sda'), scl: pinOf('scl') });
    const parts = doc.parts.flatMap(part => {
      const model = onBus.has(part.ref) && i2cModel(part.id),
        known = model && [...BUS_PARTS, ...say.displays].find(([test]) => test.test(part.id));
      if (!known) return [];
      const netOf = pin =>
        cat
          .get(part.id)
          .pins.filter(q => pin.test(q.name))
          .map(q => nm.get(`${part.ref}.${q.n}`))[0];
      const made = known[1](
        (/^(ssd|sh1|lcd)/.test(part.id) ? 'display' : 'value') + part.ref,
        '0x' + addressOn(model, netOf).toString(16),
      );
      return { ref: part.ref, name: cat.get(part.id).name, ...made };
    });
    const talks = parts.some(part => part.show);
    pieces.push({ ...piece, helpers: talks ? piece.helpers : [] }, ...parts);
  }
  // displays and converters on plain pins
  const taken = new Set();
  for (const part of doc.parts) {
    const known = say.parts.find(([test]) => test.test(part.id)),
      at = name => wired(part, name);
    at.anyPins = !!boardOf(board.id).esp;
    if (!known || !known[1].every(at)) continue;
    const piece = known[2](
      `${/^ws/.test(part.id) ? 'strip' : /^mcp/.test(part.id) ? 'converter' : /4988|drv8|uln|tb66/.test(part.id) ? 'motor' : 'display'}${part.ref}`,
      at,
      part,
    );
    if (!piece) continue;
    pieces.push({ ...piece, name: cat.get(part.id).name, ref: part.ref });
    taken.add(part.ref);
  }
  for (const r of roles) {
    if (r.kind === 'i2c' || inPairs.has(r.name) || r.refs?.some(ref => taken.has(ref))) continue;
    const piece = say[r.kind]?.(r);
    if (piece)
      pieces.push({ ...piece, setup: [`${r.name} = ${piece.make}  # ${r.note}`, ...(piece.setup || [])], ref: r.ref });
    else pieces.push({ setup: [`# GPIO ${r.pin}: ${r.note}`] });
  }
  for (const pair of sonar) pieces.push(say.sonar(...pair));
  for (const chip of chips) pieces.push(say.shiftOut(chip));
  const leds = all('led');
  leds.forEach((r, i) => {
    const on = leds.length > 1 ? `count % ${leds.length} == ${i}` : 'count % 2 == 1';
    // gpiozero turns the signal round itself
    pieces.push({ each: [say.write(r, isPico && r.low ? on.replace('==', '!=') : on)] });
  });

  const from = key => [...new Set(pieces.flatMap(piece => piece[key] || []))],
    machine = from('need').sort(),
    libraries = from('library'),
    zeros = from('zero').sort(),
    imports = [
      ...(machine.length ? [`from machine import ${machine.join(', ')}`] : []),
      ...(zeros.length ? [`from gpiozero import ${zeros.join(', ')}`] : []),
      ...from('imports'),
      ...['struct', 'time']
        .filter(name => name === 'time' || from('from').includes(name))
        .map(name => `import ${name}`),
    ],
    helpers = pieces.flatMap(piece => piece.helpers || []);
  const loop = pieces.flatMap(({ each = [], show = [], ref }) => [
    ...each,
    ...show.map(([what, value]) => `print('${ref} ${what}', ${value})`),
  ]);
  const text = [
    `# ${title.replace(/[^\w .,+-]/g, '')}: pins for ${board.ref}, ${boardOf(board.id).name ?? cat.get(board.id).name}`,
    '# Written from the wiring in Perfwright. It tests each connection; replace the loop with your own code.',
    ...(libraries.length
      ? [
          `# The real Pico also needs ${libraries.map(name => name + '.py').join(' and ')} among its files. The simulator has ${libraries.length > 1 ? 'them' : 'it'}.`,
        ]
      : []),
    ...imports,
    '',
    ...pieces.filter(piece => piece.helpers).flatMap(piece => piece.setup),
    ...(helpers.length ? ['', ...helpers, ''] : []),
    ...pieces
      .filter(piece => !piece.helpers)
      .flatMap(({ setup = [], name }) => setup.map((line, i) => (i || !name ? line : `${line}  # ${name}`))),
    'count = 0',
    '',
    'while True:',
    ...['count += 1', ...loop, 'time.sleep(0.5)'].map(line => '    ' + line),
    '',
  ];
  return { name: isPico ? 'main.py' : programName(title) + '.py', text: text.join('\n') };
}
