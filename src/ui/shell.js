// The application frame: saved projects, command search, shortcut help and the part menu.
// Inlined into index.html by scripts/build.mjs, so it shares that script's scope.
const STORE_KEY = 'perfwright-projects';
let store = emptyStore(); try { store = readStore(localStorage.getItem(STORE_KEY)); } catch {}
const project = () => store.items[store.current];
const projectName = () => project()?.name || UNTITLED;

// Everything is written as it happens. An untouched demo is "scratch": the next board may replace it.
function save(scratch) {
  if (project() || doc.parts.length) store.items[store.current] = { name: projectName(), updated: Date.now(), scratch: scratch === true, doc };
  persist();
}
function persist() {
  let ok = true;
  try { localStorage.setItem('perfwright', JSON.stringify(doc)); localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { ok = false; }
  showProject(ok);
}
function showProject(ok = true) {
  if (document.activeElement !== $('pname')) $('pname').value = projectName();
  $('psave').textContent = ok ? (project() ? 'Saved' : '') : 'Not saved'; $('psave').classList.toggle('bad', !ok);
  $('psave').title = ok ? 'Saved in this browser as you work' : 'Storage is full or blocked. Export the project to keep it.';
}
function rename(name) {
  if (!project()) store.items[store.current] = { name: UNTITLED, updated: Date.now(), doc };
  project().name = cleanText(name) || UNTITLED; project().scratch = false; save();
}
$('pname').onchange = () => { rename($('pname').value); $('pname').value = projectName(); };
$('pname').onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') $('pname').value = projectName(); $('pname').blur(); e.stopPropagation(); } };

// another window saved: keep its projects, stay on ours
addEventListener('storage', e => { if (e.key === STORE_KEY) store = { current: store.current, items: readStore(e.newValue).items }; });

function leaveBoard() { leaveModes(); code = null; codeOpen = false; codeError = null; codeWarnings = []; breaks.clear(); photo = null; $('toast').hidden = true; // a sketch belongs to one board
  selected = null; multi = []; armed = null; pinA = null; from = null; lastOut = null; hl = []; zoomed = false; $('gallery').hidden = true; }
// a new board arrives (demo, import, generator, New): work someone has touched is kept as its own project
function startDoc(d, name, scratch) {
  const cur = project();
  if (cur && !cur.scratch) { store.current = newId(store); past = []; future = []; } else past.push(doc);
  future = []; leaveBoard(); doc = relabel(d, cat);
  store = removeProject(store, store.current);
  if (name || doc.parts.length) store.items[store.current] = { name: freeName(store, cleanText(name) || UNTITLED), updated: Date.now(), scratch: scratch === true, doc };
  persist(); renderList(); render();
}
const projectText = () => { const own = ownUsed(doc, cat); return JSON.stringify({ name: projectName(), ...doc, ...(own.length ? { own } : {}) }, null, 1); };
function openKicad(text, name) {
  const r = importKicad(text, cat); startDoc(r.doc, name || 'KiCad import'); tab = 'checks';
  out(`<h4>${ic('file-down')}From KiCad</h4>` + note(r.failed.length ? 'warning' : 'ok', `<b>${r.doc.parts.length} parts, ${r.doc.nets.length} nets</b>${r.failed.length ? 'Could not route: ' + esc(r.failed.join(', ')) : 'Placed and routed.'}`)
    + (r.skipped.length ? note('warning', `<b>Left out, so this board is incomplete</b>${r.skipped.map(k => esc(`${k.what}: ${k.why}`)).join('<br>')}<br>Describe a part under Yours with the same name as its KiCad value, then import again.`) : '') + r.notes.map(t => note('info', esc(t))).join(''));
}
function openText(text, fallbackName) {
  try {
    if (isKicad(text)) return openKicad(text, fallbackName);
    const { doc: d, added } = parseWithOwn(text, cat), { name, ...board } = d; startDoc(board, name || fallbackName);
    if (added.length) { saveOwn(); renderList(); toast(`Added to your parts: ${added.map(p => p.name).join(', ')}. Check them before you solder.`); }
  }
  catch (e) { tab = 'checks'; out(note('error', esc(e.message))); }
}
function openProject(id) {
  const p = store.items[id]; if (!p) return;
  try { const d = parseProject(p.doc, cat); delete d.name; leaveBoard(); store.current = id; doc = d; past = []; future = []; persist(); renderList(); render(); }
  catch (e) { toast(e.message, true); }
}
function newProject() { startDoc(newDoc(doc.board.cols, doc.board.rows)); showGallery(); }

// ---- projects dialog ----
let doomed = null;
function drawProjects() {
  const all = projectList(store);
  $('projlist').innerHTML = all.length ? all.map(p => `<div class="proj${p.id === store.current ? ' on' : ''}">
    <button class="open" data-open="${p.id}">${ic('circuit-board')}<span><b>${esc(p.name)}</b><small>${p.doc.parts.length} parts · ${p.doc.board.cols} × ${p.doc.board.rows} · ${new Date(p.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span></button>
    <button class="sq" data-dup="${p.id}" title="Duplicate" aria-label="Duplicate ${esc(p.name)}">${ic('copy')}</button>
    ${doomed === p.id ? `<button class="danger" data-rm="${p.id}">Delete for good</button>` : `<button class="sq" data-rm="${p.id}" title="Delete" aria-label="Delete ${esc(p.name)}">${ic('trash-2')}</button>`}</div>`).join('')
    : `<p class="fine">Nothing saved yet. Place a part and this board is kept here.</p>`;
}
function showProjects() { closeMenus(); doomed = null; drawProjects(); $('projects').showModal(); }
$('projbtn').onclick = showProjects;
$('projnew').onclick = () => { $('projects').close(); newProject(); };
$('projimport').onclick = () => { $('projects').close(); $('file').click(); };
$('projlist').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) { $('projects').close(); return openProject(b.dataset.open); }
  if (b.dataset.dup) store = duplicateProject(store, b.dataset.dup, Date.now());
  if (b.dataset.rm) {
    if (doomed !== b.dataset.rm) doomed = b.dataset.rm;
    else {
      store = removeProject(store, doomed);
      if (doomed === store.current) { leaveBoard(); doc = newDoc(doc.board.cols, doc.board.rows); past = []; future = []; renderList(); render(); }
      doomed = null;
    }
  }
  persist(); drawProjects();
};

