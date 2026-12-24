// The scope of the simulator: up to four nets, pins or parts over time, with their readings.

const SCOPE_MOST = 4,
  SCOPE_POINTS = 800, // samples across the screen
  SCOPE_SPANS = [
    [0.02, '20 ms'],
    [0.1, '100 ms'],
    [0.5, '500 ms'],
    [2, '2 s'],
    [10, '10 s'],
  ];
let scopeNets = [],
  scopeSpan = 2, // seconds across the screen
  scopeTimes = [],
  scopeCurves = [], // one list of volts per net
  scopeAmps = [], // one list of milliamps per net, empty where no current is known
  scopePorts = [], // where each one is measured
  scopeSeen = [], // per net: lowest and highest since the last sample, and when a swing was missed
  scopeAt = null, // where the mouse points, 0 to 1 across the chart
  scopeMarks = null, // the two ends of a measurement, 0 to 1 across the chart
  scopeEdge = '', // stop when the first net does this: 'rise', 'fall', or '' to keep running
  scopeReady = false, // whether the net was on the other side of the edge
  scopeCaught = null, // when it happened
  scopeFrom = null, // where a drag began
  scopeShown = [], // the curves on the screen
  scopeShownAmps = [];
function scopeClear() {
  scopeArm();
  scopeTimes = [];
  scopeCurves = scopeNets.map(() => []);
  scopeAmps = scopeNets.map(() => []);
  scopePorts = scopeNets.map(port);
  scopeSeen = scopeNets.map(() => ({ low: Infinity, high: -Infinity, missed: -Infinity }));
}
const port = key => probeOf(simNet, ref => cat.get(doc.parts.find(p => p.ref === ref)?.id), key);
const scopeLabel = i => scopePorts[i]?.label ?? scopeNets[i];
function scopeArm() {
  scopeReady = false;
  scopeCaught = null;
}
// Stops the circuit half a screen after the first net rises or falls through half of the highest voltage, so what it was
// waiting for stands in the middle
function scopeWatch(now, volts, all) {
  if (scopeCaught !== null) {
    if (!simOn || now < scopeCaught + scopeSpan / 2) return;
    simOn = false;
    setTimeout(render);
    return;
  }
  const half = Math.max(...all) / 2,
    over = scopeEdge === 'rise' ? volts - half : half - volts;
  if (over < -0.1 * half) scopeReady = true;
  else if (scopeReady && over > 0.1 * half) scopeCaught = now;
}
// after a restart, or when the circuit changed
function scopeReset() {
  scopeNets = scopeNets.filter(port);
  if (!scopeNets.length) {
    const first = Object.keys(simNet.nodes).find(net => simNet.nodes[net] !== 0);
    if (first !== undefined) scopeNets = [first];
  }
  scopeClear();
}
function scopeToggle(net) {
  if (scopeNets.includes(net)) scopeNets = scopeNets.filter(other => other !== net);
  else scopeNets = [...scopeNets, net].slice(-SCOPE_MOST);
  scopeClear();
}
// a short screen needs finer steps than the simulator usually takes
const scopeStep = () => Math.min(DT, scopeSpan / 2000);
// Called after every step of the simulator. Between two samples it watches for swings the screen would miss.
function scopeSample(all) {
  if (!scopeNets.length) return;
  const now = simx.sim_time(),
    volts = scopePorts.map(({ a, b }) => all[a] - (b === null ? 0 : all[b]));
  scopeSeen.forEach((seen, i) => {
    seen.low = Math.min(seen.low, volts[i]);
    seen.high = Math.max(seen.high, volts[i]);
  });
  if (scopeEdge) scopeWatch(now, volts[0], all);
  if (now - (scopeTimes.at(-1) ?? -1) < scopeSpan / SCOPE_POINTS) return;
  scopeSeen.forEach((seen, i) => {
    const last = scopeCurves[i].at(-1) ?? volts[i];
    if (seen.high - Math.max(last, volts[i]) > MOVES || Math.min(last, volts[i]) - seen.low > MOVES) seen.missed = now;
    seen.low = seen.high = volts[i];
    scopeCurves[i].push(volts[i]);
    const { index } = scopePorts[i];
    if (index !== null) scopeAmps[i].push(simAmps()[index] * 1000);
  });
  scopeTimes.push(now);
  // twice the screen is kept, so a steady wave can be held still
  if (scopeTimes.length < 3 * SCOPE_POINTS) return;
  scopeTimes = scopeTimes.slice(-2 * SCOPE_POINTS);
  scopeCurves = scopeCurves.map(curve => curve.slice(-2 * SCOPE_POINTS));
  scopeAmps = scopeAmps.map(curve => curve.slice(-2 * SCOPE_POINTS));
}

