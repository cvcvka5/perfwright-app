// The Checks panel: can this be soldered, and what is wrong. A click on a finding shows where it comes from.

let checksFound = [], // every finding in the panel, in order
  shownCause = null; // the one marked on the board: { said, cause }

function findings(list) {
  if (!list.length) return note('ok', 'Nothing to report.');
  return list
    .map(finding => {
      const n = checksFound.push(finding) - 1;
      const fix = FIXABLE.includes(finding.code) ? `<br><button data-fix="${n}">Add the part</button>` : '';
      const shown = shownCause?.said === finding.msg ? ' shown' : '';
      return `<div class="item ${finding.sev}${shown}" data-finding="${n}" tabindex="0" role="button" title="Show where this is on the board. Right-click to ignore it.">${ic(SEVERITY_ICON[finding.sev])}
        <div><b>${finding.code.replace(/-/g, ' ')}</b>${esc(finding.msg)}${fix}</div></div>`;
    })
    .join('');
}
// one line that answers "can I solder this?"
function verdict(rules, electrical, wiring) {
  if (!doc.parts.length) return '';
  const count = sev => [...rules, ...electrical].filter(x => x.sev === sev).length;
  const errors = count('error'),
    warnings = count('warning');
  const say = (sev, head, text) => note(sev, `<b class="verdict">${head}</b>${text}`);
  const bread = doc.board.bread;
  if (errors)
    return say('error', `${plural(errors, 'error')} to fix`, `Fix these before you ${bread ? 'build' : 'solder'}.`);
  if (doc.nets.length && !wiring.ok) return say('warning', 'Not fully wired', 'Press Route to lay the copper.');
  if (warnings) return say('warning', `${plural(warnings, 'thing')} to look at`, 'It can be built. Read these first.');
  const ready = bread ? 'Ready to plug in' : 'Ready to solder';
  return say('ok', ready, 'No errors or warnings.<br><button data-s="guide">Start the build</button>');
}
function wiringNote({ ok, matched, opens, shorts }) {
  if (!doc.nets.length) return note('info', 'No nets yet. Click one pin, then another.');
  const text = `${matched}/${doc.nets.length} nets match, ${opens.length} open, ${shorts.length} short`;
  return note(ok ? 'ok' : 'error', text);
}

// what was ignored stays in reach, so it can be brought back
function ignoredList() {
  if (!doc.ignored) return '';
  return `<h4>${ic('eye-off')}Ignored (${doc.ignored.length})</h4>${doc.ignored
    .map((key, i) => {
      const [code, said] = key.split('|');
      return `<div class="item info">${ic('eye-off')}<div><b>${esc(code.replace(/-/g, ' '))}</b>${esc(said ?? 'All of this kind')}<br><button data-restore="${i}">Restore</button></div></div>`;
    })
    .join('')}`;
}
$('panel').addEventListener('contextmenu', e => {
  const row = e.target.closest('[data-finding]');
  if (!row) return;
  e.preventDefault();
  const found = checksFound[+row.dataset.finding],
    kind = found.code.replace(/-/g, ' ');
  // an error can stop a board working, so it takes a second yes
  const drop = key => () => {
    if (found.sev === 'error' && !confirm(`This is an error, and the board may not work. Ignore it anyway?`)) return;
    commit(ignore(doc, key));
  };
  menuFrom = row;
  openMenu(e, kind, [
    entry('Ignore this one', 'eye-off', drop(findingKey(found))),
    entry(`Ignore all “${kind}”`, 'eye-off', drop(found.code)),
  ]);
});

