// Straightens a photo of the soldered board so it can be laid over the plan, and lists the places worth a close look.
import { neighbours } from './bench.mjs';

// The perspective that takes four points to four others, as [a, b, c, d, e, f, g, h]:
// x' = (ax + by + c) / (gx + hy + 1), y' = (dx + ey + f) / (gx + hy + 1). Null when the points do not span an area.
export function perspective(from, to) {
  const m = [];
  from.forEach(([x, y], i) => {
    const [u, v] = to[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let i = 0; i < 8; i++) {
    let p = i;
    for (let r = i + 1; r < 8; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    if (Math.abs(m[p][i]) < 1e-9) return null;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < 8; r++)
      if (r !== i) {
        const k = m[r][i] / m[i][i];
        for (let c = i; c < 9; c++) m[r][c] -= k * m[i][c];
      }
  }
  return m.map((r, i) => r[8] / r[i]);
}
export const through = (h, x, y) => {
  const w = h[6] * x + h[7] * y + 1;
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
};
// true when the corners go round without crossing, so the photo is not folded
export function spans(q) {
  const turn = q.map((a, i) => {
    const b = q[(i + 1) % 4],
      c = q[(i + 2) % 4];
    return Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]));
  });
  return turn[0] !== 0 && turn.every(t => t === turn[0]);
}

// src: { data, width, height } with four bytes per pixel. h takes a pixel of the result to a place in src.
export function straighten(src, h, width, height) {
  const out = new Uint8ClampedArray(width * height * 4),
    { data, width: w, height: t } = src;
  for (let y = 0, o = 0; y < height; y++)
    for (let x = 0; x < width; x++, o += 4) {
      const [u, v] = through(h, x + 0.5, y + 0.5),
        px = u - 0.5,
        py = v - 0.5,
        x0 = Math.floor(px),
        y0 = Math.floor(py);
      if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= t - 1) continue;
      const fx = px - x0,
        fy = py - y0,
        a = (y0 * w + x0) * 4,
        b = a + w * 4;
      for (let c = 0; c < 3; c++)
        out[o + c] =
          (data[a + c] * (1 - fx) + data[a + 4 + c] * fx) * (1 - fy) +
          (data[b + c] * (1 - fx) + data[b + 4 + c] * fx) * fy;
      out[o + 3] = 255;
    }
  return out;
}

// Where to look: solder that has to join two holes, and neighbouring holes that must stay apart.
export function lookAt(doc, cat) {
  const joined = doc.routes.traces.map(t => ({
    kind: 'join',
    cells: t.cells,
    text: `${t.net || 'This net'}: solder joins these ${t.cells.length} holes without a gap.`,
  }));
  const cuts = (doc.routes.cuts || []).map(c => ({
    kind: 'cut',
    cells: [[c.x, c.y]],
    text: 'The strip is cut through here.',
  }));
  return [
    ...neighbours(doc, cat).map(n => ({
      kind: 'apart',
      cells: n.cells,
      text: `${n.nets[0]} and ${n.nets[1]} must not touch.`,
    })),
    ...cuts,
    ...joined,
  ];
}