// ---- command search ----
const clickOn = id => () => $(id).click();
function commands(q) {
  const list = [
    { group: 'Board', title: 'Route board', icon: 'route', run: clickOn('route') },
    { group: 'Board', title: doc.board.strip ? 'Change to perfboard' : 'Change to stripboard', icon: 'rows-3', run: () => { $('kind').value = doc.board.strip ? 'perf' : 'strip'; $('kind').onchange(); } },
    { group: 'Board', title: 'Clear routes', icon: 'eraser', run: clickOn('clearroute') },
    { group: 'Board', title: 'Auto wiring on or off', icon: 'wand-sparkles', run: clickOn('auto') },
    { group: 'Board', title: 'Undo', icon: 'undo-2', keys: 'Ctrl Z', run: clickOn('undo') },
    { group: 'Board', title: 'Redo', icon: 'redo-2', keys: 'Ctrl Y', run: clickOn('redo') },
    ...(hasNano() ? [{ group: 'Board', title: 'Write Arduino code', icon: 'square-code', run: openCode }] : []),
    { group: 'View', title: 'Component side', icon: 'cpu', run: clickOn('vtop') },
    { group: 'View', title: 'Solder side', icon: 'flip-horizontal-2', run: clickOn('vbot') },
    { group: 'View', title: 'Schematic', icon: 'workflow', run: clickOn('vsch') },
    { group: 'View', title: 'Fit board to window', icon: 'maximize', run: () => $('zoom').querySelector('[data-z="0"]').click() },
    { group: 'Project', title: 'New project', icon: 'file-plus-2', run: newProject },
    { group: 'Project', title: 'Open a project', icon: 'folder-open', keys: 'Ctrl O', run: showProjects },
    { group: 'Project', title: 'Import a project file or KiCad netlist', icon: 'upload', run: () => $('file').click() },
    { group: 'Project', title: 'Demo circuits', icon: 'layout-grid', run: () => { if ($('gallery').hidden) $('demos').click(); } },
    { group: 'Project', title: 'Describe your own part', icon: 'puzzle', run: () => editOwn(null) },
    { group: 'Help', title: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', run: showKeys },
    ...TABS.map(([k, t, i]) => ({ group: 'Panel', title: `Show ${t}`, icon: i, run: () => setTab(k) })),
    ...TOOLBAR.map(([k, t, i, key]) => ({ group: 'Tool', title: t, icon: i, keys: key, run: () => setTool(k) })),
    ...TOOLS.filter(t => t[0] !== 'guide' && t[0] !== 'erc').map(([k, t, , i]) => ({ group: 'Smart', title: t, icon: i, run: () => { setTab('smart'); $('panel').querySelector(`[data-s="${k}"]`)?.click(); } })),
    ...[...$('exp').options].filter(o => o.value).map(o => ({ group: 'Export', title: `Export ${o.text}`, icon: 'download', run: () => exportAs(o.value) })),
    ...blocks.map(b => ({ group: 'Block', title: b.name, icon: 'blocks', run: () => placeBlock(b.doc) })), ...STARTERS.map(([n, t]) => ({ group: 'Block', title: n, icon: 'blocks', run: () => placeBlock(starter(t)) })),
    ...projectList(store).filter(p => p.id !== store.current).map(p => ({ group: 'Open', title: p.name, icon: 'circuit-board', run: () => openProject(p.id) })),
    ...DEMOS.map(([v, t, i]) => ({ group: 'Demo', title: t, icon: i, run: () => loadDemo(v) })),
  ];
  const found = findCommands(list, q);
  if (q.trim().length < 2) return found;
  const parts = CATALOG.parts.filter(p => partMatches(p, q.toLowerCase().trim())).slice(0, 6)
    .map(p => ({ group: 'Add part', title: p.name, icon: 'plus', run: () => arm(p.id) }));
  return [...found.slice(0, 8), ...parts, { group: 'Generate', title: `Build "${q.trim()}"`, icon: 'wand-sparkles', run: () => genText(q.trim()) }];
}
function arm(id) { leaveModes(); if (view !== 'top') setView('top'); armed = id; armedRot = 0; tool = 'select'; from = null; pinA = null; tab = 'part'; panelFor = id; $('gallery').hidden = true; renderList(); render(); }
let shown = [], at = 0;
function drawCommands() {
  shown = commands($('cmdq').value); at = Math.max(0, Math.min(at, shown.length - 1));
  $('cmdlist').innerHTML = shown.length ? shown.map((c, i) => `<div role="option" id="cmd${i}" aria-selected="${i === at}" data-i="${i}">${ic(c.icon)}<span>${esc(c.title)}</span><small>${c.group}</small>${c.keys ? `<kbd aria-hidden="true">${c.keys}</kbd>` : ''}</div>`).join('') : '<p class="fine">Nothing matches.</p>';
  $('cmdq').setAttribute('aria-activedescendant', shown.length ? 'cmd' + at : '');
  $('cmdlist').querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function showCommands() { if ($('cmdk').open) return; closeMenus(); $('cmdq').value = ''; at = 0; $('cmdk').showModal(); drawCommands(); }
function runCommand(i) { const c = shown[i]; if (!c) return; $('cmdk').close(); c.run(); }
$('cmdkbtn').onclick = showCommands;
$('cmdq').oninput = () => { at = 0; drawCommands(); };
$('cmdq').onkeydown = e => {
  const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (move) { e.preventDefault(); at = (at + move + shown.length) % (shown.length || 1); drawCommands(); }
  if (e.key === 'Enter') { e.preventDefault(); runCommand(at); }
};
$('cmdlist').onclick = e => { const o = e.target.closest('[data-i]'); if (o) runCommand(+o.dataset.i); };

// ---- shortcut help ----
const KEYS = [
  ['Anywhere', [['Ctrl K', 'Search commands, parts and projects'], ['Ctrl O', 'Projects'], ['Ctrl S', 'Save the project to a file'], ['Ctrl Z', 'Undo'], ['Ctrl Y', 'Redo'], ['?', 'This list']]],
  ['View', [['Ctrl wheel', 'Zoom (or pinch)'], ['Middle drag', 'Pan']]],
  ['Tools', [['V', 'Select'], ['T', 'Solder trace, or cut a strip'], ['J', 'Jumper'], ['E', 'Erase'], ['Esc', 'Stop what you are doing']]],
  ['Selected part', [['R', 'Rotate'], ['← ↑ → ↓', 'Move one hole'], ['Ctrl D', 'Duplicate'], ['Del', 'Remove'], ['Right click', 'Part menu']]],
  ['Several parts', [['Drag a box', 'Select'], ['Shift click', 'Add or drop one'], ['Ctrl A', 'Select all'], ['Ctrl C', 'Copy'], ['Ctrl X', 'Cut'], ['Ctrl V', 'Paste']]],
  ['Build mode', [['← →', 'Previous or next step'], ['Enter', 'Mark the step done']]],
];
function showKeys() { closeMenus(); $('keylist').innerHTML = KEYS.map(([h, rows]) => `<section><h4>${h}</h4>${rows.map(([k, t]) => `<div class="pinrow"><span>${t}</span><kbd>${k}</kbd></div>`).join('')}</section>`).join(''); $('keys').showModal(); }
$('keysbtn').onclick = showKeys;
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });

