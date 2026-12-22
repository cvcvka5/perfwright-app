// Panels that open inside the Smart tab. Inlined into index.html by scripts/build.mjs, so it shares that script's scope.
let lab = null; // name of the open panel
const LABS = {}; // name -> { html(), click(e), change(e) }
function openLab(name) { setTab('smart'); lab = name; $('panel').scrollTop = 0; LABS[name].open?.(); render(); }
const labHead = (icon, title) => `<div class="row labhead"><button class="sq" data-lab-back aria-label="Back to all tools">${ic('arrow-left')}</button><h3>${ic(icon)}${title}</h3></div>`;

// ---- expected voltages, from a simulator of its own so Simulate keeps its state ----
let benchRun = null, benchKey = '', benchGood = null;
const circuitKey = () => JSON.stringify([doc.parts, doc.nets]);
async function loadBench() {
  if (benchKey === circuitKey()) return benchGood;
  await null; // never inside a render: a second run needs no other wait
  benchRun ||= makeRunner((await WebAssembly.instantiate(Uint8Array.from(atob(SIMWASM), c => c.charCodeAt(0)), {})).instance.exports);
  const key = circuitKey(); let good = null; try { good = expected(doc, cat, benchRun); } catch {}
  benchKey = key; benchGood = good; if (tab === 'guide' || lab === 'fault' || (tab === 'part' && selected && !document.activeElement?.closest('#panel input'))) render();
  return good;
}
const benchVolts = () => { if (benchKey === circuitKey()) return benchGood?.volts; loadBench().catch(() => {}); return null; };

