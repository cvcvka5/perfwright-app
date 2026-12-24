// What the pins of a board must not get or give: too many volts, or a load that draws too much.
import { boardOf, codePins, standsVolts } from './boards.mjs';
import { isGround, isResistor, ledVolts, nearestE12, fmtOhm, parseValue, railVolts } from './names.mjs';
import { moduleOf } from './modules.mjs';

const POT = /^(pot-|rv09-pot|bourns-3296w)/,
  BUTTON = /^tact-/,
  CHANGEOVER = /^(slide-spdt|toggle-spdt|ss-12d00)$/,
  RAIL_NAME = /^\+?\d+([.,]\d+)?V\d*$/i; // stricter than railVolts: only a net that is called after its voltage
const mA = amps => (amps * 1000).toFixed(0) + ' mA',
  sayV = volts => +volts.toFixed(1) + ' V';

// netOf: pin id to net name. Returns issues as erc does.
export function pinLimits(doc, cat, netOf) {
  const out = [],
    parts = doc.parts.filter(part => cat.get(part.id)),
    boards = parts.filter(part => boardOf(part.id)),
    onNet = new Map(doc.nets.map(net => [net.name, []])),
    supplied = new Map(); // nets on a supply pin of a board
  for (const part of parts)
    for (const { n, name } of cat.get(part.id).pins) onNet.get(netOf.get(`${part.ref}.${n}`))?.push({ part, name, n });
  for (const [net, pins] of onNet)
    for (const { part, name } of pins) {
      const volts = boardOf(part.id)?.rails[name];
      if (volts) supplied.set(net, volts);
    }
  const voltsOf = net =>
    isGround(net)
      ? 0
      : net[0] === '-'
        ? null
        : ((RAIL_NAME.test(net) ? railVolts(net) : null) ?? supplied.get(net) ?? null);
  const legs = part => cat.get(part.id).pins.map(({ n }) => netOf.get(`${part.ref}.${n}`)),
    legOf = (part, name) => netOf.get(`${part.ref}.${cat.get(part.id).pins.find(pin => pin.name === name)?.n}`);

  // ---- voltage ----
  // Resistors from a net to nets of known voltage: what they make of it when nothing else drives the net
  const divided = (net, own) => {
    let sum = 0,
      conductance = 0,
      top = null;
    const joins = (to, ohms, ref) => {
      const volts = to && to !== net ? voltsOf(to) : null;
      if (volts === null) return;
      sum += volts / ohms;
      conductance += 1 / ohms;
      if (volts > (top?.volts ?? 0)) top = { volts, net: to, ref };
    };
    for (const { part } of onNet.get(net)) {
      const [a, b, c] = legs(part);
      if (isResistor(part.id)) joins(a === net ? b : a, parseValue(part.value, 1000), part.ref);
      else if (POT.test(part.id) && b !== net) joins(a === net ? c : a, parseValue(part.value, 10000), part.ref);
    }
    for (const [volts, ohms] of own) {
      sum += volts / ohms;
      conductance += 1 / ohms;
    }
    return top && { ...top, volts: sum / conductance };
  };
  // the most a net can get, and through which part
  const most = (net, own) => {
    const found = [];
    const straight = (to, part, how) => {
      if (!to || to === net) return;
      const volts = voltsOf(to),
        soft = volts === null && divided(to, []);
      if (volts !== null) found.push({ volts, net: to, part, how, hard: true });
      else if (soft) found.push({ ...soft, part, how });
    };
    for (const { part, name } of onNet.get(net)) {
      const [a, b, c] = legs(part);
      if (BUTTON.test(part.id))
        straight(
          legOf(part, name[0] === 'A' ? 'B1' : 'A1') ?? legOf(part, name[0] === 'A' ? 'B2' : 'A2'),
          part,
          'press',
        );
      else if (CHANGEOVER.test(part.id) && b === net) for (const side of [a, c]) straight(side, part, 'throw');
      else if (POT.test(part.id) && b === net) for (const end of [a, c]) straight(end, part, 'turn');
    }
    const soft = divided(net, own);
    if (soft) found.push({ ...soft, part: parts.find(({ ref }) => ref === soft.ref), how: 'pull' });
    return found.sort((x, y) => y.volts - x.volts)[0];
  };
  const SAY = {
    press: ({ part, net }) => `${part.ref} connects it to ${net} when pressed`,
    throw: ({ part, net }) => `${part.ref} connects it to ${net}`,
    turn: ({ part, net }) => `${part.ref} gives it up to the voltage of ${net}`,
    pull: ({ part, net }) => `${part.ref} pulls it up to ${net}`,
  };
  for (const board of boards) {
    const about = boardOf(board.id);
    for (const { n, name } of codePins(cat.get(board.id), board.id).pins) {
      const net = netOf.get(`${board.ref}.${n}`);
      if (!net || !(about.io.test(name) || about.analog.includes(name))) continue;
      const stands = standsVolts(about, name),
        own = (about.ties || []).filter(([pin]) => pin === name).map(([, rail, ohms]) => [about.rails[rail], ohms]),
        direct = voltsOf(net),
        worst = direct === null ? most(net, own) : { volts: direct, net, hard: true };
      if (!worst || worst.volts <= stands) continue;
      const where = worst.how ? SAY[worst.how](worst) : `it is on the net ${net}`,
        safe = Object.entries(about.rails).find(([, volts]) => volts === about.high)[0];
      out.push({
        sev: worst.hard ? 'error' : 'warning',
        code: 'pin-overvoltage',
        msg: `${board.ref} ${name} can get ${sayV(worst.volts)}, but stands ${sayV(about.high)}: ${where}. Use ${safe} instead, or lower the voltage with two resistors`,
        refs: [board.ref, ...(worst.part ? [worst.part.ref] : [])],
      });
    }
  }

  // ---- current ----
  // What lies between a net and the next one, for parts that let current through.
  // way: 1 when it only flows onward, -1 when it only flows back. load: worth a warning when it draws too much
  const onward = (net, { part, name }) => {
    const def = cat.get(part.id),
      [a, b] = legs(part),
      other = a === net ? b : a,
      coil = /^(motor-dc|speaker-8r)$/.test(part.id) ? { 'motor-dc': 20, 'speaker-8r': 8 }[part.id] : 0;
    if (isResistor(part.id)) return { to: other, ohms: parseValue(part.value, 1000), drop: 0 };
    if (coil) return { to: other, ohms: coil, drop: 0, load: 'coil' };
    if (name === 'COIL') {
      const ends = def.pins.flatMap((pin, i) => (pin.name === 'COIL' ? [legs(part)[i]] : []));
      return { to: ends.find(end => end !== net), ohms: moduleOf(part.id)[0].relay.ohms, drop: 0, load: 'coil' };
    }
    if (def.cat === 'transistor' && name === 'B')
      return {
        to: legOf(part, 'E'),
        ohms: 0,
        drop: /darlington/i.test(def.desc) ? 1.4 : 0.7,
        load: 'base',
        last: true,
      };
    if (
      /^(led|opto)$/.test(def.cat) &&
      /^[AK]$/.test(name) &&
      legOf(part, 'A') !== undefined &&
      def.pins.filter(pin => /^[AK]$/.test(pin.name)).length === 2
    )
      return {
        to: legOf(part, name === 'A' ? 'K' : 'A'),
        ohms: 0,
        drop: def.cat === 'opto' ? 1.2 : ledVolts(`${part.value || ''} ${def.name}`),
        way: name === 'A' ? 1 : -1,
        load: 'led',
      };
    return null;
  };
  // every way from a pin to a fixed voltage, or to another pin of the board, that has a load in it
  const ways = (net, isPin, high) => {
    const found = [];
    const walk = (at, seen, path) => {
      for (const leg of onNet.get(at)) {
        const step = !seen.has(leg.part.ref) && onward(at, leg);
        if (!step?.to || step.to === at || (step.way && path.way && step.way !== path.way)) continue;
        const next = {
          ohms: path.ohms + step.ohms,
          drop: path.drop + step.drop,
          way: path.way || step.way,
          load: path.load || (step.load && { part: leg.part, kind: step.load }),
          first: path.first || leg.part.ref,
          limiter: path.limiter || (step.ohms && leg.part.ref),
        };
        const volts = voltsOf(step.to),
          end = volts !== null || (isPin(step.to) && next.load?.kind === 'led');
        if (end && next.load)
          for (const [flows, across] of [
            [1, high - (volts ?? 0)],
            [-1, volts ?? high],
          ])
            if (next.way !== -flows && across > next.drop) found.push({ ...next, flows, across: across - next.drop });
        if (volts === null && !end && !step.last) walk(step.to, new Set([...seen, leg.part.ref]), next);
      }
    };
    walk(net, new Set(), { ohms: 0, drop: 0 });
    return found;
  };
  for (const board of boards) {
    const about = boardOf(board.id),
      drawn = { 1: new Map(), '-1': new Map() };
    const pins = cat.get(board.id).pins.flatMap(({ n, name }) => {
      const net = netOf.get(`${board.ref}.${n}`);
      return net && about.io.test(name) && voltsOf(net) === null ? [{ name, net }] : [];
    });
    const isPin = net => pins.some(pin => pin.net === net);
    for (const { name, net } of pins) {
      const branches = new Map(); // the most each branch at the pin takes, in the direction that takes most
      for (const way of ways(net, isPin, about.high)) {
        const amps = way.across / (way.ohms + about.ohms),
          key = `${way.first} ${way.flows}`,
          shared = way.limiter || `${name} ${way.first}`;
        if (amps > (branches.get(key)?.amps ?? 0)) branches.set(key, { ...way, amps });
        drawn[way.flows].set(shared, Math.max(amps, drawn[way.flows].get(shared) ?? 0));
      }
      const total = flows =>
          [...branches.values()].filter(way => way.flows === flows).reduce((sum, { amps }) => sum + amps, 0),
        flows = total(1) >= total(-1) ? 1 : -1,
        amps = total(flows);
      if (amps * 1000 <= about.each) continue;
      const [worst] = [...branches.values()].filter(way => way.flows === flows).sort((a, b) => b.amps - a.amps),
        { part, kind } = worst.load,
        // enough for an LED, and well inside what the pin gives
        wanted = Math.min(0.01, about.each / 2000),
        ohms = fmtOhm(nearestE12(Math.max(worst.across / wanted - about.ohms, 47), true));
      const says =
        kind === 'coil'
          ? `would have to drive ${part.ref} by itself, about ${mA(amps)}. Switch it with a transistor or a driver chip`
          : worst.ohms
            ? `gives about ${mA(amps)} to ${part.ref}. Use larger resistors, about ${ohms} ohm for each`
            : `is wired to ${part.ref} without a resistor, which draws about ${mA(amps)}. Put ${kind === 'base' ? '1k' : ohms + ' ohm'} in between`;
      out.push({
        sev: 'warning',
        code: 'pin-overload',
        msg: `${board.ref} ${name} ${says}; one pin is good for ${about.each} mA`,
        refs: [board.ref, part.ref],
      });
    }
    for (const list of Object.values(drawn)) {
      const amps = [...list.values()].reduce((sum, x) => sum + x, 0);
      if (list.size < 2 || amps * 1000 <= about.all) continue;
      out.push({
        sev: 'warning',
        code: 'pins-overload',
        msg: `the pins of ${board.ref} give about ${mA(amps)} when everything on them is on at once; together they are good for ${about.all} mA. Use larger resistors, or switch some loads with transistors`,
        refs: [board.ref],
      });
    }
  }
  return out;
}
