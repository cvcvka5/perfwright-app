<div align="center">

<img src="assets/icon.svg" width="96" alt="">

# Perfwright

**Type what you want to build. Get a wired board, watch it run, then solder it one joint at a time.**

[![Open in your browser](https://img.shields.io/badge/Open_in_your_browser-e3b341?style=for-the-badge)](https://cvcvka5.github.io/perfwright-app/)
[![Download](https://img.shields.io/badge/Download-Windows_·_macOS_·_Linux-2d3748?style=for-the-badge)](https://github.com/cvcvka5/perfwright-app/releases/latest)

[![Release](https://img.shields.io/github/v/release/cvcvka5/perfwright-app)](https://github.com/cvcvka5/perfwright-app/releases/latest)
[![CI](https://github.com/cvcvka5/perfwright-app/actions/workflows/ci.yml/badge.svg)](https://github.com/cvcvka5/perfwright-app/actions/workflows/ci.yml)
[![Downloads](https://img.shields.io/github/downloads/cvcvka5/perfwright-app/total)](https://github.com/cvcvka5/perfwright-app/releases)
[![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)

![A sentence becomes a wired board, and the Arduino sketch blinks its LEDs](docs/images/demo.gif)

<img src="docs/images/stats.svg" alt="552 parts, 506 simulated, 422 with a sourced body size, 3 board types">

[How it works](#how-it-works) · [By the numbers](#by-the-numbers) · [Install](#install) · [First board](docs/getting-started.md) · [User guide](docs/user-guide.md) · [Discussions](https://github.com/cvcvka5/perfwright-app/discussions)

</div>

Perfwright is for anyone who builds circuits on perfboard, stripboard or breadboard and wants to know it will work before the iron is hot. No account, works offline, and your projects are not uploaded anywhere.

## How it works

### 1. Place

Type `555 blinker 2 Hz`, or drag parts in. Turn **Auto** on and a dropped part arrives with its supply, resistor or capacitor.

![A 555 blinker, placed, routed and checked](docs/images/screenshot.png)

### 2. Wire

Autoroute in four styles or lay every trace by hand. Anything can hang off the board on wires.

| Off the board | Stripboard and breadboard |
|---|---|
| ![A switch, a pot and a jack joined to the board by coloured wires](docs/images/off-board.png) | ![The blinker on a solderless breadboard](docs/images/breadboard.png) |

### 3. Check and simulate

LEDs light, buttons press, the copper takes the colour of its voltage and a scope follows four nets. The checks catch backwards parts, missing resistors and shorts, and `F8` takes you from one finding to the next.

![Simulating the blinker, with copper coloured by voltage and a scope trace](docs/images/simulate-mode.png)

### 4. Code it

Arduino on a Nano, Uno, ATmega328P or ATtiny85, MicroPython on a Pico or an ESP32 board, Python on a Raspberry Pi, with breakpoints and variables.

| Sketch beside the board | Every pin over time |
|---|---|
| ![An Arduino sketch running against the board it drives](docs/images/arduino.png) | ![A timeline of the pins with the I2C bytes on them](docs/images/signals.png) |

### 5. Solder

One joint at a time, flipped to the solder side when the work is there, read aloud if you like. Press `N` to jump to the next step still to do. Or print every step.

![Build mode on the mirrored solder side, with the current joint marked](docs/images/build-mode.png)

### Arrange it your way

Right-click the board, a part, a panel tab or any bar. Hide what you don't use, move the parts library to the other side, and reset when you like.

| On a part | On the window |
|---|---|
| ![The right-click menu of a resistor: rotate, duplicate, keep in place, wire off board, remove](docs/images/part-menu.png) | ![The layout menu with a tick beside each bar that is shown](docs/images/layout-menu.png) |

<details>
<summary><b>More screenshots</b>: 3D view, schematic, board settings, light theme, version history</summary>

| 3D view | Schematic |
|---|---|
| ![The blinker board in 3D](docs/images/view3d.png) | ![The schematic drawn from the same nets](docs/images/schematic.png) |
| ![Board settings: hole spacing, edge, thickness and part sizes](docs/images/board-settings.png) | ![The light theme with two notes written on the board](docs/images/light-notes.png) |
| ![Two named versions of a board, ready to restore](docs/images/versions.png) | ![A BME280 read over I2C, with sliders for what it sees](docs/images/sensor.png) |

</details>

## By the numbers

<img src="docs/images/parts-by-kind.svg" alt="Bar chart of the built-in parts by kind">

<img src="docs/images/parts-checked.svg" alt="Bar chart of how the parts were checked">

**Optimise layout**, on a fixed set of 20 circuits: median wire length plus jumpers went from 31.5 to 18 compared with Auto-place and Route.

## Everything it does

<details>
<summary><b>The full feature list</b></summary>

| | |
|---|---|
| **Parts** | 552 built in, and 506 of them work in the simulator, connectors included. Describe your own, sensors with your own values included, or set the pin order printed on your module |
| **Layout** | Breadboard, perfboard and stripboard, parts wired off the board, hole numbers, mounting holes, your own hole spacing and thickness, standing resistors and diodes, align and space evenly, reusable blocks, parts that Auto-place leaves where you put them |
| **Auto** | Once turned on, a dropped part finds a free spot and gets supply, ground, resistor, capacitor or pull-ups |
| **Wiring** | Solder traces and jumpers by hand, autorouting in four styles, editable schematic |
| **From a sentence** | `555 blinker 2 Hz`, `divider 9 to 3.3`, `BME280 with Pico`. Fixed recipes, no language model |
| **Checks** | Board rules, electrical faults, and copper that does not match the nets |
| **Simulate** | Voltages on the copper, a four-channel scope, a timeline of the pins and buses |
| **Code** | Arduino on a Nano, Uno, ATmega328P or ATtiny85, MicroPython on a Pico or ESP32, Python on a Raspberry Pi, with breakpoints and variables. Compiled `.hex` files run too |
| **Build** | Step-by-step soldering, read aloud, foot pedal, printed guide, 1:1 wire cut sheet |
| **Arrange** | Right-click menus, side bars that hide and resize, a board-only view, dark and light themes, settings with search |
| **At the bench** | Fault finder, real part tolerances, parts drawer, photo overlay |
| **In and out** | KiCad netlists and schematics (and updates to them) and Wokwi projects in. KiCad PCB, Gerber, SPICE, BOM, shopping list, wire list, share links, SVG, PNG and programs out |
| **Runs on** | Windows, Linux, macOS, any modern browser and phone screens. Offline, no account |

- **Fault finder.** Type what your meter reads; it names the joints or parts that would explain it.
- **Photo overlay.** Lay a photo of your board over the plan.
- **Four modes.** Design, Code, Simulate and Build each lay the window out for that job.
- **Version history and backup.** Restore an earlier board, open it as a new project, or move everything to another computer.

</details>

<details>
<summary><b>Keyboard shortcuts</b> you will use most</summary>

| Key | Does |
|---|---|
| `Ctrl K` | Search commands, parts and projects |
| `V` `T` `J` `E` `N` | Select, trace, jumper, erase, note |
| `R` / `Shift R` | Rotate, either way |
| `F8` | Next finding |
| `+` `-` `0` | Zoom and fit |
| `Ctrl Z` / `Ctrl Y` | Undo, redo |
| `Ctrl B` / `Ctrl Alt B` | Hide the parts library / side panel |
| `Ctrl .` | Only the board |
| `Ctrl P` | Print at true size |
| Right click | Menu for the part, board or window |
| `?` | All shortcuts |

</details>

## Install

Get the newest release from [Releases](https://github.com/cvcvka5/perfwright-app/releases/latest). The [web app](https://cvcvka5.github.io/perfwright-app/) is newer: it has everything listed under Unreleased in the [changelog](CHANGELOG.md), such as PCB export, ESP32 boards and the right-click menu, which the downloads do not have yet.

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

Or press the demo button on the left and pick one of 26 ready-made circuits, from a voltage divider to ESP32 sensors.

[Getting started](docs/getting-started.md) goes through a first board. More projects are in [`examples/`](examples).

## Questions

**Does it make PCB files?** The web app can export a two-layer KiCad PCB or Gerber files. No board made from them has been built and tested yet, so check them before ordering. Its main job is still boards you solder by hand.

**Is it free?** Yes, Apache-2.0.

**Can I send a board to someone?** The share button makes a link that carries the whole board. Nothing is stored on a server.

**Where are my projects?** In your browser or the app. Use **Back up** in the Projects window to move them.

## Before you solder

Part data is **not taken from datasheets**. 138 chips, transistors, diodes and regulators were compared pin by pin with the KiCad library, the rest passed script rules or come from an existing catalogue. Each part shows how well it was checked. 130 body sizes are unverified, so measure those before you build around them. Compare the pinout with the datasheet of the part in your hand. The simulator uses generic models, so treat its numbers as a sanity check. Perfwright is for low-voltage projects, not for mains wiring.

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