const saySpan = s => (Math.abs(s) < 0.9995 ? `${+(s * 1000).toPrecision(3)} ms` : `${+s.toPrecision(3)} s`);
const sayHertz = hz => (hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${hz.toFixed(hz < 10 ? 2 : 1)} Hz`);
function scopeReading({ mean, min, max, period, duty }, tooFast) {
  if (tooFast) return 'Changes faster than this screen can show. Choose a shorter time.';
  if (max - min < 0.02) return `${mean.toFixed(2)} V`;
  const swing = `${min.toFixed(2)} to ${max.toFixed(2)} V, mean ${mean.toFixed(2)} V`;
  return period ? `${swing}<br>${sayHertz(1 / period)}, high ${(duty * 100).toFixed(0)} %` : swing;
}
function drawScope() {
  const canvas = $('scope'),
    now = scopeTimes.at(-1);
  if (!canvas || now === undefined || !scopeNets.length) return;
  // read only the last screen, so the start of the circuit is soon forgotten
  const recent = Math.max(
    0,
    scopeTimes.findIndex(time => time >= now - scopeSpan),
  );
  const read = scopeCurves.map(curve => measure(curve.slice(recent), scopeTimes.slice(recent)));
  const tooFast = i => scopeSeen[i].missed > now - scopeSpan;
  // A repeating wave ends at a rising edge, so it stands still.
  const { period, lastRise } = read[0],
    end = scopeCaught === null && period && !tooFast(0) && period < scopeSpan / 2 ? lastRise : now;
  const from = Math.max(
    0,
    scopeTimes.findIndex(time => time >= end - scopeSpan),
  );
  const onScreen = (curve, i) => {
    const points = [];
    for (let k = from; k < curve.length && scopeTimes[k] <= end; k++) points.push([scopeTimes[k] - end, curve[k]]);
    return { colour: CURVE_COLOURS[i], points };
  };
  const curves = scopeCurves.map(onScreen),
    currents = scopeAmps.map(onScreen);
  const cursor = scopeAt === null ? null : (scopeAt - 1) * scopeSpan;
  scopeShown = curves;
  scopeShownAmps = currents;
  const marks = scopeMarks?.map(share => (share - 1) * scopeSpan).sort((a, b) => a - b);
  const frame = { x0: -scopeSpan, x1: 0, sayX: saySpan, floor: 0, cursor, marks };
  drawChart(canvas, curves, frame);
  const flows = scopePorts.some(p => p.index !== null);
  $('scopeflow').hidden = !flows;
  if (flows) drawChart($('scopei'), currents, frame);
  const at = ({ points }, x = cursor) => points.find(point => point[0] >= x)?.[1];
  $('scopemarks').textContent = marks
    ? `Between the marks: ${sayLength(marks[1] - marks[0])} (${sayHertz(1 / (marks[1] - marks[0]))}). Click the chart to clear them.`
    : scopeCaught !== null && !simOn
      ? `${scopeLabel(0)} ${scopeEdge === 'rise' ? 'rises' : 'falls'} in the middle. Press Run to wait for the next one.`
      : 'Drag across the chart to measure between two points.';
  const reading = i => {
    if (cursor !== null && !marks) {
      const value = at(curves[i]);
      if (value !== undefined) return `${value.toFixed(2)} V at ${saySpan(cursor)}`;
    }
    const [a, b] = marks ? marks.map(x => at(curves[i], x)) : [];
    if (b === undefined || a === undefined) return scopeReading(read[i], tooFast(i));
    return `${a.toFixed(2)} to ${b.toFixed(2)} V, ${b < a ? '' : '+'}${(b - a).toFixed(2)} V`;
  };
  // current and power, averaged over what is on the screen
  const flow = i => {
    const through = currents[i].points;
    if (!through.length) return '';
    const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const power = through.map(([, mA], k) => mA * curves[i].points[k][1]);
    return `<br>${+mean(through.map(p => p[1])).toPrecision(3)} mA, ${+mean(power).toPrecision(3)} mW`;
  };
  $('scoperead').innerHTML = scopeNets
    .map(
      (_, i) =>
        `<div class="pinrow"><span><i style="background:${CURVE_COLOURS[i]}"></i>${esc(scopeLabel(i))}</span><small>${reading(i)}${flow(i)}</small></div>`,
    )
    .join('');
}
const scopeHtml = () => `<h4>${ic('activity')}Scope</h4>
  <p class="fine">Click a pin, a wire or a part on the board to plot it, and again to take it off.</p>
  <canvas id="scope" aria-label="Voltages over time"></canvas>
  <div id="scopeflow" hidden><p class="fine">Current, mA</p><canvas id="scopei" aria-label="Current over time"></canvas></div><div id="scoperead"></div><p class="fine" id="scopemarks"></p>
  <label class="knob">Time across<select data-scope-span>${SCOPE_SPANS.map(([s, text]) => `<option value="${s}" ${s === scopeSpan ? 'selected' : ''}>${text}</option>`).join('')}</select></label>
  <label class="knob">Stop<select data-scope-edge>${[
    ['', 'never'],
    ['rise', 'when the first net rises'],
    ['fall', 'when the first net falls'],
  ]
    .map(([edge, text]) => `<option value="${edge}" ${edge === scopeEdge ? 'selected' : ''}>${text}</option>`)
    .join('')}</select></label>
  <div class="row"><button data-scope="csv">${ic('download')}Save as CSV</button><button data-scope="png">${ic('image')}Save picture</button></div>`;
// what is on the screen as a table, from its left edge
function scopeCsv() {
  const cell = text => (/[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text),
    [{ points }] = scopeShown;
  const amps = scopeNets.map((_, i) => i).filter(i => scopePorts[i].index !== null);
  return [
    [
      'seconds',
      ...scopeNets.map((_, i) => cell(scopeLabel(i) + ' (V)')),
      ...amps.map(i => cell(scopeLabel(i) + ' (mA)')),
    ],
    ...points.map(([x], k) => [
      (x + scopeSpan).toFixed(7),
      ...scopeShown.map(curve => curve.points[k][1].toFixed(4)),
      ...amps.map(i => scopeShownAmps[i].points[k][1].toFixed(4)),
    ]),
  ]
    .map(row => row.join(','))
    .join('\n');
}
// the chart with the names and readings under it, on the background of the page
function scopePicture() {
  const chart = $('scope'),
    flowing = $('scopeflow').hidden ? null : $('scopei'),
    rows = [...$('scoperead').querySelectorAll('.pinrow')].map(row => [
      row.querySelector('span').textContent,
      row.querySelector('small').innerText.replace(/\n/g, ', '),
    ]),
    picture = document.createElement('canvas'),
    scale = chart.width / chart.clientWidth,
    h = chart.clientHeight + (flowing?.clientHeight ?? 0);
  picture.width = chart.width;
  picture.height = (h + 10 + rows.length * 18) * scale;
  const g = picture.getContext('2d');
  g.fillStyle = '#0c0f13';
  g.fillRect(0, 0, picture.width, picture.height);
  g.drawImage(chart, 0, 0);
  if (flowing) g.drawImage(flowing, 0, chart.height);
  g.scale(scale, scale);
  g.font = "11px 'Plex Mono', monospace";
  rows.forEach(([net, text], i) => {
    g.fillStyle = CURVE_COLOURS[i];
    g.fillText(`${net}  ${text}`, 8, h + 16 + i * 18);
  });
  return new Promise(done => picture.toBlob(done, 'image/png'));
}
async function scopeClick(e) {
  const as = e.target.closest('[data-scope]').dataset.scope;
  if (!scopeShown[0]?.points.length) return toast('There is no curve yet.', true);
  if (as === 'csv') saveNow({ name: fileName() + ' scope.csv', text: scopeCsv() });
  else saveNow({ name: fileName() + ' scope.png', blob: await scopePicture() });
}

$('panel').addEventListener('change', e => {
  if (e.target.hasAttribute('data-scope-edge')) {
    scopeEdge = e.target.value;
    scopeArm();
  }
  if (!e.target.hasAttribute('data-scope-span')) return;
  scopeSpan = +e.target.value;
  scopeMarks = null;
  scopeClear();
});
// dragging sets the two marks, a click takes them away
$('panel').addEventListener('pointerdown', e => {
  if (e.target.id !== 'scope') return;
  scopeFrom = chartShare(e.target, e);
  scopeMarks = null;
  if (scopeFrom !== null) e.target.setPointerCapture(e.pointerId);
});
$('panel').addEventListener('pointermove', e => {
  if (scopeFrom === null || e.target.id !== 'scope') return;
  const to = chartShare(e.target, e);
  if (to !== null && Math.abs(to - scopeFrom) > 0.01) scopeMarks = [scopeFrom, to];
});
for (const end of ['pointerup', 'pointercancel']) $('panel').addEventListener(end, () => (scopeFrom = null));
$('panel').addEventListener('mousemove', e => {
  const before = scopeAt;
  scopeAt = e.target.id === 'scope' ? chartShare(e.target, e) : null;
  if (scopeAt !== before && !simOn) drawScope();
});
$('panel').addEventListener('mouseleave', () => (scopeAt = null));
