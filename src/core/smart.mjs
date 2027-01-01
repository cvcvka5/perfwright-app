// Snapping and auto-completion: drop a part and it arrives placed, powered and supported.
import {
  addPart,
  allPins,
  pinHoles,
  bodyRect,
  netMap,
  connect,
  withRoutes,
  removePart,
  newDoc,
  partMatches,
  overlap,
  hanging,
  keepManual,
} from './doc.mjs';
import { route } from './route.mjs';
import { artBox, roomRect } from './art.mjs';
import { stripRot } from './strip.mjs';
import { boardOf, codeName } from './boards.mjs';
import { hookupOf, isHookedUp, pinOn, worksOn3V3 } from './hookup.mjs';
import { busPin } from './i2c.mjs';
import { bodyMeetsScrew, canGrow, resized, underScrew } from './mounts.mjs';
import { breadFits, breadRot } from './breadboard.mjs';
import { isGround } from './names.mjs';

const inHole = (r, p) => p.x > r.x0 - 0.4 && p.x < r.x1 + 0.4 && p.y > r.y0 - 0.4 && p.y < r.y1 + 0.4;
export const fits = (doc, cat, part) => {
  const pins = pinHoles(part, cat),
    body = part.onCase ? null : bodyRect(part, cat); // a case part has pads, no body
  // some pins may hang past the edge, not all of them; a breadboard has no room for that
  const off = pins.filter(p => hanging(doc.board, p)).length;
  if (off && (off === pins.length || doc.board.bread)) return false;
  if ((body && bodyMeetsScrew(doc.board, body)) || pins.some(p => underScrew(doc.board, p.x, p.y))) return false;
  if (doc.board.bread && !breadFits(doc, cat, part)) return false;
  if (
    doc.board.strip &&
    doc.parts.some(
      o => o.ref !== part.ref && pinHoles(o, cat).some(q => pins.some(p => p.y === q.y && Math.abs(p.x - q.x) === 1)),
    )
  )
    return false; // no room for a cut
  const side = part.side === 'bottom' ? 'bottom' : 'top';
  return doc.parts.every(o => {
    if (o.ref === part.ref) return true;
    const holes = pinHoles(o, cat);
    // a hole takes one pin, whichever side the parts are on
    if (pins.some(p => holes.some(q => p.x === q.x && p.y === q.y))) return false;
    // bodies on opposite sides of the board pass each other; only the same side has to make room
    if ((o.side === 'bottom' ? 'bottom' : 'top') !== side) return true;
    return !(
      (body && !o.onCase && overlap(body, bodyRect(o, cat))) ||
      holes.some(q => body && inHole(body, q)) ||
      (!o.onCase && pins.some(p => inHole(bodyRect(o, cat), p)))
    );
  });
};
const kind = r =>
  !r
    ? ''
    : r.startsWith('power') && r !== 'power-neg'
      ? 'P'
      : r === 'ground' || r === 'power-neg'
        ? 'G'
        : r === 'out'
          ? 'O'
          : '';
