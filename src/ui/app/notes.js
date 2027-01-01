// Writing on the board with the Note tool: add, edit and drag notes, and drag name tags out of the way.

let writingAt = null; // { x, y } for a new note, { i } for one on the board

function closeNote() {
  writingAt = null;
  $('noteedit').hidden = true;
}
function openNote(at, ev) {
  writingAt = at;
  const form = $('noteedit'),
    area = form.parentElement.getBoundingClientRect(),
    old = 'i' in at;
  form.hidden = false;
  form.elements.text.value = old ? doc.notes[at.i].text : '';
  form.querySelector('[data-remove]').hidden = !old;
  form.style.left = Math.max(8, Math.min(area.width - form.offsetWidth - 8, ev.clientX - area.left)) + 'px';
  form.style.top = Math.max(8, Math.min(area.height - form.offsetHeight - 8, ev.clientY - area.top + 12)) + 'px';
  form.elements.text.focus();
}
function writeNote(text) {
  const at = writingAt;
  if (!at) return;
  closeNote();
  const d = 'i' in at ? setNote(doc, at.i, { text }) : addNote(doc, at.x, at.y, text);
  if (JSON.stringify(d) !== JSON.stringify(doc)) commit(d);
}
$('noteedit').onsubmit = e => {
  e.preventDefault();
  writeNote(e.target.elements.text.value);
};
$('noteedit').querySelector('[data-remove]').onclick = () => writeNote('');
$('noteedit').onkeydown = e => {
  if (e.key === 'Escape') {
    e.stopPropagation();
    closeNote();
  }
};

// where a note or tag is now, and the document with it moved by (dx, dy) holes on the component side
function grabbed(el) {
  if (el.dataset.note !== undefined) {
    const i = +el.dataset.note,
      { x, y } = doc.notes[i];
    return {
      note: i,
      to: (dx, dy) =>
        setNote(doc, i, {
          x: Math.max(0, Math.min(doc.board.cols - 1, x + Math.round(dx))),
          y: Math.max(0, Math.min(doc.board.rows - 1, y + Math.round(dy))),
        }),
    };
  }
  // a tag starts from where it is drawn, moved there by hand or not
  const ref = el.dataset.tag,
    part = doc.parts.find(p => p.ref === ref),
    box = el.querySelector('rect'),
    at = [box.x.baseVal.value / CELL - part.x, box.y.baseVal.value / CELL - part.y];
  return { ref, to: (dx, dy) => moveTag(doc, ref, [at[0] + dx, at[1] + dy]) };
}
$('stage').addEventListener('pointerdown', ev => {
  if (tool !== 'note' || ev.button || view === 'schematic' || modeOn() || !S()) return;
  const el = ev.target.closest('[data-note], [data-tag]'),
    hit = el && grabbed(el),
    [x, y] = holeAt(S(), ev);
  if (!$('noteedit').hidden) closeNote();
  let moved = null;
  const move = m => {
      // the drag is on the screen; the note moves on the board, which may be turned or flipped
      const [dx, dy] = onBoardStep([m.clientX - ev.clientX, m.clientY - ev.clientY], 1 / CELL);
      if (!hit || (!moved && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 4)) return;
      moved = hit.to(dx, dy);
      const stage = $('stage'),
        { scrollLeft, scrollTop } = stage;
      stage.innerHTML = boardPicture(moved);
      seat(stage.firstChild);
      Object.assign(stage, { scrollLeft, scrollTop });
    },
    stop = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
    },
    cancel = () => {
      stop();
      render();
    },
    up = u => {
      stop();
      if (moved) return commit(moved);
      if (hit?.note !== undefined) return openNote({ i: hit.note }, u);
      if (hit) {
        if (!doc.parts.find(p => p.ref === hit.ref).tag) return;
        commit(moveTag(doc, hit.ref, null));
        return toast('Name tag put back. Ctrl+Z undoes.');
      }
      if (x >= 0 && y >= 0 && x < doc.board.cols && y < doc.board.rows) openNote({ x, y }, u);
    };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
});
// the pointerdown above focuses the field on release; the mouse event must not take the focus away again
$('stage').addEventListener('mousedown', ev => {
  if (tool === 'note') ev.preventDefault();
});
