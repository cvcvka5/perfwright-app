// How good a placement is: wire length, overlaps and parts off the board.
import { allPins, bodyRect, pinHoles } from './doc.mjs';
import { bodyMeetsScrew, underScrew } from './mounts.mjs';
import { key } from './util.mjs';

export function hpwl(doc, cat) {
  const pins = new Map(allPins(doc, cat).map(p => [p.id, p]));
  let s = 0;
  for (const n of doc.nets) {
    const ps = n.pins.map(i => pins.get(i)).filter(Boolean);
    if (ps.length < 2) continue;
    const xs = ps.map(p => p.x),
      ys = ps.map(p => p.y);
    s += Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
  }
  return s;
}
export function layoutPenalty(doc, cat) {
  let pen = 0;
  const rects = doc.parts.map(p => bodyRect(p, cat));
  const seen = new Set(),
    body = doc.parts.map(p => !p.onCase); // a case part has pads, no body
  doc.parts.forEach((p, i) => {
    for (const h of pinHoles(p, cat)) {
      const k = key(h.x, h.y);
      if (seen.has(k)) pen += 12;
      seen.add(k);
      rects.forEach((r, j) => {
        if (j !== i && body[j] && h.x > r.x0 + 0.05 && h.x < r.x1 - 0.05 && h.y > r.y0 + 0.05 && h.y < r.y1 - 0.05)
          pen += 6;
      });
    }
  });
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    pen +=
      Math.max(0, -r.x0) + Math.max(0, -r.y0) + Math.max(0, r.x1 - doc.board.cols) + Math.max(0, r.y1 - doc.board.rows);
    const hs = pinHoles(doc.parts[i], cat);
    for (const h of hs) if (underScrew(doc.board, h.x, h.y)) pen += 12;
    for (const h of hs) if (h.x < 0 || h.y < 0 || h.x >= doc.board.cols || h.y >= doc.board.rows) pen += 2;
    if (!body[i]) continue;
    if (bodyMeetsScrew(doc.board, r)) pen += 12;
    for (let j = i + 1; j < rects.length; j++) {
      if (!body[j]) continue;
      const a = rects[i],
        b = rects[j];
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0),
        oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ox > 0.05 && oy > 0.05) pen += ox * oy + 3;
      else if (ox > -1 && oy > -1) pen += 0.4;
    }
  }
  return pen;
}
