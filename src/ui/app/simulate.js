// Simulate: runs the circuit, draws what lights, moves and sounds, and feeds the scope.

let simx = null,
  simNet = null,
  simKey = '',
  simState = {},
  simOn = true,
  simSpeed = 1,
  simError = '',
  simFrame = 0;
const DT = 1e-4;
// code on the board
let code = null,
  nano = null,
  serial = '',
  serialFromStart = '', // the first of it, for the live bench
  simPace = 1;
function loadCode(name, text) {
  // the emulated chip is an ATmega328P
  if (boardOf(brain()?.id)?.tiny) return toast('A .hex file runs on an ATmega328P only, not on an ATtiny85.', true);
  try {
    code = { name, program: MCU.readHex(text).program, Run: MCU.Nano, language: 'arduino' };
    codeOpen = false;
    codeError = null;
    simOn = true;
    resetSim();
  } catch (e) {
    toast(e.message, true);
  }
  render();
}
async function loadSim() {
  if (simx) return;
  const bytes = Uint8Array.from(atob(SIMWASM), c => c.charCodeAt(0));
  simx = (await WebAssembly.instantiate(bytes, {})).instance.exports;
}
// parts whose measured values are set with sliders
const withKnobs = () => (simNet?.mcu ? [...simNet.mcu.i2c, ...simNet.mcu.lines, ...simNet.mcu.listeners] : []);
const simText = n => new TextDecoder().decode(new Uint8Array(simx.memory.buffer, simx.sim_text(), n));
function resetSim() {
  if (code && code.language !== languageName()) code = null; // the board was swapped for another
  simNet = simNetlist(doc, cat, simState, { mcu: !!code });
  nano = null;
  serial = serialFromStart = '';
  simKey = circuitKey();
  simError = '';
  const bytes = new TextEncoder().encode(simNet.text),
    at = simx.sim_buffer(bytes.length);
  new Uint8Array(simx.memory.buffer, at, bytes.length).set(bytes);
  const n = simx.sim_load();
  if (n) simError = simText(n);
  if (code && simNet.mcu && !simError) {
    for (const s of simNet.mcu.sonars) s.cm = () => simState[s.ref + ':cm'] ?? 20;
    for (const d of withKnobs()) d.see = name => simState[`${d.ref}:${name}`];
    const step = s => {
      const bad = simx.sim_step(1, s);
      if (bad) throw new Error(simText(bad));
      const volts = simVolts();
      scopeSample(volts);
      signalSample(volts);
      watchSegments(s);
    };
    const decoder = new TextDecoder();
    nano = new code.Run(
      code.sketch || code.program,
      { step, pin: (k, v, o) => simx.sim_pin(k, v, o), volts: simVolts },
      simNet.mcu,
      b => {
        const text = decoder.decode(Uint8Array.of(b), { stream: true });
        serial = (serial + text).slice(-12000);
        if (serialFromStart.length < 20000) serialFromStart += text;
      },
    );
    if (code.sketch) nano.breaks = breaks;
  }
  scopeReset();
  resetSignals();
  resetSegments();
}
const simVolts = () => {
  simNet.count ??= Math.max(1, ...Object.values(simNet.nodes), ...Object.values(simNet.holes)) + 1;
  return new Float64Array(simx.memory.buffer, simx.sim_voltages(), simNet.count);
};
const simAmps = () => new Float64Array(simx.memory.buffer, simx.sim_currents(), simNet.text.split('\n').length);
function simRun() {
  cancelAnimationFrame(simFrame);
  let last = performance.now();
  const frame = now => {
    if (tab !== 'sim' || !simx) return playTone(0);
    const wanted = (Math.min(now - last, 50) / 1000) * simSpeed; // seconds
    last = now;
    if (simOn && !simError && wanted > 0) {
      const t0 = performance.now();
      const mark = simx.sim_time();
      if (nano)
        try {
          for (let left = wanted; left > 1e-9 && simOn && !nano.paused && performance.now() - t0 < 14; left -= 1e-3) {
            nano.run(Math.min(1e-3, left), t0 + 14);
          }
        } catch (e) {
          if (e.line) {
            codeError = { line: e.line, text: e.message };
            simError = `The program stopped in line ${e.line}. ${e.message}`;
            codeOpen = true;
            render();
            showLine(e.line);
          } else simError = e.message;
        }
      else
        for (
          let left = wanted, step = scopeStep();
          left > step / 2 && simOn && performance.now() - t0 < 14;
          left -= step
        ) {
          const n = simx.sim_step(1, step);
          if (n) {
            simError = simText(n);
            break;
          }
          scopeSample(simVolts());
          watchSegments(step);
        }
      if (!nano?.paused) simPace += ((simx.sim_time() - mark) / wanted - simPace) * 0.05;
    }
    if (simx.sim_time() > 1.5 && !simError) markRan();
    turnKnobs();
    paintSim();
    tickCode();
    simFrame = requestAnimationFrame(frame);
  };
  simFrame = requestAnimationFrame(frame);
}
async function openSim() {
  setView('top');
  render();
  try {
    await loadSim();
  } catch (e) {
    simError = 'The simulator could not start here: ' + e.message;
    render();
    return;
  }
  if (doc.sketch && !code && brain()) runSketch();
  else {
    resetSim();
    render();
  }
  simRun();
}
const amps = a =>
  Math.abs(a) < 5e-6
    ? '0 mA'
    : Math.abs(a) >= 1
      ? a.toFixed(2) + ' A'
      : (a * 1000).toFixed(Math.abs(a) < 0.01 ? 2 : 1) + ' mA';
