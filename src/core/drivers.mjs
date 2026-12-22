// The sensor libraries sketches use, written in the sketch language on top of Wire. An #include brings its text in.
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
};
export const DRIVERS = Object.keys(TEXT);
// the header that has a type of this name
export const driverOf = type => DRIVERS.find(file => new RegExp(`(class|struct) ${type}\\b`).test(TEXT[file]));
// everything a sketch with these #include lines needs, once and in the right order
export const driverText = files =>
  files.some(file => TEXT[file])
    ? [
        BUS,
        EVENT,
        ...DRIVERS.filter(file => files.includes(file) && file !== 'Adafruit_Sensor.h').map(file => TEXT[file]),
      ].join('\n')
    : '';
