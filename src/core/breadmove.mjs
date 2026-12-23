// Moves a circuit between a breadboard and a board for soldering. Parts, values and nets stay as they are.
import { bodyRect } from './doc.mjs';
import { BREAD } from './breadboard.mjs';
import { leadList } from './cutlist.mjs';
import { aroundCase } from './leads.mjs';
import { breadPlace, breadProblem, breadRoute } from './breadlayout.mjs';
import { fitBoard } from './place.mjs';
import { clone } from './util.mjs';

const fresh = doc => {
  const d = clone(doc);
  d.routes = { traces: [], wires: [] };
  delete d.done;
  delete d.readings;
  return d;
};

// Returns { doc, failed: [net] }, or { error, refs } when a part cannot go on a breadboard or there is no room.
export function toBread(doc, cat) {
  for (const part of doc.parts) {
    const why = breadProblem(part, cat, doc);
    if (why)
      return { error: `${part.ref} (${cat.get(part.id).name}) cannot go on a breadboard: ${why}.`, refs: [part.ref] };
  }
  const d = fresh(doc);
  d.board = { cols: BREAD.sizes[0], rows: BREAD.rows, maxH: doc.board.maxH || 0, bread: true };
  // where a part sat on the other board means nothing here
  for (const p of d.parts) delete p.fixed;
  // the parts off the board keep off it: the others are placed first, then each lead gets a free hole.
  // A long breadboard is taken when the short one has no hole left for a lead.
  const wanted = leadList(doc, cat).length;
  let placed;
  for (const cols of BREAD.sizes) {
    let none = false;
    placed = aroundCase({ ...d, board: { ...d.board, cols } }, cat, board => {
      const made = breadPlace(board, cat);
      none = !made;
      return made || board;
    });
    if (none) placed = null;
    else if (leadList(placed, cat).length >= wanted) break;
  }
  if (!placed) {
    const widest = d.parts
      .filter(p => !p.onCase)
      .sort((a, b) => {
        const size = p => (r => (r.x1 - r.x0) * (r.y1 - r.y0))(bodyRect(p, cat));
        return size(b) - size(a);
      })[0];
    return {
      error: `There is no room for all parts on a breadboard, starting with ${widest.ref}.`,
      refs: [widest.ref],
    };
  }
  doc.parts.forEach((p, i) => p.fixed && (placed.parts[i].fixed = true));
  const r = breadRoute(placed, cat);
  return { doc: { ...placed, routes: r.routes }, failed: r.failed };
}

// Back to perfboard, on the smallest stock board the circuit fits on. Returns { doc, failed: [net] }.
export function fromBread(doc, cat) {
  const d = fresh(doc);
  d.board = { cols: 30, rows: 20, maxH: doc.board.maxH || 0 };
  for (const p of d.parts) {
    delete p.fixed;
    p.x = p.y = 1;
  }
  const sizes = [
      [30, 20],
      [36, 24],
      [40, 30],
      [50, 30],
      [60, 40],
      [74, 52],
      [90, 60],
      [120, 80],
    ],
    tried = fitBoard(d, cat, sizes),
    made = tried.at(-1)?.doc;
  if (!made) return { error: 'The parts do not fit on the largest perfboard.', refs: [] };
  doc.parts.forEach((p, i) => p.fixed && (made.parts[i].fixed = true));
  return { doc: made, failed: [] };
}
