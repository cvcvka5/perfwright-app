# Perfwright

A perfboard layout studio in one HTML file. Place parts, wire them, let it route, check the result, then solder from the step list.

![Perfwright with the 555 blinker demo](docs/screenshot.png)

## Build mode

The Build tab walks through soldering one step at a time. The current joint or part is highlighted, the board flips to the solder side when the work is there, and progress is saved with the project. Arrow keys move between steps and `Enter` marks one done.

![Build mode showing a solder bridge on the mirrored solder side](docs/build-mode.png)

## Use it

Open `dist/index.html` in a desktop browser. It needs no server and makes no network requests. Work is saved in the browser as you go. Use Export > Project JSON to keep a copy in a file.

| Task | How |
|---|---|
| Find a command, part or project | `Ctrl`/`Cmd` + `K`. |
| Name or switch projects | Type the name at the top. The folder button (`Ctrl`/`Cmd` + `O`) lists every project. |
| See all shortcuts | `?` |
| Place a part | Pick it in the library, click the board. `R` rotates. |
| Move or copy a part | Select it, then arrow keys, or `Ctrl`/`Cmd` + `D`. |
| Build from a description | Type "555 blinker 2 Hz", "traffic light" or "HC-SR04 with Arduino" in the box at the top. |
| Start from a KiCad schematic | In KiCad: File > Export > Netlist. Import the `.net` file here. Anything it cannot match is listed. |
| Use a part that is not listed | Search for it, then Describe a part: pins, rows and size. It is saved in your library and inside project files. |
| Declare a connection | Select tool (`V`): click one pin, then another. |
| Lay a solder trace | `T`, then click hole after hole. `Esc` ends it. |
| Add a jumper wire | `J`, then click both ends. |
| Start the code | Export > Arduino sketch writes a program with your pin numbers that tests each LED, button, sensor and shift register. |
| Work on several parts | Drag a box around them or `Shift`-click. Then drag, arrow keys, copy, paste, or save them as a block under Yours. |
| Remove copper | `E`, then click a trace or jumper. |
| Autoroute | Route. Hand-laid copper stays where it is. |
| Clear routing | Removes autorouted copper first. Press again to remove hand wiring. |
| Act on one part | Right-click it: rotate, duplicate, pinout, remove. |

Zoom with `Ctrl`/`Cmd` + wheel or a pinch, and pan by dragging with the middle button.

Wiring two loose pins by hand also creates their net. A wire that joins two different nets is kept and reported as a short.

## At the bench

Build mode ends with a test plan. Before power: which rails must not beep to ground, and where a solder blob could join two nets. After power: what each net should read, worked out by the simulator.

If a reading is off, open Smart > Fault finder and type what your meter shows. It tries every bad joint, reversed diode, wrong resistor and solder bridge in the simulator, lists the ones that explain your readings, and says which net to measure next. It assumes one fault at a time.

## Checks

The Checks tab looks at the board rules (overlaps, parts off the board, unrouted nets) and at the circuit: missing resistors and capacitors, backwards parts, overloaded resistors, under-rated capacitors and more. Put a voltage rating in a capacitor's value, such as `100u 16V`, to have it checked. The tab starts with a one-line verdict, and Export > Check report saves the findings as text.

## Roadmap

What is planned next, ranked, is in [`docs/roadmap.xlsx`](docs/roadmap.xlsx).

## Simulate mode

The Simulate tab runs the circuit on the board with the Rust solver compiled to WebAssembly. Click a switch or button to operate it, turn pots, and pick a net to watch on the scope. Digital parts react one time step late and transistor models use generic values, so treat the numbers as a sanity check.

![Simulate mode running the 555 blinker](docs/simulate-mode.png)

## Drag, snap, done

Drag a part onto the board. With Auto on, it arrives with power, its resistor or capacitor, and copper already routed. If it does not fit, the board grows. Turn Auto off to wire by hand.

Check supply voltages before you solder: Auto assumes 5 V unless a part is marked 3.3 V.

![A dragged LED with its resistor and supply added](docs/auto-drop.png)

## Schematic and printing

The Schematic view draws the circuit from the nets: symbols with named connections, no routing to untangle. Export > Print sheet 1:1 writes an SVG of both sides at true size; print it at 100 % and lay it on the board.

![Schematic of the 555 blinker](docs/schematic.png)

## macOS app

The same interface in a native window, built with Tauri, with menus and file dialogs. Apple silicon, macOS 11 or later. CI builds the `.dmg` and attaches it to the run of the "macOS app" workflow.

The app is signed ad hoc, not notarized, so macOS blocks the first launch. Open System Settings, then Privacy & Security, and choose Open Anyway. To build it yourself:

```sh
npm ci && npm run app    # needs Rust; output in src-tauri/target/release/bundle
```

## Develop

Needs Node 20 or later, and Rust with the `wasm32-unknown-unknown` target for the simulator. The browser test also needs Python 3 and Playwright.

```sh
npm ci
npm run test:sim         # simulator tests (cargo)
npm test                 # engine tests
npm run build            # writes dist/index.html
pip install playwright && playwright install chromium
npm run test:ui          # browser test; set CHROME_PATH to use your own Chrome
```

| Path | Contents |
|---|---|
| `src/engine.mjs` | Board model, router, DRC, ERC, LVS, placement, guide, project file validation |
| `src/art.mjs` | Top-view drawing of every part |
| `src/smart.mjs` | Snapping and auto-completion |
| `src/bench.mjs` | Expected voltages, test plan and fault finder |
| `src/parts.mjs` | Parts you describe yourself |
| `src/kicad.mjs` | KiCad netlist import |
| `src/group.mjs` | Moving, copying and reusing groups of parts |
| `src/sketch.mjs` | Arduino sketch export |
| `src/lab.js` | Panels that open inside the Smart tab |
| `src/schematic.mjs` | Schematic and 1:1 print sheet |
| `src/ui.html` | Interface |
| `src/modes.js` | Build and Simulate modes |
| `src/shell.js`, `src/appstate.mjs` | Projects, command search, shortcuts, part menu |
| `src/sim.mjs` | Board to simulator netlist |
| `sim/` | Circuit simulator (Rust) |
| `src-tauri/` | Desktop shell: menus, file dialogs |
| `src/catalog.txt` | Hand-written parts; edit, then `npm run catalog` |
| `src/imported-catalog.json` | Parts taken from Perfboard Studio |
| `src/catalog.json` | Generated, do not edit |

`build.mjs` joins these into one file. `engine.mjs` has no browser dependencies, so it can be tested and reused in Node.

## Limits

- Part pins and sizes were checked by script rules and against Perfboard Studio's catalogue, **not against datasheets**. The Part tab shows each part's check level. Verify anything you are about to solder.
- Some imported footprints are approximate and marked so. Pin order varies by seller on some modules.
- Pin numbers follow position on the package, which can differ from the maker's numbering.
- Power budget figures are typical values per category, not datasheet maxima.
- Hand traces are horizontal and vertical only; jumpers can go at any angle.
- Built for desktop. Narrow windows work, touch is untested. Tested in Chrome only.

## Licence

Apache-2.0. See `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md`.
