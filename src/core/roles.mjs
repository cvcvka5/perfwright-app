// Works out what is wired to each pin of a board, for the programs that are written from the wiring.
import { netMap } from './doc.mjs';
import { busPin } from './i2c.mjs';
import { isGround, isSupply, isResistor } from './names.mjs';

// the net on the other side of a resistor, for data wires that have one
function behindResistor(doc, nm, net) {
  for (const pin of doc.nets.find(n => n.name === net)?.pins || []) {
    const [ref, k] = pin.split('.');
    if (isResistor(doc.parts.find(p => p.ref === ref)?.id)) return nm.get(`${ref}.${3 - k}`);
  }
}
// what one board pin does: { kind, name, pin, note, low } where low means "on" is LOW
function roleOf(doc, cat, nm, board, { id: pinId, code, measures }) {
  const seen = new Set([board.ref]),
    near = [],
    look = (net, viaResistor) => {
      for (const id of doc.nets.find(n => n.name === net)?.pins || []) {
        const [ref, k] = id.split('.'),
          p = doc.parts.find(q => q.ref === ref);
        if (!p || seen.has(ref)) continue;
        const def = cat.get(p.id);
        if (isResistor(p.id)) {
          if (viaResistor) continue;
          seen.add(ref);
          const other = nm.get(ref + '.' + (k === '1' ? 2 : 1));
          if (other && !isGround(other) && !isSupply(other)) look(other, ref);
          continue;
        }
        near.push({ p, def, name: def.pins.find(q => q.n === +k).name, net, via: viaResistor });
      }
    };
  look(nm.get(pinId), null);
  const other = (x, leg) => nm.get(x.p.ref + '.' + x.def.pins.find(q => q.name === leg)?.n),
    make = (kind, x, name, more = {}) => ({
      kind,
      name: name + x.p.ref,
      pin: code,
      ref: x.p.ref,
      note: `${x.p.ref} ${x.def.name}${x.via ? ' through ' + x.via : ''}`,
      ...more,
    });
  for (const x of near) {
    const { p, def, name } = x,
      id = p.id;
    if (def.cat === 'led' && def.pins.length === 2) return make('led', x, 'led', { low: name === 'K' });
    // one colour of an RGB LED; the pins of a common anode one are named after their cathodes
    if (def.cat === 'led' && /^[RGB][AK]?$/.test(name)) return make('led', x, 'led', { low: name.endsWith('K') });
    const digit = /^(DIG|D)[1-4]$/.test(name);
    if (/^(sevenseg|[sc][ac]56)/.test(id) && (digit || /^([a-g]|DP)$/i.test(name))) {
      const anode = /^.a56|-ca$/.test(id);
      return make('led', x, 'led', { low: digit ? !anode : anode });
    }
    if (/^tact-/.test(id)) {
      const far = other(x, name[0] === 'A' ? 'B1' : 'A1') || other(x, name[0] === 'A' ? 'B2' : 'A2');
      return make('button', x, 'button', { low: !isSupply(far) });
    }
    if (/^(SW|SEL)$/.test(name)) return make('button', x, 'button', { low: true });
    if (/^(slide|toggle|ss-12)/.test(id)) return make('button', x, 'switch', { low: true });
    // a switch that closes to ground: DIP, tilt and reed
    if (/^(dipsw-|sw-520d|reed-switch)/.test(id)) return make('button', x, 'switch', { low: true });
    if (id === '74hc595' && { SER: 1, SRCLK: 1, RCLK: 1 }[name])
      return make('shift', x, { SER: 'data', SRCLK: 'clock', RCLK: 'latch' }[name], { leg: name });
    if (name === 'TRIG' && def.cat === 'sensor') return make('trig', x, 'trig');
    if (name === 'ECHO') return make('echo', x, 'echo');
    if (/^buzzer|^speaker|^piezo/.test(id)) return make(id === 'buzzer-active' ? 'out' : 'tone', x, 'buzzer');
    if (/servo/.test(id) && name === 'SIG') return make('servo', x, 'servo');
    const bus = busPin(def, name);
    if (bus) return make('i2c', x, bus.toLowerCase());
    if ((def.cat === 'transistor' && name === 'B') || (def.cat === 'mosfet' && name === 'G'))
      return make('out', x, 'drive');
    if (/^relay-module/.test(id) && name === 'IN') return make('out', x, 'relay');
    if (/^(dht|ds18b20)/.test(id)) return make('wire', x, 'pin', { type: id });
    if (
      measures &&
      (/^(pot|rv09|bourns-3296)/.test(id) ||
        /ldr|gl5528|thermistor|ntc/.test(id) ||
        /^(VRx|VRy|HORZ|VERT)$/.test(name) ||
        (def.cat === 'sensor' && /^(AO|A0|VOUT|OUT|SIG|S)$/.test(name)))
    )
      return make('analog', x, 'level', /^(VRx|VRy|HORZ|VERT)$/.test(name) ? { label: `${p.ref} ${name}` } : {});
    if (def.cat === 'sensor' && /^(OUT|DO|D0|SIG|S)$/.test(name)) return make('in', x, 'sensor');
  }
  return {
    kind: 'other',
    name: 'pin' + code,
    pin: code,
    note: near.map(x => `${x.p.ref}.${x.name}`).join(', ') || 'nothing yet',
    refs: near.map(x => x.p.ref),
  };
}

