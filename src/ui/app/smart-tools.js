// The Smart tools that work at once: placement, routing and estimates.

addTool('gen', {
  group: 'Make',
  title: 'Text to circuit',
  text: 'Describe it, get it built',
  icon: 'wand-sparkles',
  colour: INK.a,
  run: () => $('gen').focus(),
});
addTool('place', {
  group: 'Make',
  title: 'Auto-place',
  text: 'Shorter wires, no overlaps',
  icon: 'move',
  colour: INK.info,
  run() {
    keepBefore('auto-place');
    const old = doc,
      placed = autoPlace(doc, cat),
      before = hpwl(doc, cat);
    commit(placed);
    const kept = placed.parts.filter(p => p.fixed).length,
      stayed = kept ? ` ${plural(kept, 'part')} kept in place.` : '';
    const text = `Auto-placed ${plural(placed.parts.length - kept, 'part')}.${stayed} Wirelength ${before} to ${hpwl(placed, cat)} holes. Now press Route.`;
    showResult('move', 'Auto-place', note('ok', `${text}${whatChanged(old)}`));
  },
});

addTool('mounts', {
  group: 'Make',
  title: 'Mounting holes',
  text: 'An M3 screw in each corner',
  icon: 'circle-dot',
  colour: '#a9b7c9',
  run: drillCorners,
});

// stripboard and breadboard have routers of their own, so there is nothing to compare
const onlyPerfboard = run => () => {
  if (boardKind(doc.board) === 'perf') return run();
  const name = doc.board.bread ? 'A breadboard' : 'Stripboard';
  toast(`${name} has one router, and it already looks for the fewest jumpers. Try Auto-place.`, true);
};
const styleName = profile => $('profile').querySelector(`[value="${profile}"]`)?.text || profile;
addTool('cmp', {
  group: 'Improve',
  title: 'Compare routers',
  text: 'Four real routes, ranked',
  icon: 'git-compare-arrows',
  colour: '#c79bff',
  run: onlyPerfboard(() => {
    const results = compareRouters(doc, cat);
    const row = r => [
      styleName(r.profile),
      r.bridges,
      r.wires,
      r.wireLen,
      r.failed,
      r.score,
      `<button data-offer="${r.profile}">Use</button>`,
    ];
    const head = ['Style', 'Bridges', 'Jumpers', 'Wire holes', 'Failed', 'Score', ''];
    showResult('git-compare-arrows', 'Router comparison', table(head, results.map(row)), profile =>
      commit(withRoutes(doc, results.find(r => r.profile === profile).routes)),
    );
  }),
});
addTool('jum', {
  group: 'Improve',
  title: 'Fewer jumpers',
  text: 'Trade wires for bridges',
  icon: 'spline',
  colour: '#f29ad0',
  run: onlyPerfboard(() => {
    const { failed, routes, before, after } = minimizeJumpers(doc, cat);
    if (failed.length)
      return showResult('spline', 'Fewer jumpers', note('warning', 'Could not route every net, so nothing changed.'));
    commit(withRoutes(doc, routes));
    const text = `Jumpers: ${before ? before.wires : '?'} (best compared router) to ${after.wires}. Bridges ${after.bridges}.`;
    showResult('spline', 'Fewer jumpers', note('ok', text));
  }),
});
addTool('fit', {
  group: 'Improve',
  title: 'Smallest board',
  text: 'Which stock size still routes',
  icon: 'minimize-2',
  colour: '#67d3d9',
  run() {
    if (doc.board.bread) return toast('A breadboard comes in two sizes. Move to perfboard to find the smallest.', true);
    const tried = fitBoard(doc, cat),
      best = tried.at(-1);
    const rows = tried.map(r => [`${r.cols} × ${r.rows}`, r.fits ? 'yes' : 'no', r.wires ?? '']);
    const offer = best?.fits
      ? `<button data-offer="best">Use ${best.cols} × ${best.rows}</button>`
      : note('warning', 'Nothing in the stock sizes worked.');
    showResult('minimize-2', 'Smallest board that routes', table(['Size', 'Fits', 'Jumpers'], rows) + offer, () => {
      zoomed = false;
      commit(best.doc);
    });
  },
});

addTool('erc', {
  group: 'Check',
  title: 'Electrical check',
  text: 'LED resistor, clashes, decoupling, levels',
  icon: 'shield-check',
  colour: INK.ok,
  opens: 'checks',
});
addTool('pwr', {
  group: 'Check',
  title: 'Power budget',
  text: 'Load per supply rail',
  icon: 'zap',
  colour: '#ff8a65',
  run() {
    const severity = { OVERLOADED: 'error', tight: 'warning' };
    const rail = r => {
      const load = `Load ${r.loadMa} mA${r.limitMa ? ` of ${r.limitMa} mA` : ''}`;
      const text = `${load}, source ${esc(r.source || 'none')}, ${r.status}. ${r.loads.join(', ')}`;
      return note(
        severity[r.status] || 'ok',
        `<b>${esc(r.net)} · ${r.volts ? r.volts + ' V' : 'voltage not known'}</b>${text}`,
      );
    };
    const rails =
      powerBudget(doc, cat).map(rail).join('') ||
      note(
        'info',
        'No supply net yet. A part counts once its supply pin is on a net such as VCC or 5V. A board fed by USB, and parts driven from its pins, are not counted.',
      );
    const caveat =
      'Currents are typical values for each kind of part, not datasheet limits. Treat them as a first estimate.';
    showResult('zap', 'Power budget', note('info', caveat) + rails);
  },
});
addTool('mcu', {
  group: 'Check',
  title: 'MCU pin check',
  text: 'Boot and serial pin traps',
  icon: 'microchip',
  colour: '#5ad1a8',
  run: () => showResult('microchip', 'MCU pin check', findings(mcuPinCheck(doc, cat))),
});
addTool('score', {
  group: 'Check',
  title: 'Design score',
  text: '0 to 100 with reasons',
  icon: 'gauge',
  colour: '#ffa94d',
  run() {
    const { total, parts, fill, st } = score(doc, cat);
    const colour = total > 79 ? INK.ok : total > 49 ? INK.a : INK.bad;
    const ring = (stroke, more = '') =>
      `<circle cx="50" cy="50" r="42" fill="none" stroke="${stroke}" stroke-width="10" ${more}/>`;
    const dial = `<svg viewBox="0 0 100 100" role="img" aria-label="Score ${total} of 100">${ring(INK.s3)}
      ${ring(colour, `stroke-linecap="round" stroke-dasharray="${total * 2.64} 264" transform="rotate(-90 50 50)"`)}
      <text x="50" y="52" font-size="27" text-anchor="middle" dominant-baseline="middle" fill="${INK.t}">${total}</text></svg>`;
    const lost = Object.entries(parts).filter(([, points]) => points);
    const reasons = lost.length ? lost.map(([why, points]) => [why, points.toFixed(1)]) : [['No deductions']];
    const facts = `Board fill ${fill} %. ${plural(st.bridges, 'bridge')}, ${plural(st.wires, 'jumper')}.`;
    const html = `<div class="scorebox">${dial}<div>out of 100</div></div>${table(null, reasons)}<p class="fine">${facts}</p>`;
    showResult('gauge', 'Design score', html);
  },
});

addTool('guide', {
  group: 'Bench',
  title: 'Build order',
  text: 'Solder and test step by step',
  icon: 'list-checks',
  colour: '#b6c65a',
  opens: 'guide',
});
