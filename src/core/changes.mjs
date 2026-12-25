// One line on what is different between two states of a board: what an undo step did.

const list = refs => (refs.length > 4 ? `${refs.slice(0, 4).join(', ')} and ${refs.length - 4} more` : refs.join(', '));
const copper = d => Object.values(d.routes || {}).flat();
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function changeNote(before, after) {
  const was = new Map(before.parts.map(p => [p.ref, p])),
    is = new Map(after.parts.map(p => [p.ref, p])),
    added = [...is.keys()].filter(ref => !was.has(ref)),
    removed = [...was.keys()].filter(ref => !is.has(ref)),
    kept = [...is.values()].filter(p => was.has(p.ref)),
    moved = kept.filter(p => ['x', 'y', 'rot'].some(k => p[k] !== was.get(p.ref)[k])),
    valued = kept.filter(p => p.value !== was.get(p.ref).value),
    out = [];
  if (added.length) out.push(`added ${list(added)}`);
  if (removed.length) out.push(`removed ${list(removed)}`);
  if (moved.length) out.push(`moved ${list(moved.map(p => p.ref))}`);
  if (valued.length) out.push(`new value for ${list(valued.map(p => p.ref))}`);
  const { cols, rows } = after.board;
  if (cols !== before.board.cols || rows !== before.board.rows) out.push(`board is now ${cols} × ${rows}`);
  if (!!after.board.strip !== !!before.board.strip || !!after.board.bread !== !!before.board.bread)
    out.push('changed the kind of board');
  if (JSON.stringify(after.nets) !== JSON.stringify(before.nets))
    out.push(`changed the nets (${before.nets.length} to ${after.nets.length})`);
  if (JSON.stringify(after.routes) !== JSON.stringify(before.routes))
    out.push(`copper: ${count(copper(before).length, 'piece')} to ${copper(after).length}`);
  const text = out.join(', ');
  return text && text[0].toUpperCase() + text.slice(1); // empty: nothing that shows on the board
}
