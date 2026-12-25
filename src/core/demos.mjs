// The circuits in the gallery. A sentence builds most of them, the two larger ones are written out in the app.
import { route } from './route.mjs';
import { generate } from './recipes.mjs';
import { withBoard } from './smart.mjs';
import { withRoutes } from './doc.mjs';
import { exportPython } from './pystarter.mjs';
import { exportSketch } from './sketch.mjs';
import { brainOf } from './boards.mjs';

// group, then [what is asked for, name on the card, icon]
export const DEMO_GROUPS = [
  [
    'Basics',
    [
      ['555 blinker 2 Hz', '555 LED blinker', 'timer'],
      ['LED from 5 V 10 mA', 'LED with resistor', 'lightbulb'],
      ['divider 9 to 3.3', 'Voltage divider', 'split'],
      ['low pass 1 kHz', 'RC low-pass', 'audio-waveform'],
      ['high pass 500 Hz', 'RC high-pass', 'audio-waveform'],
      ['amplifier gain 11', 'Amplifier, gain 11', 'audio-waveform'],
    ],
  ],
  [
    'Power and switching',
    [
      ['5 V regulator', '5 V regulator', 'battery-charging'],
      ['adjustable supply 9 V', 'Adjustable supply', 'battery-charging'],
      ['load switch for a motor', 'MOSFET load switch', 'split'],
      ['night light', 'Night light', 'lightbulb'],
      ['6 LEDs from 12 V', 'LED strings on 12 V', 'lightbulb'],
    ],
  ],
  [
    'Arduino Nano',
    [
      ['traffic light', 'Traffic light', 'lightbulb'],
      ['__nano', 'Nano + shift register', 'microchip'],
      ['HC-SR04 with Arduino', 'Distance sensor', 'radar'],
      ['relay with Arduino', 'Relay module', 'split'],
      ['encoder with Arduino', 'Rotary encoder', 'microchip'],
      ['LCD 1602 with Arduino', '16x2 LCD', 'microchip'],
    ],
  ],
  [
    'Two boards',
    [
      ['__serial', 'Two Nanos over serial', 'cable'],
      ['__wire', 'One Nano signals another', 'spline'],
    ],
  ],
  [
    'Raspberry Pi Pico',
    [
      ['__pico', 'Pico + I2C sensor', 'radar'],
      ['servo with Pico', 'Servo', 'microchip'],
      ['DS18B20 with Pico', 'DS18B20 thermometer', 'thermometer'],
    ],
  ],
  [
    'ESP32',
    [
      ['BME280 with ESP32-S3', 'ESP32-S3 + BME280', 'thermometer'],
      ['OLED with ESP32-S3', 'ESP32-S3 + OLED', 'microchip'],
      ['LED with XIAO ESP32-C3', 'XIAO ESP32-C3 blink', 'lightbulb'],
      ['DHT22 with ESP32', 'ESP32 + DHT22', 'thermometer'],
      ['MPU6050 with ESP32', 'ESP32 + motion sensor', 'radar'],
      ['PIR with ESP32-C3', 'ESP32-C3 + motion detector', 'radar'],
    ],
  ],
];
export const DEMOS = DEMO_GROUPS.flatMap(([, list]) => list);

// the circuit a sentence asks for, routed, with the program that tries its wiring when it has a board
export function sentenceDemo(text, cat) {
  const made = withBoard(text, cat),
    g = made || generate(text, cat),
    d = withRoutes(g.doc, route(g.doc, cat).routes);
  const sketch = exportPython(d, cat).text || exportSketch(d, cat).text;
  if (sketch) d.programs = { [brainOf(d).ref]: sketch };
  return d;
}
