// Design, Code, Simulate, Build: what the whole window is for. A mode is read from the panel and the editor, so it can
// never disagree with what is on screen.

let designTab = 'checks';
const modeNow = () => (tab === 'guide' ? 'build' : tab === 'sim' ? (codeOpen ? 'code' : 'simulate') : 'design');

function setMode(mode) {
  if (mode === modeNow()) return;
  if (mode !== 'code' || brain()) $('toast').hidden = true; // what it said was about the screen being left
  if (mode === 'code') {
    if (!brain())
      return toast('Put a board that runs a program, such as an Arduino or a Pico, on the design first.', true);
    showSheet(''); // the editor needs the room an open panel takes on a phone
    return openCode();
  }
  if (mode === 'simulate' || mode === 'build') {
    if (codeOpen) closeCode();
    return setTab(mode === 'build' ? 'guide' : 'sim');
  }
  if (codeOpen) closeCode();
  setTab(designTab);
}
// the frame follows: the stylesheet lays each mode out, and the header marks the one that is on
function drawMode() {
  const mode = modeNow();
  if (mode === 'design') designTab = tab;
  document.body.dataset.mode = mode;
  for (const b of $('modes').children) {
    b.classList.toggle('on', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', b.dataset.mode === mode);
  }
  drawFiles();
}
// in Code mode the left side lists the programs, one for each board
function drawFiles() {
  if (modeNow() !== 'code') return;
  const boards = brainsOf(doc),
    shown = brain()?.ref;
  $('files').innerHTML = `<h4>${ic('folder-open')}Programs</h4>${boards
    .map(p => {
      const spoken = boardOf(p.id).language;
      return `<button data-file="${p.ref}" class="${p.ref === shown ? 'on' : ''}" aria-pressed="${p.ref === shown}">${ic('square-code')}<span>${p.ref} · ${esc(cat.get(p.id).name)}<small>${spoken === 'arduino' ? 'sketch.ino' : 'main.py'}</small></span></button>`;
    })
    .join('')}`;
}
$('modes').onclick = e => {
  const mode = e.target.closest('[data-mode]')?.dataset.mode;
  if (!mode) return;
  // on a small screen the mode that is on closes its panel, as an open tab does
  if (mode === modeNow() && mode !== 'code' && getComputedStyle($('right')).display === 'contents')
    return toggleSheet('panel');
  setMode(mode);
};
$('files').onclick = e => {
  const ref = e.target.closest('[data-file]')?.dataset.file;
  if (!ref) return;
  pickBoard(ref);
  render();
};
