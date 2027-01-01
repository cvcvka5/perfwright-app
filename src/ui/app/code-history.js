// Undo and redo in the code editor, one history for each file. The browser keeps a single one for the text box,
// which would be lost, or carry text across, each time another file is shown.

const HISTORY_MOST = 300;
const histories = new Map();
const boxState = () => {
  const t = $('csrc');
  return { text: t.value, from: t.selectionStart, to: t.selectionEnd };
};
// a renamed file keeps its history, and a deleted one leaves none to a new file of that name
function moveHistory(from, to) {
  const h = histories.get(from);
  histories.delete(from);
  if (h && to) histories.set(to, h);
}
// what is shown now; text that changed from outside the editor starts a new history
function fileHistory() {
  const key = draftKey();
  let h = histories.get(key);
  if (!h || h.now.text !== $('csrc').value) histories.set(key, (h = { past: [], next: [], now: boxState(), typed: 0 }));
  return h;
}
// before a key or an edit, so undoing brings the cursor back to where it was
function markCursor() {
  const h = histories.get(draftKey()),
    now = boxState();
  if (h?.now.text === now.text) h.now = now;
}
let sameStroke = false;
function recordEdit() {
  const h = histories.get(draftKey()),
    now = boxState();
  if (!h || h.now.text === now.text) return;
  // one step takes back a word that was typed in one go, or all that one key did
  const letter =
      now.text.length === h.now.text.length + 1 && now.from > 0 && /[^\s]/.test(now.text[now.from - 1] ?? ''),
    joins = sameStroke || (letter && performance.now() - h.typed < 600);
  if (!joins) h.past.push(h.now);
  if (h.past.length > HISTORY_MOST) h.past.shift();
  h.next.length = 0;
  h.now = now;
  h.typed = letter ? performance.now() : 0;
  sameStroke = true;
  queueMicrotask(() => (sameStroke = false));
}
function stepHistory(back) {
  const h = fileHistory(),
    from = back ? h.past : h.next;
  if (!from.length) return;
  (back ? h.next : h.past).push(h.now);
  h.now = from.pop();
  h.typed = 0;
  const t = $('csrc');
  t.value = h.now.text;
  t.setSelectionRange(h.now.from, h.now.to);
  revealCursor();
  closeOffer();
  edited();
}
// The Undo and Redo of a menu come without a key, and the browser cannot be stopped from making its own change
// to the box first. That change is thrown away and the step is taken from the history kept here.
function menuStep(back) {
  const h = histories.get(draftKey());
  if (!h) return;
  $('csrc').value = h.now.text;
  stepHistory(back);
}
$('csrc').addEventListener('beforeinput', e => {
  if (!e.inputType.startsWith('history')) markCursor();
});