// never two outputs, an output to a rail, or power to ground
const clash = (a, b) => {
  const k = kind(a) + kind(b);
  return ['OO', 'OP', 'PO', 'OG', 'GO', 'PG', 'GP'].includes(k);
};
// an unwired pin one hole from another is joined to it, unless that would fight or short the part.
// A wired pin is left alone: moving a part must not change the circuit.
export function links(doc, cat, part) {
  // neighbours along a strip are never placed that close, and on a breadboard the holes are not joined that way
  if (doc.board.strip || doc.board.bread) return [];
  const others = allPins({ parts: doc.parts.filter(p => p.ref !== part.ref) }, cat),
    out = [];
  const nets = netMap(doc),
    used = new Set(); // one lead per net, or a two-lead part ends up shorted
  for (const a of pinHoles(part, cat).filter(p => !nets.has(p.id)))
    for (const b of others) {
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) continue;
      const to = nets.get(b.id) || b.id;
      if (a.role === 'nc' || b.role === 'nc' || clash(a.role, b.role) || used.has(to)) continue;
      if (!out.some(l => l.a === a.id)) {
        out.push({ a: a.id, b: b.id, from: [a.x, a.y], to: [b.x, b.y] });
        used.add(to);
      }
    }
  return out;
}
// nearest free position to (x, y); within two holes, a position that touches another pin wins
// taken: holes that must stay free of pins, as "x,y". clear: keep out from under what other parts are drawn as.
export function snap(doc, cat, id, x, y, rot = 0, ref = '?', taken, clear, side = 'top') {
  let best = null,
    score = 1e9;
  for (let dy = -30; dy <= 30; dy++)
    for (let dx = -30; dx <= 30; dx++) {
      const dist = Math.hypot(dx, dy);
      if (dist - 2 >= score) continue;
      const part = { ref, id, x: x + dx, y: y + dy, rot, ...(side === 'bottom' ? { side } : {}) };
      if (!fits(doc, cat, part) || (taken && pinHoles(part, cat).some(p => taken.has(`${p.x},${p.y}`)))) continue;
      if (
        clear &&
        doc.parts.some(
          o =>
            o.ref !== ref &&
            (o.side === 'bottom' ? 'bottom' : 'top') === side &&
            overlap(roomRect(part, cat), roomRect(o, cat)),
        )
      )
        continue;
      if (pinHoles(part, cat).some(p => hanging(doc.board, p))) continue; // only a part that was aimed there hangs
      const b = bodyRect(part, cat),
        out = b.x0 < -0.51 || b.y0 < -0.51 || b.x1 > doc.board.cols - 0.49 || b.y1 > doc.board.rows - 0.49;
      // where it was put is taken as meant, over the edge or not; a search for another place keeps on the board
      const s = dist - (dist <= 2 && links(doc, cat, part).length ? 2.5 : 0) + (out ? 30 : 0); // overhang only when nothing else fits
      if (s < score) {
        score = s;
        best = part;
      }
    }
  return best;
}

// Where a part that was put at (x, y) by hand ends up: there, over the edge or not, unless that place is taken or a pin
// next to it would join up.
export function settle(doc, cat, id, x, y, rot = 0, ref = '?', join = true, side = 'top') {
  const near = snap(doc, cat, id, x, y, rot, ref, undefined, undefined, side);
  if (join && near && Math.hypot(near.x - x, near.y - y) <= 2 && links(doc, cat, near).length) return near;
  const there = { ref, id, x, y, rot, ...(side === 'bottom' ? { side } : {}) };
  return fits(doc, cat, there) ? there : near;
}

const onBoardWhole = (board, r) =>
  r.x0 >= -0.51 && r.y0 >= -0.51 && r.x1 <= board.cols - 0.49 && r.y1 <= board.rows - 0.49;
const is33 = (def, pin) => /3V3|3\.3/i.test(pin.name) || /3v3/i.test(def.id);
const DIGITAL = ['logic', 'ic', 'timer', 'memory', 'rtc', 'interface', 'adc', 'analog', 'driver', 'display-driver'];
const SIGNAL = /^(OUT|TRIG|ECHO|DATA|DOUT|DQ|SIG|S)$/i;

