// What the scope can be pointed at: a net, a single pin, or a part (the volts across it and the current through it).

// elements whose current the simulator works out, first node to second
const WITH_CURRENT = /^[RCLDSVY] /;

export function probeOf(simNet, def, key) {
  if (key.startsWith('pin:')) {
    const a = simNet.holes[key.slice(4)];
    return a === undefined ? null : { label: key.slice(4), a, b: null, index: null };
  }
  if (!key.startsWith('part:'))
    return key in simNet.nodes ? { label: key, a: simNet.nodes[key], b: null, index: null } : null;
  const ref = key.slice(5),
    own = simNet.items.filter(item => item.ref === ref);
  if (own.length === 1 && own[0].kind !== 'ic') {
    const line = simNet.text.split('\n')[own[0].index];
    if (WITH_CURRENT.test(line)) {
      const [, a, b] = line.split(' ').map(Number);
      return { label: `${ref} across`, a, b, index: own[0].index };
    }
  }
  // any other part with two pins still has a voltage across it
  if (def(ref)?.pins.length !== 2) return null;
  const [a, b] = def(ref).pins.map(pin => simNet.holes[`${ref}.${pin.n}`]);
  return a === undefined || b === undefined ? null : { label: `${ref} across`, a, b, index: null };
}
