// How parts are usually connected to an Arduino Nano. Auto follows it, and the pins fit the examples of their libraries.
// pins: signal pin to Arduino pin. When that one is taken, any free one is used, except with `strict`.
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
  // shift register control lines on the Nano's SPI pins; strict, because the 3.3 V signals of a Pico are marginal for a 74HC chip on 5 V
  '74hc595': { ties: { nOE: 'GND', nSRCLR: 'VCC' }, pins: { SER: 'D11', SRCLK: 'D13', RCLK: 'D10' }, strict: true },
  'lcd-1602': character('VO'),
  'lcd-2004': character('V0'),
  'tm1637-display': { pins: { CLK: 'D2', DIO: 'D3' }, strict: true },
  'max7219-matrix': { pins: { DIN: 'D11', CLK: 'D13', CS: 'D10' }, strict: true },
  'keypad-4x4': { pins: { R1: 'D9', R2: 'D8', R3: 'D7', R4: 'D6', C1: 'D5', C2: 'D4', C3: 'D3', C4: 'D2' } },
  'ky-023-joystick': { ties: { '+5V': 'VCC' }, pins: { VRx: 'A0', VRy: 'A1', SW: 'D2' }, strict: true },
  'sparkfun-thumb-joystick': { pins: { HORZ: 'A0', VERT: 'A1', SEL: 'D2' }, strict: true },
  'ky-040-encoder': { ties: { '+': 'VCC' }, pins: { CLK: 'D2', DT: 'D3', SW: 'D4' } },
  'ec11-encoder': { ties: { C: 'GND' }, pins: { A: 'D2', B: 'D3' } },
  'uln2003-board': { ties: { '+': 'VCC', '-': 'GND' }, pins: { IN1: 'D8', IN2: 'D9', IN3: 'D10', IN4: 'D11' } },
  'relay-module-1ch': { pins: { IN: 'D7' } },
};
export const hookupOf = id => HOOKUP[id] || {};
// parts Auto would leave alone, because their kind usually needs a decision, unless they are on this list
export const isHookedUp = id => !!HOOKUP[id]?.pins;
