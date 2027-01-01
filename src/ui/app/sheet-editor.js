// The schematic view: moving symbols, drawing wires and labels, and keeping both views on the same thing.

let sheetTool = 'select', // or 'label'
  sheetFrom = null, // the pin a wire is being drawn from
  sheetBends = [], // the corners clicked on the way
  sheetStub = [], // the way of a free wire that is being named
  sheetSel = null, // { wire: index }, { label: pin }, { pin } or { name: pin }, a pin that is being named
  selNet = null; // the net that stands out, in both views
const onSheet = () => view === 'schematic' && !modeOn();
// without a stored place the symbols fill the width, so drawing and editing have to agree on it
const sheetColumns = () => ({ columns: Math.max(1, Math.floor(($('stage').clientWidth - 40) / 260)) });
const sheetPin = () => sheetSel?.label || sheetSel?.name || sheetSel?.pin;
const netOfSel = () =>
  netMap(doc).get(sheetSel?.wire === undefined ? sheetPin() : shownDrawing(autoDrawn(doc)).wires[sheetSel.wire]?.[0]) ||
  null;

function sheetReset() {
  sheetFrom = null;
  sheetBends = [];
  sheetStub = [];
  sheetSel = null;
}
let sheetScale = 1;
// the drawing at the chosen zoom: its own coordinates stay, only its size on the screen changes
const zoomSheet = svg =>
  svg.replace(
    / width="([\d.]+)" height="([\d.]+)"/,
    (_, w, h) => ` width="${w * sheetScale}" height="${h * sheetScale}"`,
  );
function sheetZoom(step) {
  const svgEl = $('stage').querySelector('svg'),
    fit = Math.min($('stage').clientWidth / svgEl.viewBox.baseVal.width, 1);
  sheetScale = step === '+' ? Math.min(3, sheetScale * 1.25) : step === '-' ? Math.max(0.25, sheetScale / 1.25) : fit;
  render();
}
const sheetPicture = (d = doc) => {
  const stage = $('stage');
  return zoomSheet(
    schematic(d, cat, {
      ...sheetColumns(),
      min: { width: stage.clientWidth - 8, height: stage.clientHeight - 8 },
      edit: !modeOn(),
      mark: {
        refs: [selected, ...picked(), ...hl].filter(Boolean),
        pins: [pinA, sheetFrom, sheetPin()].filter(Boolean),
        net: selNet || netMap(d).get(pinA),
        wire: sheetSel?.wire,
        label: sheetSel?.label,
      },
    }),
  );
};
// draws the sheet and keeps the place in it, also for the keyboard
function drawSheet(d) {
  const stage = $('stage'),
    { scrollLeft, scrollTop } = stage,
    held = stage.contains(document.activeElement) ? document.activeElement : null,
    key = held && (held.dataset.key || 'sheet');
  stage.innerHTML = sheetPicture(d);
  stage.scrollLeft = scrollLeft;
  stage.scrollTop = scrollTop;
  if (!key) return;
  const next = key === 'sheet' ? stage.querySelector('svg') : stage.querySelector(`[data-key="${key}"]`);
  (next || stage.querySelector('svg')).focus({ preventScroll: true });
}

// ---- the tools under the sheet ----
const SHEET_TOOLS = [
  ['select', 'Select and wire', 'mouse-pointer-2', 'V'],
  ['label', 'Label', 'tag', 'N'],
];
function drawSheetTools() {
  const bar = $('sheettools');
  bar.hidden = !onSheet();
  if (bar.hidden) return;
  const button = (data, icon, title, on, off) =>
    `<button ${data} title="${title}" aria-label="${title}" aria-pressed="${!!on}" class="${on ? 'on' : ''}" ${off ? 'disabled' : ''}>${ic(icon)}<span>${title.split(' (')[0].replace(' automatically', '')}</span></button>`;
  const naming = sheetSel && (sheetSel.wire !== undefined || sheetSel.label || sheetSel.name),
    net = naming ? netOfSel() : null;
  bar.innerHTML =
    (naming
      ? `<form id="sheetname"><input aria-label="Net name" placeholder="Net name" maxlength="40" list="sheetnets" value="${esc(net || '')}" autocomplete="off"><datalist id="sheetnets">${doc.nets.map(n => `<option value="${esc(n.name)}">`).join('')}</datalist><button class="primary">${sheetSel.wire === undefined ? 'Label' : 'Rename net'}</button></form>`
      : '') +
    '<div>' +
    SHEET_TOOLS.map(([tool, title, icon, key]) =>
      button(`data-sheet-tool="${tool}"`, icon, `${title} (${key})`, sheetTool === tool),
    ).join('') +
    button('data-sheet-do="turn"', 'rotate-cw', 'Turn symbol (R)', false, !selected) +
    button(
      'data-sheet-do="delete"',
      'trash-2',
      'Delete (Del)',
      false,
      !(selected || sheetSel?.label || sheetSel?.wire !== undefined),
    ) +
    (sheetSel?.label ? button('data-sheet-do="dropnet"', 'trash-2', `Remove every ${netOfSel()} label`, false) : '') +
    button('data-sheet-do="tidy"', 'layout-grid', 'Tidy up', false, doc.parts.length < 2) +
    '</div>';
}
const sheetHint = () =>
  armed
    ? 'Click the sheet to add the part.'
    : sheetTool === 'label'
      ? 'Click a pin, then type the name of its net.'
      : sheetFrom
        ? `Wire from ${sheetFrom}: click empty paper for a corner, a pin or wire to finish, Enter for a free wire to name.`
        : 'Click two pins to wire them. Drag symbols and wires to move them.';

