# Architecture

Perfwright turns a list of parts and nets into something you can solder. The program is one HTML page with no server. The desktop apps show the same page in a native window.

## The principle: one job, one place

Every file does one job, and says which in its first line. Every rule, value and feature is written down in one place. If you have to change the same thing twice, something is wrong with the structure, not with you.

`test/architecture.test.mjs` checks what a program can check: each file states its job, no modules import each other in a circle, the core knows nothing about the page, and shared rules such as "what counts as ground" exist once.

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
| `src/ui/` | The page: markup, styles, and the code in `app/` |
| `src/node/`, `bin/` | The command line and the MCP server, which read and write files around the core |
| `src/catalog/` | Part data |
| `firmware/` | Small test programs for the emulated Arduino |
| `sim/` | The circuit simulator, Rust compiled to WebAssembly |
| `src-tauri/` | The desktop window: menus and file dialogs |
| `scripts/` | Build, development server, catalogue generator, version bump |
| `test/` | One file per topic, plus `ui.test.py` in a real browser |

## The core, `src/core/`

`index` lists what the page may use. Everything else is internal to the core. The lists are written by `npm run docs` from the first line of each file.

<!-- core files -->
**Basics**

| File | Its job |
|---|---|
| `util` | Small helpers without any knowledge of boards or parts |
| `names` | What names and values mean: supply and ground nets, resistor and capacitor values |
| `doc` | The document: a catalogue, an empty board, and editing parts and nets |
| `mounts` | Mounting holes: where screws go, the room their heads need, and moving them along when the board changes size |
| `notes` | Notes written on the board, and name tags moved by hand |
| `pinout` | The same module comes with its pins in different orders |
| `measured` | The size a part really has on your desk: your own measurements take the place of the catalogue's |
| `dims` | What a project can change about the board itself, in mm |
| `breadboard` | The solderless breadboard: which holes there are, which the board joins, their names, and what goes wrong on it |
| `copper` | Copper on the board: which holes it joins, and laying or removing it by hand |
| `wirepath` | The way each jumper lies on the board: straight if nothing is in the way, else round other pins and parts |
| `probe` | What the scope can be pointed at: a net, a single pin, or a part (the volts across it and the current through it) |
| `cause` | Where a finding comes from, as places on the board: pins, holes and the copper that does the harm |
| `layout` | How good a placement is: wire length, overlaps and parts off the board |
| `project` | Reads project files |
| `appstate` | Saved projects and command search |
| `backup` | One file with everything a browser holds, and putting it back without overwriting anything |
| `search` | Finding a part by what people type: its name, an everyday word, a value such as 220 ohm, or a near miss |

**Design**

| File | Its job |
|---|---|
| `smart` | Snapping and auto-completion: drop a part and it arrives placed, powered and supported |
| `intent` | Reads which parts a sentence asks for, and adds them to the design that is already there |
| `multidemo` | Examples with two boards that talk to each other, each with its own program |
| `hookup` | How parts are usually connected to a board |
| `recipes` | Turns a sentence such as "555 blinker 2 Hz" into a circuit |
| `demos` | The circuits in the gallery |
| `place` | Automatic placement, and the smallest stock board a circuit fits on |
| `optimise` | Makes a layout smaller: moves, turns and swaps parts so that less wire and fewer jumpers are needed |
| `route` | The router: joins every net with solder bridges and jumpers |
| `strip` | Stripboard: every row is one copper strip from left to right, broken where a track is cut |
| `breadlayout` | Places parts on a breadboard and joins their nets with jumper wires |
| `breadmove` | Moves a circuit between a breadboard and a board for soldering |
| `parts` | Parts the user describes: pins, row spacing and body size |
| `group` | Working on several parts at once: move, copy, and keep a group as a reusable block |
| `leads` | Parts mounted on the case: moving them off the board and back, and finding and moving the pads of their leads |
| `enclosure` | The case: stock boxes, where the parts and the board sit in it, what collides, and the drill template |
| `arrange` | Puts imported parts on a board that only has nets so far: starts small and grows until everything is placed and routed |
| `kicad` | Reads a KiCad netlist (Schematic Editor: File > Export > Netlist) and lays it out on perfboard |
| `kicadsch` | Reads a KiCad schematic (.kicad_sch, KiCad 6 and newer) and works out which pins are connected |
| `wokwi` | Reads a Wokwi project (diagram.json, with its sketch) and lays it out on perfboard |
| `zip` | Reads and writes zip archives of text files |