// board: a part with pins that a program can use. codeOf(pin name): { code, measures }, how the program writes the pin and whether
// it can measure there, or null for power and the like. Returns { nm, used, roles, all(kind), onBus, sonar, chips }.
export function rolesOf(doc, cat, board, codeOf) {
  const nm = netMap(doc),
    used = cat
      .get(board.id)
      .pins.filter(q => nm.has(board.ref + '.' + q.n) && codeOf(q.name))
      .map(q => ({ ...codeOf(q.name), id: board.ref + '.' + q.n })),
    roles = used.map(pin => roleOf(doc, cat, nm, board, pin)),
    all = kind => roles.filter(r => r.kind === kind),
    seen = new Set();
  for (const r of roles) {
    let n = r.name;
    for (let i = 2; seen.has(n); i++) n = r.name + '_' + i;
    r.name = n;
    seen.add(n);
  }
  // everything on a net with a bus pin of the board
  const onBus = new Set(
    used
      .filter((_, i) => roles[i].kind === 'i2c')
      .flatMap(({ id }) => doc.nets.find(net => net.pins.includes(id)).pins.map(pin => pin.split('.')[0])),
  );
  const sonar = all('trig')
    .map(trig => [trig, all('echo').find(echo => echo.ref === trig.ref)])
    .filter(([, echo]) => echo);
  const chips = [...new Set(all('shift').map(r => r.ref))]
    .map(ref => ['SER', 'SRCLK', 'RCLK'].map(leg => roles.find(r => r.ref === ref && r.leg === leg)))
    .filter(chip => chip.every(Boolean));
  return { nm, used, roles, all, onBus, sonar, chips };
}
// what is wired to the pins of a board with code: [{ code, note }], code as a program writes the pin
export const boardPins = (doc, cat, board) =>
  rolesOf(doc, cat, board, name => {
    const m = /^(?:GP|D)(\d+)$|^(A\d+)$/.exec(name);
    return m && { code: m[1] ?? m[2], measures: !!m[2] || /^GP2[678]$/.test(name) };
  }).roles.map(({ pin, note }) => ({ code: pin, note }));
// the pin of the board a pin of a part is wired to, straight or through a resistor
export const reach = (doc, cat, nm, used) => {
  const codeOn = new Map(used.map(({ id, code }) => [nm.get(id), code]));
  return (part, name) => {
    const net = nm.get(`${part.ref}.${cat.get(part.id).pins.find(q => q.name === name)?.n}`);
    return codeOn.get(net) ?? codeOn.get(behindResistor(doc, nm, net));
  };
};
export const programName = title =>
  title
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'board';
