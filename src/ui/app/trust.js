// What a part's numbers can be trusted for: the datasheet mark, your own measurements, the footprint sheet and reports.

const SIZES_KEY = 'perfwright-measured';
let mySizes = {}; // measurements the user saved, by part; new boards start with them
try {
  const saved = JSON.parse(localStorage.getItem(SIZES_KEY)) || {};
  for (const [id, size] of Object.entries(saved))
    if (cat.byId.get(id)) mySizes = { ...mySizes, ...setMeasured(newDoc(), cat, id, size).measured };
} catch {}
function rememberSize(id, size) {
  if (size) mySizes[id] = size;
  else delete mySizes[id];
  try {
    localStorage.setItem(SIZES_KEY, JSON.stringify(mySizes));
  } catch {
    toast('Storage is full or blocked. The size stays in this project only.', true);
  }
}
// a document whose parts have the sizes of the user's own modules
const withMySizes = (d, ids) => {
  const mine = [...ids].filter(id => mySizes[id] && !d.measured?.[id]);
  return mine.length
    ? { ...d, measured: { ...d.measured, ...Object.fromEntries(mine.map(id => [id, mySizes[id]])) } }
    : d;
};

const outLink = (url, icon, label) =>
  `<a class="dl" data-out href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ic(icon)}${label}</a>`;
function trustFacts(def) {
  const own = def.cat === 'own',
    sheet = def.sheet,
    // the mark is for the pins as the catalogue has them
    checked = sheet?.checked && !changedPins(def);
  return `${checked ? `<span class="badge good">${ic('badge-check')}pins checked against datasheet</span>` : ''}${def.measured ? `<span class="badge">${ic('ruler')}your measurements</span>` : ''}
    <div class="row trust">${sheet ? outLink(sheet.url, 'external-link', 'Datasheet') : ''}<button data-footprint="${def.id}">${ic('file-down')}1:1 footprint</button><button class="sq" data-print-footprint="${def.id}" title="Print the footprint" aria-label="Print the footprint">${ic('printer')}</button>${own ? '' : `<button data-measure="${def.id}">${ic('ruler')}Measure mine</button>${outLink(wrongPinoutUrl(def, '__VERSION__'), 'flag', 'Report wrong pinout')}`}</div>`;
}
function trustClick(e) {
  const link = e.target.closest('a[data-out]'),
    print = e.target.closest('[data-footprint]'),
    out = e.target.closest('[data-print-footprint]'),
    measure = e.target.closest('[data-measure]');
  // the desktop window does not open web pages, so it hands over the address
  if (link && window.__TAURI__) {
    e.preventDefault();
    navigator.clipboard?.writeText(link.href);
    toast('Address copied. Paste it into your browser.');
  }
  if (print) {
    const def = cat.get(print.dataset.footprint);
    saveNow({ name: `footprint-${def.id}.svg`, text: footprintSheet(def) });
  }
  if (out) printSheets(footprintSheet(cat.get(out.dataset.printFootprint)));
  if (measure) measurePart(measure.dataset.measure);
  return !!(link || print || out || measure);
}

// ---- Measure mine ----
let measuring = null, // the part
  form = {}; // what the fields hold, spacing and sizes in mm
function measurePart(id) {
  measuring = id;
  const { spacing, ...size } = sizeOf(doc, cat.byId.get(id));
  form = { ...size, ...(spacing ? { spacing: +(spacing * pitchNow()).toFixed(2) } : {}) };
  runTool('measure');
}
// the pin spacing has to be a whole number of holes, as the part has to go into the board
function formSize() {
  const size = { width: +form.width, length: +form.length, height: +form.height };
  if (form.spacing === undefined) return size;
  const holes = Math.round(form.spacing / pitchNow());
  if (!(Math.abs(form.spacing / pitchNow() - holes) <= 0.2))
    throw new Error(
      `${form.spacing} mm does not fit the holes, which are ${pitchNow()} mm apart. The nearest is ${(holes * pitchNow()).toFixed(2)} mm.`,
    );
  return { spacing: holes, ...size };
}
function measurePreview() {
  try {
    const next = setMeasured(doc, cat, measuring, formSize()),
      was = cat.sizes;
    useParts(cat, next);
    const picture = thumb(cat.get(measuring), 320, 170);
    useParts(cat, { measured: was, pinouts: doc.pinouts });
    return `<div class="hero">${picture}</div>`;
  } catch (e) {
    return note('warning', esc(e.message));
  }
}
addTool('measure', {
  title: 'Measure mine',
  icon: 'ruler',
  html() {
    const def = cat.byId.get(measuring),
      spacing = measurable(def),
      num = (key, label) =>
        `<label>${label}<input data-size="${key}" type="number" step="0.1" min="0" value="${form[key]}"></label>`;
    return `<h3>${esc(def.name)}</h3><p class="fine">Measure your module with calipers or a ruler. Pins and names stay as they are. One hole is ${pitchNow()} mm.</p>
      <div class="labform">${spacing ? num('spacing', spacing.kind === 'rows' ? 'Between the two rows, pin to pin, mm' : 'From one pin to the next, mm') : ''}
      ${num('width', 'Body width, mm')}${num('length', 'Body length, mm')}${num('height', 'Height, mm')}</div>
      <div id="sizepv">${measurePreview()}</div>
      <div class="row"><button class="primary" data-size-save>${ic('check')}Save my size</button>${doc.measured?.[measuring] || mySizes[measuring] ? '<button data-size-forget>Use the catalogue size</button>' : ''}</div>
      <p class="fine">The size is kept in your parts (under Yours) and in this project. New boards use it too.${spacing ? ' If the pins move, the copper is taken off and Auto lays it again.' : ''}</p>`;
  },
  change(e) {
    const key = e.target.dataset.size;
    if (!key) return;
    form[key] = +e.target.value;
    $('sizepv').innerHTML = measurePreview();
  },
  click(e) {
    const forget = e.target.closest('[data-size-forget]');
    if (!forget && !e.target.closest('[data-size-save]')) return;
    try {
      const next = setMeasured(doc, cat, measuring, forget ? null : formSize());
      rememberSize(measuring, next.measured?.[measuring]);
      const def = cat.byId.get(measuring);
      if (doc.parts.some(part => part.id === measuring)) commitMoved(next);
      else commit(next);
      closeTool();
      panelFor = measuring;
      tab = 'part';
      renderList();
      render();
      toast(forget ? `${def.name} has the catalogue size again.` : `${def.name}: your size is saved.`);
    } catch (err) {
      toast(err.message, true);
    }
  },
});
