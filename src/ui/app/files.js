// The project's file on disk: Ctrl S writes back to it, as in any desktop program.

const desktop = window.__TAURI__?.core;
const fileLinks = new Map(); // project id -> { name, write(text), written }
const FILE_TYPES = [{ description: 'Perfwright project', accept: { 'application/json': ['.perfwright', '.json'] } }];

const handleLink = handle => ({
  name: handle.name,
  write: async text => {
    const out = await handle.createWritable();
    await out.write(text);
    await out.close();
  },
});
// the desktop shell keeps the paths; the page only gets a number for each
const pathLink = (token, name) => ({ name, write: text => desktop.invoke('write_project', { token, text }) });

async function pickTarget(suggested) {
  if (!desktop) return handleLink(await window.showSaveFilePicker({ suggestedName: suggested, types: FILE_TYPES }));
  const got = await desktop.invoke('pick_project', { name: suggested });
  return got && pathLink(...got);
}
// as: ask for a new file even if the project has one
async function saveProject(as) {
  // Firefox and Safari cannot write to a chosen file
  if (!desktop && !window.showSaveFilePicker) return exportAs('json');
  try {
    if (!project()) rename(UNTITLED);
    const id = store.current;
    let link = !as && fileLinks.get(id);
    let text = projectText();
    link ||= await pickTarget(fileName() + '.perfwright');
    if (!link) return;
    if (store.current === id) {
      if (projectName() === UNTITLED) rename(link.name.replace(/(\.perfwright)?\.(json|perfwright)$/i, ''));
      text = projectText();
    }
    await link.write(text);
    fileLinks.set(id, { ...link, written: text });
    if (store.items[id]) store.items[id].scratch = false;
    persist();
    toast(`Saved ${link.name}`);
  } catch (e) {
    if (e.name !== 'AbortError') toast(`Could not save the file. ${e.message || e}`, true);
  }
}

// Gives every file with unsaved code its text, in every project, and writes the project files.
// False when something could not be kept, so the window must stay open.
async function saveEverything() {
  const changed = new Set();
  for (const [key, text] of [...drafts]) {
    const [id, ref, file] = JSON.parse(key),
      item = store.items[id],
      of = id === store.current ? doc : item?.doc;
    if (!of) continue;
    const next = file
      ? withFiles(of, ref, { ...filesOf(of, ref), [file]: text })
      : withProgram(of, ref ?? undefined, text);
    if (id === store.current) doc = next;
    else store.items[id] = { ...item, doc: next, updated: Date.now() };
    drafts.delete(key);
    changed.add(id);
  }
  keepDrafts();
  save();
  drawCodeFiles();
  drawFiles();
  try {
    for (const id of changed) {
      const link = fileLinks.get(id);
      if (!link) continue;
      const text = projectText(id);
      await link.write(text);
      fileLinks.set(id, { ...link, written: text });
    }
  } catch (e) {
    toast(`Could not save the file. ${e.message || e}`, true);
    return false;
  }
  if (!unsaved) return true;
  // the app's own storage is full or blocked: only a file of the person's choice can hold the work
  await saveProject();
  return fileLinks.get(store.current)?.written === projectText();
}
// The desktop app calls this before its window closes.
async function closeApp() {
  const quit = () => desktop.invoke('quit_app'),
    ids = [...new Set([...drafts.keys()].map(key => JSON.parse(key)[0]))].filter(id => store.items[id]),
    dialog = $('quitdlg');
  if (!ids.length && !unsaved) return quit();
  if (dialog.open) return;
  $('quitwhat').textContent = ids.length
    ? `Unsaved code in ${ids.map(id => store.items[id].name).join(', ')}.`
    : 'The latest changes could not be stored.';
  dialog.returnValue = '';
  dialog.onclose = async () => {
    if (dialog.returnValue === 'discard') {
      drafts.clear();
      keepDrafts();
      quit();
    } else if (dialog.returnValue === 'save' && (await saveEverything())) quit();
  };
  dialog.showModal();
}
// what the desktop shell read: { name, data, token }
function openRead(read) {
  const files = read.map(f => new File([new Uint8Array(f.data)], f.name));
  const [only] = read;
  return openFiles(files, read.length === 1 && only.token !== null ? pathLink(only.token, only.name) : undefined);
}
async function openDialog() {
  try {
    if (desktop) {
      const read = await desktop.invoke('open_dialog');
      if (read.length) await openRead(read);
    } else if (window.showOpenFilePicker) {
      const handles = await window.showOpenFilePicker({ multiple: true });
      const files = await Promise.all(handles.map(h => h.getFile()));
      await openFiles(files, handles.length === 1 ? handleLink(handles[0]) : undefined);
    } else $('file').click();
  } catch (e) {
    if (e.name !== 'AbortError') toast(e.message || String(e), true);
  }
}
// files the system asked the desktop app to open, by double-click or "Open with"
async function openPending() {
  try {
    for (const file of await desktop.invoke('take_opened')) await openRead([file]);
  } catch (e) {
    toast(e.message || String(e), true);
  }
}