**Judge**

| File | Its job |
|---|---|
| `checks` | The checks: board rules (drc), electrical rules (erc), and copper against nets (lvs) |
| `decoupling` | The decoupling rule: each chip with a supply pin wants a capacitor on that net close by |
| `limits` | What the pins of a board must not get or give: too many volts, or a load that draws too much |
| `review` | Estimates about a finished design: supply load, risky controller pins, and a score |
| `explain` | Says in plain words what a part does in this circuit |
| `flow` | Where a project stands: what is finished, what is wrong, and what to do next |
| `ignore` | Findings the person has chosen not to hear about again |
| `changes` | One line on what is different between two states of a board: what an undo step did |

**Build and test**

| File | Its job |
|---|---|
| `guide` | The soldering order: low parts first, then bridges and wires |
| `breadguide` | The build steps for a breadboard: push in the parts, plug in the jumpers, check |
| `soldering` | What to watch when a part is soldered: which leg goes in which hole, how the part is marked, and what heat does to it |
| `cutlist` | The wires to cut before soldering: length, colour and label of each, and a sheet to lay them on |
| `measure` | Reads a curve like a meter with a frequency range: mean, lowest, highest, period and duty |
| `bench` | At the bench: what each net should read, and which fault explains readings that differ |
| `tolerance` | What real parts do to a circuit: resistors, capacitors and supplies are never exactly their printed value |
| `photo` | Straightens a photo of the soldered board so it can be laid over the plan, and lists the places worth a close look |

**Show and export**

| File | Its job |
|---|---|
| `art` | Part illustrations: one top-down drawing per part, used by the board, the library tiles, the preview and the ghost |
| `draw` | Draws the board as SVG |
| `scene` | The board in three dimensions: solids in millimetres for the board, every part, the solder and the jumpers |
| `camera` | The camera of the 3D view: it circles a point of the board |
| `gltf` | Writes a 3D scene as a binary glTF 2.0 file (.glb): one node for each part, in metres |
| `step` | The assembled board as a STEP file, for drawing a case around it in CAD |
| `datasheet` | The project as a datasheet: A4 pages as SVG drawn in millimetres, light so that printing costs little ink |
| `pdfwrite` | A PDF of A4 pages for the datasheet export |
| `update` | Which releases are newer than the running app, and their notes as safe HTML |
| `footprint` | The footprint of one part as a sheet to print at true size: lay the module on it and see whether it fits |
| `report` | The issue a user can file about a wrong pinout: a link that opens the form already filled in |
| `schematic` | The schematic as a picture: every part as a symbol, every connection as a named stub or a drawn wire |
| `sheet` | The schematic as it is edited: where the symbols are, and drawing or deleting wires and labels |
| `sheetwires` | Finds the way of each wire on the schematic: straight pieces on a grid, round symbols and apart from other nets |
| `bom` | The parts a board needs, with equal ones on one line |
| `stock` | The parts drawer: what the user owns, compared with what a board needs |
| `exports` | Text exports: netlist, SPICE, parts list, jumper list and check report |
| `pcb` | The board as a printed circuit: a fresh two-layer routing of the nets, written for KiCad or as Gerber files |
| `guidebook` | The build guide as a page to print: parts, wires, both sides of the board, and every step with a picture |
| `roles` | Works out what is wired to each pin of a board, for the programs that are written from the wiring |
| `sketch` | Writes an Arduino sketch with this board's pin numbers and a small test for what is wired to them |
| `pystarter` | Writes a Python program with this board's pin numbers and a small test for what is wired to them |
| `share` | Puts a project into a link and reads it back |

**Simulate**

