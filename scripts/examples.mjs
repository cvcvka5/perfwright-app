// Writes the projects in examples/. Run: node scripts/examples.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeCatalog, withRoutes } from '../src/core/doc.mjs';
import { generate } from '../src/core/recipes.mjs';
import { route } from '../src/core/route.mjs';
import { withBoard } from '../src/core/smart.mjs';
import { exportPython } from '../src/core/pystarter.mjs';
const root = fileURLToPath(new URL('..', import.meta.url)),
  cat = makeCatalog(JSON.parse(fs.readFileSync(root + 'src/catalog/catalog.json', 'utf8')));
const make = (file, name, text) => {
  const { doc } = withBoard(text, cat) || generate(text, cat),
    d = withRoutes(doc, route(doc, cat).routes);
  if (/ESP32/.test(text)) d.sketch = exportPython(d, cat).text;
  fs.writeFileSync(`${root}examples/${file}.json`, JSON.stringify({ name, format: 1, ...d }, null, 1) + '\n');
};
make('555-blinker', '555 blinker', '555 blinker 2 Hz');
make('5-volt-supply', '5 V supply', '5 V regulator');
make('traffic-light', 'Traffic light', 'traffic light');
make('distance-sensor', 'Distance sensor', 'HC-SR04 with Arduino');
make('weather-pico', 'Weather sensor', 'BME280 with Pico');
make('weather-esp32-s3', 'ESP32-S3 weather sensor', 'BME280 with ESP32-S3');
make('blink-xiao-esp32-c3', 'XIAO ESP32-C3 blink', 'LED with XIAO ESP32-C3');
