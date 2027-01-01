// The board in the middle: drawing, zoom, and what the pointer does on it.

// pixels from hole to hole
const CELL_MIN = 6,
  CELL_MAX = 48;
let CELL = 20,
  zoomed = false;
let drag = null,
  mouse = null;
// quarter turns of the picture on the screen; the layout itself does not change
let spin = 0;
const holeAt = (svgEl, ev) => {
  const r = svgEl.getBoundingClientRect(),
    [w, h] = spin % 2 ? [r.height, r.width] : [r.width, r.height],
    // the pointer, turned back round the middle of the picture
    dx = ev.clientX - r.left - r.width / 2,
    dy = ev.clientY - r.top - r.height / 2,
    [ux, uy] = [
      [dx, dy],
      [dy, -dx],
      [-dx, -dy],
      [-dy, dx],
    ][spin],
    hole = w / doc.board.cols; // square; the drawing may go on below the board
  const x = (ux + w / 2) / hole,
    y = (uy + h / 2) / hole;
  const hx = Math.floor(x),
    hy = Math.floor(y);
  return [view === 'bottom' ? doc.board.cols - 1 - hx : hx, hy];
};
// Room round the drawing for parts that hang past the edge, so they can be scrolled to and dragged. It follows the
// design as last saved, so the board does not shift under the pointer during a drag.
function hangRoom() {
  const bodies = doc.parts.filter(p => !p.onCase && cat.get(p.id)).map(p => bodyRect(p, cat)),
    { cols, rows } = doc.board,
    most = far => Math.round(Math.max(0, ...bodies.map(far)) * CELL);
  const left = most(r => -0.5 - r.x0),
    right = most(r => r.x1 - cols + 0.5),
    [a, b] = view === 'bottom' ? [right, left] : [left, right];
  return [most(r => -0.5 - r.y0), b, most(r => r.y1 - rows + 0.5), a];
}
// where the picture sits in the stage, and which way up
function seat(s) {
  const stage = $('stage');
  const [top, right, bottom, left] = hangRoom(),
    { width: w, height: h } = s.viewBox.baseVal,
    room = (across, size, least) => Math.max(least, (across - size) / 2);
  // left to the style sheet the picture is centred; a margin of its own is only for what hangs past the edge
  s.style.margin =
    top || right || bottom || left
      ? `${room(stage.clientHeight, h, top)}px ${right}px ${bottom}px ${room(stage.clientWidth, w, left)}px`
      : '';
  s.setAttribute('overflow', 'visible'); // for parts past the edge
  if (!spin) return;
  s.style.rotate = spin * 90 + 'deg';
  if (!(spin % 2)) return;
  // on its side the picture takes a box of the other shape, centred while there is room
  s.style.margin = `${room(stage.clientHeight, w, 20) + (w - h) / 2}px ${(h - w) / 2}px ${(w - h) / 2}px ${room(stage.clientWidth, h, 20) + (h - w) / 2}px`;
}
// the board as it is shown on the page, also while something is being dragged
const boardPicture = (d, more) =>
  svg(d, cat, {
    view,
    cell: CELL,
    ruler: pref('ruler'),
    locks: true,
    tray: true,
    names: pref('tags'),
    pick: tool === 'select',
    ...more,
  });
