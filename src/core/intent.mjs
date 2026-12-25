// Reads which parts a sentence asks for, and adds them to the design that is already there.
import { BOARD_WORDS, drop } from './smart.mjs';
import { boardOf } from './boards.mjs';
import { newDoc } from './doc.mjs';
import { resized } from './mounts.mjs';

// whole words only: "oled" is not a LED, and "source" has no RC in it
const PARTS = [
  [/\b(oled|sh1106)\b/, 'sh1106-oled'],
  [/\b(distance|ultrasonic|ranger|hc-?sr04)( sensor)?\b/, 'hc-sr04'],
  [/\b(temperature|humidity|dht22)( sensor)?\b/, 'dht22'],
  [/\bds18b20\b/, 'ds18b20'],
  [/\bbme ?280\b/, 'gy-bme280'],
  [/\b(motion|pir)( sensor| detector)?\b/, 'hc-sr501'],
  [/\b(mpu ?6050|gyro(scope)?|accelerometer)\b/, 'mpu6050'],
  [/\b(light sensor|ldr|photoresistor)\b/, 'ldr-gl5528'],
  [/\bservos?\b/, 'servo-sg90'],
  [/\bstepper( motor)?s?\b/, 'stepper-28byj'],
  [/\b(dc )?motors?\b/, 'motor-dc'],
  [/\brelays?\b/, 'relay-module-1ch'],
  [/\b(push ?)?buttons?\b/, 'tact-6x6'],
  [/\bbuzzers?\b/, 'buzzer-active'],
  [/\bleds?\b/, 'led-5mm'],
  [/\b(lcd|1602)( display)?\b/, 'lcd-1602-i2c'],
  [/\b(potentiometer|pot|knob)s?\b/, 'pot-9mm'],
  [/\b(rotary )?encoders?\b/, 'ky-040-encoder'],
  [/\bkeypad\b/, 'keypad-4x4'],
];
const COUNTS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };

// { boards: [id], parts: [id, once for each wanted] }
export function mentions(text) {
  let left = ' ' + text.toLowerCase() + ' ';
  const boards = [],
    parts = [];
  for (const [test, id] of BOARD_WORDS) {
    const said = test.exec(left)?.[0];
    if (!said) continue;
    boards.push(id);
    left = left.replace(said, ' ');
  }
  for (const [test, id] of PARTS) {
    const found = new RegExp(`(?:\\b(\\d|${Object.keys(COUNTS).join('|')}) +)?(?:[a-z]+ )??${test.source}`).exec(left);
    if (!found) continue;
    const many = Math.min(8, COUNTS[found[1]] ?? (Number(found[1]) || 1));
    parts.push(...Array(many).fill(id));
    left = left.replace(test, ' ');
  }
  return { boards, parts };
}

const BIGGER = [
  [30, 20],
  [40, 30],
  [50, 30],
  [60, 40],
  [74, 52],
  [90, 60],
];
// Puts one part in, on a larger board when this one is full. null when no board holds it.
function place(doc, cat, id) {
  for (const [cols, rows] of [[doc.board.cols, doc.board.rows], ...BIGGER]) {
    if (cols < doc.board.cols || rows < doc.board.rows) continue;
    const roomy = { ...doc, board: resized(doc.board, cols, rows) },
      made = drop(roomy, cat, id, Math.floor(cols / 2), Math.floor(rows / 2));
    if (!made.error) return made;
  }
  return null;
}

// Returns { ok, doc, added: [sentence], failed: [name] } or { ok: false } when the text names no part.
export function addParts(doc, text, cat) {
  const { boards, parts } = mentions(text);
  if (!parts.length) return { ok: false };
  let d = doc ?? newDoc(40, 30);
  const added = [],
    failed = [],
    // a board that is named is added only when the design has none of its kind
    missing = d.parts.some(p => boardOf(p.id)) ? [] : boards.slice(0, 1);
  for (const id of [...missing, ...parts]) {
    const made = place(d, cat, id);
    if (!made) {
      failed.push(cat.get(id).name);
      continue;
    }
    d = made.doc;
    added.push(`${made.ref} ${cat.get(id).name}${made.added.length ? ` (${made.added.join(', ')})` : ''}`);
  }
  return { ok: added.length > 0, doc: d, added, failed };
}
