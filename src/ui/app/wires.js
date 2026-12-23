// The wire cut sheet: every jumper with its length and colour, to cut before soldering. Ticks are the same as in Build.

addTool('wires', {
  group: 'Bench',
  title: 'Wires to cut',
  text: 'Length and colour of every jumper',
  icon: 'scissors',
  colour: '#f29ad0',
  html() {
    const { wires, totals } = cutList(doc);
    if (!wires.length) return note('info', 'This board has no jumper wires.');
    const longest = Math.max(...wires.map(wire => wire.cut));
    const row = ({ label, net, cut, colour, a, b }, i) =>
      `<button class="cutwire" data-wire="${i}"><b>${label}</b>
        <span><i style="width:${(cut / longest) * 100}%;background:${colour.hex}"></i>
        <small>${esc(net || 'no net')}, (${a}) to (${b})</small></span><em>${cut} mm</em></button>`;
    const sums = totals.map(({ colour, mm }) => `${(mm / 10).toFixed(0)} cm ${colour}`).join(', ');
    return `<p class="fine">Cut them all first. The length includes ${bareEnds(doc)} mm to strip at each end. Solid wire of 0.5 mm (AWG 24) suits signals, 0.6 mm (AWG 22) or more suits supplies.</p>
      ${wires.map(row).join('')}<p class="fine">You need ${sums}.</p>
      <div class="row"><button class="primary" data-cutsheet>${ic('printer')}Sheet to cut on, 1:1</button></div>`;
  },
  click(e) {
    if (e.target.closest('[data-cutsheet]')) return exportAs('cuts');
    const wire = cutList(doc).wires[e.target.closest('[data-wire]')?.dataset.wire];
    if (!wire) return;
    setTab('guide');
    goStep(steps().findIndex(step => step.key === wire.key));
  },
});