| File | Its job |
|---|---|
| `sim` | Turns a document into the line format read by the Rust simulator in sim/ |
| `chips` | Logic chips for the simulator: which functions each one consists of, and on which pins |
| `boards` | The boards that run code in the simulator: their pins, levels and language |
| `sources` | The extra files of a board's program: their names, and line numbers that also say which file they are in |
| `together` | Several boards on one circuit and one clock |
| `builtup` | Chips without code that are built up from the simulator's gates, switches and amplifiers |
| `board` | A board wired into the circuit simulator |
| `runner` | What every kind of code on a board needs, whatever its language: pins, signals that run by themselves, waiting, and stopping at a line |
| `mcu` | Runs a compiled Arduino sketch on an emulated ATmega328P (Arduino Nano, 16 MHz) wired into the circuit simulator |
| `arduino` | Runs what compile.mjs made of a sketch, on the simulated board, one statement at a time if wanted |
| `compile` | Turns an Arduino sketch into code for the machine in arduino.mjs |
| `cparse` | Reads the part of C++ that Arduino sketches use: tokens, #define, and a syntax tree for compile.mjs |
| `library` | The Arduino functions and libraries a sketch can use in the simulator |
| `drivers` | The sensor libraries sketches use, written in the sketch language |
| `font` | The letters small displays write with |
| `gfx` | Drawing the way Adafruit_GFX does it: into a memory of dots, or straight onto a colour display |
| `i2c` | I2C for the emulated Arduino: the bus, displays and clocks |
| `sensors` | I2C sensors for the emulated Arduino, down to their registers, so code for the real chip reads them |
| `expanders` | I2C chips with pins of their own on the board: port expanders, EEPROMs and converters, down to their registers |
| `converters` | Converters and memory that trade bits with the Arduino: MCP3008, MAX6675, MAX31855, HX711, 25LC256 and ADC0804 |
| `listeners` | Finds the model of a part that follows the levels on its pins: displays and converters |
| `onewire` | Sensors that share one signal wire with the Arduino: DHT11, DHT22 and DS18B20 |
| `lcd` | The HD44780 controller of character displays: takes bytes, keeps the letters |
| `screens` | Displays that listen to plain signal pins of the Arduino |
| `stepdrivers` | Stepper motor drivers with a STEP and a DIR pin: A4988 and DRV8825 |
| `tft` | The controllers of colour displays on SPI: ST7735, ST7789 and ILI9341 |
| `modules` | Sensor modules and relays without a chip that needs code: what their pins do, for the simulator |
| `signals` | What the pins of a running board say: every change of a line, and the I2C, SPI and serial traffic on them as bytes |
| `regulators` | Voltage regulators: how much input they need, how much current they give and how warm they get |
| `plot` | Finds the numbers in serial output, so they can be drawn as curves |
| `serial` | Talks to a real board over a serial port: what it prints, and the MicroPython raw REPL to run and save programs |
| `compare` | Compares the serial output of the simulator with that of the real board, line by line and number by number |

**Python**

| File | Its job |
|---|---|
| `pyparse` | Reads Python: text to tokens, and tokens to a tree of what the program says |
| `pycompile` | Turns the tree of a Python program into functions that run it |
| `pyvalues` | The values of a Python program: numbers, text, lists, classes, and what the operators do with them |
| `pytext` | Writes Python values as text: str, repr, format and the % operator |
| `pyrun` | What a running Python program does with its values: calls, attributes, loops and operators, also on classes of its own |
| `pybuiltins` | The functions and types every Python program has: print, len, range, the methods of str, list, dict and the like |
| `pymodules` | The modules of Python that have nothing to do with the board: math, random, time, json, struct, collections and so on |
| `pyfiles` | The files of the board, kept in memory: open, os, and the streams sys.stdin and sys.stdout |
| `pyregex` | The module re: patterns for text, in the way Python writes them |
| `machine` | The modules of MicroPython that reach the pins: machine, framebuf, and the inner parts of neopixel, dht and onewire |
| `pylibraries` | Libraries for Python programs, written in Python: displays, sensors and strips for MicroPython, gpiozero and the like for a Raspberry Pi |
| `pyzero` | The beginners' libraries gpiozero, for a Raspberry Pi, and picozero, for a Pico, written in Python for the simulator |
| `pysensors` | Libraries for sensors, clocks and port expanders, written in Python: the ones people copy to a Pico, and those for a Raspberry Pi |
| `pystandard` | Standard modules of Python, written in Python for the simulator: asyncio and threading, datetime, itertools, logging and so on |
| `python` | Runs a Python program on the simulated board: MicroPython on a Pico, ordinary Python on the larger Raspberry Pi models |
| `complete` | What the code editor offers while typing: names, pins of this board and short help, taken from the simulator itself |
| `codehelp` | Short help for the functions and classes that beginners' programs use most, for the code editor |
<!-- end -->

