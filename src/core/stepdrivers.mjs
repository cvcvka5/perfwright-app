// Stepper motor drivers with a STEP and a DIR pin: A4988 and DRV8825. They count the steps of a motor plugged into them.
// Voltages, step sizes and what the pins do while they are loose: product pages 1182 and 2133 of Pololu.

// sizes: microsteps for each full step, by the levels of the three mode pins, the first pin first. loose: pins that are high
// when nothing is connected; ENABLE is low then, as in the wiring diagrams that leave it open. least: volts the motor supply needs
const A4988 = {
  modes: ['MS1', 'MS2', 'MS3'],
  sizes: { '000': 1, 100: 2, '010': 4, 110: 8, 111: 16 },
  off: { enable: 'ENABLE', reset: 'RESET', sleep: 'SLEEP' },
  loose: ['SLEEP'],
  outputs: ['1A', '1B', '2A', '2B'],
  least: 8,
  most: 35,
  supply: 'VDD',
};
const DRV8825 = {
  modes: ['M0', 'M1', 'M2'],
  sizes: { '000': 1, 100: 2, '010': 4, 110: 8, '001': 16, 101: 32, '011': 32, 111: 32 },
  off: { enable: 'ENABLE', reset: 'RESET', sleep: 'SLEEP' },
  loose: [],
  outputs: ['A1', 'A2', 'B1', 'B2'],
  least: 8.2,
  most: 45,
  supply: 'VMOT',
};
const DRIVERS = [
  [/^(pololu-)?a4988$/, A4988],
  [/^drv8825$/, DRV8825],
  [/^pololu-drv8825$/, { ...DRV8825, off: { enable: 'EN', reset: 'RST', sleep: 'SLP' } }],
];
const FULL_STEP = 1.8; // degrees, the usual motor with 200 steps

export class StepDriver {
  constructor(id, { level, wired }) {
    Object.assign(this, DRIVERS.find(([test]) => test.test(id))[1], { level, wired });
    this.angle = 0;
    this.lost = 0; // pulses that moved nothing
  }
  high(pin) {
    return this.wired.has(pin) ? this.level(pin) > 2 : this.loose.includes(pin);
  }
  // microsteps for each full step, or undefined for a setting that does not exist
  get size() {
    return this.sizes[this.modes.map(pin => (this.high(pin) ? 1 : 0)).join('')];
  }
  // why it does not turn the motor, or null
  get problem() {
    const { enable, reset, sleep } = this.off,
      volts = this.level('VMOT');
    if (!this.high(reset))
      return `${reset} is low or open, connect it to a high level${this.loose.length ? ` or to ${sleep}` : ''}`;
    if (!this.high(sleep)) return `${sleep} is low, so it sleeps`;
    if (this.high(enable)) return `${enable} is high, which switches the motor off`;
    if (volts < this.least) return `VMOT has ${volts.toFixed(1)} V and needs at least ${this.least} V`;
    if (volts > this.most) return `VMOT has ${volts.toFixed(1)} V, more than the ${this.most} V it stands`;
    return this.size ? null : `${this.modes.join(', ')} are set to a step size that does not exist`;
  }
  edge(pin, high) {
    if (pin !== 'STEP' || !high) return;
    if (this.problem) this.lost++;
    else this.angle += (this.high('DIR') ? FULL_STEP : -FULL_STEP) / this.size;
  }
  // for the list of parts: { text, bad }
  state() {
    const { problem, size } = this;
    if (problem) return { text: problem, bad: true };
    const text = `at ${this.angle.toFixed(1)}°, ${size === 1 ? 'full steps' : `1/${size} steps`}`;
    return {
      text: `${text}${this.outputs.every(pin => this.wired.has(pin)) ? '' : ', but not all four motor wires are connected'}`,
      bad: false,
    };
  }
}
export const STEP_DRIVERS = DRIVERS.map(([test, { supply, loose }]) => ({
  test,
  kind: 'steps',
  Make: StepDriver,
  supply,
  ground: 'GND',
  held: loose,
  driven: [],
  knobs: [],
}));
