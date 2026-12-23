// Small KiCad 7 schematics, written for the tests of the schematic reader.

export const uuid = name => {
  const hex = [...name].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  return `00000000-0000-0000-0000-${hex.padStart(12, '0').slice(-12)}`;
};
const font = '(effects (font (size 1.27 1.27)))';
const pin = (number, [x, y, angle], { type = 'passive', name = '~', hide = false } = {}) =>
  `(pin ${type} line (at ${x} ${y} ${angle}) (length 1.27) ${hide ? 'hide' : ''} (name "${name}" ${font}) (number "${number}" ${font}))`;

const LIBRARY = {
  'Device:R': `(symbol "R_1_1" ${pin(1, [0, 3.81, 270])} ${pin(2, [0, -3.81, 90])})`,
  // no two pins of it are alike however it is turned
  'Test:Odd': `(symbol "Odd_1_1" ${pin(1, [-7.62, 0, 0])} ${pin(2, [2.54, 10.16, 270])} ${pin(3, [12.7, 5.08, 180])})`,
  'Test:Gates': `(symbol "Gates_1_1" ${pin(1, [-5.08, 0, 0])}) (symbol "Gates_2_1" ${pin(3, [-5.08, 0, 0])}) (symbol "Gates_0_1" ${pin(5, [0, 5.08, 270], { type: 'power_in', name: 'VCC', hide: true })})`,
  'power:VCC': `(power) (symbol "VCC_1_1" ${pin(1, [0, 0, 90], { type: 'power_in', name: 'VCC', hide: true })})`,
  'power:GND': `(power) (symbol "GND_1_1" ${pin(1, [0, 0, 270], { type: 'power_in', name: 'GND', hide: true })})`,
  'power:PWR_FLAG': `(power) (symbol "PWR_FLAG_1_1" ${pin(1, [0, 0, 90], { type: 'power_out', name: 'pwr' })})`,
};

// a symbol at x, y. A resistor there has pin 1 at y - 3.81 and pin 2 at y + 3.81.
export function sym(lib, ref, x, y, { value = lib.split(':')[1], angle = 0, mirror, unit = 1, id = ref, paths } = {}) {
  const prop = (name, text) => `(property "${name}" "${text}" (at ${x} ${y} 0) ${font})`;
  const instances = paths
    ? `(instances (project "t" ${paths.map(([path, r]) => `(path "${path}" (reference "${r}") (unit ${unit}))`).join(' ')}))`
    : '';
  return `(symbol (lib_id "${lib}") (at ${x} ${y} ${angle}) ${mirror ? `(mirror ${mirror})` : ''} (unit ${unit})
    (in_bom yes) (on_board yes) (dnp no) (uuid ${uuid(id)})
    ${prop('Reference', ref)} ${prop('Value', value)} ${prop('Footprint', '')} ${instances})`;
}
export const res = (ref, x, y, opts) => sym('Device:R', ref, x, y, { value: '1k', ...opts });
export const wire = (x0, y0, x1, y1) =>
  `(wire (pts (xy ${x0} ${y0}) (xy ${x1} ${y1})) (stroke (width 0) (type default)) (uuid ${uuid('w' + x0 + y0 + x1 + y1)}))`;
export const busLine = (x0, y0, x1, y1) => wire(x0, y0, x1, y1).replace('(wire', '(bus');
export const junction = (x, y) => `(junction (at ${x} ${y}) (diameter 0) (color 0 0 0 0) (uuid ${uuid('j' + x + y)}))`;
export const noConnect = (x, y) => `(no_connect (at ${x} ${y}) (uuid ${uuid('n' + x + y)}))`;
export const label = (name, x, y, kind = 'label') =>
  `(${kind} "${name}" ${kind === 'label' ? '' : '(shape passive)'} (at ${x} ${y} 0) ${font} (uuid ${uuid(kind + name + x + y)}))`;
const childSheet = (name, file, id, x, y, pins = []) =>
  `(sheet (at ${x} ${y}) (size 20.32 20.32) (stroke (width 0.1524) (type solid)) (fill (color 0 0 0 0.0000)) (uuid ${uuid(id)})
    (property "Sheetname" "${name}" (at ${x} ${y} 0) ${font}) (property "Sheetfile" "${file}" (at ${x} ${y} 0) ${font})
    ${pins.map(([pinName, px, py]) => `(pin "${pinName}" passive (at ${px} ${py} 180) ${font} (uuid ${uuid(id + pinName)}))`).join(' ')})`;

export function sheet(items, { parts = true, id = 'root' } = {}) {
  const used = parts ? items.join('') : '';
  const lib = Object.entries(LIBRARY)
    .filter(([name]) => used.includes(`(lib_id "${name}")`))
    .map(([name, body]) => `(symbol "${name}" ${body})`);
  return `(kicad_sch (version 20230121) (generator eeschema) (uuid ${uuid(id)}) (paper "A4")
  (lib_symbols ${lib.join('\n    ')}
  )
  ${items.join('\n  ')}
  (sheet_instances (path "/" (page "1")))
)
`;
}

// R1 and R2 are wired through; a wire from R3 ends in the middle of that wire.
// With a junction there, KiCad also cuts the long wire in two.
export const crossing = dot =>
  sheet([
    res('R1', 50.8, 50.8),
    res('R2', 76.2, 50.8),
    res('R3', 63.5, 38.1),
    ...(dot ? [wire(50.8, 46.99, 68.58, 46.99), wire(68.58, 46.99, 76.2, 46.99)] : [wire(50.8, 46.99, 76.2, 46.99)]),
    wire(63.5, 34.29, 68.58, 34.29),
    wire(68.58, 34.29, 68.58, 46.99),
    ...(dot ? [junction(68.58, 46.99)] : []),
  ]);

