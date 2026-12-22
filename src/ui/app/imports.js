// Everything that comes into the app as a file: projects, KiCad netlists and Wokwi projects.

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
function openOwnFormat(text, fallbackName) {
  const { doc: made, added } = parseWithOwn(text, cat),
    { name, ...board } = made;
  startDoc(board, name || fallbackName);
  if (!added.length) return;
  saveOwn();
  renderList();
  toast(`Added to your parts: ${added.map(part => part.name).join(', ')}. Check them before you solder.`);
}
// sketch: the code that came along with a Wokwi diagram
function openText(text, name, sketch) {
  try {
    if (isKicad(text))
      showImport(
        'KiCad',
        plainly(() => importKicad(text, cat)),
        name || 'KiCad import',
        'Describe a part under Yours with the same name as its KiCad value, then import again.',
      );
    else if (isWokwi(text))
      showImport(
        'Wokwi',
        plainly(() => importWokwi(text, cat, sketch)),
        name || 'Wokwi import',
        'Add these by hand, or describe them under Yours.',
      );
    else openOwnFormat(text, name);
  } catch (e) {
    tab = 'checks';
    out(note('error', esc(e.message)));
  }
}
// One project file, or a Wokwi project as a zip or as its separate files.
async function openFiles(files) {
  try {
    const texts = new Map();
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isZip(bytes)) texts.set(file.name, new TextDecoder().decode(bytes));
      else
        for (const [name, text] of await readZip(bytes, inside => /\.(json|ino|py)$/i.test(inside)))
          texts.set(name, text);
    }
    const names = [...texts.keys()],
      sketch = texts.get(names.find(name => /\.ino$|(^|\/)main\.py$/i.test(name))),
      main = names.find(name => /diagram\.json$/i.test(name)) || names.find(name => /\.(json|net)$/i.test(name));
    if (!main) throw new Error('There is no project in this file. Choose a .json, .net or .zip file.');
    const title = /diagram\.json$/i.test(main) ? files[0].name : main;
    openText(texts.get(main), title.replace(/^diagram\.json$|(\.perfwright)?\.(json|net|zip)$/i, ''), sketch);
  } catch (e) {
    tab = 'checks';
    out(note('error', esc(e.message)));
  }
}
$('imp').onclick = $('projimport').onclick = () => {
  $('projects').close();
  $('file').click();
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
