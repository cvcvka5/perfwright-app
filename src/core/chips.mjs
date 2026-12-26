// Logic chips for the simulator: which functions each one consists of, and on which pins.
// The functions themselves are in sim/src/lib.rs (`Function`). In front of a name, ! turns the level around and
// ~ is a wire inside the chip. high and low are the supply and ground.
const does = (name, inputs, outputs) => ({ does: name, inputs, outputs });
const range = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const q = count => range(count, i => `Q${i}`);
const d = count => range(count, i => `D${i}`);

// eight outputs that can be switched off together
const gated = (off, outputs) => outputs.map((name, i) => does('buffer', [off, 'high', `~${i}`], [name]));
const flipflops = (count, clear, clock, inverted = () => '~none') =>
  range(count, i =>
    does('flipflop', [clock, 'low', clear, `D${i}`], [`Q${i}`, inverted(i) === '~none' ? `~none${i}` : inverted(i)]),
  );
// the ripple counters leave out some of their low outputs
const ripple = (bits, missing) =>
  does(
    'count',
    ['!CLK', 'RESET'],
    range(bits, i => (missing.includes(i + 1) ? `~q${i + 1}` : `Q${i + 1}`)),
  );
// CD4060: two inverters for its own RC oscillator, and a counter that leaves out Q1 to Q3 and Q11
const oscillatorCounter = [
  does('buffer', ['high', 'high', '!PHI'], ['~PHO']),
  does('buffer', ['high', 'high', 'PHI'], ['PHO']), // read from PHI too: in step with each other they would never start
  does(
    'count',
    ['!PHI', 'RESET'],
    range(14, i => ([1, 2, 3, 11].includes(i + 1) ? `~q${i + 1}` : `Q${i + 1}`)),
  ),
];
const switches = (pairs, control) => pairs.map(([a, b], i) => ({ between: [a, b], inputs: [control(i + 1)] }));
const oneOfEight = (off, lines) => [
  does(
    'decode3',
    [off, ...lines],
    range(8, i => `~${i}`),
  ),
  ...range(8, i => ({ between: ['Z', `Y${i}`], inputs: [`~${i}`] })),
];
const lineDriver = inverted =>
  [1, 2].flatMap(half =>
    range(4, i => does('buffer', [`!${half}nOE`, 'high', `${inverted}${half}A${i + 1}`], [`${half}Y${i + 1}`])),
  );

const both = (numbers, make) => Object.fromEntries(numbers.map(id => [id, make]));
const CHIPS = {
  '74hc74': [1, 2].map(n => does('flipflop', [`${n}CLK`, `!${n}PRE`, `!${n}CLR`, `${n}D`], [`${n}Q`, `${n}nQ`])),
  cd4013: [1, 2].map(n => does('flipflop', [`${n}CLK`, `${n}SET`, `${n}RESET`, `${n}D`], [`${n}Q`, `${n}nQ`])),
  '74hc174': flipflops(6, '!nMR', 'CP'),
  '74hc175': flipflops(4, '!nMR', 'CP', i => `nQ${i}`),
  '74hc273': flipflops(8, '!nMR', 'CP'),
  '74hc374': [
    ...range(8, i => does('flipflop', ['CP', 'low', 'low', `D${i}`], [`~${i}`, `~n${i}`])),
    ...gated('!nOE', q(8)),
  ],
  '74hc373': [...range(8, i => does('latch', ['LE', `D${i}`], [`~${i}`])), ...gated('!nOE', q(8))],
  '74hc125': range(4, i => does('buffer', [`!${i + 1}nOE`, 'high', `${i + 1}A`], [`${i + 1}Y`])),
  '74hc126': range(4, i => does('buffer', [`${i + 1}OE`, 'high', `${i + 1}A`], [`${i + 1}Y`])),
  '74hc240': lineDriver('!'),
  '74hc244': lineDriver(''),
  '74hc245': range(8, i => [
    does('buffer', ['!nOE', 'DIR', `A${i + 1}`], [`B${i + 1}`]),
    does('buffer', ['!nOE', '!DIR', `B${i + 1}`], [`A${i + 1}`]),
  ]).flat(),
  '74hc138': [
    does(
      'decode3',
      ['!G1', 'nG2A', 'nG2B', 'A', 'B', 'C'],
      range(8, i => `!Y${i}`),
    ),
  ],
  '74hc139': [1, 2].map(n =>
    does(
      'decode2',
      [`${n}nG`, `${n}A`, `${n}B`],
      range(4, i => `!${n}Y${i}`),
    ),
  ),
  '74hc151': [does('choose3', ['nG', 'A', 'B', 'C', ...d(8)], ['Y', 'W'])],
  '74hc153': [1, 2].map(n => does('choose2', [`${n}nG`, 'A', 'B', ...range(4, i => `${n}C${i}`)], [`${n}Y`, `~w${n}`])),
  '74hc157': range(4, i => does('choose1', ['nE', 'SEL', `${i + 1}A`, `${i + 1}B`], [`${i + 1}Y`, `~w${i}`])),
  '74hc164': [does('shift', ['CLK', '!nCLR', 'A', 'B'], ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'])],
  '74hc165': [does('collect', ['!nPL', 'CP', 'nCE', 'DS', ...d(8)], ['Q7', 'nQ7'])],
  '74hc193': [does('updown', ['UP', 'DOWN', '!nPL', 'MR', ...d(4)], [...q(4), '!nTCU', '!nTCD'])],
  '74hc393': [1, 2].map(n =>
    does(
      'count',
      [`!${n}CP`, `${n}MR`],
      range(4, i => `${n}Q${i}`),
    ),
  ),
  ...both(['cd4020', '74hc4020'], [ripple(14, [2, 3])]),
  ...both(['cd4040', '74hc4040'], [ripple(12, [])]),
  cd4060: oscillatorCounter,
  ...both(
    ['cd4094', '74hc4094'],
    [
      does('store', ['CLK', 'D', 'STR'], [...range(8, i => `~${i}`), 'QS', "QS'"]),
      ...gated(
        'OE',
        range(8, i => `Q${i + 1}`),
      ),
    ],
  ),
  cd4511: [does('digit', ['!nLT', '!nBI', 'LE', 'A', 'B', 'C', 'D'], ['a', 'b', 'c', 'd', 'e', 'f', 'g'])],
  cd4066: switches(
    range(4, i => [`${i + 1}IO`, `${i + 1}OI`]),
    n => `${n}CTL`,
  ),
  '74hc4066': switches(
    range(4, i => [`${i + 1}Z`, `${i + 1}Y`]),
    n => `${n}E`,
  ),
  cd4051: oneOfEight('nINH', ['A', 'B', 'C']),
  '74hc4051': oneOfEight('nE', ['S0', 'S1', 'S2']),
};
export const chipOf = id => (Object.hasOwn(CHIPS, id) ? CHIPS[id] : null);
