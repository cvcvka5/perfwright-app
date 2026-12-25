// The project as a datasheet: A4 pages as SVG drawn in millimetres, light so that printing costs little ink.
import { allPins, netMap } from './doc.mjs';
import { schematic, printSheet } from './schematic.mjs';
import { guide } from './guide.mjs';
import { boardSize } from './dims.mjs';
import { esc } from './util.mjs';

export const REPO = 'https://github.com/cvcvka5/perfwright-app';
export const PAGE = { w: 210, h: 297 };
// where the link to the repository sits on every page, in mm
export const LINK_BOX = [14, 286, 90, 291];
const LEFT = 16,
  RIGHT = 194,
  TOP = 30,
  BOTTOM = 276;
const INK = '#17202b',
  MUTED = '#5b6776',
  LINE = '#cfd6df',
  ACCENT = '#8a5a00';
// the schematic is drawn for a dark screen; these are the same inks on paper
const ON_PAPER = {
  '#0f1620': '#ffffff',
  '#18222d': '#f3f5f8',
  '#dfe7ef': '#17202b',
  '#8ea0b3': '#4d5b6b',
  '#62d4a0': '#146c43',
  '#f0b94b': '#8a5a00',
  '#ff8d7a': '#b3261e',
};

// and the board drawings: a pale board with darker copper, so a page does not cost a cartridge
const BOARD_ON_PAPER = {
  '#17503a': '#eef4f0', // perfboard
  '#0d1f16': '#ffffff', // its holes
  '#c39a68': '#f4ead9', // stripboard, top and bottom
  '#a8794a': '#efe2cc',
  '#e9eef3': '#aeb9c6', // solder
  '#7d8791': '#4d5b6b',
};
const recolour = (svg, inks) => svg.replace(/#[0-9a-f]{6}/gi, c => inks[c.toLowerCase()] ?? c);

const text = (x, y, s, size = 3.4, more = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" data-t="1" ${more}>${esc(String(s))}</text>`;
// the page's own words and where they stand, so that the PDF can offer them for selecting and searching
export function pageTexts(svg) {
  const plain = s =>
    s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e]);
  return [
    ...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="([\d.]+)" data-t="1"([^>]*)>([^<]*)<\/text>/g),
  ].map(([, x, y, size, more, words]) => ({
    x: +x,
    y: +y,
    size: +size,
    end: more.includes('text-anchor="end"'),
    words: plain(words),
  }));
}
const rule = (y, x0 = LEFT, x1 = RIGHT, colour = LINE) =>
  `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${colour}" stroke-width=".25"/>`;
// breaks a sentence into lines of at most `chars` characters
export function wrap(sentence, chars) {
  const lines = [];
  for (const word of String(sentence).split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length < chars) lines[lines.length - 1] = `${last} ${word}`;
    else for (let i = 0; i < word.length; i += chars) lines.push(word.slice(i, i + chars));
  }
  return lines;
}
// another drawing, put on the page at a place and size; `view` shows only a piece of it
function place(svg, x, y, w, h, view) {
  return svg.replace(/^<svg[^>]*>/, root => {
    const own = /viewBox="([^"]+)"/.exec(root)[1];
    return `<svg xmlns="http://www.w3.org/2000/svg" x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${view ?? own}">`;
  });
}
const sizeOf = svg => /viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);
// a drawing as large as the space allows, or as it is in life when `real` is wanted and it fits
function drawing(svg, y, height, real) {
  const [w, h] = sizeOf(svg),
    width = RIGHT - LEFT,
    scale = real ? 1 : Math.min(width / w, height / h);
  return place(svg, LEFT + (width - w * scale) / 2, y, w * scale, h * scale);
}
// a drawing at true size that is larger than the page, cut into pieces
function tiles(svg) {
  const [w, h] = sizeOf(svg),
    width = RIGHT - LEFT,
    height = BOTTOM - TOP - 14,
    out = [];
  for (let y = 0; y < h; y += height)
    for (let x = 0; x < w; x += width) {
      const tw = Math.min(width, w - x),
        th = Math.min(height, h - y);
      out.push({
        body: place(svg, LEFT, TOP + 4, tw, th, `${x} ${y} ${tw} ${th}`),
        where: w > width || h > height ? `part ${out.length + 1}` : '',
      });
    }
  return out;
}
const ruler = y =>
  `<path d="M${LEFT} ${y}h50M${LEFT} ${y - 2}v4M${LEFT + 50} ${y - 2}v4" stroke="${INK}" stroke-width=".3" fill="none"/>` +
  text(LEFT + 54, y + 1.2, '50 mm. Print at 100 %, not "fit to page", and measure this line.', 3);

// a table that carries on to the next page; rows are lists of cells
function table(title, head, widths, rows) {
  const out = [],
    perPage = 40;
  for (let i = 0; i < rows.length || !i; i += perPage) {
    let x = LEFT;
    const columns = widths.map(w => [x, (x += w)][0]);
    out.push({
      title: i ? `${title}, continued` : title,
      body:
        head.map((h, c) => text(columns[c], TOP + 4, h, 3, `fill="${MUTED}" font-weight="600"`)).join('') +
        rule(TOP + 6, LEFT, RIGHT, INK) +
        rows
          .slice(i, i + perPage)
          .map(
            (row, r) =>
              row.map((cell, c) => text(columns[c], TOP + 11 + r * 6, cell)).join('') + rule(TOP + 13 + r * 6),
          )
          .join(''),
    });
  }
  return out;
}

