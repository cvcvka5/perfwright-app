// The inputs of the simulator: every switch, button, key, knob and measured value of the circuit in one table.

const isSwitch = item => /button|spdt|dip/.test(item.kind);
const switchKey = item => (item.kind === 'dip' ? `${item.ref}:${item.way}` : item.ref);
const itemsOf = kind => (simNet?.items || []).map((item, at) => ({ ...item, at })).filter(item => item.kind === kind);

// opens or closes every way of the switch that goes by this name
function setSwitch(name, on) {
  simState[name] = on;
  for (const item of simNet.items.filter(item => isSwitch(item) && switchKey(item) === name)) {
    if (item.kind !== 'spdt') simx.sim_switch(item.index, on ? 1 : 0);
    else {
      simx.sim_switch(item.index, on ? 0 : 1);
      simx.sim_switch(item.index + 1, on ? 1 : 0);
    }
  }
}
// a click on a switch on the board; a DIP switch closes one way at a time, then all open
function simToggle(ref) {
  const names = (simNet?.items || []).filter(item => item.ref === ref && isSwitch(item)).map(switchKey);
  if (!names.length) return;
  const next = names.find(name => !simState[name]);
  if (names.length === 1) setSwitch(names[0], !!next);
  else if (next) setSwitch(next, true);
  else names.forEach(name => setSwitch(name, false));
}

// push buttons are closed only while they are held down, unless they are locked
const momentary = ref => (simNet?.items || []).some(item => item.ref === ref && item.momentary);
let pushed = null;
function push(ref) {
  pushed = ref;
  setSwitch(ref, true);
  syncInputs();
}
function release() {
  if (pushed !== null && !simState['lock:' + pushed]) setSwitch(pushed, false);
  pushed = null;
  if (pressedKey !== null) simx?.sim_switch(pressedKey, 0);
  pressedKey = null;
  syncInputs();
}
function lockButton(ref, on) {
  simState['lock:' + ref] = on;
  setSwitch(ref, on);
  syncInputs();
}
// shows on the controls what the switches are doing, also when they were worked on the board
function syncInputs() {
  for (const button of $('panel').querySelectorAll('[data-sw]'))
    button.setAttribute('aria-pressed', String(!!simState[button.dataset.sw] === (button.dataset.on === '1')));
  for (const button of $('panel').querySelectorAll('[data-push]'))
    button.setAttribute('aria-pressed', String(!!simState[button.dataset.push]));
  for (const box of $('panel').querySelectorAll('[data-lock]')) box.checked = !!simState['lock:' + box.dataset.lock];
}

// what a slider means: the number shown beside it, and the way back from a typed number
const SHOWN = {
  pot: { show: v => Math.round(v * 100), read: n => n / 100 },
  sensor: { show: v => Math.round(10 ** v), read: n => Math.log10(n) },
  plain: { show: v => +v, read: n => n },
};
function inputRow(ref, more, control) {
  const part = doc.parts.find(p => p.ref === ref),
    name = part && cat.get(part.id)?.name;
  return `<div class="inrow" data-input="${esc(ref)}"><span class="who" title="${esc(name || ref)}"><b>${esc(ref)}</b><small>${esc(more || name || '')}</small></span>${control}</div>`;
}
function slider(attribute, key, { min, max, step, value, unit, as = 'plain' }) {
  const { show } = SHOWN[as],
    label = `${key} ${unit}`;
  return `<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" ${attribute}="${esc(key)}" data-as="${as}" aria-label="${esc(label)}"><input type="number" class="num" step="any" value="${show(value)}" data-num aria-label="${esc(label)}, typed"><em>${esc(unit)}</em>`;
}
const choice = (name, off, on) =>
  `<span class="onoff" role="group" aria-label="${esc(name)}">${[off, on].map((text, i) => `<button data-sw="${esc(name)}" data-on="${i}" aria-pressed="${!!simState[name] === !!i}">${text}</button>`).join('')}</span>`;

function inputsHtml() {
  const items = simNet?.items || [],
    rows = [];
  for (const item of items.filter(isSwitch)) {
    const name = switchKey(item);
    if (item.momentary)
      rows.push(
        inputRow(
          item.ref,
          '',
          `<button class="push" data-push="${esc(item.ref)}" aria-pressed="${!!simState[item.ref]}">Press</button><label class="lock"><input type="checkbox" data-lock="${esc(item.ref)}" ${simState['lock:' + item.ref] ? 'checked' : ''}>Lock</label>`,
        ),
      );
    else if (item.kind === 'dip') rows.push(inputRow(item.ref, `way ${item.way + 1}`, choice(name, 'Off', 'On')));
    else if (item.kind === 'spdt') rows.push(inputRow(item.ref, '', choice(name, 'A', 'B')));
    else rows.push(inputRow(item.ref, '', choice(name, 'Idle', 'Active')));
  }
  for (const item of items) {
    const key = item.key ?? item.ref;
    if (item.kind === 'pot') {
      const value = simState[key] ?? item.usual ?? 0.5,
        range = { min: 0, max: 1, step: 0.01, value, unit: item.label || '%', as: 'pot' };
      rows.push(inputRow(item.ref, '', slider('data-pot', key, range)));
    } else if (item.kind === 'sensor') {
      const value = Math.log10(simState[item.ref] ?? 10000);
      rows.push(
        inputRow(
          item.ref,
          '',
          slider('data-sensor', item.ref, { min: 2, max: 6, step: 0.05, value, unit: 'Ω', as: 'sensor' }),
        ),
      );
    } else if (item.kind === 'reading') {
      const { min, max, name, unit, usual, key } = item,
        value = simState[key] ?? usual;
      rows.push(
        inputRow(item.ref, name, slider('data-reading', key, { min, max, step: (max - min) / 200, value, unit })),
      );
    } else if (item.kind === 'thermometer') {
      const value = simState[item.ref] ?? 21;
      rows.push(
        inputRow(item.ref, '', slider('data-celsius', item.ref, { min: -20, max: 100, step: 0.5, value, unit: '°C' })),
      );
    }
  }
  for (const { ref } of simNet?.mcu?.sonars || []) {
    const value = simState[ref + ':cm'] ?? 20;
    rows.push(inputRow(ref, 'distance', slider('data-sonar', ref, { min: 2, max: 300, step: 1, value, unit: 'cm' })));
  }
  for (const { ref, knobs } of withKnobs())
    for (const { name, label, min, max, step, usual } of knobs) {
      const value = simState[`${ref}:${name}`] ?? usual;
      rows.push(inputRow(ref, name, slider('data-sense', `${ref}:${name}`, { min, max, step, value, unit: label })));
    }
  const pads = new Map();
  for (const key of itemsOf('key')) pads.set(key.ref, [...(pads.get(key.ref) || []), key]);
  for (const [ref, keys] of pads)
    rows.push(
      inputRow(
        ref,
        '',
        `<div class="keys">${keys.map(({ index, label }) => `<button data-key="${index}">${esc(label)}</button>`).join('')}</div>`,
      ),
    );
  for (const { ref, at } of itemsOf('encoder'))
    rows.push(
      inputRow(
        ref,
        '',
        `<div class="row turn"><button data-turn="-1" data-at="${at}">${ic('rotate-ccw')}Left</button><button data-turn="1" data-at="${at}">${ic('rotate-cw')}Right</button></div>`,
      ),
    );
  return rows.length ? `<h4>${ic('sliders-horizontal')}Inputs</h4><div class="inputs">${rows.join('')}</div>` : '';
}

