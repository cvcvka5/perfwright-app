// The Checks panel: can this be soldered, and what is wrong.

function findings(list) {
  if (!list.length) return note('ok', 'Nothing to report.');
  return list
    .map((finding, i) => {
      const fix = FIXABLE.includes(finding.code) ? `<br><button data-fix="${i}">Add the part</button>` : '';
      return `<div class="item ${finding.sev}" data-refs="${(finding.refs || []).join(',')}">${ic(SEVERITY_ICON[finding.sev])}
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

addPanel('checks', {
  title: 'Checks',
  icon: 'shield-check',
  html() {
    const rules = drc(doc, cat),
      electrical = erc(doc, cat),
      wiring = lvs(doc, cat);
    const move = doc.board.bread
      ? '<div class="row"><button data-move="perf">Move to perfboard</button></div><p class="fine">When it works on the breadboard, the same parts and nets go on a board for soldering.</p>'
      : '';
    return `${lastOut || ''}${verdict(rules, electrical, wiring)}${move}
      <h4>${ic('ruler')}Board rules (${rules.length})</h4>${findings(rules)}
      <h4>${ic('zap')}Electrical (${electrical.length})</h4>${findings(electrical)}
      <h4>${ic('cable')}Wiring matches the nets</h4>${wiringNote(wiring)}`;
  },
  click(e) {
    const move = e.target.closest('[data-move]');
    if (move) return (changeBoard(move.dataset.move), true);
    const netlist = e.target.closest('[data-netlist]');
    if (netlist) return (answerUpdate(netlist.dataset.netlist), true);
    const fix = e.target.closest('[data-fix]');
    if (!fix) return markParts(e);
    const fixed = applyFix(doc, cat, erc(doc, cat)[+fix.dataset.fix]);
    if (!fixed) toast('No room or no matching supply net next to the pin. Add the part by hand.', true);
    else {
      commitMoved(fixed.doc);
      toast(fixed.note);
    }
    return true;
  },
});
