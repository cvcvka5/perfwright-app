// The sensor libraries sketches use, written in the sketch language. An #include brings its text in.
// They have the names and the behaviour of the well-known libraries, but only what most sketches call.

const EVENT = `
struct vector_t { float x; float y; float z; };
struct sensors_event_t {
  vector_t acceleration; vector_t gyro;
  float temperature; float relative_humidity; float pressure; float light;
  unsigned long timestamp;
};`;
// reading and writing registers, shared by all of them
const BUS = `
uint8_t busBuffer[24];
bool busWrite(uint8_t address, uint8_t at, uint8_t value) {
  Wire.beginTransmission(address); Wire.write(at); Wire.write(value); return Wire.endTransmission() == 0;
}
bool busWrite16(uint8_t address, uint8_t at, uint16_t value) {
  Wire.beginTransmission(address); Wire.write(at); Wire.write(value >> 8); Wire.write(value & 255); return Wire.endTransmission() == 0;
}
bool busRead(uint8_t address, uint8_t count) {
  if (Wire.requestFrom(address, count) != count) return false;
  for (uint8_t i = 0; i < count; i++) busBuffer[i] = Wire.read();
  return true;
}
bool busReadAt(uint8_t address, uint8_t at, uint8_t count) {
  Wire.beginTransmission(address); Wire.write(at);
  if (Wire.endTransmission(false) != 0) return false;
  return busRead(address, count);
}
uint16_t busWord(uint8_t i) { return ((uint16_t)busBuffer[i] << 8) | busBuffer[i + 1]; }
uint16_t busWordLow(uint8_t i) { return ((uint16_t)busBuffer[i + 1] << 8) | busBuffer[i]; }`;

const air = (name, chip, usualChip) => `
class ${name} {
  uint8_t address; long fine;
  uint16_t T1; int16_t T2; int16_t T3; uint16_t P1; int16_t P[8];
  uint8_t H1; int16_t H2; uint8_t H3; int16_t H4; int16_t H5; int8_t H6;
  long raw(uint8_t at) { busReadAt(address, at, 3); return ((long)busBuffer[0] << 12) | ((long)busBuffer[1] << 4) | (busBuffer[2] >> 4); }
public:
  ${name}() { address = 0x77; }
  bool begin(uint8_t a = 0x77${usualChip}) {
    address = a; Wire.begin();
    if (!busReadAt(address, 0xD0, 1) || busBuffer[0] != ${chip}) return false;
    busReadAt(address, 0x88, 24);
    T1 = busWordLow(0); T2 = busWordLow(2); T3 = busWordLow(4); P1 = busWordLow(6);
    for (uint8_t i = 0; i < 8; i++) P[i] = busWordLow(8 + 2 * i);
    if (${chip} == 0x60) {
      busReadAt(address, 0xA1, 1); H1 = busBuffer[0];
      busReadAt(address, 0xE1, 7);
      H2 = busWordLow(0); H3 = busBuffer[2];
      H4 = ((int16_t)busBuffer[3] << 4) | (busBuffer[4] & 15); H5 = ((int16_t)busBuffer[5] << 4) | (busBuffer[4] >> 4); H6 = busBuffer[6];
      busWrite(address, 0xF2, 5);
    }
    busWrite(address, 0xF4, 0xB7);
    delay(100);
    return true;
  }
  void setSampling(int a = 3, int b = 5, int c = 5, int d = 5, int e = 0, int f = 0) { }
  bool takeForcedMeasurement() { return true; }
  uint32_t sensorID() { return ${chip}; }
  float readTemperature() {
    long t = raw(0xFA);
    long a = ((((t >> 3) - ((long)T1 << 1))) * ((long)T2)) >> 11;
    long b = (((((t >> 4) - ((long)T1)) * ((t >> 4) - ((long)T1))) >> 12) * ((long)T3)) >> 14;
    fine = a + b;
    return ((fine * 5 + 128) >> 8) / 100.0;
  }
  float readPressure() {
    readTemperature();
    long r = raw(0xF7);
    long a = (fine >> 1) - 64000L;
    long b = (((a >> 2) * (a >> 2)) >> 11) * ((long)P[4]);
    b = b + ((a * ((long)P[3])) << 1);
    b = (b >> 2) + (((long)P[2]) << 16);
    a = ((((long)P[1] * (((a >> 2) * (a >> 2)) >> 13)) >> 3) + ((((long)P[0]) * a) >> 1)) >> 18;
    a = ((32768L + a) * ((long)P1)) >> 15;
    if (a == 0) return 0;
    uint32_t p = ((uint32_t)(1048576L - r) - (b >> 12)) * 3125;
    if (p < 0x80000000UL) p = (p << 1) / ((uint32_t)a); else p = (p / (uint32_t)a) * 2;
    a = (((long)P[7]) * ((long)(((p >> 3) * (p >> 3)) >> 13))) >> 12;
    b = (((long)(p >> 2)) * ((long)P[6])) >> 13;
    return (float)(uint32_t)((long)p + ((a + b + P[5]) >> 4));
  }
  float readHumidity() {
    readTemperature();
    busReadAt(address, 0xFD, 2);
    float r = busWord(0);
    float h = fine - 76800.0;
    h = (r - (H4 * 64.0 + H5 / 16384.0 * h)) * (H2 / 65536.0 * (1.0 + H6 / 67108864.0 * h * (1.0 + H3 / 67108864.0 * h)));
    h = h * (1.0 - H1 * h / 524288.0);
    return h > 100 ? 100 : h < 0 ? 0 : h;
  }
  float readAltitude(float sea = 1013.25) { return 44330.0 * (1.0 - pow(readPressure() / 100.0 / sea, 0.1903)); }
};`;

