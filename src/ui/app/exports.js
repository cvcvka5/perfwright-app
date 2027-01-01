// Everything that leaves the app as a file. An export is one entry in EXPORTS; the menu and the search read it from there.

const fileName = () =>
  projectName()
    .replace(/[^\p{L}\p{N}._ -]+/gu, '')
    .trim() || 'project';
// make() returns { name, text }, { name, blob } or { error }
const EXPORTS = {
  net: { title: 'Netlist', make: () => ({ name: 'netlist.txt', text: exportNetlist(doc, cat) }) },
  spice: { title: 'SPICE', make: () => ({ name: 'circuit.cir', text: exportSpice(doc, cat) }) },
  bom: { title: 'BOM (csv)', make: () => ({ name: 'bom.csv', text: exportBom(doc, cat) }) },
  shopping: {
    title: 'Shopping list (csv)',
    make: () => ({ name: 'shopping-list.csv', text: exportShopping(doc, cat, stock) }),
  },
  wires: { title: 'Jumper list (csv)', make: () => ({ name: 'jumpers.csv', text: exportWires(doc, cat) }) },
  cuts: {
    title: 'Wire cut sheet 1:1 (SVG)',
    make: () => ({ name: 'wires-1to1.svg', text: cutSheet(doc, projectName(), cat) }),
  },
  kicadpcb: { title: 'KiCad PCB', make: () => pcbFile(kicadPcb(doc, cat), 'kicad_pcb', r => ({ text: r.text })) },
  gerber: {
    title: 'Gerber files for a PCB (zip)',
    make: () =>
      pcbFile(gerberFiles(doc, cat, fileName()), 'zip', r => ({
        blob: new Blob([makeZip(r.files)], { type: 'application/zip' }),
      })),
  },
  step: {
    title: 'STEP model of the board',
    make: () => ({ name: fileName() + '.step', text: stepFile(doc, cat, fileName()) }),
  },
  svg: { title: 'Board SVG', make: () => ({ name: 'board.svg', text: svg(doc, cat, { view: boardSide() }) }) },
  png: {
    title: 'Board PNG',
    make: async () => ({ name: 'board.png', blob: await picture(svg(doc, cat, { view: boardSide(), cell: 24 })) }),
  },
  backup: {
    title: 'Back up everything',
    make: () => ({ name: 'perfwright-backup.json', text: makeBackup(held(), cat) }),
  },
  pdf: { title: 'Datasheet (PDF)', make: () => askPdf() },
  json: { title: 'Project JSON', make: () => ({ name: fileName() + '.json', text: projectText() }) },
  sketch: { title: 'Arduino sketch', make: () => exportSketch(doc, cat, projectName()) },
  python: { title: 'Python program (Raspberry Pi, Pico)', make: () => exportPython(doc, cat, projectName()) },
  guide: {
    title: 'Build guide with pictures (HTML)',
    make: () => ({ name: 'build-guide.html', text: guidebook(doc, cat, steps(), projectName()) }),
  },
  report: { title: 'Check report', make: () => ({ name: 'checks.txt', text: exportReport(doc, cat) }) },
  schem: { title: 'Schematic SVG', make: () => ({ name: 'schematic.svg', text: schematic(doc, cat) }) },
  print: { title: 'Print sheet 1:1 (SVG)', make: () => ({ name: 'print-1to1.svg', text: printSheet(doc, cat) }) },
};
// how the menu groups them
const EXPORT_GROUPS = [
  ['Project', ['json', 'backup']],
  ['Lists and reports', ['bom', 'shopping', 'wires', 'net', 'report']],
  ['Drawings and guide', ['pdf', 'guide', 'print', 'cuts', 'schem', 'svg', 'png', 'step']],
  ['PCB and circuit', ['kicadpcb', 'gerber', 'spice']],
  ['Code', ['sketch', 'python']],
];
// a half-routed board must not reach a board house unnoticed
function pcbFile(result, ending, content) {
  if (!doc.parts.length) return { error: 'Place some parts first.' };
  if (result.failed.length)
    return { error: `No room to route ${result.failed.join(', ')}. Move parts apart and export again.` };
  const tail = ending === 'zip' ? '-gerbers.zip' : '.' + ending;
  return { name: fileName() + tail, ...content(result) };
}
// all that this browser keeps for its user
const held = () => ({ store, blocks, stock, measured: mySizes, pins: myPins });
const boardSide = () => (view === 'bottom' ? 'bottom' : 'top'); // the schematic is an export of its own