## The page, `src/ui/`

`index.html` is the markup, `app.css` the styles. The code is in `app/`:

<!-- page files -->
| File | Its job |
|---|---|
| `state` | What the page works with: the open document, its history, and which panel, tool and part are active |
| `look` | How the page looks: a light or dark theme and the size of its text, kept for this browser |
| `settings` | Every setting in one list: what it is called, where it is kept, and the page that changes it |
| `workbench` | The frame round the board: the icon bar, side bars that hide and resize, and a mode with only the board |
| `panels` | The panel on the right: its tabs, and handing clicks and keys to the panel that is open |
| `tools` | The Tools tab: a list of tools, and the panel of the tool that is open |
| `parts-list` | The list of parts on the left: groups, search and the preview under the pointer |
| `pinout` | Pictures of the pins of a part |
| `board` | The board in the middle: drawing, zoom, and what the pointer does on it |
| `notes` | Writing on the board with the Note tool: add, edit and drag notes, and drag name tags out of the way |
| `quick-edit` | Quick help on the board itself: double-click a part to type its value, and a hint by the pointer while wiring |
| `small-screen` | On a phone or a small tablet: one panel at a time under the board, and fingers on the board |
| `editing` | Commands that change the board: copy, move, undo, route, clear, and dropping parts |
| `sheet-editor` | The schematic view: moving symbols, drawing wires and labels, and keeping both views on the same thing |
| `demos` | Demo boards, the gallery, and building a circuit from a sentence |
| `exports` | Everything that leaves the app as a file |
| `files` | The project's file on disk: Ctrl S writes back to it, as in any desktop program |
| `update` | Desktop app only: says when a newer release is out, with what changed |
| `pdf` | The datasheet export: asks what to call the project, draws the pages and saves them as one PDF |
| `modes` | Design, Code, Simulate, Build: what the whole window is for |
| `busy` | The one progress bar for work that takes a while, with a Stop button |
| `sheet-phone` | The schematic on a phone: one part at a time with a small map, the whole sheet, or the pins as text |
| `print` | Printing at true size: a sheet goes into a part of the page that only the printer sees |
| `view3d` | The 3D view: the board drawn with WebGL, turned by mouse, fingers or keys, and saved as a picture or a .glb |
| `checks-panel` | The Checks panel: can this be soldered, and what is wrong |
| `part-panel` | The Part panel: what the chosen part is, what it does in this circuit, and its pins |
| `case-parts` | Parts on the case, on the page: moving one off the board and back, its leads, and dragging their pads |
| `nets-panel` | The Nets panel: rename nets and take pins off them |
| `smart-tools` | The Smart tools that work at once: placement, routing and estimates |
| `optimise-panel` | The Smart tool that searches for a smaller layout: runs it, shows what it found, and applies it |
| `render` | Draws the whole page from the document |
| `view` | Which side of the board is shown, and drawing on top of it |
| `speech` | Reads build steps aloud, for when both hands and both eyes are on the board |
| `build` | Build: the soldering and test steps, one at a time |
| `live-parts` | What a part is doing, drawn on the part itself while the circuit runs |
| `simulate` | Simulate: runs the circuit, draws what lights, moves and sounds, and feeds the scope |
| `meter` | What a good board reads on each net, and what the user has measured |
| `fault-finder` | The fault finder: names the fault that explains the readings |
| `real-parts` | Test with real parts: how far each net can drift when values are off by their tolerance |
| `own-parts` | Parts the user describes |
| `my-pins` | Your module has its pins in another order than the catalogue: say so once, and boards follow |
| `trust` | What a part's numbers can be trusted for: the datasheet mark, your own measurements, the footprint sheet and reports |
| `board-settings` | Settings: the dimensions of the board and of the parts on it, to fit what is on the desk |
| `blocks` | Several parts at once, and groups kept as reusable blocks |
| `progress` | The progress bar above the board |
| `trace` | Pointing at a pin or a net name lights up everything on that net |
| `live-voltages` | Copper coloured by voltage, and the label at the probed pin |
| `chart` | Draws curves with a scale, for the scope and for numbers from the serial port |
| `scope` | The scope of the simulator: up to four nets, pins or parts over time, with their readings |
| `signals` | The pins over time while code runs: one line each, with the bytes of I2C, SPI and serial written under them |
| `displays` | Pictures of the displays while the circuit runs: on the board, and larger in the panel |
| `sim-inputs` | The inputs of the simulator: every switch, button, key, knob and measured value of the circuit in one table |
| `languages` | What the code editor needs to know about each language a board can run |
| `code-complete` | Offers names, pins and short help while you type in the code editor |
| `code-files` | The files of the program that is shown: the tabs above the editor, and adding, renaming and deleting |
| `code-find` | Find and replace in the code editor |
| `code-history` | Undo and redo in the code editor, one history for each file |
| `code-editor` | The code editor under the board in Simulate |
| `live-bench` | Live bench (experimental): a real board on a USB serial port, next to the simulated one |
| `photo` | Compares the soldered board with the plan |
| `wires` | The wire cut sheet: every jumper with its length and colour, to cut before soldering |
| `case-tool` | The case and drill template tool: choose a box, place the parts and the board in it, and export the holes |
| `drawer` | The parts drawer: what you have at home, and what this board still needs |
| `projects` | Saved projects, opening files, and the projects dialog |
| `versions` | Version history: name the board as it is now, and go back to it later |
| `imports` | Everything that comes into the app as a file: projects, KiCad netlists and schematics, and Wokwi projects |
| `commands` | Command search (Ctrl+K): every action by name |
| `keyboard` | Every keyboard shortcut, and the list that explains them |
| `part-menu` | The menu on a right click: on a part, the board, a part in the library, a panel tab, or anywhere else |
| `measure` | The ruler: two clicks on the board give the distance between two holes |
| `tour` | The first-run tour: four cards over the board that point at where to add parts, wire, check and build |
| `share` | Share a board as a link, and look at a board someone sent as one |
| `offline` | The hosted copy stays in the browser, so it opens without a network and can be installed |
| `start` | Opens the last board and draws the page for the first time |
<!-- end -->

