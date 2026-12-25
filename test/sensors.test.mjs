import { withBoard } from '../src/core/smart.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sketch } from '../src/core/arduino.mjs';
import { compile } from '../src/core/compile.mjs';
import { addPart, newDoc } from '../src/core/doc.mjs';
import { DRIVERS } from '../src/core/drivers.mjs';
import { erc } from '../src/core/checks.mjs';
import { busPin, i2cModel } from '../src/core/i2c.mjs';
import { bme280Values } from '../src/core/sensors.mjs';
import { Nano, readHex } from '../src/core/mcu.mjs';
import { exportSketch } from '../src/core/sketch.mjs';
import { simNetlist } from '../src/core/sim.mjs';
import { cat, read } from './helpers.mjs';

const { instance } = await WebAssembly.instantiate(read('sim/target/wasm32-unknown-unknown/release/perfsim.wasm'), {});
const x = instance.exports;
// a Nano with one sensor on the bus. extra: more connections of the sensor, pin name to net
function board(id, extra = {}, more = d => d) {
  let d = addPart(addPart(newDoc(80, 50), cat, 'arduino-nano', 2, 2), cat, id, 30, 10);
  const pin = (ref, part, test) => {
    const found = cat.get(part).pins.find(q => test.test(q.name));
    return found && `${ref}.${found.n}`;
  };
  const [nano, sensor] = d.parts.map(p => p.ref);
  const nets = {
    GND: [/^GND$/, /^GND$/],
    '5V': [/^5V$/, /^(VCC|VIN|VDD)$/i],
    SDA: [/^A4$/, /^SD[AI]/],
    SCL: [/^A5$/, /^SC[LK]/],
  };
  d.nets = Object.entries(nets).map(([name, [a, b]]) => ({
    name,
    pins: [pin(nano, 'arduino-nano', a), pin(sensor, id, b)],
  }));
  for (const [name, net] of Object.entries(extra)) {
    const at = `${sensor}.${cat.get(id).pins.find(q => q.name === name).n}`,
      found = d.nets.find(n => n.name === net);
    if (found) found.pins.push(at);
    else d.nets.push({ name: net, pins: [at] });
  }
  return more(d, sensor);
}
// code: a sketch as text, or a compiled program
function run(doc, code, seconds, sees = {}) {
  const net = simNetlist(doc, cat, {}, { mcu: true }),
    bytes = new TextEncoder().encode(net.text),
    at = x.sim_buffer(bytes.length);
  new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
  assert.equal(x.sim_load(), 0, net.text);
  for (const d of [...net.mcu.i2c, ...net.mcu.lines]) d.see = name => sees[name];
  let out = '';
  const sim = {
    step: s => assert.equal(x.sim_step(1, s), 0),
    pin: (e, v, o) => x.sim_pin(e, v, o),
    volts: () => new Float64Array(x.memory.buffer, x.sim_voltages(), 600),
  };
  const hear = b => (out += String.fromCharCode(b));
  const nano =
    typeof code === 'string' ? new Sketch(compile(code), sim, net.mcu, hear) : new Nano(code, sim, net.mcu, hear);
  nano.run(seconds);
  run.hints = [...(nano.hints?.keys() || [])];
  return out.trim().split(/\r?\n/);
}
const sketch = (header, made, setup, loop = '') =>
  `#include <Wire.h>\n#include <${header}>\n${made}\nvoid setup() {\nSerial.begin(115200);\n${setup}\n}\nvoid loop() { ${loop} }`;
const near = (text, value, off) =>
  assert.ok(Math.abs(parseFloat(text) - value) <= off, `${text} is not close to ${value}`);

