// What a part is doing, drawn on the part itself while the circuit runs.

const dial = (x, y, inner) =>
  `<g class="live-part"><circle cx="${x}" cy="${y}" r="${CELL * 1.1}" fill="#10161c" fill-opacity=".85" stroke="#fff" stroke-width="1"/>${inner}</g>`;
const hand = (x, y, angle, colour) =>
  `<line x1="${x}" y1="${y}" x2="${x + CELL * 0.9 * Math.cos((angle * Math.PI) / 180)}" y2="${y + CELL * 0.9 * Math.sin((angle * Math.PI) / 180)}" stroke="${colour}" stroke-width="${CELL * 0.22}" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="${CELL * 0.18}" fill="#fff"/>`;
// 0 degrees points left and 180 right, over the top; grey while no signal has come
const servoArm = (x, y, angle) => dial(x, y, hand(x, y, 180 + (angle ?? 90), angle === null ? '#8a949e' : INK.a));
const shaft = (x, y, angle, turning) =>
  dial(
    x,
    y,
    hand(x, y, angle - 90, turning ? INK.ok : '#8a949e') + hand(x, y, angle + 90, turning ? INK.ok : '#8a949e'),
  );
// rings that spread while there is sound
const soundRings = (x, y, time) =>
  `<g class="live-part" fill="none" stroke="${INK.a}" stroke-width="2">${[0, 0.5]
    .map(shift => {
      const grown = (time * 3 + shift) % 1;
      return `<circle cx="${x}" cy="${y}" r="${CELL * (0.7 + grown * 1.4)}" opacity="${(1 - grown).toFixed(2)}"/>`;
    })
    .join('')}</g>`;
// a contact that closes
const contact = (x, y, closed) =>
  dial(
    x,
    y,
    `<path d="M${x - CELL * 0.8} ${y}h${CELL * 0.4}M${x + CELL * 0.4} ${y}h${CELL * 0.4}M${x - CELL * 0.4} ${y}l${CELL * 0.8} ${closed ? 0 : -CELL * 0.6}" fill="none" stroke="${closed ? INK.ok : '#fff'}" stroke-width="${CELL * 0.18}" stroke-linecap="round"/>`,
  );
// the middle of a part on the screen
const partMiddle = ref => {
  const p = doc.parts.find(q => q.ref === ref);
  if (!p || p.onCase) return null;
  const r = roomRect(p, cat); // all that is drawn of it, not only the pins
  return [cx((r.x0 + r.x1) / 2), ((r.y0 + r.y1) / 2) * CELL + CELL / 2];
};
