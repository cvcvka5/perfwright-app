// Share a board as a link, and look at a board someone sent as one. Looking changes nothing that is saved.

async function showShare() {
  closeMenus();
  if (!doc.parts.length) return toast('Place a part first, then share the board.', true);
  let link;
  try {
    link = await packShare(projectText());
  } catch (e) {
    return toast(e.message, true);
  }
  const { base, hosted } = shareAddress(location.href, !!window.__TAURI__);
  $('sharelink').value = base + link;
  $('sharenotes').innerHTML =
    note(
      'info',
      'The link holds the whole project, including its code. Photos are left out. Anyone who has the link can read it. The part after # is not sent to a server.',
    ) +
    (hosted
      ? ''
      : note(
          'warning',
          `A link needs the hosted page, and this copy does not run from a web address. So the link points to ${esc(SHARE_ADDRESS)}, and opens once the page is published there.`,
        )) +
    ($('sharelink').value.length > 8000
      ? note('warning', 'This is a long link. Some chat apps cut long links. Check that it opens, or send the file.')
      : '');
  $('sharecopy').innerHTML = ic('copy') + 'Copy link';
  $('share').showModal();
}
$('sharebtn').onclick = showShare;
$('sharelink').onclick = e => e.target.select(); // the link is only ever copied whole
$('sharecopy').onclick = async () => {
  const box = $('sharelink');
  try {
    await navigator.clipboard.writeText(box.value);
  } catch {
    box.select();
    if (!document.execCommand('copy')) return toast('Select the link and copy it.', true);
  }
  $('sharecopy').innerHTML = ic('check') + 'Copied';
};

// the board of the link that is open, as the text of a project file
let sharedText = null;
let shownLink = '';
// draws the board of a link. Parts of the sender's own are in the catalogue only while this is drawn.
function sharedBoard({ doc: theirs, added }) {
  try {
    useParts(cat, theirs);
    const parts = theirs.parts
        .map(
          p =>
            `<div class="pinrow"><span><b>${esc(p.ref)}</b> ${esc(cat.get(p.id).name)}</span><small>${esc(p.value || '')}</small></div>`,
        )
        .join(''),
      nets = theirs.nets
        .map(
          n => `<div class="pinrow"><span><b>${esc(n.name)}</b></span><small>${esc(n.pins.join(', '))}</small></div>`,
        )
        .join(''),
      // as a picture, nothing in it can run or take clicks
      picture = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(theirs, cat, { view: 'top' }));
    return `<p class="fine">Read only. ${theirs.board.cols} × ${theirs.board.rows} holes${theirs.board.strip ? ', stripboard' : ''}.${theirs.programs ? ' It comes with a program, which has not been run.' : ''}</p>
    <img class="sharedpic" src="${picture}" alt="The shared board, seen from the component side">
    <h4>${plural(theirs.parts.length, 'part')}</h4>${parts}
    <h4>${plural(theirs.nets.length, 'net')}</h4>${nets}`;
  } finally {
    for (const def of added) dropOwn(cat, def.id);
    useParts(cat, doc);
  }
}
async function openShared() {
  const link = location.hash;
  if (!isShare(link)) return;
  let title = 'Shared board',
    body,
    text = null;
  try {
    const read = await readShare(link, cat);
    body = sharedBoard(read);
    title = read.doc.name || title;
    text = read.text;
  } catch (e) {
    title = 'This link did not open';
    body = note('error', esc(e.message)) + '<p class="fine">Your saved projects are as they were.</p>';
  }
  if (location.hash !== link) return; // another link arrived meanwhile
  shownLink = link;
  closeMenus();
  sharedText = text;
  $('sharedh').textContent = title;
  $('sharedbody').innerHTML = body;
  $('sharedopen').hidden = text === null;
  if (!$('shared').open) $('shared').showModal();
}
$('sharedopen').onclick = () => {
  const text = sharedText;
  $('shared').close();
  // a board that was never filed as a project is filed first, so the copy cannot take its place
  if (!project()) save();
  try {
    openOwnFormat(text, 'Shared board');
  } catch (e) {
    toast(e.message, true);
  }
};
// once it is closed, a reload shows the person's own board again
$('shared').addEventListener('close', () => {
  sharedText = null;
  // the event comes late: a link pasted since then stays
  if (location.hash === shownLink) history.replaceState(null, '', location.pathname + location.search);
});
addEventListener('hashchange', openShared);