test('BMP280: the worked example of the datasheet', () => {
  const { t, p } = bme280Values(519888, 415148, 0);
  assert.equal(t.toFixed(2), '25.08');
  assert.ok(Math.abs(p - 100653.27) < 0.5, String(p));
});
test('every library compiles by itself, and a missing #include is named', () => {
  for (const file of DRIVERS) compile(`#include <${file}>\nvoid setup() { }\nvoid loop() { }`);
  assert.throws(
    () => compile('Adafruit_BME280 bme;\nvoid setup() { }\nvoid loop() { }'),
    /needs #include <Adafruit_BME280\.h>/,
  );
});
test('BME280: temperature, humidity and pressure come back as they were set', () => {
  const code = sketch(
    'Adafruit_BME280.h',
    'Adafruit_BME280 bme;',
    'Serial.println(bme.begin(0x76)); Serial.println(bme.readTemperature()); Serial.println(bme.readHumidity()); Serial.println(bme.readPressure() / 100);',
  );
  for (const [temperature, humidity, pressure] of [
    [21, 45, 1013],
    [-12.5, 88, 960],
    [48, 10, 1045],
  ]) {
    const out = run(board('gy-bme280'), code, 0.3, { temperature, humidity, pressure });
    assert.equal(out[0], '1');
    near(out[1], temperature, 0.02);
    near(out[2], humidity, 0.2);
    near(out[3], pressure, 0.5);
  }
});
test('the address follows the address pin, as on the module', () => {
  const code = sketch(
    'Adafruit_BMP280.h',
    'Adafruit_BMP280 bmp;',
    'Serial.println(bmp.begin(0x76)); Serial.println(bmp.begin());',
  );
  assert.deepEqual(run(board('gy-bmp280'), code, 0.3), ['1', '0']);
  assert.deepEqual(run(board('gy-bmp280', { SDO: '5V' }), code, 0.3), ['0', '1']);
  assert.deepEqual(run(board('adafruit-bmp280'), code, 0.3), ['0', '1']);
  const scan = sketch(
    'Wire.h',
    '',
    'Wire.begin(); for (byte a = 8; a < 120; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) Serial.println(a, HEX); }',
  );
  for (const [net, address] of [
    ['GND', '48'],
    ['5V', '49'],
    ['SDA', '4A'],
    ['SCL', '4B'],
  ])
    assert.deepEqual(run(board('ads1115', { ADDR: net }), scan, 0.3), [address]);
});
test('MPU6050: gravity points down however it is tilted', () => {
  const code = sketch(
    'Adafruit_MPU6050.h',
    '#include <Adafruit_Sensor.h>\nAdafruit_MPU6050 mpu;',
    `Serial.println(mpu.begin()); mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
    sensors_event_t a, g, t; mpu.getEvent(&a, &g, &t);
    Serial.println(a.acceleration.x); Serial.println(a.acceleration.y); Serial.println(a.acceleration.z); Serial.println(g.gyro.z); Serial.println(t.temperature);`,
  );
  const flat = run(board('mpu6050'), code, 0.3, { roll: 0, pitch: 0, turn: 90, temperature: 25 });
  assert.equal(flat[0], '1');
  near(flat[3], 9.81, 0.02);
  near(flat[4], Math.PI / 2, 0.01);
  near(flat[5], 25, 0.1);
  const side = run(board('mpu6050'), code, 0.3, { roll: 90, pitch: 0, turn: 0 });
  near(side[2], 9.81, 0.02);
  near(side[3], 0, 0.02);
});
test('ADXL345: gravity follows the tilt', () => {
  const code = sketch(
    'Adafruit_ADXL345_U.h',
    '#include <Adafruit_Sensor.h>\nAdafruit_ADXL345_Unified accel = Adafruit_ADXL345_Unified(12345);',
    `Serial.println(accel.begin()); accel.setRange(ADXL345_RANGE_4_G);
    sensors_event_t e; accel.getEvent(&e);
    Serial.println(e.acceleration.x); Serial.println(e.acceleration.y); Serial.println(e.acceleration.z);`,
  );
  const flat = run(board('adxl345'), code, 0.3, { roll: 0, pitch: 0 });
  assert.equal(flat[0], '1');
  near(flat[1], 0, 0.05);
  near(flat[3], 9.81, 0.1);
  near(run(board('adafruit-adxl345'), code, 0.3, { roll: 90, pitch: 0 })[2], 9.81, 0.1);
});
test('VL53L0X: the distance comes back in millimetres', () => {
  const code = sketch(
    'Adafruit_VL53L0X.h',
    'Adafruit_VL53L0X lox = Adafruit_VL53L0X();\nVL53L0X_RangingMeasurementData_t m;',
    'Serial.println(lox.begin()); lox.rangingTest(&m, false); Serial.println(m.RangeStatus); Serial.println(m.RangeMilliMeter);',
  );
  for (const id of ['vl53l0x', 'adafruit-vl53l0x'])
    assert.deepEqual(run(board(id), code, 0.3, { distance: 345 }), ['1', '0', '345'], id);
  assert.deepEqual(run(board('vl53l0x'), code, 0.3, { distance: 2000 }).slice(1), ['4', '8190']);
});
test('AHT20 and SHT31', () => {
  const sees = { temperature: 23.5, humidity: 61 };
  const aht = run(
    board('adafruit-aht20'),
    sketch(
      'Adafruit_AHTX0.h',
      'Adafruit_AHTX0 aht;',
      'Serial.println(aht.begin()); sensors_event_t h, t; aht.getEvent(&h, &t); Serial.println(t.temperature); Serial.println(h.relative_humidity);',
    ),
    0.4,
    sees,
  );
  const sht = run(
    board('adafruit-sht31'),
    sketch(
      'Adafruit_SHT31.h',
      'Adafruit_SHT31 sht = Adafruit_SHT31();',
      'Serial.println(sht.begin(0x44)); Serial.println(sht.readTemperature()); Serial.println(sht.readHumidity());',
    ),
    0.4,
    sees,
  );
  for (const out of [aht, sht]) {
    assert.equal(out[0], '1');
    near(out[1], 23.5, 0.02);
    near(out[2], 61, 0.02);
  }
});
test('ADS1115 measures a divider on the board', () => {
  const doc = board('ads1115', { A0: 'MID', A1: '5V' }, d => {
    const next = addPart(addPart(d, cat, 'res-quarter', 50, 5, 0, '10k'), cat, 'res-quarter', 50, 9, 0, '10k'),
      [a, b] = next.parts.slice(-2).map(p => p.ref),
      net = name => next.nets.find(n => n.name === name).pins;
    net('5V').push(`${a}.1`);
    net('MID').push(`${a}.2`, `${b}.1`);
    net('GND').push(`${b}.2`);
    return next;
  });
  const out = run(
    doc,
    sketch(
      'Adafruit_ADS1X15.h',
      'Adafruit_ADS1115 ads;',
      `Serial.println(ads.begin()); int16_t v = ads.readADC_SingleEnded(0); Serial.println(v); Serial.println(ads.computeVolts(v), 3);
    ads.setGain(GAIN_ONE); Serial.println(ads.computeVolts(ads.readADC_SingleEnded(1)), 2); Serial.println(ads.computeVolts(ads.readADC_Differential_0_1()), 2);`,
    ),
    0.3,
  );
  assert.equal(out[0], '1');
  near(out[1], 13333, 60);
  near(out[2], 2.5, 0.01);
  near(out[3], 4.1, 0.011); // 5 V is beyond the range of 4.096 V
  near(out[4], -2.5, 0.01);
});
test('INA219 measures the current through a resistor', () => {
  const doc = board('ina219', { 'VIN+': '5V', 'VIN-': 'LOAD' }, d => {
    const next = addPart(d, cat, 'res-quarter', 50, 5, 0, '100'),
      ref = next.parts.at(-1).ref,
      net = name => next.nets.find(n => n.name === name).pins;
    net('LOAD').push(`${ref}.1`);
    net('GND').push(`${ref}.2`);
    return next;
  });
  const out = run(
    doc,
    sketch(
      'Adafruit_INA219.h',
      'Adafruit_INA219 ina;',
      'Serial.println(ina.begin()); Serial.println(ina.getCurrent_mA()); Serial.println(ina.getBusVoltage_V()); Serial.println(ina.getPower_mW());',
    ),
    0.2,
  );
  assert.equal(out[0], '1');
  near(out[1], 50, 0.6);
  near(out[2], 5, 0.02);
  near(out[3], 250, 5);
});
test('without the library: registers through Wire, asleep until told otherwise', () => {
  const code = sketch(
    'Wire.h',
    `int z() { Wire.beginTransmission(0x68); Wire.write(0x3F); Wire.endTransmission(false); Wire.requestFrom(0x68, 2); int v = Wire.read() << 8; return v | Wire.read(); }`,
    'Wire.begin(); Serial.println(z()); Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission(); Serial.println(z());',
  );
  assert.deepEqual(run(board('mpu6050'), code, 0.2), ['0', '16384']);
});
test('every sensor model belongs to a part, and its knobs start inside their range', () => {
  const parts = [...cat.byId.keys()].filter(id => i2cModel(id));
  assert.ok(parts.length >= 20, String(parts.length));
  for (const id of parts)
    for (const { min, max, usual } of i2cModel(id).knobs) assert.ok(usual >= min && usual <= max, id);
});

