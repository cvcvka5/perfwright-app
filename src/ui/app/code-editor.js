// The code editor under the board in Simulate.

let codeOpen = false,
  codeError = null,
  codeWarnings = [],
  codeSide = 'serial',
  codeHeight = 300;
// breakpoints belong to a board; `breaks` are those of the one shown
const breakSets = new Map();
const breaksOf = ref => breakSets.get(ref) ?? breakSets.set(ref, new Set()).get(ref);
let breaks = new Set();
// the board that is stopped, which stops the clock for all
const heldUnit = () => units.find(u => u.nano.paused);
try {
  codeHeight = Math.max(180, Math.min(700, +localStorage.getItem('perfwright-code-height') || 300));
} catch {}
// the text size is a setting, so the height of a line is read from the page
const lineHeight = () => parseFloat(getComputedStyle($('csrc')).lineHeight) || 19;
const sketchName = () =>
  projectName()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'sketch';
function setSketch(text) {
  doc = withProgram(doc, brain()?.ref, text);
  clearTimeout(saveSoon);
  saveSoon = setTimeout(save, 400);
}
let saveSoon = 0;
$('csrc').addEventListener('blur', () => {
  if (codeOpen) {
    clearTimeout(saveSoon);
    save();
  }
});
// Compiles the text and starts it on the board. Quiet keeps a broken sketch from complaining before anyone has touched it.
function runSketch() {
  codeError = null;
  codeWarnings = [];
  simError = '';
  try {
    const { id } = brain(),
      { read, Run, title } = language();
    if (!speaks(id, program()))
      throw Object.assign(
        new Error(
          `This program is in another language. ${cat.get(id).name} runs ${title} here. The wand button writes a program that fits your wiring.`,
        ),
        { line: 1 },
      );
    const sketch = read(program(), languageName());
    codeWarnings = sketch.warnings;
    code = { name: 'Your sketch', sketch, source: program(), ref: brain().ref, Run: Run(), language: languageName() };
    simOn = true;
    resetSim();
  } catch (e) {
    code = null;
    resetSim();
    if (e.line === undefined) throw e;
    codeError = { line: e.line, text: e.message };
    logIt(brain().ref, `does not compile, line ${e.line}: ${e.message}`);
  }
  render();
  if (codeError) showLine(codeError.line);
}
// with more than one board, a list to pick whose program is shown
function drawBoards() {
  const boards = brainsOf(doc),
    pick = $('cboard');
  pick.hidden = boards.length < 2;
  pick.innerHTML = boards.map(p => `<option value="${p.ref}">${p.ref} · ${esc(cat.get(p.id).name)}</option>`).join('');
  pick.value = brain()?.ref;
}
function pickBoard(ref) {
  if (ref === brain()?.ref) return;
  clearTimeout(rerun);
  clearTimeout(saveSoon);
  save();
  codeRef = ref;
  breaks = breaksOf(ref);
  codeError = null;
  codeWarnings = [];
  codePainted = '';
  showUnit(ref);
  // a board that already runs the text it has keeps running
  if (!code || (code.source !== undefined && code.source !== program())) return openCode(ref);
  resetSignals();
  $('csrc').value = program();
  drawCode();
  render();
}
$('cboard').addEventListener('change', e => pickBoard(e.target.value));
function openCode(ref) {
  if (typeof ref === 'string') codeRef = ref;
  breaks = breaksOf(brain()?.ref);
  if (tab !== 'sim') setTab('sim');
  codeOpen = true;
  if (!program()) {
    const { starter, blank } = language();
    setSketch(starter().text || blank);
  }
  $('csrc').value = program();
  drawCode();
  if (!zoomed) render();
  $('csrc').focus({ preventScroll: true });
  $('csrc').setSelectionRange(0, 0);
  loadSim().then(runSketch);
}
function closeCode() {
  codeOpen = false;
  drawCode();
  render();
}
function drawCode() {
  const on = codeOpen && tab === 'sim' && !!brain(),
    wrap = $('stagewrap');
  const was = $('code').hidden;
  $('code').hidden = !on;
  // on a phone the output is below the code, so both need more height
  const phone = matchMedia('(max-width: 600px)').matches,
    height =
      codeSide === 'bench'
        ? Math.max(codeHeight, liveHeight(phone))
        : phone
          ? Math.max(codeHeight, innerHeight * 0.5)
          : codeHeight;
  wrap.style.setProperty('--code', on ? height + 'px' : '0px');
  if (was === on && !zoomed) fit();
  if (!on) return;
  const { title, memory } = language();
  $('codetitle').textContent = title;
  $('csrc').setAttribute('aria-label', title);
  if ($('csrc').value !== program()) $('csrc').value = program();
  drawBoards();
  paintCode();
  const msgs = [
    ...(codeError ? [['bad', codeError.line, codeError.text]] : []),
    ...codeWarnings.map(w => ['warn', w.line, w.text]),
    ...(nano?.hints ? [...nano.hints].map(([t, l]) => ['warn', l, t]) : []),
  ];
  codeShown = nano?.hints?.size || 0;
  $('cmsg').innerHTML = msgs
    .map(
      ([c, l, t]) =>
        `<button class="${c}" data-line="${l}">${ic(c === 'bad' ? 'circle-x' : 'triangle-alert')}<b>Line ${l}</b><span>${esc(t)}</span></button>`,
    )
    .join('');
  $('cmsg').hidden = !msgs.length;
  const stale = code?.source !== program(),
    running = !!nano?.hints && !codeError,
    halted = nano?.paused;
  $('crun').innerHTML = ic('play') + (running && !stale ? 'Restart' : 'Run');
  $('crun').classList.toggle('primary', stale || !running);
  $('cpause').innerHTML = ic(halted ? 'play' : 'pause') + (halted ? 'Continue' : 'Pause');
  $('cpause').disabled = !running;
  $('cstep').disabled = !running;
  $('cstate').textContent = codeError
    ? 'Has an error'
    : !running
      ? 'Not running'
      : !halted && heldUnit()
        ? `Stopped: ${heldUnit().ref} is paused`
        : halted
          ? `Paused at line ${nano.line}${nano.fn.name === 'main' ? '' : ` in ${nano.fn.name}()`}`
          : stale
            ? 'Changed. Run it to try the new version'
            : nano.finished
              ? 'Finished. The pins stay as they are'
              : `Running${memory?.(code.sketch) ?? ''}`;
  for (const b of $('code').querySelectorAll('[data-side]')) b.classList.toggle('on', b.dataset.side === codeSide);
  // beside the editor the variables are always on screen, so their tab is not needed
  if (codeWide() && codeSide === 'vars') codeSide = 'serial';
  $('cserial').hidden = $('cin').hidden = codeSide !== 'serial';
  $('cvars').hidden = codeSide !== 'vars';
  $('clog').hidden = codeSide !== 'log';
  paintLog();
  $('cplot').hidden = codeSide !== 'plot';
  drawLive();
  plotted = null;
  paintVars(true);
}
let codeShown = 0,
  codePainted = '';
