// Parts on the case, on the page: moving one off the board and back, its leads, and dragging their pads.

function moveToCase(ref) {
  const part = doc.parts.find(p => p.ref === ref);
  if (!part) return;
  if (part.onCase) {
    const { doc: next, error } = toBoard(doc, cat, ref);
    return error ? toast(error, true) : commitMoved(next);
  }
  commitMoved(CASE.arrangeCase(toCase(doc, cat, ref), cat));
}

// A new part that never takes a hole on the board: its pins get pads there, and a wire runs to each.
function placeOff(id) {
  armed = null; // or the next click on a pin would put down another
  const d = addPart(withMyPins(doc, [id]), cat, id, 1, 1);
  selected = d.parts.at(-1).ref;
  commitMoved(CASE.arrangeCase(toCase(d, cat, selected), cat));
  $('gallery').hidden = true;
  renderList();
  toast(`${selected} is off the board. Click one of its pins, then a pin on the board, to wire it.`);
}

// in the Part panel: which pins have a lead, and how long the leads are
function leadFields(part) {
  const nm = netMap(doc);
  const row = pin => {
    const id = `${part.ref}.${pin.n}`,
      pad = part.leads[pin.n];
    return `<label class="leadrow"><input type="checkbox" data-lead="${pin.n}" data-of="${part.ref}" ${pad ? 'checked' : ''}>
      <span><b>${esc(pin.name)}</b> <small>${esc(nm.get(id) || 'not connected')}</small></span><em>${pad ? padName(doc, pad) : 'no lead'}</em></label>`;
  };
  return `<h4>${ic('cable')}Leads</h4><p class="fine">On the case. Connect only the pins you need; each gets a pad on the board that you can drag.</p>
    ${cat.get(part.id).pins.map(row).join('')}
    <label class="field"><span>Lead length, mm</span><input type="number" min="10" max="2000" step="10" data-leadlen="${part.ref}" value="${part.lead || ''}" placeholder="automatic" aria-label="Lead length in mm"></label>`;
}
function leadChange(e) {
  const { lead, of, leadlen } = e.target.dataset;
  if (leadlen) commit(setLeadLength(doc, leadlen, +e.target.value));
  else if (lead) {
    if (!e.target.checked) commitMoved(dropLead(doc, of, +lead));
    else {
      const { doc: next, error } = addLead(doc, cat, of, +lead);
      if (error) toast(error, true);
      else commitMoved(next);
    }
  } else return false;
  return true;
}

// while a pad is dragged: the board as it would be with the pad under the pointer
function padMove() {
  const [ref, pin] = drag.pad.split('.'),
    { doc: next } = moveLead(doc, cat, ref, +pin, ...mouse);
  if (!next) return;
  drag.d = next;
  const sc = $('stage'),
    l = sc.scrollLeft,
    t = sc.scrollTop;
  sc.innerHTML = boardPicture(next);
  seat(sc.firstChild);
  sc.scrollLeft = l;
  sc.scrollTop = t;
}
function padUp() {
  const { d, pad } = drag;
  drag = null;
  const at = next => String(next.parts.find(p => p.ref === pad.split('.')[0]).leads[pad.split('.')[1]]);
  if (d && at(d) !== at(doc)) commitMoved(d);
}

// The Jumper tool with a part that is off the board: click its pin and then any hole, or the other way round.
// Returns whether the click was used.
function offBoardJumper(s, ev) {
  const lug = ev.target.closest('[data-pin]:not([data-pad])')?.dataset.pin,
    off = lug && doc.parts.find(p => p.ref === lug.split('.')[0])?.onCase;
  if (off) {
    if (from) finishJumper(lug, from);
    else {
      lugFrom = lug;
      toast(`${lug}: now click a hole or a pin on the board.`);
    }
    return true;
  }
  if (!lugFrom) return false;
  // a click on a pin means its hole, wherever on the pin it was
  const at = allPins(doc, cat).find(p => p.id === lug);
  finishJumper(lugFrom, at ? [at.x, at.y] : holeAt(s, ev));
  return true;
}
function finishJumper(id, hole) {
  lugFrom = null;
  from = null;
  const { doc: next, error } = jumperTo(doc, cat, id, ...hole);
  if (error) toast(error, true);
  else commit(next);
  render();
}
