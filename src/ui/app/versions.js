// Version history: name the board as it is now, and go back to it later.

function drawVersions() {
  const all = project()?.versions ?? [];
  $('verlist').innerHTML = all.length
    ? all
        .map(
          (v, i) => `<div class="proj">
    <span class="ver">${ic('history')}<span><b>${esc(v.name)}</b><small>${plural(v.doc.parts.length, 'part')} · ${v.doc.board.cols} × ${v.doc.board.rows} · ${new Date(v.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></span></span>
    <button data-back="${i}">Restore</button><button data-fork="${i}">Open as new</button>
    ${doomedVersion === i ? `<button class="danger" data-drop="${i}">Delete for good</button>` : `<button class="sq" data-drop="${i}" title="Delete" aria-label="Delete ${esc(v.name)}">${ic('trash-2')}</button>`}</div>`,
        )
        .reverse()
        .join('')
    : `<p class="fine">No versions yet. Save one before a big change, such as moving to stripboard.</p>`;
}
let doomedVersion = null;
function showVersions() {
  closeMenus();
  doomedVersion = null;
  drawVersions();
  $('versions').showModal();
}
function saveVersion(name) {
  if (!project() && doc.parts.length) save(); // the board the app opened with is not saved yet
  if (!project()) return toast('There is nothing on this board to keep yet.', true);
  const before = store;
  const item = { ...addVersion(project(), name, doc, Date.now()), scratch: false };
  store = { ...store, items: { ...store.items, [store.current]: item } };
  if (!persist()) {
    store = before;
    persist();
    return toast('Storage is full. Delete an old version or project first.', true);
  }
  toast(`Kept as "${item.versions.at(-1).name}".`);
  drawVersions();
}
// the version becomes a project of its own, and this one stays as it is
function forkVersion(i) {
  const v = project().versions[i];
  try {
    const d = parseProject(v.doc, cat),
      name = `${projectName()} (${v.name})`;
    delete d.name;
    $('versions').close();
    startDoc(d, name);
    toast(`Opened as "${projectName()}".`);
  } catch (e) {
    toast(e.message, true);
  }
}
function restoreVersion(i) {
  const v = project().versions[i];
  try {
    const d = parseProject(v.doc, cat);
    delete d.name;
    $('versions').close();
    leaveBoard();
    commit(d); // one Undo brings back what was on the board
    renderList();
    toast(`Back to "${v.name}". Undo returns to where you were.`);
  } catch (e) {
    toast(e.message, true);
  }
}
$('verbtn').onclick = showVersions;
$('verform').onsubmit = e => {
  e.preventDefault();
  saveVersion($('vername').value);
  $('vername').value = '';
};
$('verlist').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.back) return restoreVersion(+b.dataset.back);
  if (b.dataset.fork) return forkVersion(+b.dataset.fork);
  const i = +b.dataset.drop;
  if (doomedVersion !== i) doomedVersion = i;
  else {
    store.items[store.current] = removeVersion(project(), i);
    doomedVersion = null;
    persist();
  }
  drawVersions();
};
