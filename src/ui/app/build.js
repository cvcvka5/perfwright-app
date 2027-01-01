// Build: the soldering and test steps, one at a time.

let buildAt = 0,
  resetAsked = false; // the ticks go on the second press, as Undo does not bring them back
const steps = (good = benchVolts()) => [...guide(doc, cat).steps, ...testPlan(doc, cat, good)];
const isDone = s => (doc.done || []).includes(s.key);
function setDone(s, on) {
  const set = new Set(doc.done || []);
  on ? set.add(s.key) : set.delete(s.key);
  doc = { ...doc, done: [...set] };
  save();
}
function goStep(i) {
  const all = steps();
  buildAt = Math.max(0, Math.min(all.length - 1, i));
  setView(all[buildAt].side === 'solder' ? 'bottom' : 'top');
  render();
  bringMarksIntoView();
  $('side').querySelector('.step.now')?.scrollIntoView({ block: 'nearest' });
  sayStep(all[buildAt]);
}
function finishStep() {
  const all = steps();
  setDone(all[buildAt], true);
  const next = all.findIndex((s, i) => i > buildAt && !isDone(s));
  goStep(next < 0 ? buildAt + 1 : next);
}
// the next step still to do, round from the end to the start
function nextOpenStep() {
  const all = steps(),
    later = all.findIndex((s, i) => i > buildAt && !isDone(s)),
    at = later < 0 ? all.findIndex(s => !isDone(s)) : later;
  if (at >= 0) goStep(at);
}
function openBuild() {
  resetAsked = false;
  // Enter marks the step done, not the button that brought us here
  if (document.activeElement?.closest('#modes, header, #tabs')) document.activeElement.blur();
  const all = steps();
  const first = all.findIndex(s => !isDone(s));
  goStep(first < 0 ? all.length - 1 : first);
}

function buildPanel() {
  if (!doc.parts.length)
    return note('info', 'Place some parts and the soldering order appears here, one step at a time.');
  const all = steps();
  buildAt = Math.min(buildAt, all.length - 1);
  const cur = all[buildAt],
    n = all.filter(isDone).length;
  const part = cur.ref && doc.parts.find(p => p.ref === cur.ref);
  return (
    `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${all.length}" aria-valuenow="${n}"><i style="width:${(n / all.length) * 100}%"></i></div>
    <div class="nowcard"><small>Step ${buildAt + 1} of ${all.length} · ${cur.phase} · ${cur.side === 'solder' ? 'solder side (mirrored)' : 'component side'}</small>
      ${part ? `<div class="hero">${thumb(cat.get(part.id), 300, 120, part.value)}</div>` : ''}<p>${esc(cur.text)}</p>${cur.tip ? `<p class="tip">${ic('info')}<span>${esc(cur.tip)}</span></p>` : ''}${cur.phase === 'Power on' && cur.net ? meterRow(cur.net) : cur.phase === 'Before power' && !doc.board.bread ? `<p><button class="link" data-s="photo">Compare your board with the plan</button></p>` : ''}
      ${n === all.length ? note('ok', 'All steps done. The board is built and tested.') : ''}
      <div class="row"><button data-b="prev" title="Previous step (←)" aria-label="Previous step" ${buildAt ? '' : 'disabled'}>${ic('arrow-left')}</button><button class="primary" data-b="done">${ic('check')}${isDone(cur) ? 'Done, next' : 'Mark done'}</button><button data-b="next" title="Next step (→)" aria-label="Next step" ${buildAt < all.length - 1 ? '' : 'disabled'}>${ic('arrow-right')}</button></div>
      ${all.slice(0, buildAt).some(s => !isDone(s)) ? `<p><button class="link" data-b="earlier">Mark all earlier steps done</button></p>` : ''}
      <small><span class="keyhint"><kbd>←</kbd> <kbd>→</kbd> move, <kbd>Enter</kbd> done, <kbd>N</kbd> next to do. </span>${n} of ${all.length} done.${n ? ` <button class="link" data-b="reset">${resetAsked ? 'Press again to reset' : 'Reset'}</button>` : ''}</small>${canSpeak ? `<label class="knob aloud"><input type="checkbox" data-aloud ${aloud ? 'checked' : ''}>Read each step aloud</label>` : ''}</div>` +
    (split ? '' : stepList(all))
  );
}

