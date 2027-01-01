// Command search (Ctrl+K): every action by name.

const clickOn = id => () => $(id).click();
// offered when the board has more than one of the selected part
function selectAlike() {
  const one = doc.parts.find(p => p.ref === selected),
    same = one ? doc.parts.filter(p => p.id === one.id).map(p => p.ref) : [];
  if (same.length < 2) return [];
  const title = `Select every ${cat.get(one.id).name}`;
  return [{ group: 'Part', title, icon: 'layout-grid', run: () => pick(same) }];
}
function commands(q) {
  const list = [
    ...(selected && doc.parts.some(p => p.ref === selected)
      ? partActions(selected).map(([act, icon, title, key]) => ({
          group: 'Part',
          title: `${title} ${selected}`,
          words: act === 'Delete' ? 'delete erase' : '',
          icon,
          keys: shownKey(key),
          run: () => partAction(act, selected),
        }))
      : []),
    ...selectAlike(),
    ...(picked().length > 1
      ? [
          ['Align left', 'x', 'arrow-left'],
          ['Align tops', 'y', 'arrow-up-from-line'],
        ].map(([title, axis, icon]) => ({ group: 'Part', title, icon, run: () => align(axis) }))
      : []),
    ...(picked().length > 2
      ? [
          ['Space evenly across', 'x'],
          ['Space evenly down', 'y'],
        ].map(([title, axis]) => ({ group: 'Part', title, icon: 'layout-grid', run: () => spread(axis) }))
      : []),
    // only when asked for: a whole board would bury the other commands
    ...(q.trim()
      ? doc.parts.map(p => ({
          group: 'On the board',
          title: `${p.ref} · ${cat.get(p.id).name}${p.value ? ' · ' + p.value : ''}`,
          icon: 'circuit-board',
          run: () => findPart(p.ref),
        }))
      : []),
    ...(q.trim()
      ? doc.nets.map(net => ({
          group: 'On the board',
          title: `Net ${net.name}`,
          words: net.pins.join(' '),
          icon: 'cable',
          run: () => {
            setTab('nets');
            showNet(net.name);
          },
        }))
      : []),
    ...(q.trim()
      ? doc.nets.map(net => ({
          group: 'On the board',
          title: `Select the parts on ${net.name}`,
          icon: 'layout-grid',
          run: () => pick([...new Set(net.pins.map(id => id.split('.')[0]))]),
        }))
      : []),
    { group: 'Board', title: 'Route board', icon: 'route', run: clickOn('route') },
    { group: 'Board', title: 'Measure a distance', icon: 'ruler', run: startMeasure },
    ...[
      ['perf', doc.board.bread ? 'Move to perfboard' : 'Change to perfboard'],
      ['strip', doc.board.bread ? 'Move to stripboard' : 'Change to stripboard'],
      ['bread', 'Move to breadboard'],
    ]
      .filter(([kind]) => kind !== boardKind(doc.board))
      .map(([kind, title]) => ({ group: 'Board', title, icon: 'rows-3', run: () => changeBoard(kind) })),
    { group: 'Board', title: 'Mounting holes in the corners', icon: 'circle-dot', run: drillCorners },
    { group: 'Board', title: 'Clear routes', icon: 'eraser', run: clickOn('clearroute') },
    { group: 'Board', title: 'Fit the board to the layout', icon: 'minimize-2', run: shrinkToFit },
    {
      group: 'Board',
      title: 'Remove all wires',
      words: 'delete clear jumpers traces',
      icon: 'eraser',
      run: removeWires,
    },
    {
      group: 'Board',
      title: 'Remove unnamed nets (N1, N2)',
      words: 'delete net labels auto',
      icon: 'trash-2',
      run: () => removeNets(unnamed(), 'unnamed nets'),
    },
    {
      group: 'Board',
      title: 'Remove all nets',
      words: 'delete net labels connections',
      icon: 'trash-2',
      run: () => removeNets(doc.nets, 'nets'),
    },
    { group: 'Board', title: 'Auto wiring on or off', icon: 'wand-sparkles', run: clickOn('auto') },
    { group: 'Board', title: 'Join touching pins on or off', icon: 'link', run: clickOn('join') },
    { group: 'Board', title: 'Undo', icon: 'undo-2', keys: 'Ctrl Z', run: clickOn('undo') },
    { group: 'Board', title: 'Redo', icon: 'redo-2', keys: 'Ctrl Y', run: clickOn('redo') },
    ...(brain()
      ? [{ group: 'Board', title: `Write ${language().title}`, icon: 'square-code', run: () => openCode() }]
      : []),
    { group: 'Board', title: 'Live bench: a real board over USB (experimental)', icon: 'usb', run: openLiveBench },
    { group: 'View', title: 'Component side', icon: 'cpu', run: clickOn('vtop') },
    {
      group: 'View',
      title: 'Solder side',
      words: 'mirror flip bottom back',
      icon: 'flip-horizontal-2',
      run: clickOn('vbot'),
    },
    ...(selected || picked().length
      ? [
          {
            group: 'View',
            title: 'Zoom to the selection',
            icon: 'zoom-in',
            run: () => zoomToParts(picked().length ? picked() : [selected]),
          },
        ]
      : []),
    { group: 'View', title: 'Schematic', icon: 'workflow', run: clickOn('vsch') },
    { group: 'View', title: '3D view', icon: 'box', run: show3d },
    {
      group: 'View',
      title: 'Fit board to window',
      words: 'zoom',
      icon: 'maximize',
      run: () => $('zoom').querySelector('[data-z="0"]').click(),
    },
    ...[
      ['+', 'Zoom in', 'zoom-in'],
      ['-', 'Zoom out', 'zoom-out'],
    ].map(([z, title, icon]) => ({
      group: 'View',
      title,
      icon,
      keys: z,
      run: zoomTo(z),
    })),
    { group: 'Project', title: 'New project', icon: 'file-plus-2', run: newProject },
    { group: 'Project', title: 'Print the board at true size', icon: 'printer', keys: 'Ctrl P', run: printBoard },
    { group: 'Project', title: 'Share a link to this board', icon: 'share-2', run: showShare },
    { group: 'Project', title: 'Version history', words: 'undo changes', icon: 'history', run: showVersions },
    ...['Design', 'Code', 'Simulate', 'Build'].map(title => ({
      group: 'View',
      title: `${title} mode`,
      icon: 'layout-grid',
      run: () => setMode(title.toLowerCase()),
    })),
    { group: 'Project', title: 'Open a project', icon: 'folder-open', keys: 'Ctrl O', run: showProjects },
    {
      group: 'Project',
      title: 'Import a project, KiCad schematic or netlist, or Wokwi project',
      icon: 'upload',
      run: openDialog,
    },
    {
      group: 'Project',
      title: 'Save to a file',
      words: 'write disk',
      icon: 'download',
      keys: 'Ctrl S',
      run: () => saveProject(),
    },
    {
      group: 'Project',
      title: 'Save to a new file',
      words: 'save as',
      icon: 'download',
      keys: 'Ctrl Shift S',
      run: () => saveProject(true),
    },
    ...(window.__TAURI__
      ? [
          {
            group: 'Project',
            title: 'Check for updates',
            words: 'version release changelog',
            icon: 'refresh-cw',
            run: () => checkForUpdate(true),
          },
        ]
      : []),
    {
      group: 'Project',
      title: 'Demo circuits',
      icon: 'layout-grid',
      run: () => {
        if ($('gallery').hidden) $('demos').click();
      },
    },
    { group: 'Project', title: 'Describe your own part', icon: 'puzzle', run: () => editOwn(null) },
    { group: 'Help', title: 'Theme and text size', icon: 'sun-moon', run: () => showSettings('Appearance') },
    { group: 'View', title: 'Settings', icon: 'settings', keys: 'Ctrl ,', run: () => showSettings() },
    { group: 'View', title: 'Show or hide the parts library', icon: 'puzzle', keys: 'Ctrl B', run: ACTS.library },
    { group: 'View', title: 'Show or hide the side panel', icon: 'list-checks', keys: 'Ctrl Alt B', run: ACTS.panel },
    { group: 'View', title: 'Only the board', icon: 'maximize', keys: 'Ctrl .', run: toggleFocus },
    { group: 'Help', title: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', run: showKeys },
    ...TAB_ORDER.map(key => ({
      group: 'Panel',
      title: `Show ${PANELS[key].title}`,
      icon: PANELS[key].icon,
      run: () => setTab(key),
    })),
    ...TOOLBAR.map(([k, t, i]) => ({ group: 'Tool', title: t, icon: i, keys: keyOf(k), run: () => setTool(k) })),
    ...Object.entries(TOOLS)
      .filter(([, tool]) => tool.group && !tool.opens)
      .map(([key, { title, icon }]) => ({ group: 'Smart', title, icon, run: () => runTool(key) })),
    ...Object.entries(EXPORTS).map(([key, { title }]) => ({
      group: 'Export',
      title: `Export ${title}`,
      icon: 'download',
      run: () => exportAs(key),
    })),
    {
      group: 'Export',
      title: 'Copy a picture of the board',
      words: 'image clipboard png',
      icon: 'copy',
      run: copyPicture,
    },
    { group: 'Export', title: 'Copy the wire list', words: 'clipboard jumpers cut', icon: 'copy', run: copyWireList },
    { group: 'Export', title: 'Copy the parts list', words: 'bom clipboard csv', icon: 'copy', run: copyPartsList },
    ...blocks.map(b => ({ group: 'Block', title: b.name, icon: 'blocks', run: () => placeBlock(b.doc) })),
    ...STARTERS.map(([n, t]) => ({ group: 'Block', title: n, icon: 'blocks', run: () => placeBlock(starter(t)) })),
    ...projectList(store)
      .filter(p => p.id !== store.current)
      .map(p => ({ group: 'Open', title: p.name, icon: 'circuit-board', run: () => openProject(p.id) })),
    ...DEMOS.map(([v, t, i]) => ({ group: 'Demo', title: t, icon: i, run: () => loadDemo(v) })),
  ];
  const found = findCommands(list, q);
  if (q.trim().length < 2) return found;
  const hits = searchParts(CATALOG.parts, q),
    parts = hits.list.slice(0, 6).map(p => ({
      group: 'Add part',
      title: hits.value ? `${p.name} · ${hits.value}` : p.name,
      icon: 'plus',
      run: () => arm(p.id, hits.value),
    }));
  return [
    ...found.slice(0, 8),
    ...parts,
    { group: 'Generate', title: `Build "${q.trim()}"`, icon: 'wand-sparkles', run: () => genText(q.trim()) },
  ];
}
function findPart(ref) {
  leaveModes();
  armed = null;
  multi = [];
  selected = ref;
  render();
  $('stage')
    .querySelector(`g[data-ref="${CSS.escape(ref)}"]`)
    ?.scrollIntoView({ block: 'center', inline: 'center' });
}
function arm(id, value = '') {
  leaveModes();
  if (view === 'schematic') setView('top'); // a new part goes on the side on screen
  armed = id;
  armedRot = 0;
  document.activeElement?.blur(); // the keys are for the part now, not for a search box
  armedValue = value;
  tool = 'select';
  from = null;
  pinA = null;
  tab = 'part';
  panelFor = id;
  $('gallery').hidden = true;
  renderList();
  render();
}
let shown = [],
  at = 0;
function drawCommands() {
  shown = commands($('cmdq').value);
  at = Math.max(0, Math.min(at, shown.length - 1));
  $('cmdlist').innerHTML = shown.length
    ? shown
        .map(
          (c, i) =>
            `<div role="option" id="cmd${i}" aria-selected="${i === at}" data-i="${i}">${ic(c.icon)}<span>${esc(c.title)}</span><small>${c.group}</small>${c.keys ? `<kbd aria-hidden="true">${c.keys}</kbd>` : ''}</div>`,
        )
        .join('')
    : '<p class="fine">Nothing matches.</p>';
  $('cmdq').setAttribute('aria-activedescendant', shown.length ? 'cmd' + at : '');
  $('cmdlist').querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function showCommands() {
  if ($('cmdk').open) return;
  closeMenus();
  $('cmdq').value = '';
  at = 0;
  $('cmdk').showModal();
  drawCommands();
}
function runCommand(i) {
  const c = shown[i];
  if (!c) return;
  $('cmdk').close();
  c.run();
}
$('cmdkbtn').onclick = showCommands;
$('cmdq').oninput = () => {
  at = 0;
  drawCommands();
};
$('cmdq').onkeydown = e => {
  // a page at a time; with Ctrl, Home and End go to the ends, and without it they stay with the text
  const jump = { PageDown: at + 8, PageUp: at - 8, ...(e.ctrlKey && { Home: 0, End: shown.length }) }[e.key];
  if (jump !== undefined) {
    e.preventDefault();
    at = jump;
    drawCommands(); // keeps it inside the list
  }
  const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (move) {
    e.preventDefault();
    at = (at + move + shown.length) % (shown.length || 1);
    drawCommands();
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    runCommand(at);
  }
};
$('cmdlist').onclick = e => {
  const o = e.target.closest('[data-i]');
  if (o) runCommand(+o.dataset.i);
};
