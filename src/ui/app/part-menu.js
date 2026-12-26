// The menu on a right click: on a part, the board, a part in the library, a panel tab, or anywhere else
// for the layout. It is the one way to arrange the page, so nothing extra has to sit on screen.

// what can be done with a part that is on the board: [action, icon, name, key or the KEYMAP action whose letter it is]
const PART_ACTIONS = [
  ['r', 'rotate-cw', 'Rotate', 'rotate'],
  ['u', 'arrow-up-from-line', 'Stand up or lay flat', 'stand'],
  ['d', 'copy', 'Duplicate', 'Ctrl D'],
  ['l', 'lock', 'Keep in place', 'lock'],
  ['case', 'box', 'Wire off board', ''],
  ['info', 'microchip', 'Pinout and value', ''],
  ['Delete', 'trash-2', 'Remove', 'Del'],
];
// Stand up is only offered for parts that can, and the Keep in place entry that switches it off says so
// the letters can be changed in the settings; the other keys are fixed
const shownKey = key => (KEYMAP.some(([id]) => id === key) ? keyOf(key) : key);
const partActions = ref => {
  const part = doc.parts.find(p => p.ref === ref);
  // a part on the case has no direction on the board
  const offered = act => (act === 'u' ? canStand(cat.get(part?.id)) && !part.onCase : act !== 'r' || !part?.onCase);
  return PART_ACTIONS.filter(([act]) => offered(act)).map(a => {
    if (a[0] === 'l' && part?.fixed) return ['l', 'lock-open', 'Free to move', 'lock'];
    return a[0] === 'case' && part?.onCase ? ['case', 'circuit-board', 'Move to board', ''] : a;
  });
};
function partAction(act, ref) {
  selected = ref;
  // the action is for this part, not for one still waiting to be placed
  armed = null;
  if (act === 'case') return moveToCase(ref);
  if (act === 'info') {
    panelFor = doc.parts.find(p => p.ref === ref)?.id;
    return setTab('part');
  }
  // the letters may have been changed in the settings
  const letter = { r: 'rotate', u: 'stand', l: 'lock' }[act];
  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: letter ? keyOf(letter).toLowerCase() : act, ctrlKey: act === 'd' }),
  );
  render();
}
// '-' draws a line; an entry is what it says, its icon, what it does, and a key or a tick
const entry = (text, icon, run, key = '', on) => ({ text, icon, run, key, on });
let menuRuns = [],
  menuFrom = null;
