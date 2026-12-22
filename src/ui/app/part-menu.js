// The menu on a right click.

function closeMenus() {
  $('ctx').hidden = true;
}
function partMenu(ev, ref) {
  selected = ref;
  armed = null;
  pinA = null;
  render();
  const item = (act, icon, text, key) =>
    `<button role="menuitem" data-act="${act}">${ic(icon)}<span>${text}</span><kbd>${key}</kbd></button>`;
  const m = $('ctx');
  m.dataset.ref = ref;
  multi = [];
  m.innerHTML = `<small>${ref}</small>${item('r', 'rotate-cw', 'Rotate', 'R')}${item('d', 'copy', 'Duplicate', 'Ctrl D')}${item('info', 'microchip', 'Pinout and value', '')}${item('Delete', 'trash-2', 'Remove', 'Del')}`;
  m.hidden = false;
  m.style.left = Math.min(ev.clientX, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(ev.clientY, innerHeight - m.offsetHeight - 8) + 'px';
  m.querySelector('button').focus();
}
$('ctx').onclick = e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  closeMenus();
  selected = $('ctx').dataset.ref;
  if (act === 'info') {
    panelFor = doc.parts.find(p => p.ref === selected)?.id;
    return setTab('part');
  }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: act, ctrlKey: act === 'd' }));
  render();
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
