// The build guide as a page to print: parts, wires, both sides of the board, and every step with a picture.
import { thumb } from './art.mjs';
import { partList } from './bom.mjs';
import { bareEnds, cutList, leadList, padName } from './cutlist.mjs';
import { svg } from './draw.mjs';
import { marksOf } from './guide.mjs';
import { esc } from './util.mjs';

const CELL = 18;
const STYLE = `
  :root { color-scheme: light }
  body { margin: 0 auto; max-width: 190mm; padding: 8mm; color: #1b1f24; background: #fff; font: 11pt/1.45 system-ui, sans-serif }
  h1 { margin: 0; font-size: 20pt }
  h2 { margin: 9mm 0 3mm; padding-bottom: 1mm; border-bottom: 0.4mm solid #1b1f24; font-size: 14pt; break-after: avoid }
  table { width: 100%; border-collapse: collapse }
  td, th { padding: 1.5mm 2mm; border-bottom: 0.2mm solid #cfd4da; text-align: left; vertical-align: middle }
  figure { margin: 0 0 5mm; break-inside: avoid }
  figure svg { display: block; width: 100%; height: auto; max-height: 120mm }
  .wiring svg { max-height: 200mm; background: #fff; color: #1b1f24 }
  figcaption, .muted { color: #59626d; font-size: 9.5pt }
  .step { display: grid; grid-template-columns: 6mm 1fr 62mm; gap: 4mm; padding: 3mm 0; border-bottom: 0.2mm solid #cfd4da; break-inside: avoid }
  .step p { margin: 0 }
  .step p + p { margin-top: 1mm }
  .step svg { display: block; width: 62mm; height: 40mm }
  .step input { width: 5mm; height: 5mm; margin: 0.6mm 0 }
  .swatch { display: inline-block; width: 8mm; height: 2.5mm; margin-right: 2mm; border: 0.2mm solid #1b1f24; print-color-adjust: exact }
  @media (max-width: 600px) { .step { grid-template-columns: 6mm 1fr } .step svg { grid-column: 2 } }
  @media print { body { padding: 0 } }
  @page { margin: 12mm }`;

