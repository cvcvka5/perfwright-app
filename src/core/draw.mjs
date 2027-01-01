// Draws the board as SVG.
import { wirePaths } from './wirepath.mjs';
import { dimsOf } from './dims.mjs';
import { segments } from './copper.mjs';
import { BREAD, RAILS, breadStrips, rowName } from './breadboard.mjs';
import { WIRE_COLOURS, chosenColour, leadList, wireColour } from './cutlist.mjs';
import { PITCH, bodyRect, netMap, nameOf, pinHoles, partDef } from './doc.mjs';
import { MOUNT, mountsOf } from './mounts.mjs';
import { artBody } from './art.mjs';
import { esc } from './util.mjs';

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
  {
    view = 'top',
    cell = 18,
    labels = true,
    erase = false,
    pick = false,
    names = false,
    ruler: numbered = false,
    locks = false,
    tray = false,
  } = {},
) {
  const W = doc.board.cols * cell,
    H = doc.board.rows * cell,
    bread = doc.board.bread,
    // a breadboard has no solder side
    bottom = view === 'bottom' && !bread,
    // how far the board reaches past half a hole spacing from its outer holes
    past = bread ? 0 : (dimsOf(doc.board).border / PITCH - 0.5) * cell;
  const X = x => (bottom ? doc.board.cols - 1 - x : x) * cell + cell / 2,
    Y = y => y * cell + cell / 2;
  // parts on the case are drawn below the board, with their leads
  const band = tray ? caseBand(doc, cat, cell, X, Y, W, H + Math.max(0, past)) : null;
  const colour = n => {
    if (!n) return '#9aa9bc';
    let h = 0;
    for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `hsl(${h} 72% 58%)`;
  };
  const o = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + (band?.height || 0)}" width="${W}" height="${H + (band?.height || 0)}"${numbered || past > 0 ? ' overflow="visible"' : ''}>`,
    bread
      ? ''
      : `<defs><pattern id="pad" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.25}" fill="${bottom ? '#cfd5db' : '#c99c3f'}"/><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * 0.11}" fill="#0d1f16"/></pattern></defs>`,
    `<rect x="${-past}" y="${-past}" width="${W + 2 * past}" height="${H + 2 * past}" rx="${cell * 0.5}" fill="${bread ? '#e4e1d8' : doc.board.strip ? (bottom ? '#a8794a' : '#c39a68') : '#17503a'}"/>`,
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
  // the parts on the other side of the board are seen through it: faint and mirrored, so they read the right way
  // round from the side they are on, with a place to pick and move them by when the pointer is choosing
  for (const p of doc.parts) {
    const def = partDef(p, cat);
    if (!def || p.onCase || (p.side === 'bottom') === bottom) continue;
    const r = bodyRect(p, cat),
      // mirrored, and without markings, which would read backwards
      shape = upright(artBody(def, cell, p.value), p.rot || 0).replace(/<text[^>]*>[^<]*<\/text>/g, '');
    o.push(
      `<g opacity=".28" pointer-events="none" transform="translate(${X(p.x)} ${Y(p.y)}) scale(-1 1) rotate(${(p.rot || 0) * 90})">${shape}</g>`,
    );
    if (pick)
      o.push(
        `<g data-ref="${p.ref}"><rect class="hit" x="${Math.min(X(r.x0), X(r.x1))}" y="${(r.y0 + 0.5) * cell}" width="${(r.x1 - r.x0) * cell}" height="${(r.y1 - r.y0) * cell}" rx="4" fill="#000" fill-opacity="0" stroke="#e8eef6" stroke-opacity=".3" stroke-dasharray="3 3"/></g>`,
      );
  }
  if (bottom || view === 'both')
    for (const t of doc.routes.traces) {
      const pts = t.cells.map(c => X(c[0]) + ',' + Y(c[1])).join(' ');
      o.push(
        `<polyline points="${pts}" fill="none" stroke="#7d8791" stroke-width="${cell * 0.46}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${pts}" fill="none" stroke="#e9eef3" stroke-width="${cell * 0.26}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  // drawn over the parts, but a click there is meant for the part
  const lie = wirePaths(doc, cat).map(path => path.map(p => X(p[0]) + ',' + Y(p[1])).join(' '));
  const wires = () => {
    doc.routes.wires.forEach((w, i) => {
      const l = `points="${lie[i]}" fill="none" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"`;
      o.push(
        `<polyline ${l} stroke="#000" stroke-opacity=".4" stroke-width="${cell * 0.3}"/><polyline ${l} stroke="${bread ? wireColour(doc, w.net, w).hex : (WIRE_COLOURS[chosenColour(doc, w)] ?? colour(w.net))}" stroke-width="${cell * 0.19}"/>`,
      );
    });
  };
  // a lead takes clicks along its length, but a part or a pad over it comes first
  o.push(band?.under || '');
  // the parts on the side in view, solid, with their pins
  for (const p of doc.parts) {
    const def = partDef(p, cat);
    if (!def || p.onCase || (p.side === 'bottom') !== bottom) continue;
    const r = bodyRect(p, cat),
      at = Math.min(X(r.x0), X(r.x1));
    const hit = `<rect class="hit" x="${at}" y="${(r.y0 + 0.5) * cell}" width="${(r.x1 - r.x0) * cell}" height="${(r.y1 - r.y0) * cell}" rx="4" fill="#000" fill-opacity="0"/>`;
    o.push(
      `<g data-ref="${p.ref}">${hit}<g transform="translate(${X(p.x)} ${Y(p.y)}) rotate(${(p.rot || 0) * 90})">${upright(artBody(def, cell, p.value), p.rot || 0)}</g>`,
    );
    if (!bottom)
      for (const h of pinHoles(p, cat))
        o.push(
          `<circle data-pin="${h.id}" cx="${X(h.x)}" cy="${Y(h.y)}" r="${cell * 0.19}" fill="${h.pin === 1 ? '#fff3c4' : '#e7c15a'}" stroke="#3a2c08" stroke-width="1"><title>${h.id} ${h.name}</title></circle>`,
        );
    // parts kept in place get a dashed frame on screen; prints and pictures stay clean
    if (locks && p.fixed)
      o.push(
        `<rect class="kept" x="${at}" y="${(r.y0 + 0.5) * cell}" width="${(r.x1 - r.x0) * cell}" height="${(r.y1 - r.y0) * cell}" rx="4" fill="none" stroke="#ffe9ad" stroke-width="${cell * 0.09}" stroke-dasharray="${cell * 0.25} ${cell * 0.18}" pointer-events="none"/>`,
      );
    o.push('</g>');
  }
  wires();
  // tags belong to the component side, notes are written on both
  if (labels) o.push(...writing(doc, cat, cell, X, Y, W, H, bottom));
  o.push(...padMarks(doc, cat, cell, X, Y, bottom, labels, pick), band?.svg || '');
  if (erase || pick) {
    const cu = erase ? 'class="cu"' : 'class="run"',
      hit = `fill="none" stroke="#ff6b5e" stroke-opacity="0" stroke-width="${cell * 0.7}" stroke-linecap="round" pointer-events="stroke"`;
    // choosing with the pointer must not get in the way of the pins: the targets have a hole at each one
    const free = pick && !erase && !bottom;
    if (free) {
      const r = cell * 0.24,
        holes = doc.parts
          .filter(p => cat.get(p.id) && !p.onCase)
          .flatMap(p => pinHoles(p, cat))
          .map(h => `M${X(h.x) - r} ${Y(h.y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`);
      o.push(
        `<clipPath id="between-pins"><path clip-rule="evenodd" d="M${-cell} ${-cell}H${W + cell}V${H + cell}H${-cell}z${holes.join('')}"/></clipPath><g clip-path="url(#between-pins)">`,
      );
    }
    // only copper that is on screen can be clicked
    (erase || bottom || view === 'both' ? doc.routes.traces : []).forEach((t, i) =>
      o.push(
        `<polyline ${cu} data-c="trace:${i}" points="${t.cells.map(c => X(c[0]) + ',' + Y(c[1])).join(' ')}" ${hit}/>`,
      ),
    );
    doc.routes.wires.forEach((w, i) => o.push(`<polyline ${cu} data-c="wire:${i}" points="${lie[i]}" ${hit}/>`));
    if (free) o.push('</g>');
  }
  // the pins are drawn here above the copper on the solder side, and those of the parts on the other side take
  // clicks here on either side
  if (pick)
    for (const p of doc.parts) {
      if (!cat.get(p.id) || p.onCase) continue;
      const own = (p.side === 'bottom') === bottom;
      if (!bottom && own) continue; // on the component side the head of the pin was drawn with its part
      for (const h of pinHoles(p, cat))
        o.push(
          `<circle data-pin="${h.id}" cx="${X(h.x)}" cy="${Y(h.y)}" r="${cell * 0.19}" fill="${own ? (h.pin === 1 ? '#fff3c4' : '#e7c15a') : '#000'}" ${own ? 'stroke="#3a2c08" stroke-width="1"' : 'fill-opacity="0"'}><title>${h.id} ${h.name}</title></circle>`,
        );
    }
  if (pick && bottom)
    for (const p of doc.parts) {
      if (!cat.get(p.id) || p.onCase) continue;
      o.push(
        `<text x="${X(p.x)}" y="${Y(p.y) - cell * 0.42}" text-anchor="middle" font-size="${cell * 0.4}" fill="#ffe9ad" stroke="#0b0f14" stroke-width="${cell * 0.12}" paint-order="stroke" font-family="Plex Mono, monospace" pointer-events="none">${esc(nameOf(p))}</text>`,
      );
    }
  if (names && cell >= 14)
    for (const p of doc.parts) if (cat.get(p.id) && !p.onCase) o.push(pinNames(p, cat, cell, X, Y, bottom));
  // outside the viewBox: the page leaves room for them, so a hole stays where it was
  if (numbered) o.push(ruler(doc.board, cell, X, Y));
  o.push('</svg>');
  return o.join('');
}
// Name tags and notes. A tag or note moved by hand stays put; the other tags keep clear of it.
function writing(doc, cat, cell, X, Y, W, H, bottom) {
  const inside = (x0, y0, w, h) => {
      const x = Math.max(0, Math.min(W - w, x0)),
        y = Math.max(0, Math.min(H - h, y0));
      return { x0: x, y0: y, x1: x + w, y1: y + h };
    },
    sized = (text, fs) => [text.length * fs * 0.62 + 8, fs + 5];
  const box = (kind, at, text, fs, fill, ink, edge = '') =>
    `<g ${kind} pointer-events="none"><rect x="${at.x0}" y="${at.y0}" width="${at.x1 - at.x0}" height="${at.y1 - at.y0}" rx="3" fill="${fill}"${edge}/><text x="${at.x0 + 4}" y="${at.y1 - 4}" font-size="${fs}" fill="${ink}" font-family="Plex Mono, monospace">${esc(text)}</text></g>`;
  const notes = (doc.notes || []).map((n, i) => {
    const fs = cell * 0.55,
      [w, h] = sized(n.text, fs),
      at = inside(X(n.x) - w / 2, Y(n.y) - h / 2, w, h);
    return { at, svg: box(`class="note" data-note="${i}"`, at, n.text, fs, '#fff6d8', '#14100a', ' stroke="#3a2c08"') };
  });
  if (bottom) return notes.map(n => n.svg);
  const known = doc.parts.filter(p => cat.get(p.id) && !p.onCase),
    px = v => (v + 0.5) * cell,
    bodies = known.map(p => {
      const r = bodyRect(p, cat);
      return { x0: px(r.x0), y0: px(r.y0), x1: px(r.x1), y1: px(r.y1) };
    }),
    fs = cell * 0.48,
    text = p => nameOf(p) + (p.value ? ' ' + p.value : ''),
    moved = p => inside((p.x + p.tag[0]) * cell, (p.y + p.tag[1]) * cell, ...sized(text(p), fs)),
    fixed = new Map(known.filter(p => p.tag).map(p => [p, moved(p)])),
    taken = [...notes.map(n => n.at), ...fixed.values()];
  const tags = known.map((p, i) => {
    const at = fixed.get(p) || placeLabel(bodies[i], ...sized(text(p), fs), taken, bodies, W, H);
    return box(`class="lbl-ref" data-tag="${p.ref}"`, at, text(p), fs, 'rgba(11,15,20,.82)', '#ffe9ad');
  });
  return [...tags, ...notes.map(n => n.svg)];
}
// The pads of the flying leads: a ring in the colour of the wire, marked with the pin it goes to.
// The name of every pin, small and inside the part, for parts where the pins are not told apart by their shape.
function pinNames(p, cat, cell, X, Y, bottom) {
  const def = partDef(p, cat),
    holes = pinHoles(p, cat);
  if (holes.length < 3) return '';
  const body = bodyRect(p, cat),
    midX = (X(body.x0) + X(body.x1 - 1)) / 2,
    midY = (Y(body.y0) + Y(body.y1 - 1)) / 2,
    // pins in columns are named beside them, pins in rows above or below
    columns = new Set(holes.map(h => h.x)).size < new Set(holes.map(h => h.y)).size,
    fs = cell * 0.4,
    // two rows of pins right next to each other are named away from each other, or the names would cross
    rows = [...new Set(holes.map(h => h.y))].sort((a, b) => a - b),
    tight = rows.length === 2 && rows[1] - rows[0] <= 2;
  const named = holes.map(h => {
    const name = esc(
        String(def.pins.find(q => q.n === h.pin)?.name ?? h.name)
          .split('/')[0]
          .slice(0, 6),
      ),
      x = X(h.x),
      y = Y(h.y);
    if (columns) {
      const right = x <= midX;
      return `<text x="${x + (right ? 1 : -1) * cell * 0.3}" y="${y + fs * 0.35}" text-anchor="${right ? 'start' : 'end'}">${name}</text>`;
    }
    const up = tight ? h.y === rows[0] : y >= midY;
    return `<text transform="translate(${x + fs * 0.35} ${y + (up ? -1 : 1) * cell * 0.3}) rotate(-90)" text-anchor="${up ? 'start' : 'end'}">${name}</text>`;
  });
  return `<g class="pin-names" font-family="Plex Mono, monospace" font-size="${fs}" fill="#fff" fill-opacity="${bottom ? 0.6 : 0.85}" stroke="#0b0f14" stroke-opacity=".7" stroke-width="${fs * 0.28}" paint-order="stroke" pointer-events="none">${named.join('')}</g>`;
}
function padMarks(doc, cat, cell, X, Y, bottom, labels, pick) {
  const nm = netMap(doc),
    fs = cell * 0.4;
  return doc.parts
    .filter(p => p.onCase && cat.get(p.id))
    .flatMap(p => pinHoles(p, cat))
    .map(h => {
      const hex = wireColour(doc, nm.get(h.id) || '').hex,
        x = X(h.x),
        y = Y(h.y),
        // above the pad, but below it in the top row, where there is no room above
        text = labels
          ? `<text x="${x}" y="${h.y ? y - cell * 0.42 : y + cell * 0.66}" text-anchor="middle" font-size="${fs}" fill="#ffe9ad" stroke="#0b0f14" stroke-width="${fs * 0.3}" paint-order="stroke" font-family="Plex Mono, monospace" pointer-events="none">${h.id}</text>`
          : '';
      // the solder side shows where to solder, but clicks and drags belong to the component side
      const hooks = bottom && !pick ? '' : ` data-pin="${h.id}" data-pad="${h.id}"`;
      return `<circle class="pad" cx="${x}" cy="${y}" r="${cell * 0.36}" fill="#0b0f14" stroke="#e8eef6" stroke-width="${cell * 0.06}"/><circle${hooks} cx="${x}" cy="${y}" r="${cell * 0.25}" fill="${hex}"><title>Pad of ${h.id} ${h.name}</title></circle>${text}`;
    });
}
// The wiring view: one card for each part on the case, in rows as wide as the board, every pin a lug, and a lead
// from each pad to its lug with its length. Returns { svg, height } or null when no part is on the case.
function caseBand(doc, cat, cell, X, Y, W, H) {
  const parts = doc.parts.filter(p => p.onCase && cat.get(p.id));
  if (!parts.length) return null;
  const leads = leadList(doc, cat),
    nm = netMap(doc),
    fs = cell * 0.46,
    gap = cell * 0.6,
    lug = cell * 1.9, // from one lug to the next
    tall = cell * 4.6;
  // cards stand under their pads where they can, so leads cross less
  const middle = p => {
    const pads = pinHoles(p, cat);
    return pads.length ? pads.reduce((sum, h) => sum + X(h.x), 0) / pads.length : W;
  };
  const cards = parts
    .map(part => {
      const def = cat.get(part.id),
        title = part.ref + (part.value ? ' ' + part.value : ''),
        width = Math.min(W - 2 * gap, Math.max(def.pins.length * lug + gap, title.length * fs * 0.65 + gap, cell * 5));
      return { part, def, title, width };
    })
    .sort((a, b) => middle(a.part) - middle(b.part));
  let x = gap,
    row = 0;
  for (const card of cards) {
    if (x + card.width > W - gap + 0.5 && x > gap) {
      x = gap;
      row++;
    }
    Object.assign(card, { x, y: H + cell * 3 + row * (tall + cell * 1.4) });
    x += card.width + gap;
  }
  const n = v => +v.toFixed(1),
    lines = [],
    grips = [], // under pads and cards, so a lead never takes a click meant for them
    boxes = cards.map(({ part, def, title, width, x, y }) => {
      const step = width / def.pins.length;
      const lugs = def.pins.map((pin, i) => {
        const id = `${part.ref}.${pin.n}`,
          px = x + step * (i + 0.5),
          py = y + cell * 0.8,
          lead = leads.find(l => l.ref === part.ref && l.pin === pin.n);
        if (lead) {
          const [ax, ay] = [X(lead.pad[0]), Y(lead.pad[1])],
            path = `M${n(ax)} ${n(ay)}C${n(ax)} ${n(Math.max(ay, H) + cell)} ${n(px)} ${n(py - cell * 3.5)} ${n(px)} ${n(py)}`,
            look = 'fill="none" stroke-linecap="round" pointer-events="none"';
          if (lead.net)
            grips.push(
              `<path d="${path}" data-lead="${esc(lead.net)}" fill="none" stroke="transparent" stroke-width="${cell * 0.6}" pointer-events="stroke"><title>Lead of ${id}, net ${esc(lead.net)}</title></path>`,
            );
          lines.push(
            `<path d="${path}" ${look} stroke="#c9d3df" stroke-opacity=".55" stroke-width="${cell * 0.24}"/><path class="lead" d="${path}" ${look} stroke="${lead.colour.hex}" stroke-width="${cell * 0.15}"/>`,
          );
        }
        const length = lead ? `${lead.length} mm` : nm.has(id) ? 'no lead' : '';
        return `<circle data-pin="${id}" cx="${n(px)}" cy="${n(py)}" r="${cell * 0.3}" fill="#e7c15a" stroke="#3a2c08" stroke-width="1"><title>${id} ${pin.name}</title></circle><text x="${n(px)}" y="${n(py + cell * 0.95)}" text-anchor="middle" font-size="${n(fs * 0.9)}" fill="#e8eef6">${esc(pin.name)}</text><text x="${n(px)}" y="${n(py + cell * 1.7)}" text-anchor="middle" font-size="${n(fs * 0.8)}" fill="${lead || !length ? '#9fb0c3' : '#ff8d80'}">${length}</text>`;
      });
      return `<g data-ref="${part.ref}"><rect class="hit" x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(tall)}" rx="${n(cell * 0.4)}" fill="#1a2430"/><g font-family="Plex Mono, monospace">${lugs.join('')}<text x="${n(x + width / 2)}" y="${n(y + tall - cell * 0.55)}" text-anchor="middle" font-size="${n(fs)}" fill="#ffe9ad">${esc(title)}</text></g></g>`;
    });
  const height = cell * 3 + (row + 1) * (tall + cell * 1.4);
  return {
    height,
    under: grips.join(''),
    // the boxes first, so leads run over them and end on their lugs
    svg: `<g class="tray"><text x="${gap}" y="${n(H + cell * 1.3)}" font-size="${n(fs)}" font-family="Plex Mono, monospace" fill="currentColor">On the case</text>${boxes.join('')}${lines.join('')}</g>`,
  };
}
