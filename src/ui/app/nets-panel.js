// The Nets panel: rename nets and take pins off them.

// "U1.1" alone says little: the name printed on the part, when it has one
function pinName(id) {
  const [ref, n] = id.split('.'),
    part = doc.parts.find(p => p.ref === ref),
    name = part && cat.get(part.id).pins.find(p => String(p.n) === n)?.name;
  return name && name !== n ? name : '';
}
const netItem = ({ name, pins }) => {
  const pin = id => {
    const name = pinName(id);
    return `<button class="netpin" data-del="${id}" title="Remove ${id} from this net">${id}${name && ` <small>${esc(name)}</small>`}${ic('x')}</button>`;
  };
  return `<div class="item" data-net="${esc(name)}"><div>
    <input class="netname" data-n="${esc(name)}" value="${esc(name)}" aria-label="Net name">
    <div class="netpins">${pins.map(pin).join('')}</div></div>
    <button class="sq" data-unnet title="Delete this net" aria-label="Delete net ${esc(name)}">${ic('trash-2')}</button></div>`;
};
// pointing at a net in the list shows where it runs
function showNet(name) {
  if (selNet === name) return;
  selNet = name;
  drawBoard();
}
$('panel').addEventListener('mouseover', e => {
  if (tab === 'nets') showNet(e.target.closest('[data-net]')?.dataset.net || null);
});
$('panel').addEventListener('mouseleave', () => tab === 'nets' && showNet(null));
function deleteNet(name) {
  selNet = null;
  const next = clone(doc);
  next.nets = next.nets.filter(n => n.name !== name);
  next.routes = { traces: [], wires: [], ...(next.board.strip ? { cuts: [] } : {}) };
  commit(next);
}
function takeOffNet(name, pin) {
  const next = clone(doc),
    net = next.nets.find(n => n.name === name);
  net.pins = net.pins.filter(id => id !== pin);
  next.nets = next.nets.filter(n => n.pins.length > 1);
  next.routes = { traces: [], wires: [], ...(next.board.strip ? { cuts: [] } : {}) };
  commit(next);
}

// the names the app makes up by itself: N1, N2 and on
const unnamed = () => doc.nets.filter(n => /^N\d+$/.test(n.name));
function removeNets(gone, what) {
  if (!gone.length) return toast(`There are no ${what} to remove.`);
  selNet = null;
  sheetReset();
  const next = clone(doc);
  next.nets = next.nets.filter(n => !gone.some(g => g.name === n.name));
  next.routes = keepManual(next.routes);
  commit(next);
  toast(`${plural(gone.length, 'net')} removed. Undo brings them back.`);
}
// every jumper and trace, also those laid by hand, and the lines of the schematic; what is connected stays
function removeWires() {
  const next = clone(doc);
  next.routes = { ...next.routes, traces: [], wires: next.routes.wires.filter(w => w.locked) };
  if (next.sheet?.wires) next.sheet.wires = [];
  if (JSON.stringify(next) === JSON.stringify(doc)) return toast('There are no wires to remove.');
  selRun = null;
  from = null;
  sheetReset();
  commit(next);
  toast('All wires removed, the connections stay. Undo brings them back.');
}

addPanel('nets', {
  title: 'Nets',
  icon: 'cable',
  html: () =>
    doc.nets.length
      ? `<div class="row">${unnamed().length ? `<button data-dropunnamed>${ic('trash-2')}Remove unnamed (${unnamed().length})</button>` : ''}<button data-dropall>${ic('trash-2')}Remove all nets</button></div>` +
        doc.nets.map(netItem).join('')
      : note('info', 'No nets yet. Click a pin on the board, then another pin.'),
  click(e) {
    const pin = e.target.closest('[data-del]')?.dataset.del;
    if (pin) takeOffNet(e.target.closest('[data-net]').dataset.net, pin);
    if (e.target.closest('[data-unnet]')) {
      deleteNet(e.target.closest('[data-net]').dataset.net);
      return true;
    }
    if (e.target.closest('[data-dropunnamed]')) removeNets(unnamed(), 'unnamed nets');
    if (e.target.closest('[data-dropall]')) removeNets(doc.nets, 'nets');
    return !!pin || !!e.target.closest('[data-dropunnamed], [data-dropall]');
  },
  change(e) {
    const from = e.target.dataset.n;
    if (!from) return;
    const next = renameNet(doc, from, e.target.value);
    const said = joinedNets(next, from);
    commit(next);
    if (said) toast(said);
  },
});
// two nets becoming one changes the circuit, so it is said and not left to be noticed
function joinedNets(next, from) {
  if (next.nets.length >= doc.nets.length) return '';
  const pin = doc.nets.find(n => n.name === from)?.pins[0];
  return pin ? `${from} and ${netMap(next).get(pin)} are now one net. Undo separates them.` : '';
}
