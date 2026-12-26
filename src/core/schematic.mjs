// The schematic as a picture: every part as a symbol, every connection as a named stub or a drawn wire.
import { netMap, PITCH } from './doc.mjs';
import { isGround, isSupply } from './names.mjs';
import { svg } from './draw.mjs';
import { autoDrawn, sheetLayout, shownDrawing, symbolShape, turnPoint } from './sheet.mjs';
import { routeWires } from './sheetwires.mjs';
import { esc } from './util.mjs';

const line = d =>
  `<path d="${d}" fill="none" stroke="#dfe7ef" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const text = (x, y, s, anchor = 'middle', fill = '#dfe7ef', size = 11) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-size="${size}" font-family="monospace">${esc(s)}</text>`;

const TWO = {
  // drawn between x = -22 and 22
  R: () => line('M-22 0h6l3-7 6 14 6-14 6 14 6-14 3 7h6'),
  C: () => line('M-22 0h19M-3-11v22M3-11v22M3 0h19'),
  D: () => line('M-22 0h13M-9-9v18l17-9zM8-9v18M8 0h14'),
};
const MARK = '#f0b94b';

// the symbol turned a quarter as often as asked; writing stays readable and is placed for itself
function symbol(shape, turns) {
  let art = '',
    names = '';
  if (shape.kind) art = TWO[shape.kind]() + (shape.led ? line('M2-12l6-7M9-12l6-7') : '') + line('M-22 0h-18M22 0h18');
  else {
    art = `<rect x="-38" y="${-shape.middle - 14}" width="76" height="${shape.rows * 20 + 8}" rx="4" fill="#18222d" stroke="#dfe7ef" stroke-width="1.6"/>`;
    for (const pin of shape.pins) {
      art += line(`M${38 * pin.side} ${pin.y}h${22 * pin.side}`);
      const [x, y] = turnPoint(turns, 32 * pin.side, pin.y),
        [inX, inY] = turnPoint(turns, -pin.side, 0),
        name = pin.name.slice(0, 6);
      names += upright(x, y, inX, inY, name);
    }
  }
  return (turns ? `<g transform="rotate(${turns * 90})">${art}</g>` : art) + names;
}
// a pin name inside a box, reading away from the side the pin is on
const upright = (x, y, inX, inY, name) =>
  inX
    ? text(x, y + 3, name, inX > 0 ? 'start' : 'end', '#8ea0b3', 9)
    : `<g transform="rotate(-90 ${x} ${y})">${text(x, y + 3, name, inY > 0 ? 'end' : 'start', '#8ea0b3', 9)}</g>`;

// What hangs at a pin that shows its net: ground bar, or a dot and the name. A cross when it is open.
function end(x, y, net, [dx, dy], color) {
  if (net === undefined) return line(`M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6`);
  if (isGround(net)) {
    const down = dy < 0 ? -1 : 1,
      from = dx ? `M${x} ${y}h${14 * dx}v${6 * down}` : `M${x} ${y}v${8 * down}`;
    if (dx) {
      x += 14 * dx;
      y -= 2 * down;
    }
    return `<path d="${from}M${x - 8} ${y + 8 * down}h16M${x - 5} ${y + 12 * down}h10M${x - 2} ${y + 16 * down}h4" fill="none" stroke="${color || '#dfe7ef'}" stroke-width="1.6" stroke-linecap="round"/>`;
  }
  const fill = color || (isSupply(net) ? '#ff8d7a' : '#62d4a0');
  return (
    `<circle cx="${x}" cy="${y}" r="2.2" fill="${fill}"/>` +
    (dx
      ? text(x + dx * 6, y + 4, net, dx < 0 ? 'end' : 'start', fill)
      : text(x, y + (dy < 0 ? -7 : 16), net, 'middle', fill))
  );
}

// straight pieces only: between two points that share no line there is a corner, across first and then down
export const elbows = points =>
  points.flatMap((p, i) => {
    const q = points[i - 1];
    return q && q[0] !== p[0] && q[1] !== p[1] ? [[p[0], q[1]], p] : [p];
  });