// Each side of the board is drawn once. The pictures of the steps are cut-outs of it.
function side(doc, cat, view) {
  const ownIds = view === 'bottom' ? 'solder' : 'parts';
  // the jumpers are soldered on the other side, so they would only hide parts here
  const shown = view === 'bottom' || doc.board.bread ? doc : { ...doc, routes: { ...doc.routes, wires: [] } };
  return svg(shown, cat, { view, cell: CELL, ruler: true })
    .replace(/^<svg [^>]*>|<\/svg>$/g, '')
    .replace(/id="(pad|hole|bread)"/g, `id="$1-${ownIds}"`)
    .replace(/url\(#(pad|hole|bread)\)/g, `url(#$1-${ownIds})`);
}
const sideOf = step => (step.side === 'solder' ? 'solder' : 'parts');

function stepPicture(doc, cat, step) {
  const { line, points } = marksOf(step, doc, cat);
  const all = [...(line || []), ...points.map(({ x, y }) => [x, y])];
  if (!all.length) return '';
  const { cols, rows } = doc.board,
    mirrored = sideOf(step) === 'solder';
  const X = x => ((mirrored ? cols - 1 - x : x) + 0.5) * CELL,
    Y = y => (y + 0.5) * CELL;
  const around = (values, limit, least) => {
    const low = Math.min(...values),
      high = Math.max(...values),
      size = Math.min(limit, Math.max(least, high - low + 5 * CELL));
    return { from: Math.max(0, Math.min(limit - size, (low + high - size) / 2)), size };
  };
  const across = around(
      all.map(([x]) => X(x)),
      cols * CELL,
      15 * CELL,
    ),
    down = around(
      all.map(([, y]) => Y(y)),
      rows * CELL,
      9 * CELL,
    );
  const scale = Math.max(across.size / 62, down.size / 40); // marks stay equally thick on paper
  const marks = points.map(
    ({
      x,
      y,
      text,
    }) => `<circle cx="${X(x)}" cy="${Y(y)}" r="${CELL * 0.46}" fill="none" stroke="#e0218a" stroke-width="${scale * 0.7}"/>
      <text x="${X(x)}" y="${Y(y) - CELL * 0.75}" text-anchor="middle" font-size="${scale * 2.9}" font-weight="700" fill="#fff" stroke="#000" stroke-width="${scale * 0.7}" paint-order="stroke">${esc(text)}</text>`,
  );
  if (line)
    marks.unshift(
      `<polyline points="${line.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="none" stroke="#e0218a" stroke-width="${scale}" stroke-linejoin="round"/>`,
    );
  const box = [across.from, down.from, across.size, down.size].map(n => n.toFixed(1)).join(' ');
  return `<svg viewBox="${box}" aria-hidden="true"><use href="#side-${sideOf(step)}"/>${marks.join('')}</svg>`;
}

function partTable(doc, cat) {
  const rows = partList(doc, cat).map(
    ({ def, value, refs }) =>
      `<tr><td>${thumb(def, 74, 44, value)}</td><td>${refs.length} ×</td><td>${esc(def.name)}${value ? `<br><b>${esc(value)}</b>` : ''}</td><td>${refs.join(', ')}</td></tr>`,
  );
  return `<h2>Parts</h2><table>${rows.join('')}</table>`;
}
function wireTable(doc, cat) {
  const { wires, totals } = cutList(doc, cat);
  if (!wires.length) return '';
  const rows = wires.map(
    wire =>
      `<tr><td>${wire.label}</td><td><i class="swatch" style="background:${wire.colour.hex}"></i>${wire.colour.name}${wire.awg ? `, AWG ${wire.awg}` : ''}</td><td>${wire.cut} mm</td><td>(${wire.a}) to (${wire.b})</td><td>${esc(wire.net || '')}</td></tr>`,
  );
  return `<h2>Wires</h2><p class="muted">Lengths include ${bareEnds(doc)} mm of bare wire at each end. In total ${totals.map(({ colour, mm }) => `${mm} mm ${colour}`).join(', ')}.</p>
    <table><tr><th></th><th>Colour</th><th>Cut</th><th>Holes</th><th>Net</th></tr>${rows.join('')}</table>`;
}

// The parts on the case, drawn below the board with their leads, and the list of those leads.
function wiringPage(doc, cat) {
  const leads = leadList(doc, cat);
  if (!leads.length) return '';
  const drawing = svg({ ...doc, routes: { ...doc.routes, wires: [] } }, cat, { cell: CELL, tray: true })
    // the board drawing above has patterns of the same names
    .replace(/id="(pad|hole)"/g, 'id="$1-wiring"')
    .replace(/url\(#(pad|hole)\)/g, 'url(#$1-wiring)');
  const rows = leads.map(
    l =>
      `<tr><td>${l.label}</td><td><i class="swatch" style="background:${l.colour.hex}"></i>${l.colour.name}${l.awg ? `, AWG ${l.awg}` : ''}</td><td>${l.cut} mm</td><td>${padName(doc, l.pad)}</td><td>${l.ref} pin ${l.pin} (${esc(l.name)})</td><td>${esc(l.net)}</td></tr>`,
  );
  return `<h2>Wiring</h2><figure class="wiring">${drawing}<figcaption>The board from the component side, and the parts on the case with their leads. The lengths in the drawing leave out the ${bareEnds(doc)} mm of bare wire at each end.</figcaption></figure>
    <table><tr><th></th><th>Colour</th><th>Cut</th><th>Board</th><th>Case part</th><th>Net</th></tr>${rows.join('')}</table>`;
}

// steps: from guide() and testPlan(), in the order they are done
export function guidebook(doc, cat, steps, title) {
  const { cols, rows } = doc.board,
    size = `${-CELL} ${-CELL} ${(cols + 2) * CELL} ${(rows + 2) * CELL}`; // room for the hole numbers
  const picture = (name, caption) =>
    `<figure><svg viewBox="${size}" role="img" aria-label="${caption}"><use href="#side-${name}"/></svg><figcaption>${caption}</figcaption></figure>`;
  const bread = doc.board.bread,
    parts = `${doc.parts.length} part${doc.parts.length === 1 ? '' : 's'}`,
    about = bread
      ? `${parts} on a breadboard with ${cols} columns, ${steps.length} steps. Nothing on the breadboard is soldered.`
      : `${parts} on ${cols} × ${rows} holes, ${steps.length} steps. Pictures of the solder side are mirrored, as you see the board when you turn it over.`;
  let phase = '';
  const list = steps.map(step => {
    const heading = step.phase === phase ? '' : `<h2>${(phase = step.phase)}</h2>`;
    return `${heading}<div class="step"><input type="checkbox" aria-label="Done"><div><p>${esc(step.text)}</p>${step.tip ? `<p class="muted">${esc(step.tip)}</p>` : ''}</div>${stepPicture(doc, cat, step)}</div>`;
  });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}, build guide</title><style>${STYLE}</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<g id="side-parts">${side(doc, cat, 'top')}</g>${doc.board.bread ? '' : `<g id="side-solder">${side(doc, cat, 'bottom')}</g>`}</defs></svg>
<h1>${esc(title)}</h1><p class="muted">${about}</p>
${picture('parts', bread ? 'The breadboard' : 'Component side')}${bread ? '' : picture('solder', 'Solder side, mirrored')}
${partTable(doc, cat)}${wireTable(doc, cat)}${wiringPage(doc, cat)}
${list.join('\n')}
</body></html>
`;
}