function closeMenus() {
  if ($('ctx').hidden) return;
  $('ctx').hidden = true;
  if ($('ctx').contains(document.activeElement)) menuFrom?.focus?.();
}
function openMenu(at, title, entries) {
  const m = $('ctx'),
    keep = entries.filter((e, i) => e !== '-' || (i && entries[i - 1] !== '-' && i < entries.length - 1));
  menuRuns = keep.map(e => e.run);
  m.setAttribute('aria-label', title || 'Board');
  m.innerHTML =
    (title ? `<small>${esc(title)}</small>` : '') +
    keep
      .map((e, i) => {
        if (e === '-') return '<hr role="separator">';
        const role = e.on === undefined ? 'menuitem' : 'menuitemcheckbox',
          icon = e.on === undefined ? e.icon : e.on ? 'check' : '';
        return `<button role="${role}" data-i="${i}" ${e.act ? `data-act="${e.act}"` : ''} ${e.on === undefined ? '' : `aria-checked="${e.on}"`}>${icon ? ic(icon) : '<i></i>'}<span>${e.text}</span><kbd>${e.key}</kbd></button>`;
      })
      .join('');
  m.hidden = false;
  m.style.left = Math.max(8, Math.min(at.clientX, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(at.clientY, innerHeight - m.offsetHeight - 8)) + 'px';
  m.querySelector('button').focus({ preventScroll: true });
}

function partMenu(ev, ref) {
  selected = ref;
  armed = null;
  pinA = null;
  render();
  multi = [];
  openMenu(
    ev,
    ref,
    partActions(ref).map(([act, icon, text, key]) => ({
      ...entry(text, icon, () => partAction(act, ref), shownKey(key)),
      act,
    })),
  );
}

const zoomTo = z => () => $('zoom').querySelector(`[data-z="${z}"]`).click();
const toggle = (text, id) => entry(text, '', () => setPref(id, !pref(id)), '', pref(id));
const settingsEntry = () => entry('Settings…', 'settings', () => showSettings(), 'Ctrl ,');
const resetLayout = () => {
  focused = false;
  for (const s of SETTINGS) if (s.cat === 'Layout' || s.cat === 'Panel tabs') setPref(s.id, s.def);
};

function layoutMenu(at) {
  openMenu(at, 'Layout', [
    toggle('Parts library', 'library'),
    toggle('Side panel', 'panel'),
    toggle('Icon bar', 'activity'),
    toggle('Tool row', 'toolbar'),
    toggle('Progress strip', 'steps'),
    toggle('Status bar', 'statusbar'),
    toggle('Zoom buttons', 'zoombar'),
    '-',
    toggle('Parts on the right', 'swap'),
    entry('Only the board', '', toggleFocus, 'Ctrl .', focused),
    entry(
      'Light theme',
      '',
      () => setPref('theme', pref('theme') === 'light' ? 'dark' : 'light'),
      '',
      pref('theme') === 'light',
    ),
    '-',
    entry('Reset layout', 'undo-2', resetLayout),
    settingsEntry(),
  ]);
}

function boardMenu(at) {
  const flat = view !== 'schematic';
  openMenu(at, '', [
    entry('Undo', 'undo-2', clickOn('undo'), 'Ctrl Z'),
    entry('Redo', 'redo-2', clickOn('redo'), 'Ctrl Y'),
    '-',
    entry('Add a part…', 'plus', () => showCommands(), 'Ctrl K'),
    ...(flat
      ? [
          entry('Route board', 'route', clickOn('route')),
          entry('Clear routes', 'eraser', clickOn('clearroute')),
          entry('Remove all wires', 'eraser', removeWires),
        ]
      : []),
    ...(brain() ? [entry(`Write ${language().title}`, 'square-code', () => openCode())] : []),
    '-',
    entry('Component side', 'cpu', clickOn('vtop'), '', view === 'top'),
    entry('Solder side', 'flip-horizontal-2', clickOn('vbot'), '', view === 'bottom'),
    entry('Schematic', 'workflow', clickOn('vsch'), '', view === 'schematic'),
    entry('3D view', 'box', show3d),
    ...(flat ? [entry('Copy a picture', 'copy', copyPicture)] : []),
    '-',
    entry('Zoom in', 'zoom-in', zoomTo('+')),
    entry('Zoom out', 'zoom-out', zoomTo('-')),
    entry('Fit to window', 'maximize', zoomTo('0')),
    '-',
    entry('Layout…', 'layout-grid', () => layoutMenu(at)),
    settingsEntry(),
  ]);
}

function libraryMenu(at, id) {
  openMenu(at, cat.get(id).name, [
    entry('Place on the board', 'plus', () => {
      armed = null; // a click on the part that is already picked would put it down again
      $('plist')
        .querySelector(`.part[data-id="${CSS.escape(id)}"]`)
        ?.click();
    }),
    entry('Pinout and value', 'microchip', () => {
      panelFor = id;
      setTab('part');
    }),
    '-',
    entry('Hide the parts library', 'puzzle', ACTS.library, 'Ctrl B'),
    entry('Layout…', 'layout-grid', () => layoutMenu(at)),
  ]);
}

function tabMenu(at, key) {
  openMenu(at, 'Side panel', [
    ...TAB_ORDER.map(k =>
      entry(PANELS[k].title, '', () => setPref('tab.' + k, !pref('tab.' + k)), '', pref('tab.' + k)),
    ),
    '-',
    entry(`Open ${PANELS[key].title}`, PANELS[key].icon, () => setTab(key)),
    entry('Hide the side panel', 'list-checks', ACTS.panel, 'Ctrl Alt B'),
    entry('Layout…', 'layout-grid', () => layoutMenu(at)),
  ]);
}

// text keeps the browser's own menu, for copy and paste; the stage answers for itself in board.js
document.addEventListener('contextmenu', e => {
  // answered already; by now that menu may have redrawn the board and taken the clicked element with it
  if (e.defaultPrevented) return;
  const on = sel => e.target.closest?.(sel);
  if (on('input, textarea, select, [contenteditable="true"], dialog, #code, a[href]')) return;
  e.preventDefault();
  if (on('#ctx')) return;
  menuFrom = document.activeElement;
  const part = on('#plist .part'),
    tabButton = on('#tabs button[data-t]');
  if (part) libraryMenu(e, part.dataset.id);
  else if (tabButton) tabMenu(e, tabButton.dataset.t);
  else layoutMenu(e);
});

$('ctx').onclick = e => {
  const i = e.target.closest('[data-i]')?.dataset.i;
  if (i === undefined) return;
  closeMenus();
  menuRuns[i]();
};
$('ctx').onkeydown = e => {
  if (e.key === 'Escape' || e.key === 'Tab') {
    e.preventDefault();
    closeMenus();
    e.stopPropagation();
  }
  const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (move) {
    e.preventDefault();
    e.stopPropagation();
    const all = [...$('ctx').querySelectorAll('button')];
    all[(all.indexOf(document.activeElement) + move + all.length) % all.length].focus();
  }
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    e.stopPropagation();
    [...$('ctx').querySelectorAll('button')].at(e.key === 'Home' ? 0 : -1).focus();
  }
};
addEventListener('pointerdown', e => {
  if (!$('ctx').contains(e.target)) closeMenus();
});
addEventListener('blur', closeMenus);
addEventListener('resize', closeMenus);
// a board saved before projects existed becomes the first one on its next save
showProject();
