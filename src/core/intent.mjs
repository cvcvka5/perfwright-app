// Reads which parts a sentence asks for, and adds them to the design that is already there.
import { BOARD_WORDS, drop } from './smart.mjs';
import { boardOf } from './boards.mjs';
import { newDoc } from './doc.mjs';
import { resized } from './mounts.mjs';

// What can be named: how to say it, the words that mean it, the part. A longer wish stands before a word inside it.
// Whole words only: "oled" is not a LED, and "source" has no RC in it.
const PARTS = [
  ['a servo driver', /\b((servo driver|pca ?9685))\b/, 'pca9685-servo-driver'],
  ['a stepper driver', /\b((stepper driver|a4988))\b/, 'pololu-a4988'],
  ['a DRV8825', /\b(drv ?8825)\b/, 'pololu-drv8825'],
  ['a motor driver', /\b((motor driver|l298n?))\b/, 'l298n-board'],
  ['a level shifter module', /\b(level (shifter|converter)( module)?)\b/, 'sparkfun-logic-level-converter'],
  ['a laser distance sensor', /\b((time of flight|laser distance|vl53l0x)( sensor)?)\b/, 'vl53l0x'],
  ['a waterproof distance sensor', /\b((waterproof distance|jsn-?sr04t)( sensor)?)\b/, 'jsn-sr04t'],
  ['a touch sensor', /\b((touch( sensor| button)?|ttp223))\b/, 'ttp223-touch'],
  ['a gas sensor', /\b((gas|smoke|mq-?2)( sensor| detector)?)\b/, 'mq-2'],
  ['an air quality sensor', /\b((air quality|mq-?135)( sensor)?)\b/, 'mq-135'],
  ['a CO2 sensor', /\b((co2|scd4[01])( sensor)?)\b/, 'adafruit-scd4x'],
  ['a soil moisture sensor', /\b((soil( moisture)?|moisture)( sensor)?)\b/, 'soil-moisture'],
  ['a hall sensor', /\b((hall( effect)?|magnet(ic)?)( sensor)?)\b/, 'a3144'],
  ['a reed switch', /\b(reed( switch)?)\b/, 'reed-switch-glass'],
  ['a tilt switch', /\b((tilt|vibration)( switch| sensor)?)\b/, 'sw-520d'],
  ['a sound sensor', /\b((sound sensor|microphone|mic)( module)?)\b/, 'ky-038'],
  ['an obstacle sensor', /\b((obstacle|proximity|ir)( avoidance)? sensor)\b/, 'fc-51'],
  ['a line sensor', /\b((line( follower| sensor)|tcrt5000))\b/, 'tcrt5000'],
  ['an IR receiver', /\b((ir|infrared)( remote)? receiver)\b/, 'tsop38238'],
  ['an IR LED', /\b((ir|infrared) led)\b/, 'led-ir-5mm'],
  ['a DHT11', /\b(dht ?11( sensor)?)\b/, 'dht11'],
  ['an LM35', /\b(lm ?35)\b/, 'lm35'],
  ['a TMP36', /\b(tmp ?36)\b/, 'tmp36'],
  ['a thermistor', /\b((thermistor|ntc))\b/, 'thermistor-ntc'],
  ['a pressure sensor', /\b((pressure|barometer|bmp ?280)( sensor)?)\b/, 'gy-bmp280'],
  ['a lux sensor', /\b((lux|bh1750)( sensor)?)\b/, 'bh1750'],
  ['a colour sensor', /\b(colou?r( sensor))\b/, 'adafruit-tcs34725'],
  ['a gesture sensor', /\b((gesture|apds ?9960)( sensor)?)\b/, 'adafruit-apds9960'],
  ['a heart rate sensor', /\b((heart ?rate|pulse|oximeter)( sensor)?)\b/, 'sparkfun-max30105'],
  ['a current sensor', /\b((current sensor|acs712))\b/, 'sparkfun-acs712'],
  ['a load cell amplifier', /\b((load cell( amplifier)?|hx711))\b/, 'hx711'],
  ['a thermocouple amplifier', /\b((thermocouple( amplifier)?|max6675))\b/, 'max6675'],
  ['a compass', /\b((compass|magnetometer))\b/, 'adafruit-hmc5883l'],
  ['an RFID reader', /\b((rfid|nfc)( reader)?)\b/, 'rc522-module'],
  ['a Bluetooth module', /\b((bluetooth|hc-?05)( module)?)\b/, 'hc-05'],
  ['a GPS module', /\b(gps( module)?)\b/, 'neo6m'],
  ['a Wi-Fi module', /\b((wi-?fi|esp-?01)( module)?)\b/, 'esp01'],
  ['a LoRa radio', /\b(lora( radio| module)?)\b/, 'adafruit-rfm9x-lora'],
  ['an nRF24 radio', /\b((nrf24l?0?1?|radio)( module)?)\b/, 'nrf24l01'],
  ['an SD card', /\b((micro )?sd( card)?( reader| module)?)\b/, 'micro-sd-module'],
  ['a clock module', /\b((rtc|real time clock|clock module|ds3231))\b/, 'ds3231-rtc'],
  ['an MP3 player', /\b((mp3( player)?|dfplayer))\b/, 'dfplayer-mini'],
  ['an RS485 module', /\b(rs-?485( module)?)\b/, 'max485-module'],
  ['an I2C expander', /\b((i\/?o expander|i2c expander|pcf8574))\b/, 'pcf8574'],
  ['an ADC', /\b((adc|analog converter|mcp3008))\b/, 'mcp3008'],
  ['a shift register', /\b((shift register|74hc595))\b/, '74hc595'],
  ['a 7 segment display', /\b((7|seven) ?segment( display)?)\b/, 'sevenseg-1d-cc'],
  ['a 4 digit display', /\b((4|four) digit( display)?|tm1637)\b/, 'tm1637-display'],
  ['an LED matrix', /\b((led )?matrix( display)?|max7219)\b/, 'max7219-matrix'],
  ['a TFT screen', /\b(tft( screen| display)?)\b/, 'st7735-tft-18'],
  ['a Nokia screen', /\b(nokia( 5110)?( screen| display)?)\b/, 'nokia-5110'],
  ['a 20x4 LCD', /\b((20x4|2004)( lcd)?( display)?)\b/, 'lcd-2004'],
  ['an LED strip', /\b((led strip|neopixel|ws2812b?)s?)\b/, 'ws2812b-strip'],
  ['an RGB LED', /\b(rgb( led)?s?)\b/, 'rgb-led-cc'],
  ['a passive buzzer', /\b(passive buzzers?)\b/, 'buzzer-passive'],
  ['a speaker', /\b(speakers?)\b/, 'speaker-8r'],
  ['a fan', /\b(fans?)\b/, 'fan-3pin'],
  ['a joystick', /\b(joystick)\b/, 'ky-023-joystick'],
  ['a toggle switch', /\b(toggle( switch)?)\b/, 'toggle-spdt'],
  ['a DIP switch', /\b(dip( switch)?)\b/, 'dipsw-4'],
  ['a big button', /\b((big|large|12 ?mm) (push ?)?button)\b/, 'tact-12x12'],
  ['a charger module', /\b((charger|tp4056)( module)?)\b/, 'tp4056-module'],
  ['a buck converter', /\b((buck|step ?down)( converter| module)?)\b/, 'lm2596-module'],
  ['a boost converter', /\b((boost|step ?up)( converter| module)?)\b/, 'mt3608-mod'],
  ['a 9 V battery', /\b(9 ?v(olt)? battery)\b/, 'battery-9v-clip'],
  ['an AA battery pack', /\b(aa( battery)?( pack| holder))\b/, 'battery-aa-2'],
  ['an 18650 cell', /\b(18650( battery| cell)?)\b/, 'battery-18650'],
  ['a coin cell', /\b((coin cell|cr2032))\b/, 'coin-holder-keystone-1067'],
  ['a barrel jack', /\b((barrel|dc|power) jack)\b/, 'dc-jack-55x21'],
  ['a USB-C socket', /\b(usb[- ]?c( socket| port)?)\b/, 'usb-c-bo'],
  ['a screw terminal', /\b((screw )?terminals?( block)?)\b/, 'terminal-2-508'],
  ['a pin header', /\b((pin )?headers?)\b/, 'hdr-1x4'],
  ['a fuse', /\b(fuses?)\b/, 'fuse-5x20'],
  ['an electrolytic capacitor', /\b(electrolytic( capacitor)?)\b/, 'cap-elec-6v3'],
  ['a voltage regulator', /\b(voltage regulator)\b/, '7805'],
  ['a crystal', /\b(crystals?)\b/, 'crystal-hc49'],
  ['an OLED screen', /\b((oled|sh1106))\b/, 'sh1106-oled'],
  ['a distance sensor', /\b((distance|ultrasonic|ranger|hc-?sr04)( sensor)?)\b/, 'hc-sr04'],
  ['a temperature sensor', /\b((temperature|humidity|dht22)( sensor)?)\b/, 'dht22'],
  ['a DS18B20', /\b(ds18b20)\b/, 'ds18b20'],
  ['a BME280', /\b(bme ?280)\b/, 'gy-bme280'],
  ['a motion sensor', /\b((motion|pir)( sensor| detector)?)\b/, 'hc-sr501'],
  ['a gyroscope', /\b((mpu ?6050|gyro(scope)?|accelerometer))\b/, 'mpu6050'],
  ['a light sensor', /\b((light sensor|ldr|photoresistor))\b/, 'ldr-gl5528'],
  ['a servo', /\b(servos?)\b/, 'servo-sg90'],
  ['a stepper motor', /\b(stepper( motor)?s?)\b/, 'stepper-28byj'],
  ['a DC motor', /\b((dc )?motors?)\b/, 'motor-dc'],
  ['a relay', /\b(relays?)\b/, 'relay-module-1ch'],
  ['a button', /\b((push ?)?buttons?)\b/, 'tact-6x6'],
  ['a buzzer', /\b(buzzers?)\b/, 'buzzer-active'],
  ['a 3 mm LED', /\b(3 ?mm (?:[a-z]+ )?leds?)\b/, 'led-3mm'],
  ['an LED', /\b(leds?)\b/, 'led-5mm'],
  ['an LCD display', /\b((lcd|1602)( display)?)\b/, 'lcd-1602-i2c'],
  ['a potentiometer', /\b((potentiometer|pot|knob)s?)\b/, 'pot-9mm'],
  ['a rotary encoder', /\b((rotary )?encoders?)\b/, 'ky-040-encoder'],
  ['a keypad', /\b(keypad)\b/, 'keypad-4x4'],
  ['a slide switch', /\b((slide )?switch)\b/, 'slide-spdt'],
  ['a resistor', /\b(resistors?)\b/, 'res-quarter'],
  ['a capacitor', /\b(capacitors?)\b/, 'cap-disc'],
  ['a diode', /\b(diodes?)\b/, '1n4007'],
  ['a transistor', /\b(transistors?)\b/, '2n3904'],
];
export const PART_WORDS = PARTS.map(([say, , id]) => [say, id]);
const COUNTS = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};
// a number followed by one of these is a value, as in "5 volt relay" or "3 mm LED", and so is a pin number
const UNIT = '(?:v|volts?|mm|cm|ohms?|k|ma|hz|pins?|uf|nf|pf|watts?|w)';
const COUNT = `(?:(?<!\\b(?:pin|gpio) )\\b(\\d{1,2}|${Object.keys(COUNTS).join('|')}) +)?(?:\\b(?!${UNIT}\\b)[a-z]+ )??`;
const MOST = 8; // of one part in one sentence
export const CAPPED = `At most ${MOST} of one part are added at a time.`;

// { boards: [id], parts: [id, once for each wanted], capped: true when more were asked for than are added }
export function mentions(text) {
  let left = ' ' + text.toLowerCase() + ' ';
  const boards = [],
    parts = [];
  let capped = false;
  for (const [test, id] of BOARD_WORDS) {
    const said = test.exec(left)?.[0];
    if (!said) continue;
    boards.push(id);
    left = left.replace(said, ' ');
  }
  for (const [, test, id] of PARTS) {
    const found = new RegExp(COUNT + test.source).exec(left);
    if (!found) continue;
    const asked = COUNTS[found[1]] ?? (Number(found[1]) || 1);
    capped ||= asked > MOST;
    parts.push(...Array(Math.min(MOST, asked)).fill(id));
    left = left.replace(test, ' ');
  }
  return capped ? { boards, parts, capped } : { boards, parts };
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
  const { boards, parts, capped } = mentions(text);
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
  return { ok: added.length > 0, doc: d, added, failed, capped };
}
