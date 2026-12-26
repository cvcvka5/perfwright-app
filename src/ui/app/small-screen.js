// On a phone or a small tablet: one panel at a time under the board, and fingers on the board.

// 'parts', 'panel' or '' when the board has all the room. Wide screens show everything and ignore this.
const showSheet = name => {
  document.body.dataset.sheet = name;
};
function toggleSheet(name) {
  showSheet(document.body.dataset.sheet === name ? '' : name);
  render();
}
showSheet('');
// the code editor opens under the board, where the panel is
$('panel').addEventListener('click', e => {
  if (!e.target.closest('[data-code="edit"]')) return;
  showSheet('');
  render();
});

// Two fingers zoom. One finger drags the part that is selected, and scrolls the board anywhere else.
// The board is drawn anew while a part moves, so the listeners sit on what was touched: it keeps getting the events.
const between = ([a, b]) => ({
  x: (a.clientX + b.clientX) / 2,
  y: (a.clientY + b.clientY) / 2,
  apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
});
function pinch(e) {
  const stage = $('stage'),
    board = S(),
    start = between(e.touches),
    at = board.getBoundingClientRect(),
    touched = [...e.touches].map(touch => touch.target);
  const fx = (start.x - at.left) / at.width, // the spot between the fingers stays between them
    fy = (start.y - at.top) / at.height;
  let scale = 1;
  board.style.transformOrigin = `${fx * 100}% ${fy * 100}%`;
  const move = m => {
    if (m.touches.length < 2) return;
    m.preventDefault();
    scale = Math.max(CELL_MIN / CELL, Math.min(CELL_MAX / CELL, between(m.touches).apart / start.apart));
    board.style.transform = `scale(${scale})`;
  };
  const end = () => {
    for (const el of touched) {
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    }
    CELL = Math.max(CELL_MIN, Math.min(CELL_MAX, Math.round(CELL * scale)));
    zoomed = true;
    render();
    const now = S().getBoundingClientRect();
    stage.scrollLeft += now.left + fx * now.width - start.x;
    stage.scrollTop += now.top + fy * now.height - start.y;
  };
  for (const el of touched) {
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }
}
function dragByFinger(e) {
  const el = e.target,
    part = el.closest('[data-pad], [data-c], [data-ref]'), // also when the finger is on one of its pins
    stage = $('stage');
  const like = ({ clientX, clientY }) => ({ clientX, clientY, target: part, button: 0 });
  let moved = false;
  const move = m => {
    if (m.touches.length > 1) return;
    m.preventDefault();
    if (!moved) stage.onmousedown(like(e.touches[0]));
    moved = true;
    stage.onmousemove(like(m.touches[0]));
  };
  const end = m => {
    el.removeEventListener('touchmove', move);
    el.removeEventListener('touchend', end);
    el.removeEventListener('touchcancel', end);
    if (!moved) return; // a tap: the click follows
    m.preventDefault();
    stage.onmouseup();
    render();
  };
  el.addEventListener('touchmove', move, { passive: false });
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}
$('stage').addEventListener(
  'touchstart',
  e => {
    if (view === 'schematic' || !S()) return;
    if (e.touches.length === 2) return pinch(e);
    // a pad of a lead counts as its part
    const ref =
      e.target.closest('[data-ref]')?.dataset.ref || e.target.closest('[data-pad]')?.dataset.pad.split('.')[0];
    // and so is a wire or a trace that was tapped before
    const run = e.target.closest('[data-c]')?.dataset.c;
    if (
      e.touches.length === 1 &&
      ((run && run === selRun) || (ref && (ref === selected || picked().includes(ref)))) &&
      tool === 'select' &&
      !armed &&
      !modeOn()
    )
      dragByFinger(e);
  },
  { passive: true },
);
// Zoomed in, the holes of the step may be off the screen.
function bringMarksIntoView() {
  const marks = [...$('stage').querySelectorAll('#ov > circle, #ov > polyline')].map(el => el.getBoundingClientRect());
  if (!zoomed || !marks.length) return;
  const stage = $('stage'),
    room = stage.getBoundingClientRect(),
    middle = (low, high) => (Math.min(...marks.map(r => r[low])) + Math.max(...marks.map(r => r[high]))) / 2;
  stage.scrollLeft += middle('left', 'right') - room.left - room.width / 2;
  stage.scrollTop += middle('top', 'bottom') - room.top - room.height / 2;
}

// A toolbar that runs off the side says so: an arrow at its edge, which also goes there, and back from the end.
function watchStrip(strip) {
  const arrow = document.createElement('button');
  arrow.className = 'more-across';
  arrow.type = 'button';
  const look = () => {
    arrow.hidden = true; // measured without itself
    const hidden = strip.scrollWidth - strip.clientWidth;
    if (hidden < 8 || getComputedStyle(strip).overflowX !== 'auto') return;
    const end = strip.scrollLeft >= hidden - 8;
    arrow.hidden = false;
    arrow.innerHTML = ic(end ? 'chevron-left' : 'chevron-right');
    arrow.setAttribute('aria-label', end ? 'Back to the start of the toolbar' : 'Show the rest of the toolbar');
  };
  arrow.addEventListener('click', () => {
    const end = arrow.getAttribute('aria-label').startsWith('Back');
    strip.scrollBy({ left: end ? -strip.scrollWidth : strip.clientWidth * 0.8, behavior: 'smooth' });
  });
  strip.append(arrow);
  strip.addEventListener('scroll', look, { passive: true });
  const sizes = new ResizeObserver(look);
  for (const part of [strip, ...strip.children]) if (part !== arrow) sizes.observe(part);
  look();
}
const top = document.querySelector('header');
for (const strip of [top, ...top.querySelectorAll(':scope > .hrow')]) watchStrip(strip);
