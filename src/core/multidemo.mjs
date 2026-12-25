// Examples with two boards that talk to each other, each with its own program.
import { addPart, newDoc, withRoutes } from './doc.mjs';
import { route } from './route.mjs';

const BOARD = 'arduino-nano';
const SENDS = {
  serial: `// Sends a command over serial twice a second
void setup() {
  Serial.begin(9600);
}
void loop() {
  Serial.print('1');
  delay(500);
  Serial.print('0');
  delay(500);
}`,
  wire: `// Sets a pin high and low for the other board to read
void setup() {
  pinMode(2, OUTPUT);
}
void loop() {
  digitalWrite(2, HIGH);
  delay(500);
  digitalWrite(2, LOW);
  delay(500);
}`,
};
const ANSWERS = {
  serial: `// Switches the LED as the other board says
void setup() {
  Serial.begin(9600);
  pinMode(8, OUTPUT);
}
void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    digitalWrite(8, c == '1' ? HIGH : LOW);
  }
}`,
  wire: `// Shows the other board's pin on an LED
void setup() {
  pinMode(3, INPUT);
  pinMode(8, OUTPUT);
}
void loop() {
  digitalWrite(8, digitalRead(3));
}`,
};

// kind: 'serial' or 'wire'
export function twoBoards(kind, cat) {
  let d = newDoc(50, 30);
  d = addPart(d, cat, BOARD, 3, 4);
  d = addPart(d, cat, BOARD, 20, 4);
  d = addPart(d, cat, 'res-quarter', 36, 6, 0, '330');
  d = addPart(d, cat, 'led-5mm', 36, 12);
  const pin = (ref, name) => `${ref}.${cat.get(BOARD).pins.find(p => p.name === name).n}`;
  const [from, to] = kind === 'serial' ? ['D1', 'D0'] : ['D2', 'D3'];
  d.nets = [
    { name: kind === 'serial' ? 'TX' : 'SIGNAL', pins: [pin('M1', from), pin('M2', to)] },
    { name: 'OUT', pins: [pin('M2', 'D8'), 'R1.1'] },
    { name: 'LED', pins: ['R1.2', 'D1.1'] },
    { name: 'GND', pins: [pin('M1', 'GND'), pin('M2', 'GND'), 'D1.2'] },
  ];
  d = withRoutes(d, route(d, cat).routes);
  d.programs = { M1: SENDS[kind], M2: ANSWERS[kind] };
  return d;
}
