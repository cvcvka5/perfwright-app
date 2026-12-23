// Draws the board as SVG.
import { segments } from './copper.mjs';
import { BREAD, RAILS, breadStrips, rowName } from './breadboard.mjs';
import { wireColour } from './cutlist.mjs';
import { PITCH, bodyRect, pinHoles, partDef } from './doc.mjs';
import { MOUNT, mountsOf } from './mounts.mjs';
import { artBody } from './art.mjs';

// keep printed markings readable: flip any text that would end up upside down or reading top-to-bottom
const upright = (art, rot) =>
  art.replace(/<text [^>]*>[^<]*<\/text>/g, t => {
    const own = /rotate\((-?\d+)/.exec(t);
    const a = (rot * 90 + (own ? +own[1] : 0) + 360) % 360;
    return a === 180 || a === 270
      ? `<g style="transform-box:fill-box;transform-origin:center;transform:rotate(180deg)">${t}</g>`
      : t;
  });
// first spot around the part that hides no other label or part: above, below, right, left, on the body.
// r and the avoided boxes are {x0, y0, x1, y1} in pixels; the chosen box is added to `taken`.
export function placeLabel(r, w, h, taken, bodies, W, H) {
  const spots = [
    [r.x0, r.y0 - h],
    [r.x0, r.y1],
    [r.x1, r.y0],
    [r.x0 - w, r.y0],
    [r.x0, r.y0],
  ].map(([x, y]) => ({ x0: x, y0: y, x1: x + w, y1: y + h }));
  const clear = (a, list) => !list.some(b => b !== r && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1);
  const inside = a => a.x0 >= 0 && a.y0 >= 0 && a.x1 <= W && a.y1 <= H;
  const spot =
    spots.find(a => inside(a) && clear(a, taken) && clear(a, bodies)) ||
    spots.find(a => inside(a) && clear(a, taken)) ||
    spots[0];
  taken.push(spot);
  return spot;
}
// Hole numbers outside the edges, counted like the (x,y) of the build steps, so no one has to count holes.
// Small boards on screen show every fifth. The numbers take no clicks and take the colour of the page around them.
function ruler({ cols, rows, bread }, cell, X, Y) {
  const every = cell < 16 ? 5 : 1,
    size = Math.max(8, Math.min(12, cell * 0.5)), // no larger at any zoom, so the room left for them is enough
    gap = Math.min(3, cell * 0.2);
  const number = (x, y, anchor, n) => `<text x="${x}" y="${y}" text-anchor="${anchor}">${n}</text>`;
  const marks = [];
  if (bread) {
    // columns from 1 and rows by letter, as printed on the board
    for (let x = 0; x < cols; x += 1)
      if (every === 1 || !x || (x + 1) % every === 0) marks.push(number(X(x), -gap, 'middle', x + 1));
    for (let y = 0; y < BREAD.rows; y++) {
      const name = rowName(y);
      if (name) marks.push(number(-gap, Y(y) + size * 0.36, 'end', name.length > 1 ? name.at(-6) : name));
    }
  } else {
    for (let x = 0; x < cols; x += every) marks.push(number(X(x), -gap, 'middle', x));
    for (let y = 0; y < rows; y += every) marks.push(number(-gap, Y(y) + size * 0.36, 'end', y));
  }
  return `<g class="ruler" fill="currentColor" font-family="Plex Mono, monospace" font-size="${size}" pointer-events="none">${marks.join('')}</g>`;
}
// The plastic of a breadboard: its holes, the channel down the middle and the lines along the rails
function breadFace(board, cell, X, Y) {
  const W = board.cols * cell,
    holes = breadStrips(board).flatMap(s => s.cells),
    line = (y, colour, shift) =>
      `<path d="M${cell * 0.5} ${Y(y) + shift * cell}H${W - cell * 0.5}" stroke="${colour}" stroke-width="${cell * 0.08}"/>`;
  return (
    `<g class="breadboard"><rect y="${8 * cell + cell * 0.2}" width="${W}" height="${2 * cell - cell * 0.4}" fill="#cfccc2"/>` +
    line(RAILS.plus[0], '#c8463c', -0.42) +
    line(RAILS.minus[0], '#3566b8', 0.42) +
    line(RAILS.plus[1], '#c8463c', -0.42) +
    line(RAILS.minus[1], '#3566b8', 0.42) +
    holes
      .map(
        ([x, y]) =>
          `<rect x="${X(x) - cell * 0.17}" y="${Y(y) - cell * 0.17}" width="${cell * 0.34}" height="${cell * 0.34}" rx="${cell * 0.08}" fill="#4a4d52"/>`,
      )
      .join('') +
    '</g>'
  );
}
export function svg(
  doc,
  cat,
  { view = 'top', cell = 18, labels = true, erase = false, ruler: numbered = false, locks = false } = {},
) {
  const W = doc.board.cols * cell,
    H = doc.board.rows * cell,
    bread = doc.board.bread,
    // a breadboard has no solder side
    bottom = view === 'bottom' && !bread;
  const X = x => (bottom ? doc.board.cols - 1 - x : x) * cell + cell / 2,
    Y = y => y * cell + cell / 2;
  const colour = n => {
    if (!n) return '#9aa9bc';
    let h = 0;
    for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `hsl(${h} 72% 58%)`;
  };
  const o = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"${numbered ? ' overflow="visible"' : ''}>`,
    bread
      ? ''
      : `<defs><pattern id="pad" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.25}" fill="${bottom ? '#cfd5db' : '#c99c3f'}"/><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.11}" fill="#0d1f16"/></pattern></defs>`,
    `<rect width="${W}" height="${H}" rx="${cell * 0.5}" fill="${bread ? '#e4e1d8' : doc.board.strip ? (bottom ? '#a8794a' : '#c39a68') : '#17503a'}"/>`,
  ];
  if (doc.board.strip)
    for (const s of segments(doc)) {
      const a = X(bottom ? s.x1 : s.x0),
        b = X(bottom ? s.x0 : s.x1);
      o.push(
        `<rect x="${a - cell * 0.45}" y="${Y(s.y) - cell * 0.38}" width="${b - a + cell * 0.9}" height="${cell * 0.76}" rx="${cell * 0.08}" fill="${bottom ? '#d98b52' : '#a87d4c'}" fill-opacity="${bottom ? 1 : 0.45}"/>`,
      );
    }
  o.push(
    bread
      ? breadFace(doc.board, cell, X, Y)
      : doc.board.strip
        ? `<defs><pattern id="hole" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.13}" fill="#2a1a0c"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#hole)"/>`
        : `<rect width="${W}" height="${H}" fill="url(#pad)"/>`,
  );
  if (doc.board.strip)
    (doc.routes.cuts || []).forEach((c, i) => {
      const r = cell * 0.4,
        k = r * 0.55;
      if (c.between) {
        const x = (X(c.x) + X(c.x + 1)) / 2;
        o.push(
          `<g ${erase ? `class="cu" data-c="cut:${i}"` : ''}><path class="knife" d="M${x} ${Y(c.y) - r}v${2 * r}" stroke="#2a1a0c" stroke-width="${cell * 0.14}"/><path d="M${x} ${Y(c.y) - r}v${2 * r}" stroke="#ffd9a8" stroke-width="${cell * 0.05}"/></g>`,
        );
        return;
      }
      o.push(
        `<g ${erase ? `class="cu" data-c="cut:${i}"` : ''}><circle cx="${X(c.x)}" cy="${Y(c.y)}" r="${r}" fill="${bottom ? '#6b4a2a' : '#7d5a35'}" stroke="#2a1a0c" stroke-width="${cell * 0.05}"/><path d="M${X(c.x) - k} ${Y(c.y) - k}l${2 * k} ${2 * k}m0 ${-2 * k}l${-2 * k} ${2 * k}" stroke="#ffd9a8" stroke-width="${cell * 0.09}" stroke-linecap="round"/></g>`,
      );
    });
  mountsOf(doc.board).forEach(([x, y], i) =>
    o.push(
      `<g class="mount${erase ? ' cu' : ''}" data-c="mount:${i}"><rect x="${X(x) - cell * 1.45}" y="${Y(y) - cell * 1.45}" width="${cell * 2.9}" height="${cell * 2.9}" rx="${cell * 1.45}" fill="#000" fill-opacity=".32"/><circle cx="${X(x)}" cy="${Y(y)}" r="${((MOUNT.drill / 2 / PITCH) * cell).toFixed(2)}" fill="#0a0d11" stroke="#e8eef6" stroke-opacity=".75" stroke-width="${cell * 0.07}"/><title>${MOUNT.screw} mounting hole (${x},${y})</title></g>`,
    ),
  );
  if (bottom || view === 'both')
    for (const t of doc.routes.traces) {
      const pts = t.cells.map(c => X(c[0]) + ',' + Y(c[1])).join(' ');
      o.push(
        `<polyline points="${pts}" fill="none" stroke="#7d8791" stroke-width="${cell * 0.46}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${pts}" fill="none" stroke="#e9eef3" stroke-width="${cell * 0.26}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  // drawn over the parts, but a click there is meant for the part
  const wires = () => {
    for (const w of doc.routes.wires) {
      const l = `x1="${X(w.a[0])}" y1="${Y(w.a[1])}" x2="${X(w.b[0])}" y2="${Y(w.b[1])}" stroke-linecap="round" pointer-events="none"`;
      o.push(
        `<line ${l} stroke="#000" stroke-opacity=".4" stroke-width="${cell * 0.3}"/><line ${l} stroke="${bread ? wireColour(doc, w.net).hex : colour(w.net)}" stroke-width="${cell * 0.19}"/>`,
      );
    }
  };
  if (bottom) wires();
  if (!bottom) {
    for (const p of doc.parts) {
      const def = partDef(p, cat);
      if (!def) continue;
      const r = bodyRect(p, cat);
      const hit = `<rect class="hit" x="${(r.x0 + 0.5) * cell}" y="${(r.y0 + 0.5) * cell}" width="${(r.x1 - r.x0) * cell}" height="${(r.y1 - r.y0) * cell}" rx="4" fill="#000" fill-opacity="0"/>`;
      o.push(
        `<g data-ref="${p.ref}">${hit}<g transform="translate(${X(p.x)} ${Y(p.y)}) rotate(${(p.rot || 0) * 90})">${upright(artBody(def, cell, p.value), p.rot || 0)}</g>`,
      );
      for (const h of pinHoles(p, cat))
        o.push(
          `<circle data-pin="${h.id}" cx="${X(h.x)}" cy="${Y(h.y)}" r="${cell * 0.19}" fill="${h.pin === 1 ? '#fff3c4' : '#e7c15a'}" stroke="#3a2c08" stroke-width="1"><title>${h.id} ${h.name}</title></circle>`,
        );
      // parts kept in place get a dashed frame on screen; prints and pictures stay clean
      if (locks && p.fixed)
        o.push(
          `<rect class="kept" x="${(r.x0 + 0.5) * cell}" y="${(r.y0 + 0.5) * cell}" width="${(r.x1 - r.x0) * cell}" height="${(r.y1 - r.y0) * cell}" rx="4" fill="none" stroke="#ffe9ad" stroke-width="${cell * 0.09}" stroke-dasharray="${cell * 0.25} ${cell * 0.18}" pointer-events="none"/>`,
        );
      o.push('</g>');
    }
    wires();
    if (labels) {
      const known = doc.parts.filter(p => cat.get(p.id)),
        px = v => (v + 0.5) * cell,
        taken = [];
      const boxes = known.map(p => {
        const r = bodyRect(p, cat);
        return { x0: px(r.x0), y0: px(r.y0), x1: px(r.x1), y1: px(r.y1) };
      });
      known.forEach((p, i) => {
        const txt = p.ref + (p.value ? ' ' + p.value : ''),
          fs = cell * 0.48,
          at = placeLabel(boxes[i], txt.length * fs * 0.62 + 8, fs + 5, taken, boxes, W, H);
        o.push(
          `<g class="lbl-ref" pointer-events="none"><rect x="${at.x0}" y="${at.y0}" width="${at.x1 - at.x0}" height="${at.y1 - at.y0}" rx="3" fill="#0b0f14" fill-opacity=".82"/><text x="${at.x0 + 4}" y="${at.y1 - 4}" font-size="${fs}" fill="#ffe9ad" font-family="Plex Mono, monospace">${txt}</text></g>`,
        );
      });
    }
  }
  if (erase) {
    const hit = `fill="none" stroke="#ff6b5e" stroke-opacity="0" stroke-width="${cell * 0.7}" stroke-linecap="round" pointer-events="stroke"`;
    doc.routes.traces.forEach((t, i) =>
      o.push(
        `<polyline class="cu" data-c="trace:${i}" points="${t.cells.map(c => X(c[0]) + ',' + Y(c[1])).join(' ')}" ${hit}/>`,
      ),
    );
    doc.routes.wires.forEach((w, i) =>
      o.push(
        `<line class="cu" data-c="wire:${i}" x1="${X(w.a[0])}" y1="${Y(w.a[1])}" x2="${X(w.b[0])}" y2="${Y(w.b[1])}" ${hit}/>`,
      ),
    );
  }
  // outside the viewBox: the page leaves room for them, so a hole stays where it was
  if (numbered) o.push(ruler(doc.board, cell, X, Y));
  o.push('</svg>');
  return o.join('');
}
