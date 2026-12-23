// The wire cut sheet: every jumper with its length and colour, to cut before soldering. Ticks are the same as in Build.

addTool('wires', {
  group: 'Bench',
  title: 'Wires to cut',
  text: 'Jumpers and leads, to length',
  icon: 'scissors',
  colour: '#f29ad0',
  html() {
    const { wires: jumpers, leads, totals } = cutList(doc, cat),
      wires = [...jumpers, ...leads];
    if (!wires.length) return note('info', 'This board has no jumper wires.');
    const longest = Math.max(...wires.map(wire => wire.cut));
    const row = ({ label, net, cut, colour, a, b, pad, ref, name }, i) =>
      `<button class="cutwire" data-wire="${i}"><b>${label}</b>
        <span><i style="width:${(cut / longest) * 100}%;background:${colour.hex}"></i>
        <small>${esc(net || 'no net')}, ${pad ? `pad (${pad}) to ${ref} ${esc(name)}` : `(${a}) to (${b})`}</small></span><em>${cut} mm</em></button>`;
    const sums = totals.map(({ colour, mm }) => `${(mm / 10).toFixed(0)} cm ${colour}`).join(', ');
    return `<p class="fine">Cut them all first. The length includes ${bareEnds(doc)} mm to strip at each end. Solid wire of 0.5 mm (AWG 24) suits signals, 0.6 mm (AWG 22) or more suits supplies.</p>
      ${wires.map(row).join('')}<p class="fine">You need ${sums}.</p>
      <div class="row"><button class="primary" data-cutsheet>${ic('printer')}Print the sheet to cut on</button>
      ${leads.length ? `<button data-wiring>${ic('download')}Wiring diagram (SVG)</button>` : ''}</div>`;
  },
  click(e) {
    if (e.target.closest('[data-cutsheet]')) return printSheets(cutSheet(doc, projectName(), cat));
    if (e.target.closest('[data-wiring]'))
      return saveNow({ name: 'wiring.svg', text: svg(doc, cat, { cell: 24, tray: true }) });
    const list = cutList(doc, cat),
      wire = [...list.wires, ...list.leads][e.target.closest('[data-wire]')?.dataset.wire];
    if (!wire) return;
    setTab('guide');
    goStep(steps().findIndex(step => step.key === wire.key));
  },
});
