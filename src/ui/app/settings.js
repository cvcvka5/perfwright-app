// Every setting in one list: what it is called, where it is kept, and the page that changes it.

const PREFS_KEY = 'perfwright-settings';
let prefs = {};
try {
  prefs = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
} catch {
  // no storage, or nothing readable in it: everything at its default
}
const remember = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // kept until the page is closed
  }
};

// a tool or an action, and the one letter that starts it
const KEYMAP = [
  ['select', 'Select', 'V'],
  ['trace', 'Solder trace or cut track', 'T'],
  ['wire', 'Jumper', 'J'],
  ['mount', 'Mounting hole', 'M'],
  ['erase', 'Erase', 'E'],
  ['note', 'Note', 'N'],
  ['rotate', 'Rotate the part', 'R'],
  ['stand', 'Stand a part up', 'U'],
  ['lock', 'Keep a part in place', 'L'],
  ['flip', 'Turn the board over', 'F'],
  ['spin', 'Turn the view a quarter', 'O'],
];

const onOffSetting = (id, cat, title, text, def = true) => ({ id, cat, title, text, type: 'bool', def });
const pickSetting = (id, cat, title, text, options) => ({
  id,
  cat,
  title,
  text,
  type: 'choice',
  options,
  def: options[0][0],
});
const numberSetting = (id, cat, title, text, def, min, max, step = 1) => ({
  id,
  cat,
  title,
  text,
  type: 'number',
  def,
  min,
  max,
  step,
});
// kept somewhere of its own already: the list only reads and sets it there
const elsewhere = (setting, get, set) => ({ ...setting, get, set });

const SETTINGS = [
  elsewhere(
    pickSetting('theme', 'Appearance', 'Theme', 'Colours of the whole page.', [
      ['dark', 'Dark'],
      ['light', 'Light'],
    ]),
    () => look.theme,
    v => setLook('theme', v),
  ),
  elsewhere(
    pickSetting('text', 'Appearance', 'Text size', 'Size of all the writing.', [
      ['normal', 'Normal'],
      ['large', 'Large'],
      ['larger', 'Larger'],
    ]),
    () => look.text,
    v => setLook('text', v),
  ),
  pickSetting('density', 'Appearance', 'Spacing', 'How tightly the bars and panels are packed.', [
    ['compact', 'Compact'],
    ['roomy', 'Roomy'],
  ]),
  pickSetting('accent', 'Appearance', 'Accent colour', 'Colour of buttons and of what is selected.', [
    ['amber', 'Amber'],
    ['blue', 'Blue'],
    ['green', 'Green'],
    ['violet', 'Violet'],
  ]),
  onOffSetting('activity', 'Layout', 'Icon bar', 'The strip of icons at the edge of the window.'),
  onOffSetting('library', 'Layout', 'Parts library', 'The side bar with the parts. Ctrl+B.'),
  onOffSetting('panel', 'Layout', 'Side panel', 'Checks, Build, Simulate and the rest. Ctrl+Alt+B.'),
  onOffSetting('swap', 'Layout', 'Parts on the right', 'The library and the side panel change places.', false),
  numberSetting('libraryWidth', 'Layout', 'Library width', 'In pixels. Its edge can be dragged too.', 318, 220, 520),
  numberSetting('panelWidth', 'Layout', 'Panel width', 'In pixels. Its edge can be dragged too.', 372, 260, 640),
  onOffSetting('toolbar', 'Layout', 'Tool row', 'Board size, views, routing and the circuit box under the title.'),
  onOffSetting('steps', 'Layout', 'Progress strip', 'The steps from parts to testing, above the board.'),
  onOffSetting('statusbar', 'Layout', 'Status bar', 'Counts, errors and hints along the bottom.'),
  onOffSetting('zoombar', 'Layout', 'Zoom buttons', 'In the corner of the board. Ctrl+wheel zooms either way.'),
  ...[
    ['checks', 'Checks'],
    ['smart', 'Tools'],
    ['part', 'Part'],
    ['nets', 'Nets'],
  ].map(([id, title]) =>
    onOffSetting('tab.' + id, 'Panel tabs', title, 'Its tab in the side panel. It still shows while it is open.'),
  ),
  onOffSetting('ruler', 'Board view', 'Hole numbers', 'Row and column numbers round the board.'),
  onOffSetting('tags', 'Board view', 'Part names', 'The name tag on every part, such as R1.'),
  elsewhere(
    onOffSetting('auto', 'Editing', 'Auto', 'A placed part gets power, support parts and routing added.', false),
    () => auto,
    v => v !== auto && $('auto').onclick(),
  ),
  pickSetting('routing', 'Editing', 'Routing style', 'What Route tries to save on a perfboard.', [
    ['balanced', 'Balanced'],
    ['traces', 'Fewest wires'],
    ['fewbends', 'Fewest bends'],
    ['wires', 'Fewest bridges'],
    ['clear', 'Jumpers clear of parts'],
    ['tidy', 'Tidy right angles'],
  ]),
  numberSetting('codeSize', 'Code and speech', 'Code text size', 'In pixels.', 12.5, 10, 22, 0.5),
  elsewhere(
    onOffSetting('aloud', 'Code and speech', 'Read build steps aloud', 'Needs a browser that can speak.', false),
    () => aloud,
    v => canSpeak && setAloud(v),
  ),
  ...KEYMAP.map(([id, title, def]) => ({
    id: 'key.' + id,
    cat: 'Keys',
    title,
    text: 'One letter. A letter already in use is swapped over.',
    type: 'key',
    def,
  })),
];
const settingOf = id => SETTINGS.find(s => s.id === id);

