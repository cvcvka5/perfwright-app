// The soldering order: low parts first, then bridges and wires.
import { wirePaths } from './wirepath.mjs';
import { bandNames } from './art.mjs';
import { holeName } from './breadboard.mjs';
import { breadGuide } from './breadguide.mjs';
import { BARE_ENDS, bareEnds, cutOf, leadList, wireKey } from './cutlist.mjs';
import { boardSize } from './dims.mjs';
import { allPins, partDef, pinHoles } from './doc.mjs';
import { MOUNT, mountPlan } from './mounts.mjs';
import { isResistor } from './names.mjs';
import { materials, needsBareWire, solderTip } from './soldering.mjs';

const PHASE = def =>
  def.g.h <= 3.5
    ? [1, 'Low parts']
    : /^dip|sip/.test(def.fp) && def.g.h < 6
      ? [2, 'ICs and sockets']
      : def.g.h <= 12
        ? [3, 'Medium parts']
        : [4, 'Tall parts'];
const STAND = ' Stand it on end: the body sits over pin 1, and the other lead bends over and down into the next hole.';
const bandText = (def, value) => {
  const b = isResistor(def.id) && bandNames(value);
  return b ? ', bands ' + b : '';
};
// A bridge as its straight lines: only where it starts, turns and ends matters at the bench.
export function bridgeLine(cells) {
  const way = (i, k) => Math.sign(cells[i + 1][k] - cells[i][k]),
    stops = cells.filter(
      (_, i) => !i || i === cells.length - 1 || way(i - 1, 0) !== way(i, 0) || way(i - 1, 1) !== way(i, 1),
    ),
    at = c => `(${c.join(',')})`;
  if (stops.length > 2) return `in ${stops.length - 1} straight lines: ${stops.map(at).join(' → ')}`;
  return `${cells.length > 2 ? 'in a straight line ' : ''}from ${at(stops[0])} to ${at(stops.at(-1))}`;
}