let drawnSide = 'top';
function drawBoard() {
  const stage = $('stage');
  const sc = stage.scrollLeft,
    st = stage.scrollTop;
  stage.classList.toggle('noting', tool === 'note');
  if (marking()) return drawMarks(stage);
  if (view === 'schematic') return drawSheet();
  // the solder side is the mirror image: the same holes stay in sight when the board is turned over
  const turned = view !== drawnSide;
  drawnSide = view;
  // the screens keep their pictures from one drawing to the next, only while the simulation is what is shown.
  // What lights and the voltages are painted anew, so nothing of an old drawing stays on the board.
  const shown = simOn && tab === 'sim' && !simError ? [...stage.querySelectorAll(':scope > svg > #screens')] : [];
  stage.innerHTML = boardPicture(doc, shownAs());
  const s = stage.firstChild;
  seat(s);
  s.append(...shown);
  if (selected) {
    const h = s.querySelector(`[data-ref="${selected}"] .hit`);
    h?.setAttribute('stroke', INK.a);
    h?.setAttribute('stroke-width', '2.5');
    h?.setAttribute('stroke-dasharray', '6 4');
  }
  if (pinA) s.querySelector(`[data-pin="${pinA}"]`)?.classList.add('pin-hl');
  if (selRun) s.querySelector(`[data-c="${selRun}"]`)?.classList.add('picked');
  for (const r of picked()) {
    const h = s.querySelector(`[data-ref="${r}"] .hit`);
    h?.setAttribute('stroke', INK.a);
    h?.setAttribute('stroke-width', '2.5');
    h?.setAttribute('stroke-dasharray', '6 4');
  }
  for (const r of hl) {
    const h = s.querySelector(`[data-ref="${r}"] .hit`);
    h?.setAttribute('stroke', INK.bad);
    h?.setAttribute('stroke-width', '4');
  }
  if (selNet) markNet(s, selNet);
  PANELS[tab].drawOnBoard?.(s);
  stage.scrollLeft = turned ? stage.scrollWidth - stage.clientWidth - sc : sc;
  stage.scrollTop = st;
}
// On a phone a whole board is too small to read, so the view starts on the part of it that is used.
function partsFit(el) {
  if (innerWidth > 600 || !doc.parts.length || doc.parts.some(p => p.onCase)) return null;
  const bodies = doc.parts.filter(p => cat.get(p.id)).map(p => bodyRect(p, cat)),
    edge = key => bodies.map(b => b[key]),
    x = Math.min(...edge('x0')),
    y = Math.min(...edge('y0')),
    w = Math.max(...edge('x1')) - x + 3,
    h = Math.max(...edge('y1')) - y + 3;
  const cell = Math.floor(Math.min(el.clientWidth / w, el.clientHeight / h, 28));
  return { cell, x, y };
}
// after a redraw: scroll so that those parts are in view
let framed = '';
function showParts() {
  const el = $('stage'),
    now = `${doc.parts.length} ${doc.board.cols} ${doc.board.rows} ${el.clientWidth}`,
    at = !zoomed && !spin && view === 'top' && now !== framed && partsFit(el);
  // once for a new set of parts, so a board the reader has scrolled stays put
  if (!at) return;
  framed = now;
  el.scrollLeft = Math.max(0, (at.x - 0.5) * CELL);
  el.scrollTop = Math.max(0, (at.y - 0.5) * CELL);
}
const fit = whole => {
  const el = $('stage'),
    margin = el.clientWidth < 600 ? 36 : 40; // never less than the hole numbers need on both sides
  // with parts on the case the drawing goes on below the board
  const rows = doc.parts.some(p => p.onCase)
      ? boardPicture(doc, { cell: 10 }).match(/viewBox="0 0 [\d.]+ ([\d.]+)/)[1] / 10
      : doc.board.rows,
    [across, down] = spin % 2 ? [rows, doc.board.cols] : [doc.board.cols, rows];
  // a wide edge around the outer holes takes room too
  const past = doc.board.bread ? 0 : Math.max(0, (2 * dimsOf(doc.board).border) / pitchNow() - 1);
  CELL = Math.max(
    CELL_MIN,
    Math.min(
      40,
      Math.floor(Math.min((el.clientWidth - margin) / (across + past), (el.clientHeight - margin) / (down + past))),
    ),
  );
  CELL = Math.max(CELL, (!whole && partsFit(el)?.cell) || 0);
};
// fills the view with the chosen parts and a little board round them
function zoomToParts(refs) {
  const bodies = doc.parts.filter(p => refs.includes(p.ref)).map(p => bodyRect(p, cat));
  if (!bodies.length || view === 'schematic') return;
  const edge = key => bodies.map(b => b[key]),
    size = [
      Math.max(...edge('x1')) - Math.min(...edge('x0')) + 5,
      Math.max(...edge('y1')) - Math.min(...edge('y0')) + 5,
    ],
    [across, down] = spin % 2 ? size.reverse() : size,
    el = $('stage');
  CELL = Math.max(CELL_MIN, Math.min(CELL_MAX, Math.floor(Math.min(el.clientWidth / across, el.clientHeight / down))));
  zoomed = true;
  render();
  centreOn(refs.map(ref => el.querySelector(`[data-ref="${ref}"]`)).filter(Boolean));
}
// scrolls so that these are in the middle, measured on screen, so a turned or flipped board counts too
function centreOn(things) {
  if (!things.length) return;
  const stage = $('stage'),
    room = stage.getBoundingClientRect(),
    boxes = things.map(el => el.getBoundingClientRect()),
    middle = (low, high) => (Math.min(...boxes.map(r => r[low])) + Math.max(...boxes.map(r => r[high]))) / 2;
  stage.scrollLeft += middle('left', 'right') - room.left - room.width / 2;
  stage.scrollTop += middle('top', 'bottom') - room.top - room.height / 2;
}
// a new hole size, with what is under (x, y) on the screen staying there
function zoomAt(size, x, y) {
  const next = Math.max(CELL_MIN, Math.min(CELL_MAX, size));
  if (next === CELL) return;
  const box = () => $('stage').firstElementChild.getBoundingClientRect(),
    was = box(),
    fx = (x - was.left) / was.width,
    fy = (y - was.top) / was.height;
  CELL = next;
  zoomed = true;
  render();
  const is = box();
  $('stage').scrollLeft += is.left + fx * is.width - x;
  $('stage').scrollTop += is.top + fy * is.height - y;
}
$('zoom').onclick = e => {
  const z = e.target.closest('button')?.dataset.z;
  if (!z) return;
  if (view === 'schematic') return sheetZoom(z);
  if (z !== '0') {
    const r = $('stage').getBoundingClientRect();
    return zoomAt(CELL + (z === '+' ? 4 : -4), r.left + r.width / 2, r.top + r.height / 2);
  }
  zoomed = true; // the Fit button shows the whole board, on a phone too
  fit(true);
  zoomed = innerWidth <= 600;
  render();
};
addEventListener('resize', () => {
  if (!zoomed) render();
});
// Ctrl/Cmd + wheel (and trackpad pinch) zooms; dragging with the middle button pans
$('stage').addEventListener(
  'wheel',
  e => {
    if (!(e.ctrlKey || e.metaKey) || view === 'schematic') return;
    e.preventDefault();
    zoomAt(CELL + (e.deltaY < 0 ? 2 : -2), e.clientX, e.clientY);
  },
  { passive: false },
);
$('stage').addEventListener('pointerdown', e => {
  if (e.button !== 1) return;
  e.preventDefault();
  const el = $('stage'),
    x = e.clientX + el.scrollLeft,
    y = e.clientY + el.scrollTop;
  const move = m => {
      el.scrollLeft = x - m.clientX;
      el.scrollTop = y - m.clientY;
    },
    up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
});

const S = () => $('stage').querySelector('svg');
function turnView() {
  spin = (spin + 1) % 4;
  zoomed = false;
  render();
}
$('vspin').onclick = turnView;
$('stage').onmouseleave = () => {
  showHole(null);
  if (drag?.erase) drag.last = null; // the way back in is not a sweep
};
$('stage').onmousemove = ev => {
  const s = S();
  if (!s || view === 'schematic') return;
  mouse = holeAt(s, ev);
  showHole(mouse);
  if (tape) return measureMove(mouse);
  if (groupMove(s)) return;
  if (drag?.pad) return padMove();
  // a hand is not still: a press that moves a few pixels is a click, not a drag
  if (drag && !drag.d && drag.at && Math.hypot(ev.clientX - drag.at[0], ev.clientY - drag.at[1]) < 5) return;
  if (drag?.erase) return sweep(ev);
  if (drag) {
    if (drag.run) {
      drag.to = mouse;
      drag.d = pulled();
    } else {
      if (drag.over === String(mouse)) return; // routing again is only worth it in a new hole
      drag.over = String(mouse);
      drag.moved = clone(doc);
      const p = drag.moved.parts.find(q => q.ref === drag.ref);
      p.x = mouse[0] - drag.ox;
      p.y = mouse[1] - drag.oy;
      drag.d = followed(drag.moved);
    }
    const sc = $('stage');
    const l = sc.scrollLeft,
      t = sc.scrollTop;
    sc.innerHTML = boardPicture(drag.d);
    seat(sc.firstChild);
    sc.firstChild.setAttribute('overflow', 'visible');
    sc.scrollLeft = l;
    sc.scrollTop = t;
  } else if (armed) ghost(s);
  else if (from) rubber(s);
};
function endJumper(h) {
  const a = from,
    via = bends.filter(v => String(v) !== String(h));
  from = null;
  bends = [];
  commit(addConductor(doc, cat, 'wire', [a, h], via));
}
const pulled = () => {
  const [kind, i] = drag.run.split(':');
  return reroute(doc, cat, kind, +i, drag.from, drag.to);
};
// whatever is being dragged is let go: the board changed under it, or the button came up elsewhere
function dropDrag() {
  if (!drag && !box) return false;
  drag = null;
  box = null;
  return true;
}
addEventListener('mouseup', () => (drag?.erase ? runUp() : dropDrag() && render()));
function runUp() {
  const next = drag.d;
  drag = null;
  if (!next || next === doc) return;
  selRun = null;
  swallow = true; // the click that ends a drag chooses nothing
  setTimeout(() => (swallow = false), 50);
  commit(next);
}
function rubber(s) {
  s.querySelector('.ghost')?.remove();
  if (!mouse) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'ghost');
  const pts = (tool === 'wire' ? [from, ...bends, mouse] : lPath(from, mouse))
    .map(c => cx(c[0]) + ',' + cy(c[1]))
    .join(' ');
  g.innerHTML = `<polyline points="${pts}" fill="none" stroke="${INK.a}" stroke-width="${CELL * 0.24}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${cx(from[0])}" cy="${cy(from[1])}" r="${CELL * 0.4}" fill="none" stroke="${INK.a}" stroke-width="2"/>`;
  s.appendChild(g);
}
$('stage').onclick = ev => {
  const s = S();
  if (!s || drag?.d) return;
  if (view === 'schematic') return sheetClick(ev);
  selNet = null;
  if (tape) return measureClick(holeAt(s, ev));
  if (modeOn()) {
    PANELS[tab].boardClick(ev);
    return;
  }
  if (tool === 'erase') return; // the eraser works on the press, below
  if (tool === 'note') return; // notes.js
  if (tool === 'mount') return drill(...holeAt(s, ev));
  if (tool === 'trace' && doc.board.strip) {
    const [x, y] = holeAt(s, ev),
      d = toggleCut(doc, cat, x, y, ev.shiftKey);
    if (d) return commit(d);
    const onBoard = x >= 0 && y >= 0 && x < doc.board.cols && y < doc.board.rows;
    return onBoard && toast('There is a pin or a screw here. Shift-click cuts beside it with a knife.', true);
  }
  if (tool === 'wire' && offBoardJumper(s, ev)) return;
  if (tool !== 'select') {
    const h = holeAt(s, ev);
    if (doc.board.bread && !holeExists(doc.board, ...h)) return toast('There is no hole there.', true);
    if (!from) {
      from = h;
      bends = [];
      rubber(s);
      return;
    }
    // an empty hole is a corner of the jumper; it ends on a pin or on copper, or where it is clicked twice
    const last = bends.at(-1);
    if (tool === 'wire' && String(h) !== String(from) && String(h) !== String(last) && !endsAt(doc, cat, h)) {
      bends.push(h);
      rubber(s);
      return;
    }
    if (tool === 'wire') return endJumper(h);
    const a = from;
    from = tool === 'trace' && String(a) !== String(h) ? h : null;
    commit(addConductor(doc, cat, tool, [a, h]));
    return;
  }
  selRun = null;
  // zoomed out, a pin is too small to aim at with a finger, so a tap means the part
  const pin = !(ev.pointerType === 'touch' && CELL < 16) && ev.target.closest('[data-pin]');
  if (pin && !armed && !ev.shiftKey) {
    const id = pin.dataset.pin;
    if (!pinA) pinA = id;
    else if (pinA !== id) {
      commit(connect(doc, pinA, id));
      pinA = null;
    } else pinA = null;
    render();
    return;
  }
  const [x, y] = holeAt(s, ev);
  if (armed) {
    const id = armed;
    if (!ev.shiftKey) armed = null; // one part for one click; Shift keeps it for the next
    if (place(id, x, y) === false) armed = id; // no room there: try another spot
    renderList();
    render();
    return;
  }
  const run = ev.target.closest('.run'),
    ref = ev.target.closest('[data-ref]')?.dataset.ref;
  if (run && !ev.shiftKey) {
    // a finger has no right button, so a tap asks for the menu; a mouse click on copper does nothing
    if (ev.pointerType === 'touch') copperMenu(ev, run.dataset.c);
    return;
  }
  const grip = ev.target.closest('[data-lead]');
  if (grip && ev.pointerType === 'touch') return leadMenu(ev, grip.dataset.lead);
  if (ev.shiftKey && ref) {
    const now = new Set(picked().length ? picked() : selected ? [selected] : []),
      r = ref;
    if (!now.delete(r)) now.add(r);
    return pick([...now]);
  }
  multi = [];
  selected = ref || null;
  if (ref) {
    tab = 'part';
    panelFor = doc.parts.find(p => p.ref === selected).id;
  }
  hl = [];
  render();
};
// the part at a pointer event: copper lies over parts, so it looks through that
const partAt = ev =>
  ev.target.closest('[data-ref]') ||
  document
    .elementsFromPoint(ev.clientX, ev.clientY)
    .map(el => el.closest('#stage [data-ref]'))
    .find(Boolean);
