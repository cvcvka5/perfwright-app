// What ties the parts of the app together: the progress bar, net tracing, live voltages and readings.
// Inlined into index.html by scripts/build.mjs, so it shares that script's scope.

// ---- progress bar ----
const stepsNow = () => [...guide(doc, cat).steps, ...testPlan(doc, cat, benchKey === circuitKey() ? benchGood?.volts : null)];
const FLOW_GO = {
  place: () => { if ($('gallery').hidden) $('demos').click(); }, wire: () => { if (doc.nets.length && !lvs(doc, cat).ok) $('route').click(); else setTab('nets'); }, check: () => setTab('checks'), sim: () => setTab('sim'), build: () => setTab('guide'),
  test: () => { setTab('guide'); loadBench().finally(() => { const all = steps(), i = all.findIndex(s => /^(Test|Before power|Power on)$/.test(s.phase) && !isDone(s)); if (i >= 0) goStep(i); }); },
};
function drawFlow() {
  const all = progress(doc, cat, stepsNow()), cur = all.find(s => s.state === 'now' || s.state === 'bad');
  $('flow').innerHTML = `<ol>${all.map((s, i) => `<li><button data-flow="${s.key}" class="${s.state}" title="${esc(s.label + ': ' + s.hint)}" ${s === cur ? 'aria-current="step"' : ''}><i>${s.state === 'done' ? ic('check') : s.state === 'bad' ? '!' : i + 1}</i><span>${s.label}</span></button></li>`).join('')}</ol><p>${cur ? esc(cur.hint) : 'Finished. Well done.'}</p>`;
}
$('flow').onclick = e => { const k = e.target.closest('[data-flow]')?.dataset.flow; if (k) FLOW_GO[k](); };

// ---- tracing a net: point at a pin or a name and everything on that net lights up ----
let traced = null;
function traceNet(name) {
  const s = S(); if (!s || view === 'schematic') return; if (name === traced && s.querySelector('#trace')) return; traced = name; s.querySelector('#trace')?.remove(); if (!name) return;
  const g = document.createElementNS(NS, 'g'), w = CELL * .22; g.id = 'trace'; g.setAttribute('pointer-events', 'none'); const at = c => cx(c[0]) + ',' + cy(c[1]), pins = new Set(doc.nets.find(n => n.name === name)?.pins || []);
  g.innerHTML = `<g fill="none" stroke="#ffe08a" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity=".95">${doc.routes.traces.filter(t => t.net === name).map(t => `<polyline points="${t.cells.map(at).join(' ')}"/>`).join('')}${doc.routes.wires.filter(t => t.net === name).map(t => `<polyline points="${at(t.a)} ${at(t.b)}" stroke-dasharray="${w * 2} ${w * 1.6}"/>`).join('')}${allPins(doc, cat).filter(p => pins.has(p.id)).map(p => `<circle cx="${cx(p.x)}" cy="${cy(p.y)}" r="${CELL * .36}" stroke-width="${w * .8}"/>`).join('')}</g>`;
  s.appendChild(g);
}
$('stage').addEventListener('mousemove', e => {
  if (drag || box || armed || from || view === 'schematic') return; const id = e.target.closest?.('[data-pin]')?.dataset.pin;
  if (tab === 'sim') { probe = id || null; return; } if (tab !== 'guide') traceNet(id ? netMap(doc).get(id) || null : null);
});
$('stage').addEventListener('mouseleave', () => { probe = null; if (traced) traceNet(null); });
$('panel').addEventListener('mouseover', e => { if (tab === 'nets') traceNet(e.target.closest('[data-net]')?.dataset.net || null); });
$('panel').addEventListener('mouseleave', () => { if (tab === 'nets') traceNet(null); });

