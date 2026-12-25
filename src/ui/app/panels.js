// The panel on the right: its tabs, and handing clicks and keys to the panel that is open.
//
// Each panel describes itself with addPanel, next to its own code:
//   title, icon     its tab
//   html()          what it shows
//   side()          optional, the part of it that goes in the left column while there is room
//   click(e)        optional, returns true when it dealt with the click
//   change(e)       optional
// A panel with takesBoard also owns the board while it is open:
//   open()          called when its tab is chosen
//   drawOnBoard(s)  draws on top of the board
//   boardClick(e)   a click on the board
//   key(e)          returns true when it used the key

// Simulate and Build are modes in the header, so they have no tab here
const TAB_ORDER = ['part', 'checks', 'nets', 'smart'];
const PANELS = {};
const addPanel = (key, panel) => {
  PANELS[key] = panel;
};
const modeOn = () => !!PANELS[tab].takesBoard;

function setTab(next) {
  const last = PANELS[tab],
    panel = PANELS[next];
  if (view === 'schematic' && panel.takesBoard) setView('top');
  showSheet('panel');
  revealPanel();
  closeTool();
  lastOut = null;
  tab = next;
  if (panel.takesBoard) {
    tool = 'select';
    armed = null;
    pinA = null;
    selected = null;
    hl = [];
    $('gallery').hidden = true;
    renderList();
  } else last.close?.();
  if (panel.open) panel.open();
  else render();
}
function leaveModes() {
  if (!modeOn()) return;
  PANELS[tab].close?.();
  tab = 'checks';
}

function drawTabs() {
  const parts = `<button class="narrow" data-sheet="parts" aria-label="Parts to place">${ic('puzzle')}<span>Library</span></button>`;
  $('tabs').innerHTML =
    parts +
    TAB_ORDER.map(key => {
      const { title, icon } = PANELS[key];
      return `<button data-t="${key}">${ic(icon)}<span>${title}</span></button>`;
    }).join('');
}
$('tabs').onclick = e => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.dataset.sheet) return toggleSheet('parts');
  // on a small screen the open tab closes its panel, so the board gets the room
  if (button.dataset.t === tab && getComputedStyle($('right')).display === 'contents') return toggleSheet('panel');
  $('panel').scrollTop = 0;
  setTab(button.dataset.t);
};
onPanes('click', e => {
  if (PANELS[tab].click?.(e)) return;
  const key = e.target.closest('[data-s]')?.dataset.s;
  if (key) runTool(key);
});
onPanes('change', e => PANELS[tab].change?.(e));

// a finding that names parts marks them on the board
function markParts(e) {
  const refs = e.target.closest('[data-refs]')?.dataset.refs;
  if (!refs) return false;
  hl = refs.split(',').filter(Boolean);
  drawBoard();
  return true;
}
// Escape in a panel field puts back what was there
$('panel').addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !e.target.matches('input[data-v], input.netname')) return;
  e.target.value = e.target.defaultValue;
  e.target.blur();
});
