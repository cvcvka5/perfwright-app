// The Part panel: what the chosen part is, what it does in this circuit, and its pins.

const CHECKED = [
  [/^agrees/, 'Agrees with the KiCad library'],
  [/^official/, 'Agrees with the pinout of its maker'],
  [/^cross/, 'Agrees with the original catalogue'],
  [/^imported/, 'Imported from the original'],
  [/^(invariants|package)/, 'Package rules only'],
  [/^varies/, 'Pin order varies by seller'],
];
function catalogueSummary() {
  const count = test => CATALOG.parts.filter(part => test.test(part.verified)).length;
  const rows = CHECKED.map(
    ([test, text]) => `<div class="pinrow"><span>${text}</span><small>${count(test)}</small></div>`,
  );
  return `${note('info', 'Pick a part on the left, or click one on the board.')}
    <h4>${ic('shield-check')}How the catalogue was checked</h4>${rows.join('')}`;
}
function checkedBadge({ verified }) {
  const good = /^(agrees|official|cross|imported$)/.test(verified);
  const text = /^(invariants|package)/.test(verified) ? 'basic checks only' : verified.replace(/-/g, ' ');
  return `<span class="badge ${good ? 'good' : ''}">${ic(good ? 'badge-check' : 'circle-help')}${text}</span>`;
}
function partStory(ref) {
  const why = explain(doc, cat, ref),
    good = benchVolts(),
    now = good && working(doc, cat, ref, good);
  let facts = '';
  if (now?.moving) facts = 'The voltage across it keeps changing. Simulate shows how.';
  else if (now) {
    facts = `${Math.abs(now.volts).toFixed(2)} V across it`;
    if (now.amps !== null)
      facts += `, ${sayAmps(Math.abs(now.amps))}, ${(now.watts * 1000).toFixed(now.watts < 0.01 ? 1 : 0)} mW`;
    facts += '.';
  }
  const text = [why, facts].filter(Boolean).join(' ');
  return text && note('info', `<b>In this circuit</b>${esc(text)}`);
}
// what only makes sense for a part that is on the board
function placedPart(def, part) {
  const servo = def.id === 'servo-sg90';
  const hint = servo ? '544-2400' : def.cat === 'led' ? 'red, green, blue' : '330, 4.7k, 100u 16V';
  const bands = isResistor(def.id) && bandNames(part.value);
  return `${partStory(part.ref)}
    <div class="row">${partActions(part.ref)
      .filter(([act]) => act !== 'info')
      .map(([act, icon, text]) => `<button data-act="${act}">${ic(icon)}${text}</button>`)
      .join('')}</div>
    ${otherView(part.ref)}
    <label class="field">${servo ? 'Pulse for 0 and 180 degrees, in µs' : 'Value'}<input data-v="${part.ref}" value="${esc(part.value || '')}" placeholder="${hint}"></label>
    ${servo ? '<p class="muted">Type your servo\'s calibration, such as 600-2212, so that the angle shown matches your program.</p>' : ''}
    ${bands ? `<p class="muted">Colour bands: ${bands}, then tolerance</p>` : ''}`;
}
function partFacts({ fp, g }) {
  const mm = holes => (holes * pitchNow()).toFixed(1);
  const fact = (label, value) => `<div><small>${label}</small><b>${value}</b></div>`;
  return `<div class="facts">${fact('Package', fp.length > 12 ? 'module' : fp)}
    ${fact('Body, mm', `${mm(g.body.w)} × ${mm(g.body.h)}`)}${fact('Height, mm', g.h)}</div>`;
}
const PART_WARNING = {
  'varies-by-seller': 'Sellers put the pins in different orders. Compare with the print on your board.',
  'imported-approx-footprint': 'Hole positions for this package are approximate.',
};

async function copyPinout(def) {
  try {
    await navigator.clipboard.writeText(def.pins.map(p => `${p.n}\t${p.name}`).join('\n'));
    toast('Pinout copied.');
  } catch {
    toast('The clipboard is not available here.', true);
  }
}
addPanel('part', {
  title: 'Part',
  icon: 'microchip',
  html() {
    if (picked().length > 1 && !armed) return groupPanel();
    const onBoard = selected && doc.parts.find(p => p.ref === selected);
    const def = cat.get(armed || onBoard?.id || panelFor);
    if (!def) return catalogueSummary();
    const part = onBoard?.id === def.id ? onBoard : null;
    const kind = def.desc === 'from the original catalogue' ? groupOf(def).t : def.desc;
    const ownButtons = `<div class="row"><button data-own-edit="${def.id}">${ic('pencil')}Edit</button>
      <button data-own-del="${def.id}">${ic('trash-2')}Delete</button></div>`;
    return `<div class="hero">${thumb(def, 320, 190, part?.value)}</div>
      <h3>${part ? part.ref + ' · ' : ''}${esc(def.name)}</h3><p class="muted">${esc(kind)}</p>${checkedBadge(def)}${isSimulated(cat, def.id) ? '' : `<span class="badge">${ic('circle-help')}not simulated</span>`}
      ${part ? placedPart(def, part) : ''}${part?.onCase ? leadFields(part) : ''}${partFacts(part ? { ...def, g: { ...def.g, h: partDef(part, cat).g.h } } : def)}${drawerField(def.id, part)}
      ${part ? '' : `<div class="row"><button data-off="${def.id}">${ic('box')}Add off the board, with wires</button></div>`}
      ${trustFacts(def)}
      ${PART_WARNING[def.verified] ? note('warning', PART_WARNING[def.verified]) : ''}${def.cat === 'own' ? ownButtons : ''}
      <h4>${ic('list')}Pinout</h4>${pinout(def)}${canReorder(def) ? myPinsButton(def) : ''}
      <div class="row"><button data-pincopy="${def.id}">${ic('copy')}Copy pinout</button></div>
      <p class="fine">Pins are numbered by position on the package, which can differ from the maker's numbering.</p>`;
  },
  click(e) {
    if (groupPanelClick(e)) return true;
    if (trustClick(e)) return true;
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act) {
      partAction(act, selected);
      return true;
    }
    const off = e.target.closest('[data-off]');
    if (off) return placeOff(off.dataset.off);
    const edit = e.target.closest('[data-own-edit]'),
      remove = e.target.closest('[data-own-del]');
    const copy = e.target.closest('[data-pincopy]');
    if (copy) copyPinout(cat.get(copy.dataset.pincopy));
    const pins = e.target.closest('[data-mypins]');
    if (pins) editPins(pins.dataset.mypins);
    if (edit) editOwn(edit.dataset.ownEdit);
    if (remove) removeOwn(remove.dataset.ownDel);
    return !!(edit || remove || pins || copy);
  },
  change(e) {
    if (drawerChange(e) || leadChange(e)) return;
    if (e.target.id === 'groupvalue') {
      const next = clone(doc),
        value = cleanText(e.target.value);
      for (const p of next.parts) if (picked().includes(p.ref)) p.value = value;
      return commit(next);
    }
    const ref = e.target.dataset.v;
    if (!ref) return;
    const next = clone(doc);
    next.parts.find(p => p.ref === ref).value = cleanText(e.target.value);
    commit(next);
  },
});
