// Body sizes from mechanical drawings (src/catalog/sizes.json) put onto the generated and imported parts alike.
// An entry gives millimetres: w across, d along, h tall; dx and dy move the body's middle from the middle of the pins.
// A side the entry leaves out keeps the size the footprint gave it.
// An entry with "unverified" changes nothing: it lists the parts no drawing was found for, and why.
import { PITCH } from '../src/core/doc.mjs';

// Sockets and adapters share a chip's footprint but are not the chip: sockets have to stack end to end.
const NOT_CHIPS = new Set(['connector', 'adapter', 'switch']);
const round = v => Math.round(v * 1000) / 1000;

export function applySizes(parts, sizes) {
  const errors = [];
  for (const s of sizes) {
    if (s.unverified) continue;
    const hit = parts.filter(
      p => (s.ids ? s.ids.includes(p.id) : s.fps.includes(p.fp)) && !(s.chips && NOT_CHIPS.has(p.cat)),
    );
    if (!hit.length || (s.ids && hit.length !== s.ids.length)) errors.push(`sizes.json: ${s.ids || s.fps} not found`);
    for (const p of hit) {
      const body = { ...p.g.body };
      for (const [axis, start, side, size, off] of [
        [0, 'x', 'w', s.w, s.dx],
        [1, 'y', 'h', s.d, s.dy],
      ]) {
        if (!size) continue;
        const at = p.g.pins.map(q => q[axis]);
        const middle = (Math.min(...at) + Math.max(...at)) / 2 + (off || 0) / PITCH;
        body[start] = round(middle - size / PITCH / 2);
        body[side] = round(size / PITCH);
      }
      p.g = { ...p.g, body, h: s.h || p.g.h };
    }
  }
  return errors;
}
