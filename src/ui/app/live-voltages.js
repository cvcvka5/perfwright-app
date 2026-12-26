// Copper coloured by voltage, and the label at the probed pin.

let showVolts = true,
  probe = null;
// grey at ground, then blue through green and amber to red at the highest supply
const voltColour = (v, top) =>
  Math.abs(v) < 0.06 ? '#6d7c90' : v < 0 ? '#b07cff' : `hsl(${Math.round(215 - 215 * Math.min(1, v / top))} 90% 60%)`;
function liveCopper(v) {
  if (!showVolts) return '';
  const top = Math.max(1, ...Object.values(simNet.nodes).map(k => v[k] || 0)),
    at = c => cx(c[0]) + ',' + cy(c[1]),
    col = n => (simNet.nodes[n] === undefined ? null : voltColour(v[simNet.nodes[n]] || 0, top)),
    line = (pts, c, w) =>
      `<polyline points="${pts}" fill="none" stroke="#05080c" stroke-width="${w * 1.7}"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
  return `<g stroke-linecap="round" stroke-linejoin="round" opacity=".9">${doc.routes.traces
    .map(t => {
      const c = col(t.net);
      return c ? line(t.cells.map(at).join(' '), c, CELL * 0.2) : '';
    })
    .join('')}${wirePaths(doc, cat)
    .map((path, i) => {
      const c = col(doc.routes.wires[i].net);
      return c ? line(path.map(at).join(' '), c, CELL * 0.16) : '';
    })
    .join('')}</g>`;
}
function probeTag(v) {
  if (!probe) return '';
  const p = allPins(doc, cat).find(q => q.id === probe),
    k = simNet.holes[probe];
  if (!p) return '';
  const net = netMap(doc).get(probe),
    text = `${probe} ${p.name}${net ? ` · ${net}` : ''}  ${k === undefined && !(net in simNet.nodes) ? 'not simulated' : (v[k ?? simNet.nodes[net]] || 0).toFixed(2) + ' V'}`,
    w = text.length * 7.3 + 16,
    x = Math.max(2, Math.min(doc.board.cols * CELL - w - 2, cx(p.x) - w / 2)),
    y = cy(p.y) - CELL * 0.6 - 26 < 0 ? cy(p.y) + CELL * 0.6 : cy(p.y) - CELL * 0.6 - 24;
  return `<g><circle cx="${cx(p.x)}" cy="${cy(p.y)}" r="${CELL * 0.36}" fill="none" stroke="#fff" stroke-width="2"/><rect x="${x}" y="${y}" width="${w}" height="24" rx="6" fill="${INK.bg}" stroke="${INK.info}"/><text x="${x + 8}" y="${y + 16}" font-size="12" fill="${INK.t}" font-family="Plex Mono, monospace">${esc(text)}</text></g>`;
}
function markRan() {
  const h = circuitHash(doc);
  if (doc.ran === h) return;
  doc = { ...doc, ran: h };
  save();
  drawFlow();
}
