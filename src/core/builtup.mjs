// Chips without code that are built up from the simulator's gates, switches and amplifiers.

// Each gets `at(pin name)`, the node of a pin, `fresh()`, a node inside the chip, and `around`, what is wired
// to the chip: around.cap(a, b) says whether a capacitor sits between two nodes, around.ohms(a, b) the resistance
// of the resistors between them. It returns netlist lines.
function rs485(at, fresh) {
  const [vcc, gnd, a, b] = ['VCC', 'GND', 'A', 'B'].map(at),
    enable = at('nRE') ?? at('RE'),
    [plus, minus, listen, heard, out] = [fresh(), fresh(), fresh(), fresh(), fresh()];
  return [
    // driving, while DE is high
    `G and ${vcc} ${gnd} ${plus} ${at('DI')}`,
    `G not ${vcc} ${gnd} ${minus} ${at('DI')}`,
    `W ${plus} ${a} ${at('DE')} ${gnd} ${vcc} 5`,
    `W ${minus} ${b} ${at('DE')} ${gnd} ${vcc} 5`,
    // listening, while RE is low; a line that nothing drives reads high
    `R ${vcc} ${a} 100000`,
    `R ${b} ${gnd} 100000`,
    `A ${heard} ${a} ${b} ${gnd} ${vcc} 0`,
    `G and ${vcc} ${gnd} ${out} ${heard}`,
    `G not ${vcc} ${gnd} ${listen} ${enable}`,
    `W ${out} ${at('RO')} ${listen} ${gnd} ${vcc} 40`,
    `R ${at('DE')} ${gnd} 1000000`,
  ];
}

function rs232(at, fresh) {
  const [vcc, gnd, up, down] = ['VCC', 'GND', 'V+', 'V-'].map(at),
    [high, low] = [fresh(), fresh()];
  // the charge pump, about +-8.5 V while the chip has power
  const lines = [
    `V ${high} ${gnd} 8.5`,
    `V ${low} ${gnd} -8.5`,
    `W ${high} ${up} ${vcc} ${gnd} ${vcc} 100`,
    `W ${low} ${down} ${vcc} ${gnd} ${vcc} 100`,
  ];
  for (const n of [1, 2]) {
    const input = at(`T${n}IN`),
      inverse = fresh();
    lines.push(
      `R ${vcc} ${input} 400000`,
      `G not ${vcc} ${gnd} ${inverse} ${input}`,
      `W ${up} ${at(`T${n}OUT`)} ${inverse} ${gnd} ${vcc} 300`,
      `W ${down} ${at(`T${n}OUT`)} ${input} ${gnd} ${vcc} 300`,
      `R ${at(`R${n}IN`)} ${gnd} 5000`,
      `G not ${vcc} ${gnd} ${at(`R${n}OUT`)} ${at(`R${n}IN`)}`,
    );
  }
  return lines;
}

function can(at, fresh) {
  const [vdd, vss, txd, high, low, half] = ['VDD', 'VSS', 'TXD', 'CANH', 'CANL', 'VREF'].map(at),
    [send, apart, limit, heard] = [fresh(), fresh(), fresh(), fresh()];
  return [
    `R ${vdd} ${half} 10000`,
    `R ${half} ${vss} 10000`,
    // recessive: both wires rest at half the supply. Dominant: they are pulled apart.
    `R ${high} ${half} 25000`,
    `R ${low} ${half} 25000`,
    `R ${vdd} ${txd} 25000`,
    `G not ${vdd} ${vss} ${send} ${txd}`,
    `W ${vdd} ${high} ${send} ${vss} ${vdd} 45`,
    `W ${low} ${vss} ${send} ${vss} ${vdd} 45`,
    // RXD goes low while CANH is 0.9 V or more above CANL
    `A ${apart} ${high} ${low} ${vss} ${vdd} 0 40 1 ${half}`,
    `R ${vdd} ${limit} 1600`,
    `R ${limit} ${vss} 3400`,
    `A ${heard} ${limit} ${apart} ${vss} ${vdd} 0`,
    `G and ${vdd} ${vss} ${at('RXD')} ${heard}`,
  ];
}

// Voltage inverter: minus the supply behind 55 ohm, once the pump capacitor is in place
function inverter(at, fresh, around) {
  const [supply, gnd, out] = ['V+', 'GND', 'VOUT'].map(at),
    lines = [`R ${supply} ${gnd} 30000`];
  if (!around.cap(at('CAP+'), at('CAP-'))) return lines;
  const floor = fresh();
  return [`A ${out} ${gnd} ${supply} ${floor} ${supply} 0 55 1 ${gnd}`, `V ${floor} ${gnd} -20`, ...lines];
}

// LED bar driver: ten comparators along a divider from RLO to RHI, 1.25 V of reference, and LEDs sunk with ten
// times the current drawn from that reference. MODE on the supply lights a bar, otherwise a dot.
function bargraph(at, fresh, around) {
  const [supply, gnd, signal, low, high] = ['V+', 'V-', 'SIG', 'RLO', 'RHI'].map(at),
    [out, adjust] = [at('REFOUT'), at('REFADJ')],
    reference = fresh(),
    taps = Array.from({ length: 9 }, fresh).concat(high),
    above = taps.map(fresh),
    amps = Math.min(0.03, 12.5 / around.ohms(out, adjust)) || 1e-4,
    ohms = Math.max(20, Math.round(3 / amps)),
    bar = at('MODE') === supply;
  const lines = [
    `V ${reference} ${adjust} 1.25`,
    `W ${reference} ${out} ${supply} ${gnd} ${supply} 5`,
    `R ${supply} ${gnd} 3000`,
  ];
  taps.forEach((tap, i) => {
    lines.push(`R ${i ? taps[i - 1] : low} ${tap} 1000`, `A ${above[i]} ${signal} ${tap} ${gnd} ${supply} 0`);
  });
  taps.forEach((_, i) => {
    const lit = fresh(),
      next = fresh();
    if (bar || i === 9) lines.push(`G and ${supply} ${gnd} ${lit} ${above[i]}`);
    else
      lines.push(`G not ${supply} ${gnd} ${next} ${above[i + 1]}`, `G and ${supply} ${gnd} ${lit} ${above[i]} ${next}`);
    lines.push(`W ${at('L' + (i + 1))} ${gnd} ${lit} ${gnd} ${supply} ${ohms}`);
  });
  return lines;
}

export const BUILT_UP = {
  max485: rs485,
  'max485-module': rs485,
  max232: rs232,
  mcp2551: can,
  icl7660: inverter,
  lm3914: bargraph,
};
