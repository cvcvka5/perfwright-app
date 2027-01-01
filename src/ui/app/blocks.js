// Several parts at once, and groups kept as reusable blocks.

const BLOCK_KEY = 'perfwright-blocks';
let multi = [],
  clip = null,
  box = null,
  blocks = [];
try {
  blocks = JSON.parse(localStorage.getItem(BLOCK_KEY) || '[]').flatMap(b => {
    try {
      return [{ name: cleanText(b.name) || 'Block', doc: parseProject(b.doc, cat) }];
    } catch {
      return [];
    }
  });
} catch {}
const STARTERS = [
  ['5 V supply', '5 V regulator'],
  ['3.3 V supply', '3.3 V supply'],
  ['555 clock, 2 Hz', '555 blinker 2 Hz'],
  ['MOSFET switch', 'MOSFET switch for a 12 V motor'],
  ['Op amp, gain 11', 'op amp gain 11'],
];
const saveBlocks = () => {
  try {
    localStorage.setItem(BLOCK_KEY, JSON.stringify(blocks));
  } catch {
    toast('Storage is full or blocked, so the block is not saved.', true);
  }
};
const picked = () => multi.filter(r => doc.parts.some(p => p.ref === r));
function pick(refs) {
  multi = refs.length > 1 ? refs : [];
  selected = refs.length === 1 ? refs[0] : null;
  if (refs.length) {
    tab = 'part';
    if (selected) panelFor = doc.parts.find(p => p.ref === selected).id;
  }
  hl = [];
  render();
}
function placeBlock(b, x = 1, y = 1) {
  leaveModes();
  $('gallery').hidden = true;
  const r = insertBlock(doc, cat, b, x, y);
  if (!r) return toast('There is no room for these parts, even on the largest board.', true);
  if (r.grown) zoomed = false;
  commitMoved(r.doc);
  pick(r.refs);
  if (doc.board.strip && !lvs(doc, cat).ok)
    return toast('Added. These parts sit along the strips, so use Smart > Auto-place to arrange them.', true);
  toast(`Added ${r.refs.join(', ')}${r.grown ? ' and enlarged the board' : ''}.`);
}
const copyPicked = () => {
  const refs = picked().length ? picked() : selected ? [selected] : [];
  if (refs.length) {
    clip = extract(doc, cat, refs);
    toast(`Copied ${refs.length === 1 ? refs[0] : refs.length + ' parts'}. Paste with Ctrl+V.`);
  }
  return refs;
};
function removePicked() {
  const d = removeGroup(doc, picked());
  multi = [];
  selected = null;
  commitMoved(d);
}
function saveBlock(name) {
  blocks.push({ name: cleanText(name) || 'Block ' + (blocks.length + 1), doc: extract(doc, cat, picked()) });
  saveBlocks();
  catFilter = 'own';
  $('q').value = '';
  showChip();
  renderList();
  toast('Saved. You find it under Yours, for any project.');
}
const starter = text => {
  const d = plainly(() => generate(text, cat).doc);
  return extract(
    d,
    cat,
    d.parts.map(p => p.ref),
  );
};
let doomedBlock = null;
const blockList = () =>
  `<div class="count">Blocks</div>${blocks.map((b, i) => `<div class="blk"><button data-block="${i}">${ic('blocks')}<span>${esc(b.name)}<small>${plural(b.doc.parts.length, 'part')}</small></span></button>${doomedBlock === i ? `<button class="danger" data-unblock="${i}">Delete for good</button>` : `<button class="sq" data-unblock="${i}" title="Delete" aria-label="Delete ${esc(b.name)}">${ic('trash-2')}</button>`}</div>`).join('')}${STARTERS.map(([n], i) => `<div class="blk"><button data-starter="${i}">${ic('blocks')}<span>${n}<small>ready made</small></span></button></div>`).join('')}<p class="fine">Select parts by dragging a box around them, then save them as a block.</p><div class="count">Parts</div>`;
function blockClick(e) {
  const b = e.target.closest('button')?.dataset;
  if (!b) return false;
  if (b.block) placeBlock(blocks[+b.block].doc);
  else if (b.starter) placeBlock(starter(STARTERS[+b.starter][1]));
  else if (b.unblock && doomedBlock !== +b.unblock) {
    // like projects and versions, a block goes on the second press
    doomedBlock = +b.unblock;
    renderList();
  } else if (b.unblock) {
    doomedBlock = null;
    const [gone] = blocks.splice(+b.unblock, 1);
    saveBlocks();
    renderList();
    toast(`Deleted ${gone.name}. Boards that use it are not changed.`);
  } else return false;
  return true;
}
// one value for all, where every selected part has a value that counts
const groupValue = () => {
  const parts = doc.parts.filter(p => picked().includes(p.ref));
  if (!parts.every(takesValue)) return '';
  const shared = parts.every(p => p.value === parts[0].value) ? parts[0].value || '' : '';
  return `<label class="field">Value for all<input id="groupvalue" value="${esc(shared)}" placeholder="330, 4.7k, 100u"></label>`;
};
const groupPanel =
  () => `<h3>${picked().length} parts selected</h3><p class="fine">${picked().join(', ')}</p>${groupValue()}<div class="labform"><label>Save as a block<input id="blockname" maxlength="40" placeholder="Motor driver"></label></div>
  <div class="row"><button class="primary" data-g-save>${ic('blocks')}Save block</button><button data-g-dup>${ic('copy')}Duplicate</button><button data-g-rm>${ic('trash-2')}Remove</button></div>
  <div class="row"><button data-g-left>${ic('arrow-left')}Align left</button><button data-g-top>${ic('arrow-up-from-line')}Align tops</button></div>${picked().length > 2 ? `<div class="row"><button data-g-across>${ic('layout-grid')}Space evenly across</button><button data-g-down>${ic('layout-grid')}Space evenly down</button></div>` : ''}
  <p class="fine">Drag any of them or use the arrow keys to move them all. <kbd>Shift</kbd> + click adds or drops a part, <kbd>Ctrl</kbd> + <kbd>C</kbd> and <kbd>V</kbd> also work between projects.</p>`;
