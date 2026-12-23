// How parts are usually connected to a board. Auto follows it, and the pins fit the examples of their libraries.
// pins: signal pin to board pin, or [board pin, resistor in between]. D and A pins are those of an Arduino Nano; SCK, MOSI, MISO
// and CS stand for the SPI pins of any board. When the pin is taken, any free one is used, except with `strict`.
// ties: pins that go straight to the supply or to ground. through: [part, value, net] in between.
// trim: a pin that gets a voltage from a trimmer across the supply.
const character = data => ({
  pins: { RS: 'D12', E: 'D11', D4: 'D5', D5: 'D4', D6: 'D3', D7: 'D2' },
  ties: { RW: 'GND', K: 'GND' },
  through: { A: ['res-quarter', '220', 'VCC'] },
  trim: data,
});
const HOOKUP = {
  ne555: { ties: { RESET: 'VCC' } },
  '74hc595': { ties: { nOE: 'GND', nSRCLR: 'VCC' }, pins: { SER: 'MOSI', SRCLK: 'SCK', RCLK: 'CS' }, strict: true },
  'lcd-1602': character('VO'),
  'lcd-2004': character('V0'),
  'tm1637-display': { pins: { CLK: 'D2', DIO: 'D3' }, strict: true },
  'max7219-matrix': { pins: { DIN: 'MOSI', CLK: 'SCK', CS: 'CS' }, strict: true },
  // CS, DC and RST as in the examples of the Adafruit libraries
  'st7735-tft-18': {
    ties: { LED: '3V3' },
    pins: { CS: 'CS', A0: 'D8', RESET: 'D9', SDA: 'MOSI', SCK: 'SCK' },
    strict: true,
  },
  'st7789-13': { pins: { CS: 'CS', DC: 'D8', RES: 'D9', SDA: 'MOSI', SCL: 'SCK' }, strict: true },
  'adafruit-tft-1-14': { pins: { TFTCS: 'CS', DC: 'D8', RST: 'D9', MOSI: 'MOSI', SCK: 'SCK' }, strict: true },
  'adafruit-ili9341-tft': { pins: { CS: 'CS', 'D/C': 'D9', RST: 'D8', MOSI: 'MOSI', CLK: 'SCK' }, strict: true },
  'keypad-4x4': { pins: { R1: 'D9', R2: 'D8', R3: 'D7', R4: 'D6', C1: 'D5', C2: 'D4', C3: 'D3', C4: 'D2' } },
  'ky-023-joystick': { ties: { '+5V': 'VCC' }, pins: { VRx: 'A0', VRy: 'A1', SW: 'D2' }, strict: true },
  'sparkfun-thumb-joystick': { pins: { HORZ: 'A0', VERT: 'A1', SEL: 'D2' }, strict: true },
  'ky-040-encoder': { ties: { '+': 'VCC' }, pins: { CLK: 'D2', DT: 'D3', SW: 'D4' } },
  'ec11-encoder': { ties: { C: 'GND' }, pins: { A: 'D2', B: 'D3' } },
  'uln2003-board': { ties: { '+': 'VCC', '-': 'GND' }, pins: { IN1: 'D8', IN2: 'D9', IN3: 'D10', IN4: 'D11' } },
  'pololu-a4988': { ties: { RESET: 'VCC', SLEEP: 'VCC' }, pins: { STEP: 'D3', DIR: 'D2' } },
  a4988: { ties: { RESET: 'VCC', SLEEP: 'VCC' }, pins: { STEP: 'D3', DIR: 'D2' } },
  'sparkfun-tb6612fng': {
    ties: { STBY: 'VCC' },
    pins: { PWMA: 'D5', AIN1: 'D4', AIN2: 'D7', PWMB: 'D6', BIN1: 'D8', BIN2: 'D9' },
  },
  // supply pins with names of their own; a backup battery pin without a battery goes to ground, as the datasheets ask
  lm386: { ties: { VS: 'VCC' } },
  l293d: { ties: { VS: 'VCC', VSS: 'VCC' } },
  sn754410: { ties: { VCC1: 'VCC', VCC2: 'VCC' } },
  ds1302: { ties: { VCC2: 'VCC', VCC1: 'GND' }, pins: { CE: 'D7', IO: 'D6', SCLK: 'D5' } },
  ds1307: { ties: { VBAT: 'GND' } },
  pcf8574: { ties: { A0: 'GND', A1: 'GND', A2: 'GND' } },
  mcp23017: { ties: { A0: 'GND', A1: 'GND', A2: 'GND', nRESET: 'VCC' } },
  '24lc256': { ties: { A0: 'GND', A1: 'GND', A2: 'GND', WP: 'GND' } },
  '24lc64': { ties: { A0: 'GND', A1: 'GND', A2: 'GND', WP: 'GND' } },
  // the resistor protects the first LED from spikes on the data wire
  'ws2812b-strip': { ties: { '+5V': 'VCC' }, pins: { DIN: ['D6', '330'] } },
  mcp3008: {
    ties: { VREF: 'VCC', AGND: 'GND' },
    pins: { nCS: 'CS', DIN: 'MOSI', DOUT: 'MISO', CLK: 'SCK' },
    strict: true,
  },
  max6675: { pins: { SCK: 'D6', CS: 'D5', SO: 'D4' } },
  'adafruit-max31855': { pins: { CLK: 'D6', CS: 'D5', DO: 'D4' } },
  hx711: { pins: { DT: 'D2', SCK: 'D3' } },
  'servo-sg90': { pins: { SIG: 'D9' } },
  'relay-module-1ch': { pins: { IN: 'D7' } },
};
export const hookupOf = id => HOOKUP[id] || {};
// the pin of this board a hookup means, or undefined
export const pinOn = (board, name) =>
  board.spi[name] || (/^A\d$/.test(name) ? board.analog[name.slice(1)] : board.io.test(name) ? name : undefined);
// What a board with 3.3 V signals feeds from 5 V all the same, because it does not work from less
const NEEDS_5V =
  /^(hc-sr04|lcd-|ws2812b|servo|relay|uln|ds1307|max7219|mq-?\d|hc-sr501|l293d|ne555|sevenseg|lm35|sparkfun-acs712)/;
export const worksOn3V3 = def =>
  !NEEDS_5V.test(def.id) &&
  ['sensor', 'rtc', 'adc', 'memory', 'display', 'interface', 'logic', 'ic', 'module', 'switch'].includes(def.cat);
// parts Auto would leave alone, because their kind usually needs a decision, unless they are on this list
export const isHookedUp = id => !!HOOKUP[id]?.pins;