const STEP_IC = {
  Prepare: 'grid-3x3',
  'Mounting holes': 'circle-dot',
  'Track cuts': 'scissors',
  'Solder bridges': 'spline',
  Parts: 'microchip',
  'Jumper wires': 'cable',
  'Case parts': 'box',
  'Flying leads': 'cable',
  Test: 'activity',
  'Before power': 'shield-check',
  'Power on': 'zap',
};
function stepList(all) {
  let phase = '';
  return all
    .map((s, i) => {
      const h = s.phase !== phase ? `<h4>${(phase = s.phase)}</h4>` : '';
      const p = s.ref && doc.parts.find(q => q.ref === s.ref);
      return (
        h +
        `<div class="step${i === buildAt ? ' now' : ''}${isDone(s) ? ' done' : ''}" data-at="${i}" role="button" tabindex="0"><input type="checkbox" data-g="${i}" ${isDone(s) ? 'checked' : ''} aria-label="Step ${i + 1} done"><span class="art">${p ? thumb(cat.get(p.id), 54, 38, p.value) : ic(STEP_IC[s.phase] || 'wrench')}</span><span>${esc(s.text)}</span></div>`
      );
    })
    .join('');
}
const buildSide = () => (doc.parts.length ? stepList(steps()) : '');
function decorateBuild(s) {
  if (!doc.parts.length) return;
  const all = steps();
  const cur = all[Math.min(buildAt, all.length - 1)];
  const placed = new Set(all.filter(x => x.ref && isDone(x)).map(x => x.ref));
  const placing = cur.phase === 'Prepare' || !!cur.ref;
  for (const g of s.querySelectorAll('[data-ref]'))
    g.setAttribute(
      'opacity',
      g.dataset.ref === cur.ref ? 1 : !placing ? 0.55 : placed.has(g.dataset.ref) ? 0.65 : 0.12,
    );
  const o = [],
    amber = '#ffcc4d';
  const ring = (x, y, r = 0.42) =>
    `<circle cx="${cx(x)}" cy="${cy(y)}" r="${CELL * r}" fill="none" stroke="${amber}" stroke-width="${Math.max(2, CELL * 0.14)}"/>`;
  const tag = (x, y, text) => {
    const font = Math.max(CELL * 0.48, 10), // readable on a phone too
      w = text.length * font * 0.63 + 8,
      width = doc.board.cols * CELL,
      left = Math.max(1, Math.min(width - w - 1, cx(x) - w / 2)),
      above = cy(y) - CELL * 0.65 - font * 1.67,
      top = above < 0 ? cy(y) + CELL * 0.65 : above;
    return `<g><rect x="${left}" y="${top}" width="${w}" height="${font * 1.67}" rx="4" fill="${INK.bg}" stroke="${amber}"/><text x="${left + w / 2}" y="${top + font * 1.15}" text-anchor="middle" font-size="${font}" fill="#fff">${esc(text)}</text></g>`;
  };
  const line = pts =>
    `<polyline points="${pts.map(c => cx(c[0]) + ',' + cy(c[1])).join(' ')}" fill="none" stroke="${amber}" stroke-width="${CELL * 0.34}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const marks = marksOf(cur, doc, cat);
  if (marks.line) o.push(line(marks.line));
  for (const { x, y, text, big } of marks.points) o.push(ring(x, y, big ? 0.55 : 0.42), text ? tag(x, y, text) : '');
  overlay(s).innerHTML = o.join('');
}

addPanel('guide', {
  title: 'Build',
  icon: 'list-checks',
  takesBoard: true,
  html: buildPanel,
  side: buildSide,
  drawOnBoard: decorateBuild,
  open: () => (doc.parts.length ? openBuild() : render()),
  close() {
    hush();
    setView('top');
  },
  click(e) {
    if (e.target.dataset.aloud !== undefined) {
      setAloud(e.target.checked);
      if (e.detail) e.target.blur(); // after a mouse click the step keys and a foot pedal go on working
      return true;
    }
    const box = e.target.dataset.g,
      action = e.target.closest('[data-b]')?.dataset.b,
      at = e.target.closest('[data-at]')?.dataset.at;
    if (action !== 'reset') resetAsked = false;
    if (box !== undefined) {
      setDone(steps()[box], e.target.checked);
      render();
    } else if (action === 'prev') goStep(buildAt - 1);
    else if (action === 'next') goStep(buildAt + 1);
    else if (action === 'done') finishStep();
    else if (action === 'earlier') {
      for (const s of steps().slice(0, buildAt)) setDone(s, true);
      render();
    } else if (action === 'reset' && !resetAsked) {
      resetAsked = true;
      render();
    } else if (action === 'reset') {
      resetAsked = false;
      doc = { ...doc, done: [] };
      save();
      goStep(0);
    } else if (at !== undefined) goStep(+at);
    else return false;
    return true;
  },
  boardClick(e) {
    const ref = e.target.closest('[data-ref]')?.dataset.ref,
      i = steps().findIndex(step => ref && step.ref === ref);
    if (i >= 0) goStep(i);
  },
  key(e) {
    // Alt+Left goes back in the browser, and the other shortcuts are not ours either
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    // a step in the list that has the focus is opened, not ticked off
    const row = e.target.closest?.('.step[data-at]');
    if (row && e.target === row && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      goStep(+row.dataset.at);
      document.querySelector('.step.now')?.focus();
      return true;
    }
    // a foot pedal or a presentation remote sends Page Down and Page Up
    const ticks =
      e.key === 'PageDown' ||
      (e.key === 'Enter' && !e.target.closest?.('button, a, summary, [role="button"], [role="tab"]'));
    // a key or pedal that is held down would tick off steps that nobody has done
    if (ticks && e.repeat) e.preventDefault();
    else if (ticks) finishStep();
    else if (e.key === 'ArrowRight') goStep(buildAt + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') goStep(buildAt - 1);
    else if (e.key.toLowerCase() === 'n') nextOpenStep();
    else return false;
    e.preventDefault();
    return true;
  },
});