addPanel('checks', {
  title: 'Checks',
  icon: 'shield-check',
  drawOnBoard: drawCause,
  html() {
    const rules = notIgnored(doc, drc(doc, cat)),
      electrical = notIgnored(doc, erc(doc, cat)),
      wiring = lvs(doc, cat);
    checksFound = [];
    // a finding that was fixed takes its mark with it
    if (shownCause && ![...rules, ...electrical].some(f => f.msg === shownCause.said)) shownCause = null;
    const move = doc.board.bread
      ? '<div class="row"><button data-move="perf">Move to perfboard</button></div><p class="fine">When it works on the breadboard, the same parts and nets go on a board for soldering.</p>'
      : '';
    return `${lastOut || ''}${verdict(rules, electrical, wiring)}${move}
      <h4>${ic('ruler')}Board rules (${rules.length})</h4>${findings(rules)}
      <h4>${ic('zap')}Electrical (${electrical.length})</h4>${findings(electrical)}
      <h4>${ic('cable')}Wiring matches the nets</h4>${wiringNote(wiring)}${ignoredList()}`;
  },
  click(e) {
    const move = e.target.closest('[data-move]');
    if (move) return (changeBoard(move.dataset.move), true);
    const netlist = e.target.closest('[data-netlist]');
    if (netlist) return (answerUpdate(netlist.dataset.netlist), true);
    const back = e.target.closest('[data-restore]');
    if (back) return (commit(restore(doc, doc.ignored[+back.dataset.restore])), true);
    const fix = e.target.closest('[data-fix]');
    if (!fix) return showCause(e);
    const fixed = applyFix(doc, cat, checksFound[+fix.dataset.fix]);
    if (!fixed) toast('No room or no matching supply net next to the pin. Add the part by hand.', true);
    else {
      commitMoved(fixed.doc);
      toast(fixed.note);
    }
    return true;
  },
});

// Marks what causes a finding and brings it into view; a second click takes the mark away.
function showCause(e) {
  const item = e.target.closest('[data-finding]');
  if (!item) return false;
  const finding = checksFound[item.dataset.finding];
  shownCause = shownCause?.said === finding.msg ? null : { said: finding.msg, cause: causeOf(doc, cat, finding) };
  hl = shownCause?.cause.refs ?? [];
  if (view === 'schematic') setView('top');
  render();
  S()?.querySelector('#cause > *')?.scrollIntoView({ block: 'center', inline: 'center' });
  return true;
}
function drawCause(s) {
  if (!shownCause) return;
  const { pins, cells, lines, gaps } = shownCause.cause,
    at = c => cx(c[0]) + ',' + cy(c[1]),
    ring = ([x, y], r) => `<circle cx="${cx(x)}" cy="${cy(y)}" r="${CELL * r}"/>`,
    line = (points, more = '') => `<polyline points="${points.map(at).join(' ')}" ${more}/>`;
  const g = document.createElementNS(NS, 'g');
  g.id = 'cause';
  g.setAttribute('pointer-events', 'none');
  g.innerHTML = `<g fill="none" stroke="${INK.bad}" stroke-width="${CELL * 0.14}" stroke-linecap="round" stroke-linejoin="round">${[
    ...lines.map(points => line(points, `stroke-width="${CELL * 0.34}" opacity=".75"`)),
    ...gaps.map(points => line(points, `stroke-dasharray="${CELL * 0.3} ${CELL * 0.3}"`)),
    ...cells.map(c => ring(c, 0.55)),
    ...pins.map(p => ring([p.x, p.y], 0.4)),
  ].join('')}</g>`;
  s.appendChild(g);
}
$('panel').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-finding]')) {
    e.preventDefault();
    e.stopPropagation();
    showCause(e);
  }
});
// F8 walks the findings, like the errors in a code editor
function stepFinding(by) {
  if (tab !== 'checks') setTab('checks');
  const items = [...$('panel').querySelectorAll('[data-finding]')];
  if (!items.length) return toast('Nothing to fix.');
  const at = items.findIndex(item => item.classList.contains('shown')),
    next = at < 0 ? (by > 0 ? 0 : items.length - 1) : (at + by + items.length) % items.length;
  if (next !== at) items[next].click(); // a click on the shown one would hide it
}
