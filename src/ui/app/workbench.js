// The frame round the board: the icon bar, side bars that hide and resize, and a mode with only the board.

let focused = false;

// puts the settings on the page; the stylesheet does the rest
function applyPrefs() {
  const body = document.body;
  for (const id of ['activity', 'library', 'panel', 'toolbar', 'steps', 'statusbar', 'zoombar'])
    body.classList.toggle('no-' + id, !pref(id));
  for (const b of $('tabs').querySelectorAll('[data-t]')) b.classList.toggle('off', !pref('tab.' + b.dataset.t));
  body.classList.toggle('swap', pref('swap'));
  body.classList.toggle('focus', focused);
  body.dataset.density = pref('density');
  document.documentElement.dataset.accent = pref('accent');
  body.style.setProperty('--lw-user', pref('libraryWidth') + 'px');
  body.style.setProperty('--rw-user', pref('panelWidth') + 'px');
  // a width that was never chosen follows the size of the window
  for (const [id, name] of [
    ['libraryWidth', '--lw-user'],
    ['panelWidth', '--rw-user'],
  ])
    if (pref(id) === settingOf(id).def) body.style.removeProperty(name);
  body.style.setProperty('--code-zoom', pref('codeSize') / 12.5);
  $('profile').value = pref('routing');
  for (const [act, id] of [
    ['library', 'library'],
    ['panel', 'panel'],
  ])
    $('activity')
      .querySelector(`[data-act="${act}"]`)
      .setAttribute('aria-pressed', pref(id) && !focused);
  $('activity').querySelector('[data-act="focus"]').setAttribute('aria-pressed', focused);
  if (!zoomed) render();
  else drawBoard();
}
const flip = id => {
  // asking for a side bar while only the board shows brings everything back
  const wasFocused = focused;
  focused = false;
  setPref(id, wasFocused ? true : !pref(id));
};
const toggleFocus = () => {
  focused = !focused;
  applyPrefs();
  if (focused) toast('Only the board. Ctrl+. brings the rest back.');
};
// a panel that is asked for is shown, also when it was put away
function revealPanel() {
  if (!focused && pref('panel')) return;
  focused = false;
  setPref('panel', true);
}

const ACTS = {
  library: () => flip('library'),
  panel: () => flip('panel'),
  search: () => showCommands(),
  projects: () => showProjects(),
  demos: () => $('demos').click(),
  focus: toggleFocus,
  settings: () => showSettings(),
};
$('activity').onclick = e => {
  const act = e.target.closest('button')?.dataset.act;
  if (act) ACTS[act]();
};
$('profile').onchange = () => setPref('routing', $('profile').value);

// the edge of a side bar drags it wider or narrower; a double click puts it back
for (const sash of document.querySelectorAll('.sash')) {
  const id = sash.dataset.width,
    s = () => settingOf(id);
  sash.addEventListener('pointerdown', down => {
    down.preventDefault();
    const bar = sash.closest('aside'),
      from = bar.getBoundingClientRect().width,
      onLeft = (id === 'libraryWidth') !== pref('swap'),
      sign = onLeft ? 1 : -1;
    let width = from;
    const move = m => {
      width = Math.round(Math.max(s().min, Math.min(s().max, from + sign * (m.clientX - down.clientX))));
      document.body.style.setProperty(id === 'libraryWidth' ? '--lw-user' : '--rw-user', width + 'px');
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (width !== from) setPref(id, width);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });
  sash.addEventListener('dblclick', () => setPref(id, s().def));
}
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const run =
    e.code === 'KeyB'
      ? e.altKey
        ? ACTS.panel
        : ACTS.library
      : e.key === ','
        ? ACTS.settings
        : e.key === '.' && toggleFocus;
  if (!run || (document.querySelector('dialog[open]') && e.key !== ',')) return;
  e.preventDefault();
  run();
});
