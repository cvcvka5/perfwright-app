// New projects: from a sentence, a demo, a list of parts and nets, or a file made by another tool.
import { newDoc, addPart, withRoutes } from '../core/doc.mjs';
import { generate, circuitAsked } from '../core/recipes.mjs';
import { mentions } from '../core/intent.mjs';
import { withBoard } from '../core/smart.mjs';
import { route } from '../core/route.mjs';
import { sentenceDemo, DEMOS } from '../core/demos.mjs';
import { twoBoards } from '../core/multidemo.mjs';
import { isKicad, importKicad, updateFromKicad } from '../core/kicad.mjs';
import { isSchematic, isOldSchematic, readSchematic } from '../core/kicadsch.mjs';
import { isWokwi, importWokwi } from '../core/wokwi.mjs';
import { isZip, readZip } from '../core/zip.mjs';
import { PROGRAM_FILE } from '../core/sources.mjs';
import { isShare, readShare } from '../core/share.mjs';
import { useParts } from '../core/measured.mjs';
import { catalog, loadProject, parseProjectText, readInput } from './project.mjs';
import { applyOps, joinPins, layOut, generateProgram } from './edit.mjs';

function emptyState(name, board) {
  const state = { cat: catalog(), doc: newDoc(30, 20), name };
  if (board?.kind || board?.cols || board?.rows) applyOps(state, [{ ...board, op: 'set_board' }], { reroute: false });
  return state;
}

// parts: [{ ref?, id, value?, x?, y?, rot?, on_case? }]. nets: { GND: ["U1.GND", ...] } or [{ name, pins }].
function fromParts(name, parts, nets, board) {
  const state = emptyState(name, board),
    { cat } = state,
    given = new Map(),
    loose = parts.some(p => p.x === undefined || p.y === undefined);
  // everything goes down first, wherever it lands, so that pins can be named; the layout comes afterwards
  for (const [i, p] of parts.entries()) {
    if (!cat.get(p.id)) throw new Error(`Unknown part "${p.id}". Find ids with search_parts.`);
    const d = addPart(state.doc, cat, p.id, p.x ?? 1 + ((i * 7) % 20), p.y ?? 1 + ((i * 5) % 14), p.rot ?? 0, p.value),
      made = d.parts.at(-1);
    if (p.ref) {
      if (!/^[A-Za-z]{1,6}\d{1,4}$/.test(p.ref) || d.parts.slice(0, -1).some(q => q.ref === p.ref))
        throw new Error(`"${p.ref}" is not a free part reference such as R1 or U2`);
      made.ref = p.ref;
    }
    given.set(made.ref, p);
    state.doc = d;
  }
  const list = Array.isArray(nets) ? nets : Object.entries(nets || {}).map(([net, pins]) => ({ name: net, pins }));
  for (const net of list) joinPins(state, net.pins, net.name);
  if (loose) {
    for (const part of state.doc.parts) {
      const p = given.get(part.ref);
      if (p.x !== undefined && p.y !== undefined) part.fixed = true;
    }
    layOut(state);
    for (const part of state.doc.parts) if (given.get(part.ref).x !== undefined) delete part.fixed;
  } else state.doc = withRoutes(state.doc, route(state.doc, cat).routes);
  for (const [ref, p] of given) if (p.on_case) applyOps(state, [{ op: 'part_to_case', ref }]);
  return state;
}

// what the page's text box would make of a sentence
function fromText(name, text, board) {
  const cat = catalog(),
    wanted = mentions(text),
    made = !circuitAsked(text) && wanted.parts.length === 1 ? withBoard(text, cat) : null,
    g = made || withBoard(text, cat) || generate(text, cat);
  if (g.ok) {
    useParts(cat, g.doc);
    const state = { cat, doc: withRoutes(g.doc, route(g.doc, cat).routes), name };
    if (board?.kind || board?.cols || board?.rows) applyOps(state, [{ ...board, op: 'set_board' }]);
    return { state, notes: g.notes };
  }
  if (!wanted.parts.length && !wanted.boards.length)
    throw new Error(`${g.error || 'No circuit or part found in this.'} See list_library for what it understands.`);
  const state = emptyState(name, board);
  applyOps(state, [{ op: 'add_parts_from_text', text }]);
  return { state };
}

