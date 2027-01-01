// Everything that comes into the app as a file: projects, KiCad netlists and schematics, and Wokwi projects.

function showImport(from, { doc: made, notes, skipped, failed }, name, help) {
  startDoc(made, name);
  const count = `<b>${plural(made.parts.length, 'part')}, ${plural(made.nets.length, 'net')}</b>`;
  const left = skipped.map(({ what, why }) => esc(`${what}: ${why}`)).join('<br>');
  tab = 'checks';
  out(
    `<h4>${ic('file-down')}From ${from}</h4>` +
      note(
        failed.length ? 'warning' : 'ok',
        count + (failed.length ? `Could not route: ${esc(failed.join(', '))}` : 'Placed and routed.'),
      ) +
      (left && note('warning', `<b>Left out, so this board is incomplete</b>${left}<br>${help}`)) +
      notes.map(text => note('info', esc(text))).join(''),
  );
}
// A newer netlist of the open board: ask first, because a new project would lose the placement.
let waiting = null;
// text: a netlist, or what was read from a schematic
function askUpdate(text, name) {
  waiting = { text, name };
  setTab('checks');
  out(
    `<h4>${ic('file-down')}This ${typeof text === 'string' ? 'netlist' : 'schematic'} matches the open board</h4>` +
      note(
        'info',
        'Update keeps your placed parts and hand-laid copper.<br><button class="primary" data-netlist="update">Update this board</button> <button data-netlist="new">Open as a new project</button>',
      ),
  );
}
const newFromKicad = ({ text, name }) =>
  showImport(
    'KiCad',
    plainly(() => importKicad(text, cat)),
    name || 'KiCad import',
    KICAD_HELP,
  );
