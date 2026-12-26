// Pointing at a pin or a net name lights up everything on that net.

let traced = null;
function traceNet(name) {
  const s = S();
  if (!s || view === 'schematic') return;
  if (name === traced && s.querySelector('#trace')) return;
  traced = name;
  s.querySelector('#trace')?.remove();
  if (!name) return;
  markNet(s, name, 'trace');
}
// lights up one net on the board; `id` keeps the chosen one apart from the one pointed at
function markNet(s, name, id = 'selnet') {
  const g = document.createElementNS(NS, 'g'),
    w = CELL * 0.22;
  g.id = id;
  g.dataset.net = name;
  g.setAttribute('pointer-events', 'none');
  const at = c => cx(c[0]) + ',' + cy(c[1]),
    pins = new Set(doc.nets.find(n => n.name === name)?.pins || []);
  g.innerHTML = `<g fill="none" stroke="#ffe08a" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity=".95">${doc.routes.traces
    .filter(t => t.net === name)
    .map(t => `<polyline points="${t.cells.map(at).join(' ')}"/>`)
    .join('')}${wirePaths(doc, cat)
    .filter((path, i) => doc.routes.wires[i].net === name)
    .map(path => `<polyline points="${path.map(at).join(' ')}" stroke-dasharray="${w * 2} ${w * 1.6}"/>`)
    .join('')}${allPins(doc, cat)
    .filter(p => pins.has(p.id))
    .map(p => `<circle cx="${cx(p.x)}" cy="${cy(p.y)}" r="${CELL * 0.36}" stroke-width="${w * 0.8}"/>`)
    .join('')}</g>`;
  s.appendChild(g);
}
$('stage').addEventListener('mousemove', e => {
  if (drag || box || armed || from || view === 'schematic') return;
  const id = e.target.closest?.('[data-pin]')?.dataset.pin;
  if (tab === 'sim') {
    probe = id || null;
    return;
  }
  if (tab !== 'guide') traceNet(id ? netMap(doc).get(id) || null : null);
});
$('stage').addEventListener('mouseleave', () => {
  probe = null;
  if (traced) traceNet(null);
});
$('panel').addEventListener('mouseover', e => {
  if (tab === 'nets') traceNet(e.target.closest('[data-net]')?.dataset.net || null);
});
$('panel').addEventListener('mouseleave', () => {
  if (tab === 'nets') traceNet(null);
});
