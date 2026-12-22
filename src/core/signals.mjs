// What the pins of a running board say: every change of a line, and the I2C, SPI and serial traffic on them as bytes.
import { HZ } from './board.mjs';
import { netMap } from './doc.mjs';

const MOST_EDGES = 40000, // per line; an even number, because half of it is dropped at once
  MOST_TALKS = 3000,
  PAUSE = 1e-3; // seconds of silence after which SPI bytes belong to another message
const hex = byte => byte.toString(16).toUpperCase().padStart(2, '0');

// The SPI wires of a board: [{ clock, out, in, parts: [{ ref, select }] }], with the names of its pins. Shift registers count, since
// bytes reach them the same way. Pins are told by the names their parts print, except for parts that are on I2C.
export function spiWires(doc, cat, { ref, def, i2c }) {
  const netOf = netMap(doc),
    pinOn = new Map(def.pins.map(pin => [netOf.get(`${ref}.${pin.n}`), pin.name])),
    found = new Map();
  for (const part of doc.parts) {
    if (part.ref === ref || i2c.some(other => other.ref === part.ref) || !cat.get(part.id)) continue;
    const on = pattern => {
      const pin = cat.get(part.id).pins.find(({ name }) => pattern.test(name)),
        net = pin && netOf.get(`${part.ref}.${pin.n}`);
      return (net && pinOn.get(net)) || null;
    };
    const clock = on(/^(SRCLK|SCK|S?CLK)$/),
      out = on(/^(MOSI|DIN|SI|SDI|SER|D)$/),
      back = on(/^(MISO|DOUT|SO|SDO|DO)$/);
    if (!clock || !(out || back)) continue;
    const wires = found.get(clock) || { clock, out, in: back, parts: [] };
    wires.out ||= out;
    wires.in ||= back;
    wires.parts.push({ ref: part.ref, select: on(/^(n?CS|CSN|TFTCS|RCLK|LOAD|STR)$/) });
    found.set(clock, wires);
  }
  return [...found.values()];
}

