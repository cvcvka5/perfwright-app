// A net-label schematic: every part as a symbol, every connection as a named
// stub. Nothing to route, so it stays readable for any board.
import { netMap, PITCH } from './doc.mjs';
import { isGround, isSupply } from './names.mjs';
import { svg } from './draw.mjs';
import { esc } from './util.mjs';

const line = d =>
  `<path d="${d}" fill="none" stroke="#dfe7ef" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const text = (x, y, s, anchor = 'middle', fill = '#dfe7ef', size = 11) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-size="${size}" font-family="monospace">${esc(s)}</text>`;

// The end of a stub: ground bar, supply tick, net name, or a cross when open.
function end(x, y, net, dir) {
  if (!net) return line(`M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6`);
  if (isGround(net)) return line(`M${x} ${y}v8M${x - 8} ${y + 8}h16M${x - 5} ${y + 12}h10M${x - 2} ${y + 16}h4`);
  const color = isSupply(net) ? '#ff8d7a' : '#62d4a0';
  return (
    `<circle cx="${x}" cy="${y}" r="2.2" fill="${color}"/>` +
    text(x + dir * 6, y + 4, net, dir < 0 ? 'end' : 'start', color)
  );
}

const TWO = {
  // drawn between x = -22 and 22
  R: () => line('M-22 0h6l3-7 6 14 6-14 6 14 6-14 3 7h6'),
  C: () => line('M-22 0h19M-3-11v22M3-11v22M3 0h19'),
  D: () => line('M-22 0h13M-9-9v18l17-9zM8-9v18M8 0h14'),
};

export function schematic(doc, cat, { columns = 4 } = {}) {
  const nets = netMap(doc),
    W = 260;
  const cells = doc.parts.map(part => {
    const def = cat.get(part.id),
      n = def.pins.length;
    const sym =
      n === 2 &&
      (/^res-/.test(part.id)
        ? 'R'
        : /^cap-|^supercap/.test(part.id)
          ? 'C'
          : def.cat === 'diode' || def.cat === 'led'
            ? 'D'
            : '');
    const rows = Math.ceil(n / 2),
      h = sym ? 70 : rows * 20 + 46;
    const label = `${part.ref} ${part.value || def.name}`;
    let body = '';
    if (sym) {
      body =
        TWO[sym]() +
        (def.cat === 'led' ? line('M2-12l6-7M9-12l6-7') : '') +
        line('M-22 0h-18M22 0h18') +
        end(-40, 0, nets.get(part.ref + '.1'), -1) +
        end(40, 0, nets.get(part.ref + '.2'), 1) +
        text(0, -22, label);
    } else {
      body =
        `<rect x="-38" y="-14" width="76" height="${rows * 20 + 8}" rx="4" fill="#18222d" stroke="#dfe7ef" stroke-width="1.6"/>` +
        text(0, -22, label);
      def.pins.forEach((pin, i) => {
        const left = i < rows,
          y = (left ? i : n - 1 - i) * 20,
          d = left ? -1 : 1;
        body +=
          line(`M${38 * d} ${y}h${16 * d}`) +
          text(32 * d, y + 3, pin.name.slice(0, 6), left ? 'start' : 'end', '#8ea0b3', 9) +
          end(54 * d, y, nets.get(part.ref + '.' + pin.n), d);
      });
    }
    return { ref: part.ref, h, body };
  });
  let y = 0,
    out = '';
  for (let i = 0; i < cells.length; i += columns) {
    const row = cells.slice(i, i + columns);
    row.forEach((c, j) => {
      out += `<g data-ref="${esc(c.ref)}" transform="translate(${j * W + W / 2} ${y + 44})"><rect class="hit" x="${-W / 2 + 6}" y="-38" width="${W - 12}" height="${c.h - 4}" rx="8" fill="transparent"/>${c.body}</g>`;
    });
    y += Math.max(...row.map(c => c.h)) + 12;
  }
  const width = Math.max(1, Math.min(columns, cells.length)) * W,
    height = Math.max(y, 60);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + 10}" width="${width}" height="${height + 10}"><rect width="100%" height="100%" fill="#0f1620"/>${out || text(width / 2, 34, 'No parts yet')}</svg>`;
}

// Component side and mirrored solder side at true size: print at 100 % and lay
// the sheet on the board to check hole positions.
export function printSheet(doc, cat) {
  const w = doc.board.cols * PITCH,
    h = doc.board.rows * PITCH;
  const side = (view, y) =>
    svg(doc, cat, { view, cell: 20, ruler: true }).replace(
      /<svg([^>]*?) width="[^"]*" height="[^"]*"/,
      `<svg$1 x="10" y="${y}" width="${w}" height="${h}"`,
    );
  const label = (y, s) => `<text x="10" y="${y}" font-family="sans-serif" font-size="4">${s}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 20}mm" height="${2 * h + 36}mm" viewBox="0 0 ${w + 20} ${2 * h + 36}">${label(8, 'Component side, print at 100 %')}${side('top', 11)}${label(h + 22, 'Solder side (mirrored)')}${side('bottom', h + 25)}</svg>`;
}
