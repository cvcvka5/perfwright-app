// Commands that change the board: copy, move, undo, route, clear, and dropping parts.

function duplicate() {
  const p = doc.parts.find(q => q.ref === selected);
  if (p.onCase) {
    // another one on the case, with pads of its own
    const d = addPart(doc, cat, p.id, p.x, p.y, p.rot || 0, p.value);
    selected = d.parts.at(-1).ref;
    return commit(CASE.arrangeCase(toCase(d, cat, selected), cat));
  }
  const at = snap(doc, cat, p.id, p.x + 1, p.y + 1, p.rot || 0);
  if (!at) {
    tab = 'checks';
    return out(note('warning', 'No free space for a copy. Enlarge the board.'));
  }
  const d = addPart(doc, cat, p.id, at.x, at.y, p.rot || 0, p.value);
  selected = d.parts.at(-1).ref;
  commit(d);
}
// one hole at a time; stays put if the part would leave the board or overlap
function nudge(dx, dy) {
  const d = clone(doc),
    i = d.parts.findIndex(q => q.ref === selected),
    p = shifted(d.parts[i], dx, dy); // the pads of a case part move together
  d.parts[i] = p;
  if (!fits(d, cat, p)) return;
  commitMoved(d);
}
// Drills a mounting hole, or fills in the one that is there. Routed copper is laid again around it.
function drill(x, y) {
  const { doc: next, error } = toggleMount(doc, cat, x, y);
  if (error) return toast(error, true);
  commitMoved(next);
}
function drillCorners() {
  const { doc: next, added, blocked } = cornerMounts(doc, cat);
  if (added) commitMoved(next);
  const done = added
    ? `${plural(added, 'mounting hole')} added.`
    : blocked.length
      ? ''
      : 'There is a hole in every corner.';
  toast([done, ...blocked].filter(Boolean).join(' '), blocked.length);
}
// With Auto on, a change is wired up again at once.
const commitWired = d => {
  useParts(cat, d);
  d = withNewLeads(doc, d, cat); // the pads have to be there before anything is routed to them
  commit(auto ? rewire(d, cat, $('profile').value).doc : d);
};
// Parts have moved: the wires go with them (see follow).
function followed(d) {
  useParts(cat, d);
  return follow(doc, withNewLeads(doc, d, cat), cat, { auto, profile: $('profile').value });
}
const commitMoved = d => commit(followed(d));
const handOnly = d => keepManual(d.routes);
// undo is for the board; the sketch, the meter readings and the build ticks have a life of their own
const keepText = d => {
  const o = { ...d };
  if (doc.done === undefined) delete o.done;
  else o.done = doc.done;
  if (doc.programs === undefined) delete o.programs;
  else o.programs = doc.programs;
  if (doc.files === undefined) delete o.files;
  else o.files = doc.files;
  return o;
};
// the states on both sides of restoring a version: crossing from one to the other brings its code along
const wholeStates = new WeakSet();
const returned = (to, from) => {
  if (!wholeStates.has(to)) return keepText(to);
  wholeStates.add(from);
  return to;
};
function undo() {
  dropDrag();
  if (past.length) {
    future.push(doc);
    selRun = null;
    sheetReset();
    doc = returned(past.pop(), doc);
    save();
    render();
  }
}
function redo() {
  dropDrag();
  if (future.length) {
    past.push(doc);
    selRun = null;
    sheetReset();
    doc = returned(future.pop(), doc);
    save();
    render();
  }
}
$('undo').onclick = undo;
$('redo').onclick = redo;
for (const [id, v] of [
  ['vtop', 'top'],
  ['vbot', 'bottom'],
  ['vsch', 'schematic'],
])
  $(id).onclick = () => {
    setView(v);
    sheetReset();
    armed = null;
    from = null;
    render();
  };