// what is stored is checked like anything typed, so an old or edited value cannot break the page
function valid(setting, value) {
  if (setting.type === 'bool') return typeof value === 'boolean';
  if (setting.type === 'choice') return setting.options.some(([v]) => v === value);
  if (setting.type === 'key') return typeof value === 'string' && /^[A-Z]$/.test(value);
  return Number.isFinite(value) && value >= setting.min && value <= setting.max;
}
function pref(id) {
  const s = settingOf(id);
  if (s.get) return s.get();
  return valid(s, prefs[id]) ? prefs[id] : s.def;
}
const keyOf = action => pref('key.' + action);
// which action a key press asks for, if it is one of the letters
const actionOf = e =>
  e.ctrlKey || e.metaKey || e.altKey ? undefined : KEYMAP.find(([id]) => keyOf(id) === e.key.toUpperCase())?.[0];

function setPref(id, value) {
  const s = settingOf(id);
  if (s.type === 'key') value = String(value).toUpperCase();
  if (!valid(s, value)) return false;
  if (s.set) s.set(value);
  else {
    if (s.type === 'key') {
      const holder = KEYMAP.find(([other]) => 'key.' + other !== id && keyOf(other) === value);
      if (holder) prefs['key.' + holder[0]] = pref(id);
    }
    prefs[id] = value;
    for (const key of Object.keys(prefs)) if (prefs[key] === settingOf(key)?.def) delete prefs[key];
    remember(PREFS_KEY, JSON.stringify(prefs));
  }
  if (s.type === 'key') drawTools();
  applyPrefs();
  return true;
}
const allPrefs = () => Object.fromEntries(SETTINGS.map(s => [s.id, pref(s.id)]));
// the whole set at once, as written in the JSON view; nothing changes if one line is wrong
function setAll(text) {
  const next = JSON.parse(text);
  if (!next || typeof next !== 'object' || Array.isArray(next))
    throw new Error('Write one object: { "theme": "dark" }');
  for (const [id, value] of Object.entries(next)) {
    const s = settingOf(id);
    if (!s) throw new Error(`There is no setting called ${id}`);
    if (!valid(s, value)) throw new Error(`${id} cannot be ${JSON.stringify(value)}`);
  }
  const keys = KEYMAP.map(([id, , def]) => next['key.' + id] ?? def);
  if (new Set(keys).size < keys.length) throw new Error('Two actions have the same letter');
  for (const s of SETTINGS) if (s.set) s.set(next[s.id] ?? s.def);
  prefs = Object.fromEntries(
    Object.entries(next).filter(([id, value]) => !settingOf(id).set && value !== settingOf(id).def),
  );
  remember(PREFS_KEY, JSON.stringify(prefs));
  drawTools();
  applyPrefs();
}

