# Architecture

Perfwright turns a list of parts and nets into something you can solder. The program is one HTML page with no server. The desktop apps show the same page in a native window.

## The document

Everything works on one plain object:

```js
{ board: { cols, rows }, parts: [{ ref, id, x, y, rot, value }], nets: [{ name, pins: ['U1.8'] }], routes: { traces, wires }, done: [] }
```

Positions are holes. `(0, 0)` is the top left corner seen from the component side. Nets say what should be connected, routes say where the copper is. The gap between the two is what the checks look for.

Core functions take a document and return a new one. Nothing edits it in place, which makes undo a list of documents.

## Where things are

| Path | What |
|---|---|
| `src/core/` | The logic. Plain JavaScript modules with no browser code, tested in Node |
| `src/ui/` | The page: markup, styles, events |
| `src/catalog/` | Part data |
| `firmware/` | Small test programs for the emulated Arduino |
| `sim/` | The circuit simulator, Rust compiled to WebAssembly |
| `src-tauri/` | The desktop window: menus and file dialogs |
| `scripts/` | Build, development server, catalogue generator, version bump |
| `test/` | One file per core module, plus `ui.test.py` in a real browser |

Inside `src/core/`:

| Module | What |
|---|---|
| `engine` | Document, geometry, router, DRC, ERC, LVS, placement, text recipes, exports, project validation |
| `strip` | Stripboard: copper strips, track cuts, its own router and placement |
| `smart` | Snapping, Auto wiring, one-click fixes |
| `sim` | Turns a document into the simulator's netlist |
| `board` | A Nano's pins, coupled to the simulator, with the servos, buzzers and sensors on them |
| `mcu` | Runs compiled `.hex` files on an emulated ATmega328P |
| `cparse`, `compile` | Read a sketch, find mistakes, and turn it into code for a small stack machine |
| `arduino` | That machine: pins, time, interrupts, stepping |
| `library` | The Arduino functions and libraries a sketch can call |
| `i2c` | Displays, clocks and sensors for the emulated Arduino |
| `bench` | Expected voltages, test plan, fault finder |
| `flow` | Which stage a project has reached |
| `explain` | What a part does in the circuit, in words |
| `photo` | Straightens a photo of the board, lists the places to look at |
| `kicad` | Netlist import |
| `parts` | Parts the user describes |
| `group` | Copying, moving and saving several parts |
| `sketch` | Arduino export |
| `art`, `schematic` | Drawings |
| `appstate` | Saved projects, command search |

Inside `src/ui/`, `index.html` holds the page and board editing, `modes.js` Build and Simulate, `lab.js` the panels in Smart, `connect.js` the progress bar, live voltages and meter readings, `code.js` the Arduino editor, `photo.js` the photo comparison, and `shell.js` projects, search and menus.

## How it is built

`scripts/build.mjs` joins the modules, fonts, icons, catalogue and simulator into `dist/index.html`. The files in `src/ui/` share one scope. Each core module is wrapped so that only its exports are visible.

`mcu` is the only module with a runtime dependency, [avr8js](https://github.com/wokwi/avr8js), and goes through esbuild. There is no framework. `render()` redraws the panel and the board from the document.

## The simulator

Modified nodal analysis with implicit Euler steps and Newton iteration. It reads a text netlist, one element per line. The letters are listed above `Sim::load` in `sim/src/lib.rs`. Digital parts read the voltages of the step before.

The fault finder is built on it: change the document to contain a fault, simulate, compare with the readings.

## Rules the code keeps

- `src/core/` never touches the page, the network or storage.
- The page makes no network requests.
- Project files and netlists are untrusted. They go through `parseProject`, `parseWithOwn` or `importKicad`, which keep known fields only and refuse the rest. Text is escaped again when it is shown.
- Copper laid by hand is never removed or moved by the router.
- Part data is not guessed. What is unknown is marked or left out.
- Old project files keep opening.
