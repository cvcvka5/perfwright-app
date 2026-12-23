// Printing at true size: a sheet goes into a part of the page that only the printer sees.

// an SVG sheet as a picture of its own, so its patterns cannot clash with those of the board on screen
const sheetImage = markup => {
  const [, w, h] = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(markup);
  return `<img style="width:${w}mm;height:${h}mm" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}" alt="">`;
};
// the sheets as a page of their own, for a browser to print; the styles repeat the print rules of app.css
const printPage = blocks =>
  `<!doctype html><meta charset="utf-8"><title>Perfwright print</title><style>@page{margin:8mm}body{margin:0;font:10pt/1.4 system-ui,sans-serif}img,svg{display:block;break-inside:avoid}body>img+img{break-before:page}figure{margin:0 0 6mm;break-inside:avoid}</style><body>${blocks}<script>onload=()=>print()<\/script>`;
// blocks is markup whose sizes are in mm; a block is never split over two pages if it fits on one
async function printOut(blocks) {
  const area = $('printarea');
  area.innerHTML = blocks;
  try {
    await Promise.all([...area.querySelectorAll('img')].map(img => img.decode()));
    if (window.__TAURI__) await window.__TAURI__.core.invoke('print_page', { page: printPage(blocks) });
    else window.print();
  } catch (e) {
    toast(e.message || String(e), true);
  }
}
const printSheets = (...sheets) => printOut(sheets.map(sheetImage).join(''));
// A4 inside the margins; larger sheets need larger paper
function printBoard() {
  const sides = doc.board.bread ? ['top'] : ['top', 'bottom'],
    sheets = sides.map(side => printSheet(doc, cat, [side])),
    big = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(sheets[0]);
  toast(
    +big[1] > 194 || +big[2] > 281
      ? 'This board is bigger than one A4 page. Pick larger paper, and keep the scale at 100 %.'
      : 'Keep the print scale at 100 %, not "fit to page".',
  );
  return printSheets(...sheets);
}
$('printbtn').onclick = printBoard;
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'p') return;
  e.preventDefault();
  printBoard();
});
addEventListener('afterprint', () => ($('printarea').innerHTML = ''));