// info: { name, description, author, version, date }. view3d: a picture as a data URL, or nothing.
export function datasheet(doc, cat, info, { real = false, view3d } = {}) {
  const nm = netMap(doc),
    pins = allPins(doc, cat),
    [wide, tall] = boardSize(doc.board),
    name = part => cat.get(part.id).name;
  const sides = doc.board.bread
    ? [['top', 'Breadboard layout']]
    : [
        ['top', 'Component side'],
        ['bottom', 'Solder side, mirrored as you see it'],
      ];
  const sections = [];
  sections.push(
    ...table(
      'Parts',
      ['Ref', 'Value', 'Part'],
      [22, 32, 124],
      doc.parts.map(p => [p.ref, p.value ?? '', name(p)]),
    ),
  );
  sections.push(
    ...table(
      'Pinouts',
      ['Pin', 'Number', 'Name', 'Net'],
      [28, 24, 56, 70],
      pins
        .filter(p => nm.has(p.id))
        .map(p => {
          const [ref, n] = p.id.split('.');
          return [ref, n, p.name, nm.get(p.id)];
        }),
    ),
  );
  let schem = schematic(doc, cat);
  schem = recolour(schem, ON_PAPER);
  sections.push({ title: 'Schematic', body: drawing(schem, TOP + 2, 214), block: true });
  for (const [side, title] of sides) {
    const sheet = recolour(printSheet(doc, cat, [side]), BOARD_ON_PAPER);
    if (real)
      for (const piece of tiles(sheet))
        sections.push({
          title: `${title}, true size${piece.where && `, ${piece.where}`}`,
          body: piece.body + ruler(BOTTOM - 4),
        });
    else sections.push({ title, body: drawing(sheet, TOP + 6, 220) });
  }
  if (view3d)
    sections.push({
      title: '3D view',
      body: `<image x="${LEFT}" y="${TOP + 6}" width="${RIGHT - LEFT}" height="${((RIGHT - LEFT) * 3) / 4}" href="${view3d}" preserveAspectRatio="xMidYMid meet"/>`,
    });
  const lines = guide(doc, cat).steps.flatMap((step, i) =>
    wrap(step.text, 96).map((line, k) => [k ? '' : `${i + 1}.`, line]),
  );
  for (let i = 0; i < lines.length; i += 46)
    sections.push({
      title: i ? 'Assembly, continued' : 'Assembly',
      body: lines
        .slice(i, i + 46)
        .map(
          ([n, line], r) =>
            text(LEFT, TOP + 6 + r * 5.3, n, 3.2, `fill="${MUTED}"`) + text(LEFT + 10, TOP + 6 + r * 5.3, line, 3.2),
        )
        .join(''),
    });

  const total = sections.length + 1;
  const titleLines = wrap(info.name, 30),
    about = wrap(info.description ?? '', 88).slice(0, 8);
  const facts = [
    ['Author', info.author],
    ['Version', info.version],
    ['Date', info.date],
    ['Board', `${doc.board.cols} × ${doc.board.rows} holes, ${wide.toFixed(0)} × ${tall.toFixed(0)} mm`],
    ['Parts', `${doc.parts.length}`],
    ['Nets', `${doc.nets.length}`],
  ].filter(([, value]) => value);
  let y = 44;
  let cover = text(LEFT, 30, 'DATASHEET', 3.4, `fill="${ACCENT}" font-weight="600" letter-spacing="1.2"`);
  for (const line of titleLines) cover += text(LEFT, (y += 11), line, 10, 'font-weight="600"');
  y += 6;
  for (const line of about) cover += text(LEFT, (y += 6), line, 4, `fill="${MUTED}"`);
  y += 8;
  cover += rule(y, LEFT, RIGHT, INK);
  for (const [label, value] of facts) {
    cover += text(LEFT, (y += 7), label, 3.4, `fill="${MUTED}"`) + text(LEFT + 36, y, value) + rule(y + 2.4);
  }
  y += 12;
  cover += text(LEFT, y, 'Contents', 4, 'font-weight="600"');
  const seen = new Set();
  sections.forEach((s, i) => {
    const title = s.title.replace(/, (continued|true size.*|part \d+)$/, '');
    if (seen.has(title) || y > BOTTOM - 8) return;
    seen.add(title);
    cover += text(LEFT, (y += 6), title) + text(RIGHT, y, i + 2, 3.4, 'text-anchor="end"');
  });

  const block = `<g>${rule(BOTTOM - 16, 110, RIGHT, INK)}${text(112, BOTTOM - 10, info.name.slice(0, 44), 3.6, 'font-weight="600"')}${text(112, BOTTOM - 5, [info.author, info.version && `v${info.version}`, info.date].filter(Boolean).join('  ·  '), 3, `fill="${MUTED}"`)}${rule(BOTTOM - 1, 110, RIGHT, INK)}</g>`;
  const page = (body, n, title) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.w}mm" height="${PAGE.h}mm" viewBox="0 0 ${PAGE.w} ${PAGE.h}" font-family="'Plex Sans', sans-serif" fill="${INK}"><rect width="${PAGE.w}" height="${PAGE.h}" fill="#fff"/>` +
    (title
      ? text(LEFT, 18, title, 6, 'font-weight="600"') +
        text(RIGHT, 18, info.name.slice(0, 44), 3, `fill="${MUTED}" text-anchor="end"`) +
        rule(22, LEFT, RIGHT, ACCENT)
      : '') +
    body +
    text(LINK_BOX[0] + 2, 289.5, REPO.replace('https://', ''), 3, `fill="${MUTED}" opacity=".55"`) +
    text(RIGHT, 289.5, `${n} / ${total}`, 3, `fill="${MUTED}" text-anchor="end"`) +
    '</svg>';
  return [page(cover, 1), ...sections.map((s, i) => page(s.body + (s.block ? block : ''), i + 2, s.title))];
}
