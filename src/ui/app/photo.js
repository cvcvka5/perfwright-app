// Compares the soldered board with the plan. The photo stays in memory and is never saved.

let photo = null; // { url, pixels, w, h, side, corners: [[x, y] in 0..1], flat: canvas, flatUrl, mix, at }
const photoOn = () => tab === 'smart' && toolPanel === 'photo' && !!photo,
  marking = () => photoOn() && !photo.flat;
const cornerHoles = () => {
  const { cols, rows } = doc.board,
    l = photo.side === 'bottom' ? cols - 1 : 0,
    r = cols - 1 - l;
  return [
    [l, 0],
    [r, 0],
    [r, rows - 1],
    [l, rows - 1],
  ];
};
async function loadPhoto(file) {
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    return toast('This file is not a picture the app can open.', true);
  }
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)),
    c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  photo = {
    url: c.toDataURL('image/jpeg', 0.85),
    pixels: g.getImageData(0, 0, c.width, c.height),
    w: c.width,
    h: c.height,
    side: photo?.side || 'bottom',
    corners: [
      [0.12, 0.12],
      [0.88, 0.12],
      [0.88, 0.88],
      [0.12, 0.88],
    ],
    flat: null,
    mix: 0.6,
    at: null,
  };
  render();
}
function layPhoto() {
  const { cols, rows } = doc.board,
    k = Math.min(28, Math.sqrt(3e6 / (cols * rows))),
    W = Math.round(cols * k),
    H = Math.round(rows * k),
    px = photo.corners.map(([x, y]) => [x * photo.w, y * photo.h]),
    sx = W / cols,
    sy = H / rows;
  const h =
    spans(px) &&
    perspective(
      [
        [sx / 2, sy / 2],
        [W - sx / 2, sy / 2],
        [W - sx / 2, H - sy / 2],
        [sx / 2, H - sy / 2],
      ],
      px,
    );
  if (!h) return toast('The four marks have to go round the board without crossing.', true);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  c.getContext('2d', { willReadFrequently: true }).putImageData(
    new ImageData(straighten(photo.pixels, h, W, H), W, H),
    0,
    0,
  );
  photo.flat = c;
  photo.at = null; // the order of the list comes from this picture
  photo.data = c.getContext('2d').getImageData(0, 0, W, H);
  photo.flatUrl = c.toDataURL('image/jpeg', 0.85);
  photo.board = cols + 'x' + rows;
  setView(photo.side);
  render();
}
// the places of the solder side, the ones that look different from the plan first
function photoList() {
  const list = lookAt(doc, cat),
    perf = !doc.board.strip && !doc.board.bread,
    seen =
      perf &&
      photo.side === 'bottom' &&
      comparePhoto(photo.data, list, {
        cols: doc.board.cols,
        pins: allPins(doc, cat).map(p => [p.x, p.y]),
        wires: doc.routes.wires,
        flip: true,
      });
  if (seen) list.forEach((l, i) => (l.odd = seen[i]));
  photo.judged = !!seen;
  return list.sort((a, b) => (b.odd?.length || 0) - (a.odd?.length || 0)).slice(0, 80);
}
const oddText = { join: 'No solder seen in a gap', apart: 'Looks like solder between them' };
function photoSummary(list) {
  if (!photo.judged)
    return note(
      'info',
      doc.board.strip
        ? 'On stripboard nothing is marked: the copper under it looks like solder already.'
        : 'Nothing is marked: in this photo solder and bare board look too alike. Even, soft light helps.',
    );
  const n = list.filter(l => l.odd?.length).length;
  return note(
    n ? 'warning' : 'info',
    n
      ? n === 1
        ? '1 place looks different from the plan. It is first in the list and ringed in red.'
        : `${n} places look different from the plan. They are first in the list and ringed in red.`
      : 'Nothing looks different from the plan. That does not prove the joints are good.',
  );
}
const holeOnScreen = ([x, y]) => [photo.side === 'bottom' ? doc.board.cols - 1 - x : x, y];
addTool('photo', {
  group: 'Bench',
  title: 'Compare with a photo',
  text: 'Lay your soldered board over the plan',
  icon: 'camera',
  colour: '#67d3d9',
  drawOnBoard: s => photo && decoratePhoto(s),
  html() {
    if (!doc.parts.length) return note('info', 'Open the board you soldered first.');
    const side = photo?.side || 'bottom',
      pick = `<div class="seg wide">${[
        ['bottom', 'Solder side'],
        ['top', 'Component side'],
      ]
        .map(([k, t]) => `<button data-pside="${k}" class="${k === side ? 'on' : ''}">${t}</button>`)
        .join('')}</div>`,
      file = (text, main) => `<button class="${main ? 'primary' : ''}" data-photo-load>${ic('camera')}${text}</button>`;
    if (!photo)
      return `<p class="fine">Take a photo of your board from straight above, in even light, with all four corners in the picture. It stays on this computer.</p><div class="row">${file('Choose a photo', true)}</div>`;
    if (photo.flat && photo.board !== doc.board.cols + 'x' + doc.board.rows) photo.flat = null;
    if (!photo.flat)
      return `<p class="fine">Which side is it?</p>${pick}<p class="fine">Drag the four marks onto the corner holes of the plan. The label says which hole. If your board is larger than the plan, use the holes where the plan ends.</p><div class="row"><button class="primary" data-lay>${ic('check')}Lay it over the plan</button><button data-turn>${ic('rotate-cw')}Turn</button></div><div class="row">${file('Other photo')}</div>`;
    const list = photoList();
    photo.list = list;
    queueMicrotask(paintCrops);
    return `<label class="knob">Plan<input type="range" min="0" max="1" step="0.02" value="${photo.mix}" data-mix aria-label="From plan to photo">Photo</label>${view !== photo.side ? note('info', 'The photo shows the other side.<br><button data-pshow>Show that side</button>') : ''}
      <div class="row"><button data-remark>${ic('move')}Move the marks</button>${file('Other photo')}</div><h4>${ic('search')}Look closely here</h4><p class="fine">The marks compare colours in your photo. Glare or shadow can fool them and they cannot see a cold joint, so check each place yourself.</p>${side === 'bottom' ? photoSummary(list) : ''}
      ${side === 'bottom' ? list.map((l, i) => `<button class="spot${i === photo.at ? ' on' : ''}" data-spot="${i}"><canvas data-crop="${i}" width="132" height="84"></canvas><span><b class="${l.kind}">${{ join: 'Joined', apart: 'Apart', cut: 'Cut' }[l.kind]}</b>${l.odd?.length ? `<em class="odd">${oddText[l.kind]}</em>` : ''}${esc(l.text)}</span></button>${i === photo.at && l.kind === 'join' ? '<button class="link" data-again>Do this bridge again</button>' : ''}`).join('') || note('info', 'No copper is laid yet.') : note('info', 'Compare where each part sits and which way round it is. For the solder, take a photo of the other side.')}`;
  },
  click(e) {
    const t = e.target,
      side = t.closest('[data-pside]')?.dataset.pside,
      spot = t.closest('[data-spot]')?.dataset.spot;
    if (t.closest('[data-photo-load]')) return $('photofile').click();
    if (side) {
      photo.side = side;
      return render();
    }
    if (t.closest('[data-lay]')) return layPhoto();
    if (t.closest('[data-turn]')) {
      photo.corners = [...photo.corners.slice(1), photo.corners[0]];
      return render();
    }
    if (t.closest('[data-remark]')) {
      photo.flat = null;
      return render();
    }
    if (t.closest('[data-pshow]')) return (setView(photo.side), render());
    if (t.closest('[data-again]')) {
      const l = photo.list[photo.at],
        k = JSON.stringify(l.cells);
      setTab('guide');
      const i = steps().findIndex(s => JSON.stringify(s.cells) === k);
      if (i >= 0) {
        setDone(steps()[i], false);
        goStep(i);
      }
      return;
    }
    if (spot !== undefined) {
      photo.at = +spot;
      if (photo.mix < 0.5) photo.mix = 0.75;
      render();
      const [x, y] = holeOnScreen(photo.list[spot].cells[0]),
        s = $('stage');
      s.scrollTo({ left: x * CELL - s.clientWidth / 2, top: y * CELL - s.clientHeight / 2, behavior: 'smooth' });
    }
  },
});
function paintCrops() {
  // 5.5 x 3.5 holes of the photo around each place
  if (!photo?.flat) return;
  const k = photo.flat.width / doc.board.cols;
  for (const c of $('panel').querySelectorAll('[data-crop]')) {
    const cells = photo.list[c.dataset.crop].cells.map(holeOnScreen),
      xs = cells.map(q => q[0]),
      ys = cells.map(q => q[1]),
      mid = a => (Math.min(...a) + Math.max(...a)) / 2 + 0.5,
      w = Math.max(5.5, Math.max(...xs) - Math.min(...xs) + 2, ((Math.max(...ys) - Math.min(...ys) + 2) * 132) / 84),
      h = (w * 84) / 132,
      g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(photo.flat, (mid(xs) - w / 2) * k, (mid(ys) - h / 2) * k, w * k, h * k, 0, 0, 132, 84);
  }
}
function decoratePhoto(s) {
  if (!photo?.flat || view !== photo.side) return;
  const W = doc.board.cols * CELL,
    H = doc.board.rows * CELL,
    l = photo.at !== null && photo.list?.[photo.at];
  const g = document.createElementNS(NS, 'g');
  g.id = 'photo';
  g.setAttribute('pointer-events', 'none');
  g.innerHTML = `<image href="${photo.flatUrl}" width="${W}" height="${H}" preserveAspectRatio="none" opacity="${photo.mix}"/>${
    l
      ? l.cells
          .map(holeOnScreen)
          .map(
            ([x, y]) =>
              `<circle cx="${x * CELL + CELL / 2}" cy="${y * CELL + CELL / 2}" r="${CELL * 0.5}" fill="none" stroke="#ffcc4d" stroke-width="2.5"/>`,
          )
          .join('')
      : ''
  }${(photo.list || [])
    .flatMap(item => item.odd || [])
    .map(pair => {
      const [a, b] = pair.map(holeOnScreen);
      return `<circle class="odd" cx="${((a[0] + b[0]) / 2 + 0.5) * CELL}" cy="${((a[1] + b[1]) / 2 + 0.5) * CELL}" r="${CELL * 0.42}" fill="none" stroke="var(--bad)" stroke-width="2.5"/>`;
    })
    .join('')}`;
  s.appendChild(g);
}
function drawMarks(stage) {
  const fitted = Math.min((stage.clientWidth - 24) / photo.w, (stage.clientHeight - 24) / photo.h, 1),
    w = photo.w * fitted,
    h = photo.h * fitted,
    holes = cornerHoles();
  stage.innerHTML = `<div class="marks" style="width:${w}px;height:${h}px"><img src="${photo.url}" alt="Your photo" draggable="false"><svg viewBox="0 0 1 1" preserveAspectRatio="none"><polygon vector-effect="non-scaling-stroke"/></svg>${holes.map(([x, y], i) => `<button data-corner="${i}" aria-label="Hole ${x}, ${y}. Move with the arrow keys"><span>${x},${y}</span></button>`).join('')}</div>`;
  placeMarks();
}
function placeMarks() {
  const m = $('stage').querySelector('.marks');
  m.querySelector('polygon').setAttribute('points', photo.corners.map(c => c.join(',')).join(' '));
  m.querySelectorAll('[data-corner]').forEach((b, i) => {
    b.style.left = photo.corners[i][0] * 100 + '%';
    b.style.top = photo.corners[i][1] * 100 + '%';
  });
}
const moveCorner = (i, x, y) => {
  photo.corners[i] = [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
  placeMarks();
};
$('stage').addEventListener('pointerdown', e => {
  const b = marking() && e.target.closest('[data-corner]');
  if (!b) return;
  e.preventDefault();
  b.focus();
  const i = +b.dataset.corner,
    r = $('stage').querySelector('.marks').getBoundingClientRect(),
    dx = e.clientX - (r.left + photo.corners[i][0] * r.width),
    dy = e.clientY - (r.top + photo.corners[i][1] * r.height);
  const move = m => moveCorner(i, (m.clientX - dx - r.left) / r.width, (m.clientY - dy - r.top) / r.height);
  addEventListener('pointermove', move);
  addEventListener('pointerup', () => removeEventListener('pointermove', move), { once: true });
});
$('stage').addEventListener('keydown', e => {
  const b = marking() && e.target.closest('[data-corner]'),
    d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!b || !d) return;
  e.preventDefault();
  e.stopPropagation();
  const i = +b.dataset.corner,
    k = e.shiftKey ? 10 : 1;
  moveCorner(i, photo.corners[i][0] + (d[0] * k) / photo.w, photo.corners[i][1] + (d[1] * k) / photo.h);
});
$('panel').addEventListener('input', e => {
  if (e.target.dataset.mix === undefined) return;
  photo.mix = +e.target.value;
  $('stage').querySelector('#photo image')?.setAttribute('opacity', photo.mix);
});
$('photofile').onchange = () => {
  const f = $('photofile').files[0];
  $('photofile').value = '';
  if (f) loadPhoto(f);
};
