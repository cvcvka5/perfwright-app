// Every keyboard shortcut, and the list that explains them.

const KEYS = [
  [
    'Anywhere',
    [
      ['Ctrl K', 'Search commands, parts and projects'],
      ['F8', 'Next finding, Shift for the one before'],
      ['Ctrl ,', 'Settings'],
      ['Ctrl O', 'Projects'],
      ['Ctrl S', 'Save the project to a file'],
      ['Ctrl Shift S', 'Save to a new file'],
      ['Ctrl P', 'Print the board at true size'],
      ['Ctrl Z', 'Undo'],
      ['Ctrl Y', 'Redo'],
      ['Ctrl Shift Z', 'Redo too'],
      ['Ctrl V', 'Open a pasted project or netlist'],
      ['?', 'This list'],
    ],
  ],
  [
    'View',
    [
      ['Ctrl wheel', 'Zoom (or pinch)'],
      ['+ −', 'Zoom in or out'],
      ['0', 'Fit the board'],
      ['Middle drag', 'Pan'],
      ['Ctrl B', 'Parts library'],
      ['Ctrl Alt B', 'Side panel'],
      ['Ctrl .', 'Only the board'],
      ['Page Up, Down', 'Move through the search list'],
    ],
  ],
  [
    'Code editor',
    [
      ['Ctrl S', 'Save the file'],
      ['Ctrl Enter', 'Run the saved code'],
      ['Ctrl F', 'Find'],
      ['Ctrl H', 'Find and replace'],
      ['Ctrl /', 'Turn lines into comments'],
    ],
  ],
  [
    'Tools',
    [
      ['@select', 'Select'],
      ['@trace', 'Solder trace, or cut a strip'],
      ['@wire', 'Jumper'],
      ['@mount', 'Mounting hole'],
      ['@erase', 'Erase'],
      ['@note', 'Note: write on the board, move name tags'],
      ['@flip', 'Turn the board over'],
      ['@spin', 'Turn the view a quarter'],
      ['Esc', 'Stop what you are doing'],
    ],
  ],
  [
    'Selected part',
    [
      ['@rotate', 'Rotate, Shift the other way'],
      ['@stand', 'Stand a resistor or diode up'],
      ['← ↑ → ↓', 'Move one hole, Shift for five'],
      ['@lock', 'Keep in place, or free to move'],
      ['Ctrl D', 'Duplicate'],
      ['Del', 'Remove'],
      ['Right click', 'Part menu'],
    ],
  ],
  [
    'Several parts',
    [
      ['Drag a box', 'Select'],
      ['Shift click', 'Add or drop one'],
      ['Ctrl A', 'Select all'],
      ['Ctrl C', 'Copy'],
      ['Ctrl X', 'Cut'],
      ['Ctrl V', 'Paste'],
    ],
  ],
  [
    'Schematic',
    [
      ['V', 'Select and wire'],
      ['N', 'Label a pin'],
      ['R', 'Turn the symbol'],
      ['← ↑ → ↓', 'Move the symbol, Shift for more'],
      ['Tab, Enter', 'Reach and choose pins, wires and symbols'],
      ['Del', 'Delete the wire, label or part'],
    ],
  ],
  [
    'Build mode',
    [
      ['← →', 'Previous or next step'],
      ['Enter', 'Mark the step done'],
      ['N', 'Next step still to do'],
      ['Page Down', 'The same, for a foot pedal'],
    ],
  ],
];
// the desktop app has a few of its own
if (window.__TAURI__) KEYS[0][1].push(['Ctrl N', 'New project'], ['Ctrl 1 2 3', 'Checks, guide, simulate']);
function showKeys() {
  closeMenus();
  $('keylist').innerHTML = KEYS.map(
    ([h, rows]) =>
      `<section><h4>${h}</h4>${rows.map(([k, t]) => `<div class="pinrow"><span>${t}</span><kbd>${k.startsWith('@') ? keyOf(k.slice(1)) : k}</kbd></div>`).join('')}</section>`,
  ).join('');
  $('keys').showModal();
}
$('keysbtn').onclick = showKeys;
// an entry of the More menu closes it
$('more').addEventListener('click', () => $('more').hidePopover());

// the arrows go the way they point on the screen, however the board is turned or flipped
function onBoardStep([dx, dy], by) {
  for (let k = 0; k < spin; k++) [dx, dy] = [dy, -dx];
  return [(view === 'bottom' ? -dx : dx) * by, dy * by]; // also for the distance of a drag
}