function paintCode() {
  const text = $('csrc').value,
    at = nano?.paused ? nano.line : 0,
    n = text.split('\n').length,
    marks = new Map([
      ...codeWarnings.map(w => [w.line, 'warn']),
      ...(nano?.hints ? [...nano.hints.values()].map(l => [l, 'warn']) : []),
      ...(codeError ? [[codeError.line, 'bad']] : []),
    ]);
  if (codePainted !== text) {
    $('chl').innerHTML = language().highlight(text) + '\n';
    codePainted = text;
  }
  $('cgut').innerHTML = Array.from(
    { length: n },
    (_, i) =>
      `<span data-l="${i + 1}" class="${marks.get(i + 1) || ''}${breaks.has(i + 1) ? ' brk' : ''}${at === i + 1 ? ' at' : ''}">${i + 1}</span>`,
  ).join('');
  $('cline').hidden = !at && !codeError;
  $('cline').className = codeError ? 'bad' : '';
  $('cline').style.top = ((codeError?.line || at) - 1) * lineHeight() + 8 + 'px';
  scrollCode();
}
function scrollCode() {
  const t = $('csrc');
  $('chl').style.transform = `translate(${-t.scrollLeft}px,${-t.scrollTop}px)`;
  $('cline').style.transform = `translateY(${-t.scrollTop}px)`;
  $('cgut').scrollTop = t.scrollTop;
}
function showLine(l) {
  const t = $('csrc'),
    y = (l - 1) * lineHeight();
  if (y < t.scrollTop + lineHeight() || y > t.scrollTop + t.clientHeight - 2 * lineHeight())
    t.scrollTop = Math.max(0, y - t.clientHeight / 3);
  scrollCode();
}
const codeWide = () => matchMedia('(min-width: 1101px)').matches;
let varsAt = 0;
function paintVars(now) {
  const wide = codeWide();
  if ((!wide && codeSide !== 'vars') || (!now && performance.now() - varsAt < 200)) return;
  varsAt = performance.now();
  const view = $(wide ? 'rvars' : 'cvars'),
    title = wide ? '<h4>Variables</h4>' : '';
  if (!nano?.variables) {
    view.innerHTML = `${title}<p class="fine">Run the code to see its variables.</p>`;
    return;
  }
  const v = nano.variables(),
    rows = l =>
      l
        .map(
          x =>
            `<div class="pinrow" title="${esc(x.type)}"><span>${esc(x.name)}</span><small>${esc(x.value)}</small></div>`,
        )
        .join(''),
    own = nano.paused && v.locals.filter(l => l.name !== 'this');
  view.innerHTML =
    title +
    ((own?.length ? `<h4>In ${esc(v.fn)}()</h4>${rows(own)}` : '') +
      (v.globals.length ? `<h4>Everywhere</h4>${rows(v.globals)}` : '') ||
      '<p class="fine">This program has no variables of its own.</p>');
}
// the log follows its end, unless the reader has scrolled up
function paintLog() {
  const box = $('clog'),
    text = runLog.join('\n');
  if (codeSide !== 'log' || box.textContent === text) return;
  const end = box.scrollTop + box.clientHeight > box.scrollHeight - 8;
  box.textContent = text;
  if (end) box.scrollTop = box.scrollHeight;
}
// the numbers in the serial output as curves
let plotted = null;
function paintPlot() {
  if (codeSide !== 'plot' || plotted === serial) return;
  plotted = serial;
  const { names, rows } = readPlot(serial),
    last = rows.at(-1);
  $('cplotkey').innerHTML = names.length
    ? legend(
        names,
        last.map(value => value ?? ''),
      )
    : 'Print numbers, one line at a time, to see them as curves. Write ' + language().says + ' to name a curve.';
  const curves = names.map((_, i) => ({ colour: CURVE_COLOURS[i], points: rows.map((row, x) => [x, row[i]]) }));
  drawChart($('cplotview'), curves, { x0: 0, x1: Math.max(20, rows.length - 1) });
}
// called with every picture of the simulation
let lastHalt = false,
  lastDone = false;
