// Quick help on the board itself: double-click a part to type its value, and a hint by the pointer while wiring.

let valueFor = null; // the ref of the part whose value is being typed

const closeValue = () => {
  valueFor = null;
  $('valueedit').hidden = true;
};
// parts whose value means something on the board: resistors, capacitors, coils, diodes and LEDs
const takesValue = part => ['passive', 'led', 'diode'].includes(cat.get(part?.id)?.cat);
$('stage').addEventListener('dblclick', ev => {
  if (view === 'schematic' || tool !== 'select' || armed || modeOn()) return;
  // the two clicks before this one have selected the part
  const part = doc.parts.find(p => p.ref === selected);
  if (!takesValue(part)) return;
  valueFor = part.ref;
  const form = $('valueedit'),
    area = form.parentElement.getBoundingClientRect(),
    input = form.elements.value;
  form.hidden = false;
  input.value = part.value || '';
  input.setAttribute('aria-label', `Value of ${part.ref}`);
  form.style.left = Math.max(8, Math.min(area.width - form.offsetWidth - 8, ev.clientX - area.left)) + 'px';
  form.style.top = Math.max(8, Math.min(area.height - form.offsetHeight - 8, ev.clientY - area.top + 12)) + 'px';
  input.focus();
  input.select();
});
$('valueedit').onsubmit = e => {
  e.preventDefault();
  const next = clone(doc),
    part = next.parts.find(p => p.ref === valueFor),
    value = cleanText(e.target.elements.value.value);
  closeValue();
  if (part && value !== (part.value || '')) {
    part.value = value;
    commit(next);
    render();
  }
};
$('valueedit').onkeydown = e => {
  e.stopPropagation(); // typing a value must not pick tools
  if (e.key === 'Escape') closeValue();
};
// a press on the tick must not take the focus away first, which would close the box
$('valueedit').querySelector('button').onmousedown = e => e.preventDefault();
$('valueedit').addEventListener('focusout', e => {
  if (!$('valueedit').contains(e.relatedTarget)) closeValue();
});

// "now the other pin", next to the pointer, from the first click until the second or Esc
$('stagewrap').addEventListener('pointermove', e => {
  const hint = $('wirehint'),
    waiting = (pinA || from) && e.pointerType !== 'touch';
  hint.hidden = !waiting;
  if (!waiting) return;
  const area = $('stagewrap').getBoundingClientRect();
  hint.textContent = pinA ? `${pinA}: now click another pin. Esc cancels` : 'Click the other end. Esc cancels';
  hint.style.left = Math.min(area.width - hint.offsetWidth - 8, e.clientX - area.left + 16) + 'px';
  hint.style.top = Math.min(area.height - hint.offsetHeight - 8, e.clientY - area.top + 18) + 'px';
});
addEventListener('keydown', e => {
  if (e.key === 'Escape') $('wirehint').hidden = true;
});