let sound = false,
  audio = null;
function playTone(hz) {
  if (!sound || !hz) {
    if (audio) audio.gain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.01);
    return;
  }
  if (!audio) {
    const ctx = new AudioContext(),
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = 'square';
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    audio = { ctx, osc, gain };
  }
  audio.osc.frequency.setTargetAtTime(hz, audio.ctx.currentTime, 0.005);
  audio.gain.gain.setTargetAtTime(0.04, audio.ctx.currentTime, 0.01);
}
function paintSim() {
  if (!simNet || tab !== 'sim') return;
  const s = S();
  if (!s || simError) {
    const el = $('simerr');
    if (el) el.innerHTML = simError ? note('error', esc(simError)) : '';
    if (simError) drawSignals();
    return;
  }
  const v = simVolts(),
    i = simAmps(),
    o = [liveCopper(v)],
    states = [],
    mixed = new Map(); // LEDs with several colours in one case
  for (const it of simNet.items) {
    const p = doc.parts.find(q => q.ref === it.ref);
    if (!p) continue;
    const r = bodyRect(p, cat),
      card = p.onCase && s.querySelector(`[data-ref="${p.ref}"] .hit`), // drawn below the board
      mx = card ? card.x.baseVal.value + card.width.baseVal.value / 2 : ((r.x0 + r.x1) / 2) * CELL + CELL / 2,
      my = card ? card.y.baseVal.value + card.height.baseVal.value / 2 : ((r.y0 + r.y1) / 2) * CELL + CELL / 2,
      cur = i[it.index];
    if (it.kind === 'led') {
      const b = Math.max(0, Math.min(1, cur / 0.012));
      if (b > 0.02)
        o.push(
          `<circle cx="${mx}" cy="${my}" r="${CELL * (1.2 + b * 1.6)}" fill="url(#glow-${ledColour(cat.get(p.id), p.value).slice(1)})" opacity="${0.35 + b * 0.65}"/>`,
        );
      states.push([
        it.ref,
        cur > 0.03 ? `over current: ${amps(cur)}` : cur > 3e-4 ? `lit, ${amps(cur)}` : 'off',
        cur > 0.03,
      ]);
    } else if (it.kind === 'buzzer' || it.kind === 'motor' || it.kind === 'speaker') {
      const on = Math.abs(cur) > 0.002;
      if (on)
        o.push(
          `<circle cx="${mx}" cy="${my}" r="${CELL * 2}" fill="none" stroke="${INK.info}" stroke-width="3" stroke-dasharray="6 6"/>`,
        );
      states.push([
        it.ref,
        on ? (it.kind === 'motor' ? (cur < 0 ? 'turning backwards, ' : 'turning, ') : 'sounding, ') + amps(cur) : 'off',
      ]);
    } else if (it.kind === 'lamp') mixed.set(it.ref, { ...mixed.get(it.ref), at: [mx, my], [it.colour]: cur });
    else if (it.kind === 'relay') states.push([it.ref, cur ? `pulled in, ${amps(cur)}` : 'released']);
    else if (it.kind === 'regulator') {
      const { text, bad } = regulatorState(regulatorOf(it.id), v[it.input], v[it.out], cur);
      states.push([it.ref, text, bad]);
    } else if (it.kind === 'res') states.push([it.ref, amps(cur)]);
    if (isSwitch(it)) {
      const on = it.kind === 'dip' ? simState[it.ref + ':' + it.way] : simState[it.ref];
      o.push(
        `<rect x="${(r.x0 + 0.5) * CELL}" y="${(r.y0 + 0.5) * CELL}" width="${(r.x1 - r.x0) * CELL}" height="${(r.y1 - r.y0) * CELL}" rx="6" fill="none" stroke="${on ? INK.ok : INK.info}" stroke-width="3"/>`,
      );
    }
  }
  for (const [ref, { at, ...lit }] of mixed) {
    const strength = colour => Math.max(0, Math.min(1, (lit[colour] || 0) / 0.012)),
      parts = Object.keys(lit).filter(colour => lit[colour] > 3e-4);
    if (parts.length)
      o.push(
        `<circle cx="${at[0]}" cy="${at[1]}" r="${CELL * 2}" fill="rgb(${['red', 'green', 'blue'].map(colour => Math.round(255 * strength(colour) ** 0.5)).join(' ')})" opacity=".8"/>`,
      );
    const over = Object.values(lit).some(amps => amps > 0.03);
    states.push([ref, over ? 'over current' : parts.join(' + ') || 'off', over]);
  }
  let hum = 0;
  if (code && nano?.lamp !== undefined) states.push([brain().ref, `its own LED is ${nano.lamp ? 'on' : 'off'}`]);
  o.push(...displaysOnBoard());
  for (const t of nano?.servos || [])
    states.push([t.ref, t.angle === null ? 'no signal' : `at ${t.angle.toFixed(0)}°`]);
  for (const { ref, angle, skips } of nano?.steppers || [])
    states.push([ref, `at ${angle.toFixed(1)}°${skips ? ', the steps come too fast' : ''}`, skips]);
  for (const { ref, device, ready } of nano?.listeners || []) {
    if (!device.state) continue;
    const { text, bad } = ready() ? device.state() : { text: 'has no supply', bad: true };
    states.push([ref, text, bad]);
  }
  for (const t of nano?.tones || []) {
    const hz = nano.pitch(t);
    hum ||= hz;
    const row = states.find(r => r[0] === t.ref);
    if (row) row[1] = hz ? `sounding, ${hz.toFixed(0)} Hz` : 'silent';
  }
  playTone(simOn ? hum : 0);
  o.push(probeTag(v));
  overlay(s).innerHTML =
    `<defs>${[...new Set(doc.parts.filter(p => cat.get(p.id)?.cat === 'led').map(p => ledColour(cat.get(p.id), p.value)))].map(c => `<radialGradient id="glow-${c.slice(1)}"><stop offset="0" stop-color="#fffbe6"/><stop offset=".35" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}</defs>` +
    o.join('');
  const live = $('simlive');
  if (!live) return;
  live.innerHTML = `<h4>${ic('activity')}Parts</h4>${states.map(([r, t, bad]) => `<div class="pinrow"><span>${r}</span><small class="${bad ? 'bad' : ''}">${t}</small></div>`).join('') || '<small>Nothing to show.</small>'}
    <h4>${ic('cable')}Net voltages <small>(click to add to the scope)</small></h4>${Object.entries(simNet.nodes)
      .map(
        ([n, k]) =>
          `<button class="pinrow net${scopeNets.includes(n) ? ' on' : ''}" data-watch="${esc(n)}"><span>${esc(n)}</span><small>${(v[k] ?? 0).toFixed(2)} V</small></button>`,
      )
      .join('')}`;
  drawScope();
  drawSignals();
  const t = $('simt');
  if (t)
    t.textContent =
      simx.sim_time().toFixed(2) + ' s' + (simPace < 0.85 ? `, ${(simPace * simSpeed).toFixed(1)}× real time` : '');
  const log = $('serial');
  if (log && log.textContent !== serial) {
    const end = log.scrollTop + log.clientHeight > log.scrollHeight - 8;
    log.textContent = serial;
    if (end) log.scrollTop = log.scrollHeight;
  }
}
function simPanel() {
  if (!doc.parts.length) return note('info', 'Place and connect some parts, or open a demo, then simulate them here.');
  const controls = `<div class="row"><button class="primary" data-sim="run">${ic(simOn ? 'pause' : 'play')}${simOn ? 'Pause' : 'Run'}</button><button data-sim="reset">${ic('rotate-ccw')}Restart</button><select data-sim-speed aria-label="Speed">${[
    [0.1, '0.1×'],
    [1, '1×'],
    [5, '5×'],
  ]
    .map(([k, t]) => `<option value="${k}" ${k === simSpeed ? 'selected' : ''}>${t}</option>`)
    .join('')}</select><small id="simt"></small></div>`;
  const slider = (item, attribute, min, max, step, value, label) =>
    `<label class="knob">${item.ref}<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" ${attribute}="${item.key ?? item.ref}">${label ? `<small>${label}</small>` : ''}</label>`;
  const SLIDERS = {
    pot: item => {
      const share = simState[item.key ?? item.ref] ?? item.usual ?? 0.5;
      return slider(item, 'data-pot', 0, 1, 0.01, share, item.label && `${Math.round(share * 100)} ${item.label}`);
    },
    sensor: item => slider(item, 'data-sensor', 2, 6, 0.05, Math.log10(simState[item.ref] ?? 10000), 'Ω'),
    thermometer: item =>
      slider(item, 'data-celsius', -20, 100, 0.5, simState[item.ref] ?? 21, `${simState[item.ref] ?? 21} °C`),
  };
  const knobs = (simNet?.items || []).map(item => SLIDERS[item.kind]?.(item) || '').join('') + fingers();
  const hex = code?.program,
    board = brain()
      ? `<h4>${ic('microchip')}${language().title}</h4>` +
        (hex
          ? `<div class="row"><span style="flex:1"><b>${esc(code.name)}</b></span><button data-code="load">Change</button><button data-code="off">Remove</button></div>
      <pre id="serial" aria-label="Serial output" tabindex="0"></pre><div class="row"><input id="serialin" placeholder="Send over serial" aria-label="Send over serial" style="flex:1;min-width:0"><button data-code="send">Send</button></div>`
          : `${codeOpen ? '' : `<p class="fine">${doc.sketch ? (codeError ? 'Your program has an error.' : `Your program runs on ${brain().ref}.`) : `Write code here and ${brain().ref} runs it on this board. It starts with a program that fits your wiring.`}</p><div class="row"><button class="primary" data-code="edit">${ic('square-code')}${doc.sketch ? 'Open the code' : 'Write code'}</button></div>`}${languageName() === 'arduino' ? `<p class="fine">Compiled elsewhere? <button class="link" data-code="load">Load a .hex file</button> or <button class="link" data-code="demo">run the pin demo</button>.</p>` : ''}`)
      : '';
  const sonar = (simNet?.mcu?.sonars || [])
    .map(
      s =>
        `<label class="knob">${s.ref} cm<input type="range" min="2" max="300" value="${simState[s.ref + ':cm'] ?? 20}" data-sonar="${s.ref}"></label>`,
    )
    .join('');
  const senses = withKnobs()
    .flatMap(({ ref, knobs }) =>
      knobs.map(({ name, label, min, max, step, usual }) => {
        const value = simState[`${ref}:${name}`] ?? usual;
        return `<label class="knob">${ref}<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-sense="${ref}:${name}"><small>${value} ${label}</small></label>`;
      }),
    )
    .join('');
  const beep = nano?.tones.length
    ? `<label class="knob"><input type="checkbox" data-sound ${sound ? 'checked' : ''} style="flex:none;height:auto">Play the buzzer aloud</label>`
    : '';
  return (
    controls +
    board +
    displayPanel() +
    sonar +
    senses +
    beep +
    `<div id="simerr">${simError ? note('error', esc(simError)) : ''}</div>` +
    (codeError ? '' : (simNet?.notes || []).map(t => note('info', esc(t))).join('')) +
    (codeError && !simError
      ? note('error', `<b>The program does not run</b>Line ${codeError.line}: ${esc(codeError.text)}`)
      : simNet?.skipped.length
        ? note(
            'warning',
            `Not simulated: ${simNet.skipped.join(', ')}. Treat results around these parts as incomplete.`,
          )
        : '') +
    knobs +
    `<label class="knob"><input type="checkbox" data-volts ${showVolts ? 'checked' : ''} style="flex:none;height:auto">Colour the copper by voltage</label>${showVolts ? '<div class="scale"></div><p class="fine" style="margin:0">Grey is ground, red is the highest supply. Point at a pin to probe it, click it to see it on the scope.</p>' : ''}${scopeHtml()}${signalsHtml()}<div id="simlive"></div><p class="fine">Buttons and switches on the board are clickable. Generic part models: use it to check logic and rough currents, not exact values.</p>`
  );
}
function simToggle(ref) {
  const its = (simNet?.items || []).filter(i => i.ref === ref && isSwitch(i));
  if (!its.length) return;
  if (its[0].kind === 'dip') {
    const next = its.findIndex(i => !simState[ref + ':' + i.way]);
    if (next < 0)
      its.forEach(i => {
        simState[ref + ':' + i.way] = false;
        simx.sim_switch(i.index, 0);
      });
    else {
      simState[ref + ':' + its[next].way] = true;
      simx.sim_switch(its[next].index, 1);
    }
    return;
  }
  const on = (simState[ref] = !simState[ref]);
  if (its[0].kind === 'button') simx.sim_switch(its[0].index, on ? 1 : 0);
  else {
    simx.sim_switch(its[0].index, on ? 0 : 1);
    simx.sim_switch(its[0].index + 1, on ? 1 : 0);
  }
}