// Adds what the part needs to work. Returns { doc, added: [plain-language notes] }.
export function complete(doc, cat, ref) {
  let d = structuredClone(doc);
  const added = [];
  const part = d.parts.find(p => p.ref === ref),
    def = cat.get(part.id);
  const side = part.side === 'bottom' ? 'bottom' : 'top';
  const board = d.parts.find(p => cat.get(p.id).cat === 'board');
  const brain = board && (boardOf(board.id) || boardOf('arduino-nano')), // the other boards have the pin names of a Nano
    low = brain && brain.high < 5 && worksOn3V3(def);
  // the code and the board's facts may call a pin by another name than the one printed on it
  const called = q => codeName(board.id, q.name);
  const spare = q => q.role === 'io' && !brain.keep.test(called(q));
  const bpin = test => board && pinHoles(board, cat).find(p => test(p) && !netMap(d).has(p.id));
  const helper = (id, value, near) => {
    const at =
      pinHoles(
        d.parts.find(p => p.ref === ref),
        cat,
      )[near] || pinHoles(part, cat)[0];
    let spot = null;
    // clear of every drawing if the board has the room, else clear of the bodies
    for (const clear of [true, false])
      for (const rot of d.board.strip ? [1] : [0, 1])
        spot ||= snap(d, cat, id, at.x + (rot ? 2 : 0), at.y + 2, rot, '?', undefined, clear, side);
    if (!spot) return null;
    d = addPart(d, cat, id, spot.x, spot.y, spot.rot, value, side);
    const h = d.parts.at(-1);
    h.for = ref;
    return h.ref;
  };
  const supply = rail => {
    const n = d.nets.find(q => q.name === rail);
    // a board on the canvas is the supply; otherwise a two-pin header
    const b = board && pinHoles(board, cat);
    if (b) {
      // the 5 V pin goes by VBUS on a Pico and by VIN on the ESP32 DevKit V1
      const out =
        b.find(p => p.name === (rail === '3V3' ? '3V3' : '5V')) ||
        (rail === 'VCC' && b.find(p => p.name === 'VBUS' || (p.name === 'VIN' && boardOf(board.id)?.esp)));
      const gnd = b.find(p => p.role === 'ground' && !netMap(d).has(p.id));
      if (out && !netMap(d).has(out.id)) n ? n.pins.push(out.id) : d.nets.push({ name: rail, pins: [out.id] });
      const g = d.nets.find(q => q.name === 'GND');
      if (gnd && !g?.pins.some(p => p.startsWith(board.ref + '.')))
        g ? g.pins.push(gnd.id) : d.nets.push({ name: 'GND', pins: [gnd.id] });
    } else if (!d.parts.some(p => p.supply === rail)) {
      const turn = d.board.bread ? 0 : 1, // on a breadboard a header lies along the rows
        spot = snap(d, cat, 'hdr-1x2', 1, rail === '3V3' ? 4 : 1, turn);
      if (!spot) return;
      d = addPart(d, cat, 'hdr-1x2', spot.x, spot.y, turn);
      const j = d.parts.at(-1);
      j.supply = rail;
      for (const [name, pin] of [
        [rail, j.ref + '.1'],
        ['GND', j.ref + '.2'],
      ]) {
        const q = d.nets.find(x => x.name === name);
        q ? q.pins.push(pin) : d.nets.push({ name, pins: [pin] });
      }
      added.push(`${rail === '3V3' ? '3.3 V' : '5 V'} supply header ${j.ref}`);
    }
  };
  const join = (name, pin) => {
    const cur = netMap(d).get(pin);
    if (cur === name || (cur && !/^N\d+$/.test(cur))) return;
    const pins = cur ? d.nets.find(q => q.name === cur).pins : [pin];
    if (cur) d.nets = d.nets.filter(q => q.name !== cur);
    const n = d.nets.find(q => q.name === name);
    n ? n.pins.push(...pins) : d.nets.push({ name, pins: [...pins] });
  };

  if (def.cat === 'led' && def.pins.length === 2) {
    const r = helper('res-quarter', '330', 0);
    if (r) {
      const gpio = bpin(spare) || bpin(p => p.role === 'io' && !/^(D0|D1|GP0|GP1)$/.test(p.name));
      if (gpio) {
        d = connect(d, gpio.id, r + '.1');
        added.push(`${r} 330 Ω to ${gpio.name}`);
      } else {
        supply('VCC');
        join('VCC', r + '.1');
        added.push(`${r} 330 Ω to 5 V`);
      }
      d = connect(d, r + '.2', ref + '.1');
      supply('VCC');
      join('GND', ref + '.2');
    }
  } else if (
    def.cat !== 'board' &&
    (isHookedUp(part.id) ||
      !['passive', 'connector', 'regulator', 'power', 'transistor', 'mosfet', 'diode', 'switch'].includes(def.cat))
  ) {
    const pins = pinHoles(part, cat),
      { ties, pins: signals = {}, strict, through = {}, trim, down, out5V } = hookupOf(part.id);
    let rail = null;
    if (Object.values(ties || {}).includes('VCC') && !pins.some(p => p.role === 'power')) {
      rail = low ? '3V3' : 'VCC';
      supply(rail);
    } else if (ties && !pins.some(p => p.role === 'power')) supply('VCC'); // brings ground
    pins.forEach(p => {
      const tie = ties?.[p.name];
      if (p.role === 'power' && /^(VCC|VDD|VIN|AVCC|3V3|3\.3V|5V|\+5V|V\+)$/i.test(p.name)) {
        rail = low || is33(def, p) ? '3V3' : 'VCC';
        supply(rail);
        join(rail, p.id);
      } else if (p.role === 'ground' || (p.role === 'power-neg' && /^(V-|VEE|VSS)$/i.test(p.name)))
        join('GND', p.id); // single supply
      else if (tie) {
        if (tie === '3V3') supply(tie);
        else if (tie === 'VCC' && p.role === 'power') {
          rail = low ? '3V3' : 'VCC';
          supply(rail);
        }
        join(tie === 'VCC' && low ? '3V3' : tie, p.id);
      }
    });
    // a chip with a ground but no supply pin of its own still needs the ground to come from somewhere
    const ground = d.nets.find(n => n.name === 'GND');
    if (!rail && ground?.pins.every(x => x.startsWith(ref + '.'))) supply('VCC');
    if (pins.some(p => p.name === 'VS' || p.name === 'VCC2') && def.cat === 'driver')
      added.push('motor supply tied to 5 V: give larger motors their own supply');
    if (pins.some(p => p.name === 'VMOT')) added.push('VMOT is not wired: connect a motor supply of 8 V or more');
    if (rail || isHookedUp(part.id)) {
      if (rail && DIGITAL.includes(def.cat)) {
        const i = pins.findIndex(p => p.role === 'power');
        const c = helper('cap-disc', '100n', i);
        if (c) {
          join(rail, c + '.1');
          join('GND', c + '.2');
          added.push(`${c} 100 nF across the supply`);
        }
      }
      for (const [name, [id, value, net]] of Object.entries(through)) {
        const p = pins.find(x => x.name === name),
          r = p && helper(id, value, p.pin - 1);
        if (!r) continue;
        join(net === 'VCC' ? rail : net, r + '.1');
        d = connect(d, r + '.2', p.id);
        added.push(`${r} ${value} between ${name} and ${net}`);
      }
      const trimmed = pins.find(x => x.name === trim),
        trimmer = trimmed && helper('pot-trimmer-3296', '10k', trimmed.pin - 1);
      if (trimmer) {
        join(rail, trimmer + '.1');
        join('GND', trimmer + '.3');
        d = connect(d, trimmer + '.2', trimmed.id);
        added.push(`${trimmer} 10 kΩ trimmer for ${trim}`);
      }
      // the pins that are asked for by name stay free until their turn comes
      const named = new Set(brain ? Object.values(signals).map(to => pinOn(brain, [to].flat()[0])) : []);
      const tooHigh = out5V && brain?.high < 5;
      for (const [name, to] of Object.entries(board && (!strict || boardOf(board.id)) ? signals : {})) {
        const [wanted, ohms] = [to].flat(),
          mine = pinOn(brain, wanted),
          any = strict ? !mine && /^D/.test(wanted) : !/^A\d$/.test(wanted) || brain.analog.length,
          p = pins.find(x => x.name === name),
          q =
            bpin(x => x.name === mine || called(x) === mine) ||
            (any ? bpin(x => spare(x) && !named.has(called(x))) : null);
        if (p && q && !netMap(d).has(p.id) && tooHigh) {
          // 22k over 39k makes about 3.2 V of 5 V and barely loads a comparator's pull-up
          const [upper, lower] = ['22k', '39k'].map(value => helper('res-quarter', value, p.pin - 1));
          if (!upper || !lower) continue;
          d = connect(connect(connect(d, p.id, upper + '.1'), upper + '.2', q.id), q.id, lower + '.1');
          join('GND', lower + '.2');
          added.push(`${name} to ${q.name} through a divider of ${upper} 22 kΩ and ${lower} 39 kΩ`);
        } else if (p && q && !netMap(d).has(p.id)) {
          const r = ohms && helper('res-quarter', ohms, p.pin - 1);
          if (r) d = connect(connect(d, q.id, r + '.1'), r + '.2', p.id);
          else d = connect(d, q.id, p.id);
          added.push(`${name} to ${q.name}${r ? ` through ${r} ${ohms} Ω` : ''}`);
        }
      }
      const low = pins.find(x => x.name === down),
        under = low && brain && netMap(d).has(low.id) && helper('res-quarter', '10k', low.pin - 1);
      if (under) {
        join('GND', under + '.1');
        d = connect(d, under + '.2', low.id);
        added.push(`${under} 10 kΩ from ${down} to GND, so that it reads as a voltage`);
      }
      for (const p of pins) {
        const bus = busPin(def, p.name);
        if (bus && !netMap(d).has(p.id)) {
          if (!d.nets.some(n => n.name === bus)) {
            const r = helper('res-quarter', '4.7k', p.pin - 1);
            if (r) {
              join(bus, r + '.1');
              // on a board with 3.3 V signals the bus must not be pulled to 5 V
              const up = brain && brain.high < 5 ? '3V3' : rail;
              supply(up);
              join(up, r + '.2');
              added.push(`${r} 4.7 kΩ pull-up on ${bus}`);
            }
          }
          join(bus, p.id);
          const m = board && boardOf(board.id)?.bus[bus],
            q = m && bpin(x => called(x) === m);
          if (q) join(bus, q.id);
        } else if (def.cat === 'sensor' && SIGNAL.test(p.name)) {
          const q = bpin(spare),
            // the echo comes at 5 V, too much for a 3.3 V pin
            halves =
              q &&
              p.name === 'ECHO' &&
              brain.high < 5 &&
              ['1k', '2k'].map(ohms => helper('res-quarter', ohms, p.pin - 1));
          if (halves && halves.every(Boolean)) {
            const [upper, lower] = halves;
            d = connect(connect(connect(d, p.id, upper + '.1'), upper + '.2', q.id), q.id, lower + '.1');
            join('GND', lower + '.2');
            added.push(
              `${p.name} to ${q.name} through a divider of ${upper} 1 kΩ and ${lower} 2 kΩ, which makes 3.3 V of its 5 V`,
            );
          } else if (q) {
            d = connect(d, q.id, p.id);
            added.push(`${p.name} to ${q.name}`);
          }
        }
      }
    }
  }
  d.nets = d.nets.filter(n => n.pins.length > 1);
  return { doc: d, added };
}

