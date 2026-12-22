// Build mode. Inlined into ui.html by build.mjs, so it shares that script's scope.
const NS = 'http://www.w3.org/2000/svg';
const modeOn = () => tab === 'guide';
const cx = x => (view === 'bottom' ? doc.board.cols - 1 - x : x) * CELL + CELL / 2, cy = y => y * CELL + CELL / 2;
function setView(v) { view = v; $('vtop').classList.toggle('on', v === 'top'); $('vbot').classList.toggle('on', v === 'bottom'); }
function overlay(s) { let g = s.querySelector('#ov'); if (!g) { g = document.createElementNS(NS, 'g'); g.id = 'ov'; g.setAttribute('pointer-events', 'none'); s.appendChild(g); } return g; }

// ---- build mode ----
let buildAt = 0;
const steps = () => guide(doc, cat).steps;
const isDone = s => (doc.done || []).includes(s.key);
function setDone(s, on) { const set = new Set(doc.done || []); on ? set.add(s.key) : set.delete(s.key); doc = { ...doc, done: [...set] }; save(); }
function goStep(i) { const all = steps(); buildAt = Math.max(0, Math.min(all.length - 1, i)); setView(all[buildAt].side === 'solder' ? 'bottom' : 'top'); render(); }
function finishStep() { const all = steps(); setDone(all[buildAt], true); const next = all.findIndex((s, i) => i > buildAt && !isDone(s)); goStep(next < 0 ? buildAt + 1 : next); }
function openBuild() { const all = steps(); const first = all.findIndex(s => !isDone(s)); goStep(first < 0 ? all.length - 1 : first); }

function buildPanel() {
  if (!doc.parts.length) return note('info', 'Place some parts and the soldering order appears here, one step at a time.');
  const all = steps(); buildAt = Math.min(buildAt, all.length - 1); const cur = all[buildAt], n = all.filter(isDone).length;
  const part = cur.ref && doc.parts.find(p => p.ref === cur.ref);
  const STEP_IC = { Prepare: 'grid-3x3', 'Solder bridges': 'spline', 'Jumper wires': 'cable', Test: 'activity' };
  let phase = '';
  return `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${all.length}" aria-valuenow="${n}"><i style="width:${n / all.length * 100}%"></i></div>
    <div class="nowcard"><small>Step ${buildAt + 1} of ${all.length} · ${cur.phase} · ${cur.side === 'solder' ? 'solder side (mirrored)' : 'component side'}</small>
      ${part ? `<div class="hero">${thumb(cat.get(part.id), 300, 120, part.value)}</div>` : ''}<p>${esc(cur.text)}</p>
      <div class="row"><button data-b="prev" aria-label="Previous step">${ic('arrow-left')}</button><button class="primary" data-b="done">${ic('check')}${isDone(cur) ? 'Done, next' : 'Mark done'}</button><button data-b="next" aria-label="Next step">${ic('arrow-right')}</button></div>
      <small><kbd>←</kbd> <kbd>→</kbd> move, <kbd>Enter</kbd> done. ${n} of ${all.length} done.${n ? ' <button class="link" data-b="reset">Reset</button>' : ''}</small></div>` +
    all.map((s, i) => { const h = s.phase !== phase ? `<h4>${(phase = s.phase)}</h4>` : ''; const p = s.ref && doc.parts.find(q => q.ref === s.ref); return h + `<div class="step${i === buildAt ? ' now' : ''}${isDone(s) ? ' done' : ''}" data-at="${i}" role="button" tabindex="0"><input type="checkbox" data-g="${i}" ${isDone(s) ? 'checked' : ''} aria-label="Step ${i + 1} done"><span class="art">${p ? thumb(cat.get(p.id), 54, 38, p.value) : ic(STEP_IC[s.phase] || 'wrench')}</span><span>${esc(s.text)}</span></div>`; }).join('');
}

