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
};
export const hookupOf = id => HOOKUP[id] || {};