function fromDemo(name, demo, board) {
  const cat = catalog(),
    known = DEMOS.find(([ask, title]) => ask === demo || title.toLowerCase() === String(demo).toLowerCase()),
    ask = known?.[0];
  if (!ask) throw new Error(`No demo "${demo}". See list_library.`);
  let doc;
  if (ask === '__serial' || ask === '__wire') doc = twoBoards(ask.slice(2), cat);
  else if (ask.startsWith('__'))
    return fromText(name, ask === '__nano' ? 'shift register LEDs' : 'BME280 with Pico', board);
  else doc = sentenceDemo(ask, cat);
  const state = { cat, doc, name: name === 'board' ? known[1] : name };
  if (board?.kind || board?.cols || board?.rows) applyOps(state, [{ ...board, op: 'set_board' }]);
  return { state };
}

export function create({ name = 'board', description, demo, parts, nets, board, program, ops }) {
  const sources = [description, demo, parts].filter(v => v !== undefined);
  if (sources.length > 1) throw new Error('Give only one of "description", "demo" and "parts"');
  let made;
  if (description !== undefined) made = fromText(name, description, board);
  else if (demo !== undefined) made = fromDemo(name, demo, board);
  else if (parts !== undefined) made = { state: fromParts(name, parts, nets, board) };
  else made = { state: emptyState(name, board) };
  if (ops) applyOps(made.state, ops);
  if (program === true) generateProgram(made.state);
  return made;
}

// from: a file (KiCad netlist or schematic, a zip of a KiCad project, a Wokwi diagram.json, a project) or a share link
export async function importFrom({ from, sketch, update, name }) {
  if (typeof from !== 'string' || !from) throw new Error('"from" is a file path or a share link');
  const hash = from.includes('#') ? from.slice(from.indexOf('#')) : '';
  if (isShare(hash)) {
    const cat = catalog(),
      { text } = await readShare(hash, cat);
    return { state: parseProjectText(text) };
  }
  const bytes = readInput(from, null),
    texts = new Map();
  if (isZip(bytes))
    for (const [file, text] of await readZip(
      bytes,
      inside =>
        /\.(json|net|ino|py|h|hpp|c|cpp|kicad_sch|sch)$/i.test(inside) &&
        !/(^|\/)(__MACOSX|_autosave-|\._)/.test(inside),
    ))
      texts.set(file, text);
  else texts.set(from, bytes.toString('utf8'));
  const names = [...texts.keys()],
    sheets = new Map([...texts].filter(([file, text]) => /\.(kicad_)?sch$/i.test(file) || isSchematic(text)));
  let source,
    code,
    others = [];
  if (sheets.size) {
    if ([...sheets.values()].some(isOldSchematic))
      throw new Error('This schematic is from KiCad 5 or older. Open and save it in KiCad 6 or newer first.');
    source = readSchematic(sheets.size === 1 ? [...sheets.values()][0] : sheets);
  } else {
    const main =
      names.length === 1
        ? names[0]
        : names.find(n => /diagram\.json$/i.test(n)) || names.find(n => /\.(perfwright|json|net)$/i.test(n));
    source = texts.get(main);
    if (source === undefined) throw new Error('There is no project in this file.');
    const program = names.find(n => /\.ino$|(^|\/)main\.py$/i.test(n));
    code = texts.get(program);
    others = [...texts].filter(([n]) => n !== program && PROGRAM_FILE.test(n));
  }
  const state = { cat: catalog(), doc: null, name: name || 'imported' };
  if (typeof source !== 'string' || isKicad(source)) {
    if (update) {
      const open = loadProject(update),
        made = updateFromKicad(open.doc, source, open.cat),
        { doc, ...report } = made;
      return { state: { ...open, doc }, report };
    }
    const { doc, ...report } = importKicad(source, state.cat);
    return { state: { ...state, doc }, report };
  }
  if (isWokwi(source)) {
    if (sketch) code = readInput(sketch);
    const { doc, ...report } = importWokwi(source, state.cat, code || '', others);
    return { state: { ...state, doc }, report };
  }
  if (!String(source).trimStart().startsWith('{'))
    throw new Error('Not a KiCad netlist or schematic, a Wokwi diagram or a Perfwright project.');
  return { state: parseProjectText(source) };
}
