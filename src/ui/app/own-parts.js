// Parts the user describes.

const OWN_KEY = 'perfwright-own';
try {
  for (const s of JSON.parse(localStorage.getItem(OWN_KEY) || '[]'))
    try {
      addOwn(cat, makeOwn(s, s.id));
    } catch {}
} catch {}
const saveOwn = () => {
  try {
    localStorage.setItem(OWN_KEY, JSON.stringify(ownParts(cat).map(p => ({ id: p.id, ...p.spec }))));
  } catch {
    toast(
      'Storage is full or blocked. The part is lost when you close this window unless you export the project.',
      true,
    );
  }
};
const blankOwn = name => ({
  name: name || '',
  rows: 1,
  count: 4,
  spacing: 3,
  look: 'module',
  edge: 'above',
  width: 20,
  length: 15,
  height: 5,
  pins: ['VCC', 'GND', '', ''].map(n => ({ name: n, role: n ? guessRole(n) : 'passive' })),
});
// the signal pin a new value starts on
const freeSignal = () => own.pins.findIndex(p => !['power', 'ground', 'nc'].includes(p.role)) + 1 || 1;
function readingRows() {
  const field = (i, key, label, value, type = 'number') =>
    `<label>${label}<input data-value-row="${i}" data-field="${key}" type="${type}" ${type === 'number' ? 'step="any"' : 'maxlength="20"'} value="${esc(value)}"></label>`;
  const rows = (own.readings || []).map(
    (r, i) => `<fieldset class="reading"><legend>Value ${i + 1}</legend>
      ${field(i, 'name', 'Name', r.name, 'text')}${field(i, 'unit', 'Unit', r.unit, 'text')}${field(i, 'min', 'Smallest', r.min)}${field(i, 'max', 'Largest', r.max)}
      <label>Pin<select data-value-row="${i}" data-field="pin">${own.pins.map((p, k) => `<option value="${k + 1}" ${+r.pin === k + 1 ? 'selected' : ''}>${k + 1} ${esc(p.name)}</option>`).join('')}</select></label>
      ${field(i, 'low', 'Volts at smallest', r.low)}${field(i, 'high', 'Volts at largest', r.high)}
      <button data-value-drop="${i}">${ic('trash-2')}Remove</button></fieldset>`,
  );
  return `<h4>${ic('sliders-horizontal')}Sensor values <small class="fine">optional</small></h4>
    <p class="fine">Each one gets a slider in Simulate and sets the voltage of its pin, in a straight line between the two voltages.</p>${rows.join('')}
    ${rows.length < 4 ? `<div class="row"><button data-value-add>${ic('plus')}Add a value</button></div>` : ''}`;
}
let own = blankOwn(),
  ownId = null;
