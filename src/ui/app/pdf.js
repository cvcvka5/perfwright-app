// The datasheet export: asks what to call the project, draws the pages and saves them as one PDF.

const DPI = 200;
let askedPdf = null;
// the page's own fonts, which a drawing used as a picture cannot reach otherwise
const fontRules = () =>
  [...document.styleSheets]
    .flatMap(sheet => [...sheet.cssRules])
    .filter(rule => rule instanceof CSSFontFaceRule)
    .map(rule => rule.cssText)
    .join('');
async function pageJpeg(svg, fonts) {
  const width = Math.round((PAGE.w / 25.4) * DPI),
    height = Math.round((PAGE.h / 25.4) * DPI),
    img = new Image();
  const sized = svg
    .replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${width}" height="${height}"`)
    .replace(/>/, `><style>${fonts}</style>`);
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized);
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(img, 0, 0, width, height);
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.92));
  return {
    jpeg: new Uint8Array(await blob.arrayBuffer()),
    width,
    height,
    link: { url: REPO, box: LINK_BOX },
    texts: pageTexts(svg),
  };
}
// the board from an angle, on white; nothing where the browser cannot draw in 3D
function view3dPicture() {
  v3dPaper = true;
  try {
    show3d();
    if (!v3d?.gl) return '';
    v3dDraw();
    return $('v3dcanvas').toDataURL('image/png');
  } finally {
    v3dPaper = false;
    $('view3d').close();
  }
}
async function makePdf(info, real) {
  let stopped = false;
  const job = busy('Drawing the PDF', () => (stopped = true));
  const pages = datasheet(doc, cat, info, { real, view3d: view3dPicture() }),
    fonts = fontRules(),
    made = [];
  for (const svg of pages) {
    if (stopped) break;
    made.push(await pageJpeg(svg, fonts));
    job.set(made.length / pages.length);
  }
  job.end();
  if (stopped) return null;
  return new Blob([writePdf(made)], { type: 'application/pdf' });
}
function askPdf() {
  const form = $('pdfform');
  const info = doc.info || {};
  form.title.value = info.name ?? (projectName() === UNTITLED ? '' : projectName());
  for (const key of ['description', 'author', 'version']) form.elements[key].value = info[key] ?? '';
  $('pdfdlg').showModal();
  return new Promise(done => (askedPdf = done));
}
$('pdfform').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target,
    info = Object.fromEntries(
      ['name', 'description', 'author', 'version']
        .map(key => [key, (key === 'name' ? form.title.value : form.elements[key].value).trim()])
        .filter(([, value]) => value),
    );
  if (!info.name) return form.title.focus();
  doc = { ...doc, info };
  save();
  const real = form.real.checked,
    done = askedPdf;
  askedPdf = null;
  $('pdfdlg').close();
  toast('Drawing the pages…');
  const blob = await makePdf({ ...info, date: new Date().toISOString().slice(0, 10) }, real);
  if (blob) saveNow({ name: info.name.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim() + '.pdf', blob });
  done?.(null);
});
$('pdfdlg').addEventListener('close', () => {
  askedPdf?.(null); // shut without saving
  askedPdf = null;
});
$('pdfcancel').onclick = () => $('pdfdlg').close();