A panel, a tool on the Tools tab and an export are each described in one object, next to their code. The tabs, the menus, the command search and the clicks all read that description:

```js
addTool('score', {
  group: 'Check',
  title: 'Design score',
  text: '0 to 100 with reasons',
  icon: 'gauge',
  colour: '#ffa94d',
  run() { ... },
});
```

## How it is built

`scripts/web.mjs` then writes `dist/web` for a web server, with a manifest and a service worker.

`scripts/build.mjs` bundles the core with esbuild, joins the files of the page in the order of `app/order.mjs`, and puts fonts, icons, catalogue and simulator into `dist/index.html`. The files of the page share one scope. The core has one runtime dependency, [avr8js](https://github.com/wokwi/avr8js). There is no framework: `render()` redraws the page from the document.

## The simulator

Modified nodal analysis with implicit Euler steps and Newton iteration. It reads a text netlist, one element per line. The letters are listed above `Sim::load` in `sim/src/lib.rs`. Digital parts read the voltages of the step before.

The fault finder is built on it: change the document to contain a fault, simulate, compare with the readings.

## Rules the code keeps

- `src/core/` never touches the page, the network or storage.
- The page makes no network requests. The hosted copy in `dist/web` only fetches its own files, through `src/ui/sw.js`.
- Project files and netlists are untrusted. They go through `parseProject`, `parseWithOwn` or `importKicad`, which keep known fields only and refuse the rest. Text is escaped again when it is shown.
- Copper laid by hand is never removed or moved by the router.
- Part data is not guessed. What is unknown is marked or left out.
- Old project files keep opening.