const shownAs = () => ({
  view: tool !== 'select' && tool !== 'note' && view === 'top' ? 'both' : view,
  erase: tool === 'erase',
});
// what the pointer passes over is taken off a copy of the board, which is kept when the button comes up
function sweep(ev) {
  // a quick hand jumps further than a wire is wide, so the way between two moves is walked
  const [x, y] = [ev.clientX, ev.clientY],
    [x0, y0] = drag.last || [x, y],
    steps = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / 3));
  drag.last = [x, y];
  for (let k = 1; k <= steps; k++) rub(x0 + ((x - x0) * k) / steps, y0 + ((y - y0) * k) / steps);
}
function rub(x, y) {
  const c = document.elementFromPoint(x, y)?.closest('#stage [data-c]');
  if (!c) return;
  const [kind, i] = c.dataset.c.split(':'),
    d = drag.d || doc;
  if (kind === 'mount') {
    const next = toggleMount(d, cat, ...d.board.mounts[i]);
    if (next.error) return;
    drag.d = next.doc;
  } else drag.d = removeConductor(d, cat, kind, +i);
  const sc = $('stage'),
    { scrollLeft, scrollTop } = sc;
  sc.innerHTML = boardPicture(drag.d, shownAs());
  seat(sc.firstChild);
  Object.assign(sc, { scrollLeft, scrollTop });
}
$('stage').onmousedown = ev => {
  const s = S();
  if (ev.button || !s || view === 'schematic' || armed || modeOn()) return;
  if (tool === 'erase') {
    drag = { erase: true, d: null };
    return sweep(ev);
  }
  if (tool !== 'select') return;
  const pad = ev.target.closest('[data-pad]');
  if (pad) return void (drag = { pad: pad.dataset.pad, d: null });
  if (ev.target.closest('[data-pin]')) return;
  // a press and drag on copper pulls it into another shape
  const run = ev.target.closest('[data-c^="wire:"], [data-c^="trace:"]')?.dataset.c;
  if (run) return void (drag = { run, from: holeAt(s, ev), d: null, at: [ev.clientX, ev.clientY] });
  const g = partAt(ev);
  if (groupDown(ev, s, g?.dataset.ref) || !g) return;
  const p = doc.parts.find(q => q.ref === g.dataset.ref),
    [x, y] = holeAt(s, ev);
  if (p.onCase) return; // it is not on the board, so there is nothing to drag
  drag = { ref: p.ref, ox: x - p.x, oy: y - p.y, d: null, at: [ev.clientX, ev.clientY] };
  selected = p.ref;
};
$('stage').onmouseup = () => {
  if (groupUp()) return;
  if (drag?.pad) return padUp();
  if (drag?.run || drag?.erase) return runUp();
  const moved = drag?.moved,
    from = doc.parts.find(q => q.ref === drag?.ref),
    m = moved?.parts.find(q => q.ref === drag.ref);
  if (m && (m.x !== from.x || m.y !== from.y)) {
    const to = settle(
      { ...moved, parts: moved.parts.filter(q => q !== m) },
      cat,
      m.id,
      m.x,
      m.y,
      m.rot || 0,
      m.ref,
      joinNow(),
    );
    if (to) Object.assign(m, { x: to.x, y: to.y });
    let n = moved;
    for (const l of joinNow() ? links(n, cat, m) : []) n = connect(n, l.a, l.b);
    n.routes = moved.routes; // connect keeps hand copper only; follow decides what is laid again
    drag = null;
    commitMoved(n);
  } else {
    if (drag?.moved) render();
    drag = null;
  }
};
$('stage').oncontextmenu = ev => {
  ev.preventDefault();
  menuFrom = document.activeElement;
  const idle = !armed && !from && !modeOn();
  // the wire or trace under the pointer comes first: a left click no longer selects it
  const run = ev.target.closest('[data-c^="wire:"], [data-c^="trace:"]')?.dataset.c;
  if (idle && !pinA && run) return copperMenu(ev, run);
  // a flying lead, or the pad it is soldered to
  const lead =
    ev.target.closest('[data-lead]')?.dataset.lead ?? netMap(doc).get(ev.target.closest('[data-pad]')?.dataset.pad);
  if (idle && !pinA && lead) return leadMenu(ev, lead);
  const part = !run && partAt(ev);
  if (idle && part && view !== 'schematic') return partMenu(ev, part.dataset.ref);
  // with something half done the right button gives it up; otherwise it asks for the board's menu
  if (!armed && !from && !pinA) return boardMenu(ev);
  armed = null;
  pinA = null;
  from = null;
  renderList();
  render();
};
function ghost(s) {
  s.querySelector('.ghost')?.remove();
  if (!mouse) return;
  const def = cat.get(armed);
  const turn = doc.board.bread ? breadRot(def, armedRot) : armedRot,
    part = settle(doc, cat, armed, mouse[0], mouse[1], turn, '?', joinNow());
  if (!part) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'ghost');
  // seen from the solder side the part is mirrored, and its printing would read backwards
  const back = view === 'bottom',
    body = back ? artBody(def, CELL).replace(/<text[^>]*>[^<]*<\/text>/g, '') : artBody(def, CELL);
  g.innerHTML =
    `<g transform="translate(${cx(part.x)} ${cy(part.y)}) ${back ? 'scale(-1 1) ' : ''}rotate(${turn * 90})">${body}</g>` +
    pinHoles(part, cat)
      .map(h => `<circle cx="${cx(h.x)}" cy="${cy(h.y)}" r="${CELL * 0.2}" fill="#fff"/>`)
      .join('') +
    (joinNow() ? links(doc, cat, part) : [])
      .map(
        l =>
          `<line x1="${cx(l.from[0])}" y1="${cy(l.from[1])}" x2="${cx(l.to[0])}" y2="${cy(l.to[1])}" stroke="${INK.ok}" stroke-width="${CELL * 0.3}" stroke-linecap="round"/>`,
      )
      .join('');
  s.appendChild(g);
}