const TEXT = {
  'Adafruit_Sensor.h': EVENT,
  'Adafruit_BME280.h': air('Adafruit_BME280', '0x60', ''),
  'Adafruit_BMP280.h': air('Adafruit_BMP280', '0x58', ', uint8_t chip = 0x58').replace(
    /  float readHumidity[\s\S]*?\n  }\n/,
    '',
  ),
  'Adafruit_SHT31.h': `
class Adafruit_SHT31 {
  uint8_t address;
public:
  Adafruit_SHT31() { address = 0x44; }
  bool command(uint8_t high, uint8_t low) { Wire.beginTransmission(address); Wire.write(high); Wire.write(low); return Wire.endTransmission() == 0; }
  bool begin(uint8_t a = 0x44) { address = a; Wire.begin(); return command(0xF3, 0x2D) && busRead(address, 3); }
  bool readBoth(float *t, float *h) {
    command(0x24, 0x00); delay(20);
    if (!busRead(address, 6)) { *t = NAN; *h = NAN; return false; }
    *t = -45.0 + 175.0 * busWord(0) / 65535.0; *h = 100.0 * busWord(3) / 65535.0;
    return true;
  }
  float readTemperature() { float t; float h; readBoth(&t, &h); return t; }
  float readHumidity() { float t; float h; readBoth(&t, &h); return h; }
};`,
  'Adafruit_AHTX0.h': `
class Adafruit_AHTX0 {
public:
  bool begin() { Wire.begin(); delay(20); Wire.beginTransmission(0x38); return Wire.endTransmission() == 0; }
  bool getEvent(sensors_event_t *humidity, sensors_event_t *temperature) {
    Wire.beginTransmission(0x38); Wire.write(0xAC); Wire.write(0x33); Wire.write(0x00); Wire.endTransmission();
    delay(80);
    if (!busRead(0x38, 6)) return false;
    unsigned long h = ((unsigned long)busBuffer[1] << 12) | ((unsigned long)busBuffer[2] << 4) | (busBuffer[3] >> 4);
    unsigned long t = ((unsigned long)(busBuffer[3] & 15) << 16) | ((unsigned long)busBuffer[4] << 8) | busBuffer[5];
    humidity->relative_humidity = h * 100.0 / 1048576.0;
    temperature->temperature = t * 200.0 / 1048576.0 - 50.0;
    return true;
  }
};`,
  'Adafruit_MPU6050.h': `
enum mpu6050_accel_range_t { MPU6050_RANGE_2_G, MPU6050_RANGE_4_G, MPU6050_RANGE_8_G, MPU6050_RANGE_16_G };
enum mpu6050_gyro_range_t { MPU6050_RANGE_250_DEG, MPU6050_RANGE_500_DEG, MPU6050_RANGE_1000_DEG, MPU6050_RANGE_2000_DEG };
enum mpu6050_bandwidth_t { MPU6050_BAND_260_HZ, MPU6050_BAND_184_HZ, MPU6050_BAND_94_HZ, MPU6050_BAND_44_HZ, MPU6050_BAND_21_HZ, MPU6050_BAND_10_HZ, MPU6050_BAND_5_HZ };
class Adafruit_MPU6050 {
  uint8_t address; uint8_t accelRange; uint8_t gyroRange;
public:
  Adafruit_MPU6050() { address = 0x68; accelRange = 0; gyroRange = 1; }
  bool begin(uint8_t a = 0x68) {
    address = a; Wire.begin();
    if (!busReadAt(address, 0x75, 1) || busBuffer[0] != 0x68) return false;
    busWrite(address, 0x6B, 0x01);
    setAccelerometerRange(0); setGyroRange(1);
    delay(100);
    return true;
  }
  void setAccelerometerRange(int r) { accelRange = r; busWrite(address, 0x1C, r << 3); }
  void setGyroRange(int r) { gyroRange = r; busWrite(address, 0x1B, r << 3); }
  void setFilterBandwidth(int b) { busWrite(address, 0x1A, b); }
  int getAccelerometerRange() { return accelRange; }
  int getGyroRange() { return gyroRange; }
  int getFilterBandwidth() { busReadAt(address, 0x1A, 1); return busBuffer[0]; }
  bool getEvent(sensors_event_t *a, sensors_event_t *g, sensors_event_t *t) {
    if (!busReadAt(address, 0x3B, 14)) return false;
    float perG = 16384 >> accelRange;
    float perDegree = 131.0 / (1 << gyroRange);
    a->acceleration.x = (int16_t)busWord(0) / perG * 9.80665; a->acceleration.y = (int16_t)busWord(2) / perG * 9.80665; a->acceleration.z = (int16_t)busWord(4) / perG * 9.80665;
    t->temperature = (int16_t)busWord(6) / 340.0 + 36.53;
    g->gyro.x = (int16_t)busWord(8) / perDegree * 0.017453293; g->gyro.y = (int16_t)busWord(10) / perDegree * 0.017453293; g->gyro.z = (int16_t)busWord(12) / perDegree * 0.017453293;
    a->timestamp = millis();
    return true;
  }
};`,
  'Adafruit_ADXL345_U.h': `
enum range_t { ADXL345_RANGE_2_G, ADXL345_RANGE_4_G, ADXL345_RANGE_8_G, ADXL345_RANGE_16_G };
class Adafruit_ADXL345_Unified {
  uint8_t address;
public:
  Adafruit_ADXL345_Unified(int32_t id = -1) { address = 0x53; }
  bool begin(uint8_t a = 0x53) {
    address = a; Wire.begin();
    if (!busReadAt(address, 0x00, 1) || busBuffer[0] != 0xE5) return false;
    busWrite(address, 0x2D, 0x08);
    return true;
  }
  void setRange(int r) { busWrite(address, 0x31, 0x08 | r); }
  int getRange() { busReadAt(address, 0x31, 1); return busBuffer[0] & 3; }
  bool getEvent(sensors_event_t *e) {
    if (!busReadAt(address, 0x32, 6)) return false;
    busReadAt(address, 0x31, 1);
    float perG = (busBuffer[0] & 8) ? 256 : 256 >> (busBuffer[0] & 3);
    busReadAt(address, 0x32, 6);
    e->acceleration.x = (int16_t)busWordLow(0) / perG * 9.80665; e->acceleration.y = (int16_t)busWordLow(2) / perG * 9.80665; e->acceleration.z = (int16_t)busWordLow(4) / perG * 9.80665;
    e->timestamp = millis();
    return true;
  }
};`,
  'Adafruit_VL53L0X.h': `
struct VL53L0X_RangingMeasurementData_t { uint16_t RangeMilliMeter; uint8_t RangeStatus; };
class Adafruit_VL53L0X {
  uint8_t address;
public:
  Adafruit_VL53L0X() { address = 0x29; }
  bool begin(uint8_t a = 0x29) {
    address = a; Wire.begin();
    return busReadAt(address, 0xC0, 1) && busBuffer[0] == 0xEE;
  }
  uint16_t readRange() {
    busWrite(address, 0x00, 0x01);
    delay(30);
    busReadAt(address, 0x1E, 2);
    busWrite(address, 0x0B, 0x01);
    return busWord(0);
  }
  int rangingTest(VL53L0X_RangingMeasurementData_t *m, bool debug = false) {
    m->RangeMilliMeter = readRange();
    m->RangeStatus = m->RangeMilliMeter >= 8190 ? 4 : 0;
    return 0;
  }
};`,
  'Adafruit_INA219.h': `
class Adafruit_INA219 {
  uint8_t address; float perStep;
  int16_t get(uint8_t at) { busReadAt(address, at, 2); return busWord(0); }
public:
  Adafruit_INA219(uint8_t a = 0x40) { address = a; }
  bool begin() { Wire.begin(); Wire.beginTransmission(address); if (Wire.endTransmission() != 0) return false; setCalibration_32V_2A(); return true; }
  void setCalibration_32V_2A() { perStep = 0.1; busWrite16(address, 5, 4096); busWrite16(address, 0, 0x399F); }
  void setCalibration_32V_1A() { perStep = 0.04; busWrite16(address, 5, 10240); busWrite16(address, 0, 0x399F); }
  void setCalibration_16V_400mA() { perStep = 0.05; busWrite16(address, 5, 8192); busWrite16(address, 0, 0x019F); }
  float getShuntVoltage_mV() { return get(1) * 0.01; }
  float getBusVoltage_V() { return ((uint16_t)get(2) >> 3) * 0.004; }
  float getCurrent_mA() { return get(4) * perStep; }
  float getPower_mW() { return get(3) * perStep * 20; }
};`,
  'Adafruit_ADS1X15.h': `
enum adsGain_t { GAIN_TWOTHIRDS = 0x0000, GAIN_ONE = 0x0200, GAIN_TWO = 0x0400, GAIN_FOUR = 0x0600, GAIN_EIGHT = 0x0800, GAIN_SIXTEEN = 0x0A00 };
class Adafruit_ADS1115 {
  uint8_t address; uint16_t gain;
  int16_t measure(uint16_t inputs) {
    busWrite16(address, 1, 0x8000 | inputs | gain | 0x0100 | 0x0083);
    delay(8);
    busReadAt(address, 0, 2);
    return busWord(0);
  }
public:
  Adafruit_ADS1115() { address = 0x48; gain = 0; }
  bool begin(uint8_t a = 0x48) { address = a; Wire.begin(); Wire.beginTransmission(address); return Wire.endTransmission() == 0; }
  void setGain(uint16_t g) { gain = g; }
  uint16_t getGain() { return gain; }
  int16_t readADC_SingleEnded(uint8_t channel) { return channel > 3 ? 0 : measure(0x4000 + ((uint16_t)channel << 12)); }
  int16_t readADC_Differential_0_1() { return measure(0x0000); }
  int16_t readADC_Differential_2_3() { return measure(0x3000); }
  float computeVolts(int16_t steps) {
    float range = gain == 0 ? 6.144 : gain == 0x0200 ? 4.096 : gain == 0x0400 ? 2.048 : gain == 0x0600 ? 1.024 : gain == 0x0800 ? 0.512 : 0.256;
    return steps * (range / 32768.0);
  }
};`,
  'DHT.h': `
const uint8_t DHT11 = 11; const uint8_t DHT12 = 12; const uint8_t DHT21 = 21; const uint8_t DHT22 = 22; const uint8_t AM2302 = 22;
class DHT {
  uint8_t pin; uint8_t type; uint8_t data[5]; unsigned long last; bool good;
public:
  DHT(uint8_t p, uint8_t t, uint8_t count = 6) { pin = p; type = t; good = false; }
  void begin(uint8_t us = 55) { pinMode(pin, INPUT_PULLUP); last = millis() - 2000; }
  bool read(bool force = false) {
    if (!force && millis() - last < 2000) return good;
    last = millis(); good = false;
    for (uint8_t i = 0; i < 5; i++) data[i] = 0;
    pinMode(pin, OUTPUT); digitalWrite(pin, LOW);
    delay(type == 22 || type == 21 ? 2 : 20);
    pinMode(pin, INPUT_PULLUP);
    if (pulseIn(pin, HIGH, 1000) == 0) return false;
    for (uint8_t i = 0; i < 40; i++) {
      unsigned long us = pulseIn(pin, HIGH, 1000);
      if (us == 0) return false;
      data[i / 8] <<= 1;
      if (us > 48) data[i / 8] |= 1;
    }
    good = data[4] == ((data[0] + data[1] + data[2] + data[3]) & 0xFF);
    return good;
  }
  float convertCtoF(float c) { return c * 1.8 + 32; }
  float convertFtoC(float f) { return (f - 32) * 0.55555; }
  float readTemperature(bool fahrenheit = false, bool force = false) {
    if (!read(force)) return NAN;
    float t;
    if (type == 11) t = data[2] + (data[3] & 0x0f) * 0.1;
    else { t = (((uint16_t)(data[2] & 0x7F) << 8) | data[3]) * 0.1; if (data[2] & 0x80) t = -t; }
    return fahrenheit ? convertCtoF(t) : t;
  }
  float readHumidity(bool force = false) {
    if (!read(force)) return NAN;
    if (type == 11) return data[0] + data[1] * 0.1;
    return (((uint16_t)data[0] << 8) | data[1]) * 0.1;
  }
  float computeHeatIndex(float t, float h, bool fahrenheit = true) {
    if (!fahrenheit) t = convertCtoF(t);
    float i = 0.5 * (t + 61.0 + ((t - 68.0) * 1.2) + (h * 0.094));
    if (i > 79) i = -42.379 + 2.04901523 * t + 10.14333127 * h - 0.22475541 * t * h - 0.00683783 * t * t - 0.05481717 * h * h + 0.00122874 * t * t * h + 0.00085282 * t * h * h - 0.00000199 * t * t * h * h;
    return fahrenheit ? i : convertFtoC(i);
  }
};`,
  'OneWire.h': `
class OneWire {
  uint8_t pin; uint8_t found[8]; int8_t fork; bool done;
public:
  OneWire(uint8_t p = 2) { pin = p; pinMode(p, INPUT); reset_search(); }
  uint8_t reset() {
    pinMode(pin, INPUT);
    for (uint8_t i = 0; !digitalRead(pin); i++) { if (i > 100) return 0; delayMicroseconds(2); }
    digitalWrite(pin, LOW); pinMode(pin, OUTPUT); delayMicroseconds(480);
    pinMode(pin, INPUT); delayMicroseconds(70);
    uint8_t there = !digitalRead(pin);
    delayMicroseconds(410);
    return there;
  }
  void write_bit(uint8_t v) {
    digitalWrite(pin, LOW); pinMode(pin, OUTPUT); delayMicroseconds(v & 1 ? 4 : 60);
    pinMode(pin, INPUT); delayMicroseconds(v & 1 ? 60 : 6);
  }
  uint8_t read_bit() {
    digitalWrite(pin, LOW); pinMode(pin, OUTPUT); delayMicroseconds(2);
    pinMode(pin, INPUT); delayMicroseconds(6);
    uint8_t v = digitalRead(pin);
    delayMicroseconds(50);
    return v;
  }
  void write(uint8_t v, uint8_t power = 0) { for (uint8_t i = 0; i < 8; i++) write_bit((v >> i) & 1); }
  uint8_t read() { uint8_t v = 0; for (uint8_t i = 0; i < 8; i++) if (read_bit()) v |= 1 << i; return v; }
  void write_bytes(const uint8_t *b, uint16_t n, bool power = 0) { for (uint16_t i = 0; i < n; i++) write(b[i]); }
  void read_bytes(uint8_t *b, uint16_t n) { for (uint16_t i = 0; i < n; i++) b[i] = read(); }
  void select(const uint8_t *rom) { write(0x55); for (uint8_t i = 0; i < 8; i++) write(rom[i]); }
  void skip() { write(0xCC); }
  void depower() { }
  void reset_search() { fork = -1; done = false; for (uint8_t i = 0; i < 8; i++) found[i] = 0; }
  bool search(uint8_t *rom, bool all = true) {
    if (done || !reset()) { reset_search(); return false; }
    write(0xF0);
    int8_t next = -1;
    for (int8_t i = 0; i < 64; i++) {
      uint8_t bit = read_bit(); uint8_t other = read_bit();
      if (bit && other) { reset_search(); return false; }
      uint8_t way = bit;
      if (bit == other) {
        way = i < fork ? (found[i / 8] >> (i % 8)) & 1 : i == fork;
        if (!way) next = i;
      }
      if (way) found[i / 8] |= 1 << (i % 8); else found[i / 8] &= ~(1 << (i % 8));
      write_bit(way);
    }
    fork = next; done = next < 0;
    for (uint8_t i = 0; i < 8; i++) rom[i] = found[i];
    return true;
  }
  uint8_t crc8(const uint8_t *b, uint8_t n) {
    uint8_t sum = 0;
    for (uint8_t k = 0; k < n; k++) { uint8_t v = b[k]; for (uint8_t i = 0; i < 8; i++) { uint8_t odd = (sum ^ v) & 1; sum >>= 1; if (odd) sum ^= 0x8C; v >>= 1; } }
    return sum;
  }
};`,
  'DallasTemperature.h': `
typedef uint8_t DeviceAddress[8];
const float DEVICE_DISCONNECTED_C = -127; const float DEVICE_DISCONNECTED_F = -196.6;
class DallasTemperature {
  OneWire *wire; uint8_t count; uint8_t digits; bool waits; uint8_t pad[9];
public:
  DallasTemperature(OneWire *w) { wire = w; count = 0; digits = 12; waits = true; }
  void begin() { uint8_t rom[8]; count = 0; wire->reset_search(); while (wire->search(rom)) if (wire->crc8(rom, 7) == rom[7]) count++; wire->reset_search(); }
  uint8_t getDeviceCount() { return count; }
  uint8_t getDS18Count() { return count; }
  bool getAddress(uint8_t *rom, uint8_t index) {
    wire->reset_search();
    for (uint8_t i = 0; i <= index; i++) if (!wire->search(rom)) return false;
    return true;
  }
  bool isConnected(uint8_t *rom) { return getTempC(rom) != DEVICE_DISCONNECTED_C; }
  void setWaitForConversion(bool w) { waits = w; }
  uint8_t getResolution() { return digits; }
  void setResolution(uint8_t d) {
    digits = d < 9 ? 9 : d > 12 ? 12 : d;
    if (!wire->reset()) return;
    wire->skip(); wire->write(0x4E); wire->write(75); wire->write(70); wire->write(((digits - 9) << 5) | 0x1F);
  }
  void setResolution(uint8_t *rom, uint8_t d) { setResolution(d); }
  bool isConversionComplete() { return wire->read_bit() == 1; }
  void requestTemperatures() {
    if (!wire->reset()) return;
    wire->skip(); wire->write(0x44);
    if (waits) delay(750 >> (12 - digits));
  }
  float getTempC(uint8_t *rom) {
    if (!wire->reset()) return DEVICE_DISCONNECTED_C;
    wire->select(rom); wire->write(0xBE);
    for (uint8_t i = 0; i < 9; i++) pad[i] = wire->read();
    if (wire->crc8(pad, 8) != pad[8]) return DEVICE_DISCONNECTED_C;
    return (int16_t)(((uint16_t)pad[1] << 8) | pad[0]) / 16.0;
  }
  float getTempF(uint8_t *rom) { float c = getTempC(rom); return c == DEVICE_DISCONNECTED_C ? DEVICE_DISCONNECTED_F : c * 1.8 + 32; }
  float getTempCByIndex(uint8_t index) { uint8_t rom[8]; if (!getAddress(rom, index)) return DEVICE_DISCONNECTED_C; return getTempC(rom); }
  float getTempFByIndex(uint8_t index) { float c = getTempCByIndex(index); return c == DEVICE_DISCONNECTED_C ? DEVICE_DISCONNECTED_F : c * 1.8 + 32; }
};`,
  'LiquidCrystal.h': `
class LiquidCrystal {
  uint8_t rs; uint8_t e; uint8_t d[8]; uint8_t wires; uint8_t shown; uint8_t mode; uint8_t rows; uint8_t cols;
  void half(uint8_t v) { for (uint8_t i = 0; i < 4; i++) digitalWrite(d[i], (v >> i) & 1); tick(); }
  void whole(uint8_t v) { for (uint8_t i = 0; i < 8; i++) digitalWrite(d[i], (v >> i) & 1); tick(); }
  void tick() { digitalWrite(e, HIGH); delayMicroseconds(1); digitalWrite(e, LOW); delayMicroseconds(40); }
  void send(uint8_t v, uint8_t kind) { digitalWrite(rs, kind); if (wires == 8) whole(v); else { half(v >> 4); half(v & 15); } }
  size_t number(String s) { s.toUpperCase(); return text(s); }
  size_t text(String s) { for (unsigned int i = 0; i < s.length(); i++) send(s[i], 1); return s.length(); }
public:
  LiquidCrystal(uint8_t r, uint8_t en, uint8_t a, uint8_t b, uint8_t c, uint8_t f) { rs = r; e = en; d[0] = a; d[1] = b; d[2] = c; d[3] = f; wires = 4; }
  LiquidCrystal(uint8_t r, uint8_t rw, uint8_t en, uint8_t a, uint8_t b, uint8_t c, uint8_t f) { rs = r; e = en; d[0] = a; d[1] = b; d[2] = c; d[3] = f; wires = 4; pinMode(rw, OUTPUT); digitalWrite(rw, LOW); }
  LiquidCrystal(uint8_t r, uint8_t en, uint8_t a, uint8_t b, uint8_t c, uint8_t f, uint8_t g, uint8_t h, uint8_t i, uint8_t j) { rs = r; e = en; d[0] = a; d[1] = b; d[2] = c; d[3] = f; d[4] = g; d[5] = h; d[6] = i; d[7] = j; wires = 8; }
  void begin(uint8_t c, uint8_t r, uint8_t dots = 0) {
    cols = c; rows = r; shown = 4; mode = 2;
    pinMode(rs, OUTPUT); pinMode(e, OUTPUT); for (uint8_t i = 0; i < wires; i++) pinMode(d[i], OUTPUT);
    digitalWrite(rs, LOW); digitalWrite(e, LOW); delay(50);
    if (wires == 4) { half(3); delay(5); half(3); delay(5); half(3); delayMicroseconds(150); half(2); command(r > 1 ? 0x28 : 0x20); }
    else { command(0x38); delay(5); command(0x38); delayMicroseconds(150); command(0x38); command(r > 1 ? 0x38 : 0x30); }
    command(0x08 | shown); clear(); command(0x04 | mode);
  }
  void command(uint8_t v) { send(v, LOW); }
  void clear() { command(1); delay(2); }
  void home() { command(2); delay(2); }
  void setCursor(uint8_t x, uint8_t y) { if (y >= rows) y = rows - 1; command(0x80 | (x + (y == 0 ? 0 : y == 1 ? 0x40 : y == 2 ? cols : 0x40 + cols))); }
  void show(uint8_t bit, bool on) { if (on) shown |= bit; else shown &= ~bit; command(0x08 | shown); }
  void display() { show(4, true); }
  void noDisplay() { show(4, false); }
  void cursor() { show(2, true); }
  void noCursor() { show(2, false); }
  void blink() { show(1, true); }
  void noBlink() { show(1, false); }
  void scrollDisplayLeft() { command(0x18); }
  void scrollDisplayRight() { command(0x1C); }
  void leftToRight() { mode |= 2; command(0x04 | mode); }
  void rightToLeft() { mode &= ~2; command(0x04 | mode); }
  void autoscroll() { mode |= 1; command(0x04 | mode); }
  void noAutoscroll() { mode &= ~1; command(0x04 | mode); }
  void createChar(uint8_t n, const uint8_t *p) { command(0x40 | ((n & 7) << 3)); for (uint8_t i = 0; i < 8; i++) send(p[i], 1); }
  size_t write(uint8_t v) { send(v, 1); return 1; }
  size_t print(const char *s) { return text(String(s)); }
  size_t print(String s) { return text(s); }
  size_t print(char c) { send(c, 1); return 1; }
  size_t print(int v, int base = 10) { return number(String(v, base)); }
  size_t print(unsigned int v, int base = 10) { return number(String(v, base)); }
  size_t print(long v, int base = 10) { return number(String(v, base)); }
  size_t print(unsigned long v, int base = 10) { return number(String(v, base)); }
  size_t print(uint8_t v, int base = 10) { return number(String(v, base)); }
  size_t print(float v, int digits = 2) { return text(String(v, digits)); }
};`,
  'DS1302.h': `
struct Time { uint8_t sec; uint8_t min; uint8_t hour; uint8_t date; uint8_t mon; uint8_t dow; uint16_t year; };
class DS1302 {
  uint8_t ce; uint8_t io; uint8_t sclk;
  void out(uint8_t v) {
    pinMode(io, OUTPUT);
    for (uint8_t i = 0; i < 8; i++) { digitalWrite(io, (v >> i) & 1); digitalWrite(sclk, HIGH); digitalWrite(sclk, LOW); }
  }
  uint8_t in() {
    uint8_t v = 0;
    for (uint8_t i = 0; i < 8; i++) { if (digitalRead(io)) v |= 1 << i; digitalWrite(sclk, HIGH); digitalWrite(sclk, LOW); }
    return v;
  }
  uint8_t read(uint8_t command) {
    digitalWrite(ce, HIGH); out(command); pinMode(io, INPUT);
    uint8_t v = in();
    digitalWrite(ce, LOW);
    return v;
  }
  void write(uint8_t command, uint8_t v) { digitalWrite(ce, HIGH); out(command); out(v); digitalWrite(ce, LOW); }
  uint8_t pack(uint8_t n) { return ((n / 10) << 4) | (n % 10); }
  uint8_t plain(uint8_t b) { return (b >> 4) * 10 + (b & 15); }
public:
  DS1302(uint8_t c, uint8_t d, uint8_t s) { ce = c; io = d; sclk = s; pinMode(c, OUTPUT); pinMode(s, OUTPUT); digitalWrite(c, LOW); digitalWrite(s, LOW); }
  void writeProtect(bool on) { write(0x8E, on ? 0x80 : 0); }
  void halt(bool on) { uint8_t s = read(0x81); write(0x80, on ? (s | 0x80) : (s & 0x7F)); }
  void setTime(uint8_t h, uint8_t m, uint8_t s) { write(0x84, pack(h)); write(0x82, pack(m)); write(0x80, pack(s)); }
  void setDate(uint8_t d, uint8_t m, uint16_t y) { write(0x86, pack(d)); write(0x88, pack(m)); write(0x8C, pack(y % 100)); }
  Time getTime() {
    Time t;
    t.sec = plain(read(0x81) & 0x7F); t.min = plain(read(0x83)); t.hour = plain(read(0x85) & 0x3F);
    t.date = plain(read(0x87)); t.mon = plain(read(0x89)); t.dow = plain(read(0x8B)); t.year = 2000 + plain(read(0x8D));
    return t;
  }
};`,
  'TM1637Display.h': `
const uint8_t SEG_A = 1; const uint8_t SEG_B = 2; const uint8_t SEG_C = 4; const uint8_t SEG_D = 8;
const uint8_t SEG_E = 16; const uint8_t SEG_F = 32; const uint8_t SEG_G = 64; const uint8_t SEG_DP = 128;
const uint8_t tmDigits[16] = {0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71};
class TM1637Display {
  uint8_t clk; uint8_t dio; uint8_t level; unsigned int rest;
  void pause() { delayMicroseconds(rest); }
  void low(uint8_t pin) { pinMode(pin, OUTPUT); }
  void high(uint8_t pin) { pinMode(pin, INPUT); }
  void start() { low(dio); pause(); }
  void stop() { low(dio); pause(); high(clk); pause(); high(dio); pause(); }
  bool send(uint8_t v) {
    for (uint8_t i = 0; i < 8; i++) { low(clk); pause(); if (v & 1) high(dio); else low(dio); pause(); high(clk); pause(); v >>= 1; }
    low(clk); high(dio); pause(); high(clk); pause();
    uint8_t ack = digitalRead(dio); if (ack == 0) low(dio); pause(); low(clk); pause();
    return ack;
  }
public:
  TM1637Display(uint8_t c, uint8_t d, unsigned int us = 100) { clk = c; dio = d; rest = us; level = 15; pinMode(c, INPUT); pinMode(d, INPUT); digitalWrite(c, LOW); digitalWrite(d, LOW); }
  void setBrightness(uint8_t b, bool on = true) { level = (b & 7) | (on ? 8 : 0); }
  void setSegments(const uint8_t *s, uint8_t n = 4, uint8_t at = 0) {
    start(); send(0x40); stop();
    start(); send(0xC0 + (at & 3)); for (uint8_t i = 0; i < n; i++) send(s[i]); stop();
    start(); send(0x80 + level); stop();
  }
  void clear() { uint8_t s[4] = {0, 0, 0, 0}; setSegments(s); }
  uint8_t encodeDigit(uint8_t v) { return tmDigits[v & 15]; }
  void showNumberBaseEx(int8_t base, uint16_t v, uint8_t dots, bool zeros, uint8_t n, uint8_t at, bool minus) {
    uint8_t s[4] = {0, 0, 0, 0};
    for (int8_t i = n - 1; i >= 0; i--) {
      uint8_t digit = v % base;
      if (digit == 0 && v == 0 && !zeros && i != n - 1) { if (minus) { s[i] = 0x40; minus = false; } }
      else s[i] = tmDigits[digit];
      v /= base;
    }
    for (uint8_t i = 0; i < n; i++) { s[i] |= dots & 0x80; dots <<= 1; }
    setSegments(s, n, at);
  }
  void showNumberDecEx(int v, uint8_t dots = 0, bool zeros = false, uint8_t n = 4, uint8_t at = 0) { showNumberBaseEx(10, v < 0 ? -v : v, dots, zeros, n, at, v < 0); }
  void showNumberDec(int v, bool zeros = false, uint8_t n = 4, uint8_t at = 0) { showNumberDecEx(v, 0, zeros, n, at); }
  void showNumberHexEx(uint16_t v, uint8_t dots = 0, bool zeros = false, uint8_t n = 4, uint8_t at = 0) { showNumberBaseEx(16, v, dots, zeros, n, at, false); }
};`,
  'LedControl.h': `
const uint8_t ledShapes[16] = {0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x77, 0x1f, 0x0d, 0x3d, 0x4f, 0x47};
class LedControl {
  uint8_t din; uint8_t clk; uint8_t cs; uint8_t count; uint8_t dots[8];
  void send(uint8_t at, uint8_t v) { digitalWrite(cs, LOW); shiftOut(din, clk, MSBFIRST, at); shiftOut(din, clk, MSBFIRST, v); digitalWrite(cs, HIGH); }
public:
  LedControl(int d, int c, int s, int n = 1) {
    din = d; clk = c; cs = s; count = n;
    pinMode(d, OUTPUT); pinMode(c, OUTPUT); pinMode(s, OUTPUT); digitalWrite(s, HIGH);
    send(15, 0); send(11, 7); send(9, 0); clearDisplay(0); shutdown(0, true);
  }
  int getDeviceCount() { return count; }
  void shutdown(int a, bool off) { send(12, !off); }
  void setScanLimit(int a, int n) { send(11, n); }
  void setIntensity(int a, int v) { send(10, v); }
  void clearDisplay(int a) { for (uint8_t i = 0; i < 8; i++) { dots[i] = 0; send(i + 1, 0); } }
  void setLed(int a, int row, int column, bool on) { uint8_t bit = 0x80 >> column; if (on) dots[row] |= bit; else dots[row] &= ~bit; send(row + 1, dots[row]); }
  void setRow(int a, int row, uint8_t v) { dots[row] = v; send(row + 1, v); }
  void setColumn(int a, int column, uint8_t v) { for (uint8_t row = 0; row < 8; row++) setLed(a, row, column, (v >> (7 - row)) & 1); }
  void setDigit(int a, int digit, uint8_t v, bool dot) { setRow(a, digit, ledShapes[v & 15] | (dot ? 128 : 0)); }
};`,
  'Keypad.h': `
const char NO_KEY = 0;
class Keypad {
  char *map; byte rowPins[4]; byte colPins[4]; byte rows; byte cols; char last; unsigned long since;
  char scan() {
    char found = NO_KEY;
    for (byte r = 0; r < rows; r++) pinMode(rowPins[r], INPUT_PULLUP);
    for (byte c = 0; c < cols; c++) {
      pinMode(colPins[c], OUTPUT); digitalWrite(colPins[c], LOW);
      for (byte r = 0; r < rows; r++) if (!digitalRead(rowPins[r])) found = map[r * cols + c];
      digitalWrite(colPins[c], HIGH); pinMode(colPins[c], INPUT);
    }
    return found;
  }
public:
  Keypad(char *m, byte *r, byte *c, byte nr, byte nc) { map = m; rows = nr; cols = nc; last = NO_KEY; since = 0; for (byte i = 0; i < nr; i++) rowPins[i] = r[i]; for (byte i = 0; i < nc; i++) colPins[i] = c[i]; }
  void setDebounceTime(unsigned int ms) { }
  void setHoldTime(unsigned int ms) { }
  char getKey() {
    if (millis() - since < 10) return NO_KEY;
    since = millis();
    char now = scan();
    if (now == last) return NO_KEY;
    last = now;
    return now;
  }
  char waitForKey() { char k = getKey(); while (k == NO_KEY) k = getKey(); return k; }
  bool isPressed(char k) { return scan() == k; }
};`,
  'Stepper.h': `
class Stepper {
  int number; int at; unsigned long pause; unsigned long last; byte pins[4]; byte count;
  void put(byte a, byte b, byte c, byte d) { digitalWrite(pins[0], a); digitalWrite(pins[1], b); if (count == 4) { digitalWrite(pins[2], c); digitalWrite(pins[3], d); } }
  void show(int k) {
    if (count == 2) { if (k == 0) put(0, 1, 0, 0); else if (k == 1) put(1, 1, 0, 0); else if (k == 2) put(1, 0, 0, 0); else put(0, 0, 0, 0); }
    else if (k == 0) put(1, 0, 1, 0); else if (k == 1) put(0, 1, 1, 0); else if (k == 2) put(0, 1, 0, 1); else put(1, 0, 0, 1);
  }
  void start(int n) { number = n; at = 0; last = 0; pause = 1000; for (byte i = 0; i < count; i++) pinMode(pins[i], OUTPUT); }
public:
  Stepper(int n, int a, int b) { pins[0] = a; pins[1] = b; count = 2; start(n); }
  Stepper(int n, int a, int b, int c, int d) { pins[0] = a; pins[1] = b; pins[2] = c; pins[3] = d; count = 4; start(n); }
  void setSpeed(long rpm) { pause = 60000000L / number / rpm; }
  void step(int n) {
    int left = abs(n);
    while (left > 0) {
      unsigned long now = micros();
      if (now - last < pause) continue;
      last = now;
      at = n > 0 ? (at + 1) % number : (at == 0 ? number : at) - 1;
      left--;
      show(at % 4);
    }
  }
  int version() { return 5; }
};`,
  'PCF8574.h': `
class PCF8574 {
  uint8_t address; uint8_t out;
public:
  PCF8574(uint8_t a = 0x20) { address = a; out = 255; }
  bool begin(uint8_t v = 255) { Wire.begin(); write8(v); return isConnected(); }
  bool isConnected() { Wire.beginTransmission(address); return Wire.endTransmission() == 0; }
  uint8_t read8() { return busRead(address, 1) ? busBuffer[0] : 0; }
  uint8_t read(uint8_t pin) { return (read8() >> pin) & 1; }
  uint8_t value() { return out; }
  void write8(uint8_t v) { out = v; Wire.beginTransmission(address); Wire.write(v); Wire.endTransmission(); }
  void write(uint8_t pin, uint8_t v) { write8(v ? out | (1 << pin) : out & ~(1 << pin)); }
  void toggle(uint8_t pin) { write8(out ^ (1 << pin)); }
};`,
  'Adafruit_MCP23X17.h': `
class Adafruit_MCP23X17 {
  uint8_t address;
  void change(uint8_t base, uint8_t pin, bool on) {
    uint8_t at = base + pin / 8; busReadAt(address, at, 1);
    busWrite(address, at, on ? busBuffer[0] | (1 << pin % 8) : busBuffer[0] & ~(1 << pin % 8));
  }
public:
  Adafruit_MCP23X17() { address = 0x20; }
  bool begin_I2C(uint8_t a = 0x20) { address = a; Wire.begin(); return busWrite(address, 0, 255) && busWrite(address, 1, 255); }
  void pinMode(uint8_t pin, uint8_t mode) { change(0x00, pin, mode != OUTPUT); change(0x0C, pin, mode == INPUT_PULLUP); }
  void digitalWrite(uint8_t pin, uint8_t v) { change(0x14, pin, v); }
  uint8_t digitalRead(uint8_t pin) { busReadAt(address, 0x12 + pin / 8, 1); return (busBuffer[0] >> pin % 8) & 1; }
  void writeGPIOAB(uint16_t v) { busWrite(address, 0x14, v & 255); busWrite(address, 0x15, v >> 8); }
  uint16_t readGPIOAB() { busReadAt(address, 0x12, 2); return busWordLow(0); }
};`,
  'Adafruit_MCP4725.h': `
class Adafruit_MCP4725 {
  uint8_t address;
public:
  Adafruit_MCP4725() { address = 0x62; }
  bool begin(uint8_t a) { address = a; Wire.begin(); Wire.beginTransmission(address); return Wire.endTransmission() == 0; }
  bool setVoltage(uint16_t v, bool keep, uint32_t speed = 100000) {
    Wire.beginTransmission(address); Wire.write(keep ? 0x60 : 0x40); Wire.write(v >> 4); Wire.write((v & 15) << 4);
    return Wire.endTransmission() == 0;
  }
};`,
  'Adafruit_MCP3008.h': `
class Adafruit_MCP3008 {
  uint8_t clk; uint8_t din; uint8_t dout; uint8_t cs;
  int transfer(uint8_t command) {
    digitalWrite(cs, LOW);
    for (int8_t i = 4; i >= 0; i--) { digitalWrite(din, (command >> i) & 1); digitalWrite(clk, HIGH); digitalWrite(clk, LOW); }
    digitalWrite(clk, HIGH); digitalWrite(clk, LOW);
    int v = 0;
    for (uint8_t i = 0; i < 10; i++) { digitalWrite(clk, HIGH); digitalWrite(clk, LOW); v = (v << 1) | digitalRead(dout); }
    digitalWrite(cs, HIGH);
    return v;
  }
public:
  bool begin(uint8_t s, uint8_t mosi, uint8_t miso, uint8_t c) {
    clk = s; din = mosi; dout = miso; cs = c;
    pinMode(cs, OUTPUT); digitalWrite(cs, HIGH); pinMode(clk, OUTPUT); digitalWrite(clk, LOW); pinMode(din, OUTPUT); pinMode(dout, INPUT);
    return true;
  }
  bool begin(uint8_t c = 10) { return begin(13, 11, 12, c); }
  int readADC(uint8_t channel) { return transfer(0x18 | channel); }
  int readADCDifference(uint8_t pair) { return transfer(0x10 | pair); }
};`,
  'max6675.h': `
class MAX6675 {
  int8_t sck; int8_t cs; int8_t so;
public:
  MAX6675(int8_t a, int8_t b, int8_t c) { sck = a; cs = b; so = c; pinMode(b, OUTPUT); pinMode(a, OUTPUT); pinMode(c, INPUT); digitalWrite(b, HIGH); }
  float readCelsius() {
    uint16_t v = 0;
    digitalWrite(cs, LOW); delayMicroseconds(10);
    for (uint8_t i = 0; i < 16; i++) { digitalWrite(sck, LOW); delayMicroseconds(10); v = (v << 1) | digitalRead(so); digitalWrite(sck, HIGH); delayMicroseconds(10); }
    digitalWrite(cs, HIGH);
    if (v & 4) return NAN;
    return (v >> 3) * 0.25;
  }
  float readFahrenheit() { return readCelsius() * 1.8 + 32; }
};`,
  'Adafruit_MAX31855.h': `
class Adafruit_MAX31855 {
  int8_t sck; int8_t cs; int8_t so;
  unsigned long transfer() {
    unsigned long v = 0;
    digitalWrite(sck, LOW); digitalWrite(cs, LOW); delayMicroseconds(10);
    for (uint8_t i = 0; i < 32; i++) { digitalWrite(sck, LOW); delayMicroseconds(10); v = (v << 1) | digitalRead(so); digitalWrite(sck, HIGH); delayMicroseconds(10); }
    digitalWrite(cs, HIGH);
    return v;
  }
public:
  Adafruit_MAX31855(int8_t a, int8_t b, int8_t c) { sck = a; cs = b; so = c; }
  bool begin() { pinMode(cs, OUTPUT); pinMode(sck, OUTPUT); pinMode(so, INPUT); digitalWrite(cs, HIGH); return true; }
  double readCelsius() { long v = transfer(); if (v & 7) return NAN; return (v >> 18) * 0.25; }
  double readInternal() { long v = transfer(); v = (v >> 4) & 0x0FFF; if (v & 0x0800) v -= 4096; return v * 0.0625; }
  double readFahrenheit() { return readCelsius() * 1.8 + 32; }
};`,
  'HX711.h': `
class HX711 {
  byte dout; byte sck; long zero; float scale;
public:
  HX711() { zero = 0; scale = 1; }
  void begin(byte d, byte s, byte gain = 128) { dout = d; sck = s; pinMode(s, OUTPUT); pinMode(d, INPUT_PULLUP); digitalWrite(s, LOW); }
  bool is_ready() { return digitalRead(dout) == LOW; }
  void wait_ready(unsigned long ms = 0) { while (!is_ready()) delay(ms); }
  bool wait_ready_timeout(unsigned long limit = 1000, unsigned long ms = 0) { unsigned long from = millis(); while (millis() - from < limit) { if (is_ready()) return true; delay(ms); } return false; }
  long read() {
    wait_ready(1);
    unsigned long v = 0;
    for (byte i = 0; i < 24; i++) { digitalWrite(sck, HIGH); delayMicroseconds(1); v = (v << 1) | digitalRead(dout); digitalWrite(sck, LOW); delayMicroseconds(1); }
    digitalWrite(sck, HIGH); delayMicroseconds(1); digitalWrite(sck, LOW);
    if (v & 0x800000UL) v |= 0xFF000000UL;
    return (long)v;
  }
  long read_average(byte n = 10) { long sum = 0; for (byte i = 0; i < n; i++) sum += read(); return sum / n; }
  double get_value(byte n = 1) { return read_average(n) - zero; }
  float get_units(byte n = 1) { return get_value(n) / scale; }
  void tare(byte n = 10) { zero = read_average(n); }
  void set_scale(float s = 1) { scale = s; }
  float get_scale() { return scale; }
  void set_offset(long o = 0) { zero = o; }
  long get_offset() { return zero; }
};`,
};
// macros of the libraries: name to text
export const DRIVER_MACROS = { makeKeymap: '(char*)' };
// libraries that bring another one along
const WITH = { 'DallasTemperature.h': 'OneWire.h' };
export const DRIVERS = Object.keys(TEXT);
// the header that has a type of this name
export const driverOf = type => DRIVERS.find(file => new RegExp(`(class|struct) ${type}\\b`).test(TEXT[file]));
// everything a sketch with these #include lines needs, once and in the right order
export const driverText = files => {
  const wanted = new Set([...files, ...files.map(file => WITH[file])]),
    text = DRIVERS.filter(file => wanted.has(file) && file !== 'Adafruit_Sensor.h').map(file => TEXT[file]);
  return DRIVERS.some(file => wanted.has(file)) ? [BUS, EVENT, ...text].join('\n') : '';
};