function decorateBuild(s) {
  if (!doc.parts.length) return; const all = steps(); const cur = all[Math.min(buildAt, all.length - 1)];
  const placed = new Set(all.filter(x => x.ref && isDone(x)).map(x => x.ref)); const placing = cur.phase !== 'Solder bridges' && cur.phase !== 'Jumper wires' && cur.phase !== 'Test';
  for (const g of s.querySelectorAll('[data-ref]')) g.setAttribute('opacity', g.dataset.ref === cur.ref ? 1 : !placing ? .55 : placed.has(g.dataset.ref) ? .65 : .12);
  const o = [], amber = '#ffcc4d';
  const ring = (x, y, r = .42) => `<circle cx="${cx(x)}" cy="${cy(y)}" r="${CELL * r}" fill="none" stroke="${amber}" stroke-width="${Math.max(2, CELL * .14)}"/>`;
  const tag = (x, y, text) => { const w = text.length * CELL * .3 + 8; return `<g><rect x="${cx(x) - w / 2}" y="${cy(y) - CELL * 1.45}" width="${w}" height="${CELL * .8}" rx="4" fill="#0e1116" stroke="${amber}"/><text x="${cx(x)}" y="${cy(y) - CELL * .9}" text-anchor="middle" font-size="${CELL * .48}" fill="#fff">${esc(text)}</text></g>`; };
  const line = pts => `<polyline points="${pts.map(c => cx(c[0]) + ',' + cy(c[1])).join(' ')}" fill="none" stroke="${amber}" stroke-width="${CELL * .34}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (cur.ref) { const hs = pinHoles(doc.parts.find(p => p.ref === cur.ref), cat); hs.forEach(h => o.push(ring(h.x, h.y))); o.push(tag(hs[0].x, hs[0].y, `pin 1 (${hs[0].x},${hs[0].y})`)); }
  if (cur.cells) { o.push(line(cur.cells)); for (const c of [cur.cells[0], cur.cells.at(-1)]) o.push(ring(c[0], c[1]), tag(c[0], c[1], `${c[0]},${c[1]}`)); }
  if (cur.pins) for (const h of allPins(doc, cat).filter(p => cur.pins.includes(p.id))) o.push(ring(h.x, h.y), tag(h.x, h.y, h.id));
  overlay(s).innerHTML = o.join('');
}

// ---- shared hooks ----
function decorate(s) { if (tab === 'guide') decorateBuild(s); }
function modeClick(ev) { const ref = ev.target.closest('[data-ref]')?.dataset.ref; const i = steps().findIndex(x => x.ref === ref); if (ref && i >= 0) goStep(i); }
function modeKey(e) {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); goStep(buildAt + (e.key === 'ArrowRight' ? 1 : -1)); return true; }
  if (e.key === 'Enter' && !e.target.closest?.('.row, .link')) { e.preventDefault(); finishStep(); return true; }
  return false;
}
function setTab(t) { const was = tab; tab = t; lastOut = null; if (t === 'guide') { tool = 'select'; armed = null; pinA = null; selected = null; hl = []; $('gallery').hidden = true; renderList(); } else if (was === 'guide') setView('top'); if (t === 'guide' && doc.parts.length) openBuild(); else render(); }
function leaveModes() { if (modeOn()) { setView('top'); tab = 'checks'; } }
function modePanelClick(e) {
  const b = e.target.closest('[data-b]')?.dataset.b, at = e.target.closest('[data-at]');
  if (e.target.dataset.g !== undefined) { setDone(steps()[+e.target.dataset.g], e.target.checked); render(); return true; }
  if (b === 'prev') goStep(buildAt - 1); else if (b === 'next') goStep(buildAt + 1); else if (b === 'done') finishStep(); else if (b === 'reset') { doc = { ...doc, done: [] }; save(); goStep(0); }
  else if (at) goStep(+at.dataset.at); else return false;
  return true;
}
