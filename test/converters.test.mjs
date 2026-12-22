import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sketch } from '../src/core/arduino.mjs';
import { compile } from '../src/core/compile.mjs';
import { Nano, readHex } from '../src/core/mcu.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { exportSketch } from '../src/core/sketch.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { cat, read } from './helpers.mjs';

const { instance } = await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {});
const x = instance.exports;
// code: a sketch as text or a compiled program
function run(doc, code, seconds, sees = {}) {
  const net = simNetlist(doc, cat, {}, { mcu: true }),
    bytes = new TextEncoder().encode(net.text),
    at = x.sim_buffer(bytes.length);
  assert.deepEqual(net.skipped, []);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0, net.text);
  for (const d of [...net.mcu.i2c, ...net.mcu.listeners]) d.see = name => sees[name];
  const sim = {
    step: s => assert.equal(x.sim_step(1, s), 0),
    pin: (e, v, o) => x.sim_pin(e, v, o),
    volts: () => new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
  };
  let out = '';
  const hear = b => (out += String.fromCharCode(b));
  const nano =
    typeof code === 'string' ? new Sketch(compile(code), sim, net.mcu, hear) : new Nano(code, sim, net.mcu, hear);
  nano.run(seconds);
  return { nano, said: out.trim().split(/\r?\n/), volts: name => sim.volts()[net.nodes[name]] };
}
const setup = (top, body) => `${top}\nvoid setup() {\nSerial.begin(115200);\n${body}\n}\nvoid loop() { }`;
// connects pins of the part a sentence put beside the Nano: name to net
function wired(sentence, more = {}, extra = d => d) {
  let { doc } = withBoard(sentence, cat);
  const part = doc.parts[1];
  for (const [name, net] of Object.entries(more)) {
    const pin = `${part.ref}.${cat.get(part.id).pins.find(q => q.name === name).n}`;
    for (const n of doc.nets) n.pins = n.pins.filter(p => p !== pin);
    const found = doc.nets.find(n => n.name === net);
    if (found) found.pins.push(pin);
    else doc.nets.push({ name: net, pins: [pin] });
  }
  return extra(doc);
}
const near = (a, b, off) => assert.ok(Math.abs(a - b) <= off, `${a} is not close to ${b}`);