// the number in front of the unit beside a slider
const sayValue = (slider, value) => {
  const said = slider.nextElementSibling;
  said.textContent = said.textContent.replace(/^\S+/, value);
};
$('panel').addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.pot) {
    const key = el.dataset.pot,
      share = (simState[key] = Math.min(0.999, Math.max(0.001, +el.value)));
    const it = simNet.items.find(i => i.kind === 'pot' && (i.key ?? i.ref) === key),
      total = parseValue(doc.parts.find(p => p.ref === it.ref).value, 10000);
    simx.sim_set(it.index, total * share);
    simx.sim_set(it.index + 1, total * (1 - share));
    if (it.label) sayValue(el, Math.round(share * 100));
  }
  if (el.dataset.celsius) {
    const item = simNet.items.find(i => i.ref === el.dataset.celsius);
    simState[item.ref] = +el.value;
    simx.sim_pin(item.index, item.of(+el.value), 100);
    sayValue(el, el.value);
  }
  if (el.dataset.sonar) simState[el.dataset.sonar + ':cm'] = +el.value;
  if (el.dataset.volts !== undefined) {
    showVolts = el.checked;
    render();
  }
  if (el.dataset.sense) {
    simState[el.dataset.sense] = +el.value;
    sayValue(el, el.value);
  }
  if (el.dataset.sound !== undefined) sound = el.checked;
  if (el.dataset.sensor) {
    const ref = el.dataset.sensor;
    simState[ref] = 10 ** +el.value;
    simx.sim_set(simNet.items.find(i => i.ref === ref).index, simState[ref]);
  }
});
$('panel').addEventListener('keydown', e => {
  if (e.target.id === 'serialin' && e.key === 'Enter') {
    nano?.send(e.target.value + '\n');
    e.target.value = '';
  }
});
$('hexfile').onchange = async () => {
  const f = $('hexfile').files[0];
  $('hexfile').value = '';
  if (f) loadCode(f.name, await f.text());
};
$('panel').addEventListener('change', e => {
  if (e.target.hasAttribute('data-sim-speed')) simSpeed = +e.target.value;
});