// ---- fault finder ----
let faultOut = null, faultBusy = 0, faultKey = '';
LABS.fault = {
  head: ['stethoscope', 'Fault finder'],
  open() { if (faultKey !== circuitKey()) { faultOut = null; faultKey = circuitKey(); } },
  html() {
    if (!doc.nets.length) return note('info', 'Open a wired board first.');
    if (faultKey !== circuitKey()) this.open();
    const good = benchVolts(), ground = doc.nets.find(n => /^(GND|0V|VSS)$/i.test(n.name));
    if (!good) return benchKey === circuitKey() ? note('warning', 'This board cannot be simulated, so there is nothing to compare with. It needs a supply and a net called GND.') : note('info', 'Working out what each net should read.');
    const readings = readingsNow(), nets = Object.keys(good).filter(n => n !== ground?.name), pin = n => doc.nets.find(q => q.name === n)?.pins[0];
    return `<p class="fine">Power the board and put the black probe on ${ground ? `${ground.pins[0]} (${esc(ground.name)})` : 'ground'}. Touch the red probe to each pin and type what the meter shows. Two or three readings are often enough.</p>
      <table class="meter"><tr><th>Net</th><th>Red probe on</th><th>Good board</th><th>You read</th></tr>${nets.map(n => `<tr><td>${esc(n)}</td><td>${pin(n)}</td><td>${sayVolts(good[n])}</td><td><input data-read="${esc(n)}" value="${readings[n] === 'moving' ? '' : readings[n] ?? ''}" inputmode="decimal" placeholder="V" aria-label="Voltage on ${esc(n)}"><label title="The reading keeps changing"><input type="checkbox" data-moving="${esc(n)}" ${readings[n] === 'moving' ? 'checked' : ''}>moves</label></td></tr>`).join('')}</table>
      ${benchGood.skipped.length ? note('warning', `Not simulated: ${benchGood.skipped.join(', ')}. Readings on nets they drive cannot be compared.`) : ''}
      <div class="row"><button class="primary" data-find ${faultBusy ? 'disabled' : ''}>${ic('stethoscope')}${faultBusy ? `Trying faults, ${Math.round(faultBusy * 100)} %` : 'Find the fault'}</button><button data-forget>Clear</button></div>${faultOut || ''}`;
  },
  click(e) {
    if (e.target.closest('[data-find]')) this.find();
    else if (e.target.closest('[data-forget]')) { doc = { ...doc, readings: {} }; save(); faultOut = null; render(); }
  },
  change(e) {
    const el = e.target;
    if (el.dataset.read !== undefined) { setReading(el.dataset.read, parseVolts(el.value)); const box = $('panel').querySelector(`[data-moving="${CSS.escape(el.dataset.read)}"]`); if (box) box.checked = false; }
    if (el.dataset.moving !== undefined) { setReading(el.dataset.moving, el.checked ? 'moving' : null); const box = $('panel').querySelector(`[data-read="${CSS.escape(el.dataset.moving)}"]`); if (box) box.value = ''; }
  },
  async find() {
    if (faultBusy) return; const readings = Object.fromEntries(Object.entries(readingsNow()).filter(([n]) => benchGood?.volts[n])); if (!Object.keys(readings).length) return toast('Type at least one reading first.', true);
    faultOut = null; faultBusy = .01; render(); const key = circuitKey(), work = findFault(doc, cat, readings, benchRun); let r, t = performance.now();
    do { r = work.next(); if (!r.done && performance.now() - t > 40) { faultBusy = r.value; render(); await new Promise(ok => setTimeout(ok)); t = performance.now(); if (key !== circuitKey()) { faultBusy = 0; return render(); } } } while (!r.done);
    faultBusy = 0; faultOut = this.answer(r.value); render();
  },
  answer(r) {
    if (r.error) return note('error', esc(r.error));
    if (r.healthy) return note('ok', '<b>These readings match a working board</b>If it still misbehaves, measure the other nets, or suspect a part that is not simulated.');
    const chips = r.chips.length ? note('info', `Also check the supply joints of each chip, because a chip without power misbehaves unpredictably: ${r.chips.map(c => c.pins.join(' and ')).join('; ')}.`) : '';
    if (!r.found.length) return note('warning', '<b>No single fault explains this</b>There may be two faults, a dead part, or a slip in a reading. Measure the supply first.') + chips;
    return `<h4>${ic('stethoscope')}Most likely first</h4>` + r.found.map((f, i) => `<div class="item ${i ? '' : 'warning'}" data-refs="${[...new Set(f.refs)].join(',')}">${ic(i ? 'circle-dot' : 'target')}<div><b>${f.score < .05 ? 'Fits every reading' : 'Close, but not exact'}</b>${f.texts.slice(0, 6).map(esc).join('<br>')}${f.texts.length > 6 ? `<br>and ${f.texts.length - 6} more that would read the same` : ''}${[...new Set(f.refs)].length ? `<div class="row">${[...new Set(f.refs)].slice(0, 3).map(r => `<button data-redo="${r}">Redo ${r}</button>`).join('')}</div>` : ''}</div></div>`).join('')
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
  const used = [doc, ...past, ...future, ...blocks.map(b => b.doc), ...Object.values(store.items).map(p => p.doc)].some(d => d.parts.some(p => p.id === id));
  if (used) return toast('A project or block still uses this part, so it stays in your library.', true);
  dropOwn(cat, id); saveOwn(); panelFor = null; armed = null; renderList(); render();
}

// ---- several parts at once, and reusable blocks ----
const BLOCK_KEY = 'perfwright-blocks';
let multi = [], clip = null, box = null, blocks = [];
try { blocks = JSON.parse(localStorage.getItem(BLOCK_KEY) || '[]').flatMap(b => { try { return [{ name: cleanText(b.name) || 'Block', doc: parseProject(b.doc, cat) }]; } catch { return []; } }); } catch {}
const STARTERS = [['5 V supply', '5 V regulator'], ['3.3 V supply', '3.3 V supply'], ['555 clock, 2 Hz', '555 blinker 2 Hz']];
const saveBlocks = () => { try { localStorage.setItem(BLOCK_KEY, JSON.stringify(blocks)); } catch { toast('Storage is full or blocked, so the block is not saved.', true); } };
const picked = () => multi.filter(r => doc.parts.some(p => p.ref === r));
function pick(refs) { multi = refs.length > 1 ? refs : []; selected = refs.length === 1 ? refs[0] : null; if (refs.length) { tab = 'part'; if (selected) panelFor = doc.parts.find(p => p.ref === selected).id; } hl = []; render(); }
const commitGroup = d => { d.routes = handOnly(d); commit(auto ? rewire(d, cat, $('profile').value).doc : d); };
function placeBlock(b, x = 1, y = 1) {
  leaveModes(); if (view !== 'top') setView('top'); $('gallery').hidden = true;
  const r = insertBlock(doc, cat, b, x, y); if (!r) return toast('There is no room for these parts, even on the largest board.', true);
  if (r.grown) zoomed = false; commitGroup(r.doc); pick(r.refs); if (doc.board.strip && !lvs(doc, cat).ok) return toast('Added. These parts sit along the strips, so use Smart > Auto-place to arrange them.', true); toast(`Added ${r.refs.join(', ')}${r.grown ? ' and enlarged the board' : ''}.`);
}
const copyPicked = () => { const refs = picked().length ? picked() : selected ? [selected] : []; if (refs.length) { clip = extract(doc, cat, refs); toast(`Copied ${refs.length === 1 ? refs[0] : refs.length + ' parts'}. Paste with Ctrl+V.`); } return refs; };
function removePicked() { const d = removeGroup(doc, picked()); multi = []; selected = null; commitGroup(d); }
function saveBlock(name) { blocks.push({ name: cleanText(name) || 'Block ' + (blocks.length + 1), doc: extract(doc, cat, picked()) }); saveBlocks(); catFilter = 'own'; $('q').value = ''; showChip(); renderList(); toast('Saved. You find it under Yours, for any project.'); }
const starter = text => { const d = generate(text, cat).doc; return extract(d, cat, d.parts.map(p => p.ref)); };
const blockList = () => `<div class="count">Blocks</div>${blocks.map((b, i) => `<div class="blk"><button data-block="${i}">${ic('blocks')}<span>${esc(b.name)}<small>${b.doc.parts.length} parts</small></span></button><button class="sq" data-unblock="${i}" title="Delete" aria-label="Delete ${esc(b.name)}">${ic('trash-2')}</button></div>`).join('')}${STARTERS.map(([n], i) => `<div class="blk"><button data-starter="${i}">${ic('blocks')}<span>${n}<small>ready made</small></span></button></div>`).join('')}<p class="fine">Select parts by dragging a box around them, then save them as a block.</p><div class="count">Parts</div>`;
function blockClick(e) {
  const b = e.target.closest('button')?.dataset; if (!b) return false;
  if (b.block) placeBlock(blocks[+b.block].doc); else if (b.starter) placeBlock(starter(STARTERS[+b.starter][1])); else if (b.unblock) { const [gone] = blocks.splice(+b.unblock, 1); saveBlocks(); renderList(); toast(`Deleted ${gone.name}. Boards that use it are not changed.`); } else return false;
  return true;
}
const groupPanel = () => `<h3>${picked().length} parts selected</h3><p class="fine">${picked().join(', ')}</p><div class="labform"><label>Save as a block<input id="blockname" maxlength="40" placeholder="Motor driver"></label></div>
  <div class="row"><button class="primary" data-g-save>${ic('blocks')}Save block</button><button data-g-dup>${ic('copy')}Duplicate</button><button data-g-rm>${ic('trash-2')}Remove</button></div>
  <p class="fine">Drag any of them or use the arrow keys to move them all. <kbd>Shift</kbd> + click adds or drops a part, <kbd>Ctrl</kbd> + <kbd>C</kbd> and <kbd>V</kbd> also work between projects.</p>`;
const duplicatePicked = () => { const refs = picked(), p = doc.parts.find(q => q.ref === refs[0]); placeBlock(extract(doc, cat, refs), p.x + 2, p.y + 2); };
function groupPanelClick(e) {
  if (e.target.closest('[data-g-save]')) saveBlock($('blockname').value); else if (e.target.closest('[data-g-dup]')) duplicatePicked(); else if (e.target.closest('[data-g-rm]')) removePicked(); else return false;
  return true;
}
// mouse: box selection on the bare board, dragging a whole selection. Each returns true when it took the event.
function groupDown(ev, s, ref) {
  if (ev.shiftKey) return true;
  if (ref && picked().includes(ref)) { drag = { group: picked(), from: holeAt(s, ev), d: null }; return true; }
  if (!ref) { box = { a: holeAt(s, ev), b: null }; return true; }
  multi = []; return false;
}
function groupMove(s) {
  if (box) {
    if (!box.b && box.a.join() === mouse.join()) return true; box.b = mouse; s.querySelector('.ghost')?.remove(); const x0 = Math.min(box.a[0], mouse[0]), y0 = Math.min(box.a[1], mouse[1]), g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'ghost');
    g.innerHTML = `<rect x="${x0 * CELL}" y="${y0 * CELL}" width="${(Math.abs(box.a[0] - mouse[0]) + 1) * CELL}" height="${(Math.abs(box.a[1] - mouse[1]) + 1) * CELL}" rx="4" fill="#f0b94b" fill-opacity=".18" stroke="#f0b94b" stroke-width="2"/>`; s.appendChild(g); return true;
  }
  if (!drag?.group) return false;
  drag.dx = mouse[0] - drag.from[0]; drag.dy = mouse[1] - drag.from[1]; const d = clone(doc); for (const p of d.parts) if (drag.group.includes(p.ref)) { p.x += drag.dx; p.y += drag.dy; }
  const el = $('stage'), l = el.scrollLeft, t = el.scrollTop; el.innerHTML = svg(d, cat, { view, cell: CELL }); el.scrollLeft = l; el.scrollTop = t; return true;
}
function groupUp() {
  const eatClick = () => { swallow = true; setTimeout(() => { swallow = false; }, 50); };
  if (box) { const { a, b } = box; box = null; if (b) { eatClick(); pick(partsInside(doc, cat, a, b)); } return true; }
  if (!drag?.group) return false; const { dx, dy } = drag; drag = null; if (!dx && !dy) return true; eatClick(); shift(dx, dy); return true;
}
function shift(dx, dy) { const d = moveGroup(doc, cat, picked(), dx, dy); if (d) commitGroup(d); else { render(); toast('They do not all fit there.', true); } }
function groupKey(e) {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), many = picked().length > 1; if (modeOn()) return false;
  if (mod && k === 'a') { pick(doc.parts.map(p => p.ref)); return true; }
  if (mod && (k === 'c' || k === 'x') && !String(getSelection())) { const refs = copyPicked(); if (!refs.length) return false; if (k === 'x') { multi = refs; removePicked(); } return true; }
  if (mod && k === 'v' && clip) { placeBlock(clip, ...(mouse || [1, 1])); return true; }
  if (!many || armed) return false;
  if (mod && k === 'd') { duplicatePicked(); return true; }
  if (e.key === 'Delete' || e.key === 'Backspace') { removePicked(); return true; }
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (step && view !== 'schematic') { shift(view === 'bottom' ? -step[0] : step[0], step[1]); return true; }
  if (k === 'r') { toast('Rotate parts one at a time.', true); return true; }
  return false;
}
