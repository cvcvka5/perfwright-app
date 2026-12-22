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
    if (el.dataset.read !== undefined) { const v = parseFloat(el.value.replace(',', '.')); if (Number.isFinite(v)) readings[el.dataset.read] = v; else delete readings[el.dataset.read]; render(); }
    if (el.dataset.moving !== undefined) { if (el.checked) readings[el.dataset.moving] = 'moving'; else delete readings[el.dataset.moving]; render(); }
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