test('the sketch written for a sensor runs and prints what it sees', () => {
  const sees = {
    temperature: 23.5,
    humidity: 61,
    pressure: 990,
    light: 400,
    roll: 0,
    pitch: 0,
    turn: 0,
    distance: 300,
  };
  const said = {
    'gy-bme280': ['temperature 23.5', 'humidity 61', 'hPa 990'],
    'gy-bmp280': ['temperature 23.5', 'hPa 990'],
    'adafruit-bme280': ['temperature 23.5'],
    'adafruit-sht31': ['temperature 23.5', 'humidity 61'],
    'adafruit-aht20': ['temperature 23.5', 'humidity 61'],
    mpu6050: ['x 0.0', 'z 9.8'],
    bh1750: ['lux 400'],
    ina219: ['mA ', 'V '],
    adxl345: ['x 0.0', 'z 9.8'],
    vl53l0x: ['mm 300'],
    ads1115: ['A0 V ', 'A3 V '],
  };
  for (const [id, lines] of Object.entries(said)) {
    const doc = board(id),
      out = run(doc, exportSketch(doc, cat).text, 1.3, sees).join('\n');
    assert.ok(!/does not answer/.test(out), out);
    for (const line of lines) assert.ok(out.includes(line), `${id}: ${line}\n${out}`);
  }
  assert.match(exportSketch(board('bme280', { SDO: '5V' }), cat).text, /begin\(0x77\)/);
});
test('two devices with the same address are reported, with the pin that helps', () => {
  const both = (extra = []) => {
    let d = board('mpu6050');
    d = addPart(d, cat, 'ds3231-rtc', 50, 10);
    const clock = d.parts.at(-1).ref;
    for (const [name, net] of [
      ['SDA', 'SDA'],
      ['SCL', 'SCL'],
    ])
      d.nets.find(n => n.name === net).pins.push(`${clock}.${cat.get('ds3231-rtc').pins.find(q => q.name === name).n}`);
    for (const pin of extra) d.nets.find(n => n.name === '5V').pins.push(pin);
    return erc(d, cat).filter(issue => issue.code === 'i2c-same-address');
  };
  assert.match(both()[0].msg, /0x68; connect AD0 of M2/);
  assert.deepEqual(both(['M2.' + cat.get('mpu6050').pins.find(q => q.name === 'AD0').n]), []);
});
test('SPI displays and card readers are not taken for I2C, although they have a pin called SDA', () => {
  for (const id of ['rc522', 'st7789-13', 'st7735-tft-18'])
    for (const pin of cat.get(id).pins) assert.equal(busPin(cat.get(id), pin.name), null, id);
  assert.equal(busPin(cat.get('adafruit-bme280'), 'SDI'), 'SDA');
});

