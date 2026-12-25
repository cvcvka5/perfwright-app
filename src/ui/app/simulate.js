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
  if (code?.ref && !brainsOf(doc).some(p => p.ref === code.ref)) code = null; // or taken off
  simNet = simNetlist(doc, cat, simState, { mcu: code ? (code.ref ?? brain().ref) : false });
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
    syncInputs();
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
  if (program() && !code && brain()) runSketch();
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
// what glows on the board: a small disc with its own rim, no halo
const lamp = (x, y, colour, strength) =>
  `<circle cx="${x}" cy="${y}" r="${CELL * 0.62}" fill="${colour}" opacity="${strength}" stroke="#fff" stroke-width="1.5"/>`;
// a state written on the board in the type of the readings
function tag(x, y, text, ink = INK.t) {
  const w = text.length * 7 + 10;
  return `<g><rect x="${x - w / 2}" y="${y - 9}" width="${w}" height="18" rx="3" fill="${INK.bg}" stroke="${INK.line}"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" fill="${ink}" font-family="Plex Mono, monospace">${text}</text></g>`;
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
      mx = card ? card.x.baseVal.value + card.width.baseVal.value / 2 : cx((r.x0 + r.x1) / 2), // mirrored from below
      my = card ? card.y.baseVal.value + card.height.baseVal.value / 2 : ((r.y0 + r.y1) / 2) * CELL + CELL / 2,
      cur = i[it.index];
    if (it.kind === 'led') {
      const b = Math.max(0, Math.min(1, cur / 0.012));
      if (b > 0.02) o.push(lamp(mx, my, ledColour(cat.get(p.id), p.value), 0.35 + b * 0.65));
      states.push([
        it.ref,
        cur > 0.03 ? `over current: ${amps(cur)}` : cur > 3e-4 ? `lit, ${amps(cur)}` : 'off',
        cur > 0.03,
      ]);
    } else if (it.kind === 'buzzer' || it.kind === 'motor' || it.kind === 'speaker') {
      const on = Math.abs(cur) > 0.002;
      if (on) o.push(tag(mx, my, amps(cur)));
      states.push([
        it.ref,
        on ? (it.kind === 'motor' ? (cur < 0 ? 'turning backwards, ' : 'turning, ') : 'sounding, ') + amps(cur) : 'off',
      ]);
    } else if (it.kind === 'lamp') mixed.set(it.ref, { ...mixed.get(it.ref), at: [mx, my], [it.colour]: cur });
    else if (it.kind === 'relay') states.push([it.ref, cur ? `pulled in, ${amps(cur)}` : 'released']);
    else if (it.kind === 'relayin') states.push([it.ref, cur > 5e-4 ? 'pulled in' : 'released']);
    else if (it.kind === 'regulator') {
      const { text, bad } = regulatorState(regulatorOf(it.id), v[it.input], v[it.out], cur);
      states.push([it.ref, text, bad]);
    } else if (it.kind === 'res') states.push([it.ref, amps(cur)]);
    if (isSwitch(it)) {
      const on = !!simState[switchKey(it)],
        said = it.momentary ? (on ? 'PRESSED' : '') : it.kind === 'spdt' ? (on ? 'B' : 'A') : on ? 'ON' : 'OFF';
      o.push(
        `<rect x="${cx(view === 'bottom' ? r.x1 : r.x0)}" y="${(r.y0 + 0.5) * CELL}" width="${(r.x1 - r.x0) * CELL}" height="${(r.y1 - r.y0) * CELL}" rx="3" fill="none" stroke="${on ? INK.ok : INK.info}" stroke-width="2"/>`,
      );
      // the ways of a DIP switch are told apart in the table
      if (said && it.kind !== 'dip') o.push(tag(mx, my, said, on ? INK.ok : INK.t));
    }
  }
  for (const [ref, { at, ...lit }] of mixed) {
    const strength = colour => Math.max(0, Math.min(1, (lit[colour] || 0) / 0.012)),
      parts = Object.keys(lit).filter(colour => lit[colour] > 3e-4);
    if (parts.length)
      o.push(
        lamp(
          ...at,
          `rgb(${['red', 'green', 'blue'].map(colour => Math.round(255 * strength(colour) ** 0.5)).join(' ')})`,
          1,
        ),
      );
    const over = Object.values(lit).some(amps => amps > 0.03);
    states.push([ref, over ? 'over current' : parts.join(' + ') || 'off', over]);
  }
  let hum = 0;
  if (code && nano?.lamp !== undefined) states.push([brain().ref, `its own LED is ${nano.lamp ? 'on' : 'off'}`]);
  const screens = displaysOnBoard(); // also refreshes the pictures in the panel
  if (view === 'top') o.push(...screens); // from below the face of a screen cannot be seen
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
  if (view !== 'schematic') overlay(s).innerHTML = o.join(''); // the sheet has no holes to draw over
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
  const hex = code?.program,
    board = brain()
      ? `<h4>${ic('microchip')}${language().title}</h4>` +
        (hex
          ? `<div class="row"><span style="flex:1"><b>${esc(code.name)}</b></span><button data-code="load">Change</button><button data-code="off">Remove</button></div>
      <pre id="serial" aria-label="Serial output" tabindex="0"></pre><div class="row"><input id="serialin" placeholder="Send over serial" aria-label="Send over serial" style="flex:1;min-width:0"><button data-code="send">Send</button></div>`
          : `${codeOpen ? '' : `<p class="fine">${program() ? (codeError ? 'Your program has an error.' : `Your program runs on ${brain().ref}.`) : `Write code here and ${brain().ref} runs it on this board. It starts with a program that fits your wiring.`}</p><div class="row"><button class="primary" data-code="edit">${ic('square-code')}${program() ? 'Open the code' : 'Write code'}</button></div>`}${languageName() === 'arduino' ? `<p class="fine">Compiled elsewhere? <button class="link" data-code="load">Load a .hex file</button> or <button class="link" data-code="demo">run the pin demo</button>.</p>` : ''}`)
      : '';
  const beep = nano?.tones.length
    ? `<label class="knob aloud"><input type="checkbox" data-sound ${sound ? 'checked' : ''}>Play the buzzer aloud</label>`
    : '';
  return (
    controls +
    `<div id="simerr">${simError ? note('error', esc(simError)) : ''}</div>` +
    (codeError && !simError
      ? note('error', `<b>The program does not run</b>Line ${codeError.line}: ${esc(codeError.text)}`)
      : simNet?.skipped.length && !codeError
        ? note(
            'warning',
            `Not simulated: ${simNet.skipped.join(', ')}. Treat results around these parts as incomplete.`,
          )
        : '') +
    board +
    displayPanel() +
    inputsHtml() +
    `<div id="simlive"></div>` +
    scopeHtml() +
    signalsHtml() +
    `<h4>${ic('eye')}View</h4><label class="knob aloud"><input type="checkbox" data-volts ${showVolts ? 'checked' : ''}>Colour the copper by voltage</label>${showVolts ? '<div class="scale"></div><p class="fine" style="margin:0">Grey is ground, red is the highest supply. Point at a pin to probe it.</p>' : ''}${beep}` +
    (codeError ? '' : (simNet?.notes || []).map(t => note('info', esc(t))).join('')) +
    '<p class="fine">Generic part models: use it to check logic and rough currents, not exact values.</p>'
  );
}
$('panel').addEventListener('input', e => {
  if (e.target.dataset.volts !== undefined) {
    showVolts = e.target.checked;
    render();
  }
  if (e.target.dataset.sound !== undefined) sound = e.target.checked;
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

const SKETCH_ACTIONS = {
  edit: () => openCode(),
  load: () => $('hexfile').click(),
  demo: () => loadCode('Pin demo: D2 to A5, one at a time', PINWALK),
  off() {
    code = null;
    if (program()) return runSketch();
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
      if (!code && program() && brain() && !codeError) runSketch();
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
      turning = [];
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
    // a push button was already pressed and released by the pointer
    if (momentary(ref)) return;
    if (simNet.items.some(item => item.ref === ref && isSwitch(item))) {
      simToggle(ref);
      return syncInputs();
    }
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
