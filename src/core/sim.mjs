// Turns a document into the line format read by the Rust simulator in sim/.
import { boardOf, brainOf, brainsOf, codePins } from './boards.mjs';
import { netMap } from './doc.mjs';
import { railVolts, parseValue, isGround, isSupply, isResistor, ledVolts } from './names.mjs';
import { i2cModel } from './i2c.mjs';
import { chipOf } from './chips.mjs';
import { moduleOf } from './modules.mjs';
import { enoughFor, regulatorOf } from './regulators.mjs';
import { BUILT_UP } from './builtup.mjs';
import { listenerModel } from './listeners.mjs';
import { wireModel } from './onewire.mjs';
import { INA219_OHMS } from './sensors.mjs';

const BATTERY = {
  'battery-9v': 9,
  'battery-9v-clip': 9,
  'battery-aa-2': 3,
  'battery-aa-holder': 3,
  'battery-18650': 3.7,
  'coin-holder-keystone-1067': 3,
};
const PNP = /^(2n3906|s8550|2n5401|mpsa92|bc557|bc558|bc327|tip127|tip32c|bd140)$/;
const PFET = /^(irf9540|irf9z34n|irf4905)$/;
const GATES = {
  '00': 'nand',
  '02': 'nor',
  '04': 'not',
  '08': 'and',
  10: 'nand',
  11: 'and',
  14: 'snot',
  20: 'nand',
  32: 'or',
  86: 'xor',
};
const CD = {
  cd4001: 'nor',
  cd4011: 'nand',
  cd4069: 'not',
  cd4070: 'xor',
  cd4071: 'or',
  cd4081: 'and',
  cd4093: 'snand',
};
const gateOp = id => CD[id] || (/^74hc(\d\d)$/.test(id) ? GATES[id.slice(4)] : null);

