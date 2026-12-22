// Puts imported parts on a board that only has nets so far: starts small and grows until everything is placed and routed.
import { bodyRect, withRoutes } from './doc.mjs';
import { autoPlace } from './place.mjs';
import { route } from './route.mjs';
import { drc } from './checks.mjs';

export const MOST_PARTS = 150;
// Returns { doc, failed: [net] }
export function arrange(doc, cat) {
  const area = doc.parts.reduce((sum, part) => {
    const r = bodyRect(part, cat);
    return sum + (r.x1 - r.x0 + 2) * (r.y1 - r.y0 + 2);
  }, 0);
  const iters = Math.min(20000, 400 * doc.parts.length + 1500);
  let best = null;
  // from about twice the area of the parts
  for (let grow = 2.2; grow < 12; grow *= 1.5) {
    const cols = Math.min(120, Math.max(20, Math.ceil(Math.sqrt(area * grow * 1.6)))),
      rows = Math.min(80, Math.max(14, Math.ceil(cols / 1.6)));
    const placed = autoPlace({ ...doc, board: { cols, rows, maxH: 0 } }, cat, { iters });
    const { routes, failed } = route(placed, cat);
    const bad = drc(placed, cat).filter(x => x.sev === 'error').length + failed.length;
    if (!best || bad < best.bad) best = { bad, doc: withRoutes(placed, routes), failed };
    if (!bad || cols === 120) break;
  }
  return { doc: best.doc, failed: best.failed };
}
