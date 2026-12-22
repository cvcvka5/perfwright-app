// Panels that open inside the Smart tab. Inlined into ui.html by build.mjs, so it shares that script's scope.
let lab = null; // name of the open panel
const LABS = {}; // name -> { html(), click(e), change(e) }
function openLab(name) { setTab('smart'); lab = name; $('panel').scrollTop = 0; LABS[name].open?.(); render(); }
const labHead = (icon, title) => `<div class="row labhead"><button class="sq" data-lab-back aria-label="Back to all tools">${ic('arrow-left')}</button><h3>${ic(icon)}${title}</h3></div>`;

// ---- expected voltages, from a simulator of its own so Simulate keeps its state ----
let benchRun = null, benchKey = '', benchGood = null;
const circuitKey = () => JSON.stringify([doc.parts, doc.nets]);
async function loadBench() {
  if (benchKey === circuitKey()) return benchGood;
  benchRun ||= makeRunner((await WebAssembly.instantiate(Uint8Array.from(atob(SIMWASM), c => c.charCodeAt(0)), {})).instance.exports);
  const key = circuitKey(); let good = null; try { good = expected(doc, cat, benchRun); } catch {}
  benchKey = key; benchGood = good; if (tab === 'guide' || lab === 'fault') render();
  return good;
}
const benchVolts = () => { if (benchKey === circuitKey()) return benchGood?.volts; loadBench().catch(() => {}); return null; };

// ---- fault finder ----
let readings = {}, faultOut = null, faultBusy = 0, faultKey = '';
LABS.fault = {
  head: ['stethoscope', 'Fault finder'],
  open() { if (faultKey !== circuitKey()) { readings = {}; faultOut = null; faultKey = circuitKey(); } },
  html() {
    if (!doc.nets.length) return note('info', 'Open a wired board first.');
    if (faultKey !== circuitKey()) this.open();
    const good = benchVolts(), ground = doc.nets.find(n => /^(GND|0V|VSS)$/i.test(n.name));
    if (!good) return benchKey === circuitKey() ? note('warning', 'This board cannot be simulated, so there is nothing to compare with. It needs a supply and a net called GND.') : note('info', 'Working out what each net should read.');
    const nets = Object.keys(good).filter(n => n !== ground?.name), pin = n => doc.nets.find(q => q.name === n)?.pins[0];
    return `<p class="fine">Power the board and put the black probe on ${ground ? `${ground.pins[0]} (${esc(ground.name)})` : 'ground'}. Touch the red probe to each pin and type what the meter shows. Two or three readings are often enough.</p>
      <table class="meter"><tr><th>Net</th><th>Red probe on</th><th>Good board</th><th>You read</th></tr>${nets.map(n => `<tr><td>${esc(n)}</td><td>${pin(n)}</td><td>${sayVolts(good[n])}</td><td><input data-read="${esc(n)}" value="${readings[n] === 'moving' ? '' : readings[n] ?? ''}" inputmode="decimal" placeholder="V" aria-label="Voltage on ${esc(n)}"><label title="The reading keeps changing"><input type="checkbox" data-moving="${esc(n)}" ${readings[n] === 'moving' ? 'checked' : ''}>moves</label></td></tr>`).join('')}</table>
      ${benchGood.skipped.length ? note('warning', `Not simulated: ${benchGood.skipped.join(', ')}. Readings on nets they drive cannot be compared.`) : ''}
      <div class="row"><button class="primary" data-find ${faultBusy ? 'disabled' : ''}>${ic('stethoscope')}${faultBusy ? `Trying faults, ${Math.round(faultBusy * 100)} %` : 'Find the fault'}</button><button data-forget>Clear</button></div>${faultOut || ''}`;
  },
  click(e) {
    if (e.target.closest('[data-find]')) this.find();
    else if (e.target.closest('[data-forget]')) { readings = {}; faultOut = null; render(); }
  },
  change(e) {
    const el = e.target;
    if (el.dataset.read !== undefined) { const v = parseFloat(el.value.replace(',', '.')); if (Number.isFinite(v)) readings[el.dataset.read] = v; else delete readings[el.dataset.read]; const box = $('panel').querySelector(`[data-moving="${CSS.escape(el.dataset.read)}"]`); if (box) box.checked = false; }
    if (el.dataset.moving !== undefined) { if (el.checked) { readings[el.dataset.moving] = 'moving'; const box = $('panel').querySelector(`[data-read="${CSS.escape(el.dataset.moving)}"]`); if (box) box.value = ''; } else delete readings[el.dataset.moving]; }
  },
  async find() {
    if (faultBusy) return; if (!Object.keys(readings).length) return toast('Type at least one reading first.', true);
    faultOut = null; faultBusy = .01; render(); const key = circuitKey(), work = findFault(doc, cat, readings, benchRun); let r, t = performance.now();
    do { r = work.next(); if (!r.done && performance.now() - t > 40) { faultBusy = r.value; render(); await new Promise(ok => setTimeout(ok)); t = performance.now(); if (key !== circuitKey()) { faultBusy = 0; return render(); } } } while (!r.done);
    faultBusy = 0; faultOut = this.answer(r.value); render();
  },
  answer(r) {
    if (r.error) return note('error', esc(r.error));
    if (r.healthy) return note('ok', '<b>These readings match a working board</b>If it still misbehaves, measure the other nets, or suspect a part that is not simulated.');
    const chips = r.chips.length ? note('info', `Also check the supply joints of each chip, because a chip without power misbehaves unpredictably: ${r.chips.map(c => c.pins.join(' and ')).join('; ')}.`) : '';
    if (!r.found.length) return note('warning', '<b>No single fault explains this</b>There may be two faults, a dead part, or a slip in a reading. Measure the supply first.') + chips;
    return `<h4>${ic('stethoscope')}Most likely first</h4>` + r.found.map((f, i) => `<div class="item ${i ? '' : 'warning'}" data-refs="${[...new Set(f.refs)].join(',')}">${ic(i ? 'circle-dot' : 'target')}<div><b>${f.score < .05 ? 'Fits every reading' : 'Close, but not exact'}</b>${f.texts.slice(0, 6).map(esc).join('<br>')}${f.texts.length > 6 ? `<br>and ${f.texts.length - 6} more that would read the same` : ''}</div></div>`).join('')
      + (r.next ? note('info', `<b>Measure ${esc(r.next)} next</b>It tells these apart best.`) : '') + chips;
  },
};

