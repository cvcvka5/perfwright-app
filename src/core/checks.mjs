// The checks: board rules (drc), electrical rules (erc), and copper against nets (lvs).
import { thinWires } from './cutlist.mjs';
import { overhang } from './layout.mjs';
import { allPins, circuitPins, netMap, pinHoles, bodyRect, overlap, partDef, hanging, PITCH } from './doc.mjs';
import { key } from './util.mjs';
import { REACH, supplyPin } from './decoupling.mjs';
import { boardStrips } from './copper.mjs';
import { breadFindings } from './breadboard.mjs';
import { boardOf, standsVolts } from './boards.mjs';
import { pinLimits } from './limits.mjs';
import { moduleOf } from './modules.mjs';
import { bodyMeetsScrew, mountsOf, onBoard, underScrew, wireMeetsScrew } from './mounts.mjs';
import { addressOn, busPin, i2cModel } from './i2c.mjs';
import { stripShorts } from './strip.mjs';
import { railVolts, parseValue, isGround, isSupply, isResistor } from './names.mjs';

export function lvs(doc, cat) {
  const par = new Map();
  const find = k => {
    while (par.get(k) !== k) {
      par.set(k, par.get(par.get(k)));
      k = par.get(k);
    }
    return k;
  };
  const add = k => {
    if (!par.has(k)) par.set(k, k);
    return k;
  };
  const uni = (a, b) => par.set(find(add(a)), find(add(b)));
  // a pin that hangs past the edge is wired by hand, so it is not missed on the board
  const every = allPins(doc, cat),
    pins = every.filter(p => doc.board.bread || !hanging(doc.board, p)),
    byHand = new Set(every.filter(p => !pins.includes(p)).map(p => p.id));
  const nm = netMap(doc);
  for (const p of pins) add(key(p.x, p.y));
  for (const t of doc.routes.traces)
    for (let i = 1; i < t.cells.length; i++) uni(key(...t.cells[i - 1]), key(...t.cells[i]));
  for (const w of doc.routes.wires) uni(key(...w.a), key(...w.b));
  for (const s of boardStrips(doc)) {
    const cells = s.cells || Array.from({ length: s.x1 - s.x0 + 1 }, (_, i) => [s.x0 + i, s.y]);
    for (let i = 1; i < cells.length; i++) uni(key(...cells[i - 1]), key(...cells[i]));
  }
  const opens = [],
    shorts = [];
  const groupNets = new Map();
  for (const p of pins) {
    const n = nm.get(p.id);
    if (!n) continue;
    const g = find(key(p.x, p.y));
    (groupNets.get(g) || groupNets.set(g, new Set()).get(g)).add(n);
  }
  for (const [, s] of groupNets) if (s.size > 1) shorts.push([...s].sort());
  for (const n of doc.nets) {
    const g = new Set(
      n.pins
        .filter(id => !byHand.has(id))
        .map(id => {
          const p = pins.find(q => q.id === id);
          return p ? find(key(p.x, p.y)) : id; // a pin without a hole is a piece of its own
        }),
    );
    if (g.size > 1) opens.push({ net: n.name, pieces: g.size });
  }
  return { opens, shorts, ok: !opens.length && !shorts.length, matched: doc.nets.length - opens.length };
}
// parts that get warm in use, and parts whose reading that warmth would shift
const WARM =
  /^(7[89]\d\d|lm317t|lm337t|ld1117v33|lm1117t33|lm2940t5|ams1117-33-module|l293d|l298n-board|(pololu-)?(a4988|drv8825)|lm2596-mod(ule)?)$/;
const FEELS_HEAT =
  /^(ds18b20|lm35|tmp36|dht(11|22)|thermistor-(ntc|ptc)|ntc-mf52|(gy-)?bm[pe]280(-3v3)?|adafruit-(bm[pe]280(-stemma-qt)?|aht20|sht31))$/;
