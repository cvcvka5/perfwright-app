// The fault finder: names the fault that explains the readings.

let faultOut = null,
  faultNet = '', // the net being measured, ringed on the board
  faultStep = -1, // which net the guide is at, -1 when the table is used on its own
  faultBusy = 0,
  faultKey = '';
addTool('fault', {
  group: 'Bench',
  title: 'Fault finder',
  text: 'Compare meter readings with a good board',
  icon: 'stethoscope',
  colour: '#ff8a65',
  open() {
    if (faultKey !== circuitKey()) {
      faultOut = null;
      faultKey = circuitKey();
    }
  },
  drawOnBoard(s) {
    if (!faultNet || view === 'schematic') return;
    const at = id => allPins(doc, cat).find(p => p.id === id),
      red = at(doc.nets.find(n => n.name === faultNet)?.pins[0]),
      black = at(doc.nets.find(n => isGround(n.name))?.pins[0]);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('pointer-events', 'none');
    g.setAttribute('class', 'probes');
    g.innerHTML = [
      [black, '#111', 'black'],
      [red, '#ff3b30', 'red'],
    ]
      .map(([p, colour]) =>
        p
          ? `<circle cx="${cx(p.x)}" cy="${cy(p.y)}" r="${CELL * 0.75}" fill="none" stroke="#fff" stroke-width="${CELL * 0.34}"/><circle cx="${cx(p.x)}" cy="${cy(p.y)}" r="${CELL * 0.75}" fill="none" stroke="${colour}" stroke-width="${CELL * 0.2}"/>`
          : '',
      )
      .join('');
    s.appendChild(g);
  },
  // the row being typed in shows its two probe points on the board
  focus(net) {
    if (net === faultNet) return;
    faultNet = net;
    S()?.querySelector('.probes')?.remove();
    if (S()) this.drawOnBoard(S());
  },
  html() {
    if (!doc.nets.length) return note('info', 'Open a wired board first.');
    if (faultKey !== circuitKey()) this.open();
    const good = benchVolts(),
      ground = doc.nets.find(n => isGround(n.name));
    if (!good)
      return benchKey === circuitKey()
        ? note(
            'warning',
            'This board cannot be simulated, so there is nothing to compare with. It needs a supply and a net called GND.',
          )
        : note('info', 'Working out what each net should read.');
    const readings = readingsNow(),
      nets = Object.keys(good).filter(n => n !== ground?.name),
      pin = n => doc.nets.find(q => q.name === n)?.pins[0];
    return `<p class="fine">Power the board and put the black probe on ${ground ? `${ground.pins[0]} (${esc(ground.name)})` : 'ground'}. Click a box in <b>You read</b>: the board rings where the black and red probes go. A row turns green when your reading matches, amber when it is close and red when it is wrong. Two or three readings are often enough.</p>
      ${guideCard(nets, good, readings, pin)}
      <table class="meter"><tr><th>Net</th><th>Red probe on</th><th>Good board</th><th>You read</th></tr>${nets.map(n => `<tr class="${verdictOf(good[n], readings[n])}"><td>${esc(n)}</td><td>${pin(n)}</td><td>${sayVolts(good[n])}</td><td><input data-read="${esc(n)}" value="${readings[n] === 'moving' ? '' : (readings[n] ?? '')}" inputmode="decimal" placeholder="V" aria-label="Voltage on ${esc(n)}"><label title="The reading keeps changing"><input type="checkbox" data-moving="${esc(n)}" ${readings[n] === 'moving' ? 'checked' : ''}>moves</label></td></tr>`).join('')}</table>
      ${benchGood.skipped.length ? note('warning', `Not simulated: ${benchGood.skipped.join(', ')}. Readings on nets they drive cannot be compared.`) : ''}
      <div class="row"><button class="primary" data-find ${faultBusy ? 'disabled' : ''}>${ic('stethoscope')}${faultBusy ? `Trying faults, ${Math.round(faultBusy * 100)} %` : 'Find the fault'}</button><button data-forget>Clear</button></div>${faultOut || ''}`;
  },
  click(e) {
    const step = e.target.closest('[data-step]')?.dataset.step;
    if (step !== undefined) {
      faultStep = +step;
      render();
      const input = $('panel').querySelector('#fault-step');
      if (input) input.focus();
      else this.focus('');
      return;
    }
    if (e.target.closest('[data-find]')) this.find();
    else if (e.target.closest('[data-forget]')) {
      doc = { ...doc, readings: {} };
      save();
      faultOut = null;
      render();
    }
  },
  change(e) {
    const el = e.target;
    if (el.dataset.read !== undefined) {
      setReading(el.dataset.read, parseVolts(el.value));
      // the guide is drawn again, so that it says at once how the reading compares
      const row = el.closest('tr');
      if (row) row.className = verdictOf(benchGood?.volts[el.dataset.read], readingsNow()[el.dataset.read]);
      else render();
      const box = $('panel').querySelector(`[data-moving="${CSS.escape(el.dataset.read)}"]`);
      if (box) box.checked = false;
    }
    if (el.dataset.moving !== undefined) {
      setReading(el.dataset.moving, el.checked ? 'moving' : null);
      const box = $('panel').querySelector(`[data-read="${CSS.escape(el.dataset.moving)}"]`);
      if (box) box.value = '';
    }
  },
  async find() {
    if (faultBusy) return;
    const readings = Object.fromEntries(Object.entries(readingsNow()).filter(([n]) => benchGood?.volts[n]));
    if (!Object.keys(readings).length) return toast('Type at least one reading first.', true);
    faultOut = null;
    faultBusy = 0.01;
    render();
    const found = await patiently(findFault(doc, cat, readings, benchRun), done => (faultBusy = done));
    faultBusy = 0;
    if (found) faultOut = this.answer(found);
    render();
  },
  answer(r) {
    if (r.error) return note('error', esc(r.error));
    if (r.healthy)
      return note(
        'ok',
        '<b>These readings match a working board</b>If it still misbehaves, measure the other nets, or suspect a part that is not simulated.',
      );
    const chips = r.chips.length
      ? note(
          'info',
          `Also check the supply joints of each chip, because a chip without power misbehaves unpredictably: ${r.chips.map(c => c.pins.join(' and ')).join('; ')}.`,
        )
      : '';
    if (!r.found.length)
      return (
        note(
          'warning',
          '<b>No single fault explains this</b>There may be two faults, a dead part, or a slip in a reading. Measure the supply first.',
        ) + chips
      );
    return (
      `<h4>${ic('stethoscope')}Most likely first</h4>` +
      r.found
        .map(
          (f, i) =>
            `<div class="item ${i ? '' : 'warning'}" data-refs="${[...new Set(f.refs)].join(',')}">${ic(i ? 'circle-dot' : 'target')}<div><b>${f.score < 0.05 ? 'Fits every reading' : 'Close, but not exact'}</b>${f.texts.slice(0, 6).map(esc).join('<br>')}${f.texts.length > 6 ? `<br>and ${f.texts.length - 6} more that would read the same` : ''}${
              [...new Set(f.refs)].length
                ? `<div class="row">${[...new Set(f.refs)]
                    .slice(0, 3)
                    .map(r => `<button data-redo="${r}">Redo ${r}</button>`)
                    .join('')}</div>`
                : ''
            }</div></div>`,
        )
        .join('') +
      (r.next ? note('info', `<b>Measure ${esc(r.next)} next</b>It tells these apart best.`) : '') +
      chips
    );
  },
});
// how a reading compares with the good board
function verdictOf(good, read) {
  if (!good || read === undefined || read === null) return '';
  if (read === 'moving') return good.max - good.min < 0.1 ? 'read-bad' : 'read-ok';
  const off = Math.max(0, good.min - read, read - good.max);
  return off <= 0.2 ? 'read-ok' : off <= 0.6 ? 'read-near' : 'read-bad';
}
$('panel').addEventListener('focusin', e => {
  if (e.target.dataset.read !== undefined) TOOLS[toolPanel]?.focus?.(e.target.dataset.read);
});
// one net at a time: where the probes go, what to expect, one box to type in
function guideCard(nets, good, readings, pin) {
  if (faultStep < 0 || faultStep >= nets.length)
    return `<div class="row"><button data-step="0">${ic('list-checks')}Guide me, one net at a time</button></div>`;
  const net = nets[faultStep],
    verdict = verdictOf(good[net], readings[net]),
    said = {
      'read-ok': 'Matches.',
      'read-near': 'Close. Check the joint and the meter range.',
      'read-bad': 'Wrong. Look at this net first.',
    }[verdict];
  return `<div class="faultstep ${verdict}">
    <p><b>Step ${faultStep + 1} of ${nets.length}: net ${esc(net)}</b></p>
    <p>Black probe on the black ring, red probe on the red ring (${pin(net)}). A good board reads <b>${sayVolts(good[net])}</b>.</p>
    <label>You read <input id="fault-step" data-read="${esc(net)}" value="${readings[net] === 'moving' ? '' : (readings[net] ?? '')}" inputmode="decimal" placeholder="V" aria-label="Reading for this step"></label>
    <p class="said" role="status">${said ?? ''}</p>
    <div class="row">${faultStep ? `<button data-step="${faultStep - 1}">Back</button>` : ''}<button class="primary" data-step="${faultStep + 1}">${faultStep + 1 < nets.length ? 'Next net' : 'Finish'}</button><button data-step="-1">Close guide</button></div>
  </div>`;
}
