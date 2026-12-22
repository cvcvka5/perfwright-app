// Draws curves with a scale, for the scope and for numbers from the serial port.

const CURVE_COLOURS = ['#4cc38a', '#f0b94b', '#67b0ff', '#ff8fa3', '#c79bff', '#67d3d9'];
// a round step that gives at most `most` lines
function niceStep(range, most) {
  const raw = range / most || 1,
    power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map(k => k * power).find(step => step >= raw);
}
// curves: [{ colour, points: [[x, y], ...] }], x in x0..x1. A null y leaves a gap. sayX(x) labels the time axis.
function drawChart(canvas, curves, { x0, x1, sayX, floor = null }) {
  const scale = devicePixelRatio || 1,
    w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
  }
  const g = canvas.getContext('2d');
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, w, h);
  let low = floor ?? Infinity,
    high = floor === null ? -Infinity : floor + 1;
  for (const { points } of curves)
    for (const [, y] of points)
      if (y !== null) {
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
  if (!(high >= low)) return;
  const pad = (high - low) * 0.08 || 1;
  low -= pad;
  high += pad;
  const left = 34,
    bottom = 16,
    X = x => left + ((x - x0) / (x1 - x0 || 1)) * (w - left - 4),
    Y = y => 4 + (1 - (y - low) / (high - low)) * (h - bottom - 4);
  g.font = "10px 'Plex Mono', monospace";
  g.fillStyle = '#9aa9bc';
  g.strokeStyle = '#2b3542';
  g.lineWidth = 1;
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  const step = niceStep(high - low, Math.max(2, h / 34));
  for (let y = Math.ceil(low / step) * step; y <= high; y += step) {
    g.beginPath();
    g.moveTo(left, Y(y));
    g.lineTo(w, Y(y));
    g.stroke();
    g.fillText(String(+y.toPrecision(4)), left - 4, Y(y));
  }
  if (sayX) {
    g.textAlign = 'center';
    const stepX = niceStep(x1 - x0, Math.max(2, (w - left) / 70));
    for (let x = Math.ceil(x0 / stepX) * stepX; x <= x1 + stepX / 1e6; x += stepX)
      if (X(x) > left + 12 && X(x) < w - 14) g.fillText(sayX(x), X(x), h - 7);
  }
  g.lineWidth = 1.6;
  g.lineJoin = 'round';
  for (const { colour, points } of curves) {
    g.strokeStyle = colour;
    g.beginPath();
    let down = false;
    for (const [x, y] of points) {
      if (y === null) {
        down = false;
        continue;
      }
      g[down ? 'lineTo' : 'moveTo'](X(x), Y(y));
      down = true;
    }
    g.stroke();
  }
}
const legend = (names, values) =>
  names
    .map(
      (name, i) =>
        `<span><i style="background:${CURVE_COLOURS[i]}"></i>${esc(name)}${values ? ` <b>${values[i]}</b>` : ''}</span>`,
    )
    .join('');
