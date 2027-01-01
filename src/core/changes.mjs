// One line on what is different between two states of a board: what an undo step did.

const list = refs => (refs.length > 4 ? `${refs.slice(0, 4).join(', ')} and ${refs.length - 4} more` : refs.join(', '));
const copper = d => Object.values(d.routes || {}).flat();
// without how the wires look and whether they are locked, which have words of their own
const looks = d =>
  JSON.stringify([...d.nets, ...copper(d)].map(c => [c.colour, c.awg, c.amps]).filter(l => l.some(Boolean)));
const bare = value =>
  JSON.stringify(value, (key, v) => (['colour', 'awg', 'amps', 'locked'].includes(key) ? undefined : v));
const unlocked = routes =>
  bare(
    Object.values(routes || {})
      .flat()
      .map(({ manual, ...c }) => (manual && c.locked !== 'routed' ? { ...c, manual } : c)),
  );
const locks = d => copper(d).filter(c => c.locked).length;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function changeNote(before, after) {
  const was = new Map(before.parts.map(p => [p.ref, p])),
    is = new Map(after.parts.map(p => [p.ref, p])),
    added = [...is.keys()].filter(ref => !was.has(ref)),
    removed = [...was.keys()].filter(ref => !is.has(ref)),
    kept = [...is.values()].filter(p => was.has(p.ref)),
    turned = p => (p.side === 'bottom') !== (was.get(p.ref).side === 'bottom'),
    moved = kept.filter(p => ['x', 'y', 'rot'].some(k => p[k] !== was.get(p.ref)[k]) || turned(p)),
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
  if (bare(after.nets) !== bare(before.nets))
    out.push(`changed the nets (${before.nets.length} to ${after.nets.length})`);
  if (looks(after) !== looks(before)) out.push('changed wire colour or thickness');
  if (locks(after) !== locks(before)) out.push(locks(after) > locks(before) ? 'locked a wire' : 'unlocked a wire');
  if (unlocked(after.routes) !== unlocked(before.routes))
    out.push(`copper: ${count(copper(before).length, 'piece')} to ${copper(after).length}`);
  const text = out.join(', ');
  return text && text[0].toUpperCase() + text.slice(1); // empty: nothing that shows on the board
}