document.addEventListener('keydown', e => {
  if (/INPUT|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
  if (/TEXTAREA/.test(e.target.tagName)) return;
  if (sheetKey(e)) return;
  if (groupKey(e)) {
    e.preventDefault();
    return;
  }
  if (tour !== null && e.key === 'Escape') return endTour();
  if (modeOn()) {
    if (PANELS[tab].key?.(e)) return;
    if (e.key === 'Escape') {
      setTab('checks');
      return;
    }
    if (['rotate', 'lock'].includes(actionOf(e)) || /^(Delete|Backspace)$/.test(e.key)) return;
  }
  if (e.key === 'Escape') {
    if (tape) return stopMeasure();
    lugFrom = null;
    if (from) {
      from = null;
      render();
    } else {
      armed = null;
      pinA = null;
      selRun = null;
      selected = null;
      multi = [];
      setTool('select');
    }
  }
  // with Ctrl these keys are the browser's own zoom
  const zoomKey = { '+': '+', '=': '+', '-': '-', 0: '0' }[e.key];
  if (zoomKey && !e.ctrlKey && !e.metaKey && !e.altKey && view !== 'schematic') zoomTo(zoomKey)();
  if (e.key === 'F8') {
    e.preventDefault();
    stepFinding(e.shiftKey ? -1 : 1);
  }
  // a jumper on its way: Enter ends it at its last corner, Backspace takes that corner back
  if (from && bends.length && (e.key === 'Enter' || e.key === 'Backspace')) {
    e.preventDefault();
    if (e.key === 'Enter') return endJumper(bends.at(-1));
    bends.pop();
    return rubber(S());
  }
  const action = actionOf(e);
  if (TOOLBAR.some(t => t[0] === action)) setTool(action);
  if (action === 'rotate') {
    const turns = e.shiftKey ? 3 : 1; // Shift turns the other way
    if (armed) {
      armedRot = (armedRot + turns) % 4;
      if (S() && view !== 'schematic') ghost(S()); // it turns at once, without waiting for the pointer to move
    } else if (selected) {
      const d = clone(doc);
      const p = d.parts.find(q => q.ref === selected);
      if (p.onCase) return toast('A part on the case has no direction on the board. Drag its pads instead.', true);
      p.rot = ((p.rot || 0) + turns) % 4;
      if (!fits(d, cat, p)) {
        // turned where it stands it would sit on something, so it goes to the nearest room, or stays as it was
        const rest = { ...d, parts: d.parts.filter(q => q !== p) },
          to = settle(rest, cat, p.id, p.x, p.y, p.rot, p.ref, joinNow());
        if (!to) return toast('There is no room to turn this part here.', true);
        Object.assign(p, { x: to.x, y: to.y });
      }
      commitMoved(d);
    }
  }
  if (action === 'flip' && !modeOn()) $(view === 'bottom' ? 'vtop' : 'vbot').click();
  if (action === 'spin' && view !== 'schematic') turnView();
  if (action === 'stand' && selected) {
    const d = clone(doc);
    const p = d.parts.find(q => q.ref === selected);
    if (canStand(cat.get(p.id)) && !p.onCase) {
      if (p.up) delete p.up;
      else p.up = true;
      commitMoved(d);
    } else toast('Only resistors and axial diodes can stand on end.', true);
  }
  if (action === 'lock' && selected && !armed) {
    if (doc.parts.some(q => q.ref === selected)) commit(toggleFixed(doc, selected));
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selRun) {
    const [kind, i] = selRun.split(':');
    selRun = null;
    commit(removeConductor(doc, cat, kind, +i));
    return;
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
    const d = removeWithHelpers(doc, selected);
    commitWired(d);
    selected = null;
  }
  const onBoard = doc.parts.some(q => q.ref === selected); // undo can leave a stale selection
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    if (onBoard && !modeOn()) duplicate();
  }
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step && onBoard && !armed && view !== 'schematic') {
    e.preventDefault();
    const by = e.shiftKey ? 5 : 1; // Shift for longer moves
    nudge(...onBoardStep(step, by));
  }
  const z = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z',
    y = (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'));
  if (z || y) {
    e.preventDefault();
    // beside the editor these are still the text's: the board's history would swap the program under it
    if (codeOpen) {
      $('csrc').focus({ preventScroll: true });
      stepHistory(z);
    } else if (z) undo();
    else redo();
  }
});

for (const d of document.querySelectorAll('dialog'))
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-close]')) d.close();
  });

// never the browser's "save this page"
addEventListener(
  'keydown',
  e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 's') return;
    e.preventDefault();
    if (document.querySelector('dialog[open]')) return;
    if (codeOpen && tab === 'sim' && !e.shiftKey) saveCode();
    else {
      if (codeOpen) saveCode();
      saveProject(e.shiftKey);
    }
  },
  true,
);

document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase();
  if (mod && k === 'k') {
    e.preventDefault();
    showCommands();
  }
  if (document.querySelector('dialog[open]')) return;
  if (mod && k === 'o') {
    e.preventDefault();
    showProjects();
  }
  if (window.__TAURI__ && mod && k === 'n') {
    e.preventDefault();
    newProject();
  }
  if (window.__TAURI__ && mod && /^[123]$/.test(k)) {
    e.preventDefault();
    setTab(['checks', 'guide', 'sim'][k - 1]);
  }
  if (e.key === '?' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) showKeys();
});
