// The Smart panel: a list of tools, and the panel of the tool that is open.
//
// Each tool describes itself with addTool:
//   group, title, text, icon, colour   its button. A tool without a group has no button
//   run()           does its work at once
//   html()          or shows a panel of its own, with open(), click(e), change(e) and drawOnBoard(s) as needed
//   opens           or leads to another tab

const TOOL_GROUPS = ['Make', 'Improve', 'Check', 'Bench'];
const TOOLS = {};
const addTool = (key, tool) => {
  TOOLS[key] = tool;
};
let toolPanel = null; // key of the tool whose panel is open

function runTool(key) {
  const tool = TOOLS[key];
  if (tool.opens) return setTab(tool.opens);
  if (!tool.html) return tool.run();
  setTab('smart');
  toolPanel = key;
  $('panel').scrollTop = 0;
  tool.open?.();
  render();
}
const toolButton = ([key, { title, text, icon, colour }]) =>
  `<button class="tool" data-s="${key}" style="--c:${colour}"><span class="ib">${ic(icon)}</span><span><b>${title}</b><small>${text}</small></span></button>`;
const toolGroup = group =>
  `<h4 class="grouph">${group}</h4>` +
  Object.entries(TOOLS)
    .filter(([, tool]) => tool.group === group)
    .map(toolButton)
    .join('');

// a tool that works at once shows its result as { icon, title, html, take }
let result = null;
const toolPage = ({ icon, title }, html) =>
  `<div class="row labhead"><button class="sq" data-tools-back aria-label="Back to all tools">${ic('arrow-left')}</button><h3>${ic(icon)}${title}</h3></div>${html}`;
// A result can offer choices: a button with data-offer="key" calls take(key).
function showResult(icon, title, html, take = null) {
  setTab('smart');
  result = { icon, title, html, take };
  $('panel').scrollTop = 0;
  render();
}
function closeTool() {
  toolPanel = null;
  result = null;
}

// Long work is a generator that yields its progress. It runs in short turns so the page stays alive.
// Answers with its result, or null when the circuit was changed meanwhile.
async function patiently(work, onProgress) {
  const key = circuitKey();
  let step = work.next(),
    since = performance.now();
  while (!step.done) {
    if (performance.now() - since > 40) {
      onProgress(step.value);
      render();
      await new Promise(ok => setTimeout(ok));
      if (key !== circuitKey()) return null;
      since = performance.now();
    }
    step = work.next();
  }
  return step.value;
}

addPanel('smart', {
  title: 'Smart',
  icon: 'sparkles',
  html() {
    const open = TOOLS[toolPanel];
    if (open) return toolPage(open, open.html());
    if (result) return toolPage(result, result.html);
    return (lastOut || '') + TOOL_GROUPS.map(toolGroup).join('');
  },
  click(e) {
    if (markParts(e)) return true;
    const offer = e.target.closest('[data-offer]')?.dataset.offer;
    if (offer) result.take(offer);
    else if (e.target.closest('[data-tools-back]')) {
      closeTool();
      render();
    } else if (toolPanel) TOOLS[toolPanel].click?.(e);
    else return false;
    return true;
  },
  change: e => TOOLS[toolPanel]?.change?.(e),
  drawOnBoard: s => TOOLS[toolPanel]?.drawOnBoard?.(s),
});

const table = (head, rows) => {
  const cells = (tag, row) => `<tr>${row.map(cell => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
  return `<div class="tw"><table>${head ? cells('th', head) : ''}${rows.map(row => cells('td', row)).join('')}</table></div>`;
};