// a Nano with sensors that share the wire on D2, with or without the 4.7k resistor to 5 V
function oneWire(ids, pullUp = true) {
  let d = addPart(newDoc(80, 50), cat, 'arduino-nano', 2, 2);
  const nano = d.parts[0].ref,
    pin = (ref, id, test) => `${ref}.${cat.get(id).pins.find(q => test.test(q.name)).n}`;
  d.nets = [
    ['GND', /^GND$/],
    ['5V', /^5V$/],
    ['WIRE', /^D2$/],
  ].map(([name, test]) => ({ name, pins: [pin(nano, 'arduino-nano', test)] }));
  ids.forEach((id, k) => {
    d = addPart(d, cat, id, 30 + 10 * k, 10);
    const { ref } = d.parts.at(-1);
    [/^GND$/, /^(VCC|VDD)$/, /^(DATA|DQ)$/].forEach((test, i) => d.nets[i].pins.push(pin(ref, id, test)));
  });
  if (pullUp) {
    d = addPart(d, cat, 'res-quarter', 60, 20, 0, '4.7k');
    const { ref } = d.parts.at(-1);
    d.nets[1].pins.push(`${ref}.1`);
    d.nets[2].pins.push(`${ref}.2`);
  }
  return d;
}
const DALLAS = sketch(
  'DallasTemperature.h',
  '#include <OneWire.h>\\nOneWire wire(2);\\nDallasTemperature all(&wire);',
  'all.begin(); Serial.println(all.getDeviceCount()); Serial.println(all.getTempCByIndex(0)); all.requestTemperatures(); for (int i = 0; i < all.getDeviceCount(); i++) Serial.println(all.getTempCByIndex(i));',
).replaceAll('\\n', '\n');
test('DHT22 and DHT11: temperature and humidity, also below zero', () => {
  const code = type =>
    sketch(
      'DHT.h',
      `DHT dht(2, ${type});`,
      'dht.begin(); Serial.println(dht.readTemperature()); Serial.println(dht.readHumidity());',
    );
  for (const [temperature, humidity] of [
    [21, 45],
    [-12.5, 99.5],
    [48.3, 0],
  ]) {
    const out = run(oneWire(['dht22']), code('DHT22'), 0.2, { temperature, humidity });
    near(out[0], temperature, 0.01);
    near(out[1], humidity, 0.01);
  }
  const small = run(oneWire(['dht11']), code('DHT11'), 0.2, { temperature: 21, humidity: 45 });
  near(small[0], 21, 0.01);
  near(small[1], 45, 0.01);
  assert.deepEqual(run(oneWire([]), code('DHT22'), 0.2), ['nan', 'nan']);
});
test('DS18B20: 85 before the first measurement, then the temperature', () => {
  for (const temperature of [21.5, -10.25, 101]) {
    const out = run(oneWire(['ds18b20']), DALLAS, 1.2, { temperature });
    assert.equal(out[0], '1');
    near(out[1], 85, 0.01);
    near(out[2], temperature, 0.01);
  }
});
test('two DS18B20 on one wire are told apart, and without the resistor nothing answers', () => {
  const out = run(oneWire(['ds18b20', 'ds18b20']), DALLAS, 1.6, { temperature: 30 });
  assert.equal(out[0], '2');
  near(out[2], 30, 0.01);
  near(out[3], 30, 0.01);
  assert.deepEqual(run(oneWire(['ds18b20'], false), DALLAS, 1.2, { temperature: 30 }).slice(0, 2), ['0', '-127.00']);
});