// columns: how many symbols side by side without a stored place. min: the least size of the sheet.
// mark: { refs, pins, net, wire, label } to stand out. edit: pins, wires and labels can be reached by keyboard.
export function schematic(doc, cat, { columns = 4, min, mark = {}, edit = false } = {}) {
  const nets = netMap(doc),
    { wires, labels } = shownDrawing(autoDrawn(doc)),
    wired = new Set(wires.flatMap(([a, b]) => [a, b])),
    stubs = doc.sheet?.stubs || {},
    free = [],
    layout = sheetLayout(doc, cat, { columns }),
    anchors = new Map(),
    bodies = [],
    written = [],
    refs = new Set(mark.refs || []),
    pins = new Set(mark.pins || []),
    reach = key => (edit ? ` tabindex="0" role="button" data-key="${key}"` : '');
  let parts = '',
    targets = '',
    width = Math.max(1, Math.min(columns, doc.parts.length)) * 260,
    height = 60;
  for (const part of doc.parts) {
    const def = cat.get(part.id),
      shape = symbolShape(part, cat),
      { x, y, turns } = layout.get(part.ref),
      label = `${part.ref} ${part.value || def.name}`,
      corners = [turnPoint(turns, shape.box.x0, shape.box.y0), turnPoint(turns, shape.box.x1, shape.box.y1)],
      box = {
        x0: Math.min(corners[0][0], corners[1][0]),
        y0: Math.min(corners[0][1], corners[1][1]),
        x1: Math.max(corners[0][0], corners[1][0]),
        y1: Math.max(corners[0][1], corners[1][1]),
      },
      // a resistor that stands upright has its name beside it, the pins take the space above
      beside = shape.kind && turns & 1;
    bodies.push({ x0: x + box.x0 + 1, y0: y + box.y0 + 1, x1: x + box.x1 - 1, y1: y + box.y1 - 1 });
    written.push({ x0: x - 40, y0: y + box.y0 - 20, x1: x + 40, y1: y + box.y0 });
    width = Math.max(width, x + Math.max(box.x1 + (beside ? 110 : 60), 130));
    height = Math.max(height, y + box.y1 + 40);
    const stroke = refs.has(part.ref) ? ` stroke="${MARK}" stroke-width="2" stroke-dasharray="6 4"` : '';
    parts +=
      `<g data-ref="${esc(part.ref)}" transform="translate(${x} ${y})"${reach(part.ref)}${edit ? ` aria-label="${esc(label)}"` : ''}>` +
      `<rect class="hit" x="${box.x0 - 8}" y="${box.y0 - 22}" width="${box.x1 - box.x0 + 16}" height="${box.y1 - box.y0 + 30}" rx="8" fill="transparent"${stroke}/>` +
      symbol(shape, turns) +
      (beside ? text(box.x1 + 4, 4, label, 'start') : text(0, box.y0 - 8, label)) +
      '</g>';
    for (const pin of shape.pins) {
      const id = part.ref + '.' + pin.n,
        [px, py] = turnPoint(turns, pin.x, pin.y),
        out = turnPoint(turns, pin.side, 0),
        at = { x: x + px, y: y + py, out },
        net = nets.get(id),
        lit = pins.has(id) || (net !== undefined && net === mark.net);
      anchors.set(id, at);
      if (labels.has(id)) {
        const [dx, dy] = out;
        written.push({
          x0: at.x + Math.min(0, dx * 40) - (dx ? 0 : 10),
          x1: at.x + Math.max(0, dx * 40) + (dx ? 0 : 10),
          y0: at.y + Math.min(0, dy * 20) - (dy ? 0 : 6),
          y1: at.y + Math.max(0, dy * 20) + (dy ? 0 : 6),
        });
      }
      // a free wire carries the name at its own end
      let to = at,
        dir = out;
      if (labels.has(id) && stubs[id]) {
        const way = elbows([[at.x, at.y], ...stubs[id]]),
          [px0, py0] = way.at(-2),
          [px1, py1] = way.at(-1);
        to = { x: px1, y: py1 };
        dir = [Math.sign(px1 - px0), Math.sign(py1 - py0)];
        width = Math.max(width, px1 + 80);
        height = Math.max(height, py1 + 40);
        free.push({ way, net });
      }
      if (labels.has(id))
        targets += `<g data-label="${id}" data-net="${esc(net)}"${lit || mark.label === id ? ' data-marked' : ''}${reach('label ' + id)}${edit ? ` aria-label="Label ${esc(net)} at ${id}"` : ''}>${end(to.x, to.y, net, dir, lit || mark.label === id ? MARK : '')}</g>`;
      else if (net === undefined && !wired.has(id)) targets += end(at.x, at.y, undefined, out);
      targets += `<circle data-pin-of="${id}"${reach('pin ' + id)}${edit ? ` aria-label="Pin ${esc(pin.name)} of ${esc(part.ref)}"` : ''} cx="${at.x}" cy="${at.y}" r="8" fill="${lit ? MARK : 'transparent'}" fill-opacity=".55"/>`;
    }
  }
  // a project file may name a pin its part does not have
  const drawable = wires.map((wire, i) => ({ wire, i })).filter(({ wire: [a, b] }) => anchors.has(a) && anchors.has(b)),
    routed = drawable.filter(({ wire }) => !wire[2]),
    ways = routeWires(
      routed.map(({ wire: [a, b] }) => ({ a: anchors.get(a), b: anchors.get(b), net: nets.get(a) })),
      { bodies, labels: written, pins: [...anchors.values()] },
    ),
    // a wire that was drawn by hand keeps its corners; the others find their own way
    pathOf = new Map(routed.map(({ i }, k) => [i, ways.paths[k]]));
  for (const {
    wire: [a, b, via],
    i,
  } of drawable)
    if (via) {
      const from = anchors.get(a),
        to = anchors.get(b);
      pathOf.set(i, elbows([[from.x, from.y], ...via, [to.x, to.y]]));
    }
  let lines = '';
  drawable.forEach(({ wire: [a, b], i }) => {
    const net = nets.get(a),
      lit = net === mark.net || mark.wire === i,
      points = pathOf
        .get(i)
        .map(p => p.join(','))
        .join(' ');
    lines +=
      `<g data-wire="${i}" data-net="${esc(net)}"${lit ? ' data-marked' : ''}${reach('wire ' + i)}${edit ? ` aria-label="Wire ${a} to ${b}"` : ''}>` +
      `<polyline points="${points}" fill="none" stroke="${lit ? MARK : '#62d4a0'}" stroke-width="${mark.wire === i ? 3.2 : 1.8}" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<polyline points="${points}" fill="none" stroke="transparent" stroke-width="12"/></g>`;
  });
  for (const { way, net } of free)
    lines += `<polyline data-free="${esc(net)}" points="${way.map(p => p.join(',')).join(' ')}" fill="none" stroke="${net === mark.net ? MARK : '#62d4a0'}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`;
  for (const [x, y] of ways.dots) lines += `<circle cx="${x}" cy="${y}" r="3.5" fill="#62d4a0"/>`;
  width = Math.max(width, min?.width || 0);
  height = Math.max(height, min?.height || 0);
  const empty = doc.parts.length ? '' : text(width / 2, 34, 'No parts yet');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="sheet" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"${edit ? ' tabindex="0" aria-label="Schematic"' : ''}><rect width="100%" height="100%" fill="#0f1620"/>${parts}${lines}${targets}${empty}</svg>`;
}

// Component side and mirrored solder side at true size: print at 100 % and lay
// the sheet on the board to check hole positions. sides picks which of the two, one under the other.
export function printSheet(doc, cat, sides = ['top', 'bottom']) {
  const w = doc.board.cols * PITCH,
    h = doc.board.rows * PITCH,
    step = h + 14,
    height = sides.length * step + 8;
  const TITLES = { top: 'Component side, print at 100 %', bottom: 'Solder side (mirrored), print at 100 %' };
  const side = (view, y) =>
    svg(doc, cat, { view, cell: 20, ruler: true })
      .replace(/<svg([^>]*?) width="[^"]*" height="[^"]*"/, `<svg$1 x="10" y="${y}" width="${w}" height="${h}"`)
      // the two drawings share one file, so their hole patterns need two names
      .replaceAll(/(id="|url\(#)(pad|hole)\b/g, `$1$2-${view}`);
  const pages = sides.map(
    (view, i) =>
      `<text x="10" y="${i * step + 8}" font-family="sans-serif" font-size="4">${TITLES[view]}</text>${side(view, i * step + 11)}`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 20}mm" height="${height}mm" viewBox="0 0 ${w + 20} ${height}">${pages.join('')}</svg>`;
}