function tickCode() {
  if (!codeOpen || $('code').hidden) return;
  const log = $('cserial');
  if (log.textContent !== serial) {
    const end = log.scrollTop + log.clientHeight > log.scrollHeight - 8;
    log.textContent = serial;
    if (end) log.scrollTop = log.scrollHeight;
  }
  paintVars(false);
  paintPlot();
  paintLog();
  const halted = !!nano?.paused;
  if (halted !== lastHalt || (nano?.hints?.size || 0) !== codeShown || !!nano?.finished !== lastDone) {
    lastHalt = halted;
    lastDone = !!nano?.finished;
    drawCode();
    if (halted) showLine(nano.line);
  }
}
function codeAct(k) {
  if (k === 'run') return runSketch();
  if (k === 'close') return closeCode();
  if (k === 'open') return $('inofile').click();
  if (k === 'pause') {
    if (nano.paused) {
      nano.breaks = breaks;
      nano.resume();
    } else {
      nano.pause();
    }
    simOn = true;
  }
  if (k === 'step') {
    if (nano.paused) nano.step();
    else nano.pause();
    simOn = true;
  }
  if (k === 'save') {
    if (window.__TAURI__)
      return window.__TAURI__.core
        .invoke('save_file', { name: language().file(), text: program() })
        .catch(e => toast(String(e), true));
    const a = document.createElement('a');
    a.download = language().file();
    a.href = URL.createObjectURL(new Blob([program()], { type: 'text/plain' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  if (k === 'keep') {
    if (!serial) return toast('Nothing has been printed yet.', true);
    return saveNow({ name: fileName() + ' serial.txt', text: serial });
  }
  if (k === 'wipe') {
    serial = '';
    const unit = unitOf(brain()?.ref);
    if (unit) unit.serial = '';
    $('cserial').textContent = '';
    return;
  }
  if (k === 'starter') {
    const s = language().starter();
    if (s.error) return toast(s.error, true);
    typeCode(s.text, true);
    runSketch();
    return;
  }
  lastHalt = null;
}
// goes through the browser's own editing, so Ctrl+Z works
function typeCode(text, all) {
  const t = $('csrc');
  t.focus();
  if (all) t.select();
  if (!document.execCommand('insertText', false, text)) {
    t.setRangeText(text, t.selectionStart, t.selectionEnd, 'end');
  }
  edited();
}
function edited() {
  setSketch($('csrc').value);
  if (codeError) codeError = null;
  for (const b of [...breaks]) if (b > $('csrc').value.split('\n').length) breaks.delete(b);
  drawCode();
  clearTimeout(rerun);
  rerun = setTimeout(applyEdit, 700);
}
// A circuit that is running takes up the new text by itself. A half-typed line does not stop it.
let rerun = 0;
function applyEdit() {
  if (tab !== 'sim' || !simOn || nano?.paused || !brain() || code?.source === program()) return;
  try {
    language().read(program(), languageName());
  } catch (e) {
    if (e.line === undefined) throw e;
    $('cstate').textContent = `Not running yet. Line ${e.line}: ${e.message}`;
    return;
  }
  runSketch();
}
$('csrc').addEventListener('input', edited);
$('csrc').addEventListener('scroll', scrollCode);
$('csrc').addEventListener('keydown', e => {
  const t = $('csrc'),
    from = t.selectionStart,
    to = t.selectionEnd,
    start = t.value.lastIndexOf('\n', from - 1) + 1;
  e.stopPropagation();
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    return runSketch();
  }
  const { indent, comment, opens, leaves, braces } = language(),
    mark = comment.trim();
  const lines = fn => {
    const endAt = t.value.indexOf('\n', to),
      stop = endAt < 0 ? t.value.length : endAt,
      next = t.value.slice(start, stop).split('\n').map(fn).join('\n');
    t.setSelectionRange(start, stop);
    typeCode(next);
    t.setSelectionRange(start, start + next.length);
  };
  if (e.key === 'Escape') {
    t.blur();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    if (from === to && !e.shiftKey) typeCode(indent);
    else lines(l => (e.shiftKey ? l.replace(new RegExp(`^ {1,${indent.length}}|^\\t`), '') : indent + l));
  } else if ((e.ctrlKey || e.metaKey) && e.key === '/') {
    e.preventDefault();
    const off = t.value
      .slice(start, to)
      .split('\n')
      .every(l => !l.trim() || l.trim().startsWith(mark));
    lines(l =>
      off ? l.replace(mark, '').replace(/^(\s*) (?=\S)/, '$1') : l.trim() ? l.replace(/^(\s*)/, '$1' + comment) : l,
    );
  } else if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const pad = /^\s*/.exec(t.value.slice(start, from))[0],
      line = t.value.slice(start, from),
      open = opens.test(line);
    typeCode('\n' + (leaves?.test(line) ? pad.slice(indent.length) : pad + (open ? indent : '')));
    if (open && braces && t.value[t.selectionStart] === '}') {
      const k = t.selectionStart;
      typeCode('\n' + pad);
      t.setSelectionRange(k, k);
    }
  } else if (e.key === '}' && braces && /^\s+$/.test(t.value.slice(start, from)) && from === to) {
    e.preventDefault();
    t.setSelectionRange(Math.max(start, from - 2), from);
    typeCode('}');
  } else if (e.key === 'Backspace' && leaves && from === to && /^ +$/.test(t.value.slice(start, from))) {
    e.preventDefault();
    t.setSelectionRange(start + (Math.ceil((from - start) / indent.length) - 1) * indent.length, from);
    typeCode('');
  }
});
$('code').addEventListener('click', e => {
  const act = e.target.closest('[data-c]')?.dataset.c,
    line = e.target.closest('[data-line]')?.dataset.line,
    side = e.target.closest('[data-side]')?.dataset.side,
    l = +e.target.closest('[data-l]')?.dataset.l;
  if (act) codeAct(act);
  if (side) {
    codeSide = side;
    drawCode();
    if (!zoomed) fit(); // the bench is taller than the rest
  }
  if (line) {
    showLine(+line);
    const at =
      $('csrc')
        .value.split('\n')
        .slice(0, line - 1)
        .join('\n').length + (line > 1 ? 1 : 0);
    $('csrc').focus({ preventScroll: true });
    $('csrc').setSelectionRange(at, at);
  }
  if (l) {
    if (!breaks.delete(l)) breaks.add(l);
    if (nano?.breaks) nano.breaks = breaks;
    drawCode();
  }
});
// what was sent, so the arrow keys bring it back as a terminal does
const sent = [];
let sentAt = 0;
$('csend').addEventListener('keydown', e => {
  const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (!by || !sent.length) return;
  e.preventDefault();
  sentAt = Math.max(0, Math.min(sent.length, sentAt + by));
  e.target.value = sent[sentAt] ?? '';
});
$('cin').addEventListener('submit', e => {
  e.preventDefault();
  const line = $('csend').value;
  if (line && line !== sent.at(-1)) sent.push(line);
  sentAt = sent.length;
  nano?.send($('csend').value + '\n');
  $('csend').value = '';
});
$('inofile').onchange = async () => {
  const f = $('inofile').files[0];
  $('inofile').value = '';
  if (f) {
    typeCode((await f.text()).replaceAll('\r\n', '\n').slice(0, 100000), true);
    runSketch();
  }
};
$('cgrip').addEventListener('pointerdown', e => {
  e.preventDefault();
  const y = e.clientY,
    h = codeHeight,
    move = m => {
      codeHeight = Math.max(180, Math.min($('stagewrap').clientHeight - 160, h + y - m.clientY));
      $('stagewrap').style.setProperty('--code', codeHeight + 'px');
    };
  const up = () => {
    removeEventListener('pointermove', move);
    try {
      localStorage.setItem('perfwright-code-height', codeHeight);
    } catch {}
    if (!zoomed) render();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up, { once: true });
});