// Another kind of board. Parts and nets stay, the layout is made again because the rules differ.
function remade(kind) {
  if (kind === 'bread') return toBread(doc, cat);
  if (!doc.board.bread) return toStrip(doc, kind === 'strip', cat, { autoPlace, route });
  const back = fromBread(doc, cat);
  return back.error || kind === 'perf' ? back : toStrip(back.doc, true, cat, { autoPlace, route });
}
function changeBoard(kind) {
  if (kind === boardKind(doc.board)) return;
  const r = remade(kind);
  if (r.error) {
    $('kind').value = boardKind(doc.board);
    tab = 'checks';
    out(note('error', esc(r.error)));
    return toast(r.error, true);
  }
  const hand = [...doc.routes.traces, ...doc.routes.wires].some(c => c.manual),
    drilled = kind === 'bread' && doc.board.mounts;
  leaveModes();
  zoomed = false;
  selected = null;
  multi = [];
  lastOut = null;
  result = null; // what was said about the old layout does not hold for this one
  setTool('select');
  commit(r.doc);
  const done = {
    bread: 'Plugged onto a breadboard and wired with jumpers',
    strip: 'Arranged and routed for stripboard',
    perf: 'Routed for perfboard',
  }[kind];
  const empty = {
    bread: 'A breadboard with rows of five.',
    strip: 'Strips run left to right.',
    perf: 'Back to single pads.',
  };
  toast(
    !doc.parts.length
      ? empty[kind]
      : `${done}${r.failed.length ? '. Could not route: ' + r.failed.join(', ') : ''}${hand ? '. Hand wiring was removed' : ''}${drilled ? '. Mounting holes were removed' : ''}. Undo brings the old board back.`,
    r.failed.length,
  );
}
$('kind').onchange = () => changeBoard($('kind').value);
function applySize() {
  // an emptied box means nothing, not the smallest board
  const within = (id, most) => ($(id).value ? Math.max(6, Math.min(most, +$(id).value | 0)) : doc.board[id]),
    d = clone(doc);
  d.board = resized(d.board, within('cols', 120), within('rows', 80));
  if (d.board.cols === doc.board.cols && d.board.rows === doc.board.rows) return render();
  zoomed = false;
  from = null; // a wire half drawn may start outside the new size
  commit(d);
  // a part left wholly outside cannot be seen or dragged back, so say so while Undo is at hand
  const lost = d.parts.filter(p => !p.onCase && pinHoles(p, cat).every(h => hanging(d.board, h))).map(p => p.ref);
  if (lost.length)
    toast(
      `${lost.join(', ')} ${lost.length > 1 ? 'are' : 'is'} now off the board. Undo, or make the board bigger.`,
      true,
    );
}
for (const id of ['cols', 'rows']) {
  $(id).onchange = applySize;
  $(id).onkeydown = e => {
    if (e.key === 'Enter') applySize();
  };
}
$('route').onclick = () => {
  keepBefore('routing');
  const before = doc,
    r = route(doc, cat, { profile: $('profile').value });
  const d = withRoutes(doc, r.routes);
  commit(d);
  out(
    note(
      r.failed.length ? 'warning' : 'ok',
      `<b>Routed${boardKind(doc.board) === 'perf' ? ` (${$('profile').selectedOptions[0].text})` : ''}</b>${doc.board.bread ? '' : doc.board.strip ? plural(r.stats.cuts, 'track cut') + ', ' : plural(r.stats.bridges, 'solder bridge') + ', '}${plural(r.stats.wires, 'jumper')} (${plural(r.stats.wireLen, 'hole')}), ${r.failed.length ? 'failed nets: ' + r.failed.join(', ') : 'all nets routed'}.${whatChanged(before, 'Undo brings the old copper back.')}`,
    ),
  );
  tab = 'checks';
  render();
};
// removes autorouted copper; hand wiring only goes after an explicit second press
let clearArmed = null;
$('clearroute').onclick = () => {
  const d = clone(doc);
  const locked = d.routes.wires.filter(w => w.locked);
  const all = [...d.routes.traces, ...d.routes.wires, ...(d.routes.cuts || [])].filter(c => !c.locked);
  if (all.some(c => !c.manual)) d.routes = handOnly(d);
  else if (all.length && clearArmed !== doc) {
    clearArmed = doc;
    tab = 'checks';
    out(note('warning', 'Only hand wiring is left. Press Clear routes again to remove it too.'));
    return;
  } else if (!all.length && locked.length) return toast('Only locked wires are left. Unlock them to clear them.');
  else d.routes = { traces: [], wires: locked, ...(d.board.strip ? { cuts: [] } : {}) };
  commit(d);
};
const drawTools = () => {
  $('tools').innerHTML = toolbar()
    .map(
      ([k, t, i]) =>
        `<button data-tool="${k}" title="${t} (${keyOf(k)})" aria-label="${t}">${ic(i)}<span class="lbl">${t}</span><kbd>${keyOf(k)}</kbd></button>`,
    )
    .join('');
};
drawTools();
let toolsFor = 'perf';
$('tools').onclick = e => {
  const b = e.target.closest('button');
  if (b) setTool(b.dataset.tool);
};

// Whether a part put one hole from a pin is connected to it. Alt held down keeps it apart this once.
let join = true,
  apart = false;
const joinNow = () => join && !apart;
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup'])
  addEventListener(type, e => (apart = e.altKey), true);
