// Sensor modules and relays without a chip that needs code: what their pins do, for the simulator.

// A level: the output is a share of the supply, set with a slider. trips: a second output that goes low
// when the level is above or below half, as the comparator on these modules does.
const level = (pin, label, usual, trips) => ({ level: { pin, label, usual }, trips });
// Its output is a voltage of its own, whatever the supply is
const volts = (pin, of) => ({ volts: { pin, of } });
// Clicked on the board. to: what the output is connected to while it is on; high and low are what holds it there.
const click = (pin, on, off) => ({ click: { pin, on, off } });

const MODULES = [
  [/^soil-moisture$/, level('AO', '% dry', 0.6)],
  [/^sparkfun-soil-moisture$/, level('SIG', '% wet', 0.4)],
  [/^mq-(2|135)$/, level('AO', '% gas', 0.1, { pin: 'DO', above: true })],
  [/^sparkfun-temt6000$/, level('SIG', '% light', 0.3)],
  [/^sensor-board-4pin$/, level('A0', '% of its range', 0.5)],
  [/^sensor-board-3pin$/, level('S', '% of its range', 0.5)],
  [/^ss49e$/, level('VOUT', '% (50 is no magnet)', 0.5)],
  [/^lm35$/, volts('VOUT', celsius => Math.max(0, celsius) / 100)],
  [/^tmp36$/, volts('VOUT', celsius => 0.5 + celsius / 100)],
  // a PIR module gives 3.3 V for a while after a movement
  [/^hc-sr501$/, click('OUT', { volts: 3.3, ohms: 1000 }, { pin: 'GND', ohms: 100000 })],
  // the comparator pulls the output down, a resistor of 10k holds it up
  [/^fc-51$/, click('OUT', { pin: 'GND', ohms: 50 }, { pin: 'VCC', ohms: 10000 })],
  [/^ttp223-touch$/, click('SIG', { pin: 'VCC', ohms: 100 }, { pin: 'GND', ohms: 100000 })],
  // an open collector: nothing holds it up, so it needs a pull-up resistor on the board
  [/^a3144$/, click('OUT', { pin: 'GND', ohms: 20 })],
  [/^reed-switch/, click('1', { pin: '2', ohms: 0.1 })],
  // coil resistance from the Songle data sheet. It pulls in at 75 % of its voltage and lets go at 10 %
  [/^srd-05vdc/, { relay: { ohms: 70, pull: 3.75, hold: 0.5 } }],
  [/^srd-12vdc/, { relay: { ohms: 400, pull: 9, hold: 1.2 } }],
];
export const moduleOf = id => MODULES.find(([test]) => test.test(id))?.[1];
