// The build steps for a breadboard: push in the parts, plug in the jumpers, check. Nothing is soldered.
import { bandNames } from './art.mjs';
import { holeName } from './breadboard.mjs';
import { wireColour, wireKey } from './cutlist.mjs';
import { PITCH, partDef, pinHoles } from './doc.mjs';
import { isResistor, named } from './names.mjs';

// which way round a part goes, in words that need no iron
function howToSeat(def, holes) {
  const at = p => `${p.name} at ${holeName(p.x, p.y)}`;
  if (def.pins.length === 2 && def.pins.some(p => p.name === 'A' || p.name === '+')) return holes.map(at).join(', ');
  if (/^dip/.test(def.fp))
    return `The notch or dot marks the end with pin 1. The legs go across the middle gap; bend them straight first.`;
  if (def.pins.length === 3) return holes.map(at).join(', ');
  return '';
}

// caseSteps: what to do for the parts off the board, after the jumpers
export function breadGuide(doc, cat, caseSteps = []) {
  const steps = [];
  steps.push({
    phase: 'Prepare',
    key: 'prepare',
    side: 'parts',
    text: `Take a breadboard with ${doc.board.cols} columns. Holes are named as printed on it: rows a to j, columns 1 to ${doc.board.cols}, and the + and - rails along the edges. Leave the power off until the end.`,
    tip: 'Some long breadboards have their rails split in the middle. Check with a meter, and bridge the split with a jumper if yours does.',
  });
  // low parts first, so the tall ones do not get in the way
  const items = doc.parts
    .filter(p => !p.onCase && cat.get(p.id))
    .map(p => ({ p, def: partDef(p, cat) }))
    .sort((a, b) => a.def.g.h - b.def.g.h || a.p.ref.localeCompare(b.p.ref, undefined, { numeric: true }));
  for (const { p, def } of items) {
    const holes = pinHoles(p, cat),
      first = holes[0],
      last = holes.at(-1),
      bands = isResistor(def.id) && bandNames(p.value);
    steps.push({
      phase: 'Parts',
      ref: p.ref,
      key: `part:${p.ref}:${p.id}:${p.x},${p.y},${p.rot || 0}`,
      side: 'parts',
      text: `Push in ${p.ref} (${def.name}${p.value ? ', ' + p.value : ''}${bands ? ', bands ' + bands : ''}): pin 1${named(first)} at ${holeName(first.x, first.y)}${holes.length > 1 ? `, last pin${named(last)} at ${holeName(last.x, last.y)}` : ''}.`,
      tip: howToSeat(def, holes),
    });
  }
  for (const w of doc.routes.wires) {
    const colour = wireColour(doc, w.net, w).name,
      reach = Math.ceil(Math.hypot(w.a[0] - w.b[0], w.a[1] - w.b[1]) * PITCH);
    steps.push({
      phase: 'Jumper wires',
      key: wireKey(w),
      side: 'parts',
      cells: [w.a, w.b],
      text: `${w.net ? 'Net ' + w.net : 'Unconnected'}: plug a ${colour} jumper from ${holeName(...w.a)} to ${holeName(...w.b)} (they are ${reach} mm apart).`,
    });
  }
  steps.push(...caseSteps);
  for (const n of doc.nets)
    steps.push({
      phase: 'Test',
      key: `test:${n.name}:${n.pins.join()}`,
      side: 'parts',
      pins: n.pins,
      text: `Continuity: ${n.name} should beep between ${n.pins.join(', ')}. No beep to any other net.`,
    });
  const phases = [...new Set(steps.map(s => s.phase))];
  return { steps, phases, count: steps.length };
}
