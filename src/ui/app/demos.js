// Demo boards, the gallery, and building a circuit from a sentence.

function genText(t) {
  const g = plainly(() => withBoard(t, cat) || generate(t, cat));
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
        `Placed and routed: ${d.board.bread ? '' : strip ? rt.stats.cuts + ' track cuts, ' : rt.stats.bridges + ' bridges, '}${rt.stats.wires} jumpers.`,
      ),
  );
}
$('genbtn').onclick = () => genText($('gen').value);
$('gen').onkeydown = e => {
  if (e.key === 'Enter') genText($('gen').value);
};
const DEMOS = [
  ['555 blinker 2 Hz', '555 LED blinker', 'timer'],
  ['LED from 5 V 10 mA', 'LED with resistor', 'lightbulb'],
  ['5 V regulator', '5 V regulator', 'battery-charging'],
  ['divider 9 to 3.3', 'Voltage divider', 'split'],
  ['low pass 1 kHz', 'RC low-pass', 'audio-waveform'],
  ['__nano', 'Nano + shift register', 'microchip'],
  ['__pico', 'Pico + I2C sensor', 'radar'],
  ['BME280 with ESP32-S3', 'ESP32-S3 + BME280', 'thermometer'],
  ['LED with XIAO ESP32-C3', 'XIAO ESP32-C3 blink', 'lightbulb'],
];
let previews = null;
function buildDemo(v) {
  if (!v.startsWith('__')) {
    const made = withBoard(v, cat),
      g = made || generate(v, cat),
      d = withRoutes(g.doc, route(g.doc, cat).routes);
    // a board from the sentence comes with the program that tests its wiring
    if (made) d.sketch = exportPython(d, cat).text;
    return d;
  }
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
    .replace('id="pad"', 'id="pad-pv"')
    .replace('url(#pad)', 'url(#pad-pv)');
};
function showGallery() {
  previews ||= plainly(() => DEMOS.map(([v]) => preview(buildDemo(v))));
  const recent = projectList(store)
    .filter(p => p.id !== store.current && p.doc.parts.length)
    .slice(0, 4);
  $('gallery').innerHTML =
    `<button class="sq x" data-x aria-label="Close">${ic('x')}</button>${recent.length ? `<h2>Pick up where you left off</h2><div class="recent">${recent.map(p => `<button data-proj="${p.id}">${ic('circuit-board')}<span>${esc(p.name)}<small>${p.doc.parts.length} parts</small></span></button>`).join('')}</div>` : ''}<h2>Start from a working circuit</h2><p>Each one opens placed and routed. Or drag a part from the left onto the board: it comes powered and wired.</p><div class="demos">${DEMOS.map(([v, t, i], n) => `<button data-demo="${v}"><span class="pv">${previews[n]}</span><span class="cap">${ic(i)}${t}</span></button>`).join('')}</div>`;
  $('gallery').hidden = false;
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
// the same drawing as the SVG export, at twice the size for sharing
