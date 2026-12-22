// Simulate and Build modes. Inlined into index.html by scripts/build.mjs, so it shares that script's scope.
const NS = 'http://www.w3.org/2000/svg';
const modeOn = () => tab === 'sim' || tab === 'guide';
const cx = x => (view === 'bottom' ? doc.board.cols - 1 - x : x) * CELL + CELL / 2, cy = y => y * CELL + CELL / 2;
function setView(v) { view = v; $('vtop').classList.toggle('on', v === 'top'); $('vbot').classList.toggle('on', v === 'bottom'); $('vsch').classList.toggle('on', v === 'schematic'); }
function overlay(s) { let g = s.querySelector('#ov'); if (!g) { g = document.createElementNS(NS, 'g'); g.id = 'ov'; g.setAttribute('pointer-events', 'none'); s.appendChild(g); } return g; }

// ---- build mode ----
let buildAt = 0;
const steps = () => [...guide(doc, cat).steps, ...testPlan(doc, cat, benchVolts())];
const isDone = s => (doc.done || []).includes(s.key);
function setDone(s, on) { const set = new Set(doc.done || []); on ? set.add(s.key) : set.delete(s.key); doc = { ...doc, done: [...set] }; save(); }
function goStep(i) { const all = steps(); buildAt = Math.max(0, Math.min(all.length - 1, i)); setView(all[buildAt].side === 'solder' ? 'bottom' : 'top'); render(); }
function finishStep() { const all = steps(); setDone(all[buildAt], true); const next = all.findIndex((s, i) => i > buildAt && !isDone(s)); goStep(next < 0 ? buildAt + 1 : next); }
function openBuild() { const all = steps(); const first = all.findIndex(s => !isDone(s)); goStep(first < 0 ? all.length - 1 : first); }

function buildPanel() {
  if (!doc.parts.length) return note('info', 'Place some parts and the soldering order appears here, one step at a time.');
  const all = steps(); buildAt = Math.min(buildAt, all.length - 1); const cur = all[buildAt], n = all.filter(isDone).length;
  const part = cur.ref && doc.parts.find(p => p.ref === cur.ref);
  const STEP_IC = { Prepare: 'grid-3x3', 'Track cuts': 'scissors', 'Solder bridges': 'spline', 'Jumper wires': 'cable', Test: 'activity', 'Before power': 'shield-check', 'Power on': 'zap' };
  let phase = '';
  return `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${all.length}" aria-valuenow="${n}"><i style="width:${n / all.length * 100}%"></i></div>
    <div class="nowcard"><small>Step ${buildAt + 1} of ${all.length} · ${cur.phase} · ${cur.side === 'solder' ? 'solder side (mirrored)' : 'component side'}</small>
      ${part ? `<div class="hero">${thumb(cat.get(part.id), 300, 120, part.value)}</div>` : ''}<p>${esc(cur.text)}</p>${cur.phase === 'Power on' && cur.net ? meterRow(cur.net) : cur.phase === 'Before power' ? `<p><button class="link" data-photo>Compare your board with the plan</button></p>` : ''}
      <div class="row"><button data-b="prev" aria-label="Previous step">${ic('arrow-left')}</button><button class="primary" data-b="done">${ic('check')}${isDone(cur) ? 'Done, next' : 'Mark done'}</button><button data-b="next" aria-label="Next step">${ic('arrow-right')}</button></div>
      <small><kbd>←</kbd> <kbd>→</kbd> move, <kbd>Enter</kbd> done. ${n} of ${all.length} done.${n ? ' <button class="link" data-b="reset">Reset</button>' : ''}</small></div>` +
    all.map((s, i) => { const h = s.phase !== phase ? `<h4>${(phase = s.phase)}</h4>` : ''; const p = s.ref && doc.parts.find(q => q.ref === s.ref); return h + `<div class="step${i === buildAt ? ' now' : ''}${isDone(s) ? ' done' : ''}" data-at="${i}" role="button" tabindex="0"><input type="checkbox" data-g="${i}" ${isDone(s) ? 'checked' : ''} aria-label="Step ${i + 1} done"><span class="art">${p ? thumb(cat.get(p.id), 54, 38, p.value) : ic(STEP_IC[s.phase] || 'wrench')}</span><span>${esc(s.text)}</span></div>`; }).join('');
}