const HEAT_GAP = 10; // mm
const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1)) * PITCH;
export function drc(doc, cat) {
  const out = [];
  const nm = netMap(doc);
  const { cols, rows, maxH } = doc.board;
  const seen = new Map();
  const E = (code, msg, refs = []) => out.push({ sev: 'error', code, msg, refs }),
    W = (code, msg, refs = []) => out.push({ sev: 'warning', code, msg, refs });
  const refs = new Set();
  for (const p of doc.parts) {
    if (!cat.get(p.id)) {
      E('unknown-part', `${p.ref}: part "${p.id}" is not in the catalogue`, [p.ref]);
      continue;
    }
    if (refs.has(p.ref)) E('duplicate-ref', `${p.ref} is used twice`, [p.ref]);
    refs.add(p.ref);
    const holes = pinHoles(p, cat);
    if (holes.length && holes.every(h => hanging(doc.board, h)))
      E('pin-off-board', `${p.ref} is not on the ${cols} × ${rows} board at all`, [p.ref]);
    for (const h of holes) {
      // a part may hang past the edge; only a pin that has a connection then needs attention
      if (hanging(doc.board, h) && (doc.board.bread || nm.get(h.id)))
        (doc.board.bread ? E : W)(
          'pin-off-board',
          `${h.id} hangs past the board edge: solder its wire straight to the pin`,
          [p.ref],
        );
      const k = key(h.x, h.y);
      if (seen.has(k)) E('shared-hole', `${h.id} and ${seen.get(k)} use the same hole (${h.x}, ${h.y})`, [p.ref]);
      else seen.set(k, h.id);
    }
    if (p.onCase) continue; // no body on the board
    const b = bodyRect(p, cat);
    if (overhang(doc.board, b))
      W('body-overhang', `${p.ref} sticks out past the board edge; move it inward or check that your case has room`, [
        p.ref,
      ]);
    const def = partDef(p, cat);
    if (maxH && def.g.h > maxH) W('too-tall', `${p.ref} is ${def.g.h} mm tall, over the ${maxH} mm limit`, [p.ref]);
  }
  for (let i = 0; i < doc.parts.length; i++)
    for (let j = i + 1; j < doc.parts.length; j++) {
      const a = doc.parts[i],
        b = doc.parts[j];
      if (!cat.get(a.id) || !cat.get(b.id) || a.onCase || b.onCase) continue;
      const [ra, rb] = [bodyRect(a, cat), bodyRect(b, cat)];
      if (overlap(ra, rb)) E('body-overlap', `${a.ref} and ${b.ref} overlap`, [a.ref, b.ref]);
      const [warm, feels] = WARM.test(a.id) ? [a, b] : [b, a];
      if (WARM.test(warm.id) && FEELS_HEAT.test(feels.id) && gap(ra, rb) < HEAT_GAP)
        W(
          'hot-neighbour',
          `${warm.ref} gets warm and is within ${HEAT_GAP} mm of ${feels.ref}, which will read high; move them apart`,
          [warm.ref, feels.ref],
        );
    }
  for (const mount of mountsOf(doc.board))
    if (!onBoard(doc.board, mount))
      E('mount-off-board', `The mounting hole at (${mount.join(', ')}) is too close to the edge`);
  for (const p of doc.parts)
    if (
      cat.get(p.id) &&
      ((!p.onCase && bodyMeetsScrew(doc.board, bodyRect(p, cat))) ||
        pinHoles(p, cat).some(h => underScrew(doc.board, h.x, h.y)))
    )
      E('mount-blocked', `${p.ref} is in the way of a mounting screw`, [p.ref]);
  checkLeads(doc, cat, nm, E);
  const known = new Set(doc.parts.map(p => p.ref));
  for (const n of doc.nets)
    for (const pin of n.pins)
      if (!known.has(pin.split('.')[0])) E('dangling-pin', `Net ${n.name} lists ${pin} but that part does not exist`);
  const cellNet = new Map();
  for (const c of [
    ...doc.routes.traces.flatMap(t => t.cells),
    ...doc.routes.wires.flatMap(w => [w.a, ...(w.via || []), w.b]),
  ])
    if (c[0] < 0 || c[1] < 0 || c[0] >= cols || c[1] >= rows)
      E('copper-off-board', `Wiring at (${c.join(', ')}) is outside the board`);
    else if (underScrew(doc.board, ...c)) E('mount-copper', `Wiring at (${c.join(', ')}) lies under a mounting screw`);
  for (const w of doc.routes.wires) {
    const run = [w.a, ...(w.via || []), w.b];
    if (
      run.every(c => !underScrew(doc.board, ...c)) &&
      run.slice(1).some((c, i) => wireMeetsScrew(doc.board, run[i], c))
    )
      W(
        'mount-wire',
        `The jumper from (${w.a.join(', ')}) to (${w.b.join(', ')}) passes under a mounting screw; lead it around`,
      );
  }
  for (const t of doc.routes.traces)
    if (t.net)
      for (const c of t.cells) {
        const k = key(...c),
          o = cellNet.get(k);
        if (o && o !== t.net) E('trace-short', `Traces of ${o} and ${t.net} meet at (${c.join(', ')})`);
        cellNet.set(k, t.net);
      }
  if (doc.board.strip)
    for (const s of stripShorts(doc, cat))
      if (!(nm.get(s.a.id) && nm.get(s.b.id)))
        E('strip-short', `${s.a.id} and ${s.b.id} share a strip on row ${s.y}; cut it between them or move one part`, [
          s.a.ref,
          s.b.ref,
        ]);
  if (doc.board.bread) for (const [sev, code, msg, refs] of breadFindings(doc, cat)) out.push({ sev, code, msg, refs });
  for (const t of thinWires(doc))
    W('thin-wire', `${t.name} carries ${t.amps} A, but AWG ${t.awg} wire takes ${t.limit} A; use thicker wire`);
  const l = lvs(doc, cat);
  for (const o of l.opens) W('unrouted', `Net ${o.net} is in ${o.pieces} separate pieces`);
  for (const s of l.shorts) E('net-short', `Nets ${s.join(' and ')} are joined by copper`);
  return out;
}
// Parts on the case: every connected pin needs its lead, and a pad must be free for the soldering iron.
function checkLeads(doc, cat, nm, E) {
  const onBoard = doc.parts.filter(p => !p.onCase && cat.get(p.id));
  for (const part of doc.parts.filter(p => p.onCase && cat.get(p.id))) {
    for (const pin of cat.get(part.id).pins) {
      const id = `${part.ref}.${pin.n}`;
      if (nm.has(id) && !part.leads[pin.n])
        E('missing-lead', `${id} (${pin.name}) is on ${nm.get(id)} but has no lead to the board`, [part.ref]);
    }
    for (const pad of pinHoles(part, cat)) {
      const over = onBoard.find(p => {
        const b = bodyRect(p, cat);
        return pad.x > b.x0 + 0.05 && pad.x < b.x1 - 0.05 && pad.y > b.y0 + 0.05 && pad.y < b.y1 - 0.05;
      });
      if (over) E('pad-under-part', `The pad of ${pad.id} is under ${over.ref}; move the pad`, [part.ref, over.ref]);
    }
  }
}
// the minus side of a supply, also when a battery names it '-'
const isMinus = net => net === '-' || isGround(net);
const isFixed = net => isGround(net) || isSupply(net);
const LOW_V = /^(rpi-|esp32|esp-?01|seeed-xiao|nodemcu|wemos|esp32-|nrf24|adafruit-.*-3v3|sparkfun-pro-mini-3)/;
export function erc(doc, cat) {
  const out = [];
  const W = (code, msg, refs = []) => out.push({ sev: 'warning', code, msg, refs }),
    E = (code, msg, refs = []) => out.push({ sev: 'error', code, msg, refs });
  const pins = circuitPins(doc, cat); // what is connected matters here, not where it is soldered
  const nm = netMap(doc);
  const byId = new Map(pins.map(p => [p.id, p]));
  const netPins = new Map(doc.nets.map(n => [n.name, n.pins.map(i => byId.get(i)).filter(Boolean)]));
  const defOf = ref => cat.get(doc.parts.find(p => p.ref === ref).id);
  // contention: two push-pull-looking outputs tied together
  for (const [name, ps] of netPins) {
    const outs = ps.filter(p => p.role === 'out' && !defOf(p.ref).cat.match(/regulator/));
    const real = outs.filter(p => !/OC|DRAIN|COL/i.test(p.name));
    if (real.length > 1)
      W(
        'output-contention',
        `Net ${name} joins ${real.length} outputs (${real.map(p => p.id).join(', ')}); safe only if they are open-collector or tri-state`,
        real.map(p => p.ref),
      );
    const srcs =
      ps.filter(p => p.role === 'power-out' || p.role === 'power-io').length > 1 &&
      ps.filter(p => p.role === 'power-out').length > 1
        ? ps.filter(p => p.role === 'power-out')
        : [];
    if (srcs.length > 1)
      W(
        'supply-contention',
        `Net ${name} has ${srcs.length} supply outputs (${srcs.map(p => p.id).join(', ')})`,
        srcs.map(p => p.ref),
      );
  }
  // power pins with no source on their net
  for (const [name, ps] of netPins) {
    const needs = ps.filter(p => p.role === 'power'),
      gives = ps.filter(
        p =>
          p.role === 'power-out' ||
          p.role === 'power-io' ||
          (defOf(p.ref).cat === 'connector' && true) ||
          // a development board feeds the rest from its regulator, whatever role the pin list gives it
          (defOf(p.ref).cat === 'board' && /^(3V3|5V)/.test(p.name)) ||
          /^(battery|dc-jack|power-)/.test(doc.parts.find(q => q.ref === p.ref).id),
      );
    if (needs.length && !gives.length)
      W(
        'no-supply-source',
        `Net ${name} powers ${needs.map(p => p.id).join(', ')} but has no supply, regulator, battery or connector`,
        needs.map(p => p.ref),
      );
  }
  // supply pins and inputs left floating
  const conn = new Set(nm.keys());
  for (const p of pins) {
    const def = defOf(p.ref);
    if (
      (p.role === 'power' || p.role === 'ground' || p.role === 'power-neg') &&
      !conn.has(p.id) &&
      ['logic', 'analog', 'timer', 'mcu', 'interface', 'adc', 'memory', 'rtc', 'driver', 'display-driver'].includes(
        def.cat,
      ) &&
      !pins.some(q => q.ref === p.ref && q.name === p.name && q.id !== p.id && conn.has(q.id))
    )
      E('supply-pin-open', `${p.id} (${p.name}) is a supply pin and is not connected`, [p.ref]);
    else if (
      p.role === 'in' &&
      !conn.has(p.id) &&
      ['logic', 'analog', 'timer', 'mcu', 'interface', 'driver', 'adc'].includes(def.cat) &&
      !/^(OE|nOE|G|n?G\d|EN\d*|nE|nCS|CS|CE|RESET|nRESET|MR|nMR|CLR|nCLR|SET|PRE|CLKINH|NC|IN[+-]\d?|\dIN[+-]|.*\d[A-Z]?)$/i.test(
        p.name,
      )
    )
      W('floating-input', `${p.id} (${p.name}) is an input and is not connected`, [p.ref]);
  }
  // LED across a supply with no resistor
  const isPlainLed = def => def?.cat === 'led' && def.pins.length === 2;
  // LEDs in a row share one resistor: follow the string away from `ref` until a resistor or a rail
  const stringHasResistor = (net, ref, seen = new Set([ref])) => {
    if (isSupply(net) || isMinus(net)) return false;
    const others = netPins.get(net).filter(p => p.ref !== ref);
    if (others.some(p => /^res-/.test(doc.parts.find(q => q.ref === p.ref).id))) return true;
    const [next] = others;
    if (others.length !== 1 || !isPlainLed(defOf(next.ref)) || seen.has(next.ref)) return false;
    const onward = nm.get(`${next.ref}.${next.id.endsWith('.1') ? 2 : 1}`);
    return !!onward && stringHasResistor(onward, next.ref, seen.add(next.ref));
  };
  for (const part of doc.parts) {
    const def = cat.get(part.id);
    if (!def || !(isPlainLed(def) && def.pins[0].name === 'A')) continue;
    const a = nm.get(part.ref + '.1'),
      k = nm.get(part.ref + '.2');
    if (!a || !k) continue;

    const touchesPart = (n, rx) =>
      netPins.get(n).some(p => rx.test(doc.parts.find(q => q.ref === p.ref).id) && p.ref !== part.ref);
    if (isSupply(a) && isMinus(k))
      W(
        'led-without-resistor',
        `${part.ref} sits directly across ${a} and ${k}; add a series resistor (about ${Math.ceil(((railVolts(a) || 5) - 2) / 0.01 / 10) * 10} Ω)`,
        [part.ref],
      );
    else if (
      !touchesPart(a, /^res-/) &&
      !touchesPart(k, /^res-/) &&
      !stringHasResistor(a, part.ref) &&
      !stringHasResistor(k, part.ref) &&
      !netPins.get(a).some(p => p.role === 'out' || p.role === 'io') &&
      !netPins
        .get(k)
        .some(
          p =>
            p.role === 'out' || p.role === 'io' || defOf(p.ref).cat === 'transistor' || defOf(p.ref).cat === 'mosfet',
        )
    )
      W('led-without-resistor', `${part.ref} has no resistor on either lead and is not driven from a limited output`, [
        part.ref,
      ]);
  }
  // polarised parts put across a supply the wrong way round
  const isPlus = n => isSupply(n) && !n.startsWith('-') && railVolts(n) !== 0;
  for (const part of doc.parts) {
    const def = cat.get(part.id);
    if (!def || def.pins.length !== 2 || part.id === 'photodiode-5mm') continue;
    const net = name => {
      const q = def.pins.find(z => z.name === name);
      return q && nm.get(part.ref + '.' + q.n);
    };
    if (isMinus(net('+')) && isPlus(net('-')))
      E(
        'reversed-polarity',
        `${part.ref} is in backwards: + is on ${net('+')} and - is on ${net('-')}; swap them before powering the board`,
        [part.ref],
      );
    else if (def.cat === 'led' && isMinus(net('A')) && isPlus(net('K')))
      W(
        'reversed-polarity',
        `${part.ref} is in backwards and will not light: anode on ${net('A')}, cathode on ${net('K')}`,
        [part.ref],
      );
    else if (def.cat === 'diode' && isPlus(net('A')) && isMinus(net('K')))
      E(
        'diode-across-supply',
        `${part.ref} conducts straight from ${net('A')} to ${net('K')} and shorts the supply; turn it round if it is there for protection`,
        [part.ref],
      );
  }
  // a resistor straight between two rails of known voltage burns V*V/R
  const RATED_W = { 'res-eighth': 0.125, 'res-quarter': 0.25, 'res-half': 0.5, 'res-1w': 1, 'res-2w': 2 };
  const rail = n =>
    !n ? null : isGround(n) ? 0 : railVolts(n) == null ? null : (n.startsWith('-') ? -1 : 1) * railVolts(n);
  for (const part of doc.parts) {
    const max = RATED_W[part.id],
      ohm = parseValue(part.value, null);
    if (!max || !ohm) continue;
    const a = rail(nm.get(part.ref + '.1')),
      b = rail(nm.get(part.ref + '.2'));
    if (a == null || b == null) continue;
    const w = (a - b) ** 2 / ohm;
    if (w > max)
      W(
        'resistor-overload',
        `${part.ref} (${part.value}) dissipates ${+w.toFixed(2)} W but is rated ${max} W; use a higher value or a bigger resistor`,
        [part.ref],
      );
  }
  // a capacitor whose value names a voltage rating ("100u 16V", "6V3") must survive the rails it sits across
  for (const part of doc.parts) {
    const r = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*V(\d*)(?![a-z])/i.exec(part.value || '');
    if (!r || !/^cap-/.test(part.id)) continue;
    const max = parseFloat(r[1].replace(',', '.') + (r[2] ? '.' + r[2] : ''));
    const a = rail(nm.get(part.ref + '.1')),
      b = rail(nm.get(part.ref + '.2'));
    if (a == null || b == null) continue;
    if (Math.abs(a - b) > max)
      E(
        'cap-overvoltage',
        `${part.ref} is rated ${max} V but sits across ${+Math.abs(a - b).toFixed(1)} V; use a higher voltage rating`,
        [part.ref],
      );
  }
  // a value with no number in it is not read, and Simulate quietly takes a usual one instead
  for (const part of doc.parts) {
    const usual = isResistor(part.id)
      ? '1 kΩ'
      : /^cap-(elec|tant)/.test(part.id)
        ? '10 µF'
        : /^cap-/.test(part.id)
          ? '100 nF'
          : null;
    if (usual && part.value && !/\d/.test(part.value))
      W('value-unreadable', `${part.ref} has the value "${part.value}", which has no number; Simulate takes ${usual}`, [
        part.ref,
      ]);
  }
  // both leads on one net: the part does nothing
  for (const part of doc.parts) {
    const def = cat.get(part.id);
    if (
      !def ||
      def.pins.length !== 2 ||
      !(/^(res-|cap-|ind-)/.test(part.id) || def.cat === 'led' || def.cat === 'diode')
    )
      continue;
    const n = nm.get(part.ref + '.1');
    if (n && n === nm.get(part.ref + '.2'))
      W('part-shorted', `Both leads of ${part.ref} are on ${n}, so it does nothing; move one lead to another net`, [
        part.ref,
      ]);
  }
  // decoupling: each IC with a supply pin wants a capacitor on the same rail, near it
  for (const part of doc.parts) {
    const id = supplyPin(part, cat),
      pw = id && pinHoles(part, cat).find(p => p.id === id);
    if (!pw) continue;
    const net = nm.get(pw.id);
    if (!net) continue;
    const caps = (netPins.get(net) || []).filter(p => /^cap-/.test(doc.parts.find(q => q.ref === p.ref).id));
    const near = caps.some(c => Math.hypot(c.x - pw.x, c.y - pw.y) <= REACH);
    if (!caps.length)
      W(
        'no-decoupling',
        `${part.ref} has no capacitor on ${net}; add 100 nF between ${net} and ground close to ${pw.id}`,
        [part.ref],
      );
    else if (!near)
      W('decoupling-far', `The capacitor on ${net} is more than 8 holes (20 mm) from ${pw.id}`, [part.ref]);
  }
  // coils switched by a transistor want a flyback diode
  const nets2 = ref => [1, 2].map(n => nm.get(ref + '.' + n));
  for (const part of doc.parts) {
    const def = cat.get(part.id);
    if (!def || !(def.cat === 'relay' || part.id === 'motor-dc')) continue;
    const coil = def.pins.filter(p => p.name === 'COIL'),
      ends = (coil.length ? coil : def.pins).map(p => nm.get(part.ref + '.' + p.n)).filter(Boolean);
    const switched = ends.some(n => netPins.get(n).some(p => ['transistor', 'mosfet'].includes(defOf(p.ref).cat)));
    const clamped = doc.parts.some(
      q => cat.get(q.id).cat === 'diode' && ends.length === 2 && nets2(q.ref).every(n => ends.includes(n)),
    );
    if (switched && !clamped)
      W(
        'no-flyback',
        `${part.ref} is switched by a transistor without a flyback diode; put one (1N4148 or 1N4007) across it, cathode to the supply side`,
        [part.ref],
      );
  }
  // a MOSFET gate with no resistor to anything can float and turn on by itself
  for (const part of doc.parts) {
    const def = cat.get(part.id);
    if (!def || def.cat !== 'mosfet') continue;
    const gate = def.pins.find(p => p.name === 'G');
    const net = gate && nm.get(part.ref + '.' + gate.n);
    if (!net) continue;
    const held =
      isFixed(net) ||
      netPins
        .get(net)
        .some(
          p =>
            /^res-/.test(doc.parts.find(q => q.ref === p.ref).id) &&
            isFixed(nm.get(p.ref + '.' + (p.pin === 1 ? 2 : 1))),
        );
    if (!held)
      W('floating-gate', `${part.ref} gate has no pull resistor; add about 100 kΩ from the gate to its source`, [
        part.ref,
      ]);
  }
  // two devices with one address answer at the same time
  const atAddress = new Map();
  for (const part of doc.parts) {
    const model = i2cModel(part.id);
    if (!model) continue;
    const netOf = pattern => {
      const pin = cat.get(part.id).pins.find(q => pattern.test(q.name));
      return pin && nm.get(`${part.ref}.${pin.n}`);
    };
    const bus = netOf(/^SD[AI]/);
    if (!bus) continue;
    const address = addressOn(model, netOf),
      place = `${bus} ${address}`;
    atAddress.set(place, [
      ...(atAddress.get(place) || []),
      { ref: part.ref, address, pin: model.address.pin || model.address.pins?.[0] },
    ]);
  }
  for (const same of atAddress.values()) {
    if (same.length < 2) continue;
    const refs = same.map(({ ref }) => ref),
      movable = same.find(({ pin }) => pin);
    W(
      'i2c-same-address',
      `${refs.join(' and ')} both answer at 0x${same[0].address.toString(16).toUpperCase()}${movable ? `; connect ${movable.pin.source.replace(/\W/g, '')} of ${movable.ref} to the supply or to ground, so its address changes` : ', and it cannot be changed with a pin'}`,
      refs,
    );
  }
  // I2C lines want pull-ups
  for (const [name, ps] of netPins) {
    if (!ps.some(p => /^(SDA|SCL)$/i.test(p.name) && busPin(defOf(p.ref), p.name)) || ps.length < 2) continue;
    const hasPull = ps.some(p => {
      const q = doc.parts.find(z => z.ref === p.ref);
      if (!/^res-/.test(q.id)) return false;
      const other = nm.get(p.ref + '.' + (p.pin === 1 ? 2 : 1));
      return other && (railVolts(other) != null || /^(VCC|VDD)$/i.test(other));
    });
    if (!hasPull)
      (W(
        'i2c-no-pullup',
        `Net ${name} carries I2C with no pull-up resistor; check whether your breakout board has one`,
        ps.map(p => p.ref),
      ),
        (out.at(-1).net = name));
  }
  // 5 V logic driving 3.3 V-only boards
  for (const ps of netPins.values()) {
    const idOf = p => doc.parts.find(q => q.ref === p.ref).id;
    const low = ps.filter(
      p =>
        LOW_V.test(idOf(p)) &&
        !(boardOf(idOf(p)) && standsVolts(boardOf(idOf(p)), p.name) > 5) &&
        (p.role === 'io' || p.role === 'in' || /^GP|^D\d|^IO|^P/.test(p.name)),
    );
    if (!low.length) continue;
    for (const o of ps.filter(p => p.role === 'out' || p.role === 'io')) {
      if (low.includes(o)) continue;
      // a module may give a lower voltage than its supply, and a character display whose RW is on ground only listens
      if (moduleOf(idOf(o))?.some(({ click }) => click?.on.volts <= 3.6)) continue;
      const rw = cat.get(idOf(o)).pins.find(q => q.name === 'RW');
      if (rw && isGround(nm.get(`${o.ref}.${rw.n}`))) continue;
      const pw = pinHoles(
        doc.parts.find(q => q.ref === o.ref),
        cat,
      ).find(z => z.role === 'power');
      const rail = pw && nm.get(pw.id),
        v = rail && (railVolts(rail) ?? (netPins.get(rail).some(q => /^(5V|VBUS)$/.test(q.name)) ? 5 : null));
      if (v && v > 3.6)
        W(
          'level-mismatch',
          `${o.id} is powered from ${v} V and drives ${low[0].id}, a 3.3 V pin; add a ${busPin(cat.get(idOf(o)), o.name) ? 'level shifter for I2C' : 'divider or level shifter'}`,
          [o.ref, low[0].ref],
        );
    }
  }
  return [...out, ...pinLimits(doc, cat, nm)];
}