export const FIXABLE = ['no-decoupling', 'decoupling-far', 'i2c-no-pullup', 'floating-gate'];
// Adds the part a warning asks for, beside the pin. Returns { doc, note } or null when it cannot.
export function applyFix(doc, cat, issue) {
  const d = structuredClone(doc),
    nm = netMap(d),
    ref = issue.refs[0],
    part = d.parts.find(p => p.ref === ref);
  if (!part) return null;
  const side = part.side === 'bottom' ? 'bottom' : 'top';
  const pins = pinHoles(part, cat),
    pin = name => pins.find(p => p.name === name);
  const gnd = d.nets.find(n => isGround(n.name))?.name || 'GND';
  const add = (id, value, at, a, b) => {
    let spot = null;
    for (const clear of [true, false])
      for (const rot of d.board.strip ? [1] : [0, 1])
        spot ||= snap(d, cat, id, at.x + 2, at.y + rot * 2, rot, '?', undefined, clear, side);
    if (!spot || Math.hypot(spot.x - at.x, spot.y - at.y) > 7) return null;
    const next = addPart(d, cat, id, spot.x, spot.y, spot.rot, value, side),
      h = next.parts.at(-1);
    h.for = ref;
    for (const [net, leg] of [
      [a, '.1'],
      [b, '.2'],
    ]) {
      const n = next.nets.find(q => q.name === net);
      n ? n.pins.push(h.ref + leg) : next.nets.push({ name: net, pins: [h.ref + leg] });
    }
    return { doc: next, note: `added ${h.ref} ${value}` };
  };
  if (/decoupling/.test(issue.code)) {
    const p = pins.find(x => x.role === 'power');
    return p && nm.get(p.id) ? add('cap-disc', '100n', p, nm.get(p.id), gnd) : null;
  }
  if (issue.code === 'floating-gate') {
    const g = pin('G'),
      s = pin('S');
    return g && s && nm.get(g.id) && nm.get(s.id) ? add('res-quarter', '100k', g, nm.get(g.id), nm.get(s.id)) : null;
  }
  const rail = d.nets.find(n => /^(3V3|3\.3V)$/i.test(n.name)) || d.nets.find(n => /^(VCC|VDD|5V|\+5V)$/i.test(n.name));
  const at = allPins(d, cat).find(p => nm.get(p.id) === issue.net);
  return issue.code === 'i2c-no-pullup' && rail && at ? add('res-quarter', '4.7k', at, issue.net, rail.name) : null;
}

