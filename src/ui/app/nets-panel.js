// The Nets panel: rename nets and take pins off them.

const netItem = ({ name, pins }) => {
  const pin = id =>
    `<button class="netpin" data-del="${id}" title="Remove ${id} from this net">${id}${ic('x')}</button>`;
  return `<div class="item" data-net="${esc(name)}"><div>
    <input class="netname" data-n="${esc(name)}" value="${esc(name)}" aria-label="Net name">
    <div class="netpins">${pins.map(pin).join('')}</div></div></div>`;
};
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
    return !!pin;
  },
  change(e) {
    if (e.target.dataset.n) commit(renameNet(doc, e.target.dataset.n, e.target.value));
  },
});