// a new value from a slider goes into the running circuit
const APPLY = {
  pot(key, value) {
    const share = (simState[key] = Math.min(0.999, Math.max(0.001, value))),
      item = simNet.items.find(item => item.kind === 'pot' && (item.key ?? item.ref) === key),
      total = parseValue(doc.parts.find(p => p.ref === item.ref).value, 10000);
    simx.sim_set(item.index, total * share);
    simx.sim_set(item.index + 1, total * (1 - share));
  },
  celsius(ref, value) {
    const item = simNet.items.find(item => item.ref === ref);
    simState[ref] = value;
    simx.sim_pin(item.index, item.of(value), 100);
  },
  sensor(ref, value) {
    simState[ref] = 10 ** value;
    simx.sim_set(simNet.items.find(item => item.ref === ref).index, simState[ref]);
  },
  reading(key, value) {
    const item = simNet.items.find(item => item.key === key);
    simState[key] = value;
    simx.sim_pin(item.index, item.of(value), 100);
  },
  sonar: (ref, value) => (simState[ref + ':cm'] = value),
  sense: (key, value) => (simState[key] = value),
};
$('panel').addEventListener('input', e => {
  const el = e.target;
  // a typed number moves its slider, which does the rest
  if (el.dataset.num !== undefined) {
    const range = el.previousElementSibling,
      value = SHOWN[range.dataset.as].read(parseFloat(el.value));
    if (!Number.isFinite(value)) return;
    range.value = value;
    range.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const kind = Object.keys(APPLY).find(kind => el.dataset[kind] !== undefined);
  if (!kind) return;
  APPLY[kind](el.dataset[kind], +el.value);
  const typed = el.nextElementSibling;
  if (typed !== document.activeElement) typed.value = SHOWN[el.dataset.as].show(el.value);
});

const TURN = [
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
]; // one click to the right: the first contact closes, then the second, then they open in that order
let turning = [], // steps still to do: { index, first, second }
  pressedKey = null;
// one step per picture, about as fast as a hand
function turnKnobs() {
  const step = turning.shift();
  if (!step) return;
  simx.sim_switch(step.index, step.first);
  simx.sim_switch(step.index + 1, step.second);
}
$('panel').addEventListener('pointerdown', e => {
  const { key, turn, at, push: button } = e.target.closest('[data-key], [data-turn], [data-push]')?.dataset || {};
  if (button !== undefined) push(button);
  if (key !== undefined) {
    release();
    pressedKey = +key;
    simx.sim_switch(pressedKey, 1);
  }
  if (turn !== undefined && at !== undefined) {
    const { index } = simNet.items[at],
      steps = +turn > 0 ? TURN : TURN.map(([a, b]) => [b, a]);
    turning.push(...steps.map(([first, second]) => ({ index, first, second })));
  }
});
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
$('panel').addEventListener('click', e => {
  const { sw, on } = e.target.closest('[data-sw]')?.dataset || {};
  if (sw === undefined) return;
  setSwitch(sw, on === '1');
  syncInputs();
});
$('panel').addEventListener('change', e => {
  if (e.target.dataset.lock !== undefined) lockButton(e.target.dataset.lock, e.target.checked);
});
// the space bar and Enter hold a focused push button as long as they are down
$('panel').addEventListener('keydown', e => {
  if (!e.target.matches('[data-push]') || (e.key !== ' ' && e.key !== 'Enter')) return;
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) push(e.target.dataset.push);
});
$('panel').addEventListener('keyup', e => {
  if (e.target.matches('[data-push]')) release();
});
// on the board a push button is held with the pointer, and Shift locks it
$('stage').addEventListener('mousedown', e => {
  const ref = e.target.closest('[data-ref]')?.dataset.ref;
  if (tab !== 'sim' || e.button || !ref || !momentary(ref)) return;
  if (e.shiftKey) lockButton(ref, !simState['lock:' + ref]);
  else push(ref);
});
addEventListener('mouseup', release);