document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'k') { e.preventDefault(); showCommands(); }
  if (document.querySelector('dialog[open]')) return;
  if (mod && k === 'o') { e.preventDefault(); showProjects(); }
  if (window.__TAURI__ && mod && k === 'n') { e.preventDefault(); newProject(); }
  if (window.__TAURI__ && mod && /^[123]$/.test(k)) { e.preventDefault(); setTab(['checks', 'guide', 'sim'][k - 1]); }
  if (mod && k === 's') { e.preventDefault(); exportAs('json'); }
  if (e.key === '?' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) showKeys();
});

// ---- right click on a part ----
function closeMenus() { $('ctx').hidden = true; }
function partMenu(ev, ref) {
  selected = ref; armed = null; pinA = null; render();
  const item = (act, icon, text, key) => `<button role="menuitem" data-act="${act}">${ic(icon)}<span>${text}</span><kbd>${key}</kbd></button>`;
  const m = $('ctx'); m.dataset.ref = ref;
  multi = []; m.innerHTML = `<small>${ref}</small>${item('r', 'rotate-cw', 'Rotate', 'R')}${item('d', 'copy', 'Duplicate', 'Ctrl D')}${item('info', 'microchip', 'Pinout and value', '')}${item('Delete', 'trash-2', 'Remove', 'Del')}`;
  m.hidden = false; m.style.left = Math.min(ev.clientX, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(ev.clientY, innerHeight - m.offsetHeight - 8) + 'px';
  m.querySelector('button').focus();
}
$('ctx').onclick = e => {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return; closeMenus(); selected = $('ctx').dataset.ref;
  if (act === 'info') { panelFor = doc.parts.find(p => p.ref === selected)?.id; return setTab('part'); }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: act, ctrlKey: act === 'd' }));
  render();
};
$('ctx').onkeydown = e => { if (e.key === 'Escape') { closeMenus(); e.stopPropagation(); } const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (move) { e.preventDefault(); e.stopPropagation(); const all = [...$('ctx').querySelectorAll('button')]; all[(all.indexOf(document.activeElement) + move + all.length) % all.length].focus(); } };
addEventListener('pointerdown', e => { if (!$('ctx').contains(e.target)) closeMenus(); });

// a board saved before projects existed becomes the first one on its next save
showProject();
