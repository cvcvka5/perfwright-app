// The menu on a right click.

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
function closeMenus() {
  $('ctx').hidden = true;
}
function partMenu(ev, ref) {
  selected = ref;
  armed = null;
  pinA = null;
  render();
  const item = ([act, icon, text, key]) =>
    `<button role="menuitem" data-act="${act}">${ic(icon)}<span>${text}</span><kbd>${KEYMAP.some(([id]) => id === key) ? keyOf(key) : key}</kbd></button>`;
  const m = $('ctx');
  m.dataset.ref = ref;
  multi = [];
  m.innerHTML = `<small>${ref}</small>${partActions(ref).map(item).join('')}`;
  m.hidden = false;
  m.style.left = Math.min(ev.clientX, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(ev.clientY, innerHeight - m.offsetHeight - 8) + 'px';
  m.querySelector('button').focus();
}
$('ctx').onclick = e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  closeMenus();
  partAction(act, $('ctx').dataset.ref);
};
$('ctx').onkeydown = e => {
  if (e.key === 'Escape') {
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
};
addEventListener('pointerdown', e => {
  if (!$('ctx').contains(e.target)) closeMenus();
});

// a board saved before projects existed becomes the first one on its next save
showProject();
