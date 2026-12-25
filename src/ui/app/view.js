// Which side of the board is shown, and drawing on top of it.

const NS = 'http://www.w3.org/2000/svg';
const cx = x => (view === 'bottom' ? doc.board.cols - 1 - x : x) * CELL + CELL / 2,
  cy = y => y * CELL + CELL / 2;
function setView(v) {
  if (v === 'bottom' && doc.board.bread) v = 'top'; // a breadboard has no solder side
  view = v;
  $('vtop').classList.toggle('on', v === 'top');
  $('vbot').classList.toggle('on', v === 'bottom');
  $('vsch').classList.toggle('on', v === 'schematic');
  for (const id of ['vtop', 'vbot', 'vsch']) $(id).setAttribute('aria-pressed', $(id).classList.contains('on'));
}
function overlay(s) {
  let g = s.querySelector('#ov');
  if (!g) {
    g = document.createElementNS(NS, 'g');
    g.id = 'ov';
    g.setAttribute('pointer-events', 'none');
    s.appendChild(g);
  }
  return g;
}