export function guide(doc, cat) {
  if (doc.board.bread) return breadGuide(doc, cat, caseSteps(doc, cat));
  const steps = [];
  steps.push({
    phase: 'Prepare',
    key: 'prepare',
    side: 'parts',
    text: `Take a ${doc.board.cols} x ${doc.board.rows} hole ${doc.board.strip ? 'stripboard with the strips running left to right' : 'perfboard'} (${boardSize(doc.board)[0].toFixed(0)} x ${boardSize(doc.board)[1].toFixed(0)} mm). Hole (0,0) is the top-left corner seen from the component side. The numbers along the edges of the board count the holes this way.`,
    tip: materials(doc, cat),
  });
  const { mounts, distances } = mountPlan(doc.board);
  if (mounts.length)
    steps.push({
      phase: 'Mounting holes',
      key: 'mounts:' + mounts.join(';'),
      side: 'parts',
      holes: mounts,
      text: `Drill ${mounts.length} hole${mounts.length > 1 ? 's' : ''} of ${MOUNT.drill} mm for ${MOUNT.screw} screws at ${mounts.map(at => `(${at})`).join(', ')}, before anything is soldered. ${distances} ${doc.board.strip ? 'Put a plastic washer or spacer on the copper side, because a metal one joins the strips.' : 'Keep metal spacers off the solder joints beside them.'}`.replace(
        '  ',
        ' ',
      ),
    });
  const items = doc.parts
    .map(p => ({ p, def: cat.get(p.id) && partDef(p, cat) }))
    .filter(x => x.def && !x.p.onCase)
    .sort((a, b) => PHASE(a.def)[0] - PHASE(b.def)[0] || a.p.ref.localeCompare(b.p.ref, undefined, { numeric: true }));
  for (const { p, def } of items) {
    const holes = pinHoles(p, cat),
      ph = PHASE(def)[1],
      bottom = p.side === 'bottom';
    steps.push({
      phase: ph,
      ref: p.ref,
      key: `part:${p.ref}:${p.id}:${p.x},${p.y},${p.rot || 0}${def.up ? ',up' : ''}${bottom ? ',bottom' : ''}`,
      side: bottom ? 'solder' : 'parts',
      text: `Insert ${p.ref} (${def.name}${p.value ? ', ' + p.value : ''}${bandText(def, p.value)}) from ${bottom ? 'the solder side' : 'the top'}: pin 1 (${holes[0].name}) at hole (${holes[0].x},${holes[0].y})${holes.length > 1 ? `, last pin (${holes[holes.length - 1].name}) at (${holes[holes.length - 1].x},${holes[holes.length - 1].y})` : ''}. Solder ${holes.length} joint${holes.length > 1 ? 's' : ''}.${def.up ? STAND : ''}`,
      tip: solderTip(def, holes),
    });
  }
  if (doc.board.strip) {
    // cut before anything is in the way; one step per row
    const rows = new Map();
    for (const c of doc.routes.cuts || []) (rows.get(c.y) || rows.set(c.y, []).get(c.y)).push(c);
    const cutStep = ([y, cuts]) => {
      cuts.sort((a, b) => a.x - b.x);
      const drilled = cuts.filter(c => !c.between).map(c => c.x),
        knifed = cuts.filter(c => c.between).map(c => c.x),
        say = [];
      if (drilled.length)
        say.push(
          `cut the strip at hole${drilled.length > 1 ? 's' : ''} ${drilled.map(x => `(${x},${y})`).join(', ')}. Turn a 4 mm drill bit in the hole by hand until no copper joins the two sides.`,
        );
      if (knifed.length)
        say.push(
          `cut through the copper between ${knifed.map(x => `(${x},${y}) and (${x + 1},${y})`).join(', and between ')} with a sharp knife: two scores, then lift the sliver. Check with a meter that the holes are apart.`,
        );
      return {
        phase: 'Track cuts',
        key: `cut:${y}:${cuts.map(c => (c.between ? c.x + 'k' : c.x))}`,
        side: 'solder',
        holes: cuts.flatMap(c =>
          c.between
            ? [
                [c.x, y],
                [c.x + 1, y],
              ]
            : [[c.x, y]],
        ),
        text: `Row ${y}: ${say.join(' Then ')}`,
      };
    };
    steps.splice(mounts.length ? 2 : 1, 0, ...[...rows].sort((a, b) => a[0] - b[0]).map(cutStep));
  }
  for (const t of doc.routes.traces)
    steps.push({
      phase: 'Solder bridges',
      key: 'trace:' + t.cells.join(';'),
      side: 'solder',
      cells: t.cells,
      text: `${t.net ? 'Net ' + t.net : 'Unconnected'}: bridge the pads ${bridgeLine(t.cells)} with solder${needsBareWire(t) ? ' or a bare wire' : ''}.`,
    });
  const paths = wirePaths(doc, cat);
  for (const [i, w] of doc.routes.wires.entries()) {
    const { cut, colour } = cutOf(doc, w, paths[i]);
    steps.push({
      phase: 'Jumper wires',
      key: wireKey(w),
      side: 'solder',
      cells: [w.a, w.b],
      text: `${w.net ? 'Net ' + w.net : 'Unconnected'}: cut ${cut} mm of ${colour.name} wire, strip ${BARE_ENDS} mm at both ends, and solder it from (${w.a}) to (${w.b}) on the solder side.`,
    });
  }
  steps.push(...caseSteps(doc, cat));
  for (const n of doc.nets)
    steps.push({
      phase: 'Test',
      key: `test:${n.name}:${n.pins.join()}`,
      side: 'solder',
      pins: n.pins,
      text: `Continuity: ${n.name} should beep between ${n.pins.join(', ')}. No beep to any other net.`,
    });
  const phases = [...new Set(steps.map(s => s.phase))];
  return { steps, phases, count: steps.length };
}
// The parts on the case: fit them first, then one flying lead at a time from its pad to its pin.
function caseSteps(doc, cat) {
  const parts = doc.parts
    .filter(p => p.onCase && cat.get(p.id))
    .sort((a, b) => a.ref.localeCompare(b.ref, undefined, { numeric: true }));
  const fit = parts.map(p => ({
    phase: 'Case parts',
    ref: p.ref,
    key: `case:${p.ref}:${p.id}`,
    side: 'parts',
    text: `Fit ${p.ref} (${cat.get(p.id).name}${p.value ? ', ' + p.value : ''}) to the case. It does not go on the board.`,
  }));
  const ends = bareEnds(doc),
    plug = doc.board.bread;
  const leads = leadList(doc, cat).map(l => {
    const wire = `${l.label}${l.net ? ', net ' + l.net : ''}: cut ${l.cut} mm of ${l.colour.name}`,
      pin = `pin ${l.pin} (${l.name}) of ${l.ref}`;
    return {
      phase: 'Flying leads',
      key: l.key,
      side: 'parts',
      pins: [`${l.ref}.${l.pin}`],
      text: plug
        ? `${wire} wire, strip ${ends} mm at both ends, plug one end into ${holeName(...l.pad)} and join the other to ${pin}.`
        : `${wire} stranded wire, strip ${ends} mm at both ends, and solder it from pad (${l.pad}) on the board to ${pin}.`,
    };
  });
  return [...fit, ...leads];
}
// What to point at on the board for a step: a line along holes, and single holes with a label. big: a hole to drill.
export function marksOf(step, doc, cat) {
  const name = (x, y) => (doc.board.bread ? holeName(x, y) : `(${x},${y})`),
    hole = ([x, y]) => ({ x, y, text: doc.board.bread ? holeName(x, y) : `${x},${y}` });
  if (step.ref) {
    const [first, ...others] = pinHoles(
      doc.parts.find(p => p.ref === step.ref),
      cat,
    );
    if (!first) return { points: [] }; // a part on the case that has no lead yet
    return {
      points: [
        { x: first.x, y: first.y, text: `pin 1 ${name(first.x, first.y)}` },
        ...others.map(({ x, y }) => ({ x, y, text: '' })),
      ],
    };
  }
  if (step.cells) return { line: step.cells, points: [step.cells[0], step.cells.at(-1)].map(hole) };
  if (step.holes) return { points: step.holes.map(at => ({ ...hole(at), big: true })) };
  const pins = step.pins ? allPins(doc, cat).filter(pin => step.pins.includes(pin.id)) : [];
  return { points: pins.map(({ x, y, id }) => ({ x, y, text: id })) };
}
// A step as it should sound: holes as "5, 11", units and part names in words.
export const spoken = step =>
  [step.text, step.tip]
    .filter(Boolean)
    .join(' ')
    .replace(/\((\d+),(\d+)\)( (?:->|→) )?/g, (_, x, y, next) => `hole ${x}, ${y}${next ? ', then ' : ''}`)
    .replace(/\((\d+),(\d+)/g, 'hole $1, $2')
    .replace(/\b([A-Z]{1,3})(\d+)\.(\d+)\b/g, '$1 $2 pin $3')
    .replace(/\b(R|C|D|Q|U|J|L|M|SW)(\d+)\b/g, '$1 $2')
    .replace(/(\d) mm\b/g, '$1 millimetres')
    .replace(/\bat hole hole\b/g, 'at hole')
    .replace(/[()]/g, '');