test('compiled code reads them too, with its much tighter timing', () => {
  const doc = oneWire(['ds18b20']),
    pin = (ref, id, name) => `${ref}.${cat.get(id).pins.find(q => q.name === name).n}`,
    next = addPart(doc, cat, 'dht22', 50, 10),
    { ref } = next.parts.at(-1);
  next.nets[0].pins.push(pin(ref, 'dht22', 'GND'));
  next.nets[1].pins.push(pin(ref, 'dht22', 'VCC'));
  next.nets.push({ name: 'SECOND', pins: [pin(next.parts[0].ref, 'arduino-nano', 'D3'), pin(ref, 'dht22', 'DATA')] });
  const { program } = readHex(String(read('firmware/wiretest.hex')));
  const [dallas, dht] = run(next, program, 1.2, { temperature: -7.5, humidity: 63.2 }).map(line =>
    line.trim().split(' ').map(Number),
  );
  assert.deepEqual(dallas.slice(0, 3), [1, 0x88, 0xff]); // -120 sixteenths of a degree
  assert.deepEqual(dht, [2, 120, 128, 75, (2 + 120 + 128 + 75) & 255]);
});

test('the sketch written for a DHT22 and a DS18B20 runs as well', () => {
  const sees = { temperature: 23.5, humidity: 61 };
  const dht = oneWire(['dht22']),
    dallas = oneWire(['ds18b20']);
  assert.match(
    run(dht, exportSketch(dht, cat).text, 1.2, sees).join('\n'),
    /temperature 23\.50\r?\nM2 humidity 61\.00/,
  );
  assert.match(run(dallas, exportSketch(dallas, cat).text, 2, sees).join('\n'), /M2 temperature 23\.50/);
});

test('a sketch that uses the wrong address or wires is told what is there', () => {
  const code = at => sketch('Adafruit_BME280.h', 'Adafruit_BME280 bme;', `Serial.println(bme.begin(${at}));`);
  const hints = (doc, at) => {
    run(doc, code(at), 0.2);
    return run.hints.filter(text => text.startsWith('Nothing answers'));
  };
  assert.deepEqual(hints(board('gy-bme280'), '0x77'), ['Nothing answers at 0x77. On this bus: M2 at 0x76.']);
  assert.deepEqual(hints(board('gy-bme280'), '0x76'), []);
  const swapped = board('gy-bme280'),
    [a, b] = ['SDA', 'SCL'].map(name => swapped.nets.find(net => net.name === name).pins);
  [a[1], b[1]] = [b[1], a[1]];
  assert.match(hints(swapped, '0x76')[0], /M2 should, but it has SDA and SCL the wrong way round/);
  const dark = board('gy-bme280');
  dark.nets.find(net => net.name === '5V').pins.pop();
  assert.match(hints(dark, '0x76')[0], /has no power/);
  const scan = 'Wire.begin(); for (byte a = 8; a < 120; a++) { Wire.beginTransmission(a); Wire.endTransmission(); }';
  run(board('gy-bme280'), sketch('Wire.h', '', scan), 0.2);
  assert.deepEqual(
    run.hints.filter(text => text.startsWith('Nothing answers')),
    [],
  );
});

test('the sound sensor and the waterproof ranger are simulated like their near twins', () => {
  for (const id of ['ky-038', 'jsn-sr04t']) {
    const { doc } = withBoard(cat.get(id).name + ' with Arduino', cat);
    assert.deepEqual(simNetlist(doc, cat, {}, { mcu: true }).skipped, [], id);
  }
});