// remove a part together with the parts that were added for it
export function removeWithHelpers(doc, ref) {
  const gone = [ref, ...doc.parts.filter(p => p.for === ref).map(p => p.ref)];
  const d = gone.reduce(removePart, doc);
  const on = (pin, refs) => refs.includes(pin.split('.')[0]);
  // Supply headers Auto added go too, once they feed none of the parts that are left
  const supplies = new Set(d.parts.filter(p => p.supply).map(p => p.ref)),
    feeds = j => d.nets.some(n => n.pins.includes(j.ref + '.1') && n.pins.some(p => !supplies.has(p.split('.')[0]))),
    touched = j => doc.nets.some(n => n.pins.some(p => on(p, [j.ref])) && n.pins.some(p => on(p, gone))),
    idle = d.parts.filter(j => j.supply && touched(j) && !feeds(j));
  // ground comes through a header too, so one stays while something still needs it
  const grounded = d.nets.some(n => isGround(n.name) && n.pins.some(p => !supplies.has(p.split('.')[0])));
  if (grounded && idle.length === supplies.size) idle.shift();
  return idle.reduce((x, j) => removePart(x, j.ref), d);
}

export function rewire(doc, cat, profile) {
  const r = route(doc, cat, { profile });
  return { doc: withRoutes(doc, r.routes), failed: r.failed };
}

