// Pictures of the pins of a part.

const ROLE = {
  power: '#ff7a70',
  'power-out': '#ff7a70',
  'power-io': '#ff7a70',
  'power-neg': '#c79bff',
  ground: '#9aa9bc',
  in: '#67b0ff',
  out: '#f0b94b',
  io: '#4cc38a',
  passive: '#cbd5e1',
  nc: '#667085',
};
const ROLE_NAME = {
  power: 'power',
  'power-out': 'power out',
  'power-io': 'power',
  'power-neg': 'negative supply',
  ground: 'ground',
  in: 'input',
  out: 'output',
  io: 'in/out',
  passive: 'passive',
  nc: 'not connected',
};
function pinout(p, compact) {
  const xs = [...new Set(p.g.pins.map(q => q[0]))].sort((a, b) => a - b);
  const n = p.pins.length;
  const legend = `<div class="legend">${[...new Set(p.pins.map(q => ROLE_NAME[q.role]))].map(r => `<span><i style="background:${ROLE[p.pins.find(q => ROLE_NAME[q.role] === r).role]}"></i>${r}</span>`).join('')}</div>`;
  if (xs.length === 2 && n >= 4) {
    // two-column package: classic pinout, chip in the middle
    const side = xs.map(x =>
      p.pins
        .map((q, i) => ({ ...q, x: p.g.pins[i][0], y: p.g.pins[i][1] }))
        .filter(q => q.x === x)
        .sort((a, b) => a.y - b.y),
    );
    const rows = Math.max(side[0].length, side[1].length),
      rh = compact ? (rows > 14 ? 11 : 15) : 20,
      H = rows * rh + 16,
      fs = Math.min(11, rh * 0.7);
    const leg = (q, i, left) => {
      const y = 8 + i * rh + rh / 2;
      return `<rect x="${left ? 92 : 190}" y="${y - rh * 0.36}" width="18" height="${rh * 0.72}" rx="3" fill="${ROLE[q.role]}"/><text x="${left ? 101 : 199}" y="${y}" font-size="${fs * 0.85}" text-anchor="middle" dominant-baseline="central" fill="#0c0f13">${q.n}</text><text x="${left ? 87 : 213}" y="${y}" font-size="${fs}" text-anchor="${left ? 'end' : 'start'}" dominant-baseline="central" fill="#e8eef6">${esc(q.name.slice(0, 13))}</text>`;
    };
    return `<svg class="pinout" viewBox="0 0 300 ${H}" width="300" height="${H}" font-family="Plex Mono, monospace" role="img" aria-label="Pinout of ${esc(p.name)}"><rect x="112" y="4" width="76" height="${H - 8}" rx="7" fill="#23272e" stroke="#4a5568"/><path d="M140 4a10 10 0 0 0 20 0" fill="#0c0f13"/>${side[0].map((q, i) => leg(q, i, true)).join('')}${side[1].map((q, i) => leg(q, i, false)).join('')}</svg>${compact ? '' : legend}`;
  }
  const list = p.pins
    .slice(0, compact ? 10 : 99)
    .map(
      q =>
        `<div class="pinrow"><i style="background:${ROLE[q.role]}">${q.n}</i><span>${esc(q.name)}</span><small>${ROLE_NAME[q.role]}</small></div>`,
    )
    .join('');
  return list + (compact && n > 10 ? `<small style="color:var(--m)">+ ${n - 10} more pins</small>` : '');
}