const isSwitch = item => /button|spdt|dip/.test(item.kind);
const SKETCH_ACTIONS = {
  edit: () => openCode(),
  load: () => $('hexfile').click(),
  demo: () => loadCode('Pin demo: D2 to A5, one at a time', PINWALK),
  off() {
    code = null;
    if (doc.sketch) return runSketch();
    resetSim();
    render();
  },
  send() {
    nano?.send($('serialin').value + '\n');
    $('serialin').value = '';
  },
};
function toggleRun() {
  simOn = !simOn;
  if (simOn) scopeArm();
  render();
}

addPanel('sim', {
  title: 'Simulate',
  icon: 'play',
  takesBoard: true,
  html: simPanel,
  open: openSim,
  drawOnBoard() {
    if (simx && simKey !== circuitKey()) {
      resetSim();
      if (!code && doc.sketch && brain() && !codeError) runSketch();
    }
    paintSim();
  },
  click(e) {
    const { sim, watch, code: action } = e.target.closest('[data-sim], [data-watch], [data-code]')?.dataset || {};
    if (signalsClick(e)) return true;
    if (e.target.closest('[data-scope]')) return (scopeClick(e), true);
    if (sim === 'run') toggleRun();
    else if (sim === 'reset') {
      simState = {};
      resetSim();
      render();
    } else if (watch !== undefined) scopeToggle(watch);
    else if (action) SKETCH_ACTIONS[action]();
    else return false;
    return true;
  },
  // a switch is pressed; anything else goes on the scope
  boardClick(e) {
    // solder traces lie under the board, so seen from the top they are found by the hole
    const copperAt = ev => {
      const [x, y] = holeAt(S(), ev);
      return doc.routes.traces.find(t => t.cells.some(c => c[0] === x && c[1] === y))?.net;
    };
    if (!simNet) return;
    const ref = e.target.closest('[data-ref]')?.dataset.ref,
      pin = e.target.closest('[data-pin]')?.dataset.pin,
      [run, i] = e.target.closest('[data-c]')?.dataset.c.split(':') ?? [],
      net = pin
        ? netMap(doc).get(pin)
        : ({ trace: doc.routes.traces, wire: doc.routes.wires }[run]?.[i]?.net ?? (ref ? null : copperAt(e)));
    if (simNet.items.some(item => item.ref === ref && isSwitch(item))) return simToggle(ref);
    if (net in simNet.nodes) scopeToggle(net);
    else if (pin in simNet.holes) scopeToggle(`pin:${pin}`);
    else if (pin) toast(`${pin} is not connected to anything the simulator knows.`);
    else if (port(`part:${ref}`)) scopeToggle(`part:${ref}`);
    else if (ref) toast(`Click one of the pins of ${ref} to plot it.`);
  },
  key(e) {
    if (e.key !== ' ') return false;
    e.preventDefault();
    toggleRun();
    return true;
  },
});
