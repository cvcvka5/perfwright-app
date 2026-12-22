# Examples

Open one with the import button, or `Ctrl`/`Cmd` + `K` and "Import".

| File | What | Good for |
|---|---|---|
| [`555-blinker.json`](555-blinker.json) | An LED that blinks twice a second, no programming | A first board |
| [`5-volt-supply.json`](5-volt-supply.json) | 5 V from a battery or adapter, with a 7805 | A block for other projects |
| [`traffic-light.json`](traffic-light.json) | Three LEDs on an Arduino Nano | A first Arduino board. Export the sketch too |
| [`distance-sensor.json`](distance-sensor.json) | HC-SR04 on an Arduino Nano | Modules |
| [`weather-pico.json`](weather-pico.json) | BME280 on a Raspberry Pi Pico | I2C at 3.3 V |

`node scripts/examples.mjs` writes them. A test makes sure they open and have no errors.
