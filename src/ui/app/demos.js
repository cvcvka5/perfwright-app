// Demo boards, the gallery, and building a circuit from a sentence.

function integrate(t, warning = '') {
  // the open board is kept even when it is empty, since its kind and size were chosen; it grows only if it has to
  const made = plainly(() => addParts(doc, t, cat));
  if (!made.ok)
    return showResult('wand-sparkles', 'Added to your design', note('error', 'No free space for these parts.'));
  $('gallery').hidden = true; // on an empty board it would cover what was just added
  commit(made.doc);
  showResult(
    'wand-sparkles',
    'Added to your design',
    warning +
      (made.capped ? note('warning', CAPPED) : '') +
      made.added.map(a => note('ok', esc(a))).join('') +
      (made.failed.length ? note('warning', `No room for: ${esc(made.failed.join(', '))}`) : '') +
      note('info', 'Undo takes it all back. Code you have written was not changed.'),
  );
}
// parts added to a design are wired to what is there, so a supply named in the sentence is pointed out
function askedSupply(t) {
  const v = +/\b(?:from|on)\s*(\d+(?:\.\d+)?)\s*v\b/i.exec(t)?.[1];
  return v && v !== 5 && v !== 3.3
    ? note('warning', `You asked for ${v} V. Check which supply the new parts are wired to.`)
    : '';
}
function genText(t) {
  if (!t.trim()) return;
  // Parts named on their own join the design that is open, and so do two or more on an empty board. A circuit asked for
  // by what it does still comes as a design of its own.
  const wanted = mentions(t),
    circuit = circuitAsked(t);
  // one part "with" a board, named in full, is a design of its own, unless the sentence says to add it
  const own = !/^\s*(add|also|plus|and)\b/i.test(t) && wanted.parts.length < 2 && plainly(() => withBoard(t, cat));
  if (!circuit && !own && wanted.parts.length && (doc.parts.length || wanted.parts.length > 1)) {
    // "LED from 0 V" says what supply it wants, so it is refused here too and not wired to another
    const no = /\b(from|on)\s*-?\d|\d\s*ma\b/i.test(t) && plainly(() => generate(t, cat));
    return no?.refused
      ? showResult('wand-sparkles', 'Text to circuit', note('error', esc(no.error)))
      : integrate(t, askedSupply(t));
  }
  const g = plainly(() => withBoard(t, cat) || generate(t, cat));
  // parts the board shortcut does not know by these words are placed like any others
  if (!g.ok && !g.refused && wanted.parts.length) return integrate(t);
  if (!g.ok) {
    showResult('wand-sparkles', 'Text to circuit', note('error', esc(g.error)));
    return;
  }
  let d = withMyPins(g.doc);
  useParts(cat, d);
  const strip = doc.board.strip;
  // a demo is laid out for the usual spacing
  if (d.board.cols <= 30 && !doc.board.bread)
    d.board = { ...doc.board, strip: undefined, mounts: undefined, pitch: undefined, border: undefined };
  const rt = route(d, cat);
  d = strip ? toStrip(d, true, cat, { autoPlace, route }).doc : withRoutes(d, rt.routes);
  // on a breadboard the circuit stays on one, unless a part cannot go there
  const plugged = doc.board.bread && toBread(d, cat);
  if (plugged?.doc) d = plugged.doc;
  if (strip || plugged?.doc) rt.stats = routeStats(d.routes);
  startDoc(d, g.kind);
  showResult(
    'wand-sparkles',
    esc(g.kind),
    g.notes.map(n => note('info', esc(n))).join('') +
      (plugged?.error ? note('warning', esc(plugged.error)) : '') +
      note(
        'ok',
        `Placed and routed: ${d.board.bread ? '' : strip ? plural(rt.stats.cuts, 'track cut') + ', ' : plural(rt.stats.bridges, 'bridge') + ', '}${plural(rt.stats.wires, 'jumper')}.`,
      ),
  );
}
new ResizeObserver(() => {
  $('gen').placeholder = $('gen').clientWidth < 225 ? 'Describe a circuit' : 'Describe it: "555 blinker 3 Hz"';
}).observe($('gen'));
// what can be typed, as suggestions under the box
$('genlist').append(
  ...[...RECIPES.map(r => r.say), ...PART_WORDS.map(([say]) => 'add ' + say)].map(value => new Option('', value)),
);
$('genbtn').onclick = () => genText($('gen').value);
$('gen').onkeydown = e => {
  if (e.key === 'Enter') genText($('gen').value);
};
let previews = new Map();
function buildDemo(v) {
  if (!v.startsWith('__')) return sentenceDemo(v, cat);
  if (v === '__serial' || v === '__wire') return twoBoards(v.slice(2), cat);
  let d = newDoc(v === '__nano' ? 44 : 50, 30);
  d.board.cols = v === '__nano' ? 44 : 50;
  if (v === '__nano') {
    d = addPart(d, cat, 'arduino-nano', 2, 2);
    d = addPart(d, cat, '74hc595', 12, 3);
    for (let i = 0; i < 4; i++) {
      d = addPart(d, cat, 'led-5mm', 20 + i * 3, 4);
      d = addPart(d, cat, 'res-quarter', 20 + i * 3, 9, 1, '330');
    }
    d = addPart(d, cat, 'cap-disc', 12, 12, 0, '100n');
    const nano = cat.get('arduino-nano'),
      n = nm => 'M1.' + nano.pins.find(p => p.name === nm).n,
      ic = cat.get('74hc595'),
      q = nm => 'U1.' + ic.pins.find(p => p.name === nm).n;
    d.nets = [
      { name: '5V', pins: [n('5V'), q('VCC'), q('nSRCLR'), 'C1.1'] },
      { name: 'GND', pins: [n('GND'), q('GND'), q('nOE'), 'C1.2', 'D1.2', 'D2.2', 'D3.2', 'D4.2'] },
      { name: 'DATA', pins: [n('D11'), q('SER')] },
      { name: 'CLK', pins: [n('D13'), q('SRCLK')] },
      { name: 'LATCH', pins: [n('D10'), q('RCLK')] },
    ];
    ['QA', 'QB', 'QC', 'QD'].forEach((qn, i) => {
      d.nets.push({ name: 'Q' + (i + 1), pins: [q(qn), 'R' + (i + 1) + '.1'] });
      d.nets.push({ name: 'L' + (i + 1), pins: ['R' + (i + 1) + '.2', 'D' + (i + 1) + '.1'] });
    });
  } else {
    d = addPart(d, cat, 'rpi-pico', 2, 2);
    d = addPart(d, cat, 'gy-bme280-3v3', 14, 4);
    d = addPart(d, cat, 'res-quarter', 24, 4, 0, '4.7k');
    d = addPart(d, cat, 'res-quarter', 24, 8, 0, '4.7k');
    d = addPart(d, cat, 'cap-disc', 24, 12, 0, '100n');
    const pico = cat.get('rpi-pico'),
      pn = nm => 'M1.' + pico.pins.find(p => p.name === nm).n,
      bm = cat.get('gy-bme280-3v3'),
      b = nm => 'M2.' + bm.pins.find(p => p.name === nm)?.n;
    const names = bm.pins.map(p => p.name);
    const vcc = names.find(x => /^(VCC|VIN|VDD|3V3)$/.test(x)),
      sda = names.find(x => /SDA/.test(x)),
      scl = names.find(x => /SCL/.test(x));
    d.nets = [
      { name: '3V3', pins: [pn('3V3'), b(vcc), 'R1.1', 'R2.1', 'C1.1'] },
      { name: 'GND', pins: [pn('GND'), b('GND'), 'C1.2'] },
      { name: 'SDA', pins: [pn('GP4'), b(sda), 'R1.2'] },
      { name: 'SCL', pins: [pn('GP5'), b(scl), 'R2.2'] },
    ];
  }
  d.nets = d.nets.map(n => ({ ...n, pins: n.pins.filter(p => !/undefined/.test(p)) }));
  const placed = autoPlace(d, cat, { seed: 11 });
  const rt = route(placed, cat);
  return withRoutes(placed, rt.routes);
}
// preview: the real board cropped to its parts
const preview = d => {
  const r = d.parts.map(p => bodyRect(p, cat));
  const x0 = Math.min(...r.map(q => q.x0)) - 0.6,
    y0 = Math.min(...r.map(q => q.y0)) - 0.6,
    x1 = Math.max(...r.map(q => q.x1)) + 1.6,
    y1 = Math.max(...r.map(q => q.y1)) + 1.6;
  return svg(d, cat, { cell: 18, labels: false })
    .replace(
      /viewBox="[^"]*" width="\d+" height="\d+"/,
      `viewBox="${x0 * 18} ${y0 * 18} ${(x1 - x0) * 18} ${(y1 - y0) * 18}"`,
    )
    .replace('id="pad"', `id="pad-pv${++previewCount}"`)
    .replace('url(#pad)', `url(#pad-pv${previewCount})`);
};
let previewCount = 0;
// a preview is routed only when its card is about to be seen, so that opening stays quick
const previewOf = v => {
  if (!previews.has(v))
    previews.set(
      v,
      plainly(() => preview(buildDemo(v))),
    );
  return previews.get(v);
};
const onView = new IntersectionObserver(
  entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      onView.unobserve(target);
      // after the frame, so that the card is on screen first
      setTimeout(() => (target.innerHTML = previewOf(target.closest('[data-demo]').dataset.demo)));
    }
  },
  { rootMargin: '150px' },
);
const demoCard = ([v, title, icon]) =>
  `<button data-demo="${v}"><span class="pv">${previews.get(v) || ''}</span><span class="cap">${ic(icon)}${title}</span></button>`;