function editOwn(id, name) {
  ownId = id;
  own = id ? structuredClone(cat.get(id).spec) : blankOwn(name);
  runTool('own');
}
function ownPreview() {
  try {
    const d = makeOwn(own, 'own-0');
    return `<div class="hero">${thumb(d, 320, 170)}</div>${pinout(d)}`;
  } catch (e) {
    return note('warning', esc(e.message));
  }
}
addTool('own', {
  title: 'Your own part',
  icon: 'puzzle',
  html() {
    const pick = (key, list) =>
      `<select data-own="${key}">${list.map(([v, t]) => `<option value="${v}" ${String(own[key]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const num = (key, step = 1) => `<input data-own="${key}" type="number" step="${step}" min="0" value="${own[key]}">`;
    return `<div class="labform"><p class="fine">Take the numbers from the datasheet or measure the part with calipers. One hole is ${pitchNow()} mm.</p>
      <label>Name<input data-own="name" value="${esc(own.name)}" maxlength="40" placeholder="Flow sensor YF-S201"></label>
      <label>Pins in${pick('rows', [
        [1, 'one row'],
        [2, 'two rows'],
      ])}</label>
      <label>Pins per row${num('count')}</label>
      ${
        +own.rows === 2
          ? `<label>Holes between the rows, pin to pin${num('spacing')}</label><label>Looks like${pick('look', [
              ['module', 'a module'],
              ['chip', 'a chip'],
            ])}</label>`
          : `<label>Body sits${pick('edge', [
              ['above', 'above the pins'],
              ['centre', 'centred on the pins'],
              ['below', 'below the pins'],
            ])}</label>`
      }
      <label>Body width, mm${num('width', 0.1)}</label><label>Body length, mm${num('length', 0.1)}</label><label>Height, mm${num('height', 0.1)}</label></div>
      <label class="field">Datasheet link<input data-own="link" type="url" value="${esc(own.link || '')}" placeholder="https://"></label>
      <div id="ownpv">${ownPreview()}</div>
      <h4>${ic('list')}Pins <small class="fine">${+own.rows === 2 ? 'down the left side, then up the right' : 'left to right'}</small></h4>
      <table class="meter ownpins"><tr><th></th><th>Name</th><th>Does what</th></tr>${own.pins.map((p, i) => `<tr><td>${i + 1}</td><td><input data-pn="${i}" value="${esc(p.name)}" maxlength="14" aria-label="Name of pin ${i + 1}"></td><td><select data-pr="${i}" aria-label="Role of pin ${i + 1}">${PIN_ROLES.map(r => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${ROLE_NAME[r]}</option>`).join('')}</select></td></tr>`).join('')}</table>
      ${readingRows()}
      <div class="row"><button class="primary" data-own-save>${ic('check')}${ownId ? 'Save changes' : 'Add to library'}</button></div><p class="fine">Name the supply pins VCC, 3V3 or GND and Auto connects them. Double-check pin 1 before you solder.</p>`;
  },
  change(e) {
    // no redraw of the form here, so Tab keeps moving through it
    const el = e.target,
      k = el.dataset.own;
    if (el.dataset.valueRow !== undefined) {
      const key = el.dataset.field;
      own.readings[+el.dataset.valueRow][key] = key === 'name' || key === 'unit' ? el.value : +el.value;
    } else if (el.dataset.pn !== undefined) {
      const p = own.pins[+el.dataset.pn];
      p.name = el.value;
      p.role = guessRole(el.value);
      $('panel').querySelector(`[data-pr="${el.dataset.pn}"]`).value = p.role;
    } else if (el.dataset.pr !== undefined) own.pins[+el.dataset.pr].role = el.value;
    else if (k) {
      own[k] = ['name', 'look', 'edge', 'link'].includes(k) ? el.value : +el.value;
      if (k === 'rows' || k === 'count') {
        const n = Math.max(1, Math.min(80, own.rows * (own.count | 0)));
        own.pins = Array.from({ length: n }, (_, i) => own.pins[i] || { name: '', role: 'passive' });
        return render();
      }
    }
    $('ownpv').innerHTML = ownPreview();
  },
  click(e) {
    const drop = e.target.closest('[data-value-drop]');
    if (e.target.closest('[data-value-add]')) {
      (own.readings ||= []).push({ name: '', unit: '', min: 0, max: 100, pin: freeSignal(), low: 0, high: 3.3 });
      return render();
    }
    if (drop) {
      own.readings.splice(+drop.dataset.valueDrop, 1);
      return render();
    }
    if (!e.target.closest('[data-own-save]')) return;
    try {
      const old = ownId && cat.get(ownId),
        keep = old && old.pins.length === own.pins.length; // a different pin count would break boards that use it
      const def = makeOwn(own, keep ? ownId : freeOwnId(cat));
      addOwn(cat, def);
      saveOwn();
      catFilter = 'own';
      $('q').value = '';
      showChip();
      closeTool();
      tab = 'part';
      panelFor = def.id;
      selected = null;
      renderList();
      render();
      toast(
        old && !keep
          ? `Saved as a new part, because boards may use the ${old.pins.length}-pin one.`
          : `${def.name} is in your library. Drag it onto the board.`,
      );
    } catch (err) {
      toast(err.message, true);
    }
  },
});
function removeOwn(id) {
  const used = [
    doc,
    ...past,
    ...future,
    ...blocks.map(b => b.doc),
    ...Object.values(store.items).flatMap(p => [p, ...(p.versions ?? [])].map(v => v.doc)),
  ].some(d => d.parts.some(p => p.id === id));
  if (used) return toast('A project or block still uses this part, so it stays in your library.', true);
  dropOwn(cat, id);
  saveOwn();
  panelFor = null;
  armed = null;
  renderList();
  render();
}
