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
$('dimsbtn').onclick = () => runTool('dims');
