// The parts drawer: what you have at home, and what this board still needs.

const STOCK_KEY = 'perfwright-stock';
let stock = [],
  stockBefore = null; // to take back "I built it"
try {
  stock = readStock(localStorage.getItem(STOCK_KEY), cat);
} catch {}
function keepStock(next) {
  stock = next;
  try {
    localStorage.setItem(STOCK_KEY, JSON.stringify(stock));
  } catch {
    toast('Storage is full or blocked, so the drawer is lost when you close this window.', true);
  }
  render();
}
const drawerInput = (id, value) =>
  `<input type="number" min="0" max="99999" data-stock="${esc(id)}" data-stock-value="${esc(value || '')}" value="${stockOf(stock, id, value)}" aria-label="How many you have">`;
// in the Part panel. A part from the library has no value yet, so one can be typed: { id, value }
let typed = {};
function drawerField(id, part) {
  const open = !part && /^(res|cap|ind|pot|led)-/.test(id),
    value = part ? part.value : typed.id === id ? typed.value : '';
  const which = open
    ? `<input data-stock-type="${esc(id)}" value="${esc(value)}" placeholder="value, such as 4.7k" aria-label="Value">`
    : '';
  return `<label class="field">In my drawer${which}${drawerInput(id, value)}</label>`;
}
function drawerChange(e) {
  const { stock: id, stockValue, stockType } = e.target.dataset;
  if (stockType !== undefined) {
    typed = { id: stockType, value: cleanText(e.target.value) };
    render();
    return true;
  }
  if (id === undefined) return false;
  stockBefore = null;
  keepStock(setStock(stock, id, stockValue, +e.target.value));
  return true;
}
const partName = ({ def, value }) => `${esc(def.name)}${value ? ` <b>${esc(value)}</b>` : ''}`;
function needRow(line, i) {
  const { id, value, refs, missing, near } = line;
  const state = missing ? `<span class="buy">buy ${missing}</span>` : ic('check');
  const swap = near
    ? `<div class="near">You have <b>${esc(near.value)}</b>, ${Math.abs(near.off * 100).toFixed(0)} % ${near.off > 0 ? 'more' : 'less'}. <button class="link" data-near="${i}">Use it for ${near.refs.join(', ')}</button></div>`
    : '';
  return `<div class="need"><span>${refs.length} × ${partName(line)}<small>${refs.join(', ')}</small></span>${drawerInput(id, value)}${state}${swap}</div>`;
}

addTool('drawer', {
  group: 'Bench',
  title: 'Parts drawer',
  text: 'What you have, what to buy',
  icon: 'package-open',
  colour: '#c79bff',
  html() {
    const { lines } = compareStock(partList(doc, cat), stock),
      missing = lines.reduce((sum, line) => sum + line.missing, 0);
    const needed = doc.parts.length
      ? `${missing ? note('info', `${plural(missing, 'part')} to buy for this board.`) : note('ok', 'You have everything for this board.')}
        ${lines.map(needRow).join('')}
        <div class="row">${missing ? `<button class="primary" data-shopping>${ic('download')}Shopping list</button>` : ''}<button data-built>${ic('check')}I built it</button>${stockBefore ? '<button data-unbuilt>Undo</button>' : ''}</div>
        <p class="fine"><b>I built it</b> takes the parts of this board out of the drawer.</p>`
      : note('info', 'Place some parts to compare them with your drawer.');
    const others = stock.filter(entry => !lines.some(line => line.id === entry.id && line.value === entry.value));
    const rest = others
      .map(entry => ({ ...entry, def: cat.get(entry.id) }))
      .filter(entry => entry.def)
      .sort(
        (a, b) => a.def.name.localeCompare(b.def.name) || a.value.localeCompare(b.value, undefined, { numeric: true }),
      )
      .map(entry => `<div class="need"><span>${partName(entry)}</span>${drawerInput(entry.id, entry.value)}</div>`);
    return `<p class="fine">Type how many you have. The drawer is kept on this computer, for every project.</p>${needed}
      ${rest.length ? `<h4>${ic('package-open')}Also in the drawer</h4>${rest.join('')}` : ''}
      <p class="fine">To add another part, click it in the library and fill in <b>In my drawer</b>.</p>`;
  },
  change: drawerChange,
  click(e) {
    const near = e.target.closest('[data-near]')?.dataset.near;
    if (near !== undefined) useNear(compareStock(partList(doc, cat), stock).lines[near]);
    else if (e.target.closest('[data-shopping]')) exportAs('shopping');
    else if (e.target.closest('[data-built]')) {
      stockBefore = stock;
      keepStock(useUp(partList(doc, cat), stock));
      toast('Taken out of the drawer.');
    } else if (e.target.closest('[data-unbuilt]')) {
      const before = stockBefore;
      stockBefore = null;
      keepStock(before);
    }
  },
});
function useNear({ near }) {
  const next = clone(doc);
  for (const part of next.parts) if (near.refs.includes(part.ref)) part.value = near.value;
  commit(next);
  toast(
    `${near.refs.join(', ')} ${near.refs.length > 1 ? 'are' : 'is'} now ${near.value}. Simulate again if the exact value matters.`,
  );
}
