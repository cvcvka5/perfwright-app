// Several boards on one circuit and one clock. Each keeps its own processor; the circuit moves on only as far as
// the board that is furthest behind, so no board sees a change before it has happened.
import { HZ } from './board.mjs';

// While pins are changing, the boards meet every 20 us. In quiet stretches they take longer turns, up to 0.1 ms,
// which is what one board alone does. So a board can be at most 0.1 ms late in seeing what another one did.
export const FINE = 320,
  COARSE = 1600;
// the most a board can run past the end of its turn
const STATEMENT = 200;

// The serial port of a board that sends on D1 and listens on D0 (Arduino Uno, Nano, Pro Mini and bare ATmega328P).
const nodeOf = (board, name) => board.wiring.pins.find(p => p.used !== false && p.name === name)?.node;
const rate = board => board.baud ?? board.usart?.baudRate;

// Wires TX to RX wherever the design does: what one board prints arrives at the other, at the speed of the line.
export function linkSerial(boards) {
  for (const from of boards) {
    const tx = nodeOf(from, 'D1'),
      to = tx === undefined ? [] : boards.filter(other => other !== from && nodeOf(other, 'D0') === tx);
    if (!to.length) continue;
    const usb = from.onSerial;
    let free = 0;
    const carry = byte => {
      free = Math.max(free, from.cycles) + Math.round((10 * HZ) / (rate(from) || 9600));
      for (const other of to) {
        // at the wrong speed the listener makes no sense of it
        const heard = rate(other) && rate(from) && Math.abs(rate(other) / rate(from) - 1) > 0.05 ? 0xff : byte;
        other.coming.push([free, heard]);
      }
    };
    if (from.usart) {
      const before = from.usart.onByteTransmit;
      from.usart.onByteTransmit = byte => (before(byte), carry(byte));
    } else from.onSerial = byte => (usb(byte), carry(byte));
  }
}

// Boards whose SDA pins are wired together and whose SCL pins are too can talk over I2C.
export function linkI2c(boards) {
  const same = (a, b) => a.bus?.sda !== undefined && a.bus.sda === b.bus?.sda && a.bus.scl === b.bus.scl;
  for (const board of boards) board.peers = boards.filter(other => other !== board && same(board, other));
}

// boards: Board instances sharing `sim`. Runs for `seconds` or until `deadline` (ms) or a board pauses.
export function runTogether(boards, sim, seconds, deadline = Infinity) {
  if (boards.length === 1) return boards[0].run(seconds, deadline);
  const now = () => Math.min(...boards.map(b => b.cycles)),
    start = now(),
    end = start + Math.round(seconds * HZ);
  let time = start,
    loops = 0,
    slice = FINE;
  // boards with no wire between them have nothing to tell each other
  const seen = new Set();
  const linked = boards.some(b => b.wiring.pins.some(p => p.used !== false && (seen.has(p.node) || !seen.add(p.node))));
  if (!linked) slice = COARSE;
  while (time < end && !boards.some(b => b.paused)) {
    let limit = Math.min(end, time + slice),
      changed = false;
    for (const b of boards) if (b.cycles < limit) limit = b.due(b.cycles, limit);
    // furthest behind first; when one changes a pin, the others stop there too
    for (const b of [...boards].sort((a, c) => a.cycles - c.cycles)) {
      if (b.cycles > limit) continue;
      b.changed = false;
      try {
        b.exec(limit);
      } catch (e) {
        e.board = b; // so the person is told whose program stopped
        throw e;
      }
      changed ||= b.changed;
      if (b.changed) limit = Math.max(time, Math.min(limit, b.cycles));
    }
    const next = now();
    if (next > time) sim.step((next - time) / HZ);
    // A board that ran ahead shows its pins when the circuit gets there. One statement past counts as there: a board
    // that always ends a few cycles ahead would otherwise never read its inputs.
    for (const b of boards) if (b.cycles <= next + STATEMENT) b.settle();
    time = next;
    if (linked) slice = changed ? FINE : Math.min(COARSE, slice * 2);
    if (!(++loops & 15) && performance.now() > deadline) break;
  }
  return (time - start) / HZ;
}