// The copper after parts have moved from where they were in `before`. Ends of hand-laid wires go along with
// their pins. A board that was routed, or with Auto on, is routed again in the chosen style; the router takes
// jumpers where bridges cannot get through.
export function follow(before, after, cat, { auto, profile } = {}) {
  const moved = new Map(), // old hole -> new hole, or null when the pin is gone
    was = new Map(before.parts.map(p => [p.ref, p]));
  for (const p of after.parts) {
    const o = was.get(p.ref);
    if (
      !o ||
      (o.x === p.x && o.y === p.y && (o.rot || 0) === (p.rot || 0) && (o.side === 'bottom') === (p.side === 'bottom'))
    )
      continue;
    const now = new Map(pinHoles(p, cat).map(h => [h.id, [h.x, h.y]]));
    for (const h of pinHoles(o, cat)) moved.set(h.x + ',' + h.y, now.get(h.id) || null);
  }
  const at = q => moved.get(String(q)) || q,
    again = auto || [before.routes.traces, before.routes.wires].some(list => list.some(c => !c.manual)),
    hand = keepManual(after.routes);
  const d = {
    ...after,
    routes: {
      ...hand,
      wires: hand.wires.map(w => ({ ...w, a: at(w.a), b: at(w.b) })),
      // a bridge drawn by hand cannot stretch; where one of its pins left, the router has to lay it again
      traces: again ? hand.traces.filter(t => !t.cells.some(q => moved.has(String(q)))) : hand.traces,
    },
  };
  return again ? rewire(d, cat, profile).doc : d;
}

