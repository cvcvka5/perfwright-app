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
  return `${most(r => -0.5 - r.y0)}px ${b}px ${most(r => r.y1 - rows + 0.5)}px ${a}px`;
}
// where the picture sits in the stage, and which way up
function seat(s) {
  const stage = $('stage');
  s.style.margin = hangRoom();
  s.setAttribute('overflow', 'visible'); // for parts past the edge
  if (!spin) return;
  s.style.rotate = spin * 90 + 'deg';
  if (!(spin % 2)) return;
  // on its side the picture takes a box of the other shape, centred while there is room
  const { width: w, height: h } = s.viewBox.baseVal,
    room = (across, size) => Math.max(20, (across - size) / 2);
  s.style.margin = `${room(stage.clientHeight, w) + (w - h) / 2}px ${(h - w) / 2}px ${(w - h) / 2}px ${room(stage.clientWidth, h) + (h - w) / 2}px`;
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
  const shown = simOn ? [...stage.querySelectorAll(':scope > svg > :is(#screens, #ov)')] : [];
  stage.innerHTML = boardPicture(doc, {
    view: tool !== 'select' && tool !== 'note' && view === 'top' ? 'both' : view,
    erase: tool === 'erase',
  });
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
    x0 = Math.min(...edge('x0')),
    x1 = Math.max(...edge('x1')),
    y0 = Math.min(...edge('y0')),
    y1 = Math.max(...edge('y1')),
    el = $('stage');
  CELL = Math.max(
    CELL_MIN,
    Math.min(CELL_MAX, Math.floor(Math.min(el.clientWidth / (x1 - x0 + 5), el.clientHeight / (y1 - y0 + 5)))),
  );
  zoomed = true;
  render();
  el.scrollLeft = cx((x0 + x1) / 2) - el.clientWidth / 2;
  el.scrollTop = cy((y0 + y1) / 2) - el.clientHeight / 2;
}
$('zoom').onclick = e => {
  const z = e.target.closest('button')?.dataset.z;
  if (!z) return;
  if (view === 'schematic') return sheetZoom(z);
  zoomed = true; // the Fit button shows the whole board, on a phone too
  if (z === '+') CELL = Math.min(CELL_MAX, CELL + 4);
  else if (z === '-') CELL = Math.max(CELL_MIN, CELL - 4);
  else {
    fit(true);
    zoomed = innerWidth <= 600;
  }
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
    const next = Math.max(CELL_MIN, Math.min(CELL_MAX, CELL + (e.deltaY < 0 ? 2 : -2)));
    if (next === CELL) return;
    // what is under the pointer stays under it
    const box = () => $('stage').firstElementChild.getBoundingClientRect(),
      was = box(),
      fx = (e.clientX - was.left) / was.width,
      fy = (e.clientY - was.top) / was.height;
    CELL = next;
    zoomed = true;
    render();
    const is = box();
    $('stage').scrollLeft += is.left + fx * is.width - e.clientX;
    $('stage').scrollTop += is.top + fy * is.height - e.clientY;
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
$('stage').onmouseleave = () => showHole(null);
$('stage').onmousemove = ev => {
  const s = S();
  if (!s || view === 'schematic') return;
  mouse = holeAt(s, ev);
  showHole(mouse);
  if (groupMove(s)) return;
  if (drag?.pad) return padMove();
  // a hand is not still: a press that moves a few pixels is a click, not a drag
  if (drag && !drag.d && drag.at && Math.hypot(ev.clientX - drag.at[0], ev.clientY - drag.at[1]) < 5) return;
  if (drag) {
    if (drag.run) {
      drag.to = mouse;
      drag.d = pulled();
    } else {
      drag.d = clone(doc);
      const p = drag.d.parts.find(q => q.ref === drag.ref);
      p.x = mouse[0] - drag.ox;
      p.y = mouse[1] - drag.oy;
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
addEventListener('mouseup', () => dropDrag() && render());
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
  if (modeOn()) {
    PANELS[tab].boardClick(ev);
    return;
  }
  if (tool === 'erase') {
    const c = ev.target.closest('[data-c]');
    if (c) {
      const [kind, i] = c.dataset.c.split(':');
      if (kind === 'mount') drill(...doc.board.mounts[i]);
      else commit(removeConductor(doc, cat, kind, +i));
    }
    return;
  }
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
    // copper is picked like a part: Delete takes it away
    selRun = run.dataset.c;
    selected = null;
    multi = [];
    return render();
  }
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
$('stage').onmousedown = ev => {
  const s = S();
  if (ev.button || !s || view === 'schematic' || armed || modeOn() || tool !== 'select') return;
  const pad = ev.target.closest('[data-pad]');
  if (pad) return void (drag = { pad: pad.dataset.pad, d: null });
  if (ev.target.closest('[data-pin]')) return;
  // the copper that was clicked first is pulled into another shape; so is any with no part under it
  const run = ev.target.closest('[data-c^="wire:"], [data-c^="trace:"]')?.dataset.c;
  if (run && (run === selRun || !partAt(ev))) return void (drag = { run, from: holeAt(s, ev), d: null });
  // a drag that starts on copper moves the part under it; a plain click there still picks the copper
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
  if (drag?.run) return runUp();
  if (
    drag &&
    drag.d &&
    (drag.d.parts.find(q => q.ref === drag.ref).x !== doc.parts.find(q => q.ref === drag.ref).x ||
      drag.d.parts.find(q => q.ref === drag.ref).y !== doc.parts.find(q => q.ref === drag.ref).y)
  ) {
    const d = drag.d;
    const m = d.parts.find(q => q.ref === drag.ref),
      to = settle({ ...d, parts: d.parts.filter(q => q !== m) }, cat, m.id, m.x, m.y, m.rot || 0, m.ref);
    if (to) Object.assign(m, { x: to.x, y: to.y });
    let n = d;
    for (const l of links(n, cat, m)) n = connect(n, l.a, l.b);
    n.routes = handOnly(n);
    drag = null;
    commitWired(n);
  } else drag = null;
};
$('stage').oncontextmenu = ev => {
  ev.preventDefault();
  // copper lies over parts: the menu is still the menu of the part under it
  const part = partAt(ev);
  menuFrom = document.activeElement;
  if (part && !armed && !from && view !== 'schematic' && !modeOn()) return partMenu(ev, part.dataset.ref);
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
    part = settle(doc, cat, armed, mouse[0], mouse[1], turn);
  if (!part) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'ghost');
  g.innerHTML =
    `<g transform="translate(${cx(part.x)} ${cy(part.y)}) rotate(${turn * 90})">${artBody(def, CELL)}</g>` +
    pinHoles(part, cat)
      .map(h => `<circle cx="${cx(h.x)}" cy="${cy(h.y)}" r="${CELL * 0.2}" fill="#fff"/>`)
      .join('') +
    links(doc, cat, part)
      .map(
        l =>
          `<line x1="${cx(l.from[0])}" y1="${cy(l.from[1])}" x2="${cx(l.to[0])}" y2="${cy(l.to[1])}" stroke="${INK.ok}" stroke-width="${CELL * 0.3}" stroke-linecap="round"/>`,
      )
      .join('');
  s.appendChild(g);
}
