// Keys and knobs that are worked in the panel while the circuit runs: keypads and rotary encoders.

const TURN = [
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
]; // one click to the right: the first contact closes, then the second, then they open in that order
let turning = []; // steps still to do: { item, first, second }
const itemsOf = kind => (simNet?.items || []).map((item, at) => ({ ...item, at })).filter(item => item.kind === kind);
function fingers() {
  const pads = new Map();
  for (const key of itemsOf('key')) pads.set(key.ref, [...(pads.get(key.ref) || []), key]);
  const keypads = [...pads].map(
    ([ref, keys]) =>
      `<h4>${ref}</h4><div class="keys">${keys.map(({ index, label }) => `<button data-key="${index}">${esc(label)}</button>`).join('')}</div>`,
  );
  const knobs = itemsOf('encoder').map(
    ({ ref, at }) =>
      `<div class="row turn"><span>${ref}</span><button data-turn="-1" data-at="${at}">${ic('rotate-ccw')}Left</button><button data-turn="1" data-at="${at}">${ic('rotate-cw')}Right</button></div>`,
  );
  return keypads.join('') + knobs.join('');
}
let pressed = null;
function releaseKey() {
  if (pressed !== null) simx?.sim_switch(pressed, 0);
  pressed = null;
}
$('panel').addEventListener('pointerdown', e => {
  const key = e.target.closest('[data-key]')?.dataset.key,
    turn = e.target.closest('[data-turn]')?.dataset;
  if (key !== undefined) {
    releaseKey();
    pressed = +key;
    simx.sim_switch(pressed, 1);
  }
  if (turn) {
    const { index } = simNet.items[turn.at],
      steps = +turn.turn > 0 ? TURN : TURN.map(([a, b]) => [b, a]);
    turning.push(...steps.map(([first, second]) => ({ index, first, second })));
  }
});
addEventListener('pointerup', releaseKey);
addEventListener('pointercancel', releaseKey);
// one step per picture, about as fast as a hand
function turnKnobs() {
  const step = turning.shift();
  if (!step) return;
  simx.sim_switch(step.index, step.first);
  simx.sim_switch(step.index + 1, step.second);
}
