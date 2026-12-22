<div align="center">

<img src="assets/icon.svg" width="88" alt="">

# Perfwright

**Plan a perfboard or stripboard circuit, check it, simulate it, then solder it step by step.**

[![CI](https://github.com/cvcvka5/perfwright/actions/workflows/ci.yml/badge.svg)](https://github.com/cvcvka5/perfwright/actions/workflows/ci.yml)
[![Desktop](https://github.com/cvcvka5/perfwright/actions/workflows/desktop.yml/badge.svg)](https://github.com/cvcvka5/perfwright/actions/workflows/desktop.yml)
[![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)

[Install](#install) · [First board](docs/getting-started.md) · [User guide](docs/user-guide.md) · [Contribute](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

</div>

![A 555 blinker laid out in Perfwright](docs/images/screenshot.png)

Perfwright is a layout tool for perfboard, the green board with a copper ring around every hole, and for stripboard. You place parts or describe a circuit, and it works out the solder bridges and jumper wires. It runs offline, on Linux, Windows, macOS or in a browser, with no account.

## What it does

- **Places and routes.** Drop a part and it arrives with its power, resistor or capacitor and copper. Or lay every trace by hand.
- **Checks the circuit.** Missing resistors, backwards parts, under-rated capacitors, clashing outputs, shorts and other common mistakes, with a one-line verdict: ready to solder or not.
- **Simulates the board.** LEDs light, buttons press, the copper is coloured by voltage, a scope draws up to four nets, and a timeline shows every pin with its I2C, SPI and serial bytes. It also shows how far real part values can shift the result.
- **Runs your code on it.** Arduino sketches on a Nano, MicroPython on a Raspberry Pi Pico, and Python with gpiozero on a Raspberry Pi. Write it next to the board, with the names and wired pins offered as you type, stop at a line, look at variables and probe the pins. It explains mistakes and says when code and wiring disagree. Compiled `.hex` files run too. Displays, sensors, keypads and motors answer it, through the libraries you know.
- **Guides the soldering.** One joint at a time, flipped to the solder side when the work is there, and read aloud if you like. Print it as a page with a picture for every step, and a 1:1 sheet to cut the wires on.
- **Matches the parts you have.** Set the pin order printed on your module, and compare the board with your parts drawer to see what is left to buy.
- **Helps when it does not work.** It lists what each net should read. Type what your meter shows while testing and it names the bad joints, reversed parts or solder bridges that would explain it. Or lay a photo of your board over the plan.
- **Fits in with other tools.** Imports KiCad netlists and Wokwi projects, with their code. Exports SPICE, BOM, shopping list, SVG, PNG, a 1:1 print sheet and an Arduino sketch or Python program with your pin numbers.

539 parts are included, and you can describe your own. 436 of them work in the simulator, connectors included.

| Build step by step | Simulate |
|---|---|
| ![Build mode on the mirrored solder side](docs/images/build-mode.png) | ![Simulate mode running the 555 blinker](docs/images/simulate-mode.png) |

| Write and run Arduino code | Stripboard |
|---|---|
| ![A sketch stopped at a line, with its variables, while the board shows live voltages](docs/images/arduino.png) | ![The 555 blinker on stripboard](docs/images/stripboard.png) |

## Install

Get the newest version from [Releases](https://github.com/cvcvka5/perfwright/releases/latest).

| System | File |
|---|---|
| Windows 10 or 11 | `Perfwright_…_x64-setup.exe` |
| Ubuntu 22.04+, Debian 12+, Mint | `Perfwright_…_amd64.deb` |
| Fedora, openSUSE | `Perfwright-…x86_64.rpm` |
| Other Linux | `Perfwright_…_amd64.AppImage` |
| macOS 11+, Apple silicon | `Perfwright_…_aarch64.dmg` |
| Any system | `perfwright-….html`, opened in a browser |

The installers are not signed with a paid certificate yet, so Windows and macOS warn you on first start. [Installing](docs/install.md) shows how to get past that and how to check a download.

## Try it in a minute

1. Type `555 blinker 2 Hz` in the box at the top right and press **Build**.
2. Open **Simulate** and watch the LED blink.
3. Open **Build** and follow the soldering steps.

[Getting started](docs/getting-started.md) goes through a first board. More projects are in [`examples/`](examples).

## Before you solder

Part data is **not taken from datasheets**. 138 chips, transistors, diodes and regulators were compared pin by pin with the KiCad library, the rest passed script rules or come from an existing catalogue. Each part shows how well it was checked. Compare the pinout with the datasheet of the part in your hand. The simulator uses generic models, so treat its numbers as a sanity check. Perfwright is for low-voltage projects, not for mains wiring.

## Contribute

A wrong pinout, a missing part, an unclear sentence: all of it helps, and many fixes need no programming. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, which is three commands, and [the architecture page](docs/architecture.md) shows where things are.

```sh
git clone https://github.com/cvcvka5/perfwright.git
cd perfwright && npm ci
npm run dev        # http://localhost:5173, reloads when you save
```

Plans are in the [roadmap](docs/roadmap.md). Report security problems [privately](SECURITY.md).

## Licence

[Apache-2.0](LICENSE). Some part data comes from [Perfboard Studio](https://github.com/medinstech/perfboard-studio), also Apache-2.0. See [NOTICE](NOTICE) and [third-party notices](THIRD_PARTY_NOTICES.md).
