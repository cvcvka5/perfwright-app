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
// where the cursor was in each file, for coming back to it
const views = new Map();
let shownAt = '',
  editorText = '';
// Puts other text into the editor. The box is taken out and put back, which empties the browser's undo history:
// its Undo would otherwise bring the text of one file into another.
function showText(text) {
  const t = $('csrc'),
    key = draftKey(),
    moved = key !== shownAt;
  if (moved && shownAt)
    views.set(shownAt, { from: t.selectionStart, to: t.selectionEnd, top: t.scrollTop, left: t.scrollLeft });
  shownAt = key;
  editorText = text;
  const view = moved && views.get(key);
  if (t.value === text && !moved) return void fileHistory();
  forgetFound();
  const focused = document.activeElement === t,
    { scrollTop, scrollLeft, nextSibling, parentNode } = t;
  t.remove();
  t.value = text;
  parentNode.insertBefore(t, nextSibling);
  if (moved) t.setSelectionRange(view?.from ?? 0, view?.to ?? 0);
  t.scrollTop = moved ? (view?.top ?? 0) : scrollTop;
  t.scrollLeft = moved ? (view?.left ?? 0) : scrollLeft;
  fileHistory();
  if (focused) t.focus({ preventScroll: true });
}
function setSketch(text) {
  doc = codeFile
    ? withFiles(doc, brain().ref, { ...codeFiles(), [codeFile]: text })
    : withProgram(doc, brain()?.ref, text);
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
    const sketch = read(program(), languageName(), codeFiles());
    stopped = false;
    lastDone = lastHalt = false; // or a second run that finishes at once still reads Running
    codeWarnings = sketch.warnings;
    code = { name: 'Your sketch', sketch, source: codeStamp(), ref: brain().ref, Run: Run(), language: languageName() };
    simOn = true;
    resetSim();
  } catch (e) {
    code = null;
    resetSim();
    if (e.line === undefined) throw e;
    codeError = { line: e.line, text: e.message };
    logIt(brain().ref, `does not compile, ${lineText(e.line, codeFiles())}: ${e.message}`);
  }
  render();
  if (codeError) showLine(codeError.line);
}
// with more than one board, a list to pick whose program is shown
function drawBoards() {
  const boards = brainsOf(doc),
    pick = $('cboard');
  pick.hidden = boards.length < 2;
  pick.innerHTML = boards
    .map(p => `<option value="${p.ref}">${esc(p.name || p.ref)} · ${esc(cat.get(p.id).name)}</option>`)
    .join('');
  pick.value = brain()?.ref;
}
function pickBoard(ref) {
  if (ref === brain()?.ref) return;
  clearTimeout(saveSoon);
  save();
  codeRef = ref;
  openFile('');
  breaks = breaksOf(ref);
  codeError = null;
  codeWarnings = [];
  codePainted = null;
  showUnit(ref);
  // a board that already runs the text it has keeps running
  if (!code || (code.source !== undefined && code.source !== codeStamp())) return openCode(ref);
  resetSignals();
  showText(shownText());
  drawCode();
  render();
}
$('cboard').addEventListener('change', e => pickBoard(e.target.value));
function openCode(ref) {
  if (typeof ref === 'string') codeRef = ref;
  openFile('');
  breaks = breaksOf(brain()?.ref);
  if (tab !== 'sim') setTab('sim');
  codeOpen = true;
  if (!program()) {
    const { starter, blank } = language();
    setSketch(starter().text || blank);
  }
  showText(shownText());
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
  if (codeFile && !(codeFile in codeFiles())) codeFile = '';
  showText(shownText());
  drawBoards();
  drawCodeFiles();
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
        `<button class="${c}" data-line="${l}">${ic(c === 'bad' ? 'circle-x' : 'triangle-alert')}<b>${atLine(l)}</b><span>${esc(t)}</span></button>`,
    )
    .join('');
  $('cmsg').hidden = !msgs.length;
  const stale = code?.source !== codeStamp(),
    running = !!nano?.hints && !codeError && !stopped,
    halted = nano?.paused;
  $('crun').innerHTML = ic('play') + `<span>${running && !stale ? 'Restart' : 'Run'}</span>`;
  $('crun').classList.toggle('primary', stale || !running);
  $('cpause').innerHTML = ic(halted ? 'play' : 'pause') + `<span>${halted ? 'Continue' : 'Pause'}</span>`;
  $('cpause').disabled = !running;
  $('cstep').disabled = !running;
  $('cstop').disabled = !running;
  const unsavedHere = [mainName(languageName()), ...Object.keys(codeFiles())].some((name, i) => dirty(i ? name : ''));
  $('csave').hidden = !dirty(codeFile);
  $('cstate').textContent = codeError
    ? 'Has an error'
    : !running
      ? unsavedHere
        ? 'Not saved'
        : 'Not running'
      : !halted && heldUnit()
        ? `Stopped: ${heldUnit().ref} is paused`
        : halted
          ? `Paused at ${lineText(nano.line, codeFiles())}${nano.fn.name === 'main' ? '' : ` in ${nano.fn.name}()`}`
          : unsavedHere
            ? 'Not saved. Run uses the saved code'
            : stale
              ? 'Saved. Run it to try the new version'
              : nano.finished
                ? 'Finished. The pins stay as they are'
                : `Running${memory?.(code.sketch) ?? ''}`;
  $('cstate').title = $('cstate').textContent; // a narrow editor cuts it short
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
  codePainted = null;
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
  const base = shownBase();
  $('cgut').innerHTML = Array.from({ length: n }, (_, i) => {
    const l = base + i + 1;
    return `<span data-l="${l}" class="${marks.get(l) || ''}${breaks.has(l) ? ' brk' : ''}${at === l ? ' at' : ''}">${i + 1}</span>`;
  }).join('');
  const bar = codeError?.line || at,
    here = !!bar && placeOf(bar, codeFiles()).file === (codeFile || undefined);
  $('cline').hidden = !here;
  $('cline').className = codeError ? 'bad' : '';
  $('cline').style.top = (placeOf(bar, codeFiles()).line - 1) * lineHeight() + 8 + 'px';
  scrollCode();
}
function scrollCode() {
  const t = $('csrc');
  $('chl').style.transform = `translate(${-t.scrollLeft}px,${-t.scrollTop}px)`;
  $('cline').style.transform = `translateY(${-t.scrollTop}px)`;
  $('cmark').style.transform = `translate(${-t.scrollLeft}px,${-t.scrollTop}px)`;
  $('cgut').scrollTop = t.scrollTop;
}
// opens the file the line is in, and scrolls to it
function showLine(n) {
  const { file = '', line: l } = placeOf(n, codeFiles());
  if (file !== codeFile) showFile(file);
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
  if (k === 'stop') return (stopSim(), drawCode());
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
  if (k === 'write') return saveCode();
  if (k === 'save') {
    if (window.__TAURI__)
      return window.__TAURI__.core
        .invoke('save_file', { name: codeFile || language().file(), text: shownText() })
        .catch(e => toast(String(e), true));
    const a = document.createElement('a');
    a.download = codeFile || language().file();
    a.href = URL.createObjectURL(new Blob([shownText()], { type: 'text/plain' }));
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
    showFile('');
    typeCode(s.text, true);
    saveCode(false);
    runSketch();
    return;
  }
  lastHalt = null;
}
// Writes over the selection. Not through the browser's own editing, which takes many seconds for a long text;
// the editor keeps its own undo history.
function typeCode(text, all) {
  const t = $('csrc');
  t.focus({ preventScroll: true });
  markCursor();
  if (all) t.select();
  t.setRangeText(text, t.selectionStart, t.selectionEnd, 'end');
  if (all) t.setSelectionRange(0, 0);
  closeOffer();
  revealCursor();
  edited();
}
const textWidth = text => {
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = getComputedStyle($('csrc')).font;
  return pen.measureText(text.replaceAll('\t', '  ')).width;
};
// the cursor is brought into view
function revealCursor() {
  const t = $('csrc'),
    lines = t.value.slice(0, t.selectionEnd).split('\n'),
    high = lineHeight(),
    y = (lines.length - 1) * high,
    x = textWidth(lines.at(-1));
  if (y < t.scrollTop) t.scrollTop = y;
  else if (y > t.scrollTop + t.clientHeight - 2 * high) t.scrollTop = y - t.clientHeight + 2 * high;
  if (x < t.scrollLeft) t.scrollLeft = Math.max(0, x - 40);
  else if (x > t.scrollLeft + t.clientWidth - 30) t.scrollLeft = x - t.clientWidth + 60;
}
// breakpoints stay with their lines while lines are added or taken out above them
function moveBreaks(before, after) {
  const base = shownBase(),
    mine = [...breaks].filter(b => placeOf(b, codeFiles()).file === (codeFile || undefined));
  if (!mine.length) return;
  const most = Math.min(before.length, after.length);
  let head = 0,
    tail = 0;
  while (head < most && before[head] === after[head]) head++;
  while (tail < most - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  // lines that start alike leave open which one changed: take whole lines where the text allows it
  let end = before.length - tail,
    endAfter = after.length - tail;
  while (
    head &&
    before[head - 1] !== '\n' &&
    before[head - 1] === before[end - 1] &&
    after[head - 1] === after[endAfter - 1]
  )
    (head--, end--, endAfter--);
  const count = text => text.split('\n').length - 1,
    by = count(after.slice(head, endAfter)) - count(before.slice(head, end)),
    starts = [0];
  for (let at = before.indexOf('\n'); at >= 0; at = before.indexOf('\n', at + 1)) starts.push(at + 1);
  const total = count(after) + 1;
  // whole lines were taken out from here, so the line that started here is gone
  const cut = endAfter === head && before.slice(head, end).includes('\n');
  for (const b of mine) breaks.delete(b);
  for (const b of mine) {
    const line = b - base,
      at = starts[line - 1],
      now = at >= end ? line + by : at > head || (at === head && cut) ? 0 : line;
    if (now >= 1 && now <= total) breaks.add(base + now);
  }
}
function edited() {
  const text = $('csrc').value;
  deleting = '';
  moveBreaks(editorText, text);
  editorText = text;
  forgetFound();
  recordEdit();
  setDraft(text);
  if (codeError) codeError = null;
  drawCode();
}
// Saved text is checked, and a circuit that is running takes it up. Nothing is checked while it is typed.
function applyEdit() {
  if (!brain()) return;
  try {
    codeWarnings = language().read(program(), languageName(), codeFiles()).warnings;
  } catch (e) {
    if (e.line === undefined) throw e;
    codeWarnings = [{ line: e.line, text: e.message }];
    drawCode();
    return;
  }
  if (tab === 'sim' && simOn && !nano?.paused && code?.source !== codeStamp()) runSketch();
  else drawCode();
}
$('csrc').addEventListener('input', e => {
  if (e.inputType?.startsWith('history')) menuStep(e.inputType === 'historyUndo');
  else edited();
});
$('csrc').addEventListener('scroll', scrollCode);
$('csrc').addEventListener('keydown', e => {
  const t = $('csrc'),
    from = t.selectionStart,
    to = t.selectionEnd,
    start = t.value.lastIndexOf('\n', from - 1) + 1;
  e.stopPropagation();
  // keys that belong to an input method while it composes a character
  if (e.isComposing) return;
  markCursor();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key)) {
    e.preventDefault();
    return stepHistory(e.key.toLowerCase() === 'z' && !e.shiftKey);
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    return runSketch();
  }
  const { indent, comment, opens, leaves, braces } = language(),
    mark = comment.trim();
  // the lines the selection touches: where they start and end
  const block = () => {
    const last = to > from && t.value[to - 1] === '\n' ? to - 1 : to,
      at = t.value.indexOf('\n', last);
    return [start, at < 0 ? t.value.length : at];
  };
  const lines = fn => {
    const [, stop] = block(),
      next = t.value.slice(start, stop).split('\n').map(fn).join('\n');
    t.setSelectionRange(start, stop);
    typeCode(next);
    t.setSelectionRange(start, start + next.length);
  };
  const key = e.key.toLowerCase(),
    // AltGr comes as Ctrl with Alt, and types brackets on many keyboards
    mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  // writes over a stretch of the text, then selects
  const put = (a, b, text, selA, selB = selA) => {
    t.setSelectionRange(a, b);
    typeCode(text);
    t.setSelectionRange(selA, selB);
  };
  const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' },
    pair = pairs[e.key],
    before = t.value[from - 1] || '',
    after = t.value[from] || '',
    quote = e.key === '"' || e.key === "'";
  // as in other editors: a closing character that is already there is stepped over, and an opening one brings its
  // partner when nothing it would swallow follows. A quote after a word (don't) or a backslash stays single.
  if (from === to && !mod && /^[)\]}"']$/.test(e.key) && after === e.key) {
    e.preventDefault();
    t.setSelectionRange(from + 1, from + 1);
    closeOffer();
  } else if (
    pair &&
    e.key !== '`' &&
    from === to &&
    !mod &&
    /^[\s)\]},;:]?$/.test(after) &&
    !(
      quote &&
      (before === e.key || before === '\\' || (/\w/.test(before) && !/\b[rbf]{1,2}$/i.test(t.value.slice(0, from))))
    )
  ) {
    e.preventDefault();
    put(from, from, e.key + pair, from + 1);
    openOffer(false); // the pins a function wants, or the file an #include names
  } else if (e.key === 'Backspace' && from === to && !mod && after && pairs[before] === after) {
    e.preventDefault();
    put(from - 1, from + 1, '', from - 1);
    return; // or the indent rule below would take more
  } else if (e.key === 'Home' && !mod && !e.altKey) {
    // first to the start of the text on the line, then to the margin
    e.preventDefault();
    const text = start + /^[ \t]*/.exec(t.value.slice(start))[0].length,
      back = t.selectionDirection === 'backward',
      head = back ? from : to,
      at = head === text ? start : text,
      anchor = e.shiftKey ? (back ? to : from) : at;
    t.setSelectionRange(Math.min(at, anchor), Math.max(at, anchor), at < anchor ? 'backward' : 'forward');
  } else if (pair && from !== to && !mod) {
    // a bracket or a quote typed over a selection goes round it
    e.preventDefault();
    put(from, to, e.key + t.value.slice(from, to) + pair, from + 1, to + 1);
  } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const [a, b] = block(),
      text = t.value.slice(a, b),
      up = e.key === 'ArrowUp';
    if (e.shiftKey) {
      // a copy above or below, and the selection stays with the one in that direction
      const by = up ? 0 : text.length + 1;
      put(a, b, text + '\n' + text, from + by, to + by);
    } else if (up && a > 0) {
      const prev = t.value.lastIndexOf('\n', a - 2) + 1,
        other = t.value.slice(prev, a - 1);
      put(prev, b, text + '\n' + other, from - other.length - 1, to - other.length - 1);
    } else if (!up && b < t.value.length) {
      const next = t.value.indexOf('\n', b + 1),
        stop = next < 0 ? t.value.length : next,
        other = t.value.slice(b + 1, stop);
      put(a, stop, other + '\n' + text, from + other.length + 1, to + other.length + 1);
    }
  } else if (mod && e.shiftKey && key === 'k') {
    e.preventDefault();
    const [a, b] = block();
    if (b < t.value.length) put(a, b + 1, '', a);
    else put(Math.max(0, a - 1), b, '', t.value.lastIndexOf('\n', a - 2) + 1);
  } else if (mod && (e.key === ']' || e.key === '[')) {
    e.preventDefault();
    lines(l => (e.key === '[' ? l.replace(new RegExp(`^ {1,${indent.length}}|^\\t`), '') : indent + l));
  } else if (mod && key === 'l') {
    e.preventDefault();
    const [a, b] = block();
    t.setSelectionRange(a, Math.min(b + 1, t.value.length));
  } else if (mod && key === 'd') {
    // the word under the cursor, then its next appearance
    e.preventDefault();
    if (from === to) {
      const head = /\w*$/.exec(t.value.slice(0, from))[0],
        tail = /^\w*/.exec(t.value.slice(from))[0];
      t.setSelectionRange(from - head.length, from + tail.length);
    } else {
      const word = t.value.slice(from, to),
        next = t.value.indexOf(word, to),
        at = next < 0 ? t.value.indexOf(word) : next;
      t.setSelectionRange(at, at + word.length);
    }
  } else if (mod && (key === 'f' || key === 'h')) {
    e.preventDefault();
    openFind(key === 'h');
    return;
  } else if (e.key === 'Escape') {
    if ($('cfind').hidden) t.blur();
    else closeFind();
    return;
  }
  if (e.key === 'Tab') {
    e.preventDefault();
    if (from === to && !e.shiftKey) typeCode(indent);
    else lines(l => (e.shiftKey ? l.replace(new RegExp(`^ {1,${indent.length}}|^\\t`), '') : indent + l));
  } else if ((e.ctrlKey || e.metaKey) && e.key === '/') {
    e.preventDefault();
    const off = t.value
      .slice(...block())
      .split('\n')
      .every(l => !l.trim() || l.trim().startsWith(mark));
    const rows = t.value.slice(...block()).split('\n'),
      blank = rows.every(l => !l.trim()); // a comment can be started on an empty line
    lines(l =>
      off && !blank
        ? l.replace(mark, '').replace(/^(\s*) (?=\S)/, '$1')
        : l.trim() || blank
          ? l.replace(/^(\s*)/, '$1' + comment)
          : l,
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
for (const kind of ['copy', 'cut'])
  $('csrc').addEventListener(kind, e => {
    const t = $('csrc'),
      at = t.selectionStart;
    if (at !== t.selectionEnd) return;
    const a = t.value.lastIndexOf('\n', at - 1) + 1,
      end = t.value.indexOf('\n', at),
      b = end < 0 ? t.value.length : end + 1;
    e.preventDefault();
    e.clipboardData.setData('text/plain', t.value.slice(a, b).replace(/\n?$/, '\n'));
    if (kind === 'cut') {
      t.setSelectionRange(a, b);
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
    const l = placeOf(+line, codeFiles()).line,
      at =
        $('csrc')
          .value.split('\n')
          .slice(0, l - 1)
          .join('\n').length + (l > 1 ? 1 : 0);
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
  // or the line would be gone without anything having read it
  if ($('cstop').disabled) return toast('Nothing is running to read it. Run the code first.', true);
  if (line && line !== sent.at(-1)) sent.push(line);
  sentAt = sent.length;
  nano?.send($('csend').value + '\n');
  $('csend').value = '';
});
$('inofile').onchange = async () => {
  const f = $('inofile').files[0];
  $('inofile').value = '';
  if (f) openedFile(f.name, (await f.text()).replaceAll('\r\n', '\n'));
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
