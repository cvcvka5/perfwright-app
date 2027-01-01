// Find and replace in the code editor: Ctrl+F, and Ctrl+H for the replace row.

let findAt = -1;
// a match in text that has since changed, or in another file, is no longer where it was
function forgetFound() {
  findAt = -1;
  $('cmark').hidden = true;
  $('cfindn').textContent = '';
}
// capitals aside; a pattern, because lowering the text can change its length
const findPattern = () => new RegExp($('cfindfor').value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
const findHits = () => ($('cfindfor').value ? [...$('csrc').value.matchAll(findPattern())].map(hit => hit.index) : []);
// the box round the match is measured on the coloured text, which lies exactly under the typed one
function markFind(at, length) {
  const walker = document.createTreeWalker($('chl'), NodeFilter.SHOW_TEXT),
    range = document.createRange();
  let seen = 0,
    started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = seen + node.length;
    if (!started && at < end) {
      range.setStart(node, at - seen);
      started = true;
    }
    if (started && at + length <= end) {
      range.setEnd(node, at + length - seen);
      break;
    }
    seen = end;
  }
  const box = range.getBoundingClientRect(),
    text = $('chl').getBoundingClientRect(),
    mark = $('cmark');
  Object.assign(mark.style, {
    left: box.left - text.left + 'px',
    top: box.top - text.top + 'px',
    width: box.width + 'px',
    height: box.height + 'px',
  });
  mark.hidden = false;
  const t = $('csrc'),
    x = box.left - text.left,
    y = box.top - text.top;
  if (y < t.scrollTop || y > t.scrollTop + t.clientHeight - 2 * box.height)
    t.scrollTop = Math.max(0, y - t.clientHeight / 3);
  if (x < t.scrollLeft || x + box.width > t.scrollLeft + t.clientWidth)
    t.scrollLeft = Math.max(0, x - t.clientWidth / 3);
  scrollCode();
  // the bar moves to the foot of the editor when it would cover what it found
  const bar = $('cfind');
  bar.classList.remove('low');
  const a = mark.getBoundingClientRect(),
    b = bar.getBoundingClientRect();
  bar.classList.toggle('low', a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
}
// step: 1 for the next match, -1 for the one before, 0 for the first from the cursor on
function findStep(step) {
  const hits = findHits(),
    t = $('csrc');
  $('cmark').hidden = true;
  if (!hits.length) {
    findAt = -1;
    $('cfindn').textContent = $('cfindfor').value ? 'No matches' : '';
    return;
  }
  let i = hits.indexOf(findAt);
  if (step && i >= 0) i = (i + step + hits.length) % hits.length;
  else {
    i = hits.findIndex(at => at >= t.selectionStart);
    if (i < 0) i = 0;
    if (step < 0) i = (i - 1 + hits.length) % hits.length;
  }
  findAt = hits[i];
  const length = $('cfindfor').value.length;
  t.setSelectionRange(findAt, findAt + length);
  $('cfindn').textContent = `${i + 1} of ${hits.length}`;
  markFind(findAt, length);
}
function openFind(replacing) {
  const t = $('csrc'),
    chosen = t.value.slice(t.selectionStart, t.selectionEnd);
  closeOffer();
  $('cfind').hidden = false;
  if (replacing) $('creprow').hidden = false;
  if (chosen && !chosen.includes('\n')) $('cfindfor').value = chosen;
  $('cfindfor').focus();
  $('cfindfor').select();
  findAt = -1;
  findStep(0);
}
function closeFind() {
  $('cfind').hidden = $('creprow').hidden = $('cmark').hidden = true;
  $('csrc').focus({ preventScroll: true });
}
// goes through the editor's own typing, so Ctrl+Z brings the old text back
function replaceFound(all) {
  const words = $('cfindfor').value,
    by = $('crepby').value,
    t = $('csrc'),
    from = document.activeElement;
  if (!findHits().length) return findStep(0);
  if (all) {
    const count = findHits().length;
    typeCode(
      t.value.replace(findPattern(), () => by),
      true,
    );
    findStep(0);
    $('cfindn').textContent = `Replaced ${count}`;
  } else {
    if (findAt < 0) return findStep(0);
    t.setSelectionRange(findAt, findAt + words.length);
    typeCode(by);
    findAt = -1;
    findStep(0);
  }
  from.focus();
}
$('cfindfor').addEventListener('input', () => {
  findAt = -1;
  $('csrc').setSelectionRange($('csrc').selectionStart, $('csrc').selectionStart);
  findStep(0);
});
$('cfind').addEventListener('keydown', e => {
  e.stopPropagation(); // the board's keys are not meant here
  const key = e.key.toLowerCase();
  if (e.key === 'Escape') closeFind();
  else if (e.key === 'Enter' && e.target === $('crepby')) replaceFound(false);
  else if (e.key === 'Enter' && e.target === $('cfindfor')) findStep(e.shiftKey ? -1 : 1);
  else if ((e.ctrlKey || e.metaKey) && (key === 'f' || key === 'h')) openFind(key === 'h');
  else if ((e.ctrlKey || e.metaKey) && key === 's') saveCode();
  else return;
  e.preventDefault();
});
$('cfind').addEventListener('click', e => {
  const act = e.target.closest('[data-search]')?.dataset.search;
  if (act === 'next') findStep(1);
  else if (act === 'back') findStep(-1);
  else if (act === 'one') replaceFound(false);
  else if (act === 'all') replaceFound(true);
  else if (act === 'close') closeFind();
});