// ---- voltages on the copper ----
let showVolts = true, probe = null;
// grey at ground, then blue through green and amber to red at the highest supply
const voltColour = (v, top) => Math.abs(v) < .06 ? '#6d7c90' : v < 0 ? '#b07cff' : `hsl(${Math.round(215 - 215 * Math.min(1, v / top))} 90% 60%)`;
function liveCopper(v) {
  if (!showVolts) return ''; const top = Math.max(1, ...Object.values(simNet.nodes).map(k => v[k] || 0)), at = c => cx(c[0]) + ',' + cy(c[1]), col = n => simNet.nodes[n] === undefined ? null : voltColour(v[simNet.nodes[n]] || 0, top), line = (pts, c, w) => `<polyline points="${pts}" fill="none" stroke="#05080c" stroke-width="${w * 1.7}"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
  return `<g stroke-linecap="round" stroke-linejoin="round" opacity=".9">${doc.routes.traces.map(t => { const c = col(t.net); return c ? line(t.cells.map(at).join(' '), c, CELL * .2) : ''; }).join('')}${doc.routes.wires.map(w => { const c = col(w.net); return c ? line(at(w.a) + ' ' + at(w.b), c, CELL * .16) : ''; }).join('')}</g>`;
}
function probeTag(v) {
  if (!probe) return ''; const p = allPins(doc, cat).find(q => q.id === probe), k = simNet.holes[probe]; if (!p) return ''; const net = netMap(doc).get(probe), text = `${probe} ${p.name}${net ? ` · ${net}` : ''}  ${k === undefined && !(net in simNet.nodes) ? 'not simulated' : (v[k ?? simNet.nodes[net]] || 0).toFixed(2) + ' V'}`, w = text.length * 7.3 + 16, x = Math.max(2, Math.min(doc.board.cols * CELL - w - 2, cx(p.x) - w / 2)), y = cy(p.y) - CELL * .6 - 26 < 0 ? cy(p.y) + CELL * .6 : cy(p.y) - CELL * .6 - 24;
  return `<g><circle cx="${cx(p.x)}" cy="${cy(p.y)}" r="${CELL * .36}" fill="none" stroke="#fff" stroke-width="2"/><rect x="${x}" y="${y}" width="${w}" height="24" rx="6" fill="#0e1116" stroke="#67b0ff"/><text x="${x + 8}" y="${y + 16}" font-size="12" fill="#e8eef6" font-family="Plex Mono, monospace">${esc(text)}</text></g>`;
}
function markRan() { const h = circuitHash(doc); if (doc.ran === h) return; doc = { ...doc, ran: h }; save(); drawFlow(); }

// ---- meter readings: one list for Build and the fault finder, saved with the project ----
const readingsNow = () => doc.readings || {};
function setReading(net, v) { const r = { ...readingsNow() }; if (v === null) delete r[net]; else r[net] = v; doc = { ...doc, readings: r }; save(); }
const parseVolts = s => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : null; };
const agrees = (net, volts) => mismatch({ [net]: readingsNow()[net] }, volts) < 0.05;
function meterRow(net) {
  const good = benchGood?.volts, r = readingsNow()[net], known = r !== undefined && good?.[net];
  return `<div class="row meterin"><label>You read<input id="reading" data-meter="${esc(net)}" value="${typeof r === 'number' ? r : ''}" inputmode="decimal" placeholder="V"></label><label><input type="checkbox" data-meter-moves="${esc(net)}" ${r === 'moving' ? 'checked' : ''}>it moves</label></div>${!known ? '' : agrees(net, good) ? note('ok', 'That is right.') : note('error', `<b>That is not right</b>A good board reads ${esc(sayVolts(good[net]))} here.<br><button data-hunt>${ic('stethoscope')}Find the fault</button>`)}`;
}
function meterDone(net) { if (benchGood && agrees(net, benchGood.volts)) { setDone(steps()[buildAt], true); toast(`${net} is right.`); } render(); $('panel').querySelector('.nowcard')?.scrollIntoView({ block: 'nearest' }); }
$('panel').addEventListener('change', e => {
  const el = e.target; if (el.dataset.meter !== undefined) { setReading(el.dataset.meter, parseVolts(el.value)); meterDone(el.dataset.meter); } if (el.dataset.meterMoves !== undefined) { setReading(el.dataset.meterMoves, el.checked ? 'moving' : null); meterDone(el.dataset.meterMoves); }
});
$('panel').addEventListener('click', e => {
  if (e.target.closest('[data-hunt]')) { openLab('fault'); loadBench().then(() => LABS.fault.find()); }
  const redo = e.target.closest('[data-redo]')?.dataset.redo; if (redo) { setTab('guide'); const i = steps().findIndex(s => s.ref === redo); if (i >= 0) goStep(i); toast(`Heat the joints of ${redo} again and add a little fresh solder. Then measure once more.`); }
  const plot = e.target.closest('[data-partnet]')?.dataset.partnet; if (plot) traceNet(plot);
});

// ---- what a part is for ----
function partStory(ref) {
  const why = explain(doc, cat, ref), good = benchVolts(), w = good && working(doc, cat, ref, good); if (!why && !w) return '';
  const facts = !w ? '' : w.moving ? 'The voltage across it keeps changing. Simulate shows how.' : `${Math.abs(w.volts).toFixed(2)} V across it${w.amps !== null ? `, ${sayAmps(Math.abs(w.amps))}, ${(w.watts * 1000).toFixed(w.watts < .01 ? 1 : 0)} mW` : ''}.`;
  return note('info', `<b>In this circuit</b>${esc([why, facts].filter(Boolean).join(' '))}`);
}
