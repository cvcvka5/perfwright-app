// The Smart tool that searches for a smaller layout: runs it, shows what it found, and applies it.

let search = null; // { key, done, total, best, result, running, worker }
const layoutKey = () => JSON.stringify([doc.board, doc.parts, doc.nets, doc.routes]);

function stopSearch() {
  if (!search?.running) return;
  search.worker?.terminate();
  search.running = false;
  search.result = search.best;
  search.stopped = true;
  search.job.end();
  if (tab === 'smart' && toolPanel === 'opt') render();
}
function searchTold(run, told) {
  if (run !== search || !run.running) return;
  if (told.result) {
    run.result = told.result.improved ? told.result : null;
    run.running = false;
    run.worker?.terminate();
    run.job.end();
  } else {
    Object.assign(run, told, { best: told.best || run.best });
    run.job.set(run.done / run.total);
  }
  if (tab === 'smart' && toolPanel === 'opt') render();
}
// without a worker (the desktop window does not allow one) the search runs in short turns on the page
async function searchHere(run, input) {
  const work = optimiseSteps(input, cat);
  let step = work.next(),
    since = performance.now();
  while (!step.done && run === search && run.running) {
    if (performance.now() - since > 40) {
      searchTold(run, step.value);
      await new Promise(ok => setTimeout(ok));
      since = performance.now();
    }
    step = work.next();
  }
  if (step.done) searchTold(run, { result: step.value });
}
function startSearch() {
  stopSearch();
  const input = clone(doc),
    run = (search = { key: layoutKey(), done: 0, total: 1, best: null, result: null, running: true });
  run.job = busy('Looking for a smaller layout', stopSearch);
  const fallBack = () => {
    if (run.done || !run.running) return;
    run.worker?.terminate();
    run.worker = null;
    searchHere(run, input);
  };
  try {
    const url = URL.createObjectURL(new Blob([OPTWORKER], { type: 'text/javascript' }));
    run.worker = new Worker(url);
    URL.revokeObjectURL(url);
    run.worker.onmessage = e => searchTold(run, e.data);
    run.worker.onerror = fallBack;
    run.worker.postMessage({ doc: input, parts: [...new Set(input.parts.map(p => p.id))].map(id => cat.get(id)) });
  } catch {
    fallBack();
  }
}

function searchNumbers({ before, after }) {
  const rows = [
    ['Wire, holes', before.wire, after.wire],
    ['Jumpers', before.jumpers, after.jumpers],
    ...(doc.board.strip ? [['Track cuts', before.cuts, after.cuts]] : []),
    ['Room used, holes', `${before.cols} × ${before.rows}`, `${after.cols} × ${after.rows}`],
    ['Check errors', before.errors, after.errors],
    ['Warnings', before.warnings, after.warnings],
  ];
  return table(['', 'Now', 'Found'], rows);
}
const searchButton = (key, label, more = '') => `<button data-opt="${key}" ${more}>${label}</button>`;

addTool('opt', {
  group: 'Improve',
  title: 'Optimise layout',
  text: 'Less wire, fewer jumpers, less room',
  icon: 'sparkles',
  colour: '#8fd17a',
  html() {
    if (!doc.parts.length) return note('info', 'Place some parts first.');
    if (doc.board.bread) return note('info', 'This works on perfboard and stripboard. Move to perfboard first.');
    const about = `<p class="fine">Moves, turns and swaps parts, then routes them again. Parts kept in place, mounting holes and copper laid by hand stay where they are.</p>`;
    const again = `<div class="row">${searchButton('start', 'Find a better layout', 'class="primary"')}</div>`;
    if (!search) return about + again;
    if (search.running) {
      const share = Math.min(100, Math.round((search.done / search.total) * 100));
      return (
        about +
        `<div class="bar" role="progressbar" aria-label="Searching" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"><i style="width:${share}%"></i></div>
        <div class="row">${searchButton('stop', 'Stop')}<small role="status">Searching, ${share} %</small></div>` +
        (search.best ? searchNumbers(search.best) : '')
      );
    }
    if (search.key !== layoutKey())
      return about + note('info', 'The board changed since that search. Search again.') + again;
    const found = search.result;
    if (!found)
      return (
        about +
        note('info', search.stopped ? 'Stopped before anything better was found.' : 'No better layout found.') +
        again
      );
    const trimmed = trimBoard(found.doc, cat);
    return (
      about +
      searchNumbers(found) +
      `<div class="row">${searchButton('apply', 'Apply', 'class="primary"')}${trimmed ? searchButton('trim', `Apply on ${trimmed.board.cols} × ${trimmed.board.rows}`) : ''}${searchButton('drop', 'Discard')}</div>`
    );
  },
  click(e) {
    const what = e.target.closest('[data-opt]')?.dataset.opt;
    if (!what) return;
    if (what === 'start') startSearch();
    else if (what === 'stop') stopSearch();
    else {
      const found = search.result;
      search = null;
      if (what !== 'drop') {
        if (what === 'trim') zoomed = false;
        return commit(what === 'trim' ? trimBoard(found.doc, cat) : found.doc);
      }
    }
    render();
  },
});
