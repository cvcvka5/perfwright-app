// What a good board reads on each net, and what the user has measured.

let benchRun = null,
  benchKey = '',
  benchGood = null;
const circuitKey = () => JSON.stringify([doc.parts, doc.nets]);
async function loadBench() {
  if (benchKey === circuitKey()) return benchGood;
  await null; // never inside a render: a second run needs no other wait
  benchRun ||= makeRunner(
    (
      await WebAssembly.instantiate(
        Uint8Array.from(atob(SIMWASM), c => c.charCodeAt(0)),
        {},
      )
    ).instance.exports,
  );
  const key = circuitKey();
  let good = null;
  try {
    good = expected(doc, cat, benchRun);
  } catch {}
  benchKey = key;
  benchGood = good;
  if (
    tab === 'guide' ||
    toolPanel === 'fault' ||
    (tab === 'part' && selected && !document.activeElement?.closest('#panel input'))
  )
    render();
  return good;
}
// null until they are known; benchVolts also starts working them out
const benchNow = () => (benchKey === circuitKey() && benchGood?.volts) || null;
const benchVolts = () => {
  if (benchKey !== circuitKey()) loadBench().catch(() => {});
  return benchNow();
};

const readingsNow = () => doc.readings || {};
function setReading(net, v) {
  const r = { ...readingsNow() };
  if (v === null) delete r[net];
  else r[net] = v;
  doc = { ...doc, readings: r };
  save();
}
const parseVolts = s => {
  const v = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(v) ? v : null;
};
const agrees = (net, volts) => mismatch({ [net]: readingsNow()[net] }, volts) < 0.05;
function meterRow(net) {
  const good = benchGood?.volts,
    r = readingsNow()[net],
    known = r !== undefined && good?.[net];
  return `<div class="row meterin"><label>You read<input id="reading" data-meter="${esc(net)}" value="${typeof r === 'number' ? r : ''}" inputmode="decimal" placeholder="V"></label><label><input type="checkbox" data-meter-moves="${esc(net)}" ${r === 'moving' ? 'checked' : ''}>it moves</label></div>${!known ? '' : agrees(net, good) ? note('ok', 'That is right.') : note('error', `<b>That is not right</b>A good board reads ${esc(sayVolts(good[net]))} here.<br><button data-hunt>${ic('stethoscope')}Find the fault</button>`)}`;
}
function meterDone(net) {
  if (benchGood && agrees(net, benchGood.volts)) {
    setDone(steps()[buildAt], true);
    toast(`${net} is right.`);
  }
  render();
  $('panel').querySelector('.nowcard')?.scrollIntoView({ block: 'nearest' });
}
$('panel').addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.meter !== undefined) {
    setReading(el.dataset.meter, parseVolts(el.value));
    meterDone(el.dataset.meter);
  }
  if (el.dataset.meterMoves !== undefined) {
    setReading(el.dataset.meterMoves, el.checked ? 'moving' : null);
    meterDone(el.dataset.meterMoves);
  }
});
$('panel').addEventListener('click', e => {
  if (e.target.closest('[data-hunt]')) {
    runTool('fault');
    loadBench().then(() => TOOLS.fault.find());
  }
  const redo = e.target.closest('[data-redo]')?.dataset.redo;
  if (redo) {
    setTab('guide');
    const i = steps().findIndex(s => s.ref === redo);
    if (i >= 0) goStep(i);
    toast(`Heat the joints of ${redo} again and add a little fresh solder. Then measure once more.`);
  }
  const plot = e.target.closest('[data-partnet]')?.dataset.partnet;
  if (plot) traceNet(plot);
});
