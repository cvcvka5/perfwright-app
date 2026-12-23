// Where a project stands: what is finished, what is wrong, and what to do next.
import { drc, erc, lvs } from './checks.mjs';
import { guide } from './guide.mjs';

// a short fingerprint of the circuit, to know whether it changed since it was simulated or measured
export function circuitHash(doc) {
  let h = 5381;
  for (const c of JSON.stringify([doc.parts.map(p => [p.ref, p.id, p.value || '']), doc.nets]))
    h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}
const TESTS = /^(Test|Before power|Power on)$/;

// steps: the build steps including the test plan. Returns [{ key, label, state: 'done'|'now'|'todo'|'bad', hint }]; exactly one is 'now' or 'bad' until all are done.
export function progress(doc, cat, steps = guide(doc, cat).steps) {
  const done = new Set(doc.done || []),
    l = lvs(doc, cat),
    bad = [...drc(doc, cat), ...erc(doc, cat)].filter(x => x.sev === 'error').length,
    left = s => s.filter(x => !done.has(x.key)).length;
  const solder = steps.filter(s => !TESTS.test(s.phase)),
    tests = steps.filter(s => TESTS.test(s.phase)),
    parts = doc.parts.length,
    n = (k, one, many) => (k === 1 ? '1 ' + one : k + ' ' + (many || one + 's'));
  const open = l.opens.length,
    stages = [
      [
        'place',
        'Parts',
        parts > 0,
        parts ? n(parts, 'part') : 'Describe a circuit, open a demo or drag a part onto the board',
      ],
      [
        'wire',
        'Wiring',
        parts > 0 && doc.nets.length > 0 && l.ok,
        !doc.nets.length
          ? 'Connect the parts: click one pin, then another'
          : l.ok
            ? 'every net is connected'
            : open
              ? `${n(open, 'net')} still open. Press Route`
              : 'Two nets are joined. See Checks',
      ],
      ['check', 'Checks', parts > 0 && !bad, bad ? `${n(bad, 'error')} to fix` : 'no errors'],
      [
        'sim',
        'Simulate',
        doc.ran === circuitHash(doc),
        doc.ran
          ? doc.ran === circuitHash(doc)
            ? 'tried in the simulator'
            : 'The circuit changed since you simulated it'
          : doc.board.bread
            ? 'See if it works before you plug it in'
            : 'See if it works before you solder it',
      ],
      [
        'build',
        doc.board.bread ? 'Plug in' : 'Solder',
        solder.length > 0 && !left(solder),
        left(solder) === solder.length
          ? doc.board.bread
            ? 'Follow the steps, one part at a time'
            : 'Follow the steps, one joint at a time'
          : left(solder)
            ? `${solder.length - left(solder)} of ${solder.length} steps done`
            : doc.board.bread
              ? 'everything is plugged in'
              : 'everything is soldered',
      ],
      [
        'test',
        'Test',
        tests.length > 0 && !left(tests),
        left(tests)
          ? left(tests) === tests.length
            ? 'Measure before and after you connect power'
            : `${tests.length - left(tests)} of ${tests.length} measurements done`
          : 'it works',
      ],
    ];
  // simulating is advice, so somebody who is already soldering is not sent back to it
  const started = solder.some(s => done.has(s.key)),
    first = stages.findIndex(([k, , ok]) => !ok && !(k === 'sim' && started));
  return stages.map(([key, label, ok, hint], i) => ({
    key,
    label,
    hint,
    state:
      i === first
        ? key === 'check' && bad
          ? 'bad'
          : 'now'
        : ok && (first < 0 || i < first || key !== 'check')
          ? 'done'
          : 'todo',
  }));
}
