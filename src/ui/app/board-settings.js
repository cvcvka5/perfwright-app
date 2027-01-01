// Settings: the dimensions of the board and of the parts on it, to fit what is on the desk.

const dimField = ({ key, label, min, max }) =>
  `<label>${label}, mm<input data-dim="${key}" type="number" step="0.01" min="${min}" max="${max}" value="${+dimsOf(doc.board)[key].toFixed(2)}"></label>`;
const countField = (key, label, most) =>
  `<label>${label}, holes<input data-count="${key}" type="number" min="6" max="${most}" value="${doc.board[key]}"></label>`;

addTool('dims', {
  group: 'Make',
  title: 'Board settings',
  text: 'Spacing, size, thickness, part sizes',
  icon: 'settings',
  colour: '#8fd17a',
  html() {
    const bread = doc.board.bread,
      [w, h] = boardSize(doc.board),
      ids = [...new Set(doc.parts.map(part => part.id))];
    return `<p class="fine">${w.toFixed(1)} × ${h.toFixed(1)} mm. Kept with this project. Parts keep their real size, so another spacing changes how many holes they cover.</p>
      <div class="labform">${countField('cols', 'Columns', 120)}${bread ? '' : countField('rows', 'Rows', 80)}
      ${DIMS.filter(d => !bread || d.key === 'thickness')
        .map(dimField)
        .join('')}</div>
      <div class="row"><button data-dims-reset>Usual 2.54 mm board</button></div>
      <h4 class="grouph">Part sizes</h4>
      <p class="fine">Pick a part to enter your own.</p>
      ${
        ids.length
          ? `<div class="row">${ids.map(id => `<button data-measure="${id}">${ic('ruler')}${esc(cat.get(id).name)}</button>`).join('')}</div>`
          : note('info', 'Place a part to change its size.')
      }`;
  },
  change(e) {
    const { dim, count } = e.target.dataset;
    // an emptied box means nothing, not zero
    if ((dim || count) && e.target.value === '') return render();
    try {
      if (dim) commit(setDim(doc, dim, +e.target.value));
      if (count) {
        const most = { cols: 120, rows: 80 },
          d = clone(doc),
          size = { cols: d.board.cols, rows: d.board.rows };
        size[count] = Math.max(6, Math.min(most[count], +e.target.value | 0));
        d.board = resized(d.board, size.cols, size.rows);
        zoomed = false;
        commit(d);
      }
    } catch (err) {
      toast(err.message, true);
      render();
    }
  },
  click(e) {
    const measure = e.target.closest('[data-measure]');
    if (measure) return measurePart(measure.dataset.measure);
    if (!e.target.closest('[data-dims-reset]')) return;
    const d = clone(doc);
    for (const { key } of DIMS) delete d.board[key];
    commit(d);
  },
});
// the gear opens the same settings in a box of their own, where they cannot be missed
function fillBoardDialog() {
  const at = $('boarddlg').scrollTop;
  $('boarddlg').innerHTML =
    `<header><h2>Board settings</h2><button class="sq" data-x aria-label="Close">${ic('x')}</button></header><button class="act" data-fit>${ic('minimize-2')}Fit the board to the layout</button>${TOOLS.dims.html()}`;
  $('boarddlg').scrollTop = at;
}
$('dimsbtn').onclick = () => {
  fillBoardDialog();
  $('boarddlg').showModal();
};
$('boarddlg').onchange = e => {
  TOOLS.dims.change(e);
  render();
  fillBoardDialog();
};
$('boarddlg').onclick = e => {
  if (e.target === $('boarddlg') || e.target.closest('[data-x]')) return $('boarddlg').close();
  if (e.target.closest('[data-fit]')) {
    shrinkToFit();
    return fillBoardDialog();
  }
  if (e.target.closest('[data-measure]')) $('boarddlg').close();
  TOOLS.dims.click(e);
  if ($('boarddlg').open && e.target.closest('[data-dims-reset]')) {
    render();
    fillBoardDialog();
  }
};
function shrinkToFit() {
  const d = shrinkBoard(doc, cat);
  if (!d)
    return toast(
      doc.board.bread
        ? 'A breadboard comes in set sizes.'
        : doc.parts.length
          ? 'The board is as small as the layout allows.'
          : 'Place a part first.',
    );
  zoomed = false;
  commit(d);
  render();
  toast(`The board is now ${d.board.cols} × ${d.board.rows} holes. Ctrl+Z puts it back.`);
}