function setSheetTool(tool) {
  sheetTool = tool;
  sheetReset();
  armed = null;
  renderList();
  render();
}
function pickOnSheet(sel) {
  sheetSel = sel;
  selected = null;
  multi = [];
  hl = [];
  pinA = null;
  selNet = netOfSel();
  render();
}
function askName(pin) {
  sheetFrom = null;
  pickOnSheet({ name: pin });
  const input = $('sheettools').querySelector('input');
  input.focus();
  input.select();
}
function finishWire(pin) {
  const from = sheetFrom,
    via = sheetBends;
  sheetReset();
  if (from === pin) return render();
  const next = drawWire(autoDrawn(doc), from, pin, via);
  selNet = netMap(next).get(pin);
  commit(next);
}
// the free wire that is waiting for its name
function endFree() {
  const pin = sheetFrom,
    points = sheetBends;
  askName(pin);
  sheetStub = points;
}
function deleteOnSheet() {
  // a pin that shows no label has nothing to delete
  const pin = shownDrawing(autoDrawn(doc)).labels.has(sheetPin()) && sheetPin(),
    next =
      sheetSel?.wire !== undefined
        ? eraseWire(autoDrawn(doc), sheetSel.wire)
        : pin
          ? eraseLabel(autoDrawn(doc), pin)
          : doc;
  sheetReset();
  selNet = null;
  if (next === doc) render();
  else commit(next);
}
const chosen = () => doc.parts.some(p => p.ref === selected); // undo can leave a stale selection
const turnSelected = () => chosen() && commit(turnSymbol(doc, cat, selected, sheetColumns()));
function moveSelected(dx, dy) {
  const { x, y } = sheetLayout(doc, cat, sheetColumns()).get(selected);
  commit(moveSymbol(doc, cat, selected, x + dx, y + dy, sheetColumns()));
}

// a point of the sheet, from where the pointer is
function sheetPoint({ clientX, clientY }) {
  const svgEl = $('stage').querySelector('svg'),
    r = svgEl.getBoundingClientRect(),
    scale = svgEl.viewBox.baseVal.width / r.width;
  return [(clientX - r.left) * scale, (clientY - r.top) * scale];
}
function sheetPlace(id, x, y) {
  const board = doc.parts.some(part => part.id === id) ? doc : withMyPins(doc, [id]);
  useParts(cat, board);
  const made = addFromSheet(board, cat, id, x, y, sheetColumns());
  if (made.error) {
    useParts(cat, doc);
    return toast(made.error, true);
  }
  zoomed = false;
  sheetReset();
  selected = made.ref;
  selNet = null;
  tab = 'part';
  panelFor = id;
  $('gallery').hidden = true;
  commit(made.doc);
  renderList();
}
// for the keyboard: below what is there
function sheetPlaceNext() {
  const lowest = Math.max(0, ...[...sheetLayout(doc, cat, sheetColumns()).values()].map(at => at.y));
  sheetPlace(armed, 130, lowest + 120);
}

