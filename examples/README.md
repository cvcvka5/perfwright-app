# Examples

Open one with the import button, or `Ctrl`/`Cmd` + `K` and "Import".

| File | What | Good for |
|---|---|---|
| [`555-blinker.json`](555-blinker.json) | An LED that blinks twice a second, no programming | A first board |
| [`5-volt-supply.json`](5-volt-supply.json) | 5 V from a battery or adapter, with a 7805 | A block for other projects |
| [`traffic-light.json`](traffic-light.json) | Three LEDs on an Arduino Nano | A first Arduino board. Export the sketch too |
| [`distance-sensor.json`](distance-sensor.json) | HC-SR04 on an Arduino Nano | Modules |
| [`weather-pico.json`](weather-pico.json) | BME280 on a Raspberry Pi Pico | I2C at 3.3 V |
| [`weather-esp32-s3.json`](weather-esp32-s3.json) | BME280 on an ESP32-S3-DevKitC-1, with its MicroPython program | Press Simulate and open the code |
| [`blink-xiao-esp32-c3.json`](blink-xiao-esp32-c3.json) | One LED on a Seeed XIAO ESP32-C3, with its program | The smallest ESP32 board |
| [`night-light.json`](night-light.json) | An LED that lights when it gets dark | Sensors without a board |
| [`motor-switch.json`](motor-switch.json) | A MOSFET that switches a motor, with its flyback diode | Driving loads |
| [`amplifier.json`](amplifier.json) | A non-inverting amplifier with a gain of 11 | Analog circuits |
| [`led-strings-12v.json`](led-strings-12v.json) | Six LEDs from 12 V, resistors worked out | Lighting |
| [`adjustable-supply.json`](adjustable-supply.json) | 9 V from an LM317 | A supply you can change |
| [`servo-pico.json`](servo-pico.json) | A hobby servo on a Raspberry Pi Pico, with its program | Motion |
| [`thermometer-pico.json`](thermometer-pico.json) | A DS18B20 on a Pico, with its program | 1-Wire |
| [`dht22-esp32.json`](dht22-esp32.json) | A DHT22 on an ESP32-DevKitC, with its program | Temperature and humidity |

`node scripts/examples.mjs` writes them. A test makes sure they open and have no errors.
