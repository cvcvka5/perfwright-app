// The scope of the simulator: up to four nets over time, with their readings.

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
  scopeSeen = [], // per net: lowest and highest since the last sample, and when a swing was missed
  scopeAt = null; // where the mouse points, 0 to 1 across the chart
function scopeClear() {
  scopeTimes = [];
  scopeCurves = scopeNets.map(() => []);
  scopeSeen = scopeNets.map(() => ({ low: Infinity, high: -Infinity, missed: -Infinity }));
}
// after a restart, or when the circuit changed
function scopeReset() {
  scopeNets = scopeNets.filter(net => net in simNet.nodes);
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
function scopeSample() {
  if (!scopeNets.length) return;
  const now = simx.sim_time(),
    all = simVolts(),
    volts = scopeNets.map(net => all[simNet.nodes[net]]);
  scopeSeen.forEach((seen, i) => {
    seen.low = Math.min(seen.low, volts[i]);
    seen.high = Math.max(seen.high, volts[i]);
  });
  if (now - (scopeTimes.at(-1) ?? -1) < scopeSpan / SCOPE_POINTS) return;
  scopeSeen.forEach((seen, i) => {
    const last = scopeCurves[i].at(-1) ?? volts[i];
    if (seen.high - Math.max(last, volts[i]) > MOVES || Math.min(last, volts[i]) - seen.low > MOVES) seen.missed = now;
    seen.low = seen.high = volts[i];
    scopeCurves[i].push(volts[i]);
  });
  scopeTimes.push(now);
  // twice the screen is kept, so a steady wave can be held still
  if (scopeTimes.length < 3 * SCOPE_POINTS) return;
  scopeTimes = scopeTimes.slice(-2 * SCOPE_POINTS);
  scopeCurves = scopeCurves.map(curve => curve.slice(-2 * SCOPE_POINTS));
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
    end = period && !tooFast(0) && period < scopeSpan / 2 ? lastRise : now;
  const from = Math.max(
    0,
    scopeTimes.findIndex(time => time >= end - scopeSpan),
  );
  const curves = scopeCurves.map((curve, i) => {
    const points = [];
    for (let k = from; k < curve.length && scopeTimes[k] <= end; k++) points.push([scopeTimes[k] - end, curve[k]]);
    return { colour: CURVE_COLOURS[i], points };
  });
  const cursor = scopeAt === null ? null : (scopeAt - 1) * scopeSpan;
  drawChart(canvas, curves, { x0: -scopeSpan, x1: 0, sayX: saySpan, floor: 0, cursor });
  const at = ({ points }) => points.find(([x]) => x >= cursor)?.[1];
  $('scoperead').innerHTML = scopeNets
    .map((net, i) => {
      const value = cursor === null ? undefined : at(curves[i]);
      return `<div class="pinrow"><span><i style="background:${CURVE_COLOURS[i]}"></i>${esc(net)}</span><small>${value === undefined ? scopeReading(read[i], tooFast(i)) : `${value.toFixed(2)} V at ${saySpan(cursor)}`}</small></div>`;
    })
    .join('');
}
const scopeHtml = () => `<h4>${ic('activity')}Scope</h4>
  <canvas id="scope" aria-label="Voltages over time"></canvas><div id="scoperead"></div>
  <label class="knob">Time across<select data-scope-span>${SCOPE_SPANS.map(([s, text]) => `<option value="${s}" ${s === scopeSpan ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;

$('panel').addEventListener('change', e => {
  if (!e.target.hasAttribute('data-scope-span')) return;
  scopeSpan = +e.target.value;
  scopeClear();
});
$('panel').addEventListener('mousemove', e => {
  const before = scopeAt;
  scopeAt = e.target.id === 'scope' ? chartShare(e.target, e) : null;
  if (scopeAt !== before && !simOn) drawScope();
});
$('panel').addEventListener('mouseleave', () => (scopeAt = null));