function sheetClick(ev) {
  if (modeOn()) return;
  if (armed) return sheetPlace(armed, ...sheetPoint(ev));
  const t = ev.target,
    pin = t.closest('[data-pin-of]')?.dataset.pinOf,
    label = t.closest('[data-label]')?.dataset.label,
    wire = t.closest('[data-wire]')?.dataset.wire,
    ref = t.closest('[data-ref]')?.dataset.ref;
  // on the way from a pin, a click on empty paper is a corner; the same spot again ends it as a free wire
  if (sheetFrom && !pin && !label && wire === undefined && !ref && sheetTool === 'select') {
    const at = sheetPoint(ev).map(v => Math.round(v / SHEET_GRID) * SHEET_GRID);
    if (String(at) === String(sheetBends.at(-1))) return endFree();
    sheetBends.push(at);
    return drawFree(at);
  }
  if (pin || label) {
    if (sheetTool === 'label') return askName(pin || label);
    if (sheetFrom) return finishWire(pin || label);
    if (label) return pickOnSheet({ label });
    sheetFrom = pin;
    return pickOnSheet({ pin });
  }
  if (wire !== undefined) {
    if (sheetFrom) return finishWire(shownDrawing(autoDrawn(doc)).wires[+wire][0]);
    return pickOnSheet({ wire: +wire });
  }
  sheetReset();
  selNet = null;
  pinA = null;
  multi = [];
  hl = [];
  selected = ref || null;
  if (ref) {
    tab = 'part';
    panelFor = doc.parts.find(p => p.ref === ref).id;
  }
  render();
}

// Keys on the sheet. Returns true when the key was used.
function sheetKey(e) {
  if (!onSheet() || e.ctrlKey || e.metaKey || e.altKey) return false;
  const el = e.target.closest?.('#stage [data-key], #stage svg'),
    key = e.key;
  if (el?.dataset.ref && el.dataset.ref !== selected && /^(Arrow|Delete|Backspace|r$|R$)/.test(key)) {
    selected = el.dataset.ref;
    sheetReset();
  }
  // a wire on its way over empty paper: Enter ends it free, Backspace takes a corner back
  if (sheetFrom && sheetBends.length && key === 'Enter') {
    e.preventDefault();
    endFree();
    return true;
  }
  if (sheetFrom && sheetBends.length && key === 'Backspace') {
    e.preventDefault();
    sheetBends.pop();
    drawFree(sheetBends.at(-1));
    return true;
  }
  if (key === 'Enter' || key === ' ') {
    if (!el) return false;
    e.preventDefault();
    if (armed) sheetPlaceNext();
    else if (el.dataset.key) el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return true;
  }
  if (key === 'Escape') {
    if (!sheetFrom && !sheetSel && sheetTool === 'select') return false;
    selNet = null;
    setSheetTool('select');
    return true;
  }
  const tool = { v: 'select', n: 'label' }[key.toLowerCase()];
  if (tool) {
    e.preventDefault(); // or the letter lands in the name field
    const pin = el?.dataset.pinOf || sheetPin();
    if (tool === 'label' && pin) askName(pin);
    else setSheetTool(tool);
    return true;
  }
  if (/^[tjme]$/i.test(key)) return true; // tools of the board
  if (/^r$/i.test(key) && !armed) {
    if (selected) turnSelected();
    return true;
  }
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (step && chosen() && !armed) {
    e.preventDefault();
    moveSelected(step[0] * (e.shiftKey ? 50 : 10), step[1] * (e.shiftKey ? 50 : 10));
    return true;
  }
  if (key === 'Delete' || key === 'Backspace') {
    if (el?.dataset.wire !== undefined) sheetSel = { wire: +el.dataset.wire };
    else if (el?.dataset.label) sheetSel = { label: el.dataset.label };
    if (!sheetSel) return false; // the chosen part, as on the board
    deleteOnSheet();
    return true;
  }
  return false;
}

$('sheettools').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const { sheetTool: tool, sheetDo: what } = b.dataset;
  if (tool) setSheetTool(tool);
  else if (what === 'turn') turnSelected();
  else if (what === 'tidy') {
    commit(tidySheet(doc, cat));
    sheetZoom('0'); // the new places may be wider than the old view
  } else if (what === 'dropnet')
    removeNets(
      doc.nets.filter(n => n.name === netOfSel()),
      'nets',
    );
  else if (what === 'delete') {
    if (sheetSel) deleteOnSheet();
    else partAction('Delete', selected);
  }
};
$('sheettools').onsubmit = e => {
  e.preventDefault();
  const name = e.target.querySelector('input').value,
    next =
      sheetSel.wire === undefined
        ? stubLabel(autoDrawn(doc), sheetPin(), sheetStub, name)
        : renameNet(doc, netOfSel(), name),
    pin = sheetPin() || shownDrawing(autoDrawn(doc)).wires[sheetSel.wire][0];
  const said = sheetSel.wire === undefined ? '' : joinedNets(next, netOfSel());
  sheetReset();
  selNet = netMap(next).get(pin) || null;
  if (next === doc) render();
  else commit(next);
  if (said) toast(said);
};
$('sheettools').onkeydown = e => {
  if (e.key !== 'Escape') return;
  sheetReset();
  selNet = null;
  render();
};

