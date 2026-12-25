// Sensor modules and relays without a chip that needs code: what their pins do, for the simulator.

// A level: the output is a share of the supply, set with a slider. trips: a second output that goes low
// when the level is above or below half, as the comparator on these modules does.
const level = (pin, label, usual, trips) => ({ level: { pin, label, usual }, trips });
// Its output is a voltage of its own, whatever the supply is
const volts = (pin, of) => ({ volts: { pin, of } });
// Clicked on the board. to: what the output is connected to while it is on; high and low are what holds it there.
const click = (pin, on, off) => ({ click: { pin, on, off } });

// The coils of a 28BYJ-48 stepper motor, 50 ohm each, from the wire they share
export const STEPPER = { common: 'RED', coils: ['BLUE', 'PINK', 'YELLOW', 'ORANGE'], ohms: 50 };

// what a part consists of: one of the things above, or a list of them
const MODULES = [
  [/^soil-moisture$/, level('AO', '% dry', 0.6)],
  [/^sparkfun-soil-moisture$/, level('SIG', '% wet', 0.4)],
  [/^mq-(2|135)$/, level('AO', '% gas', 0.1, { pin: 'DO', above: true })],
  [/^ky-038$/, level('AO', '% loud', 0.2, { pin: 'DO', above: true })],
  [/^sparkfun-temt6000$/, level('SIG', '% light', 0.3)],
  [/^adafruit-max(4466|9814)$/, level('OUT', '% loud', 0.5)],
  [/^sparkfun-acs712$/, level('VOUT', '% (50 is no current)', 0.5)],
  [/^sparkfun-ad8232$/, level('OUTPUT', '% of its swing', 0.5)],
  // a receiver pulls its output low while it hears a remote control
  [/^tsop38238$/, click('OUT', { pin: 'GND', ohms: 50 }, { pin: 'VS', ohms: 33000 })],
  [
    /^ky-023-joystick$/,
    [level('VRx', '% across', 0.5), level('VRy', '% up', 0.5), click('SW', { pin: 'GND', ohms: 0.1 })],
  ],
  [
    /^sparkfun-thumb-joystick$/,
    [level('HORZ', '% across', 0.5), level('VERT', '% up', 0.5), click('SEL', { pin: 'GND', ohms: 0.1 })],
  ],
  // the board holds both contacts up with 10k; the bare part needs that done outside
  [
    /^ky-040-encoder$/,
    [{ turn: { first: 'CLK', second: 'DT', common: 'GND', held: '+' } }, click('SW', { pin: 'GND', ohms: 0.1 })],
  ],
  [/^ec11-encoder$/, { turn: { first: 'A', second: 'B', common: 'C' } }],
  [
    /^keypad-4x4$/,
    { keys: { rows: ['R1', 'R2', 'R3', 'R4'], columns: ['C1', 'C2', 'C3', 'C4'], labels: '123A456B789C*0#D' } },
  ],
  // Darlington pairs: a small current into B lets a large one flow from C to ground
  [/^uln2(0|8)03$/, { sinks: { inputs: 'B', outputs: 'C', ground: 'GND', common: 'COM' } }],
  [/^stepper-28byj$/, { stepper: STEPPER }],
  [/^uln2003-board$/, { stepper: { ...STEPPER, inputs: ['IN1', 'IN2', 'IN3', 'IN4'], supply: '+', ground: '-' } }],
  // two H-bridges; the motor supply is a pin of its own
  [/^l293d$/, { bridge: { logic: 'VSS', motor: 'VS' } }],
  [/^sn754410$/, { bridge: { logic: 'VCC1', motor: 'VCC2' } }],
  // H-bridges made of MOSFETs, two for each motor. With both inputs low the motor is loose, with both high it brakes.
  // Truth table of the TB6612FNG from its SparkFun guide: a low PWM brakes too. DRV8833: Pololu product 2130; its logic runs
  // from the motor supply, and SLP is held high on the board. ohms: of one transistor
  [
    /^sparkfun-tb6612fng$/,
    {
      hbridge: {
        motor: 'VM',
        logic: 'VCC',
        enable: 'STBY',
        ohms: 0.25, // of one transistor, estimated
        channels: [
          ['AIN1', 'AIN2', 'PWMA', 'A01', 'A02'],
          ['BIN1', 'BIN2', 'PWMB', 'B01', 'B02'],
        ],
      },
    },
  ],
  [
    /^pololu-drv8833$/,
    {
      hbridge: {
        motor: 'VIN',
        enable: 'SLP',
        held: true,
        ohms: 0.18, // of one transistor, estimated
        channels: [
          ['AIN1', 'AIN2', null, 'AOUT1', 'AOUT2'],
          ['BIN1', 'BIN2', null, 'BOUT1', 'BOUT2'],
        ],
      },
    },
  ],
  // three LEDs in one case, or two; each is [colour, anode, cathode]
  [
    /^rgb-led(-5mm)?-cc/,
    {
      lamps: [
        ['red', 'RA', 'K'],
        ['green', 'GA', 'K'],
        ['blue', 'BA', 'K'],
      ],
    },
  ],
  [
    /^rgb-led(-5mm)?-ca/,
    {
      lamps: [
        ['red', 'A', 'RK'],
        ['green', 'A', 'GK'],
        ['blue', 'A', 'BK'],
      ],
    },
  ],
  [
    /^ky-0(09|16)-rgb-led$/,
    {
      lamps: [
        ['red', 'R', 'GND'],
        ['green', 'G', 'GND'],
        ['blue', 'B', 'GND'],
      ],
    },
  ],
  [
    /^ky-011-two-colour-led$/,
    {
      lamps: [
        ['red', 'R', 'GND'],
        ['green', 'G', 'GND'],
      ],
    },
  ],
  // the voltage is in the name
  [/^bzx55c|^p6ke/, { zener: id => parseFloat(/(\d+)v?(\d*)$/.exec(id).slice(1).join('.')) }],
  [/^1n47/, { zener: id => ({ '1n4733a': 5.1, '1n4742a': 12 })[id] }],
  [/^(pc817|4n25|4n35)$/, { opto: { lamp: ['A', 'K'], output: ['C', 'E'] } }],
  [/^tcrt5000$/, { opto: { lamp: ['A', 'K'], output: ['C', 'E'] } }],
  [/^6n137$/, { opto: { lamp: ['A', 'K'], output: ['VO', 'GND'] } }],
  [/^moc3021$/, { opto: { lamp: ['A', 'K'], output: ['MT2', 'MT1'] } }],
  [/^fan-3pin$/, { load: { from: 'VCC', to: 'GND', ohms: 60 } }],
  [/^tl431$/, { shunt: { volts: 2.495, cathode: 'K', ref: 'REF', anode: 'A' } }],
  // the converter modules, as ideal supplies: the output is there while the input is
  [/^(lm2596|mp1584)/, { converter: 5 }],
  [/^(mt3608|xl6009)/, { converter: 12 }],
  // a MOSFET for each line, with a pull-up on both of its sides
  [
    /^sparkfun-logic-level-converter$/,
    { shifter: { low: 'LV', high: 'HV', lines: [1, 2, 3, 4].map(n => ['LV' + n, 'HV' + n]) } },
  ],
  [
    /^ky-051-level-shifter$/,
    { shifter: { low: 'VCCa', high: 'VCCb', lines: [1, 2, 3, 4].map(n => ['A' + n, 'B' + n]) } },
  ],
  [/^res-array/, { network: 10000 }],
  [/^(fuse|ptc)/, { wire: 0.05 }],
  // no current flows through these in normal use, or none that matters here
  [/^(varistor|crystal|resonator|soic-adapter)/, { nothing: true }],
  [/^(dc-jack-panel|power-terminal-2|power-header-2)$/, { nothing: true }],
  [/^sw-520d$/, click('A', { pin: 'B', ohms: 0.1 })],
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
  // the module switches its own contacts, which have no pins on the board: only whether it is told to
  [/^relay-module-1ch$/, { input: { pin: 'IN' } }],
  [/^srd-05vdc/, { relay: { ohms: 70, pull: 3.75, hold: 0.5 } }],
  [/^srd-12vdc/, { relay: { ohms: 400, pull: 9, hold: 1.2 } }],
];
export const moduleOf = id => {
  const found = MODULES.find(([test]) => test.test(id))?.[1];
  return found && [found].flat();
};
