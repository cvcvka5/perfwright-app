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
// The pictures of the screens keep their own elements from one frame to the next. A new <image> shows nothing
// until it has been read, so the part under it would flash through; the old picture stays until the new one is ready.
function paintScreens(s, screens) {
  let g = s.querySelector('#screens');
  if (!g) {
    g = document.createElementNS(NS, 'g');
    g.id = 'screens';
    g.setAttribute('pointer-events', 'none');
    s.insertBefore(g, overlay(s));
  }
  const old = new Map([...g.children].map(el => [el.dataset.lcd, el]));
  for (const { ref, attributes, href, tag = 'image' } of screens) {
    let el = old.get(ref);
    old.delete(ref);
    if (!el) {
      el = g.appendChild(document.createElementNS(NS, tag));
      el.dataset.lcd = ref;
      if (href) el.setAttribute('href', href);
    } else if (href && el.getAttribute('href') !== href) {
      const picture = new Image();
      picture.src = href;
      picture.decode().then(() => el.setAttribute('href', href));
    }
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  }
  for (const el of old.values()) el.remove();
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
