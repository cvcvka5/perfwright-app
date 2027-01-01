// The schematic on a phone: one part at a time with a small map, the whole sheet, or the pins as text.

const phoneSheet = { at: 0, whole: false, list: false, shown: '' };

function pinText() {
  const nets = netMap(doc);
  return doc.parts
    .map(part => {
      const def = cat.get(part.id);
      const rows = def.pins
        .map(
          p =>
            `<div class="pinrow"><span>${esc(String(p.n))} ${esc(p.name || '')}</span><small>${esc(nets.get(`${part.ref}.${p.n}`) || 'not connected')}</small></div>`,
        )
        .join('');
      return `<h4>${esc(part.ref)} ${esc(part.value || '')} · ${esc(def.name)}</h4>${rows}`;
    })
    .join('');
}
// brings one symbol to the middle, large enough to read
function focusSymbol(ref) {
  const stage = $('stage'),
    svg = stage.querySelector('svg'),
    symbol = svg.querySelector(`[data-ref="${CSS.escape(ref)}"]`);
  if (!symbol) return;
  const { width, height } = svg.viewBox.baseVal,
    frame = stage.getBoundingClientRect(),
    // the stepper lies over the top and the tools over the bottom: the symbol goes between them
    top = $('sheetphone').getBoundingClientRect().bottom,
    bottom = $('sheettools').hidden ? frame.bottom : $('sheettools').getBoundingClientRect().top,
    size = symbol.getBBox();
  sheetScale = Math.max(1, Math.min(2, (stage.clientWidth * 0.45) / size.width, (bottom - top - 8) / size.height));
  svg.setAttribute('width', width * sheetScale);
  svg.setAttribute('height', height * sheetScale);
  const at = symbol.getBoundingClientRect();
  stage.scrollLeft += at.x + at.width / 2 - (frame.x + frame.width / 2);
  stage.scrollTop += at.y + at.height / 2 - (top + bottom) / 2;
}
function drawMap(ref) {
  const map = $('stage').querySelector('svg').cloneNode(true);
  map.removeAttribute('tabindex');
  map.setAttribute('width', 110);
  map.removeAttribute('height');
  map.setAttribute('aria-hidden', 'true');
  const symbol = map.querySelector(`[data-ref="${CSS.escape(ref)}"]`);
  $('sheetmini').replaceChildren(map);
  if (!symbol) return;
  const box = symbol.getBBox(),
    frame = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  for (const [key, value] of Object.entries({ x: box.x, y: box.y, width: box.width, height: box.height }))
    frame.setAttribute(key, value);
  frame.setAttribute('class', 'here');
  symbol.append(frame);
}
function drawSheetPhone() {
  const on = view === 'schematic' && doc.parts.length > 0 && matchMedia('(max-width: 600px)').matches;
  $('sheetphone').hidden = !on;
  $('pinlist').hidden = !on || !phoneSheet.list;
  $('sheetmini').hidden = !on || phoneSheet.list || phoneSheet.whole;
  if (!on) {
    phoneSheet.shown = '';
    return;
  }
  phoneSheet.at = (phoneSheet.at + doc.parts.length) % doc.parts.length;
  const { ref } = doc.parts[phoneSheet.at];
  $('sheetref').textContent = `${ref} · ${phoneSheet.at + 1} of ${doc.parts.length}`;
  $('sheetwhole').setAttribute('aria-pressed', phoneSheet.whole);
  $('sheetlist').setAttribute('aria-pressed', phoneSheet.list);
  if (phoneSheet.list) $('pinlist').innerHTML = pinText();
  if (phoneSheet.list) return;
  const want = phoneSheet.whole ? 'whole' : ref;
  if (phoneSheet.shown !== want) {
    phoneSheet.shown = want;
    if (phoneSheet.whole) sheetZoom('fit');
    else focusSymbol(ref);
  }
  if (!phoneSheet.whole) drawMap(ref);
}
$('sheetphone').onclick = e => {
  const act = e.target.closest('button')?.dataset.sheetphone;
  if (!act) return;
  if (act === 'whole') phoneSheet.whole = !phoneSheet.whole;
  else if (act === 'list') phoneSheet.list = !phoneSheet.list;
  else {
    phoneSheet.at += +act;
    phoneSheet.whole = phoneSheet.list = false;
  }
  drawSheetPhone();
};