// ---- your own parts ----
const OWN_KEY = 'perfwright-own';
try { for (const s of JSON.parse(localStorage.getItem(OWN_KEY) || '[]')) try { addOwn(cat, makeOwn(s, s.id)); } catch {} } catch {}
const saveOwn = () => { try { localStorage.setItem(OWN_KEY, JSON.stringify(ownParts(cat).map(p => ({ id: p.id, ...p.spec })))); } catch { toast('Storage is full or blocked. The part is lost when you close this window unless you export the project.', true); } };
const blankOwn = name => ({ name: name || '', rows: 1, count: 4, spacing: 3, look: 'module', edge: 'above', width: 20, length: 15, height: 5, pins: ['VCC', 'GND', '', ''].map(n => ({ name: n, role: n ? guessRole(n) : 'passive' })) });
let own = blankOwn(), ownId = null;
function editOwn(id, name) { ownId = id; own = id ? structuredClone(cat.get(id).spec) : blankOwn(name); openLab('own'); }
function ownPreview() {
  try { const d = makeOwn(own, 'own-0'); return `<div class="hero">${thumb(d, 320, 170)}</div>${pinout(d)}`; }
  catch (e) { return note('warning', esc(e.message)); }
}
LABS.own = {
  head: ['puzzle', 'Your own part'],
  html() {
    const pick = (key, list) => `<select data-own="${key}">${list.map(([v, t]) => `<option value="${v}" ${String(own[key]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const num = (key, step = 1) => `<input data-own="${key}" type="number" step="${step}" min="0" value="${own[key]}">`;
    return `<div class="labform"><p class="fine">Take the numbers from the datasheet or measure the part with calipers. One hole is 2.54 mm.</p>
      <label>Name<input data-own="name" value="${esc(own.name)}" maxlength="40" placeholder="Flow sensor YF-S201"></label>
      <label>Pins in${pick('rows', [[1, 'one row'], [2, 'two rows']])}</label>
      <label>Pins per row${num('count')}</label>
      ${+own.rows === 2 ? `<label>Holes between the rows, pin to pin${num('spacing')}</label><label>Looks like${pick('look', [['module', 'a module'], ['chip', 'a chip']])}</label>` : `<label>Body sits${pick('edge', [['above', 'above the pins'], ['centre', 'centred on the pins'], ['below', 'below the pins']])}</label>`}
      <label>Body width, mm${num('width', .1)}</label><label>Body length, mm${num('length', .1)}</label><label>Height, mm${num('height', .1)}</label></div>
      <div id="ownpv">${ownPreview()}</div>
      <h4>${ic('list')}Pins <small class="fine">${+own.rows === 2 ? 'down the left side, then up the right' : 'left to right'}</small></h4>
      <table class="meter ownpins"><tr><th></th><th>Name</th><th>Does what</th></tr>${own.pins.map((p, i) => `<tr><td>${i + 1}</td><td><input data-pn="${i}" value="${esc(p.name)}" maxlength="14" aria-label="Name of pin ${i + 1}"></td><td><select data-pr="${i}" aria-label="Role of pin ${i + 1}">${PIN_ROLES.map(r => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${ROLE_NAME[r]}</option>`).join('')}</select></td></tr>`).join('')}</table>
      <div class="row"><button class="primary" data-own-save>${ic('check')}${ownId ? 'Save changes' : 'Add to library'}</button></div><p class="fine">Name the supply pins VCC, 3V3 or GND and Auto connects them. Double-check pin 1 before you solder.</p>`;
  },
  change(e) { // no redraw of the form here, so Tab keeps moving through it
    const el = e.target, k = el.dataset.own;
    if (el.dataset.pn !== undefined) { const p = own.pins[+el.dataset.pn]; p.name = el.value; p.role = guessRole(el.value); $('panel').querySelector(`[data-pr="${el.dataset.pn}"]`).value = p.role; }
    else if (el.dataset.pr !== undefined) own.pins[+el.dataset.pr].role = el.value;
    else if (k) {
      own[k] = ['name', 'look', 'edge'].includes(k) ? el.value : +el.value;
      if (k === 'rows' || k === 'count') { const n = Math.max(1, Math.min(80, own.rows * (own.count | 0))); own.pins = Array.from({ length: n }, (_, i) => own.pins[i] || { name: '', role: 'passive' }); return render(); }
    }
    $('ownpv').innerHTML = ownPreview();
  },
  click(e) {
    if (!e.target.closest('[data-own-save]')) return;
    try {
      const old = ownId && cat.get(ownId), keep = old && old.pins.length === own.pins.length; // a different pin count would break boards that use it
      const def = makeOwn(own, keep ? ownId : freeOwnId(cat)); addOwn(cat, def); saveOwn();
      catFilter = 'own'; $('q').value = ''; showChip(); lab = null; tab = 'part'; panelFor = def.id; selected = null; renderList(); render();
      toast(old && !keep ? `Saved as a new part, because boards may use the ${old.pins.length}-pin one.` : `${def.name} is in your library. Drag it onto the board.`);
    } catch (err) { toast(err.message, true); }
  },
};
function removeOwn(id) {
  const used = [doc, ...past, ...future, ...Object.values(store.items).map(p => p.doc)].some(d => d.parts.some(p => p.id === id));
  if (used) return toast('A project still uses this part, so it stays in your library.', true);
  dropOwn(cat, id); saveOwn(); panelFor = null; armed = null; renderList(); render();
}