// drop, enlarging the board in steps when the part does not fit
export function dropGrow(doc, cat, id, x, y, rot = 0, opts = {}) {
  let d = doc,
    r = drop(d, cat, id, x, y, rot, opts);
  // with Auto on the board grows to take the whole part; with it off the part hangs over the edge as it was put
  while ((r.error || r.hung) && canGrow(d.board)) {
    d = { ...d, board: resized(d.board, Math.min(120, d.board.cols + 10), Math.min(80, d.board.rows + 6)) };
    r = drop(d, cat, id, x, y, rot, opts);
  }
  if (!r.error && d !== doc) r.added.unshift(`board enlarged to ${d.board.cols} x ${d.board.rows}`);
  return r;
}

// the whole drop: snap, place, connect touching pins, complete, route
export function drop(
  doc,
  cat,
  id,
  x,
  y,
  rot = 0,
  { auto = true, value, profile, aimed, join = true, side = 'top' } = {},
) {
  if (doc.board.bread) side = 'top'; // a breadboard has no solder side
  if (doc.board.strip) rot = stripRot(cat.get(id), rot);
  if (doc.board.bread) rot = breadRot(cat.get(id), rot);
  // keep out from under what other parts are drawn as, unless that would send this one far away
  const there = aimed && settle(doc, cat, id, x, y, rot, '?', join, side),
    clear = snap(doc, cat, id, x, y, rot, '?', undefined, true, side),
    spot =
      there && there.x === x && there.y === y
        ? there
        : clear && Math.hypot(clear.x - x, clear.y - y) <= 14 && onBoardWhole(doc.board, bodyRect(clear, cat))
          ? clear
          : snap(doc, cat, id, x, y, rot, '?', undefined, undefined, side);
  if (!spot) return { error: 'No free space for this part. Enlarge the board.' };
  let d = addPart(doc, cat, id, spot.x, spot.y, rot, value, side);
  const ref = d.parts.at(-1).ref,
    added = [];
  const own = pinHoles(d.parts.at(-1), cat),
    hung = own.some(p => hanging(d.board, p));
  if (hung) added.push(`${ref} hangs past the board edge`);
  if (d.board.strip && own.some(a => own.some(b => a.y === b.y && b.x - a.x === 1)))
    added.push(`${ref} has pins side by side on one strip: Route marks where to cut between them with a knife`);
  for (const l of join ? links(d, cat, d.parts.at(-1)) : []) {
    d = connect(d, l.a.replace('?', ref), l.b);
    added.push(`${l.a.replace('?', ref)} joined to ${l.b}`);
  }
  if (!auto) return { doc: d, ref, added, failed: [], hung };
  const c = complete(d, cat, ref),
    w = rewire(c.doc, cat, profile);
  return { doc: w.doc, ref, added: [...added, ...c.added], failed: w.failed, hung };
}

// "<part> with an Arduino (or Pico)": place the board, then drop the part beside it so it is wired like any drop.
const FILLER =
  /^(a|an|the|with|on|and|to|my|using|use|read|connect(ed)?|hook(ed)?|up|arduino|nano|raspberry|rpi|pi|pico|esp32|esp32-?[sch]\d|[sch]\d|xiao|sensor|module|board|circuit)$/;