// Returns { text, nodes: {net: n}, holes: {pinId: n}, items: [{ref, kind, index}], skipped: [refs], notes: [] }.
// { mcu } is true (the first board), a ref, or a list of refs. Each is wired in as (see boards.mjs): its pins become `P` elements listed in `mcu`, and it powers the board from USB.
export function simNetlist(doc, cat, state = {}, { mcu: withMcu = false } = {}) {
  const nm = netMap(doc),
    nodes = {},
    holes = {},
    lines = [],
    items = [],
    skipped = [],
    notes = [],
    sonars = [],
    motors = [],
    regulators = [],
    extras = [];
  const mcus = [];
  let count = 0;
  const batteries = doc.parts.filter(p => BATTERY[p.id]);
  const groundNet = doc.nets.find(n => isGround(n.name))?.name ?? (batteries[0] && nm.get(batteries[0].ref + '.2'));
  // without a net called GND, the ground of the board that runs code counts
  const wanted = Array.isArray(withMcu) ? brainsOf(doc).filter(p => withMcu.includes(p.ref)) : null,
    brains = wanted ?? (withMcu ? [brainOf(doc, withMcu)].filter(Boolean) : []),
    brain = brains[0],
    grounds = brain ? cat.get(brain.id).pins.flatMap(q => (q.role === 'ground' ? [`${brain.ref}.${q.n}`] : [])) : [],
    used = grounds.find(id => nm.has(id));
  if (groundNet) nodes[groundNet] = 0;
  else if (used) nodes[nm.get(used)] = 0;
  else if (brain) holes[grounds[0]] = 0;
  // the nets that set the contrast of a character display
  const contrast = new Set(
    doc.parts
      .filter(p => /^lcd-/.test(p.id))
      .flatMap(p => cat.get(p.id).pins.map(q => /^V[O0]$/.test(q.name) && nm.get(`${p.ref}.${q.n}`)))
      .filter(Boolean),
  );
  const fresh = () => ++count;
  const netNode = name => (nodes[name] ??= fresh());
  const pinNode = id => (holes[id] ??= nm.has(id) ? netNode(nm.get(id)) : fresh());
  const add = (ref, kind, line, extra = {}) => {
    items.push({ ref, kind, index: lines.length, ...extra });
    lines.push(line);
  };

  // sensor modules and relays, from what modules.mjs says about them
  // the parts of a kind that sit straight between two nodes
  const twoEnds = (a, b, kind) =>
    doc.parts.filter(q => {
      if (!kind(q.id)) return false;
      const ends = [pinNode(q.ref + '.1'), pinNode(q.ref + '.2')];
      return ends.includes(a) && ends.includes(b) && a !== b;
    });
  const isCap = id => /^(cap-|supercap)/.test(id);
  const around = {
    cap: (a, b) => twoEnds(a, b, isCap).length > 0,
    ohms: (a, b) => 1 / twoEnds(a, b, isResistor).reduce((sum, q) => sum + 1 / parseValue(q.value, 1000), 0),
  };
  // LM386: 20 alone, 200 with a capacitor from pin 1 to pin 8, in between with a resistor in series with it
  // (1.2 kohm gives 50, as in the datasheet)
  const lm386Gain = (a, b) => {
    if (twoEnds(a, b, isCap).length) return 200;
    for (const r of doc.parts.filter(q => isResistor(q.id))) {
      const ends = [pinNode(r.ref + '.1'), pinNode(r.ref + '.2')];
      for (const [near, far] of [ends, [...ends].reverse()])
        if (near === a && twoEnds(far, b, isCap).length)
          return Math.round(20 + (180 * 240) / (240 + parseValue(r.value, 1200)));
        else if (near === b && twoEnds(far, a, isCap).length)
          return Math.round(20 + (180 * 240) / (240 + parseValue(r.value, 1200)));
    }
    return 20;
  };
  const addModule = ({ ref, id }, pieces, at) => {
    const supply = at('VCC') ?? at('VDD') ?? at('3.3V') ?? at('VS') ?? at('+') ?? at('+5V'),
      gnd = at('GND') ?? at('-') ?? 0,
      several = pieces.filter(piece => piece.level).length > 1;
    const build = {
      level({ pin, label, usual }, { trips }) {
        const key = several ? `${ref}:${pin}` : ref,
          x = Math.min(0.999, Math.max(0.001, state[key] ?? usual)),
          out = at(pin);
        add(ref, 'pot', `R ${gnd} ${out} ${10000 * x}`, { key, label, usual });
        lines.push(`R ${out} ${supply} ${10000 * (1 - x)}`);
        if (!trips) return;
        const half = fresh(),
          pair = trips.above ? [half, out] : [out, half];
        lines.push(`R ${supply} ${half} 10000`, `R ${half} ${gnd} 10000`, `R ${supply} ${at(trips.pin)} 10000`);
        lines.push(`A ${at(trips.pin)} ${pair.join(' ')} ${gnd} ${supply} 1`);
      },
      volts({ pin, of }) {
        add(ref, 'thermometer', `P ${at(pin)} ${gnd} ${of(state[ref] ?? 21)} 100`, { of });
      },
      load({ from, to, ohms }) {
        add(ref, 'motor', `R ${at(from)} ${at(to)} ${ohms}`);
      },
      shunt({ volts, cathode, ref: sense, anode }) {
        // an amplifier with its own supply drives a transistor once REF passes the reference inside
        const inside = fresh(),
          own = fresh(),
          drive = fresh(),
          base = fresh();
        add(ref, 'ic', `V ${inside} ${at(anode)} ${volts}`);
        lines.push(`V ${own} ${at(anode)} 5`);
        lines.push(`A ${drive} ${at(sense)} ${inside} ${at(anode)} ${own} 0`);
        lines.push(
          `R ${drive} ${base} 10000`,
          `C ${base} ${at(anode)} 1e-8`,
          `Q ${at(cathode)} ${base} ${at(anode)} 1`,
        );
      },
      converter(volts) {
        const made = fresh(),
          [input, out, common] = [at('IN+') ?? at('VIN+'), at('OUT+') ?? at('VOUT+'), at('IN-') ?? at('VIN-')];
        add(ref, 'ic', `V ${made} ${common} ${volts}`);
        lines.push(`W ${made} ${out} ${input} ${common} ${input} 0.1`, `R ${out} ${common} 10000`);
        powered.add(out);
      },
      shifter({ low, high, lines: pairs }) {
        items.push({ ref, kind: 'ic', index: lines.length });
        for (const [a, b] of pairs.map(pair => pair.map(at))) {
          lines.push(`R ${at(low)} ${a} 10000`, `R ${at(high)} ${b} 10000`);
          lines.push(`M ${b} ${at(low)} ${a} 1 1.5`, `D ${a} ${b} 0.6`);
        }
      },
      input({ pin }) {
        add(ref, 'relayin', `R ${at(pin)} ${gnd} 1000`);
      },
      relay({ ohms, pull, hold }) {
        const [com, coil, no, nc, coil2] = cat.get(id).pins.map(q => pinNode(`${ref}.${q.n}`));
        add(ref, 'relay', `Y ${coil} ${coil2} ${com} ${no} ${nc} ${ohms} ${pull} ${hold}`);
      },
      click({ pin, on, off }) {
        const out = at(pin),
          far = fresh();
        add(ref, 'button', `S ${out} ${far} ${state[ref] ? 1 : 0}`);
        lines.push(on.volts ? `P ${far} ${gnd} ${on.volts} ${on.ohms}` : `R ${far} ${at(on.pin)} ${on.ohms}`);
        if (off) lines.push(`R ${out} ${at(off.pin)} ${off.ohms}`);
      },
      keys({ rows, columns, labels }) {
        rows.forEach((row, r) =>
          columns.forEach((column, c) =>
            add(ref, 'key', `S ${at(row)} ${at(column)} 0`, { label: labels[r * columns.length + c] }),
          ),
        );
      },
      turn({ first, second, common, held }) {
        add(ref, 'encoder', `S ${at(first)} ${at(common)} 0`);
        lines.push(`S ${at(second)} ${at(common)} 0`);
        if (held) for (const pin of [first, second]) lines.push(`R ${at(pin)} ${at(held)} 10000`);
      },
      sinks({ inputs, outputs, ground, common }) {
        const channels = cat.get(id).pins.filter(q => new RegExp(`^\\d${inputs}$`).test(q.name)).length;
        for (let i = 1; i <= channels; i++) sink(at(`${i}${inputs}`), at(`${i}${outputs}`), at(ground), at(common));
        items.push({ ref, kind: 'ic', index: lines.length - 1 });
      },
      stepper({ common, coils, ohms, inputs, supply: plus, ground }) {
        const middle = inputs ? at(plus) : at(common),
          ends = coils.map(coil => (inputs ? fresh() : at(coil)));
        ends.forEach(end => lines.push(`R ${middle} ${end} ${ohms}`));
        inputs?.forEach((input, i) => sink(at(input), ends[i], at(ground), middle));
        motors.push({ ref, common: middle, coils: ends });
      },
      lamps(list) {
        for (const [colour, a, k] of list) add(ref, 'lamp', `D ${at(a)} ${at(k)} ${ledVolts(colour)}`, { colour });
      },
      zener(volts) {
        const inside = fresh(),
          [a, k] = [at('A'), at('K')];
        add(ref, 'diode', `D ${a} ${k} 0.7`);
        lines.push(`D ${k} ${inside} 0.3`, `V ${inside} ${a} ${volts(id) - 0.3}`);
      },
      opto({ lamp, output }) {
        const [a, k] = lamp.map(at),
          above = fresh();
        add(ref, 'opto', `D ${a} ${k} 1.2`);
        // the output conducts once the LED has more than 1 V
        lines.push(`V ${above} ${k} 2`, `W ${output.map(at).join(' ')} ${a} ${k} ${above} 100`);
        notes.push(`${ref} is treated as a switch that closes when its LED is lit.`);
      },
      network(ohms) {
        const [common, ...others] = cat.get(id).pins.map(q => pinNode(`${ref}.${q.n}`)),
          { value } = doc.parts.find(p => p.ref === ref);
        others.forEach(end => add(ref, 'network', `R ${common} ${end} ${parseValue(value, ohms)}`));
      },
      wire(ohms) {
        const [a, b] = cat.get(id).pins.map(q => pinNode(`${ref}.${q.n}`));
        add(ref, 'fuse', `R ${a} ${b} ${ohms}`);
      },
      hbridge({ motor, logic, enable, held, ohms, channels }) {
        const [plus, ground, on] = [at(motor), at('GND'), at(enable)],
          first = lines.length;
        // without a logic supply it makes one of 3 V itself
        const rail = logic ? at(logic) : fresh();
        if (!logic) lines.push(`U ${plus} ${rail} 3 ${ground} 0 0.1`);
        if (held) lines.push(`R ${on} ${rail} 47000`);
        const gate = (op, ...inputs) => {
          const out = fresh();
          lines.push(`G ${op} ${rail} ${ground} ${out} ${inputs.join(' ')}`);
          return out;
        };
        for (const [in1, in2, pwm, out1, out2] of channels) {
          const slow = pwm && gate('not', at(pwm));
          for (const [mine, other, out] of [
            [at(in1), at(in2), at(out1)],
            [at(in2), at(in1), at(out2)],
          ]) {
            const up = gate('and', on, mine, gate('not', other), ...(pwm ? [at(pwm)] : [])),
              down = gate('and', on, pwm ? gate('or', other, gate('and', mine, slow)) : other);
            lines.push(
              `W ${plus} ${out} ${up} ${ground} ${rail} ${ohms}`,
              `W ${out} ${ground} ${down} ${ground} ${rail} ${ohms}`,
            );
            // the diodes in the transistors carry on the current of the motor
            lines.push(`D ${out} ${plus} 0.7`, `D ${ground} ${out} 0.7`);
          }
        }
        items.push({ ref, kind: 'ic', index: first });
      },
      bridge({ logic, motor }) {
        const half = fresh();
        add(ref, 'ic', `R ${at(logic)} ${half} 10000`);
        lines.push(`R ${half} ${at('GND')} 10000`);
        for (let i = 1; i <= 4; i++) {
          const both = fresh();
          lines.push(`G and ${at(logic)} ${at('GND')} ${both} ${at(`${i}A`)} ${at(i < 3 ? 'EN12' : 'EN34')}`);
          lines.push(`A ${at(`${i}Y`)} ${both} ${half} ${at('GND')} ${at(motor)} 0 2`);
        }
      },
    };
    for (const piece of pieces)
      for (const [name, make] of Object.entries(build)) if (piece[name]) make(piece[name], piece);
  };
  // a logic chip, as the functions chips.mjs takes it apart into
  const addChip = ({ ref, id }, at) => {
    const supply = at('VCC') ?? at('VDD'),
      ground = at('GND') ?? at('VSS'),
      inside = new Map();
    const node = name => {
      if (name === 'high' || name === 'low') return name === 'high' ? supply : ground;
      // a pin whose name itself begins with ~ is a pin
      if (!name.startsWith('~') || at(name) !== null) return at(name);
      if (!inside.has(name)) inside.set(name, fresh());
      return inside.get(name);
    };
    const token = name => (name[0] === '!' ? '!' + node(name.slice(1)) : String(node(name)));
    const first = lines.length;
    for (const { does, inputs, outputs, between } of chipOf(id)) {
      if (between) lines.push(`W ${between.map(node).join(' ')} ${node(inputs[0])} ${ground} ${supply} 100`);
      else lines.push(`X ${does} ${supply} ${ground} ${inputs.length} ${[...inputs, ...outputs].map(token).join(' ')}`);
    }
    items.push({ ref, kind: 'ic', index: first });
  };
  // one channel of a ULN2003: 2.7k in front of the transistors, and a diode to the supply of the load
  const sink = (input, output, ground, common) => {
    const base = fresh();
    lines.push(`R ${input} ${base} 2700`, `Q ${output} ${base} ${ground} 1`, `D ${output} ${common} 0.7`);
  };

  // What a regulator gets when nothing on the board drives its input: a supply that is high enough, if the power comes in
  // through a connector or the net is called VIN or the like, otherwise nothing, and a note either way.
  const feed = ({ ref, id, input, out, common }) => {
    const nameOf = node => Object.keys(nodes).find(name => nodes[name] === node),
      reached = [input],
      model = regulatorOf(id);
    let entry = null;
    for (const node of reached) {
      if (lines.some(line => line.startsWith(`V ${node} `)) || regulators.some(other => other.out === node)) return;
      const net = doc.nets.find(n => n.name === nameOf(node)),
        plug = net?.pins.some(
          pin => cat.get(doc.parts.find(p => p.ref === pin.split('.')[0])?.id)?.cat === 'connector',
        );
      if (plug || isSupply(net?.name)) entry ??= node;
      // on through fuses, diodes, coils, resistors, switches and transistors
      for (const line of lines) {
        const [kind, ...rest] = line.split(' '),
          ends = { R: [0, 1], D: [0, 1], L: [0, 1], S: [0, 1], M: [0, 2], Q: [0, 2] }[kind]?.map(k => +rest[k]);
        if (!ends?.includes(node)) continue;
        for (const next of ends)
          if (next !== 0 && next !== out && next !== common && !reached.includes(next)) reached.push(next);
      }
    }
    if (entry === null) return void notes.push(`${ref} gets no input voltage: nothing on the board feeds its input.`);
    const wanted = model.adjustable ? Math.sign(model.volts) * (railVolts(nameOf(out) || '') ?? 9) : model.volts,
      volts = enoughFor(model, wanted);
    lines.push(`V ${entry} 0 ${volts}`);
    notes.push(
      `${volts} V is assumed on net ${nameOf(entry)}, which feeds ${ref}. Name the net after its voltage, for example ${volts}V, or add a battery to change it.`,
    );
  };

  const powered = new Set();
  for (const p of batteries) {
    const a = pinNode(p.ref + '.1'),
      b = pinNode(p.ref + '.2');
    add(p.ref, 'source', `V ${a} ${b} ${parseValue(p.value, BATTERY[p.id])}`);
    powered.add(a);
  }

  for (const p of doc.parts) {
    const def = cat.get(p.id);
    if (!def || BATTERY[p.id] || def.cat === 'connector') continue;
    const id = p.id,
      ref = p.ref;
    const at = name => {
      const q = def.pins.find(x => x.name === name);
      return q ? pinNode(ref + '.' + q.n) : null;
    };
    const pin = k => pinNode(ref + '.' + def.pins[k].n);
    const two = (kind, line) => add(ref, kind, line);
    // the current it measures runs through it, with or without a sketch
    if (/ina219/.test(id)) add(ref, 'shunt', `R ${at('VIN+')} ${at('VIN-')} ${INA219_OHMS}`);
    if (isResistor(id)) two('res', `R ${pin(0)} ${pin(1)} ${parseValue(p.value, 1000)}`);
    else if (/^(thermistor|ldr|gl5528|ntc)/.test(id))
      two('sensor', `R ${pin(0)} ${pin(1)} ${state[ref] ?? parseValue(p.value, 10000)}`);
    else if (/^(pot-9mm|pot-trimmer-3296|bourns-3296w|rv09-pot|pot-panel)$/.test(id)) {
      const total = parseValue(p.value, 10000),
        a = pin(0),
        w = pin(1),
        b = pin(2);
      // half way the letters of a display cannot be read: its trimmer starts near the ground end
      const usual = contrast.has(nm.get(`${ref}.${def.pins[1].n}`)) ? (a === 0 ? 0.1 : 0.9) : 0.5,
        at1 = Math.min(0.999, Math.max(0.001, state[ref] ?? usual));
      add(ref, 'pot', `R ${a} ${w} ${total * at1}`, { usual });
      lines.push(`R ${w} ${b} ${total * (1 - at1)}`);
    } else if (/^(cap-|supercap)/.test(id))
      two('cap', `C ${pin(0)} ${pin(1)} ${parseValue(p.value, /elec|tant/.test(id) ? 1e-5 : 1e-7)}`);
    else if (/^(ind-|ferrite|bourns-78f)/.test(id))
      two('ind', `L ${pin(0)} ${pin(1)} ${parseValue(p.value, id === 'ferrite-bead' ? 1e-6 : 1e-4)}`);
    else if (def.cat === 'led' && def.pins.length === 2)
      two('led', `D ${pin(0)} ${pin(1)} ${ledVolts((p.value || '') + ' ' + def.name)}`);
    else if (def.cat === 'diode' && /^(1n|bat)/.test(id) && !/^1n47/.test(id))
      two('diode', `D ${pin(0)} ${pin(1)} ${/^(1n58|bat)/.test(id) ? 0.3 : 0.7}`);
    else if (def.cat === 'transistor' && at('B') != null)
      add(ref, 'bjt', `Q ${at('C')} ${at('B')} ${at('E')} ${PNP.test(id) ? -1 : 1}`);
    else if (def.cat === 'mosfet') add(ref, 'fet', `M ${at('D')} ${at('G')} ${at('S')} ${PFET.test(id) ? -1 : 1} 2`);
    else if (/^tact-/.test(id)) {
      const a = at('A1'),
        b = at('B1');
      lines.push(`R ${a} ${at('A2')} 0.01`, `R ${b} ${at('B2')} 0.01`);
      add(ref, 'button', `S ${a} ${b} ${state[ref] ? 1 : 0}`, { momentary: true });
    } else if (/^(slide-spdt|toggle-spdt|ss-12d00)$/.test(id)) {
      const com = at('COM'),
        side = state[ref] ? 1 : 0;
      add(ref, 'spdt', `S ${pin(0)} ${com} ${side ? 0 : 1}`);
      lines.push(`S ${com} ${pin(2)} ${side}`);
    } else if (/^dipsw-/.test(id)) {
      const half = def.pins.length / 2;
      for (let k = 0; k < half; k++)
        add(ref, 'dip', `S ${pin(k)} ${pin(def.pins.length - 1 - k)} ${state[ref + ':' + k] ? 1 : 0}`, { way: k });
    } else if (id === 'buzzer-active') two('buzzer', `R ${pin(0)} ${pin(1)} 300`);
    else if (id === 'motor-dc') two('motor', `R ${pin(0)} ${pin(1)} 20`);
    else if (id === 'speaker-8r') two('speaker', `R ${pin(0)} ${pin(1)} 8`);
    else if (gateOp(id)) {
      const vdd = at('VCC') ?? at('VDD'),
        gnd = at('GND') ?? at('VSS'),
        units = {};
      for (const q of def.pins) {
        const m = /^(\d)([ABCDY])$/.exec(q.name);
        if (m) {
          const u = (units[m[1]] ??= { in: [] });
          const node = pinNode(ref + '.' + q.n);
          if (m[2] === 'Y') u.y = node;
          else u.in.push(node);
        }
      }
      let first = true;
      for (const u of Object.values(units)) {
        const line = `G ${gateOp(id)} ${vdd} ${gnd} ${u.y} ${u.in.join(' ')}`;
        if (first) add(ref, 'ic', line);
        else lines.push(line);
        first = false;
      }
    } else if (id === 'ne555' || id === 'tlc555')
      add(ref, 'ic', `T ${['GND', 'TRIG', 'OUT', 'RESET', 'CTRL', 'THR', 'DIS', 'VCC'].map(at).join(' ')}`);
    else if (id === 'ne556')
      for (const k of [1, 2]) {
        const line = `T ${[at('GND'), ...['TRIG', 'OUT', 'RESET', 'CTRL', 'THR', 'DIS'].map(n => at(n + k)), at('VCC')].join(' ')}`;
        if (k === 1) add(ref, 'ic', line);
        else lines.push(line);
      }
    else if (/^(cd4017|74hc4017)$/.test(id))
      add(
        ref,
        'ic',
        `J ${at('VDD') ?? at('VCC')} ${at('VSS') ?? at('GND')} ${['CLK', 'CLKINH', 'RESET', 'CO'].map(at).join(' ')} ${Array.from({ length: 10 }, (_, k) => at('Q' + k)).join(' ')}`,
      );
    else if (id === '74hc595')
      add(
        ref,
        'ic',
        `H ${['VCC', 'GND', 'SER', 'SRCLK', 'RCLK', 'nOE', 'nSRCLR', 'QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', "QH'"].map(at).join(' ')}`,
      );
    else if (BUILT_UP[id]) {
      const [first, ...rest] = BUILT_UP[id](at, fresh, around);
      add(ref, 'ic', first);
      lines.push(...rest);
    } else if (id === 'lm386') {
      // half the supply at rest, both inputs tied to ground inside; the output is strong enough for a speaker
      const [vs, gnd, out, bypass] = [at('VS'), at('GND'), at('OUT'), at('BYPASS')];
      add(
        ref,
        'ic',
        `A ${out} ${at('IN+')} ${at('IN-')} ${gnd} ${vs} 0 1 ${lm386Gain(at('GAIN1'), at('GAIN2'))} ${bypass}`,
      );
      lines.push(`R ${vs} ${bypass} 15000`, `R ${bypass} ${gnd} 15000`);
      lines.push(`R ${at('IN+')} ${gnd} 50000`, `R ${at('IN-')} ${gnd} 50000`, `R ${vs} ${gnd} 1800`);
    } else if (id === 'ad620') {
      // gain 1 + 49.4k over the resistor between the two RG pins
      add(
        ref,
        'ic',
        `A ${at('OUT')} ${at('IN+')} ${at('IN-')} ${at('V-')} ${at('V+')} 0 40 ${1 + 49400 / around.ohms(at('RG1'), at('RG2'))} ${at('REF')}`,
      );
    } else if (
      def.cat === 'analog' &&
      (def.pins.some(q => q.name === 'OUT1') || /^(lm741|op07|ne5534|lm311)$/.test(id))
    ) {
      const lo = id === 'lm311' ? at('GND') : (at('V-') ?? at('GND')),
        hi = at('V+'),
        open = /^(lm393|lm339|lm311)$/.test(id) ? 1 : 0;
      const units = def.pins.some(q => q.name === 'OUT')
        ? ['']
        : def.pins.map(q => /^OUT(\d)$/.exec(q.name)?.[1]).filter(Boolean);
      units.forEach((u, k) => {
        const line = `A ${at('OUT' + u)} ${at(`IN${u}+`) ?? at('IN+')} ${at(`IN${u}-`) ?? at('IN-')} ${lo} ${hi} ${open}`;
        if (k) lines.push(line);
        else add(ref, 'ic', line);
      });
    } else if (regulatorOf(id)) {
      const { volts, adjustable, drop, amps, idle } = regulatorOf(id),
        [input, out] = [at('IN') ?? at('VIN'), at('OUT')],
        common = adjustable ? at('ADJ') : at('GND');
      regulators.push({ ref, id, input, out, common });
      add(ref, 'regulator', `U ${input} ${out} ${volts} ${common} ${drop} ${amps}`, { id, input, out });
      if (idle) lines.push(`R ${input} ${common} ${(Math.abs(volts) + drop) / idle}`);
      powered.add(out);
    } else if (brains.some(b => b.ref === ref))
      mcus.push({
        ref,
        def: codePins(def, id),
        board: boardOf(id),
        pins: [],
        sonars: [],
        i2c: [],
        lines: [],
        listeners: [],
        servos: [],
        tones: [],
      }); // wired in below, when it is known what else supplies the board
    else if (chipOf(id)) addChip(p, at);
    else if (/^(sa|sc)56-11$|^(ca|cc)56-12$|^sevenseg-/.test(id)) {
      // one LED per segment; a display with four digits has them once per common pin
      const anode = def.pins.some(q => q.name === 'CA') || /^ca/.test(id),
        commons = def.pins.filter(q => /^(CA|CC|DIG[1-4]|D[1-4])$/.test(q.name)),
        several = commons.some(q => /[1-4]$/.test(q.name));
      for (const q of commons) {
        const digit = several ? q.name.slice(-1) - 1 : 0;
        if (!several && q !== commons[0]) {
          lines.push(`R ${pinNode(`${ref}.${q.n}`)} ${pinNode(`${ref}.${commons[0].n}`)} 0.01`);
          continue;
        }
        ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'].forEach((name, bit) => {
          const segment = def.pins.find(p => p.name.toUpperCase() === name),
            ends = [pinNode(`${ref}.${segment.n}`), pinNode(`${ref}.${q.n}`)];
          if (anode) ends.reverse();
          add(ref, 'segment', `D ${ends.join(' ')} 2`, { digit, bit, digits: several ? 4 : 1 });
        });
      }
    } else if (moduleOf(id)) addModule(p, moduleOf(id), at);
    else if (def.reads) {
      // a part of your own: each value is a voltage on its pin
      const gnd = pin(def.pins.findIndex(q => q.role === 'ground'));
      for (const r of def.reads) {
        const of = value => +(r.low + ((value - r.min) / (r.max - r.min)) * (r.high - r.low)).toFixed(4),
          key = `${ref}:${r.name}`;
        add(ref, 'reading', `P ${pin(r.pin - 1)} ${gnd} ${of(state[key] ?? r.usual)} 100`, { ...r, key, of });
      }
    } else if (id === 'piezo-disc-7bb') two('buzzer', `R ${pin(0)} ${pin(1)} 100000`);
    else if (withMcu && /^(hc-sr04|jsn-sr04t)$/.test(id))
      sonars.push({ ref, def, trig: at('TRIG'), echo: at('ECHO'), gnd: at('GND') });
    else if (withMcu && (i2cModel(id) || wireModel(id) || listenerModel(id) || id === 'servo-sg90'))
      extras.push({ ref, id, def, value: p.value });
    else if (withMcu && id === 'buzzer-passive') {
      two('buzzer', `R ${pin(0)} ${pin(1)} 100`);
      extras.push({ ref, id, def });
    } else skipped.push(ref);
  }

  // the pins of a part that are on a net: name to node
  const connected = ({ ref, def }) =>
    Object.fromEntries(def.pins.filter(q => nm.has(ref + '.' + q.n)).map(q => [q.name, pinNode(ref + '.' + q.n)]));
  // an I2C part with the nodes of its pins
  const i2cPart = ({ ref, id, def }, nodesOfBus) => {
    const { knobs, address, driven = [] } = i2cModel(id),
      picks = address.pin && def.pins.find(q => address.pin.test(q.name));
    const wired = connected({ ref, def }),
      drives = {};
    for (const name of driven) {
      // also without a net: a pull-up decides what a loose pin reads
      wired[name] ??= pinNode(`${ref}.${def.pins.find(q => q.name === name).n}`);
      drives[name] = lines.length;
      add(ref, 'wire', `P ${wired[name]} ${nodesOfBus.gnd ?? 0}`);
    }
    return { ref, id, knobs, pins: wired, drives, select: (picks && wired[picks.name]) ?? null, ...nodesOfBus };
  };
  // the board pins on each pin of a part, straight or through a resistor
  const feeders = (mcu, { ref, def }) => {
    const reaches = pin => {
      const net = doc.nets.find(n => n.pins.includes(pin)),
        nets = new Set([net?.name]);
      for (const other of net?.pins || []) {
        const [r, k] = other.split('.');
        if (r !== ref && isResistor(doc.parts.find(p => p.ref === r)?.id)) nets.add(nm.get(`${r}.${3 - k}`));
      }
      nets.delete(undefined);
      return mcu.def.pins.filter(q => mcu.board.io.test(q.name) && nets.has(nm.get(`${mcu.ref}.${q.n}`)));
    };
    return Object.fromEntries(def.pins.map(q => [q.name, reaches(`${ref}.${q.n}`).map(pin => pin.name)]));
  };
  // a part belongs to the first board with a pin on it, straight or through a resistor
  const owner = new Map(
    [...sonars, ...extras].map(x => [x, mcus.find(m => Object.values(feeders(m, x)).some(p => p.length)) ?? mcus[0]]),
  );
  for (const mcu of mcus) {
    const mine = x => owner.get(x) === mcu;
    const nodesOf = test => mcu.def.pins.filter(test).map(q => pinNode(mcu.ref + '.' + q.n)),
      pinsNamed = name => nodesOf(q => q.name === name),
      { io, rails, feeds = [], ties = [] } = mcu.board,
      [gnd, ...grounds] = nodesOf(q => q.role === 'ground').sort((a, b) => a - b);
    for (const g of grounds) if (g !== gnd) lines.push(`R ${g} ${gnd} 0.01`);
    mcu.gnd = gnd;
    for (const [name, volts] of Object.entries(rails))
      for (const n of pinsNamed(name))
        if (!powered.has(n)) {
          add(mcu.ref, 'source', `V ${n} ${gnd} ${volts}`);
          powered.add(n);
        } else if (regulators.some(({ out }) => out === n)) {
          // USB takes over, behind the diode of the board, when the regulator gives nothing
          const usb = fresh();
          lines.push(`V ${usb} ${gnd} ${volts}`, `D ${usb} ${n} 0.3`);
        }
    for (const [from, to] of feeds) lines.push(`D ${pinsNamed(from)[0]} ${pinsNamed(to)[0]} 0.3`);
    for (const [name, to, ohms] of ties) lines.push(`R ${pinsNamed(to)[0]} ${pinsNamed(name)[0]} ${ohms}`);
    for (const q of mcu.def.pins)
      if (io.test(q.name)) {
        const node = pinNode(mcu.ref + '.' + q.n);
        mcu.pins.push({ name: q.name, node, index: lines.length, used: nm.has(mcu.ref + '.' + q.n) });
        add(mcu.ref, 'pin', `P ${node} ${gnd}`, { name: q.name });
      }
    for (const s of sonars.filter(mine)) {
      mcu.sonars.push({ ref: s.ref, trig: s.trig, index: lines.length });
      add(s.ref, 'sonar', `P ${s.echo} ${s.gnd}`);
    }
    for (const x of extras.filter(mine)) {
      const node = test => {
          const q = x.def.pins.find(test);
          return q ? pinNode(x.ref + '.' + q.n) : null;
        },
        named = re => node(q => re.test(q.name)),
        power = { vcc: named(/^(VCC|VIN|VDD)$/i), gnd: node(q => q.role === 'ground') };
      if (x.id === 'servo-sg90') mcu.servos.push({ ref: x.ref, value: x.value, signal: named(/^SIG$/), ...power });
      else if (x.id === 'buzzer-passive')
        mcu.tones.push({ ref: x.ref, a: node(q => q.n === 1), b: node(q => q.n === 2) });
      else if (wireModel(x.id)) {
        const wire = named(/^(DATA|DQ)$/);
        mcu.lines.push({
          ref: x.ref,
          id: x.id,
          knobs: wireModel(x.id).knobs,
          node: wire,
          index: lines.length,
          ...power,
        });
        add(x.ref, 'wire', `P ${wire} ${power.gnd}`);
      } else if (listenerModel(x.id)) {
        const { supply, ground, held, driven, knobs, inside = [] } = listenerModel(x.id),
          pins = connected(x),
          drives = {};
        for (const name of driven)
          if (pins[name] !== undefined) {
            drives[name] = lines.length;
            add(x.ref, 'wire', `P ${pins[name]} ${pins[ground] ?? 0}`);
          }
        for (const [name, ohms] of inside)
          if (pins[name] !== undefined) lines.push(`R ${pins[name]} ${pins[ground] ?? 0} ${ohms}`);
        for (const name of held)
          if (pins[name] !== undefined && pins[supply] !== undefined)
            lines.push(`R ${pins[supply]} ${pins[name]} 10000`);
        // the light behind the letters: two LEDs in a row
        if (pins.A !== undefined && pins.K !== undefined) lines.push(`D ${pins.A} ${pins.K} 3`);
        mcu.listeners.push({ ref: x.ref, id: x.id, value: x.value, knobs, pins, drives, fedBy: feeders(mcu, x) });
      } else mcu.i2c.push(i2cPart(x, { sda: named(/^SD[AI]/), scl: named(/^SC[LK]/), ...power }));
    }
  }
  // boards on one computer's USB share a ground, wired on the design or not
  for (const other of mcus.slice(1))
    if (other.gnd !== mcus[0].gnd) {
      lines.push(`R ${other.gnd} ${mcus[0].gnd} 0.01`);
      notes.push(
        `The ground of ${other.ref} is not wired to the ground of ${mcus[0].ref}. The simulator joins them, as USB from one computer would. Wire them on the real board.`,
      );
    }
  if (!mcus.length) skipped.push(...[...sonars, ...extras].map(s => s.ref));

  // nets named after a rail (+5V, 3V3) get a bench supply when nothing else drives them
  for (const n of doc.nets) {
    const size = railVolts(n.name),
      v = n.name.startsWith('-') ? -size : size;
    if (size == null || !(n.name in nodes)) continue;
    if (!powered.has(nodes[n.name]) && nodes[n.name] !== 0) {
      lines.push(`V ${nodes[n.name]} 0 ${v}`);
      notes.push(`A ${v} V bench supply is added on net ${n.name}.`);
    }
  }
  for (const regulator of regulators) feed(regulator);
  // a bare VCC fed through a header: assume 5 V and say so
  const vcc = Object.keys(nodes).find(n => isSupply(n));
  if (vcc && nodes[vcc] !== 0 && !lines.some(l => l.startsWith('V '))) {
    lines.push(`V ${nodes[vcc]} 0 5`);
    notes.push(
      `No supply on the board, so 5 V is assumed on net ${vcc}. Name the net 9V or add a battery to change it.`,
    );
  }
  if (!lines.some(l => l.startsWith('V ')))
    notes.push('No supply: add a battery, or name a net after its voltage (for example +5V).');
  if (!groundNet && !brain) notes.push('No ground: add a battery or name a net GND.');
  if (mcus[0]) mcus[0].steppers = motors;
  return { text: lines.join('\n'), nodes, holes, items, skipped, notes, mcu: mcus[0] ?? null, mcus };
}

// Does the simulator have a model of this part? Boards that are not in boards.mjs and chips that run code have none.
export function isSimulated(cat, id) {
  const part = (ref, name) => ({ ref, id: name, x: 0, y: 0, rot: 0 });
  if (boardOf(id)) return true;
  const doc = { board: {}, parts: [part('M1', 'arduino-nano'), part('X1', id)], nets: [], routes: {} };
  return !simNetlist(doc, cat, {}, { mcu: true }).skipped.length;
}
