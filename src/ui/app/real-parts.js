// Test with real parts: how far each net can drift when values are off by their tolerance.

let driftOut = null,
  driftBusy = 0,
  driftKey = '';
const percent = share => `${(share * 100).toFixed(0)} %`;
const sayRead = (value, unit) =>
  unit === 'V'
    ? `${value.toFixed(2)} V`
    : value >= 1000
      ? `${(value / 1000).toFixed(2)} kHz`
      : `${value.toFixed(value < 10 ? 2 : 0)} Hz`;
addTool('real', {
  group: 'Check',
  title: 'Real part values',
  text: 'What tolerances do to this circuit',
  icon: 'sliders-horizontal',
  colour: '#67d3d9',
  open() {
    if (driftKey !== circuitKey()) this.start();
  },
  html() {
    const { resistor, capacitor, supply } = TOLERANCE;
    const about = `<p class="fine">No part has exactly its printed value. This simulates your circuit with resistors off by ${percent(resistor)}, capacitors by ${percent(capacitor)} and supplies by ${percent(supply)}, first one at a time and then all in the worst direction.</p>`;
    if (driftBusy) return about + note('info', `Simulating, ${percent(driftBusy)}`);
    if (driftKey !== circuitKey())
      return `${about}<div class="row"><button class="primary" data-real-go>${ic('play')}Test this circuit</button></div>`;
    return about + (driftOut || '');
  },
  click(e) {
    if (e.target.closest('[data-real-go]')) this.start();
  },
  async start() {
    if (driftBusy) return;
    driftBusy = 0.01;
    driftKey = circuitKey();
    render();
    await loadBench();
    const found = await patiently(tolerances(doc, cat, benchRun), done => (driftBusy = done));
    driftBusy = 0;
    if (found) driftOut = this.answer(found);
    render();
  },
  answer({ error, rows, unread, skipped, runs }) {
    if (error) return note('warning', esc(error));
    const names = who =>
      who
        .slice(0, 2)
        .map(name => esc(name))
        .join(', ');
    const list = rows.map(({ nets, unit, usual, low, high, blame }) => [
      nets.map(esc).join(', '),
      sayRead(usual, unit),
      `${sayRead(low, unit)} to ${sayRead(high, unit)}`,
      names(blame),
    ]);
    const stops = rows.filter(row => row.stops).flatMap(row => row.nets);
    return [
      stops.length
        ? note(
            'warning',
            `<b>It may stop switching</b>With some values in range, ${esc(stops.join(', '))} no longer moves.`,
          )
        : '',
      rows.length
        ? table(['Net', 'Printed values', 'Real parts', 'Mostly due to'], list)
        : note('ok', 'No net depends on the exact value of a part.'),
      unread.length
        ? note('info', `${esc(unread.join(', '))}: too slow or too irregular to give a frequency for.`)
        : '',
      skipped.length ? note('warning', `Not simulated: ${skipped.join(', ')}. Nets they drive may differ.`) : '',
      `<p class="fine">${runs} simulations. Chips, transistors and LEDs are kept the same in all of them. For less drift, use a part with a tighter tolerance where the last column points.</p>`,
    ].join('');
  },
});
