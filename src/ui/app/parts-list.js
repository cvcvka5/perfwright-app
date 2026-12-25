// The list of parts on the left: groups, search and the preview under the pointer.

const GROUPS = [
  { k: 'all', t: 'All', icon: 'layout-grid', c: INK.a, cats: null },
  {
    k: 'logic',
    t: 'Logic',
    icon: 'binary',
    c: '#8fb4ff',
    cats: ['logic', 'ic', 'timer', 'memory', 'rtc', 'interface', 'adapter'],
  },
  { k: 'analog', t: 'Analog', icon: 'audio-waveform', c: '#c79bff', cats: ['analog', 'adc', 'opto'] },
  { k: 'mcu', t: 'MCU', icon: 'microchip', c: INK.ok, cats: ['mcu', 'board'] },
  { k: 'power', t: 'Power', icon: 'battery-charging', c: '#ff8a65', cats: ['power', 'regulator', 'protection'] },
  { k: 'trans', t: 'Transistor', s: 'BJT, FET', icon: 'triangle', c: '#67d3d9', cats: ['transistor', 'mosfet'] },
  { k: 'light', t: 'Diode, LED', s: 'Diode', icon: 'lightbulb', c: '#ff6b81', cats: ['diode', 'led'] },
  { k: 'passive', t: 'R, C, L', s: 'R C L', icon: 'audio-lines', c: '#e3b778', cats: ['passive'] },
  { k: 'sensor', t: 'Sensors', icon: 'radar', c: '#5ad1a8', cats: ['sensor'] },
  { k: 'display', t: 'Display', icon: 'monitor', c: INK.info, cats: ['display', 'display-driver'] },
  { k: 'module', t: 'Modules', icon: 'wifi', c: '#b6c65a', cats: ['module'] },
  { k: 'switch', t: 'Switches', icon: 'toggle-right', c: '#f29ad0', cats: ['switch'] },
  {
    k: 'act',
    t: 'Motion, sound',
    s: 'Motion',
    icon: 'volume-2',
    c: '#ffa94d',
    cats: ['motor', 'sound', 'relay', 'driver'],
  },
  { k: 'conn', t: 'Connectors', s: 'Connect', icon: 'plug', c: '#a9b7c9', cats: ['connector'] },
  { k: 'own', t: 'Your parts', s: 'Yours', icon: 'puzzle', c: INK.a, cats: ['own'] },
];
const groupOf = p => GROUPS.find(g => g.cats?.includes(p.cat)) || GROUPS[0];
const ORDER = [
  'ne555',
  'atmega328p',
  'arduino-nano',
  'rpi-pico',
  'rpi-pico-2',
  'rpi-5',
  'res-quarter',
  'led-5mm',
  'cap-elec-16',
  'arduino-uno',
  '2n3904',
  '7805',
  '74hc595',
  'hc-sr04',
  'tact-6x6',
  'lm358',
  'hdr-1x4',
  'cap-disc',
  '1n4148',
];
const rank = p => {
  const i = ORDER.indexOf(p.id);
  return i < 0 ? 99 : i;
};
let limit = 60;
$('chips').innerHTML = GROUPS.map(
  g =>
    `<button data-c="${g.k}" class="${g.k === 'all' ? 'on' : ''}" style="--c:${g.c}" title="${g.t}" aria-pressed="${g.k === 'all'}">${ic(g.icon)}<span>${g.s || g.t}</span></button>`,
).join('');
const showChip = () =>
  [...$('chips').children].forEach(x => {
    x.classList.toggle('on', x.dataset.c === catFilter);
    x.setAttribute('aria-pressed', x.dataset.c === catFilter);
  });