test('MCP3008 measures its inputs, alone and as a difference', () => {
  const doc = wired('mcp3008 with Arduino', { CH0: 'VCC', CH1: '2V5', CH2: 'GND' });
  const { said } = run(
    doc,
    setup(
      '#include <Adafruit_MCP3008.h>\nAdafruit_MCP3008 adc;',
      'adc.begin(13, 11, 12, 10); for (int i = 0; i < 3; i++) Serial.println(adc.readADC(i)); Serial.println(adc.readADCDifference(0));',
    ),
    0.2,
  );
  assert.deepEqual(said.map(Number), [1023, 512, 0, 512]);
});
test('thermocouple amplifiers', () => {
  const six = run(
    wired('max6675 with Arduino'),
    setup('#include <max6675.h>\nMAX6675 thermo(6, 5, 4);', 'delay(10); Serial.println(thermo.readCelsius());'),
    0.2,
    { temperature: 123.25 },
  );
  assert.equal(six.said[0], '123.25');
  for (const temperature of [640.5, -48.25]) {
    const { said } = run(
      wired('adafruit-max31855 with Arduino'),
      setup(
        '#include <Adafruit_MAX31855.h>\nAdafruit_MAX31855 thermo(6, 5, 4);',
        'thermo.begin(); Serial.println(thermo.readCelsius()); Serial.println(thermo.readInternal());',
      ),
      0.2,
      { temperature },
    );
    assert.deepEqual(said.map(Number), [temperature, 21]);
  }
});
test('HX711: tare and grams', () => {
  const { said } = run(
    wired('hx711 with Arduino'),
    setup(
      '#include <HX711.h>\nHX711 scale;',
      'scale.begin(2, 3); scale.set_scale(420); Serial.println(scale.get_units()); scale.tare(2); Serial.println(scale.get_units());',
    ),
    0.9,
    { weight: 750 },
  );
  assert.deepEqual(said.map(Number), [750, 0]);
});
test('PCF8574: outputs, and inputs behind a weak pull-up', () => {
  const doc = wired('pcf8574 with Arduino', { P0: 'LOW', P1: 'HIGH', P2: 'GND' });
  const { said, volts } = run(
    doc,
    setup(
      '#include <PCF8574.h>\nPCF8574 more(0x20);',
      'Serial.println(more.begin()); more.write(0, LOW); more.write(1, HIGH); Serial.println(more.read(2)); Serial.println(more.read(1));',
    ),
    0.2,
  );
  assert.deepEqual(said, ['1', '0', '1']);
  near(volts('LOW'), 0, 0.05);
  near(volts('HIGH'), 5, 0.1);
});
test('MCP23017: sixteen more pins, with an address from A0 to A2', () => {
  const doc = wired('mcp23017 with Arduino', { GPA0: 'OUT', GPB7: 'OTHER', GPA3: 'GND', A0: 'VCC' });
  const { said, volts } = run(
    doc,
    setup(
      '#include <Adafruit_MCP23X17.h>\nAdafruit_MCP23X17 mcp;',
      'Serial.println(mcp.begin_I2C()); Serial.println(mcp.begin_I2C(0x21)); mcp.pinMode(0, OUTPUT); mcp.digitalWrite(0, HIGH); mcp.pinMode(15, OUTPUT); mcp.digitalWrite(15, LOW); mcp.pinMode(3, INPUT_PULLUP); mcp.pinMode(4, INPUT_PULLUP); delay(1); Serial.println(mcp.digitalRead(3)); Serial.println(mcp.digitalRead(4));',
    ),
    0.3,
  );
  assert.deepEqual(said, ['0', '1', '0', '1']);
  near(volts('OUT'), 5, 0.05);
  near(volts('OTHER'), 0, 0.05);
});
test('24LC256 keeps what is written, page by page, unless WP is high', () => {
  const code = setup(
    '#include <Wire.h>\nvoid at(int a) { Wire.beginTransmission(0x50); Wire.write(a >> 8); Wire.write(a & 255); }',
    `Wire.begin(); at(0x013E); Wire.write(1); Wire.write(2); Wire.write(3); Wire.endTransmission(); delay(5);
    at(0x013E); Wire.endTransmission(); Wire.requestFrom(0x50, 2); Serial.println(Wire.read()); Serial.println(Wire.read());
    at(0x0100); Wire.endTransmission(); Wire.requestFrom(0x50, 2); Serial.println(Wire.read()); Serial.println(Wire.read());`,
  );
  assert.deepEqual(run(wired('24lc256 with Arduino'), code, 0.2).said, ['1', '2', '3', '255']);
  assert.deepEqual(run(wired('24lc256 with Arduino', { WP: 'VCC' }), code, 0.2).said, ['255', '255', '255', '255']);
});
test('MCP4725 and PCF8591 put a voltage on the board', () => {
  const dac = run(
    wired('adafruit-mcp4725 with Arduino', { VOUT: 'OUT' }),
    setup(
      '#include <Adafruit_MCP4725.h>\nAdafruit_MCP4725 dac;',
      'Serial.println(dac.begin(0x62)); dac.setVoltage(1024, false);',
    ),
    0.2,
  );
  assert.equal(dac.said[0], '1');
  near(dac.volts('OUT'), 1.25, 0.01);
  const both = run(
    wired('pcf8591 with Arduino', {
      VREF: 'VCC',
      AGND: 'GND',
      AOUT: 'OUT',
      AIN1: 'OUT',
      A0: 'GND',
      A1: 'GND',
      A2: 'GND',
    }),
    setup(
      '#include <Wire.h>',
      `Wire.begin(); Wire.beginTransmission(0x48); Wire.write(0x41); Wire.write(64); Wire.endTransmission(); delay(2); Wire.requestFrom(0x48, 2); Wire.read(); Serial.println(Wire.read());`,
    ),
    0.2,
  );
  near(both.volts('OUT'), 1.25, 0.02);
  near(+both.said[0], 64, 2);
});
test('light strip: colours from the library, and from compiled code', () => {
  const doc = wired('ws2812b with Arduino'),
    { nano, said } = run(
      doc,
      setup(
        '#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);',
        'strip.begin(); strip.setPixelColor(0, 255, 0, 0); strip.setPixelColor(1, strip.Color(0, 128, 0)); strip.setPixelColor(7, strip.ColorHSV(43691)); Serial.println(strip.getPixelColor(1), HEX); strip.show(); strip.fill(strip.Color(9, 9, 9));',
      ),
      0.2,
    );
  assert.deepEqual(nano.displays[0].device.colours, [0xff0000, 0x008000, 0, 0, 0, 0, 0, 0x0000ff]);
  assert.equal(said[0], '8000');
  const { program } = readHex(String(read('firmware/strip.hex')));
  assert.deepEqual(
    run(doc, program, 0.05).nano.displays[0].device.colours.slice(0, 4),
    [0xff0000, 0x008000, 0x020103, 0],
  );
  const wrong = run(
    doc,
    setup('#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel strip(8, 7);', 'strip.begin(); strip.show();'),
    0.1,
  ).nano;
  assert.deepEqual([...wrong.hints.keys()], ['No light strip is wired to D7 with its DIN pin.']);
});
test('the sketches written for these parts run', () => {
  for (const [sentence, line] of [
    ['mcp3008 with Arduino', /CH7 \d/],
    ['max6675 with Arduino', /temperature 88\.00/],
    ['adafruit-max31855 with Arduino', /temperature 88\.00/],
    ['hx711 with Arduino', /g 750\.00/],
  ]) {
    const { doc } = withBoard(sentence, cat);
    assert.match(
      run(doc, exportSketch(doc, cat).text, 1.2, { temperature: 88, weight: 750 }).said.join('\n'),
      line,
      sentence,
    );
  }
  const { doc } = withBoard('ws2812b with Arduino', cat);
  assert.ok(run(doc, exportSketch(doc, cat).text, 0.7).nano.displays[0].device.colours.every(Boolean));
});