let settingsCat = '',
  asJson = false;
function controlFor(s) {
  const value = pref(s.id),
    at = `data-pref="${s.id}" id="pref-${s.id}"`;
  if (s.type === 'bool') return `<input type="checkbox" ${at} ${value ? 'checked' : ''}>`;
  if (s.type === 'choice')
    return `<select ${at}>${s.options.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  if (s.type === 'key') return `<input class="keyin" ${at} maxlength="1" value="${value}" autocomplete="off">`;
  return `<input type="number" ${at} min="${s.min}" max="${s.max}" step="${s.step}" value="${value}">`;
}
function drawSettings() {
  const words = $('prefq').value.trim().toLowerCase().split(/\s+/).filter(Boolean),
    cats = [...new Set(SETTINGS.map(s => s.cat))],
    shown = SETTINGS.filter(s => {
      const text = `${s.cat} ${s.title} ${s.text} ${s.id}`.toLowerCase();
      return words.length ? words.every(w => text.includes(w)) : !settingsCat || s.cat === settingsCat;
    });
  $('prefjson').setAttribute('aria-pressed', asJson);
  $('prefcats').hidden = $('preflist').hidden = asJson;
  $('prefcode').hidden = !asJson;
  $('prefcats').innerHTML = ['', ...cats]
    .map(
      c => `<button data-cat="${c}" class="${!words.length && c === settingsCat ? 'on' : ''}">${c || 'All'}</button>`,
    )
    .join('');
  $('preflist').innerHTML =
    (shown.length ? '' : note('info', 'No setting matches.')) +
    cats
      .map(c => {
        const rows = shown.filter(s => s.cat === c);
        return rows.length
          ? `<h4 class="grouph">${c}</h4>${rows
              .map(
                s => `<div class="pref${pref(s.id) === s.def ? '' : ' changed'}">
            <label for="pref-${s.id}"><b>${s.title}</b><small>${s.text}</small></label>${controlFor(s)}
            <button class="sq" data-reset="${s.id}" title="Back to the default" aria-label="Reset ${s.title}">${ic('undo-2')}</button></div>`,
              )
              .join('')}`
          : '';
      })
      .join('') +
    (!words.length && (!settingsCat || settingsCat === 'Editing')
      ? `<div class="row"><button data-open-board>${ic('ruler')}Board size, spacing and part sizes</button></div>`
      : '');
}
function showSettings(cat = '') {
  closeMenus();
  settingsCat = cat;
  asJson = false;
  $('prefq').value = '';
  $('preferr').textContent = '';
  drawSettings();
  if (!$('settings').open) $('settings').showModal();
}
$('prefq').oninput = () => {
  asJson = false;
  drawSettings();
};
$('prefjson').onclick = () => {
  asJson = !asJson;
  $('preftext').value = JSON.stringify(allPrefs(), null, 2);
  $('preferr').textContent = '';
  drawSettings();
};
$('prefsave').onclick = () => {
  try {
    setAll($('preftext').value);
    $('preferr').textContent = 'Saved.';
  } catch (e) {
    $('preferr').textContent = e.message;
  }
};
$('settings').addEventListener('change', e => {
  const id = e.target.dataset.pref;
  if (!id) return;
  const s = settingOf(id);
  setPref(id, s.type === 'bool' ? e.target.checked : s.type === 'number' ? +e.target.value : e.target.value);
  drawSettings();
});
$('settings').addEventListener('click', e => {
  const el = e.target.closest('button');
  if (el?.dataset.cat !== undefined) {
    settingsCat = el.dataset.cat;
    $('prefq').value = '';
    asJson = false;
    drawSettings();
  } else if (el?.dataset.reset) {
    setPref(el.dataset.reset, settingOf(el.dataset.reset).def);
    drawSettings();
  } else if (el && 'openBoard' in el.dataset) {
    $('settings').close();
    $('dimsbtn').onclick();
  }
});
