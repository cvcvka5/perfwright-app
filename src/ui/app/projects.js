// Saved projects, opening files, and the projects dialog.

// The application frame: saved projects, command search, shortcut help and the part menu.
const STORE_KEY = 'perfwright-projects';
let store = emptyStore();
try {
  store = readStore(localStorage.getItem(STORE_KEY));
} catch {}
const project = () => store.items[store.current];
const projectName = () => project()?.name || UNTITLED;

// Everything is written as it happens. An untouched demo is "scratch": the next board may replace it.
function save(scratch) {
  if (project() || doc.parts.length)
    store.items[store.current] = { name: projectName(), updated: Date.now(), scratch: scratch === true, doc };
  persist();
}
function persist() {
  let ok = true;
  try {
    localStorage.setItem('perfwright', JSON.stringify(doc));
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    ok = false;
  }
  showProject(ok);
}
function showProject(ok = true) {
  if (document.activeElement !== $('pname')) $('pname').value = projectName();
  $('psave').textContent = ok ? (project() ? 'Saved' : '') : 'Not saved';
  $('psave').classList.toggle('bad', !ok);
  $('psave').title = ok
    ? 'Saved in this browser as you work'
    : 'Storage is full or blocked. Export the project to keep it.';
}
function rename(name) {
  if (!project()) store.items[store.current] = { name: UNTITLED, updated: Date.now(), doc };
  project().name = cleanText(name) || UNTITLED;
  project().scratch = false;
  save();
}
$('pname').onchange = () => {
  rename($('pname').value);
  $('pname').value = projectName();
};
$('pname').onkeydown = e => {
  if (e.key === 'Enter' || e.key === 'Escape') {
    if (e.key === 'Escape') $('pname').value = projectName();
    $('pname').blur();
    e.stopPropagation();
  }
};

// another window saved: keep its projects, stay on ours
addEventListener('storage', e => {
  if (e.key === STORE_KEY) store = { current: store.current, items: readStore(e.newValue).items };
});

function leaveBoard() {
  leaveModes();
  closeTool();
  code = null;
  codeOpen = false;
  codeError = null;
  codeWarnings = [];
  breaks.clear();
  photo = null;
  $('toast').hidden = true; // a sketch belongs to one board
  selected = null;
  multi = [];
  armed = null;
  pinA = null;
  from = null;
  lastOut = null;
  hl = [];
  zoomed = false;
  $('gallery').hidden = true;
}
// a new board arrives (demo, import, generator, New): work someone has touched is kept as its own project
function startDoc(d, name, scratch) {
  const cur = project();
  if (cur && !cur.scratch) {
    store.current = newId(store);
    past = [];
    future = [];
  } else past.push(doc);
  future = [];
  leaveBoard();
  doc = relabel(d, cat);
  store = removeProject(store, store.current);
  if (name || doc.parts.length)
    store.items[store.current] = {
      name: freeName(store, cleanText(name) || UNTITLED),
      updated: Date.now(),
      scratch: scratch === true,
      doc,
    };
  persist();
  renderList();
  render();
}
const projectText = () => {
  const own = ownUsed(doc, cat);
  return JSON.stringify({ name: projectName(), ...doc, ...(own.length ? { own } : {}) }, null, 1);
};
function openKicad(text, name) {
  const r = importKicad(text, cat);
  startDoc(r.doc, name || 'KiCad import');
  tab = 'checks';
  out(
    `<h4>${ic('file-down')}From KiCad</h4>` +
      note(
        r.failed.length ? 'warning' : 'ok',
        `<b>${r.doc.parts.length} parts, ${r.doc.nets.length} nets</b>${r.failed.length ? 'Could not route: ' + esc(r.failed.join(', ')) : 'Placed and routed.'}`,
      ) +
      (r.skipped.length
        ? note(
            'warning',
            `<b>Left out, so this board is incomplete</b>${r.skipped.map(k => esc(`${k.what}: ${k.why}`)).join('<br>')}<br>Describe a part under Yours with the same name as its KiCad value, then import again.`,
          )
        : '') +
      r.notes.map(t => note('info', esc(t))).join(''),
  );
}
function openText(text, fallbackName) {
  try {
    if (isKicad(text)) return openKicad(text, fallbackName);
    const { doc: d, added } = parseWithOwn(text, cat),
      { name, ...board } = d;
    startDoc(board, name || fallbackName);
    if (added.length) {
      saveOwn();
      renderList();
      toast(`Added to your parts: ${added.map(p => p.name).join(', ')}. Check them before you solder.`);
    }
  } catch (e) {
    tab = 'checks';
    out(note('error', esc(e.message)));
  }
}
function openProject(id) {
  const p = store.items[id];
  if (!p) return;
  try {
    const d = parseProject(p.doc, cat);
    delete d.name;
    leaveBoard();
    store.current = id;
    doc = d;
    past = [];
    future = [];
    persist();
    renderList();
    render();
  } catch (e) {
    toast(e.message, true);
  }
}
function newProject() {
  startDoc(newDoc(doc.board.cols, doc.board.rows));
  showGallery();
}

let doomed = null;
function drawProjects() {
  const all = projectList(store);
  $('projlist').innerHTML = all.length
    ? all
        .map(
          p => `<div class="proj${p.id === store.current ? ' on' : ''}">
    <button class="open" data-open="${p.id}">${ic('circuit-board')}<span><b>${esc(p.name)}</b><small>${p.doc.parts.length} parts · ${p.doc.board.cols} × ${p.doc.board.rows} · ${new Date(p.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span></button>
    <button class="sq" data-dup="${p.id}" title="Duplicate" aria-label="Duplicate ${esc(p.name)}">${ic('copy')}</button>
    ${doomed === p.id ? `<button class="danger" data-rm="${p.id}">Delete for good</button>` : `<button class="sq" data-rm="${p.id}" title="Delete" aria-label="Delete ${esc(p.name)}">${ic('trash-2')}</button>`}</div>`,
        )
        .join('')
    : `<p class="fine">Nothing saved yet. Place a part and this board is kept here.</p>`;
}
function showProjects() {
  closeMenus();
  doomed = null;
  drawProjects();
  $('projects').showModal();
}
$('projbtn').onclick = showProjects;
$('projnew').onclick = () => {
  $('projects').close();
  newProject();
};
$('projimport').onclick = () => {
  $('projects').close();
  $('file').click();
};
$('projlist').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.open) {
    $('projects').close();
    return openProject(b.dataset.open);
  }
  if (b.dataset.dup) store = duplicateProject(store, b.dataset.dup, Date.now());
  if (b.dataset.rm) {
    if (doomed !== b.dataset.rm) doomed = b.dataset.rm;
    else {
      store = removeProject(store, doomed);
      if (doomed === store.current) {
        leaveBoard();
        doc = newDoc(doc.board.cols, doc.board.rows);
        past = [];
        future = [];
        renderList();
        render();
      }
      doomed = null;
    }
  }
  persist();
  drawProjects();
};