const PI = '\\b(?:raspberry ?pi|raspberry|rpi|pi) ?';
const ESP = '\\besp ?32[- ]?';
export const BOARD_WORDS = [
  ['\\bxiao (esp32[- ]?)?s3', 'seeed-xiao-esp32s3'],
  ['\\bxiao (esp32[- ]?)?c6', 'seeed-xiao-esp32c6'],
  ['\\bxiao( esp32)?([- ]?c3)?', 'seeed-xiao-esp32c3'],
  [ESP + 's3', 'esp32-s3-devkitc-1'],
  [ESP + 's2', 'esp32-s2-devkitm-1'],
  [ESP + 'c3', 'esp32-c3-devkitm-1'],
  [ESP + 'c6', 'esp32-c6-devkitc-1'],
  [ESP + 'h2', 'esp32-h2-devkitm-1'],
  ['\\besp ?32', 'esp32-devkitc'],
  ['\\bpico ?2 ?w', 'rpi-pico-2-w'],
  ['\\bpico ?2', 'rpi-pico-2'],
  ['\\bpico ?w', 'rpi-pico-w'],
  ['\\bpico', 'rpi-pico'],
  [PI + 'zero ?2( ?w)?', 'rpi-zero-2-w'],
  [PI + 'zero ?w', 'rpi-zero-w'],
  [PI + 'zero', 'rpi-zero'],
  [PI + '500', 'rpi-500'],
  [PI + '400', 'rpi-400'],
  [PI + '4( ?b)?', 'rpi-4-b'],
  [PI + '3( ?b)?', 'rpi-3-b'],
  [PI + '2( ?b)?', 'rpi-2-b'],
  [PI + '(5)?', 'rpi-5'],
  ['\\b(arduino|nano)', 'arduino-nano'],
].map(([word, id]) => [new RegExp(word.trimEnd() + '\\b'), id]);
export function withBoard(text, cat) {
  const t = text.toLowerCase(),
    [, boardId, said] = BOARD_WORDS.map(([test, id]) => [0, id, test.exec(t)?.[0]]).find(([, , found]) => found) || [];
  const words = t
    .replace(said, ' ')
    .split(/[^a-z0-9.+-]+/)
    .filter(w => w && !FILLER.test(w));
  if (!boardId || !words.length || /traffic/.test(t)) return null;
  const query = words.join(' '),
    starts = p => p.id.startsWith(words[0]) || p.name.toLowerCase().startsWith(words[0]);
  // a name written out in full beats the words in it: "DIP switch 4" also has all the words of the 2 way one, among its pins
  const full = p => (t.includes(p.name.toLowerCase()) ? p.name.length : 0);
  const def = cat.parts
    .filter(p => p.cat !== 'board' && partMatches(p, query))
    .sort(
      (a, b) =>
        full(b) - full(a) ||
        starts(b) - starts(a) ||
        (b.id === 'led-5mm') - (a.id === 'led-5mm') ||
        a.id.length - b.id.length,
    )[0]; // 5 mm is the everyday LED
  if (!def) return null;
  // room for the whole drawing: some modules reach far above or left of their pins
  const art = artBox(def),
    // and for a board whose antenna or USB socket reaches past its first pins
    up = artBox(cat.get(boardId)),
    base = addPart(newDoc(44, 30), cat, boardId, Math.max(2, Math.ceil(-up.x0)), Math.max(2, Math.ceil(-up.y0))),
    r = dropGrow(base, cat, def.id, 16 - Math.min(0, Math.floor(art.x0)), 1 - Math.min(0, Math.floor(art.y0)));
  if (r.error) return null;
  const nm = netMap(r.doc),
    open = def.pins.filter(p => p.role !== 'nc' && !nm.has(r.ref + '.' + p.n)).map(p => p.name);
  const board = cat.get(boardId).name;
  return {
    ok: true,
    kind: `${def.name} with ${board}`,
    doc: r.doc,
    notes: [
      `Used ${def.name}. If yours is different, pick it from the library instead.`,
      r.added.length ? `Added: ${r.added.join(', ')}.` : 'Nothing could be wired automatically.',
      ...(open.length ? [`Left for you to wire: ${open.join(', ')}.`] : []),
    ],
  };
}