// lines: [{ name, net, node }], node being the place of its voltage. board: what boards.mjs says about the levels.
// Each talk is { kind: 'i2c' | 'spi' | 'serial', from, to, ... }, oldest first.
export class Signals {
  constructor(lines, wires, { above, below }) {
    this.above = above;
    this.below = below;
    this.lines = lines.map(line => ({ ...line, first: null, level: 0, edges: [], spoken: false }));
    this.wires = wires.map(wire => ({ ...wire, bits: 0, sent: 0, got: 0, talk: null, last: -1 }));
    this.talks = [];
    this.waiting = [];
    this.now = 0;
  }
  line(name) {
    return this.lines.find(line => line.name === name);
  }
  turn(line, time) {
    line.level = 1 - line.level;
    line.edges.push(time);
    if (line.edges.length > MOST_EDGES) line.edges.splice(0, MOST_EDGES / 2);
  }
  // Called after every step of the simulator with all voltages. cycles: how far the board is, which is not quite HZ times `now`
  sample(now, volts, ground, cycles) {
    this.now = now;
    for (const talk of this.waiting) this.settle(talk, now - cycles / HZ);
    this.waiting.length = 0;
    const moved = [];
    for (const line of this.lines) {
      if (line.spoken) continue;
      const v = volts[line.node] - ground;
      if (line.first === null) line.first = line.level = v > this.above ? 1 : 0;
      else if (line.level ? v < this.below : v > this.above) {
        this.turn(line, now);
        moved.push(line.name);
      }
    }
    if (moved.length) for (const wire of this.wires) this.shift(wire, moved, now);
  }
  // one wire of SPI: a bit counts when the clock rises
  shift(wire, moved, now) {
    const level = name => (name ? this.line(name).level : 0),
      { parts } = wire;
    if (parts.some(({ select }) => select && moved.includes(select)) || now - wire.last > PAUSE) {
      wire.bits = 0;
      wire.talk = null;
    }
    if (!moved.includes(wire.clock) || !level(wire.clock)) return;
    if (!wire.bits) {
      wire.began = now;
      wire.sent = wire.got = 0;
    }
    wire.last = now;
    wire.sent = wire.sent * 2 + level(wire.out);
    wire.got = wire.got * 2 + level(wire.in);
    if (++wire.bits < 8) return;
    wire.bits = 0;
    const chosen = parts.filter(({ select }) => select && !level(select));
    wire.talk ||= this.add({
      kind: 'spi',
      from: wire.began,
      refs: (chosen.length ? chosen : parts).map(({ ref }) => ref),
      lines: [wire.out, wire.in],
      bytes: [],
    });
    wire.talk.to = now;
    wire.talk.bytes.push([wire.began, now, wire.out && wire.sent, wire.in && wire.got]);
  }
  add(talk) {
    this.talks.push(talk);
    if (this.talks.length > MOST_TALKS) this.talks.splice(0, MOST_TALKS / 2);
    return talk;
  }
  // Traffic the simulator hands over as bytes instead of moving the pins, as Board.heard gets it
  hear(talk) {
    this.waiting.push(talk);
  }
  settle({ at, cycles, ...talk }, start) {
    talk.from = start + at / HZ;
    talk.bit = cycles / HZ;
    talk.to = talk.from + lengthOf(talk) * talk.bit;
    for (const name of talk.lines) {
      let line = this.line(name);
      if (!line && talk.kind === 'serial') this.lines.push((line = { name, net: '', edges: [], first: 1, level: 1 }));
      if (!line) continue;
      line.spoken = true;
      line.first ??= line.level = 1;
      if (!line.level) this.turn(line, talk.from); // these lines rest high
    }
    this.add(talk);
  }
  // Everything there is to see is after this time
  get since() {
    return Math.max(0, ...this.lines.map(({ edges }) => (edges.length > MOST_EDGES / 2 ? edges[0] : 0)));
  }
  // The changes of a line between two times, those of bytes too when a bit is at least `finest` seconds long.
  // busy: the times where bits are too short to tell apart
  changes(line, from = 0, to = Infinity, finest = 0) {
    const edges = line.edges.slice(after(line.edges, from), after(line.edges, to)),
      busy = [];
    if (line.spoken)
      for (const talk of this.talks) {
        if (talk.kind === 'spi' || talk.to < from || talk.from > to || !talk.lines.includes(line.name)) continue;
        if (talk.bit < finest) busy.push([talk.from, talk.to]);
        else
          for (const [time, name] of bitsOf(talk))
            if (name === line.name && time > from && time <= to) edges.push(time);
      }
    return { edges, busy, level: this.levelAt(line, from) };
  }
  levelAt(line, time) {
    const turns = after(line.edges, time),
      base = (line.first ?? 0) ^ (turns & 1);
    if (!line.spoken) return base;
    const talk = this.talks.find(({ from, to, lines }) => from <= time && to >= time && lines.includes(line.name));
    return talk ? base ^ (bitsOf(talk).filter(([at, name]) => name === line.name && at <= time).length & 1) : base;
  }
  // How long the line is at its level around a time: { level, from, to }, null for an end more than `reach` seconds away
  pulse(line, time, reach) {
    const { edges, level } = this.changes(line, Math.max(0, time - reach), time + reach),
      next = after(edges, time);
    return { level: level ^ (next & 1), from: edges[next - 1] ?? null, to: edges[next] ?? null };
  }
  // The recording in the format of PulseView and GTKWave
  vcd() {
    const all = this.lines.flatMap((line, k) => {
      const { edges, level } = this.changes(line, this.since);
      return edges.map((time, i) => [time, k, level ^ (~i & 1)]);
    });
    all.sort((a, b) => a[0] - b[0]);
    const sign = k => String.fromCharCode(33 + k),
      out = ['$timescale 1 ns $end', '$scope module board $end'];
    this.lines.forEach(({ name, net }, k) =>
      out.push(
        `$var wire 1 ${sign(k)} ${[name, net]
          .filter(Boolean)
          .join('_')
          .replace(/[^\w+-]/g, '_')} $end`,
      ),
    );
    out.push('$upscope $end', '$enddefinitions $end', '#0');
    this.lines.forEach((line, k) => out.push(this.levelAt(line, this.since) + sign(k)));
    let last = 0;
    for (const [time, k, level] of all) {
      const at = Math.round((time - this.since) * 1e9);
      if (at > last) out.push('#' + (last = at));
      out.push(level + sign(k));
    }
    out.push('#' + Math.max(last + 1, Math.round((this.now - this.since) * 1e9)));
    return out.join('\n') + '\n';
  }
}
// the place of the first entry later than `time` in a sorted list
function after(list, time) {
  let low = 0,
    high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (list[middle] <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

// ---- traffic that came as bytes ----
// The parts of a message on a line, one after the other: { bits, text, wrong }. wrong: nothing answered
function framesOf(talk) {
  if (talk.kind === 'serial') return talk.out.map(byte => ({ byte, text: letter(byte) }));
  const { address, out, back } = talk,
    frames = [];
  if (out.length || !back?.length)
    frames.push({ start: true, byte: address << 1, text: `${hex(address)} write`, wrong: !back });
  if (back) {
    frames.push(...out.map(byte => ({ byte, text: hex(byte) })));
    if (back.length) frames.push({ start: true, byte: (address << 1) | 1, text: `${hex(address)} read` });
    frames.push(...back.map((byte, i) => ({ byte, text: hex(byte), last: i === back.length - 1 })));
  }
  return frames;
}
const letter = byte =>
  byte === 10 ? '\\n' : byte === 13 ? '\\r' : byte > 32 && byte < 127 ? String.fromCharCode(byte) : hex(byte);
// how many bits a message takes on the line, with its starts and its stop
const lengthOf = talk =>
  talk.kind === 'serial'
    ? talk.out.length * 10
    : framesOf(talk).reduce((sum, { start }) => sum + 9 + (start ? 1 : 0), 1);
// [[time, line name], ...]: when the lines change. They rest high before and after.
function bitsOf(talk) {
  const edges = [],
    { bit, lines } = talk,
    levels = { [lines[0]]: 1, [lines[1]]: 1 };
  let at = talk.from;
  const put = (name, level, share) => {
    if (levels[name] === level) return;
    levels[name] = level;
    edges.push([at + share * bit, name]);
  };
  if (talk.kind === 'serial') {
    for (const byte of talk.out)
      for (let k = 0; k < 10; k++, at += bit) put(lines[0], k === 0 ? 0 : k === 9 ? 1 : (byte >> (k - 1)) & 1, 0);
    return edges;
  }
  const [sda, scl] = lines;
  const clocked = level => {
    put(sda, level, 0.2);
    put(scl, 1, 0.4);
    put(scl, 0, 0.9);
    at += bit;
  };
  for (const { start, byte, wrong, last } of framesOf(talk)) {
    if (start) {
      put(sda, 1, 0.2);
      put(scl, 1, 0.4);
      put(sda, 0, 0.65);
      put(scl, 0, 0.9);
      at += bit;
    }
    for (let k = 7; k >= 0; k--) clocked((byte >> k) & 1);
    clocked(wrong || last ? 1 : 0); // whoever listens holds the line low for a ninth bit
  }
  put(sda, 0, 0.2);
  put(scl, 1, 0.4);
  put(sda, 1, 0.65);
  return edges;
}
// The bytes of a message as they lie on the lines: [{ line, from, to, text, wrong }]
export function bytesOf(talk) {
  if (talk.kind === 'spi')
    return talk.bytes.flatMap(([from, to, sent, got]) =>
      [sent, got].flatMap((byte, i) => (talk.lines[i] ? [{ line: talk.lines[i], from, to, text: hex(byte) }] : [])),
    );
  let at = talk.from;
  return framesOf(talk).map(({ start, text, wrong }) => {
    if (start) at += talk.bit;
    const from = at;
    at += talk.bit * (talk.kind === 'serial' ? 10 : 9);
    return { line: talk.lines[0], from, to: at, text, wrong };
  });
}
// A message in words, for the list
export function sayTalk(talk) {
  const row = bytes => bytes.slice(0, 8).map(hex).join(' ') + (bytes.length > 8 ? ` and ${bytes.length - 8} more` : '');
  if (talk.kind === 'serial')
    return `sends "${talk.out
      .map(byte => (byte === 32 ? ' ' : letter(byte)))
      .join('')
      .slice(0, 40)}"`;
  if (talk.kind === 'spi') {
    const [sent, got] = [2, 3].map(i => talk.bytes.map(byte => byte[i]));
    return [talk.lines[0] && `sends ${row(sent)}`, talk.lines[1] && `reads ${row(got)}`].filter(Boolean).join(', ');
  }
  const { out, back } = talk;
  if (!back) return 'nothing answers';
  return (
    [out.length && `writes ${row(out)}`, back.length && `reads ${row(back)}`].filter(Boolean).join(', ') ||
    'asks if it is there'
  );
}
export const nameTalk = ({ kind, address, refs, lines }) =>
  kind === 'serial'
    ? `Serial on ${lines[0]}`
    : kind === 'i2c'
      ? `I2C 0x${hex(address)}${refs.length ? ` (${refs.join(', ')})` : ''}`
      : `SPI ${refs.join(', ')}`;
