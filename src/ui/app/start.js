// Opens the last board and draws the page for the first time.

drawTabs();
try {
  const s = localStorage.getItem('perfwright');
  if (s) doc = parseProject(s, cat);
} catch {}
window.__pw = {
  get photo() {
    return photo;
  },
  get displays() {
    return displays();
  },
  holeOnScreen: c => holeOnScreen(c),
  get doc() {
    return doc;
  },
  set doc(d) {
    doc = d;
    render();
  },
  cat,
  thumb,
  kindOf,
  E: {
    generate,
    route,
    drc,
    erc,
    lvs,
    score,
    autoPlace,
    compareRouters,
    minimizeJumpers,
    fitBoard,
    powerBudget,
    mcuPinCheck,
    guide,
  },
};
renderList();
applyPrefs();
render();
document.fonts?.ready.then(render);
if (!doc.parts.length) showGallery();
openShared(); // a link to a board
