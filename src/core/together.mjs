// Several boards on one circuit and one clock. Each keeps its own processor; the circuit moves on only as far as
// the board that is furthest behind, so no board sees a change before it has happened.
import { HZ } from './board.mjs';

// 20 us: a board can be this late in seeing what another one did
export const SLICE = 320;

// boards: Board instances sharing `sim`. Runs for `seconds` or until `deadline` (ms) or a board pauses.
export function runTogether(boards, sim, seconds, deadline = Infinity) {
  if (boards.length === 1) return boards[0].run(seconds, deadline);
  const now = () => Math.min(...boards.map(b => b.cycles)),
    start = now(),
    end = start + Math.round(seconds * HZ);
  let time = start,
    loops = 0;
  while (time < end && !boards.some(b => b.paused)) {
    let limit = Math.min(end, time + SLICE);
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
      if (b.changed) limit = Math.max(time, Math.min(limit, b.cycles));
    }
    const next = now();
    if (next > time) sim.step((next - time) / HZ);
    // a board that ran ahead shows its pins when the circuit gets there
    for (const b of boards) if (b.cycles <= next) b.settle();
    time = next;
    if (!(++loops & 15) && performance.now() > deadline) break;
  }
  return (time - start) / HZ;
}