// ---- dragging symbols ----
// Returns { to(event), drop() } for a symbol that is being dragged.
function symbolDrag(ref, start) {
  const from = sheetPoint(start),
    layout = sheetLayout(doc, cat, sheetColumns()),
    moved = picked().includes(ref) ? picked() : [ref];
  let next = null;
  return {
    to(ev) {
      const [x, y] = sheetPoint(ev);
      if (!next && Math.hypot(x - from[0], y - from[1]) < 5) return;
      next = moved.reduce((d, r) => {
        const at = layout.get(r);
        return moveSymbol(d, cat, r, at.x + x - from[0], at.y + y - from[1], sheetColumns());
      }, doc);
      if (moved.length < 2) selected = ref;
      sheetReset();
      drawSheet(next);
    },
    drop() {
      if (!next) return false;
      commit(next);
      return true;
    },
  };
}
const symbolAt = target =>
  onSheet() && sheetTool === 'select' && !target.closest('[data-pin-of], [data-label], [data-wire]')
    ? target.closest('[data-ref]')?.dataset.ref
    : null;
$('stage').addEventListener('mousedown', e => {
  const ref = e.button === 0 && symbolAt(e.target);
  if (!ref) return;
  // taking hold of a symbol means the part still waiting to be placed is not wanted
  if (armed) {
    armed = null;
    renderList();
  }
  followMouse(e, symbolDrag(ref, e));
});
function followMouse(e, moving) {
  e.preventDefault();
  const move = m => moving.to(m),
    up = () => {
      removeEventListener('mousemove', move);
      removeEventListener('mouseup', up);
      if (!moving.drop()) return;
      swallow = true; // the click that ends a drag chooses nothing
      setTimeout(() => {
        swallow = false;
      }, 50);
    };
  addEventListener('mousemove', move);
  addEventListener('mouseup', up);
}
// a finger drags the symbol or wire that is chosen, and scrolls the sheet anywhere else
$('stage').addEventListener(
  'touchstart',
  e => {
    if (e.touches.length !== 1) return;
    const ref = symbolAt(e.target),
      wire = wireAt(e.target),
      chosen = wire && sheetSel?.wire === +wire.dataset.wire;
    if (!chosen && (!ref || ref !== selected)) return;
    const el = e.target,
      moving = chosen ? wireDrag(wire, e.touches[0]) : symbolDrag(ref, e.touches[0]);
    const move = m => {
      m.preventDefault();
      moving.to(m.touches[0]);
    };
    const end = m => {
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      if (moving.drop()) m.preventDefault();
    };
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  },
  { passive: true },
);
// a drag over empty paper draws a box and takes the symbols inside it
$('stage').addEventListener('mousedown', e => {
  const svgEl = $('stage').querySelector('svg');
  if (e.button || !onSheet() || armed || sheetTool !== 'select' || sheetFrom) return;
  if (!svgEl?.contains(e.target) || e.target.closest('[data-ref], [data-pin-of], [data-label], [data-wire]')) return;
  e.preventDefault();
  const from = sheetPoint(e),
    box = document.createElementNS(NS, 'rect');
  box.setAttribute('class', 'boxing');
  box.setAttribute('fill', INK.a);
  box.setAttribute('fill-opacity', '.12');
  box.setAttribute('stroke', INK.a);
  let to = null;
  const move = m => {
      const at = sheetPoint(m);
      if (!to && Math.hypot(at[0] - from[0], at[1] - from[1]) < 8) return;
      if (!to) svgEl.appendChild(box);
      to = at;
      box.setAttribute('x', Math.min(from[0], to[0]));
      box.setAttribute('y', Math.min(from[1], to[1]));
      box.setAttribute('width', Math.abs(to[0] - from[0]));
      box.setAttribute('height', Math.abs(to[1] - from[1]));
    },
    up = () => {
      removeEventListener('mousemove', move);
      removeEventListener('mouseup', up);
      if (!to) return;
      const inside = [...sheetLayout(doc, cat, sheetColumns())]
        .filter(([, at]) => at.x >= Math.min(from[0], to[0]) && at.x <= Math.max(from[0], to[0]))
        .filter(([, at]) => at.y >= Math.min(from[1], to[1]) && at.y <= Math.max(from[1], to[1]))
        .map(([ref]) => ref);
      swallow = true;
      setTimeout(() => {
        swallow = false;
      }, 50);
      sheetReset();
      pick(inside);
      render();
    };
  addEventListener('mousemove', move);
  addEventListener('mouseup', up);
});
const freeWay = (pin, to) =>
  elbows([[+pin.getAttribute('cx'), +pin.getAttribute('cy')], ...sheetBends, to])
    .map(p => p.join(','))
    .join(' ');