function showGallery() {
  const recent = projectList(store)
    .filter(p => p.id !== store.current && p.doc.parts.length)
    .slice(0, 4);
  $('gallery').innerHTML =
    `<button class="sq x" data-x aria-label="Close">${ic('x')}</button>${recent.length ? `<h2>Pick up where you left off</h2><div class="recent">${recent.map(p => `<button data-proj="${p.id}">${ic('circuit-board')}<span>${esc(p.name)}<small>${plural(p.doc.parts.length, 'part')}</small></span></button>`).join('')}</div>` : ''}<h2>Start from a working circuit</h2><p>Each one opens placed and routed. Or drag a part from the library onto the board: it comes powered and wired.</p>${DEMO_GROUPS.map(([group, list]) => `<h4 class="grouph">${group}</h4><div class="demos">${list.map(demoCard).join('')}</div>`).join('')}`;
  $('gallery').hidden = false;
  $('gallery')
    .querySelectorAll('.pv:empty')
    .forEach(el => onView.observe(el));
}
$('demos').onclick = () => {
  if ($('gallery').hidden) {
    armed = null;
    showGallery();
    render();
  } else $('gallery').hidden = true;
};
const loadDemo = v => {
  tab = 'checks';
  startDoc(
    plainly(() => buildDemo(v)),
    DEMOS.find(x => x[0] === v)[1],
    true,
  );
};
$('gallery').onclick = e => {
  if (e.target.closest('[data-x]')) {
    $('gallery').hidden = true;
    return;
  }
  const b = e.target.closest('button');
  if (b?.dataset.demo) loadDemo(b.dataset.demo);
  if (b?.dataset.proj) openProject(b.dataset.proj);
};
$('clear').onclick = () => newProject();
// a phone's header has no room for these two, so they are in the More menu
$('newmore').onclick = () => $('clear').click();
$('impmore').onclick = () => $('imp').click();
// the same drawing as the SVG export, at twice the size for sharing
