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
// Arduino code on the Nano
let code = null,
  nano = null,
  serial = '',
  simPace = 1;
const hasNano = () => doc.parts.some(p => p.id === 'arduino-nano');
function loadCode(name, text) {
  try {
    code = { name, program: MCU.readHex(text).program };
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
const simText = n => new TextDecoder().decode(new Uint8Array(simx.memory.buffer, simx.sim_text(), n));
function resetSim() {
  simNet = simNetlist(doc, cat, simState, { mcu: !!code });
  nano = null;
  serial = '';
  simKey = circuitKey();
  simError = '';
  const bytes = new TextEncoder().encode(simNet.text),
    at = simx.sim_buffer(bytes.length);
  new Uint8Array(simx.memory.buffer, at, bytes.length).set(bytes);
  const n = simx.sim_load();
  if (n) simError = simText(n);
  if (code && simNet.mcu && !simError) {
    for (const s of simNet.mcu.sonars) s.cm = () => simState[s.ref + ':cm'] ?? 20;
    for (const d of [...simNet.mcu.i2c, ...simNet.mcu.lines]) d.see = name => simState[`${d.ref}:${name}`];
    const step = s => {
      const bad = simx.sim_step(1, s);
      if (bad) throw new Error(simText(bad));
      scopeSample();
    };
    const Run = code.sketch ? MCU.Sketch : MCU.Nano;
    nano = new Run(
      code.sketch || code.program,
      { step, pin: (k, v, o) => simx.sim_pin(k, v, o), volts: simVolts },
      simNet.mcu,
      b => {
        serial = (serial + String.fromCharCode(b)).slice(-12000);
      },
    );
    if (code.sketch) nano.breaks = breaks;
  }
  scopeReset();
}
const simVolts = () =>
  new Float64Array(
    simx.memory.buffer,
    simx.sim_voltages(),
    Math.max(1, ...Object.values(simNet.nodes), ...Object.values(simNet.holes)) + 1,
  );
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
          for (let left = wanted; left > 1e-9 && !nano.paused && performance.now() - t0 < 14; left -= 1e-3) {
            nano.run(Math.min(1e-3, left), t0 + 14);
          }
        } catch (e) {
          if (e.line) {
            codeError = { line: e.line, text: e.message };
            simError = `The sketch stopped in line ${e.line}. ${e.message}`;
            codeOpen = true;
            render();
            showLine(e.line);
          } else simError = e.message;
        }
      else
        for (let left = wanted, step = scopeStep(); left > step / 2 && performance.now() - t0 < 14; left -= step) {
          const n = simx.sim_step(1, step);
          if (n) {
            simError = simText(n);
            break;
          }
          scopeSample();
        }
      if (!nano?.paused) simPace += ((simx.sim_time() - mark) / wanted - simPace) * 0.05;
    }
    if (simx.sim_time() > 1.5 && !simError) markRan();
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
  if (doc.sketch && !code && hasNano()) runSketch();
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
// displays: drawn once per change, shown on the board and larger in the panel
const pictures = new Map();
function screenshot(d) {
  const dev = d.device,
    old = pictures.get(d.ref);
  if (old?.dev === dev && old.version === dev.version) return old.url;
  const c = document.createElement('canvas'),
    g = c.getContext('2d');
  if (d.kind === 'oled') {
    c.width = 256;
    c.height = 128;
    g.fillStyle = '#04080c';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#7fe0ff';
    for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) if (dev.lit(x, y)) g.fillRect(x * 2, y * 2, 2, 2);
  } else {
    c.width = 336;
    c.height = 76;
    g.fillStyle = dev.light ? '#2f7de1' : '#16345f';
    g.fillRect(0, 0, 336, 76);
    g.font = "500 28px 'Plex Mono', monospace";
    g.textBaseline = 'middle';
    g.fillStyle = dev.light ? '#eef6ff' : '#4d6f9d';
    dev.lines().forEach((line, r) => [...line].forEach((ch, k) => g.fillText(ch, 10 + k * 20, 21 + r * 35)));
  }
  const url = c.toDataURL();
  pictures.set(d.ref, { dev, version: dev.version, url });
  return url;
}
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
    return;
  }
  const v = simVolts(),
    i = simAmps(),
    o = [liveCopper(v)],
    states = [];
  for (const it of simNet.items) {
    const p = doc.parts.find(q => q.ref === it.ref);
    if (!p) continue;
    const r = bodyRect(p, cat),
      mx = ((r.x0 + r.x1) / 2) * CELL + CELL / 2,
      my = ((r.y0 + r.y1) / 2) * CELL + CELL / 2,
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
          `<circle cx="${mx}" cy="${my}" r="${CELL * 2}" fill="none" stroke="#67b0ff" stroke-width="3" stroke-dasharray="6 6"/>`,
        );
      states.push([it.ref, on ? (it.kind === 'motor' ? 'turning, ' : 'sounding, ') + amps(cur) : 'off']);
    } else if (it.kind === 'relay') states.push([it.ref, cur ? `pulled in, ${amps(cur)}` : 'released']);
    else if (it.kind === 'res') states.push([it.ref, amps(cur)]);
    if (isSwitch(it)) {
      const on = it.kind === 'dip' ? simState[it.ref + ':' + it.way] : simState[it.ref];
      o.push(
        `<rect x="${(r.x0 + 0.5) * CELL}" y="${(r.y0 + 0.5) * CELL}" width="${(r.x1 - r.x0) * CELL}" height="${(r.y1 - r.y0) * CELL}" rx="6" fill="none" stroke="${on ? '#4cc38a' : '#67b0ff'}" stroke-width="3"/>`,
      );
    }
  }
  let hum = 0;
  for (const d of nano?.devices || [])
    if (d.kind === 'oled' || d.kind === 'lcd') {
      const p = doc.parts.find(q => q.ref === d.ref),
        b = screenBox(cat.get(p.id)),
        url = screenshot(d),
        img = document.querySelector(`#panel img[data-screen="${d.ref}"]`);
      if (img && img.src !== url) img.src = url;
      o.push(
        `<image href="${url}" transform="translate(${p.x * CELL + CELL / 2} ${p.y * CELL + CELL / 2}) rotate(${(p.rot || 0) * 90})" x="${b.x * CELL}" y="${b.y * CELL}" width="${b.w * CELL}" height="${b.h * CELL}" preserveAspectRatio="none"/>`,
      );
    }
  for (const t of nano?.servos || [])
    states.push([t.ref, t.angle === null ? 'no signal' : `at ${t.angle.toFixed(0)}°`]);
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
    `<label class="knob">${item.ref}<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" ${attribute}="${item.ref}">${label ? `<small>${label}</small>` : ''}</label>`;
  const SLIDERS = {
    pot: item => {
      const share = simState[item.ref] ?? item.usual ?? 0.5;
      return slider(item, 'data-pot', 0, 1, 0.01, share, item.label && `${Math.round(share * 100)} ${item.label}`);
    },
    sensor: item => slider(item, 'data-sensor', 2, 6, 0.05, Math.log10(simState[item.ref] ?? 10000), 'Ω'),
    thermometer: item =>
      slider(item, 'data-celsius', -20, 100, 0.5, simState[item.ref] ?? 21, `${simState[item.ref] ?? 21} °C`),
  };
  const knobs = (simNet?.items || []).map(item => SLIDERS[item.kind]?.(item) || '').join('');
  const hex = code?.program,
    board = hasNano()
      ? `<h4>${ic('microchip')}Arduino code</h4>` +
        (hex
          ? `<div class="row"><span style="flex:1"><b>${esc(code.name)}</b></span><button data-code="load">Change</button><button data-code="off">Remove</button></div>
      <pre id="serial" aria-label="Serial output" tabindex="0"></pre><div class="row"><input id="serialin" placeholder="Send over serial" aria-label="Send over serial" style="flex:1;min-width:0"><button data-code="send">Send</button></div>`
          : `${codeOpen ? '' : `<p class="fine">${doc.sketch ? (codeError ? 'Your sketch has an error.' : 'Your sketch runs on the Nano.') : 'Write code here and the Nano runs it on this board. It starts with a sketch that fits your wiring.'}</p><div class="row"><button class="primary" data-code="edit">${ic('square-code')}${doc.sketch ? 'Open the code' : 'Write code'}</button></div>`}<p class="fine">Compiled elsewhere? <button class="link" data-code="load">Load a .hex file</button> or <button class="link" data-code="demo">run the pin demo</button>.</p>`)
      : '';
  const sonar = (simNet?.mcu?.sonars || [])
    .map(
      s =>
        `<label class="knob">${s.ref} cm<input type="range" min="2" max="300" value="${simState[s.ref + ':cm'] ?? 20}" data-sonar="${s.ref}"></label>`,
    )
    .join('');
  const senses = [...(simNet?.mcu?.i2c || []), ...(simNet?.mcu?.lines || [])]
    .flatMap(({ ref, knobs }) =>
      knobs.map(({ name, label, min, max, step, usual }) => {
        const value = simState[`${ref}:${name}`] ?? usual;
        return `<label class="knob">${ref}<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-sense="${ref}:${name}"><small>${value} ${label}</small></label>`;
      }),
    )
    .join('');
  const screens = (nano?.devices || [])
    .filter(d => d.kind === 'oled' || d.kind === 'lcd')
    .map(
      d =>
        `<figure class="screen"><img data-screen="${d.ref}" src="${screenshot(d)}" alt="What display ${d.ref} shows"><figcaption>${d.ref} at 0x${d.address.toString(16)}</figcaption></figure>`,
    )
    .join('');
  const beep = nano?.tones.length
    ? `<label class="knob"><input type="checkbox" data-sound ${sound ? 'checked' : ''} style="flex:none;height:auto">Play the buzzer aloud</label>`
    : '';
  return (
    controls +
    board +
    screens +
    sonar +
    senses +
    beep +
    `<div id="simerr">${simError ? note('error', esc(simError)) : ''}</div>` +
    (codeError ? '' : (simNet?.notes || []).map(t => note('info', esc(t))).join('')) +
    (codeError && !simError
      ? note('error', `<b>The sketch does not run</b>Line ${codeError.line}: ${esc(codeError.text)}`)
      : simNet?.skipped.length
        ? note(
            'warning',
            `Not simulated: ${simNet.skipped.join(', ')}. Treat results around these parts as incomplete.`,
          )
        : '') +
    knobs +
    `<label class="knob"><input type="checkbox" data-volts ${showVolts ? 'checked' : ''} style="flex:none;height:auto">Colour the copper by voltage</label>${showVolts ? '<div class="scale"></div><p class="fine" style="margin:0">Grey is ground, red is the highest supply. Point at a pin to probe it, click it to see it on the scope.</p>' : ''}${scopeHtml()}<div id="simlive"></div><p class="fine">Buttons and switches on the board are clickable. Generic part models: use it to check logic and rough currents, not exact values.</p>`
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
    const ref = el.dataset.pot;
    simState[ref] = Math.min(0.999, Math.max(0.001, +el.value));
    const it = simNet.items.find(i => i.ref === ref),
      total = parseValue(doc.parts.find(p => p.ref === ref).value, 10000);
    simx.sim_set(it.index, total * simState[ref]);
    simx.sim_set(it.index + 1, total * (1 - simState[ref]));
    if (it.label) sayValue(el, Math.round(simState[ref] * 100));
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
  render();
}

addPanel('sim', {
  title: 'Simulate',
  icon: 'play',
  takesBoard: true,
  html: simPanel,
  open: openSim,
  drawOnBoard() {
    if (simx && simKey !== circuitKey()) resetSim();
    paintSim();
  },
  click(e) {
    const { sim, watch, code: action } = e.target.closest('[data-sim], [data-watch], [data-code]')?.dataset || {};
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
  // a switch is pressed, any other pin goes on the scope
  boardClick(e) {
    const ref = e.target.closest('[data-ref]')?.dataset.ref,
      net = netMap(doc).get(e.target.closest('[data-pin]')?.dataset.pin);
    if (!ref || !simNet) return;
    if (net in simNet.nodes && !simNet.items.some(item => item.ref === ref && isSwitch(item))) scopeToggle(net);
    else simToggle(ref);
  },
  key(e) {
    if (e.key !== ' ') return false;
    e.preventDefault();
    toggleRun();
    return true;
  },
});