function decorateBuild(s) {
  if (!doc.parts.length) return; const all = steps(); const cur = all[Math.min(buildAt, all.length - 1)];
  const placed = new Set(all.filter(x => x.ref && isDone(x)).map(x => x.ref)); const placing = cur.phase === 'Prepare' || !!cur.ref;
  for (const g of s.querySelectorAll('[data-ref]')) g.setAttribute('opacity', g.dataset.ref === cur.ref ? 1 : !placing ? .55 : placed.has(g.dataset.ref) ? .65 : .12);
  const o = [], amber = '#ffcc4d';
  const ring = (x, y, r = .42) => `<circle cx="${cx(x)}" cy="${cy(y)}" r="${CELL * r}" fill="none" stroke="${amber}" stroke-width="${Math.max(2, CELL * .14)}"/>`;
  const tag = (x, y, text) => { const w = text.length * CELL * .3 + 8; return `<g><rect x="${cx(x) - w / 2}" y="${cy(y) - CELL * 1.45}" width="${w}" height="${CELL * .8}" rx="4" fill="#0e1116" stroke="${amber}"/><text x="${cx(x)}" y="${cy(y) - CELL * .9}" text-anchor="middle" font-size="${CELL * .48}" fill="#fff">${esc(text)}</text></g>`; };
  const line = pts => `<polyline points="${pts.map(c => cx(c[0]) + ',' + cy(c[1])).join(' ')}" fill="none" stroke="${amber}" stroke-width="${CELL * .34}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (cur.ref) { const hs = pinHoles(doc.parts.find(p => p.ref === cur.ref), cat); hs.forEach(h => o.push(ring(h.x, h.y))); o.push(tag(hs[0].x, hs[0].y, `pin 1 (${hs[0].x},${hs[0].y})`)); }
  if (cur.cells) { o.push(line(cur.cells)); for (const c of [cur.cells[0], cur.cells.at(-1)]) o.push(ring(c[0], c[1]), tag(c[0], c[1], `${c[0]},${c[1]}`)); }
  if (cur.holes) for (const c of cur.holes) o.push(ring(c[0], c[1], .55), tag(c[0], c[1], `${c[0]},${c[1]}`));
  if (cur.pins) for (const h of allPins(doc, cat).filter(p => cur.pins.includes(p.id))) o.push(ring(h.x, h.y), tag(h.x, h.y, h.id));
  overlay(s).innerHTML = o.join('');
}

// ---- simulate mode ----
const SIMWASM = '/*SIMWASM*/';
let simx = null, simNet = null, simKey = '', simState = {}, simOn = true, simSpeed = 1, simError = '', simWatch = null, simTrace = [], simFrame = 0;
const DT = 1e-4;
// Arduino code on the Nano
/*MCU*/
const PINWALK = /*PINWALK*/;
let code = null, nano = null, serial = '', simPace = 1;
const hasNano = () => doc.parts.some(p => p.id === 'arduino-nano');
function loadCode(name, text) { try { code = { name, program: MCU.readHex(text).program }; codeOpen = false; codeError = null; simOn = true; resetSim(); } catch (e) { toast(e.message, true); } render(); }
async function loadSim() {
  if (simx) return; const bytes = Uint8Array.from(atob(SIMWASM), c => c.charCodeAt(0));
  simx = (await WebAssembly.instantiate(bytes, {})).instance.exports;
}
const simText = n => new TextDecoder().decode(new Uint8Array(simx.memory.buffer, simx.sim_text(), n));
function resetSim() {
  simNet = simNetlist(doc, cat, simState, { mcu: !!code }); nano = null; serial = ''; simKey = JSON.stringify([doc.parts, doc.nets]); simError = ''; simTrace = [];
  const bytes = new TextEncoder().encode(simNet.text), at = simx.sim_buffer(bytes.length); new Uint8Array(simx.memory.buffer, at, bytes.length).set(bytes);
  const n = simx.sim_load(); if (n) simError = simText(n);
  if (code && simNet.mcu && !simError) {
    for (const s of simNet.mcu.sonars) s.cm = () => simState[s.ref + ':cm'] ?? 20;
    for (const d of simNet.mcu.i2c) d.lux = () => simState[d.ref + ':lux'] ?? 300;
    const step = s => { const bad = simx.sim_step(1, s); if (bad) throw new Error(simText(bad)); };
    const Run = code.sketch ? MCU.Sketch : MCU.Nano; nano = new Run(code.sketch || code.program, { step, pin: (k, v, o) => simx.sim_pin(k, v, o), volts: simVolts }, simNet.mcu, b => { serial = (serial + String.fromCharCode(b)).slice(-4000); }); if (code.sketch) nano.breaks = breaks;
  }
  if (!(simWatch in simNet.nodes)) simWatch = Object.keys(simNet.nodes).find(k => simNet.nodes[k] !== 0) ?? null;
}
const simVolts = () => new Float64Array(simx.memory.buffer, simx.sim_voltages(), Math.max(1, ...Object.values(simNet.nodes), ...Object.values(simNet.holes)) + 1);
const simAmps = () => new Float64Array(simx.memory.buffer, simx.sim_currents(), simNet.text.split('\n').length);
function simRun() {
  cancelAnimationFrame(simFrame); let last = performance.now();
  const frame = now => {
    if (tab !== 'sim' || !simx) return playTone(0); const wanted = Math.round(Math.min(now - last, 50) / 1000 * simSpeed / DT); last = now;
    if (simOn && !simError && wanted > 0) {
      const t0 = performance.now();
      const mark = simx.sim_time();
      if (nano) try { for (let left = wanted * DT; left > 1e-9 && !nano.paused && performance.now() - t0 < 14; left -= 1e-3) { nano.run(Math.min(1e-3, left), t0 + 14); if (simWatch != null) simTrace.push(simVolts()[simNet.nodes[simWatch]]); } } catch (e) { if (e.line) { codeError = { line: e.line, text: e.message }; simError = `The sketch stopped in line ${e.line}. ${e.message}`; codeOpen = true; render(); showLine(e.line); } else simError = e.message; }
      else for (let done = 0; done < wanted && performance.now() - t0 < 14; done += 10) { const n = simx.sim_step(Math.min(10, wanted - done), DT); if (n) { simError = simText(n); break; } if (simWatch != null) simTrace.push(simVolts()[simNet.nodes[simWatch]]); }
      if (!nano?.paused) simPace += ((simx.sim_time() - mark) / (wanted * DT) - simPace) * .05;
      if (simTrace.length > 1200) simTrace = simTrace.slice(-1200);
    }
    if (simx.sim_time() > 1.5 && !simError) markRan();
    paintSim(); tickCode(); simFrame = requestAnimationFrame(frame);
  };
  simFrame = requestAnimationFrame(frame);
}
async function openSim() {
  setView('top'); render();
  try { await loadSim(); } catch (e) { simError = 'The simulator could not start here: ' + e.message; render(); return; }
  if (doc.sketch && !code && hasNano()) runSketch(); else { resetSim(); render(); } simRun();
}
const amps = a => Math.abs(a) >= 1 ? a.toFixed(2) + ' A' : (a * 1000).toFixed(Math.abs(a) < .01 ? 2 : 1) + ' mA';
// displays: drawn once per change, shown on the board and larger in the panel
const pictures = new Map();
function screenshot(d) {
  const dev = d.device, old = pictures.get(d.ref); if (old?.dev === dev && old.version === dev.version) return old.url;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  if (d.kind === 'oled') { c.width = 256; c.height = 128; g.fillStyle = '#04080c'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#7fe0ff'; for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) if (dev.lit(x, y)) g.fillRect(x * 2, y * 2, 2, 2); }
  else { c.width = 336; c.height = 76; g.fillStyle = dev.light ? '#2f7de1' : '#16345f'; g.fillRect(0, 0, 336, 76); g.font = "500 28px 'Plex Mono', monospace"; g.textBaseline = 'middle'; g.fillStyle = dev.light ? '#eef6ff' : '#4d6f9d'; dev.lines().forEach((line, r) => [...line].forEach((ch, k) => g.fillText(ch, 10 + k * 20, 21 + r * 35))); }
  const url = c.toDataURL(); pictures.set(d.ref, { dev, version: dev.version, url }); return url;
}
let sound = false, audio = null;
function playTone(hz) {
  if (!sound || !hz) { if (audio) audio.gain.gain.setTargetAtTime(0, audio.ctx.currentTime, .01); return; }
  if (!audio) { const ctx = new AudioContext(), osc = ctx.createOscillator(), gain = ctx.createGain(); osc.type = 'square'; gain.gain.value = 0; osc.connect(gain).connect(ctx.destination); osc.start(); audio = { ctx, osc, gain }; }
  audio.osc.frequency.setTargetAtTime(hz, audio.ctx.currentTime, .005); audio.gain.gain.setTargetAtTime(.04, audio.ctx.currentTime, .01);
}
function paintSim() {
  if (!simNet || tab !== 'sim') return; const s = S(); if (!s || simError) { const el = $('simerr'); if (el) el.innerHTML = simError ? note('error', esc(simError)) : ''; return; }
  const v = simVolts(), i = simAmps(), o = [liveCopper(v)], states = [];
  for (const it of simNet.items) {
    const p = doc.parts.find(q => q.ref === it.ref); if (!p) continue; const r = bodyRect(p, cat), mx = (r.x0 + r.x1) / 2 * CELL + CELL / 2, my = (r.y0 + r.y1) / 2 * CELL + CELL / 2, cur = i[it.index];
    if (it.kind === 'led') { const b = Math.max(0, Math.min(1, cur / 0.012)); if (b > .02) o.push(`<circle cx="${mx}" cy="${my}" r="${CELL * (1.2 + b * 1.6)}" fill="url(#glow-${ledColour(cat.get(p.id), p.value).slice(1)})" opacity="${.35 + b * .65}"/>`); states.push([it.ref, cur > 0.03 ? `over current: ${amps(cur)}` : cur > 3e-4 ? `lit, ${amps(cur)}` : 'off', cur > 0.03]); }
    else if (it.kind === 'buzzer' || it.kind === 'motor' || it.kind === 'speaker') { const on = Math.abs(cur) > 0.002; if (on) o.push(`<circle cx="${mx}" cy="${my}" r="${CELL * 2}" fill="none" stroke="#67b0ff" stroke-width="3" stroke-dasharray="6 6"/>`); states.push([it.ref, on ? (it.kind === 'motor' ? 'turning, ' : 'sounding, ') + amps(cur) : 'off']); }
    else if (it.kind === 'res') states.push([it.ref, amps(cur)]);
    if (/button|spdt|dip/.test(it.kind)) { const on = it.kind === 'dip' ? simState[it.ref + ':' + it.way] : simState[it.ref]; o.push(`<rect x="${(r.x0 + .5) * CELL}" y="${(r.y0 + .5) * CELL}" width="${(r.x1 - r.x0) * CELL}" height="${(r.y1 - r.y0) * CELL}" rx="6" fill="none" stroke="${on ? '#4cc38a' : '#67b0ff'}" stroke-width="3"/>`); }
  }
  let hum = 0;
  for (const d of nano?.devices || []) if (d.kind === 'oled' || d.kind === 'lcd') {
    const p = doc.parts.find(q => q.ref === d.ref), b = screenBox(cat.get(p.id)), url = screenshot(d), img = document.querySelector(`#panel img[data-screen="${d.ref}"]`); if (img && img.src !== url) img.src = url;
    o.push(`<image href="${url}" transform="translate(${p.x * CELL + CELL / 2} ${p.y * CELL + CELL / 2}) rotate(${(p.rot || 0) * 90})" x="${b.x * CELL}" y="${b.y * CELL}" width="${b.w * CELL}" height="${b.h * CELL}" preserveAspectRatio="none"/>`);
  }
  for (const t of nano?.servos || []) states.push([t.ref, t.angle === null ? 'no signal' : `at ${t.angle.toFixed(0)}°`]);
  for (const t of nano?.tones || []) { const hz = nano.pitch(t); hum ||= hz; const row = states.find(r => r[0] === t.ref); if (row) row[1] = hz ? `sounding, ${hz.toFixed(0)} Hz` : 'silent'; }
  playTone(simOn ? hum : 0); o.push(probeTag(v));
  overlay(s).innerHTML = `<defs>${[...new Set(doc.parts.filter(p => cat.get(p.id)?.cat === 'led').map(p => ledColour(cat.get(p.id), p.value)))].map(c => `<radialGradient id="glow-${c.slice(1)}"><stop offset="0" stop-color="#fffbe6"/><stop offset=".35" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}</defs>` + o.join('');
  const live = $('simlive'); if (!live) return;
  live.innerHTML = `<h4>${ic('activity')}Parts</h4>${states.map(([r, t, bad]) => `<div class="pinrow"><span>${r}</span><small class="${bad ? 'bad' : ''}">${t}</small></div>`).join('') || '<small>Nothing to show.</small>'}
    <h4>${ic('cable')}Net voltages <small>(click to plot)</small></h4>${Object.entries(simNet.nodes).map(([n, k]) => `<button class="pinrow net${n === simWatch ? ' on' : ''}" data-watch="${esc(n)}"><span>${esc(n)}</span><small>${(v[k] ?? 0).toFixed(2)} V</small></button>`).join('')}`;
  const c = $('scope'); if (c) { const g = c.getContext('2d'), w = c.width, h = c.height, hi = Math.max(1, ...simTrace) * 1.32, lo = Math.min(0, ...simTrace) * 1.1; g.clearRect(0, 0, w, h); g.strokeStyle = '#2b3542'; g.beginPath(); const zero = h - (0 - lo) / (hi - lo) * h; g.moveTo(0, zero); g.lineTo(w, zero); g.stroke(); g.strokeStyle = '#4cc38a'; g.lineWidth = 2; g.beginPath(); simTrace.forEach((y, k) => g[k ? 'lineTo' : 'moveTo'](k / 1200 * w, h - (y - lo) / (hi - lo) * h)); g.stroke(); g.fillStyle = '#9aa9bc'; g.font = '11px monospace'; g.fillText(`${simWatch ?? ''}  peak ${Math.max(0, ...simTrace).toFixed(2)} V`, 6, 13); }
  const t = $('simt'); if (t) t.textContent = simx.sim_time().toFixed(2) + ' s' + (simPace < .85 ? `, ${(simPace * simSpeed).toFixed(1)}× real time` : '');
  const log = $('serial'); if (log && log.textContent !== serial) { const end = log.scrollTop + log.clientHeight > log.scrollHeight - 8; log.textContent = serial; if (end) log.scrollTop = log.scrollHeight; }
}
function simPanel() {
  if (!doc.parts.length) return note('info', 'Place and connect some parts, or open a demo, then simulate them here.');
  const controls = `<div class="row"><button class="primary" data-sim="run">${ic(simOn ? 'pause' : 'play')}${simOn ? 'Pause' : 'Run'}</button><button data-sim="reset">${ic('rotate-ccw')}Restart</button><select data-sim-speed aria-label="Speed">${[[.1, '0.1×'], [1, '1×'], [5, '5×']].map(([k, t]) => `<option value="${k}" ${k === simSpeed ? 'selected' : ''}>${t}</option>`).join('')}</select><small id="simt"></small></div>`;
  const knobs = (simNet?.items || []).filter(i => i.kind === 'pot' || i.kind === 'sensor').map(i => i.kind === 'pot' ? `<label class="knob">${i.ref}<input type="range" min="0" max="1" step="0.01" value="${simState[i.ref] ?? .5}" data-pot="${i.ref}"></label>` : `<label class="knob">${i.ref} Ω<input type="range" min="2" max="6" step="0.05" value="${Math.log10(simState[i.ref] ?? 10000)}" data-sensor="${i.ref}"></label>`).join('');
  const hex = code?.program, board = hasNano() ? `<h4>${ic('microchip')}Arduino code</h4>` + (hex ? `<div class="row"><span style="flex:1"><b>${esc(code.name)}</b></span><button data-code="load">Change</button><button data-code="off">Remove</button></div>
      <pre id="serial" aria-label="Serial output" tabindex="0"></pre><div class="row"><input id="serialin" placeholder="Send over serial" aria-label="Send over serial" style="flex:1;min-width:0"><button data-code="send">Send</button></div>`
    : `${codeOpen ? '' : `<p class="fine">${doc.sketch ? codeError ? 'Your sketch has an error.' : 'Your sketch runs on the Nano.' : 'Write code here and the Nano runs it on this board. It starts with a sketch that fits your wiring.'}</p><div class="row"><button class="primary" data-code="edit">${ic('square-code')}${doc.sketch ? 'Open the code' : 'Write code'}</button></div>`}<p class="fine">Compiled elsewhere? <button class="link" data-code="load">Load a .hex file</button> or <button class="link" data-code="demo">run the pin demo</button>.</p>`) : '';
  const sonar = (simNet?.mcu?.sonars || []).map(s => `<label class="knob">${s.ref} cm<input type="range" min="2" max="300" value="${simState[s.ref + ':cm'] ?? 20}" data-sonar="${s.ref}"></label>`).join('');
  const lux = (simNet?.mcu?.i2c || []).filter(d => /bh1750/.test(d.id)).map(d => `<label class="knob">${d.ref} lux<input type="range" min="0" max="5000" step="10" value="${simState[d.ref + ':lux'] ?? 300}" data-lux="${d.ref}"></label>`).join('');
  const screens = (nano?.devices || []).filter(d => d.kind === 'oled' || d.kind === 'lcd').map(d => `<figure class="screen"><img data-screen="${d.ref}" src="${screenshot(d)}" alt="What display ${d.ref} shows"><figcaption>${d.ref} at 0x${d.address.toString(16)}</figcaption></figure>`).join('');
  const beep = nano?.tones.length ? `<label class="knob"><input type="checkbox" data-sound ${sound ? 'checked' : ''} style="flex:none;height:auto">Play the buzzer aloud</label>` : '';
  return controls + board + screens + sonar + lux + beep + `<div id="simerr">${simError ? note('error', esc(simError)) : ''}</div>` + (codeError ? '' : (simNet?.notes || []).map(t => note('info', esc(t))).join('')) +
    (codeError && !simError ? note('error', `<b>The sketch does not run</b>Line ${codeError.line}: ${esc(codeError.text)}`) : simNet?.skipped.length ? note('warning', `Not simulated: ${simNet.skipped.join(', ')}. Treat results around these parts as incomplete.`) : '') + knobs +
    `<label class="knob"><input type="checkbox" data-volts ${showVolts ? 'checked' : ''} style="flex:none;height:auto">Colour the copper by voltage</label>${showVolts ? '<div class="scale"></div><p class="fine" style="margin:0">Grey is ground, red is the highest supply. Point at a pin to probe it, click it to plot it.</p>' : ''}<canvas id="scope" width="340" height="110"></canvas><div id="simlive"></div><p class="fine">Buttons and switches on the board are clickable. Generic part models: use it to check logic and rough currents, not exact values.</p>`;
}
function simToggle(ref) {
  const its = (simNet?.items || []).filter(i => i.ref === ref && /button|spdt|dip/.test(i.kind)); if (!its.length) return;
  if (its[0].kind === 'dip') { const next = its.findIndex(i => !simState[ref + ':' + i.way]); if (next < 0) its.forEach(i => { simState[ref + ':' + i.way] = false; simx.sim_switch(i.index, 0); }); else { simState[ref + ':' + its[next].way] = true; simx.sim_switch(its[next].index, 1); } return; }
  const on = simState[ref] = !simState[ref];
  if (its[0].kind === 'button') simx.sim_switch(its[0].index, on ? 1 : 0); else { simx.sim_switch(its[0].index, on ? 0 : 1); simx.sim_switch(its[0].index + 1, on ? 1 : 0); }
}

// ---- shared hooks ----
function decorate(s) { if (photoOn()) decoratePhoto(s); if (tab === 'guide') decorateBuild(s); else if (tab === 'sim') { if (simx && simKey !== JSON.stringify([doc.parts, doc.nets])) resetSim(); paintSim(); } }
function modeClick(ev) {
  const ref = ev.target.closest('[data-ref]')?.dataset.ref; if (!ref) return;
  const pin = ev.target.closest('[data-pin]')?.dataset.pin, net = tab === 'sim' && pin && netMap(doc).get(pin); if (net in (simNet?.nodes || {}) && !simNet.items.some(i => i.ref === ref && /button|spdt|dip/.test(i.kind))) { simWatch = net; simTrace = []; return; }
  if (tab === 'sim') simToggle(ref); else { const i = steps().findIndex(x => x.ref === ref); if (i >= 0) goStep(i); }
}
function modeKey(e) {
  if (tab === 'guide' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); goStep(buildAt + (e.key === 'ArrowRight' ? 1 : -1)); return true; }
  if (tab === 'guide' && e.key === 'Enter' && !e.target.closest?.('.row, .link')) { e.preventDefault(); finishStep(); return true; }
  if (tab === 'sim' && e.key === ' ') { e.preventDefault(); simOn = !simOn; render(); return true; }
  return false;
}
function setTab(t) { lab = null; if (view === 'schematic' && (t === 'sim' || t === 'guide')) setView('top'); const was = tab; tab = t; lastOut = null; if (t === 'sim' || t === 'guide') { tool = 'select'; armed = null; pinA = null; selected = null; hl = []; $('gallery').hidden = true; renderList(); } else if (was === 'guide') setView('top'); if (t === 'sim') openSim(); else if (t === 'guide' && doc.parts.length) openBuild(); else render(); }
function leaveModes() { if (modeOn()) { if (tab === 'guide') setView('top'); tab = 'checks'; } }
function modePanelClick(e) {
  const b = e.target.closest('[data-b]')?.dataset.b, sim = e.target.closest('[data-sim]')?.dataset.sim, watch = e.target.closest('[data-watch]')?.dataset.watch, at = e.target.closest('[data-at]');
  if (e.target.dataset.g !== undefined) { setDone(steps()[+e.target.dataset.g], e.target.checked); render(); return true; }
  const act = e.target.closest('[data-code]')?.dataset.code;
  if (act === 'edit') openCode(); else if (act === 'load') $('hexfile').click(); else if (act === 'demo') loadCode('Pin demo: D2 to A5, one at a time', PINWALK); else if (act === 'off') { code = null; if (doc.sketch) runSketch(); else { resetSim(); render(); } } else if (act === 'send') { nano?.send($('serialin').value + '\n'); $('serialin').value = ''; }
  if (act) return true;
  if (b === 'prev') goStep(buildAt - 1); else if (b === 'next') goStep(buildAt + 1); else if (b === 'done') finishStep(); else if (b === 'reset') { doc = { ...doc, done: [] }; save(); goStep(0); }
  else if (sim === 'run') { simOn = !simOn; render(); } else if (sim === 'reset') { simState = {}; resetSim(); render(); }
  else if (watch !== undefined) { simWatch = watch; simTrace = []; }
  else if (at) goStep(+at.dataset.at); else return false;
  return true;
}
$('panel').addEventListener('input', e => {
  const el = e.target; if (el.dataset.pot) { const ref = el.dataset.pot; simState[ref] = Math.min(.999, Math.max(.001, +el.value)); const it = simNet.items.find(i => i.ref === ref), total = parseValue(doc.parts.find(p => p.ref === ref).value, 10000); simx.sim_set(it.index, total * simState[ref]); simx.sim_set(it.index + 1, total * (1 - simState[ref])); }
  if (el.dataset.sonar) simState[el.dataset.sonar + ':cm'] = +el.value;
  if (el.dataset.volts !== undefined) { showVolts = el.checked; render(); }
  if (el.dataset.lux) simState[el.dataset.lux + ':lux'] = +el.value;
  if (el.dataset.sound !== undefined) sound = el.checked;
  if (el.dataset.sensor) { const ref = el.dataset.sensor; simState[ref] = 10 ** +el.value; simx.sim_set(simNet.items.find(i => i.ref === ref).index, simState[ref]); }
});
$('panel').addEventListener('keydown', e => { if (e.target.id === 'serialin' && e.key === 'Enter') { nano?.send(e.target.value + '\n'); e.target.value = ''; } });
$('hexfile').onchange = async () => { const f = $('hexfile').files[0]; $('hexfile').value = ''; if (f) loadCode(f.name, await f.text()); };
$('panel').addEventListener('change', e => { if (e.target.hasAttribute('data-sim-speed')) simSpeed = +e.target.value; });
