// What the page works with: the open document, its history, and which panel, tool and part are active.

const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
document.querySelectorAll('s[data-ic]').forEach(e => {
  e.outerHTML = ic(e.dataset.ic);
});

const cat = makeCatalog(CATALOG);
// the colours of the stylesheet, for what is drawn by script
const STYLE = getComputedStyle(document.documentElement);
const INK = Object.fromEntries(
  ['bg', 's3', 'line', 't', 'm', 'a', 'ok', 'warn', 'bad', 'info'].map(n => [
    n,
    STYLE.getPropertyValue('--' + n).trim(),
  ]),
);
const $ = id => document.getElementById(id);
// Simulate and Build put half of their panel in the left column, so what listens to one half listens to both
const PANES = ['side', 'panel', 'rshow'];
const onPanes = (type, fn) => PANES.forEach(id => $(id).addEventListener(type, fn));
const inPanes = selector => PANES.flatMap(id => [...$(id).querySelectorAll(selector)]);
// true while the left column takes its half; on a narrow screen or with the column hidden, the panel shows it all
let split = false;
// true while the right column of Code mode shows what the program drives: switches, sensors and displays
let peek = false;
let doc = newDoc(40, 24),
  past = [],
  future = [],
  view = 'top',
  armed = null,
  armedRot = 0,
  armedValue = '', // what the search asked for: 220, 10u, red
  lugFrom = null, // an off-board pin waiting for the other end of a jumper
  selected = null,
  selRun = null, // a trace or jumper picked with the select tool: "trace:2"
  pinA = null,
  tab = 'checks',
  catFilter = 'all',
  hl = [],
  lastOut = null;
const TOOLBAR = [
  ['select', 'Select', 'mouse-pointer-2'],
  ['trace', 'Solder trace', 'spline'],
  ['wire', 'Jumper', 'cable'],
  ['mount', 'Mounting hole', 'circle-dot'],
  ['erase', 'Erase', 'eraser'],
  ['note', 'Note', 'sticky-note'],
];
// on stripboard the solder trace tool becomes the track cutter
// a breadboard takes no solder and no screws
const toolbar = () =>
  TOOLBAR.filter(t => !(doc.board.bread && (t[0] === 'trace' || t[0] === 'mount'))).map(t =>
    t[0] === 'trace' && doc.board.strip ? ['trace', 'Cut track', 'scissors'] : t,
  );
const boardKind = board => (board.bread ? 'bread' : board.strip ? 'strip' : 'perf');
let tool = 'select',
  from = null,
  bends = []; // the corners of the jumper that is being drawn
function setTool(t) {
  lugFrom = null;
  if (!toolbar().some(([key]) => key === t)) return;
  leaveModes();
  closeNote();
  tool = t;
  from = null;
  pinA = null;
  armed = null;
  selected = null;
  $('gallery').hidden = true;
  renderList();
  render();
}
// makes a changed document the open one, as a step that can be undone
function commit(d) {
  dropDrag();
  selRun = null; // the copper it pointed at may have moved
  d = withNewLeads(doc, d, cat); // a case pin that was just connected gets its pad
  past.push(doc);
  if (past.length > 80) past.shift();
  future = [];
  if (d.readings && circuitHash(d) !== circuitHash(doc)) {
    d = { ...d };
    delete d.readings;
  }
  useParts(cat, d);
  sheetReset();
  doc = relabel(pruneSheet(d), cat);
  save();
  render();
}
const out = html => {
  lastOut = html;
  render();
};
const SEVERITY_ICON = { ok: 'circle-check', warning: 'triangle-alert', error: 'octagon-alert', info: 'info' };
const note = (sev, html) => `<div class="item ${sev}">${ic(SEVERITY_ICON[sev])}<div>${html}</div></div>`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