$('chips').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  catFilter = b.dataset.c;
  doomedBlock = null;
  limit = 60;
  showChip();
  $('plist').scrollTop = 0;
  renderList();
};
$('q').oninput = () => {
  limit = 60;
  renderList();
};
// Enter takes the top match to the board; Escape empties the box
$('q').onkeydown = e => {
  if (e.key === 'Enter' && e.target.value.trim()) {
    const top = $('plist').querySelector('.part');
    if (top && top.dataset.id !== armed) top.click(); // a click on the armed part would drop it
  }
  if (e.key === 'Escape' && e.target.value) {
    e.preventDefault();
    e.target.value = '';
    e.target.oninput();
  }
};
function renderList() {
  const q = $('q').value.toLowerCase().trim(),
    g = GROUPS.find(x => x.k === catFilter),
    { list: found, value } = searchParts(CATALOG.parts, q);
  const hit = p =>
    p.name.toLowerCase().startsWith(q) || p.id.startsWith(q)
      ? 0
      : (p.id + ' ' + p.name).toLowerCase().includes(q)
        ? 1
        : 2;
  const list = found
    // parts you have measured are yours too
    .filter(p => !g.cats || g.cats.includes(p.cat) || (g.k === 'own' && mySizes[p.id]))
    // a search by value has its own order
    .sort((a, b) => (value ? 0 : q ? hit(a) - hit(b) : rank(a) - rank(b)));
  const makeButton = `<button class="more" data-make>${ic('puzzle')}Describe a part</button>`;
  $('plist').innerHTML =
    (catFilter === 'own' && !q ? blockList() : '') +
    `<div class="count"><span>${list.length} of ${CATALOG.parts.length} parts</span><button class="link" data-make title="Make a part or a sensor of your own">${ic('plus')}New part</button></div><div class="cards">` +
    list
      .slice(0, limit)
      .map(
        p =>
          `<button class="part ${armed === p.id ? 'sel' : ''}" data-id="${p.id}" aria-label="${esc(p.name)}, ${p.pins.length} pins"><span class="art">${thumb(cat.get(p.id), 128, 68)}</span><span class="nm">${esc(p.name)}${value ? ` · ${esc(value)}` : ''}</span><span class="sub"><span>${esc(p.desc === 'from the original catalogue' ? p.cat : p.desc)}</span><span>${p.pins.length}p</span></span></button>`,
      )
      .join('') +
    '</div>' +
    (list.length > limit
      ? `<button class="more" data-more>${ic('chevrons-down')}Show more (${list.length - limit})</button>`
      : '') +
    (list.length
      ? ''
      : note(
          'info',
          catFilter === 'own' && !q
            ? 'Parts you describe yourself appear here.'
            : 'No part matches. Try fewer words, pick another group, or describe the part yourself.',
        )) +
    (!list.length || catFilter === 'own' ? makeButton : '');
}
$('plist').onclick = e => {
  if (blockClick(e)) return;
  if (e.target.closest('[data-make]')) return editOwn(null, $('q').value.trim());
  if (e.target.closest('[data-more]')) {
    limit += 90;
    const t = $('plist').scrollTop;
    renderList();
    $('plist').scrollTop = t;
    return;
  }
  if (e.target.closest('.part')) leaveModes();
  const el = e.target.closest('.part');
  if (!el) return;
  armed = armed === el.dataset.id ? null : el.dataset.id;
  armedRot = 0;
  document.activeElement?.blur(); // the keys are for the part now, not for a search box
  armedValue = searchParts(CATALOG.parts, $('q').value).value;
  pinA = null;
  $('peek').hidden = true;
  $('gallery').hidden = true;
  if (armed) {
    tab = 'part';
    panelFor = armed;
    showSheet(''); // on a small screen the board needs the room now
  }
  const t = $('plist').scrollTop;
  tool = 'select';
  from = null;
  renderList();
  $('plist').scrollTop = t;
  render();
};
$('plist').onmouseover = e => {
  const el = e.target.closest('.part');
  const k = $('peek');
  if (!el) {
    k.hidden = true;
    return;
  }
  const p = cat.get(el.dataset.id);
  k.innerHTML = `<div class="hero">${thumb(p, 254, 150)}</div><h3>${esc(p.name)}</h3><div style="color:var(--m);margin-bottom:6px">${esc(p.desc === 'from the original catalogue' ? groupOf(p).t : p.desc)}</div>${pinout(p, true)}`;
  k.hidden = false;
  const r = el.getBoundingClientRect();
  k.style.top = Math.max(62, Math.min(r.top - 40, innerHeight - k.offsetHeight - 8)) + 'px';
  // beside the library, whichever side it is on and however wide
  const bar = $('left').getBoundingClientRect();
  k.style.left = (pref('swap') ? bar.left - k.offsetWidth - 8 : bar.right + 8) + 'px';
};
$('plist').onmouseleave = () => {
  $('peek').hidden = true;
};
let panelFor = null;
