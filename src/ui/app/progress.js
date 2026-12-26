// The progress bar above the board.

const FLOW_GO = {
  // on a phone the list is a sheet of its own
  place: () => ($('q').offsetParent ? $('q').focus() : document.querySelector('[data-sheet="parts"]').click()),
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
// what the button beside the hint does, by stage
const FLOW_DO = {
  place: 'Find a part',
  wire: 'Connect',
  check: 'Show checks',
  sim: 'Simulate',
  build: 'Start building',
  test: 'Test it',
};
function drawFlow() {
  const all = progress(doc, cat, steps(benchNow())),
    cur = all.find(s => s.state === 'now' || s.state === 'bad');
  $('flow').innerHTML = cur
    ? `<b class="${cur.state}">Step ${all.indexOf(cur) + 1} of ${all.length}</b><p title="${esc(cur.hint)}">${esc(cur.hint)}</p><button data-flow="${cur.key}">${cur.key === 'wire' && doc.nets.length && !lvs(doc, cat).ok ? 'Route' : FLOW_DO[cur.key]}</button>`
    : '<p>Finished. Well done.</p>';
}
$('flow').onclick = e => {
  const k = e.target.closest('[data-flow]')?.dataset.flow;
  if (k) FLOW_GO[k]();
};