let auto = false;
try {
  auto = localStorage.getItem('perfwright-auto') === '1';
  join = localStorage.getItem('perfwright-join') !== '0';
} catch {}
const showAuto = () => {
  $('auto').classList.toggle('on', auto);
  $('auto').setAttribute('aria-pressed', auto);
  $('join').classList.toggle('on', join);
  $('join').setAttribute('aria-pressed', join);
};
$('join').onclick = () => {
  join = !join;
  try {
    localStorage.setItem('perfwright-join', join ? '1' : '0');
  } catch {}
  showAuto();
  toast(
    join
      ? 'Pins one hole apart are joined. Hold Alt to keep them apart once.'
      : 'Parts are no longer joined by touching.',
  );
};
$('auto').onclick = () => {
  auto = !auto;
  try {
    localStorage.setItem('perfwright-auto', auto ? '1' : '0');
  } catch {}
  showAuto();
};
showAuto();
function place(id, x, y) {
  // let go below the board: the part stays off it, joined by wires
  if (y >= doc.board.rows) return placeOff(id);
  const board = doc.parts.some(part => part.id === id) ? doc : withMyPins(doc, [id]);
  useParts(cat, board);
  const r = (auto ? dropGrow : drop)(board, cat, id, x, y, armedRot, {
    auto,
    aimed: true,
    join: joinNow(),
    profile: $('profile').value,
  });
  if (r.error) {
    useParts(cat, doc);
    toast(r.error, true);
    return false;
  }
  if (r.doc.board.cols !== doc.board.cols || r.doc.board.rows !== doc.board.rows) {
    zoomed = false;
    $('cols').value = r.doc.board.cols;
    $('rows').value = r.doc.board.rows;
  }
  if (armedValue) r.doc.parts.find(p => p.ref === r.ref).value = armedValue;
  commit(r.doc);
  selected = r.ref;
  $('gallery').hidden = true;
  renderList();
  render();
  toast(
    `${r.ref} placed${r.added.length ? ': ' + r.added.join(', ') : ''}${r.failed.length ? '. Could not route: ' + r.failed.join(', ') : ''}`,
    r.failed.length,
  );
  return true;
}
let toastT;
function toast(msg, bad) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('bad', !!bad);
  t.hidden = false;
  fadeToast();
}
function fadeToast() {
  clearTimeout(toastT);
  toastT = setTimeout(() => ($('toast').hidden = true), 6000);
}
// it stays for as long as it is being read
$('toast').onmouseenter = () => clearTimeout(toastT);
$('toast').onmouseleave = fadeToast;
// drag a card onto the board (pointer events: HTML5 drag and drop is unreliable in WebKit)
let press = null,
  swallow = false;
$('plist').onpointerdown = e => {
  const el = e.target.closest('.part');
  if (el && e.button === 0)
    press = { id: el.dataset.id, x: e.clientX, y: e.clientY, on: false, finger: e.pointerType === 'touch' };
};
addEventListener('pointermove', e => {
  if (!press) return;
  const dx = Math.abs(e.clientX - press.x),
    dy = Math.abs(e.clientY - press.y);
  if (!press.on && (press.finger ? dx < 10 || dx < dy : Math.hypot(dx, dy) < 6)) return; // up and down scrolls the list
  if (!press.on) {
    press.on = true;
    leaveModes();
    if (view === 'bottom') setView('top');
    armed = press.id;
    armedRot = 0;
    document.activeElement?.blur(); // the keys are for the part now, not for a search box
    armedValue = searchParts(CATALOG.parts, $('q').value).value;
    tool = 'select';
    from = null;
    $('gallery').hidden = true;
    $('peek').hidden = true;
    render();
  }
  const s = S(),
    r = $('stage').getBoundingClientRect();
  if (
    s &&
    view !== 'schematic' &&
    e.clientX > r.left &&
    e.clientX < r.right &&
    e.clientY > r.top &&
    e.clientY < r.bottom
  ) {
    mouse = holeAt(s, e);
    ghost(s);
  }
});
addEventListener('pointercancel', () => {
  if (press?.on) {
    armed = null;
    render();
  }
  press = null;
});
addEventListener('pointerup', e => {
  if (!press) return;
  const p = press;
  press = null;
  if (!p.on) return;
  swallow = true;
  setTimeout(() => {
    swallow = false;
  }, 50);
  const s = S(),
    r = $('stage').getBoundingClientRect();
  if (s && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) {
    armed = null;
    if (view === 'schematic') sheetPlace(p.id, ...sheetPoint(e));
    else place(p.id, ...holeAt(s, e));
  } else {
    armed = null;
    render();
  }
});
addEventListener(
  'pointerdown',
  () => {
    swallow = false;
  },
  true,
); // a new press is a new click, however soon it comes
addEventListener(
  'click',
  e => {
    if (swallow) {
      e.stopPropagation();
      e.preventDefault();
      swallow = false;
    }
  },
  true,
);
