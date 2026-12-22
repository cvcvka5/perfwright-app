// The pins over time while code runs: one line each, with the bytes of I2C, SPI and serial written under them.

const SIGNAL_SPANS = [
    [0.0002, '0.2 ms'],
    [0.001, '1 ms'],
    [0.005, '5 ms'],
    [0.02, '20 ms'],
    [0.1, '100 ms'],
    [0.5, '500 ms'],
    [2, '2 s'],
    [10, '10 s'],
  ],
  SIGNAL_LEFT = 78, // room for the names
  SIGNAL_TOP = 6,
  TRACE = 14, // height of a trace, and of the bytes under it
  BYTES = 15,
  GAP = 9;
let signals = null, // what was recorded since the program started
  signalsOpen = false,
  signalSpan = 0.1, // seconds across the screen
  signalEnd = null, // the time at the right edge, or null to follow the program
  signalAt = null, // where the mouse points: { x, y } on the canvas
  signalDrag = null,
  talksShown = '';
function resetSignals() {
  signalEnd = null;
  talksShown = '';
  signals = null;
  if (!nano) return;
  const { mcu } = simNet,
    netOf = netMap(doc),
    lines = mcu.pins
      .filter(({ used }) => used)
      .map(({ name, node }) => ({
        name,
        node,
        net: netOf.get(`${mcu.ref}.${mcu.def.pins.find(pin => pin.name === name).n}`),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  signals = new Signals(lines, spiWires(doc, cat, mcu), mcu.board);
  nano.heard = talk => signals.hear(talk);
}
// Called after every step of the simulator while a program runs
const signalSample = volts => signals?.sample(simx.sim_time(), volts, volts[simNet.mcu.gnd], nano.cycles);

const speaking = line => signals.talks.some(({ lines }) => lines.includes(line.name));
// the lines worth a row, with the place of each
function signalRows() {
  let y = SIGNAL_TOP;
  return signals.lines
    .filter(line => line.edges.length || line.spoken)
    .map(line => {
      const row = { line, y, bytes: speaking(line) };
      y += TRACE + GAP + (row.bytes ? BYTES : 0);
      return row;
    });
}
function drawSignals() {
  const canvas = $('signals');
  if (!canvas || !signals) return;
  const rows = signalRows(),
    last = rows.at(-1),
    h = last ? last.y + TRACE + (last.bytes ? BYTES : 0) + 20 : 0;
  canvas.hidden = !rows.length;
  if (canvas.style.height !== h + 'px') canvas.style.height = h + 'px';
  const w = canvas.clientWidth,
    scale = devicePixelRatio || 1,
    end = signalEnd ?? signals.now,
    start = end - signalSpan,
    X = time => SIGNAL_LEFT + ((time - start) / signalSpan) * (w - SIGNAL_LEFT);
  const quiet = signals.lines.filter(line => !rows.some(row => row.line === line)).map(({ name }) => name);
  $('signalsquiet').textContent = rows.length
    ? quiet.length
      ? `No change yet on ${quiet.join(', ')}.`
      : ''
    : 'No pin has changed yet.';
  $('signalsfollow').hidden = signalEnd === null;
  listTalks();
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
  }
  const g = canvas.getContext('2d');
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = "10px 'Plex Mono', monospace";
  g.textBaseline = 'middle';
  const step = niceStep(signalSpan, Math.max(2, (w - SIGNAL_LEFT) / 70));
  g.strokeStyle = '#2b3542';
  g.fillStyle = '#9aa9bc';
  g.textAlign = 'center';
  // times count back from the right edge while the program is followed, and from its start when the view stands still
  const zero = signalEnd === null ? end : 0;
  for (let k = Math.ceil((start - zero) / step); k * step + zero <= end; k++) {
    const x = X(k * step + zero);
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, h - 16);
    g.stroke();
    if (x > SIGNAL_LEFT + 14 && x < w - 20) g.fillText(sayMoment(k * step, step), x, h - 7);
  }
  g.save();
  g.beginPath();
  g.rect(SIGNAL_LEFT, 0, w - SIGNAL_LEFT, h);
  g.clip();
  for (const { line, y } of rows) drawTrace(g, line, y, { X, start, end, w });
  for (const talk of signals.talks) {
    if (talk.to < start || talk.from > end) continue;
    for (const { line, from, to, text, wrong } of bytesOf(talk)) {
      const row = rows.find(row => row.line.name === line);
      if (!row || to < start || from > end) continue;
      const x = X(from),
        size = Math.max(1, X(to) - x - 1),
        top = row.y + TRACE + 2;
      g.fillStyle = wrong ? '#7a2b2b' : '#24425f';
      g.fillRect(x, top, size, BYTES - 2);
      g.fillStyle = '#e9eef3';
      if (g.measureText(text).width < size - 2) g.fillText(text, x + size / 2, top + BYTES / 2 - 0.5);
    }
  }
  if (signalAt) {
    g.strokeStyle = '#e9eef3';
    g.beginPath();
    g.moveTo(signalAt.x, 0);
    g.lineTo(signalAt.x, h - 16);
    g.stroke();
  }
  g.restore();
  g.textAlign = 'left';
  for (const { line, y } of rows) {
    g.fillStyle = '#e9eef3';
    g.fillText(line.name, 2, y + TRACE / 2);
    const at = 2 + g.measureText(line.name + ' ').width;
    g.fillStyle = '#9aa9bc';
    let net = line.net && line.net !== line.name ? line.net : '';
    while (net && at + g.measureText(net).width > SIGNAL_LEFT - 4) net = net.slice(0, -1);
    g.fillText(net, at, y + TRACE / 2);
  }
  readSignals(rows, start, w);
}
// One pixel at a time: a line where the level stays, a bar where it changes. So many changes cost no more than few.
function drawTrace(g, line, y, { X, start, end, w }) {
  const pixel = signalSpan / (w - SIGNAL_LEFT),
    from = Math.max(start, signals.since),
    stop = Math.min(end, signals.now),
    { edges, busy, level } = signals.changes(line, from, stop, pixel * 2.5),
    high = y,
    low = y + TRACE;
  g.strokeStyle = '#4cc38a';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(X(from), level ? high : low);
  let now = level,
    k = 0;
  while (k < edges.length) {
    const x = X(edges[k]);
    let next = k + 1;
    while (next < edges.length && X(edges[next]) - x < 1) next++;
    g.lineTo(x, now ? high : low);
    if (next - k > 1) {
      g.lineTo(x, now ? low : high);
      g.lineTo(x, now ? high : low);
    }
    now ^= (next - k) & 1;
    g.lineTo(x, now ? high : low);
    k = next;
  }
  g.lineTo(X(stop), now ? high : low);
  g.stroke();
  g.lineWidth = 1;
  g.fillStyle = '#4cc38a';
  for (const [a, b] of busy) g.fillRect(X(a), high, Math.max(1, X(b) - X(a)), TRACE);
}
// a time on the scale, with as many digits as the steps need
const sayMoment = (seconds, step) =>
  step < 0.1
    ? `${(seconds * 1000).toFixed(Math.max(0, Math.ceil(-Math.log10(step * 1000) - 1e-9)))} ms`
    : `${seconds.toFixed(step < 1 ? 1 : 0)} s`;
const sayLength = s => (s < 0.000999 ? `${+(s * 1e6).toPrecision(3)} µs` : saySpan(s));
// what is under the mouse, in words
function readSignals(rows, start, w) {
  const el = $('signalsread');
  const row = signalAt && rows.find(({ y, bytes }) => signalAt.y < y + TRACE + GAP / 2 + (bytes ? BYTES : 0));
  if (!row) {
    el.textContent = 'Point at a line to read it. Scroll to zoom, drag to go back in time.';
    return;
  }
  const time = start + ((signalAt.x - SIGNAL_LEFT) / (w - SIGNAL_LEFT)) * signalSpan,
    { name } = row.line,
    { level, from, to } = signals.pulse(row.line, time, Math.max(0.05, 2 * signalSpan)),
    talk = signals.talks.find(({ lines, from, to }) => lines.includes(name) && from <= time && to >= time);
  el.textContent =
    `${name} is ${level ? 'high' : 'low'}` +
    (from !== null && to !== null && to <= signals.now ? ` for ${sayLength(to - from)}` : '') +
    (talk ? `. ${nameTalk(talk)} ${sayTalk(talk)}` : '');
}
// the messages, newest first
function listTalks() {
  const list = $('talks'),
    { talks } = signals,
    key = `${talks.length} ${talks.at(-1)?.from}`;
  if (key === talksShown || list.matches(':hover, :focus-within')) return;
  if (list.childElementCount && performance.now() - list.drawn < 400) return;
  talksShown = key;
  list.drawn = performance.now();
  list.innerHTML = talks
    .slice(-60)
    .reverse()
    .map(
      talk =>
        `<button class="pinrow net" data-talk="${talk.from}"><small>${(talk.from * 1000).toFixed(1)} ms</small><span><b>${esc(nameTalk(talk))}</b> ${esc(sayTalk(talk))}</span></button>`,
    )
    .join('');
  list.hidden = !talks.length;
}
const signalsHtml = () =>
  !signals
    ? ''
    : `<h4><button class="link" data-signals="open" aria-expanded="${signalsOpen}">${ic('audio-waveform')}Pins over time ${ic(signalsOpen ? 'chevron-down' : 'chevron-right')}</button></h4>` +
      (!signalsOpen
        ? '<p class="fine">Every pin under the other, with the bytes sent over I2C, SPI and serial.</p>'
        : `<canvas id="signals" aria-label="Pins over time"></canvas><p class="fine" id="signalsread"></p><div id="talks" hidden></div>
    <label class="knob">Time across<select data-signal-span>${SIGNAL_SPANS.map(([s, text]) => `<option value="${s}" ${s === signalSpan ? 'selected' : ''}>${text}</option>`).join('')}<option value="" hidden ${SIGNAL_SPANS.some(([s]) => s === signalSpan) ? '' : 'selected'}>Zoomed</option></select></label>
    <div class="row"><button data-signals="follow" id="signalsfollow" hidden>${ic('play')}Back to now</button><button data-signals="save" title="For PulseView, GTKWave and other programs that read VCD files">${ic('download')}Save as VCD</button></div>
    <p class="fine" id="signalsquiet"></p>${code?.program && simNet.mcu.i2c.length ? '<p class="fine">I2C of a compiled .hex file is not shown here. Paste the sketch into the editor to see it.</p>' : ''}`);
const showSignalSpan = () => {
  const select = $('panel').querySelector('[data-signal-span]');
  if (select) select.value = SIGNAL_SPANS.some(([s]) => s === signalSpan) ? signalSpan : '';
};
function signalsClick(e) {
  const { signals: action, talk: from } = e.target.closest('[data-signals], [data-talk]')?.dataset || {};
  if (from !== undefined) {
    const talk = signals.talks.find(talk => String(talk.from) === from);
    if (!talk) return true;
    signalSpan = (talk.to - talk.from) * 1.25;
    signalEnd = talk.to + signalSpan * 0.1;
    showSignalSpan();
    drawSignals();
  } else if (action === 'open') {
    signalsOpen = !signalsOpen;
    render();
  } else if (action === 'follow') {
    signalEnd = null;
    signalSpan = 0.1;
    showSignalSpan();
    drawSignals();
  } else if (action === 'save') saveNow({ name: fileName() + '.vcd', text: signals.vcd() });
  else return false;
  return true;
}
// moves the view, but not before the start of the recording or into the future
function signalTo(end) {
  signalEnd = Math.max(signals.since + signalSpan / 2, Math.min(signals.now + signalSpan / 2, end));
  drawSignals();
}
$('panel').addEventListener('change', e => {
  if (!e.target.hasAttribute('data-signal-span')) return;
  const middle = signalEnd - signalSpan / 2;
  signalSpan = +e.target.value;
  if (signalEnd !== null) signalTo(middle + signalSpan / 2);
  drawSignals();
});
$('panel').addEventListener(
  'wheel',
  e => {
    if (e.target.id !== 'signals') return;
    e.preventDefault();
    const { width, left } = e.target.getBoundingClientRect(),
      share = Math.max(0, Math.min(1, (e.clientX - left - SIGNAL_LEFT) / (width - SIGNAL_LEFT))),
      end = signalEnd ?? signals.now,
      time = end - (1 - share) * signalSpan;
    signalSpan = Math.max(2e-6, Math.min(20, signalSpan * 1.25 ** Math.sign(e.deltaY)));
    showSignalSpan();
    signalTo(time + (1 - share) * signalSpan);
  },
  { passive: false },
);
$('panel').addEventListener('pointerdown', e => {
  if (e.target.id !== 'signals') return;
  e.target.setPointerCapture(e.pointerId);
  signalDrag = { x: e.clientX, end: signalEnd ?? signals.now };
});
$('panel').addEventListener('pointerup', () => (signalDrag = null));
$('panel').addEventListener('pointercancel', () => (signalDrag = null));
$('panel').addEventListener('pointermove', e => {
  const before = signalAt;
  signalAt = null;
  if (e.target.id === 'signals') {
    const { left, top, width } = e.target.getBoundingClientRect(),
      x = e.clientX - left;
    if (x > SIGNAL_LEFT) signalAt = { x, y: e.clientY - top };
    if (signalDrag && e.clientX !== signalDrag.x)
      signalTo(signalDrag.end - ((e.clientX - signalDrag.x) / (width - SIGNAL_LEFT)) * signalSpan);
  }
  if (signalAt !== before && !simOn) drawSignals();
});
$('panel').addEventListener('pointerleave', () => (signalAt = null));