export const named = () =>
  sheet([
    ...[1, 2, 3, 4].map(i => res('R' + i, 25.4 * i, 50.8)),
    // pin 1 of R1 and R2 by label, one of them at the far end of a wire and one in the middle of it
    label('SIG', 25.4, 46.99),
    wire(50.8, 46.99, 50.8, 40.64),
    label('SIG', 50.8, 43.18),
    sym('power:GND', '#PWR1', 25.4, 54.61),
    sym('power:GND', '#PWR2', 50.8, 54.61),
    sym('power:VCC', '#PWR3', 76.2, 46.99),
    sym('power:VCC', '#PWR4', 101.6, 46.99),
    sym('power:PWR_FLAG', '#FLG1', 101.6, 46.99),
    noConnect(76.2, 54.61),
  ]);

// where the pins of the odd symbol are, from the place of the symbol, by angle and mirror
const ODD = {
  0: [
    [-7.62, 0],
    [2.54, -10.16],
    [12.7, -5.08],
  ],
  90: [
    [0, 7.62],
    [-10.16, -2.54],
    [-5.08, -12.7],
  ],
  180: [
    [7.62, 0],
    [-2.54, 10.16],
    [-12.7, 5.08],
  ],
  270: [
    [0, -7.62],
    [10.16, 2.54],
    [5.08, 12.7],
  ],
};
export function turnedSymbols() {
  const items = [];
  let i = 0;
  for (const mirror of [undefined, 'x', 'y'])
    for (const angle of [0, 90, 180, 270]) {
      const ref = 'U' + ++i,
        x = 50.8 * ((i - 1) % 4) + 50.8,
        y = 50.8 * Math.floor((i - 1) / 4) + 50.8;
      items.push(sym('Test:Odd', ref, x, y, { angle, mirror }));
      ODD[angle].forEach(([dx, dy], pinIndex) => {
        const at = [mirror === 'y' ? -dx : dx, mirror === 'x' ? -dy : dy];
        items.push(label(`${ref}_${pinIndex + 1}`, +(x + at[0]).toFixed(2), +(y + at[1]).toFixed(2)));
      });
    }
  return sheet(items);
}

export const units = () =>
  sheet([
    sym('Test:Gates', 'U1', 50.8, 50.8, { unit: 1 }),
    sym('Test:Gates', 'U1', 50.8, 76.2, { unit: 2, id: 'U1b' }),
    res('R1', 25.4, 50.8),
    res('R2', 25.4, 76.2),
    res('R3', 76.2, 50.8),
    label('A', 45.72, 50.8),
    label('A', 25.4, 46.99),
    label('B', 45.72, 76.2),
    label('B', 25.4, 72.39),
    sym('power:VCC', '#PWR1', 76.2, 46.99),
  ]);

// one sheet used twice; R11 in it is R21 in the second use
export function sheets() {
  const root = `/${uuid('root')}`;
  const main = sheet([
    childSheet('A', 'child.kicad_sch', 'sheet-a', 101.6, 25.4, [['IN', 101.6, 30.48]]),
    childSheet('B', 'child.kicad_sch', 'sheet-b', 101.6, 76.2, [['IN', 101.6, 81.28]]),
    res('R1', 50.8, 34.29),
    res('R2', 50.8, 85.09),
    wire(50.8, 30.48, 101.6, 30.48),
    wire(50.8, 81.28, 101.6, 81.28),
    label('IN_A', 76.2, 30.48),
    label('IN_B', 76.2, 81.28),
  ]);
  const paths = [
    [`${root}/${uuid('sheet-a')}`, 'R11'],
    [`${root}/${uuid('sheet-b')}`, 'R21'],
  ];
  const child = sheet(
    [
      res('R11', 50.8, 50.8, { paths }),
      label('IN', 50.8, 46.99, 'hierarchical_label'),
      label('BUSY', 50.8, 54.61, 'global_label'),
    ],
    { id: 'child' },
  );
  return new Map([
    ['main.kicad_sch', main],
    ['child.kicad_sch', child],
  ]);
}

// two wires of a bus go into a sheet; outside they are called like inside, or by another name
export function busSheet(outside, width = 2) {
  const main = sheet([
    childSheet('Child', 'child.kicad_sch', 'sheet-a', 101.6, 25.4, [['D[0..1]', 101.6, 30.48]]),
    busLine(76.2, 30.48, 101.6, 30.48),
    label(`${outside}[0..${width - 1}]`, 76.2, 30.48),
    res('R1', 25.4, 54.61),
    res('R2', 50.8, 54.61),
    label(outside + '0', 25.4, 50.8),
    label(outside + '1', 50.8, 50.8),
  ]);
  const paths = [[`/${uuid('root')}/${uuid('sheet-a')}`, 'R11']];
  const child = sheet(
    [
      busLine(76.2, 30.48, 101.6, 30.48),
      label('D[0..1]', 76.2, 30.48, 'hierarchical_label'),
      res('R11', 50.8, 54.61, { paths }),
      label('D0', 50.8, 50.8),
      label('D1', 50.8, 58.42),
    ],
    { id: 'child' },
  );
  return new Map([
    ['main.kicad_sch', main],
    ['child.kicad_sch', child],
  ]);
}

export function circle() {
  const file = (name, other) => sheet([childSheet(name, other, 'sheet-' + name, 50.8, 50.8), res('R1', 25.4, 25.4)]);
  return new Map([
    ['top.kicad_sch', file('a', 'a.kicad_sch')],
    ['a.kicad_sch', file('b', 'b.kicad_sch')],
    ['b.kicad_sch', file('c', 'a.kicad_sch')],
  ]);
}
