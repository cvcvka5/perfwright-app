<div align="center">

<img src="assets/icon.svg" width="88" alt="">

# Perfwright

[![CI](https://github.com/cvcvka5/perfwright-app/actions/workflows/ci.yml/badge.svg)](https://github.com/cvcvka5/perfwright-app/actions/workflows/ci.yml)
[![Desktop](https://github.com/cvcvka5/perfwright-app/actions/workflows/desktop.yml/badge.svg)](https://github.com/cvcvka5/perfwright-app/actions/workflows/desktop.yml)
[![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)

[**Open the web app**](https://cvcvka5.github.io/perfwright-app/) · [Features](#features) · [Install](#install) · [First board](docs/getting-started.md) · [User guide](docs/user-guide.md) · [Contribute](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

![A sentence becomes a wired board, and the Arduino sketch blinks its LEDs](docs/images/demo.gif)

**Type what you want to build. Get a wired board, watch it run, then solder it one joint at a time.**

`539 parts` &nbsp;·&nbsp; `breadboard, perfboard and stripboard` &nbsp;·&nbsp; `Arduino and Python in the simulator` &nbsp;·&nbsp; `works offline` &nbsp;·&nbsp; `no account`

</div>

## New in 2.1

- **Notes on the board.** Press `N` to write a label, and drag part name tags out of the way. Both show up in prints and the build guide.
- **Print.** `Ctrl P` prints both sides of the board at true size.
- **Version history.** Keep the board under a name before a risky change, and restore it later.
- **Backup.** One file holds your projects, parts, blocks and drawer. Restoring only adds.
- **Light theme and larger text.** Dark is still the default.

| Light theme with notes | Version history |
|---|---|
| ![The light theme with two notes written on the board](docs/images/light-notes.png) | ![Two named versions of a board, ready to restore](docs/images/versions.png) |

## Added in 2.0

| Off the board | 3D view |
|---|---|
| ![A switch, a pot and a jack joined to the board by coloured wires](docs/images/off-board.png) | ![The blinker board in 3D](docs/images/view3d.png) |
| Drag any part below the board and it is wired instead of soldered. Leads show their colour and length, and a case tool prints a 1:1 drill template | Both sides, parts at their real heights, export as `.glb` |

| Breadboard first | Then tidy it up |
|---|---|
| ![The blinker on a solderless breadboard](docs/images/breadboard.png) | **Optimise layout** moves, turns and swaps parts for less wire and fewer jumpers. It shows the numbers before and after and undoes in one step |

| Your board, your numbers | Real part sizes |
|---|---|
| ![Board settings: hole spacing, edge, thickness and part sizes](docs/images/board-settings.png) | 411 of 539 parts have a body size taken from a maker's drawing or product page. The other 128 are marked unverified. Overlaps are checked against these sizes |

- **Schematic.** Edit it: move symbols, draw wires, label pins. Board and schematic share the same nets.
- **KiCad schematics** open directly, no netlist export.
- **Share a link** that holds the whole project.
- **Live bench** (experimental, not yet tried on a real board): talk to a Pico or Arduino over USB and compare its output with the simulator.
- **Part checks.** Datasheet links, a 1:1 footprint sheet and **Measure mine** for modules that differ.

## Features

| | |
|---|---|
| **Parts** | 539 built in, and 436 of them work in the simulator, connectors included. Describe your own, or set the pin order printed on your module |
| **Layout** | Breadboard, perfboard and stripboard, parts wired off the board, hole numbers, mounting holes, your own hole spacing and thickness, standing resistors and diodes, multi-part editing, reusable blocks, parts that Auto-place leaves where you put them |
| **Auto** | A dropped part finds a free spot and gets supply, ground, resistor, capacitor or pull-ups |
| **Wiring** | Solder traces and jumpers by hand, autorouting in four styles, editable schematic |
| **From a sentence** | `555 blinker 2 Hz`, `divider 9 to 3.3`, `BME280 with Pico`. Fixed recipes, no language model |
| **Checks** | Board rules, electrical faults, and copper that does not match the nets |
| **Simulate** | Voltages on the copper, a four-channel scope, a timeline of the pins and buses |
| **Code** | Arduino on a Nano, MicroPython on a Pico, Python on a Raspberry Pi, with breakpoints and variables. Compiled `.hex` files run too |
| **Build** | Step-by-step soldering, read aloud, foot pedal, printed guide, 1:1 wire cut sheet |
| **At the bench** | Fault finder, real part tolerances, parts drawer, photo overlay |
| **In and out** | KiCad netlists and schematics (and updates to them) and Wokwi projects in. SPICE, BOM, shopping list, SVG, PNG and programs out |
| **Runs on** | Windows, Linux, macOS, any modern browser and phone screens. Offline, no account |

## Lay it out

![A 555 blinker, placed, routed and checked](docs/images/screenshot.png)

Drop a part and it arrives with its power, resistor or capacitor and copper, or lay every trace by hand. The checks catch backwards parts, missing resistors, shorts and more, and tell you whether the board is ready to solder.

## Run it before you solder

![Simulating the blinker, with copper coloured by voltage and a scope trace](docs/images/simulate-mode.png)

LEDs light, buttons press, the copper takes the colour of its voltage, and a scope follows up to four nets.

## Write the code next to the board

Arduino sketches on a Nano, MicroPython on a Pico, Python with gpiozero on a Raspberry Pi.

![An Arduino sketch running against the board it drives](docs/images/arduino.png)

| MicroPython on a Pico | Every pin over time |
|---|---|
| ![The wired pins offered while typing MicroPython](docs/images/python.png) | ![A timeline of the pins with the I2C bytes on them](docs/images/signals.png) |

Stop at a line, watch variables, probe pins. The editor says when code and wiring disagree. Compiled `.hex` files run too.

| Displays answer | Sensors answer |
|---|---|
| ![A character LCD showing Hello](docs/images/display.png) | ![A BME280 read over I2C, with sliders for what it sees](docs/images/sensor.png) |

Keypads, encoders, motors, light strips and port expanders work as well, with the libraries you know.

## Solder it step by step

![Build mode on the mirrored solder side, with the current joint marked](docs/images/build-mode.png)

One joint at a time, flipped to the solder side when the work is there, read aloud if you like. Or print every step with its picture, plus a 1:1 sheet to cut the wires on.

## One schematic, several boards

| Stripboard | Schematic |
|---|---|
| ![The blinker on stripboard, with its track cuts](docs/images/stripboard.png) | ![The schematic drawn from the same nets](docs/images/schematic.png) |

## And when it does not work

- **Fault finder.** Type what your meter reads; it names the joints, reversed parts or bridges that would explain it.
- **Photo overlay.** Lay a photo of your board over the plan.
- **Your parts.** Set the pin order printed on your module, and see what your parts drawer is missing.
- **In and out.** Imports KiCad netlists, schematics and Wokwi projects. Exports SPICE, BOM, shopping list, SVG, PNG, a print sheet and an Arduino sketch.

## Install

Get the newest version from [Releases](https://github.com/cvcvka5/perfwright-app/releases/latest).

| System | File |
|---|---|
| Windows 10 or 11 | `Perfwright_…_x64-setup.exe` |
| Ubuntu 22.04+, Debian 12+, Mint | `Perfwright_…_amd64.deb` |
| Fedora, openSUSE | `Perfwright-…x86_64.rpm` |
| Other Linux | `Perfwright_…_amd64.AppImage` |
| macOS 11+, Apple silicon | `Perfwright_…_aarch64.dmg` |
| Any system | `perfwright-….html`, opened in a browser |

Or use it without installing: [cvcvka5.github.io/perfwright-app](https://cvcvka5.github.io/perfwright-app/) works offline after the first visit.

The installers are not signed with a paid certificate yet, so Windows and macOS warn you on first start. [Installing](docs/install.md) shows how to get past that and how to check a download.

## Try it in a minute

1. Type `555 blinker 2 Hz` in the box at the top right and press **Build**.
2. Open **Simulate** and watch the LED blink.
3. Open **Build** and follow the soldering steps.

[Getting started](docs/getting-started.md) goes through a first board. More projects are in [`examples/`](examples).

## Before you solder

Part data is **not taken from datasheets**. 138 chips, transistors, diodes and regulators were compared pin by pin with the KiCad library, the rest passed script rules or come from an existing catalogue. Each part shows how well it was checked. 128 body sizes are unverified, so measure those before you build around them. Compare the pinout with the datasheet of the part in your hand. The simulator uses generic models, so treat its numbers as a sanity check. Perfwright is for low-voltage projects, not for mains wiring.

## Contribute

A wrong pinout, a missing part, an unclear sentence: all of it helps, and many fixes need no programming. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, which is three commands, and [the architecture page](docs/architecture.md) shows where things are.

```sh
git clone https://github.com/cvcvka5/perfwright-app.git
cd perfwright-app && npm ci
npm run dev        # http://localhost:5173, reloads when you save
```

Plans are in the [roadmap](docs/roadmap.md). Report security problems [privately](SECURITY.md).

## Licence

[Apache-2.0](LICENSE). Some part data comes from [Perfboard Studio](https://github.com/medinstech/perfboard-studio), also Apache-2.0. See [NOTICE](NOTICE) and [third-party notices](THIRD_PARTY_NOTICES.md).
