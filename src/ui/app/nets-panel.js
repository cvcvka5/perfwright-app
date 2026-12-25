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

addPanel('nets', {
  title: 'Nets',
  icon: 'cable',
  html: () =>
    doc.nets.map(netItem).join('') || note('info', 'No nets yet. Click a pin on the board, then another pin.'),
  click(e) {
    const pin = e.target.closest('[data-del]')?.dataset.del;
    if (pin) takeOffNet(e.target.closest('[data-net]').dataset.net, pin);
    if (e.target.closest('[data-unnet]')) {
      deleteNet(e.target.closest('[data-net]').dataset.net);
      return true;
    }
    return !!pin;
  },
  change(e) {
    if (e.target.dataset.n) commit(renameNet(doc, e.target.dataset.n, e.target.value));
  },
});
