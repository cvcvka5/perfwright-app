// Offers names, pins and short help while you type in the code editor.

// from: where the word begins, list: what fits, pick: the chosen row, call: the function the cursor is inside
let offer = null;
const offerHelp = ({ name, sign, help }) =>
  sign || help ? `<b>${esc(name)}${esc(sign ?? '')}</b>${help ? ' ' + esc(help) : ''}` : '';
function closeOffer() {
  offer = null;
  $('coffer').hidden = true;
  $('csrc').removeAttribute('aria-activedescendant');
}
// asked: whether the person pressed Ctrl and Space, so that a list without a first letter is fine too
function openOffer(asked) {
  const t = $('csrc'),
    at = t.selectionEnd,
    board = brain();
  if (!board || t.selectionStart !== at || document.activeElement !== t) return closeOffer();
  const { from, list, call } = MCU.suggest(t.value, at, board.id, boardPins(doc, cat, board), otherFiles()),
    word = t.value.slice(from, at),
    // one letter is too little to go by, and a name that is complete needs no list
    fits =
      asked ||
      ['pin', 'file', 'library'].includes(list[0]?.kind) ||
      t.value[from - 1] === '.' ||
      (word.length > 1 && !list.some(({ name }) => name === word));
  offer = { from, list: fits ? list : [], pick: 0, call };
  if (!offer.list.length && !call) return closeOffer();
  drawOffer();
}
function drawOffer() {
  const { from, list, pick, call } = offer,
    t = $('csrc'),
    box = $('coffer');
  $('cofferlist').innerHTML = list
    .map(
      ({ name, kind, help }, i) =>
        `<div role="option" id="coffer${i}" data-i="${i}" aria-selected="${i === pick}">${esc(name)}<small>${esc(kind === 'pin' ? help : kind)}</small></div>`,
    )
    .join('');
  $('cofferhelp').innerHTML =
    (list[pick]?.kind !== 'pin' && list[pick] && offerHelp(list[pick])) || (call ? offerHelp(call) : '');
  if (list.length) t.setAttribute('aria-activedescendant', 'coffer' + pick);
  else t.removeAttribute('aria-activedescendant');
  box.hidden = false;
  // under the word, or above it where there is no room
  const lines = t.value.slice(0, from).split('\n'),
    high = lineHeight(),
    x = 10 + textWidth(lines.at(-1)) - t.scrollLeft,
    y = 8 + lines.length * high - t.scrollTop,
    { offsetWidth: w, offsetHeight: h } = box,
    above = y + h > t.clientHeight && y - high - h > 0;
  box.style.left = Math.max(4, Math.min(x, t.clientWidth - w - 4)) + 'px';
  box.style.top = (above ? y - high - 2 - h : y + 2) + 'px';
  $('coffer' + pick)?.scrollIntoView({ block: 'nearest' });
}
function takeOffer(i) {
  const { from, list } = offer,
    t = $('csrc'),
    { name, insert = name } = list[i];
  t.setSelectionRange(from, t.selectionEnd);
  typeCode(insert);
  closeOffer();
}
$('csrc').addEventListener('input', e => {
  const t = e.target,
    // after #include a quote, a bracket or a dash belongs to the name that is offered
    header = /(^|\n)[ \t]*#[ \t]*include[ \t]*["<][\w.-]*$/.test(t.value.slice(0, t.selectionEnd)),
    one = e.inputType === 'insertText' && (header || /^[\w.(,= ]$/.test(e.data ?? ''));
  if (one || (offer && e.inputType === 'deleteContentBackward')) openOffer(false);
  else closeOffer();
});
// comes before the keys of the editor itself, which would indent or start a new line
$('csrc').addEventListener('keydown', e => {
  if (e.isComposing) return;
  const done = () => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  if (e.ctrlKey && e.code === 'Space') {
    done();
    return openOffer(true);
  }
  if (!offer) return;
  const { list, pick } = offer;
  if (e.key === 'Escape') {
    done();
    return closeOffer();
  }
  if (/^(Arrow(Left|Right)|Home|End|Page(Up|Down))$/.test(e.key) || !list.length) {
    if (e.key.length > 1 && e.key !== 'Backspace' && e.key !== 'Shift') closeOffer();
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    done();
    offer.pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    return drawOffer();
  }
  if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    done();
    takeOffer(pick);
  }
});
$('csrc').addEventListener('blur', closeOffer);
$('csrc').addEventListener('pointerdown', closeOffer);
$('csrc').addEventListener('scroll', closeOffer);
// the list must not take the cursor out of the text
$('coffer').addEventListener('pointerdown', e => e.preventDefault());
$('cofferlist').addEventListener('click', e => {
  const row = e.target.closest('[data-i]');
  if (row) takeOffer(+row.dataset.i);
});
