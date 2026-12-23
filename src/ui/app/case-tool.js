// The case and drill template tool: choose a box, place the parts and the board in it, and export the holes.

const num = (key, value, label, more = '') =>
  `<label><small>${label}</small><input type="number" step="0.5" data-case="${key}" value="${value ?? ''}" aria-label="${label}" ${more}></label>`;
const choose = (key, value, options, label) =>
  `<label><small>${label}</small><select data-case="${key}" aria-label="${label}">${options
    .map(([v, text]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(text)}</option>`)
    .join('')}</select></label>`;

// the faces that hold something, drawn as seen from outside; a hole can be dragged
function facePictures() {
  const b = CASE.boxOf(doc.enclosure);
  return CASE.FACES.filter(face => doc.parts.some(p => p.onCase && doc.enclosure.place[p.ref]?.face === face))
    .map(face => {
      const [w, h] = CASE.faceSize(b, face);
      return `<figure class="face"><svg viewBox="-1 -1 ${w + 2} ${h + 2}" data-face="${face}" role="img" aria-label="${CASE.FACE_NAMES[face]}"><rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="#fff"/>${CASE.faceSvg(doc, face)}</svg><figcaption>${CASE.FACE_NAMES[face]}, ${w} × ${h} mm</figcaption></figure>`;
    })
    .join('');
}
function casePanel() {
  const e = doc.enclosure,
    b = CASE.boxOf(e);
  const boxes = [
    ['', 'No box'],
    ...CASE.BOXES.map(x => [x.id, `${x.id} (${x.maker}), ${x.l} × ${x.w} × ${x.h} mm`]),
    ['custom', 'My own size'],
  ];
  const pick = `<div class="casegrid one">${choose('box', e?.box || '', boxes, 'Box')}</div>`;
  if (!b) return `<p class="fine">Choose the box the board goes in, to plan its holes.</p>${pick}`;
  const size =
    b.id === 'custom'
      ? `<div class="casegrid four">${num('size.l', b.l, 'Length, mm')}${num('size.w', b.w, 'Width, mm')}${num('size.h', b.h, 'Height, mm')}${num('size.wall', b.floor, 'Wall, mm')}</div>`
      : `<p class="fine">${b.il} × ${b.iw} × ${b.ih} mm inside, from the <a href="${b.source}" target="_blank" rel="noopener">drawing of the maker</a>.</p>`;
  const at = { face: 'lid', x: 0, y: 0, ...e.board },
    [bw, bh] = CASE.boardSize(doc.board);
  const board = `<h4>Board, ${bw.toFixed(1)} × ${bh.toFixed(1)} mm</h4><div class="casegrid">${choose(
    'board.face',
    at.face,
    [
      ['lid', 'On the lid'],
      ['top', 'Behind the top'],
    ],
    'Fixed to',
  )}${num('board.x', at.x, 'x, mm')}${num('board.y', at.y, 'y, mm')}</div>
    <label class="leadrow"><input type="checkbox" data-case="board.turn" ${at.turn ? 'checked' : ''}><span>Turn the board a quarter</span></label>`;
  const faces = CASE.FACES.map(f => [f, CASE.FACE_NAMES[f]]);
  const parts = doc.parts
    .filter(p => p.onCase)
    .map(p => {
      const place = e.place[p.ref] || { face: 'top', x: 0, y: 0 },
        known = CASE.PANEL[p.id];
      return `<h4>${p.ref} <small class="muted">${esc(cat.get(p.id).name)}</small></h4><div class="casegrid four">${choose(`${p.ref}.face`, place.face, faces, `${p.ref} face`)}${num(`${p.ref}.x`, place.x, 'x, mm')}${num(`${p.ref}.y`, place.y, 'y, mm')}${num(`${p.ref}.d`, place.d, 'Hole, mm', `min="1" max="60" placeholder="${known?.d ?? '?'}"`)}</div>
        ${known ? `<p class="fine">${known.d} mm: <a href="${known.source}" target="_blank" rel="noopener">${esc(known.as)}</a>. Check your part.</p>` : ''}`;
    });
  const warnings = CASE.checkEnclosure(doc, cat).map(w => note(w.sev, esc(w.msg)));
  return `${pick}${size}
    ${parts.length ? '' : note('info', 'No part is on the case yet. Right-click a pot, jack or switch and choose Wire off board.')}
    ${parts.length && !warnings.length ? note('ok', 'Everything fits, as far as the known sizes go.') : warnings.join('')}
    ${facePictures()}${board}${parts.join('')}
    <div class="row"><button data-case-arrange>${ic('layout-grid')}Arrange again</button></div>
    <div class="row"><button class="primary" data-case-print>${ic('printer')}Print 1:1</button><button data-case-sheet>${ic('download')}Sheet (HTML)</button><button data-case-svg>${ic('download')}Drill template (SVG)</button></div>
    <p class="fine">x and y are measured from the middle of a face, seen from outside. Screw bosses inside the box and the threads of nuts are not modelled, so hold the parts to the box before drilling.</p>`;
}

function caseChange(e) {
  const key = e.target.dataset.case;
  if (!key) return;
  const value = e.target.value;
  if (key === 'box') return commit(CASE.arrangeCase(CASE.setBox(doc, value), cat));
  const [group, field] = key.split('.');
  if (field === 'turn') return commit(CASE.placeBoard(doc, { turn: e.target.checked }));
  if (field === 'face')
    return commit(
      group === 'board' ? CASE.placeBoard(doc, { face: value }) : CASE.placePart(doc, group, { face: value }),
    );
  const n = value === '' ? 0 : Number(value);
  // the same limits as a project file
  const [lo, hi] = group === 'size' ? { l: [20, 600], w: [20, 600], h: [10, 300], wall: [0.5, 8] }[field] : [-300, 300];
  if (!Number.isFinite(n) || n < lo || n > hi || (field === 'd' && n && (n < 1 || n > 60))) return render();
  if (group === 'size') return commit(CASE.setBox(doc, 'custom', { ...doc.enclosure.size, [field]: n }));
  commit(group === 'board' ? CASE.placeBoard(doc, { [field]: n }) : CASE.placePart(doc, group, { [field]: n }));
}

addTool('case', {
  group: 'Bench',
  title: 'Case and drilling',
  text: 'Box, holes and a drill template',
  icon: 'box',
  colour: '#5ed3c6',
  html: casePanel,
  change: caseChange,
  click(e) {
    if (e.target.closest('[data-case-arrange]')) {
      // every part is placed anew; holes set by hand stay with their parts
      const own = Object.entries(doc.enclosure.place).filter(([, at]) => at.d);
      let next = CASE.arrangeCase({ ...doc, enclosure: { ...doc.enclosure, place: {} } }, cat);
      for (const [ref, at] of own) next = CASE.placePart(next, ref, { d: at.d });
      commit(next);
    } else if (e.target.closest('[data-case-print]'))
      printOut(new DOMParser().parseFromString(CASE.drillSheet(doc, cat, projectName()), 'text/html').body.innerHTML);
    else if (e.target.closest('[data-case-sheet]'))
      saveNow({ name: 'drill-sheet.html', text: CASE.drillSheet(doc, cat, projectName()) });
    else if (e.target.closest('[data-case-svg]'))
      saveNow({ name: 'drill-template.svg', text: CASE.drillSvg(doc, cat, projectName()) });
  },
});
// drag a hole in the drawing of a face
$('panel').addEventListener('pointerdown', down => {
  const hole = down.target.closest('[data-face] .drill');
  if (!hole) return;
  down.preventDefault();
  const picture = hole.closest('svg'),
    ref = hole.querySelector('[data-hole]').dataset.hole,
    from = doc.enclosure.place[ref],
    scale = picture.viewBox.baseVal.width / picture.getBoundingClientRect().width;
  let dx = 0,
    dy = 0;
  const move = m => {
    dx = Math.round((m.clientX - down.clientX) * scale * 2) / 2;
    dy = Math.round((m.clientY - down.clientY) * scale * 2) / 2;
    hole.setAttribute('transform', `translate(${dx} ${dy})`);
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    if (dx || dy) commit(CASE.placePart(doc, ref, { x: from.x + dx, y: from.y + dy }));
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
});