function picture(markup) {
  return new Promise((done, failed) => {
    const img = new Image(),
      fail = () => failed(new Error('Could not draw the image. Export the SVG instead.'));
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width * 2;
      canvas.height = img.height * 2;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => (blob ? done(blob) : fail()), 'image/png');
    };
    img.onerror = fail;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
  });
}
// the board as a picture on the clipboard, to paste into a message or a post
async function copyPicture() {
  try {
    // the picture is handed over as a promise: Safari refuses a write that starts late
    const png = picture(svg(doc, cat, { view: boardSide(), cell: 24 }));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    toast('Picture of the board copied.');
  } catch {
    toast('The clipboard is not available here. Export the board as PNG instead.', true);
  }
}
async function copyPartsList() {
  if (!doc.parts.length) return toast('Place some parts first.', true);
  try {
    await navigator.clipboard.writeText(exportBom(doc, cat));
    toast('Parts list copied.');
  } catch {
    toast('The clipboard is not available here. Export the BOM instead.', true);
  }
}
async function copyWireList() {
  if (!doc.parts.length) return toast('Place some parts first.', true);
  try {
    await navigator.clipboard.writeText(exportWires(doc, cat));
    toast('Wire list copied.');
  } catch {
    toast('The clipboard is not available here. Export the wire list instead.', true);
  }
}
// The desktop app asks where to save.
async function saveOnDesktop({ name, text, blob }) {
  const { invoke } = window.__TAURI__.core;
  if (text !== undefined) return invoke('save_file', { name, text });
  return invoke('save_bytes', { name, data: [...new Uint8Array(await blob.arrayBuffer())] });
}
let fileUrl = null;
function offerDownload({ name, text, blob }) {
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = URL.createObjectURL(blob || new Blob([text]));
  const preview = blob
    ? blob.type.startsWith('image/')
      ? `<img class="shot" src="${fileUrl}" alt="Picture of the board">`
      : note('info', 'Upload this zip to the board maker as it is.')
    : `${note('info', 'If the download does not start, select all below and copy.')}<textarea class="filetext" readonly>${esc(text)}</textarea>`;
  tab = 'checks';
  out(
    `<h4>${name}</h4><a class="dl" download="${name}" href="${fileUrl}">${ic('download')}Download ${name}</a>${preview}`,
  );
}
// saves a file and leaves the page as it is
async function saveNow(file) {
  try {
    if (window.__TAURI__) return await saveOnDesktop(file);
    const link = document.createElement('a');
    link.download = file.name;
    link.href = URL.createObjectURL(file.blob || new Blob([file.text]));
    link.click();
    toast(`Downloading ${file.name}`);
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  } catch (e) {
    toast(e.message || String(e), true);
  }
}
async function exportAs(key) {
  try {
    const file = await EXPORTS[key].make();
    if (!file) return;
    if (file.error) toast(file.error, true);
    else if (window.__TAURI__) await saveOnDesktop(file);
    else offerDownload(file);
  } catch (e) {
    toast(e.message || String(e), true);
  }
}
$('exp').innerHTML =
  '<option value="">Export…</option>' +
  EXPORT_GROUPS.map(
    ([group, keys]) =>
      `<optgroup label="${group}">${keys.map(key => `<option value="${key}">${EXPORTS[key].title}</option>`).join('')}</optgroup>`,
  ).join('');
$('exp').onchange = () => {
  const key = $('exp').value;
  $('exp').value = '';
  if (key) exportAs(key);
};
// Desktop app only: the native menu calls these.
if (window.__TAURI__) {
  window.perfPending = () => openPending();
  window.perfClose = closeApp;
  window.perfMenu = id => {
    if (id === 'open') openDialog();
    else if (id === 'save' && codeOpen && tab === 'sim') saveCode();
    else if (id === 'save') saveProject();
    else if (id === 'save-as') {
      if (codeOpen) saveCode();
      saveProject(true);
    } else if (id === 'update') checkForUpdate(true);
    else if (id.startsWith('export-')) exportAs(id.slice(7));
    else if (id.startsWith('tab-')) {
      if (codeOpen) closeCode();
      setTab(id.slice(4));
    } else $(id)?.click();
  };
}
