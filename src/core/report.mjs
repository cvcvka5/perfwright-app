// The issue a user can file about a wrong pinout: a link that opens the form already filled in. Nothing is sent.

const ISSUES = 'https://github.com/cvcvka5/perfwright-app/issues/new';

export function wrongPinoutUrl(def, version) {
  const query = new URLSearchParams({
    template: 'part.yml',
    title: `Wrong pinout: ${def.name}`,
    part: `${def.name} (${def.id})`,
    kind: 'Wrong pinout',
    ...(def.sheet ? { datasheet: def.sheet.url } : {}),
    details: `The catalogue has: ${def.pins.map(p => `${p.n} ${p.name}`).join(', ')}\nPerfwright ${version}\n\nWhat it should be: `,
  });
  return `${ISSUES}?${query}`;
}
