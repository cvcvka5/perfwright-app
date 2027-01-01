// Saved projects, opening files, and the projects dialog.

// The application frame: saved projects, command search, shortcut help and the part menu.
const STORE_KEY = 'perfwright-projects';
let store = emptyStore();
try {
  const saved = localStorage.getItem(STORE_KEY);
  store = readStore(saved);
  // saved projects that cannot be read are kept aside, because the next change writes over them
  if (saved && !Object.keys(store.items).length && !/^\{"current":/.test(saved)) {
    localStorage.setItem(STORE_KEY + '-unreadable', saved);
    setTimeout(() => toast('Your saved projects could not be read. A copy was kept in this browser.', true), 500);
  }
} catch {}
const project = () => store.items[store.current];
const projectName = () => project()?.name || UNTITLED;

// Everything is written as it happens. An untouched demo is "scratch": the next board may replace it.
function save(scratch) {
  if (project() || doc.parts.length)
    store.items[store.current] = {
      ...project(),
      name: projectName(),
      updated: Date.now(),
      // a board with saved versions is never thrown away for the next demo
      scratch: scratch === true && !project()?.versions?.length,
      doc,
    };
  persist();
}
let unsaved = false;
// closing now would lose the work: let the browser ask
addEventListener('beforeunload', e => {
  if (!unsaved && !hasDrafts()) return;
  e.preventDefault();
  e.returnValue = '';
});
function persist() {
  let ok = true;
  try {
    localStorage.setItem('perfwright', JSON.stringify(doc));
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    ok = false;
  }
  unsaved = !ok;
  showProject(ok);
  return ok;
}
const PAGE_TITLE = document.title;
function showProject(ok = true) {
  // several tabs of the app can be told apart by their boards
  document.title = projectName() === UNTITLED ? PAGE_TITLE : `${projectName()} · Perfwright`;
  if (document.activeElement !== $('pname')) $('pname').value = projectName();
  const link = fileLinks.get(store.current),
    behind = link && link.written !== projectText();
  const typed = hasDrafts(store.current);
  $('psave').textContent = !ok
    ? 'Not saved'
    : typed
      ? 'Code not saved'
      : behind
        ? 'File not saved'
        : project()
          ? 'Saved'
          : '';
  $('psave').classList.toggle('bad', !ok);
  $('psave').title = !ok
    ? 'Storage is full or blocked. Export the project to keep it.'
    : behind
      ? `${link.name} is behind. Ctrl S writes it.`
      : link
        ? `Saved in ${link.name}`
        : 'Saved in this browser as you work';
  // stays until a save works again
  $('nosave').hidden = ok;
}
$('nosave-file').onclick = () => exportAs('json');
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
// a press selects the whole name, so typing replaces it; the release must not undo that
let nameJustFocused = false;
$('pname').onfocus = e => {
  e.target.select();
  nameJustFocused = true;
};
$('pname').onmouseup = e => {
  if (nameJustFocused) e.preventDefault();
  nameJustFocused = false;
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
  liveForget();
  code = null;
  codeOpen = false;
  codeError = null;
  codeWarnings = [];
  breakSets.clear();
  breaks = new Set();
  openFile('');
  units = [];
  nano = null;
  codeRef = '';
  otherErrors = [];
  runLog = [];
  photo = null;
  $('toast').hidden = true; // a sketch belongs to one board
  selected = null;
  multi = [];
  sheetReset();
  selNet = null;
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
  if (cur && (!cur.scratch || hasDrafts(store.current))) {
    store.current = newId(store);
    past = [];
    future = [];
  } else past.push(doc);
  future = [];
  leaveBoard();
  doc = relabel(d, cat);
  fileLinks.delete(store.current);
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
// a file keeps its own name even when a second project here had to be numbered
function nameInFile(id = store.current) {
  const link = fileLinks.get(id),
    name = id === store.current ? projectName() : store.items[id].name;
  return link && name === link.as ? link.title : name;
}
const projectText = (id = store.current) => {
  const of = id === store.current ? doc : store.items[id].doc,
    own = ownUsed(of, cat);
  return JSON.stringify({ name: nameInFile(id), ...of, ...(own.length ? { own } : {}) }, null, 1);
};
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
  const q = $('projq').value.trim().toLowerCase(),
    all = projectList(store).filter(p => p.name.toLowerCase().includes(q));
  $('projlist').innerHTML = all.length
    ? all
        .map(
          p => `<div class="proj${p.id === store.current ? ' on' : ''}">
    <button class="open" data-open="${p.id}">${ic('circuit-board')}<span><b>${esc(p.name)}</b><small>${plural(p.doc.parts.length, 'part')} · ${p.doc.board.cols} × ${p.doc.board.rows} · ${new Date(p.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span></button>
    <button class="sq" data-dup="${p.id}" title="Duplicate" aria-label="Duplicate ${esc(p.name)}">${ic('copy')}</button>
    ${doomed === p.id ? `<button class="danger" data-rm="${p.id}">Delete for good</button>` : `<button class="sq" data-rm="${p.id}" title="Delete" aria-label="Delete ${esc(p.name)}">${ic('trash-2')}</button>`}</div>`,
        )
        .join('')
    : `<p class="fine">${q ? 'No project has that name.' : 'Nothing saved yet. Place a part and this board is kept here.'}</p>`;
}
function showProjects() {
  closeMenus();
  doomed = null;
  $('projq').value = '';
  drawProjects();
  $('projects').showModal();
  $('projq').focus();
}
$('projbtn').onclick = showProjects;
$('projq').oninput = drawProjects;
$('projq').onkeydown = e => {
  if (e.key !== 'Enter') return;
  e.preventDefault(); // the focus goes back to the projects button, which Enter would press again
  $('projlist').querySelector('[data-open]')?.click();
};
$('projnew').onclick = () => {
  $('projects').close();
  newProject();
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
      fileLinks.delete(doomed);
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