const KICAD_HELP = 'Describe a part under Yours with the same name as its KiCad value, then import again.';
function answerUpdate(how) {
  const file = waiting;
  waiting = null;
  if (!file) return;
  try {
    if (how === 'new') return newFromKicad(file);
    // not `plainly`: the parts on this board keep the pin order set for them
    const r = updateFromKicad(doc, file.text, cat);
    commit(r.doc);
    const line = (sev, head, list) => (list.length ? note(sev, `<b>${head}</b>${esc(list.join(', '))}`) : '');
    out(
      `<h4>${ic('file-down')}Board updated from KiCad</h4>` +
        note('ok', 'Placed parts stayed where they were. Ctrl+Z undoes the update.') +
        line('info', 'Added', r.added) +
        line('info', 'Renumbered', r.renamed) +
        line('warning', 'No longer connected, as the netlist says', r.dropped) +
        line('warning', 'Changed to another part, placed again', r.replaced) +
        line('warning', 'Not in the netlist, kept. Delete them if you no longer need them', r.extra) +
        line('warning', 'Could not route', r.failed) +
        line(
          'warning',
          'Left out',
          r.skipped.map(({ what, why }) => `${what}: ${why}`),
        ) +
        r.notes.map(text => note('info', esc(text))).join(''),
    );
  } catch (e) {
    out(note('error', esc(e.message)));
  }
}
// A backup adds to what is here; if storage cannot take it all, nothing changes.
function restoreBackup(text) {
  const back = readBackup(text, held(), cat);
  const keys = [STORE_KEY, OWN_KEY, BLOCK_KEY, STOCK_KEY, SIZES_KEY, PINS_KEY];
  let before;
  try {
    before = keys.map(key => [key, localStorage.getItem(key)]);
    const next = [
      back.store,
      ownParts(cat).map(p => ({ id: p.id, ...p.spec })),
      back.blocks,
      back.stock,
      back.measured,
      back.pins,
    ];
    keys.forEach((key, i) => localStorage.setItem(key, JSON.stringify(next[i])));
  } catch {
    for (const [key, value] of before ?? [])
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {}
    for (const id of back.newParts) dropOwn(cat, id);
    throw new Error('Storage is full or blocked, so nothing was restored.');
  }
  ({ store, blocks, stock, measured: mySizes, pins: myPins } = back);
  const a = back.added;
  const got = [
    [a.projects, 'project'],
    [a.parts, 'part of your own', 'parts of your own'],
    [a.blocks, 'block'],
    [a.drawer, 'drawer line'],
  ]
    .filter(([n]) => n)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many || one + 's'}`);
  renderList();
  tab = 'checks';
  out(
    note(
      'ok',
      got.length
        ? `Restored ${got.join(', ')}. Open them under Projects.`
        : 'Everything in this backup is already here.',
    ) + (a.skipped ? note('warning', `Damaged entries left out: ${a.skipped}.`) : ''),
  );
}
// the project that already holds exactly this board under this name, so opening a file twice makes no copy
function projectLike(board, name) {
  const key = d => plainly(() => JSON.stringify({ ...parseProject(d, cat), name: undefined }));
  const wanted = key(relabel(board, cat));
  // the project may carry a number after the name, from an earlier time this file differed
  return projectList(store).find(
    p => p.name.replace(/ \d+$/, '') === name.replace(/ \d+$/, '') && key(p.doc) === wanted,
  )?.id;
}
// link: the file this came from, which Ctrl S then writes back to
function openOwnFormat(text, fallbackName, link) {
  const { doc: made, added } = parseWithOwn(text, cat),
    { name, ...board } = made,
    same = projectLike(board, cleanText(name || fallbackName) || UNTITLED);
  if (same) openProject(same);
  else startDoc(board, name || fallbackName);
  if (link) {
    fileLinks.set(store.current, { ...link, title: cleanText(name) || projectName(), as: projectName() });
    fileLinks.get(store.current).written = projectText();
    if (project()) project().scratch = false;
    persist();
  }
  if (!added.length) return;
  saveOwn();
  renderList();
  toast(`Added to your parts: ${added.map(part => part.name).join(', ')}. Check them before you solder.`);
}
// a netlist, or what was read from a schematic: a newer version of the open board, or a new one
function openDesign(text, name) {
  if (doc.parts.length && plainly(() => isUpdateOf(doc, text, cat))) askUpdate(text, name);
  else newFromKicad({ text, name });
}
// files: the text of one schematic, or file name to text for one with several sheets
function openSchematic(files, name) {
  const read = readSchematic(files);
  openDesign(read, name || read.root.replace(/^.*\/|\.kicad_sch$/g, '') || 'KiCad import');
}
// sketch: the code that came along with a Wokwi diagram
function openText(text, name, sketch, link, others, file) {
  try {
    if (isBackup(text)) restoreBackup(text);
    else if (isKicad(text)) openDesign(text, name);
    else if (isSchematic(text) || isOldSchematic(text)) openSchematic(text, name);
    else if (isWokwi(text))
      showImport(
        'Wokwi',
        plainly(() => importWokwi(text, cat, sketch, others)),
        name || 'Wokwi import',
        'Add these by hand, or describe them under Yours.',
      );
    else openOwnFormat(text, name, link);
  } catch (e) {
    importFailed(e, file || name);
  }
}
// what went wrong in a plain sentence, then what the reader said
function importFailed(e, name) {
  // the panel may be shut, as on a phone, so it is said over the board as well
  toast(`Could not open ${name || 'this file'}. ${e.message}`, true);
  tab = 'checks';
  out(
    note(
      'error',
      `<b>Could not open ${esc(name || 'this file')}</b>Your open project was not changed.<br><small>${esc(e.message)}</small>`,
    ),
  );
}
// One project file, or a Wokwi project as a zip or as its separate files.
async function openFiles(files, link) {
  try {
    const texts = new Map();
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isZip(bytes)) texts.set(file.name, new TextDecoder().decode(bytes));
      else
        for (const [name, text] of await readZip(
          bytes,
          inside =>
            /\.(json|perfwright|ino|py|h|hpp|c|cpp|kicad_sch|sch)$/i.test(inside) &&
            !/(^|\/)(__MACOSX|_autosave-|\._)/.test(inside),
        ))
          texts.set(name, text);
    }
    // a schematic with sheets is several files that belong together
    const sheets = new Map([...texts].filter(([name]) => /\.(kicad_)?sch$/i.test(name)));
    if (sheets.size)
      return openSchematic(
        sheets.size === 1 ? [...sheets.values()][0] : sheets,
        sheets.size === 1 ? [...sheets.keys()][0].replace(/^.*\/|\.(kicad_)?sch$/gi, '') : '',
      );
    const names = [...texts.keys()],
      program = names.find(name => /\.ino$|(^|\/)main\.py$/i.test(name)),
      sketch = texts.get(program),
      main =
        names.find(name => /diagram\.json$/i.test(name)) || names.find(name => /\.(perfwright|json|net)$/i.test(name));
    if (!main)
      throw new Error('There is no project in this file. Choose a .perfwright, .json, .net, .kicad_sch or .zip file.');
    const title = /diagram\.json$/i.test(main) ? files[0].name : main;
    openText(
      texts.get(main),
      title.replace(/^diagram\.json$|(\.perfwright)?\.(perfwright|json|net|zip)$/i, ''),
      sketch,
      link,
      [...texts].filter(([name]) => name !== program && PROGRAM_FILE.test(name)),
      files[0].name,
    );
  } catch (e) {
    importFailed(e, files[0]?.name);
  }
}
$('backupbtn').onclick = () => {
  $('projects').close();
  exportAs('backup');
};
$('imp').onclick =
  $('projimport').onclick =
  $('restorebtn').onclick =
    () => {
      $('projects').close();
      openDialog();
    };
$('file').onchange = async () => {
  await openFiles([...$('file').files]);
  $('file').value = '';
};
addEventListener('dragover', e => e.dataTransfer?.types.includes('Files') && e.preventDefault());
addEventListener('drop', e => {
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault();
  openFiles([...e.dataTransfer.files]);
});
// a project or netlist copied from a message or an editor is opened as if it were a file
const PASTED = [
  [/^\{[\s\S]*"parts"/, 'pasted.json'],
  [/^\(export\s/, 'pasted.net'],
  [/^\(kicad_sch\s/, 'pasted.kicad_sch'],
];
addEventListener('paste', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
  const text = e.clipboardData?.getData('text').trim() || '',
    name = PASTED.find(([looks]) => looks.test(text))?.[1];
  if (!name) return;
  e.preventDefault();
  openFiles([new File([text], name)]);
});