// the corners so far, shown also when the pointer does not move (a tap)
function drawFree(at) {
  $('stage').dispatchEvent(new MouseEvent('mousemove'));
  const svgEl = $('stage').querySelector('svg'),
    pin = svgEl.querySelector(`[data-pin-of="${sheetFrom}"]`),
    line = svgEl.querySelector('.ghost');
  if (line && pin) line.setAttribute('points', freeWay(pin, at));
}
// a straight piece of a wire can be dragged sideways. Returns { to(event), drop() } like a symbol's.
function wireDrag(g, start) {
  const index = +g.dataset.wire,
    path = [...g.querySelector('polyline').points].map(p => [p.x, p.y]),
    from = sheetPoint(start);
  let next = null;
  return {
    to(ev) {
      const at = sheetPoint(ev);
      if (!next && Math.hypot(at[0] - from[0], at[1] - from[1]) < 5) return;
      next = bendWire(autoDrawn(doc), index, slide(path, from, at).slice(1, -1));
      drawSheet(next);
    },
    drop() {
      if (!next) return false;
      sheetReset();
      commit(next);
      return true;
    },
  };
}
const wireAt = target =>
  onSheet() && !armed && sheetTool === 'select' && !sheetFrom ? target.closest('[data-wire]') : null;
$('stage').addEventListener('mousedown', e => {
  const g = e.button === 0 && wireAt(e.target);
  if (g) followMouse(e, wireDrag(g, e));
});
// the wire that is being drawn follows the pointer, at right angles like the wire it will be
$('stage').addEventListener('mousemove', e => {
  if (!onSheet() || !sheetFrom) return;
  const svgEl = $('stage').querySelector('svg'),
    pin = svgEl.querySelector(`[data-pin-of="${sheetFrom}"]`);
  if (!pin) return;
  let line = svgEl.querySelector('.ghost');
  if (!line) {
    line = document.createElementNS(NS, 'polyline');
    line.setAttribute('class', 'ghost');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', INK.a);
    line.setAttribute('stroke-width', '2');
    svgEl.appendChild(line);
  }
  line.setAttribute('points', freeWay(pin, sheetPoint(e)));
});

// ---- the other view ----
// A small picture of the chosen part where it is not being looked at, for the Part panel. A click goes there.
function otherView(ref) {
  const sheet = view === 'schematic',
    title = sheet ? 'On the board' : 'In the schematic';
  let picture;
  if (sheet) {
    const cell = 8,
      r = bodyRect(
        doc.parts.find(p => p.ref === ref),
        cat,
      );
    picture = svg(doc, cat, { view: 'top', cell }).replace(
      /<\/svg>$/,
      `<rect x="${r.x0 * cell}" y="${r.y0 * cell}" width="${(r.x1 - r.x0 + 1) * cell}" height="${(r.y1 - r.y0 + 1) * cell}" rx="4" fill="none" stroke="${INK.a}" stroke-width="3"/></svg>`,
    );
  } else {
    const columns = sheetColumns(),
      { x, y } = sheetLayout(doc, cat, columns).get(ref);
    // cut out round the part, and the background with it
    picture = schematic(doc, cat, { ...columns, mark: { refs: [ref] } })
      .replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${x - 130} ${y - 80} 260 160"`)
      .replace('<rect width="100%" height="100%"', `<rect x="${x - 400}" y="${y - 300}" width="800" height="600"`);
  }
  return `<h4>${title}</h4><button class="otherview" data-other="${sheet ? 'top' : 'schematic'}" aria-label="Show ${ref} ${title.toLowerCase()}">${picture}</button>`;
}
$('panel').addEventListener('click', e => {
  const to = e.target.closest('[data-other]')?.dataset.other;
  if (!to) return;
  setView(to);
  render();
});