const duplicatePicked = () => {
  const refs = picked(),
    p = doc.parts.find(q => q.ref === refs[0]);
  placeBlock(extract(doc, cat, refs), p.x + 2, p.y + 2);
};
function groupPanelClick(e) {
  if (e.target.closest('[data-g-save]')) saveBlock($('blockname').value);
  else if (e.target.closest('[data-g-dup]')) duplicatePicked();
  else if (e.target.closest('[data-g-rm]')) removePicked();
  else if (e.target.closest('[data-g-left]')) align('x');
  else if (e.target.closest('[data-g-top]')) align('y');
  else if (e.target.closest('[data-g-across]')) spread('x');
  else if (e.target.closest('[data-g-down]')) spread('y');
  else return false;
  return true;
}
// mouse: box selection on the bare board, dragging a whole selection. Each returns true when it took the event.
function groupDown(ev, s, ref) {
  if (ev.shiftKey) return true;
  if (ref && picked().includes(ref)) {
    drag = { group: picked(), from: holeAt(s, ev), d: null };
    return true;
  }
  if (!ref) {
    box = { a: holeAt(s, ev), b: null };
    return true;
  }
  multi = [];
  return false;
}
function groupMove(s) {
  if (box) {
    if (!box.b && box.a.join() === mouse.join()) return true;
    box.b = mouse;
    s.querySelector('.ghost')?.remove();
    // cx mirrors on the solder side, so the frame stays under the pointer there too
    const x0 = Math.min(cx(box.a[0]), cx(mouse[0])) - CELL / 2,
      y0 = Math.min(box.a[1], mouse[1]),
      g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'ghost');
    g.innerHTML = `<rect x="${x0}" y="${y0 * CELL}" width="${(Math.abs(box.a[0] - mouse[0]) + 1) * CELL}" height="${(Math.abs(box.a[1] - mouse[1]) + 1) * CELL}" rx="4" fill="${INK.a}" fill-opacity=".18" stroke="${INK.a}" stroke-width="2"/>`;
    s.appendChild(g);
    return true;
  }
  if (!drag?.group) return false;
  drag.dx = mouse[0] - drag.from[0];
  drag.dy = mouse[1] - drag.from[1];
  if (drag.over === String(mouse)) return true;
  drag.over = String(mouse);
  const moved = clone(doc);
  moved.parts = moved.parts.map(p => (drag.group.includes(p.ref) ? shifted(p, drag.dx, drag.dy) : p));
  const d = followed(moved),
    el = $('stage'),
    l = el.scrollLeft,
    t = el.scrollTop;
  el.innerHTML = boardPicture(d);
  if (el === $('stage')) seat(el.firstChild);
  el.scrollLeft = l;
  el.scrollTop = t;
  return true;
}
function groupUp() {
  const eatClick = () => {
    swallow = true;
    setTimeout(() => {
      swallow = false;
    }, 50);
  };
  if (box) {
    const { a, b } = box;
    box = null;
    if (b) {
      eatClick();
      pick(partsInside(doc, cat, a, b));
    }
    return true;
  }
  if (!drag?.group) return false;
  const { dx, dy } = drag;
  drag = null;
  if (!dx && !dy) return true;
  eatClick();
  shift(dx, dy);
  return true;
}
function shift(dx, dy) {
  const d = moveGroup(doc, cat, picked(), dx, dy);
  if (d) commitMoved(d);
  else {
    render();
    toast('They do not all fit there.', true);
  }
}
function align(axis) {
  const d = alignGroup(doc, cat, picked(), axis);
  if (d) commitMoved(d);
  else toast('They do not fit in one line there.', true);
}
function spread(axis) {
  const d = spreadGroup(doc, cat, picked(), axis);
  if (d) commitMoved(d);
  else toast('They do not fit evenly spaced there.', true);
}
function turn(turns) {
  const d = turnGroup(doc, cat, picked(), turns);
  if (d) commitMoved(d);
  else {
    render();
    toast('There is no room to turn them here.', true);
  }
}
function groupKey(e) {
  const mod = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase(),
    many = picked().length > 1;
  if (modeOn()) return false;
  if (mod && k === 'a') {
    pick(doc.parts.map(p => p.ref));
    return true;
  }
  if (mod && (k === 'c' || k === 'x') && !String(getSelection())) {
    const refs = copyPicked();
    if (!refs.length) return false;
    if (k === 'x') {
      multi = refs;
      removePicked();
    }
    return true;
  }
  if (mod && k === 'v' && clip) {
    placeBlock(clip, ...((view !== 'schematic' && mouse) || [1, 1])); // the sheet has no holes under the mouse
    return true;
  }
  if (!many || armed) return false;
  if (mod && k === 'd') {
    duplicatePicked();
    return true;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    removePicked();
    return true;
  }
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step && view !== 'schematic') {
    const by = e.shiftKey ? 5 : 1;
    shift(...onBoardStep(step, by));
    return true;
  }
  if (actionOf(e) === 'lock') {
    commit(lockGroup(doc, picked()));
    return true;
  }
  if (actionOf(e) === 'rotate' && view !== 'schematic') {
    turn(e.shiftKey ? 3 : 1);
    return true;
  }
  return false;
}
$('panel').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'blockname') saveBlock(e.target.value);
});
