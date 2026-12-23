// Your module has its pins in another order than the catalogue: say so once, and boards follow.

const PINS_KEY = 'perfwright-pins';
let myPins = {}; // orders the user saved, by part; new boards start with them
try {
  myPins = JSON.parse(localStorage.getItem(PINS_KEY)) || {};
} catch {}
function rememberPins(id, order) {
  myPins[id] = order;
  if (order.every((n, i) => n === i + 1)) delete myPins[id];
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(myPins));
  } catch {}
}
// a document whose parts have the pins the user's own modules have
// and the sizes the user measured (trust.js)
const withMyPins = (d, ids = new Set(d.parts.map(part => part.id))) =>
  [...ids].reduce((next, id) => (myPins[id] ? setPinout(next, cat, id, myPins[id]) : next), withMySizes(d, ids));
// circuits from sentences, examples and imports are written for the usual orders
function plainly(make) {
  const now = { measured: cat.sizes, pinouts: cat.pinouts };
  useParts(cat, {});
  try {
    return make();
  } finally {
    useParts(cat, now);
  }
}

let pinsOf = null, // the part being edited
  pinOrder = [];
const changedPins = def => orderOf(doc, def).some((n, i) => n !== i + 1);
const myPinsButton = def =>
  `<div class="row"><button data-mypins="${def.id}">${ic('replace')}${changedPins(def) ? 'Change my pin order' : 'My module differs'}</button></div>`;
function editPins(id) {
  pinsOf = id;
  pinOrder = [...orderOf(doc, cat.get(id))];
  runTool('pins');
}
addTool('pins', {
  title: 'Pin order',
  icon: 'replace',
  html() {
    const def = cat.byId.get(pinsOf),
      options = at =>
        def.pins
          .map(pin => `<option value="${pin.n}" ${pinOrder[at] === pin.n ? 'selected' : ''}>${esc(pin.name)}</option>`)
          .join('');
    const count = doc.parts.filter(part => part.id === pinsOf).length;
    return `<h3>${esc(def.name)}</h3><p class="fine">Read the names printed on your module and set them here, starting at pin 1. On the board, pin 1 is the paler dot.</p>
      <div class="labform">${pinOrder.map((_, at) => `<label>Pin ${at + 1}<select data-pinat="${at}">${options(at)}</select></label>`).join('')}</div>
      <div class="row"><button class="primary" data-pins-save>${ic('check')}Save</button><button data-pins-usual>Usual order</button></div>
      <p class="fine">${count ? 'The nets follow the names. All copper is taken off, and Auto lays it again. ' : ''}New boards start with this order too.</p>`;
  },
  // two pins cannot be in one place, so choosing a name swaps the two
  change(e) {
    if (!e.target.dataset.pinat) return;
    const at = +e.target.dataset.pinat,
      chosen = +e.target.value,
      other = pinOrder.indexOf(chosen);
    [pinOrder[at], pinOrder[other]] = [chosen, pinOrder[at]];
    render();
  },
  click(e) {
    if (e.target.closest('[data-pins-usual]')) {
      pinOrder = pinOrder.map((_, i) => i + 1);
      render();
    } else if (e.target.closest('[data-pins-save]')) savePins();
  },
});
function savePins() {
  const def = cat.byId.get(pinsOf),
    next = setPinout(doc, cat, pinsOf, pinOrder);
  rememberPins(pinsOf, pinOrder);
  if (next !== doc) commitMoved(next);
  panelFor = pinsOf;
  tab = 'part';
  render();
  toast(`${def.name}: ${pinOrder.map(n => def.pins.find(pin => pin.n === n).name).join(', ')}.`);
}
