// Draws the whole page from the document. Called after every change.

let pointed = '';
// the hole under the pointer, named as the build steps name it
function showHole(at) {
  const { cols, rows, bread } = doc.board,
    inside = at && at[0] >= 0 && at[1] >= 0 && at[0] < cols && at[1] < rows;
  pointed = !inside ? '' : !bread ? `(${at[0]}, ${at[1]})` : holeExists(doc.board, ...at) ? holeName(...at) : '';
  $('hole').textContent = pointed;
}
function render() {
  useParts(cat, doc);
  const kind = boardKind(doc.board);
  if (toolsFor !== kind) {
    toolsFor = kind;
    drawTools();
  }
  $('kind').value = kind;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  $('profile').hidden = kind !== 'perf';
  $('vbot').disabled = kind === 'bread';
  if (kind === 'bread' && view === 'bottom') setView('top');
  [...$('tools').children].forEach(b => {
    b.classList.toggle('on', b.dataset.tool === tool);
    b.setAttribute('aria-pressed', b.dataset.tool === tool);
  });
  [...$('tabs').children].forEach(b => {
    b.classList.toggle('on', b.dataset.t === tab);
    b.setAttribute('aria-pressed', b.dataset.t === tab);
  });
  drawMode();
  if (!zoomed) fit();
  $('tools').hidden = modeOn() || view === 'schematic';
  $('zoom').querySelector('[data-z="+"]').disabled = CELL >= CELL_MAX;
  $('zoom').querySelector('[data-z="-"]').disabled = CELL <= CELL_MIN;
  drawSheetTools();
  split = !!PANELS[tab].side && !codeOpen && matchMedia('(min-width: 1101px)').matches && $('left').offsetWidth > 0;
  peek = codeOpen && tab === 'sim' && codeWide();
  for (const id of PANES) {
    const pane = $(id),
      scroll = pane.scrollTop;
    const wanted = { panel: true, side: split, rshow: peek }[id];
    pane.innerHTML = !wanted
      ? ''
      : id === 'panel'
        ? PANELS[tab].html()
        : id === 'side'
          ? PANELS[tab].side()
          : simPeek();
    pane.scrollTop = scroll;
  }
  drawBoard();
  drawSheetPhone();
  showParts();
  const pl = $('placing');
  pl.hidden = !armed;
  if (armed) {
    const p = cat.get(armed);
    pl.innerHTML = `<span class="art">${thumb(p, 88, 56)}</span><div><b>Placing ${esc(p.name)}</b><small>Drop or click on the ${view === 'schematic' ? 'sheet' : 'board'}. <kbd>R</kbd> rotate, <kbd>Shift</kbd> click for several, <kbd>Esc</kbd> stop.</small></div>`;
    $('gallery').hidden = true;
  }
  const st = routeStats(doc.routes),
    d = notIgnored(doc, drc(doc, cat)),
    l = lvs(doc, cat),
    de = d.filter(x => x.sev === 'error').length,
    // a count that opens the panel which explains it
    opens = tab => `data-open="${tab}" role="button" tabindex="0"`;
  const offline = navigator.onLine ? '' : `<span class="offline">${ic('wifi-off')}Offline</span>`;
  $('foot').innerHTML =
    offline +
    `<span id="hole">${pointed}</span><span>${ic('microchip')}${plural(doc.parts.length, 'part')}</span><span ${opens('nets')}>${ic('cable')}${plural(doc.nets.length, 'net')}</span><span data-board role="button" tabindex="0">${ic('ruler')}${doc.board.cols} × ${doc.board.rows} holes, ${boardSize(doc.board)[0].toFixed(0)} × ${boardSize(doc.board)[1].toFixed(0)} mm</span><span>${ic(doc.board.bread ? 'cable' : doc.board.strip ? 'scissors' : 'spline')}${doc.board.bread ? '' : doc.board.strip ? plural(st.cuts, 'cut') + ', ' : plural(st.bridges, 'bridge') + ', '}${plural(st.wires, 'jumper')}</span><span ${opens('checks')} class="${de ? 'bad' : 'ok'}">${ic(de ? 'octagon-alert' : 'circle-check')}${plural(de, 'error')}</span><span ${opens('checks')} class="${doc.nets.length && !l.ok ? 'bad' : 'ok'}">${ic(doc.nets.length && !l.ok ? 'unlink' : 'link')}${doc.nets.length ? (l.ok ? 'wiring complete' : l.opens.length + ' open, ' + l.shorts.length + ' short') : 'no nets'}</span><span class="hint"><i>v__VERSION__ ·</i> ${view === 'schematic' ? sheetHint() : tool === 'trace' && doc.board.strip ? 'Click a hole to cut the strip there, Shift-click to cut with a knife to its right. Again to undo.' : tool === 'trace' ? (from ? 'Click the next hole. Esc ends the trace.' : 'Click a hole to start a solder trace.') : tool === 'wire' ? (from ? 'Click the other end.' : 'Click a hole to start a jumper.') : tool === 'mount' ? 'Click a hole to drill it for an M3 screw, or to undo that.' : tool === 'erase' ? 'Click or sweep over traces, jumpers and mounting holes to remove them.' : tab === 'guide' ? 'Click a part on the board to go to its step.' : tab === 'sim' ? 'Click a switch to flip it, or a wire or pin to plot it.' : pinA ? 'Pin ' + pinA + ' selected: click another pin' : armed ? '' : 'Click two pins to add them to a net. Drag parts to move.'}</span>`;
  $('cols').value = doc.board.cols;
  $('rows').value = doc.board.rows;
  drawFlow();
  drawCode();
  drawTape();
}
const openFromStatus = e => {
  const count = e.target.closest('[data-open], [data-board]');
  if (!count || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  if (count.dataset.open) setTab(count.dataset.open);
  else $('dimsbtn').click();
};
$('foot').onclick = openFromStatus;
$('foot').onkeydown = openFromStatus;
addEventListener('online', () => render());
addEventListener('offline', () => render());
// the line at the bottom can be longer than its room: resting on it shows the whole of it
$('foot').onmouseover = e => {
  const hint = e.target.closest('.hint');
  if (hint) hint.title = hint.textContent;
};
