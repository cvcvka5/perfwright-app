// The progress bar above the board.

const FLOW_GO = {
  place: () => {
    if ($('gallery').hidden) $('demos').click();
  },
  wire: () => {
    if (doc.nets.length && !lvs(doc, cat).ok) $('route').click();
    else setTab('nets');
  },
  check: () => setTab('checks'),
  sim: () => setTab('sim'),
  build: () => setTab('guide'),
  test: () => {
    setTab('guide');
    loadBench().finally(() => {
      const all = steps(),
        i = all.findIndex(s => /^(Test|Before power|Power on)$/.test(s.phase) && !isDone(s));
      if (i >= 0) goStep(i);
    });
  },
};
function drawFlow() {
  const all = progress(doc, cat, steps(benchNow())),
    cur = all.find(s => s.state === 'now' || s.state === 'bad');
  $('flow').innerHTML =
    `<ol>${all.map((s, i) => `<li><button data-flow="${s.key}" class="${s.state}" title="${esc(s.label + ': ' + s.hint)}" ${s === cur ? 'aria-current="step"' : ''}><i>${s.state === 'done' ? ic('check') : s.state === 'bad' ? '!' : i + 1}</i><span>${s.label}</span></button></li>`).join('')}</ol><p>${cur ? esc(cur.hint) : 'Finished. Well done.'}</p>`;
}
$('flow').onclick = e => {
  const k = e.target.closest('[data-flow]')?.dataset.flow;
  if (k) FLOW_GO[k]();
};
