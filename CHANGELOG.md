# Changelog

Notable changes to Perfwright. The format follows [Keep a Changelog](https://keepachangelog.com/en/2.0.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The desktop app asks to save unsaved code before it closes.
- Find and replace in the code editor, with `Ctrl` `F` and `Ctrl` `H`.
- `--version` on the command line.

### Fixed

- In Build, Enter on a focused button no longer ticks the step, browser shortcuts such as Alt+Left are left alone, and on a phone the holes of the step are brought into view.
- Build says when every step is done, greys out the arrows at either end, keeps its buttons in reach on a short screen, and the line at the bottom says what a click does.
- Steps no longer read "pin 1 (1)" when a pin has no name of its own.
- Holding down Enter or a pedal marks one build step, and the step keys keep working after ticking "Read each step aloud".
- On a phone the part shown in the schematic is no longer hidden behind the buttons over the sheet.
- Zoom to part finds the part on a turned board, and the zoom buttons keep the middle of the view in place.
- Notes and name tags follow the pointer on a turned board.
- The preview of a part being placed on the solder side is mirrored like the part.
- On the solder side the pad of a flying lead can be dragged again when a trace lies under it.
- In Build, Enter or Space on a step in the list opens it instead of ticking off the current one.
- Undo no longer takes back build ticks.
- The printed build guide lists the same wire lengths and labels as the steps.
- With two or more parts picked, the arrow keys follow the screen on a turned board, as they do for one part.
- A solder trace or jumper drawn over an identical one is no longer added twice.
- Making the board smaller now says which parts are left off it.
- Each code file keeps its own undo history, and its cursor and scroll position, when you switch files or boards.
- Opening a long file, Replace all, the starter program and indenting a large block no longer freeze the editor.
- Replace no longer writes over other text after the file was edited or switched.
- A program longer than a project can keep is refused with a message, instead of being lost at the next start.
- Breakpoints move with their lines while you edit.
- The list of suggested names stays under the line at larger text sizes.
- Find matches the right letters next to characters such as "İ".
- A line sent over serial while nothing runs is kept in the box.
- Undo after restoring a saved version brings your code back, not only the board.
- Undo and Redo from the browser's menu step through the editor's own history.
- A request to blink or flash something with a named board builds that board and an LED, not a 555 timer circuit.
- A value such as "1meg" is read as one million, not a thousandth.
- A resistor or capacitor value with no number in it is pointed out, instead of a usual one being taken silently.
- Renaming a net to a name already in use says that the two were joined, and "gnd" joins "GND".

- On a narrow phone or with larger text, the project list, settings and command list no longer cut text off.
- The zoom buttons no longer lie over the schematic's tools, and the start gallery stays below the progress strip.
- With the progress strip off, its room no longer stays empty above the code editor.
- The board is centred again instead of sitting in the top left corner.
- The schematic tools, the part groups at larger text sizes and the Route button on a phone are no longer cut off or covered.
- The example gallery leaves the drawing tools free, and a short screen keeps the progress strip above the code.
- "1 jumper" is no longer written as "1 jumpers".
- A file that cannot be opened now says so on screen, also on a phone, and names the file.
- Emptying a board size box no longer shrinks the board to its smallest size.
- `Ctrl` `/` works with the cursor at the start of a line and on an empty line, and indenting leaves alone a line the
  selection only reaches.
- Very deeply nested code is reported as an error instead of stopping the editor.
- A long word in the build box no longer freezes the app.
- Saved projects that cannot be read are kept aside and not written over.
- A damaged or unusual project file no longer breaks exports: parts with the same name, empty traces, huge values and
  control characters are mended when it opens.
- STEP files keep names with accents and other characters, and the netlist quotes net names with spaces.
- The CSV parts list keeps formulas in part values from running in a spreadsheet, and SPICE names have no spaces.
- The command line and the MCP server explain a missing file, a folder, a bad argument or an unknown route style
  instead of failing with an internal error.
- The settings search is no longer squeezed shut on a small phone with larger text.

## [3.6.2] - 2026-12-31

### Added

- Wires go with a part you move. A routed board is routed again while you drag, in the chosen style.
- A chain button beside **Auto** switches off joining pins that are one hole apart. `Alt` skips it once.
- **Tidy up** in the schematic places connected parts side by side.
- Code files are saved with `Ctrl` `S`. A `*` marks unsaved files, and the browser asks before closing with one.
- The code editor closes brackets and quotes, steps over a closing one you type, deletes an empty pair together, and
  `Home` goes to the start of the text before the margin.
- Right-click a board or a file in the Code mode list to add, rename or delete a file.

### Changed

- Run uses the saved code, and code is checked when you save it, not while you type.

### Fixed

- `Ctrl` `S` in the code editor saves the file and stays there.
- A chosen wire in the schematic lights up along its line instead of getting a blue box round it.
- A lead to a part off the board no longer takes clicks meant for a part it runs over.
- Pasting stays in the view you are in, the schematic and the solder side included.
- Running a finished program again no longer shows the earlier run as still going.
- Pins marked as not connected are never joined by touching.
- Moving a wired part next to another pin no longer joins the two, which could short the circuit.
- The wire to a part off the board has the same colour menu as a jumper: right-click the wire or its pad, or tap the
  wire on a touch screen.
- The buttons above the code stay on one row.
- Turning a group that has to move no longer pushes its pins off the board when there is room on it.
- On stripboard, a pin hanging over the edge no longer adds a track cut off the board, which made the saved project fail to open.
- The command line and MCP server refuse an edit that would leave a project that cannot be opened, such as an empty board size.
- They also give a plain message instead of crashing on text that is not text, or on an unknown kind of conductor.

## [3.5.1] - 2026-12-31

### Added

- Any part can be renamed, from its menu or the Part panel. No two parts share a name.
- **Stop** ends a simulation and resets it. **Pause** still only holds it.
- The editor takes the usual keys: brackets and quotes around a selection, `Alt+Up/Down` to move lines, `Shift+Alt+Up/Down` to copy them, `Ctrl+Shift+K`, `Ctrl+L`, `Ctrl+D`, `Ctrl+[` and `Ctrl+]`.
- The eraser removes everything it is swept over, as one step to undo.
- The NodeMCU and Wemos D1 mini read a voltage on `A0` in the simulator: `ADC(0)`.
- **Simple layout** in Settings > Layout puts away the icon bar, progress strip, status bar and zoom buttons. Turning
  it off brings back the layout you had.
- A program can have more than one file. **Add a file** above the editor makes one; `#include "motor.h"` and
  `import motor` find it, and the editor suggests names across files and, after `#include`, the file or library. Opening a header or an
  imported module adds it as a file. Older projects open as before.
- A short tour on the first visit: add parts, wire, check, build. Skip it at any step; **Show tour again** is in
  Settings.
- A ruler: **Measure a distance** in the board's right-click menu or `Ctrl`+`K`, then click two holes.
- Lock a jumper from its menu. Route, Clear routes and Remove all wires leave it alone.
- Give the wires of a net a thickness (AWG) and the largest current you expect. Checks warns when the wire is too thin
  for it, and the cut sheet, build guide and wire list name the thickness.
- Right-click a jumper wire to choose its colour. The wires of the same net change with it, and the cut list, build guide and 3D view use the colour you picked.

### Fixed

- **Pinout and value** scrolls to the pinout.
- `Ctrl+S` saves the project from anywhere, the editor included, and never saves the page.
- Undo beside the editor undoes typing, not the board.
- Autorouting avoids soldering beside another net's supply pins.
- The case tool greys out arranging and printing until a part is on the case.
- Parts typed on an empty board go on that board, which grows only if it has to, instead of on a new 40×30 perfboard, and
  the start gallery no longer stays over them.
- "add 10 LEDs" no longer adds a single LED (at most 8 of one part are added, and it says so), and the number in
  "5 volt relay" or "3 mm LED" is no longer read as a count. "A 3 mm LED" adds the 3 mm part.
- A sentence that asks for something no circuit can do, such as a 0 Hz blinker, an LED from 0 V or a divider that
  raises a voltage, is answered with the reason. Some of these built a circuit with a 0.1 Ω resistor or stopped with
  an error.
- A 555 blinker reads kHz: "555 blinker 1 kHz" built a 2 Hz one.
- A message no longer covers the zoom buttons on a computer.
- Moving to a breadboard or stripboard clears the report about the old layout.
- Placing a part from the schematic on a full breadboard no longer freezes the page.
- **Move to breadboard** no longer lays one module over another, such as an HC-SR04 over an Arduino Nano.
- On a phone, the small schematic map no longer covers the zoom buttons.
- On a phone, a tap goes through a message to the board behind it.
- On the smallest phones the buttons above the code fit on one line.
- The editor suggests the members of a class or struct written on one line, and of a `typedef struct`.

### Changed

- A click on a wire does nothing; press and drag reroutes it, right-click opens its menu.
- Code mode lists each board as a folder with its files.
- Turn and 3D sit with the view buttons.
- The progress strip is off by default.
- Checks has plain headings and consistent wording for errors and warnings. Findings you had ignored stay ignored.

## [3.3.0] - 2026-12-27

### Added

- Save writes the project to a file, and Ctrl S writes back to the same file. Ctrl Shift S saves to a new one. Chrome, Edge and the desktop app; Firefox and Safari still download the file.
- The desktop app opens `.perfwright` files on a double-click.
- The desktop app says when a newer release is out and shows what changed. It asks GitHub for the list of releases and sends nothing about you or your projects. "Stop checking" turns it off.

### Fixed

- Import in the desktop app's menu could not open a zip or a schematic with several sheets.

## [3.2.0] - 2026-12-26

### Added

- Many more words in the box at the top: about 100 more parts to add to the open design, from sensors and displays to radio, motor and power modules.
- 13 more circuits from a sentence: 555 timer and tone, two transistor flasher, LED chaser, LEDs on a shift register, relay, motor and stepper drivers, debounced button, reverse polarity protection, zener reference, LM386 amplifier, comparator and level shifter.
- Suggestions under the box as you click into it or type.
- A much larger MCP server: agents can create, edit, import, inspect, simulate, diagnose, export and share projects. A skill in `skills/perfwright` tells them how.

### Fixed

- A MOSFET gate wired straight to a supply or ground is no longer reported as floating.
- A part on the case that has no wires yet is no longer reported as not being on the board.

## [3.1.0] - 2026-12-26

### Added

- A command line that checks, routes and exports a project file, and an MCP server that does the same for an agent.
- A STEP model of the board for drawing a case in CAD.
- Export .step in the 3D view. Parts have colours, and capacitors, LEDs, resistors and similar parts are round.
- The STEMMA QT versions of the Adafruit MPR121 and CCS811, which have a different pin order.
- The pins some boards were missing: MPR121 electrodes, the TMC2209 motor row, RFM95 G1 to G5, BNO055 PS0, PS1, INT and ADR, and the power and motor terminals of the L298N board, now called "L298N dual motor driver board" and simulated with its 5 V regulator.
- Space evenly across and down, as buttons when three or more parts are selected.
- A link to the command line and MCP server guide in the shortcuts window.
- A warning when a part that gets warm is within 10 mm of a temperature sensor. The case warning now names the parts that are too tall.

### Fixed

- **Wrong pinouts.** The Adafruit MPR121, MAX98357, MAX9814, MAX4466, TCS34725 and 1.14 inch TFT and the SparkFun MAX30105 and TEMT6000 had their pin rows back to front. If a saved project uses one of them, route and check it again before you solder.
- The pins of the HC-06, MAX6675, TTP223, INA219, ESP-01, MAX485, FTDI Basic and PCA9685 modules now sit where the real boards have them.
- Pin names no longer run into each other on boards with two rows side by side, or under the chip drawn on a module.
- On a phone the 3D window keeps all its buttons on one line.
- Code that uses `int64_t` or `uint64_t` now says that 64-bit numbers are not supported.
- The PCF8574 board's short row, the LSM6DS3's second header (which also gains its second ground pin) and motor pins A2 and B1 of the generic DRV8825 were in the wrong holes.

### Changed

- 43 more modules have their pinout compared with the maker's board file or KiCad symbol and are marked as checked.

## [3.0.35] - 2026-12-26

### Added

- Code can use the 25LC256 memory and the ADC0804 converter, and read the MPR121, CCS811, SCD4x, QMC5883P, BNO055 and LSM6DS3 sensors with `Wire`.
- The SparkFun illuminated rotary encoder board turns, clicks and lights its three colours.

### Changed

- Fifteen modules are sized from their makers' PCB files. Ten of them were drawn as a bare pin header before, and the RFM9x LoRa board had the wrong outline.

## [3.0.34] - 2026-12-26

### Added

- On a phone, a toolbar that runs off the side shows an arrow that scrolls to the rest of it and back.

## [3.0.33] - 2026-12-26

### Changed

- The AHT20, ADXL345, MPR121, Nokia 5110 and 1.8 inch ST7735 modules are drawn at their real board size instead of as a bare pin header.

## [3.0.32] - 2026-12-26

### Added

- Code can read the AS5600 angle sensor, the HMC5883L compass and the TCS34725 colour sensor, with sliders for what they measure.

## [3.0.31] - 2026-12-26

### Added

- The simulator now has the ICL7660 voltage inverter, the LM3914 bar and dot driver and the CD4060 with its RC oscillator.

## [3.0.30] - 2026-12-26

### Added

- The simulator now runs code on the Pro Mini boards, the XIAO RP2040, the NodeMCU and the Wemos D1 mini (without Wi-Fi).

## [3.0.29] - 2026-12-26

### Added

- The simulator now has the MAX485 (and its module), the MAX232 and the MCP2551 CAN transceiver.

## [3.0.28] - 2026-12-26

### Added

- The simulator now has the MAX7219 on its own (it scans a seven-segment display wired to it), the LM386 audio amplifier and the AD620 instrumentation amplifier.

## [3.0.27] - 2026-12-26

### Fixed

- Narrow windows and tablets: the tool row stays on one line, no words are cut off, and the whole wiring toolbar is on screen.

## [3.0.26] - 2026-12-26

### Fixed

- Phones: the top row shows in landscape, the project name is readable, Import and New project are in the More menu, and the zoom buttons no longer cover the tools.

## [3.0.25] - 2026-12-26

### Fixed

- On a phone, code mode no longer pushes its own buttons off the top of the screen, and the serial box stays readable.

## [3.0.24] - 2026-12-26

### Fixed

- The 3D view leads jumpers round parts and through their corners, the same as the flat board.

## [3.0.23] - 2026-12-26

### Fixed

- On a 1440 pixel wide screen the describe box shows its whole example again.

## [3.0.22] - 2026-12-26

### Fixed

- A wire or a trace that was tapped can be dragged with a finger, on the board and in the schematic.

## [3.0.21] - 2026-12-26

### Fixed

- Fitting the board to the layout makes room for jumper corners, and a corner off the board is reported

## [3.0.20] - 2026-12-26

### Fixed

- The corners of a jumper are kept after a reload, an export or a shared link, and the net highlight, the voltage colours, the mounting screw check and the wire totals follow them

## [3.0.19] - 2026-12-26

### Fixed

- Deleting, cutting or undoing while a part is held no longer throws an error, and a drag let go outside the board no longer sticks to the pointer

## [3.0.18] - 2026-12-26

### Fixed

- The board size boxes accept typing and Tab; before, only their arrows worked. The toolbar lost three buttons: a size applies as you leave the box, fitting the board is in the board settings and Ctrl+K, clearing routes is in the More menu; the view names show again on wide screens

## [3.0.17] - 2026-12-26

### Changed

- The router avoids putting two jumpers into one hole, and jumper corners stay out of holes used by another net's solder.

## [3.0.16] - 2026-12-26

### Fixed

- Dragging a case pad or a note no longer shifts the picture when parts hang past the board.

## [3.0.15] - 2026-12-26

### Changed

- One next-step line replaces the six-step bar, the Parts step opens the part list instead of the examples, rarely used buttons are in a More menu, and the describe box button is now Make.

## [3.0.14] - 2026-12-26

### Added

- Turn the view in quarter turns (button or O), and turn the board over with F.

## [3.0.13] - 2026-12-26

### Added

- Schematic wires can be led by hand: click empty paper for each corner, drag a straight piece to move it, and press Enter to leave a free wire with a net name at its end.

## [3.0.12] - 2026-12-26

### Added

- Reroute a jumper or trace by dragging it: click it, then pull it where it should go. Its ends stay.

## [3.0.11] - 2026-12-26

### Added

- Route a jumper by hand: each click on an empty hole is a corner, and it ends on a pin or copper. Double-click or Enter ends it anywhere, Backspace takes a corner back.

## [3.0.10] - 2026-12-26

### Fixed

- Pins joined on the board now show as wires on the schematic, not as N1 written beside each pin.

## [3.0.9] - 2026-12-26

### Added

- Remove all wires, remove the unnamed nets (N1, N2) or remove all nets in one step, from the Nets panel, the command search, the board menu or a label on the schematic.

## [3.0.8] - 2026-12-26

### Fixed

- A part dragged or placed exactly at the edge stays there, turning a part checks that there is room, and a symbol on the schematic drags on the first try while another part is waiting to be placed.

## [3.0.7] - 2026-12-26

### Added

- A part can hang over the board edge, to use only part of a long board or to wire it from outside. A pin that hangs there and is connected gets a note to solder its wire straight to it.

## [3.0.6] - 2026-12-26

### Fixed

- Turning the board to the solder side keeps the same holes in view, and zooming with the wheel stays on the spot under the pointer.

## [3.0.5] - 2026-12-26

### Fixed

- A passive buzzer on a PWM pin keeps its pitch while a display is being updated.

## [3.0.4] - 2026-12-26

### Fixed

- A simulated display no longer blinks back to the bare part each time its picture changes.

## [3.0.3] - 2026-12-26

### Fixed

- A servo no longer jumps while a screen is being updated, and you can type its pulse range on the part (such as 600-2212) so the angle shown matches your program.

## [3.0.2] - 2026-12-26

### Fixed

- A Python variable, attribute or dictionary entry holding None is read back as None, so a program such as one with a long-press switch no longer stops with an error about 'type'.

## [3.0.1] - 2026-12-25

### Fixed

- The desktop apps pass their own start-up check again, and the Design, Build and Simulate menu commands now leave Code mode.

## [3.0.0] - 2026-12-25

### Changed

- A new interface built around four modes, Design, Code, Simulate and Build, with layouts for wide screens, tablets and phones.

## [2.21.0] - 2026-12-25

### Added

- On a tablet, Build mode keeps previous, done and next in a bar at the bottom of the screen.

## [2.20.0] - 2026-12-25

### Changed

- A tablet held upright shows the board across the whole width with the panel under it.

## [2.19.0] - 2026-12-25

### Changed

- On a wide screen Code mode puts the editor in the middle, with the board, switches, sensors, displays and variables beside it. The scope and signal tools are in Simulate mode.

## [2.18.0] - 2026-12-25

### Added

- Four modes, Design, Code, Simulate and Build, each with its own layout.
- One progress bar with a Stop button for slow work.
- On a phone the schematic opens on one part, with a small map, a part stepper and a pin list.
- A list of recent changes to undo back to, a saved version before Route and Auto-place, and a note on what they changed.
- Neutral dark colours and rounder corners.

## [2.17.0] - 2026-12-25

### Added

- The words in the datasheet PDF can be selected and searched.

## [2.16.1] - 2026-12-25

### Changed

- The board tools are now tested against every view and mode.

## [2.16.0] - 2026-12-25

### Added

- The schematic zooms, a drag over empty paper selects several symbols and moves them together, and the wire being drawn turns at right angles.

## [2.15.0] - 2026-12-25

### Added

- The fault finder can guide you one net at a time, saying where the probes go, what a good board reads and how your reading compares.

## [2.14.0] - 2026-12-25

### Changed

- Every routing style but "Fewest bridges" now keeps jumpers off parts, taking a longer way or solder instead.

## [2.13.0] - 2026-12-25

### Added

- Parts the simulator has no model for are marked "not simulated" on the board. A NEO-6M GPS module sends a made-up position to an Arduino listening on its D0.

## [2.12.1] - 2026-12-25

### Changed

- The circuit solver is several times faster with many boards: eight Arduinos now run faster than real time.

## [2.12.0] - 2026-12-25

### Added

- I2C between boards: with SDA and SCL wired together, one Arduino answers another through Wire.begin(address), onReceive and onRequest.

## [2.11.2] - 2026-12-25

### Fixed

- Sensors, displays and servos are drawn larger than their pins, and other parts could be put under the drawing. Automatic placing now keeps the whole picture free, and a servo is drawn as the plug it really puts on the board.

## [2.11.1] - 2026-12-25

### Fixed

- Asking for one part "with" a board by its full name opens it as before, instead of adding a similar part to the open design.

## [2.11.0] - 2026-12-25

### Added

- Export the project as a datasheet PDF: cover, parts, pinouts, schematic, both board sides, 3D view and assembly steps, light for printing, with an option to print the board at true size.

## [2.10.0] - 2026-12-25

### Added

- Two examples with two boards: one sends to the other over serial, one signals it on a wire. Both open with their programs.

## [2.9.1] - 2026-12-25

### Fixed

- With two or more boards, a board could stop reading its inputs, so a signal from another board never arrived.

## [2.9.0] - 2026-12-25

### Changed

- The schematic tools carry their names, not only icons.

## [2.8.1] - 2026-12-25

### Fixed

- The tools under the board covered its lower rows. They now have a strip of their own.

## [2.8.0] - 2026-12-25

### Added

- Describing parts, such as "add a buzzer and two buttons", puts them into the open design, wired, as one undo step. Words are matched whole, so "OLED" is no longer read as an LED.

## [2.7.0] - 2026-12-25

### Changed

- The fault finder includes the microcontroller, rings the two probe points on the board for the row you are filling in, and colours each reading green, amber or red.

## [2.6.0] - 2026-12-25

### Added

- Serial between boards: on Arduino boards a wire from D1 of one to D0 of another carries what it prints, at the baud rate.

## [2.5.0] - 2026-12-25

### Added

- Parts show what they are doing on the board: a servo arm at its angle, a turning motor and stepper, a relay contact, and rings around a sounding buzzer. When nothing moves because no program is written, Simulate offers to run a starter program.

## [2.4.0] - 2026-12-25

### Added

- Two routing styles, "Jumpers clear of parts" and "Tidy right angles". Every style now avoids running jumpers across parts, and tries again when a net finds no way.

## [2.3.0] - 2026-12-25

### Added

- Right-click a finding in Checks to ignore it, or every finding of its kind. Ignored ones are saved with the project and can be restored.

## [2.2.4] - 2026-12-25

### Fixed

- "Smallest board" and auto-place could leave the microcontroller or a display hanging over the edge.

## [2.2.3] - 2026-12-25

### Fixed

- While only the board showed, windows such as the shortcut list lost their title bar.

## [2.2.2] - 2026-12-25

### Fixed

- A click that moved a pixel or two was ignored, so selecting a part took several tries.

## [2.2.1] - 2026-12-25

### Fixed

- "Only the board" showed an empty strip instead of the board.

### Added

- Every board on a design keeps its own program. The editor has a list to pick whose is shown, and older files open as before.
- All boards with a program run together on one clock, however many there are. A breakpoint on one stops them all.
- A read-only log beside the code lists what started, stopped and was printed, for every board.
- A warning stays up while the work cannot be saved, and the status bar says when you are offline.
- A file that cannot be opened is named, with a note that the open project did not change.

## [2.2.0] - 2026-12-25

The main things since 2.1.0: a settings page and a layout you can arrange, many more ESP32 boards, Arduino Uno, ATmega328P and ATtiny85 support in Simulate, PCB export to KiCad and Gerber, and many more parts that work while the circuit runs. Auto is now off until you turn it on. The full list follows.

### Added

- Command search copies the wire list to the clipboard.
- All steps before the current one can be ticked at once.
- The Part panel copies a pinout to the clipboard.
- A saved version can be opened as a new project.
- Three or more selected parts can be spaced evenly across or down.
- Command search selects every part on a net.
- N in Build mode goes to the next step that is not done.
- The arrow keys in the serial send box bring back earlier lines.
- The serial output can be cleared.
- The serial output can be saved as a text file.
- The status bar names the hole under the pointer.
- Selected resistors, capacitors, diodes or LEDs can be given one value together.
- Selected parts can be aligned left or by their tops.
- L locks or frees all the selected parts.
- Ctrl K can select every part of the same kind as the selected one.
- "Copy the parts list" in Ctrl K puts the BOM on the clipboard.
- Ctrl K finds nets by name or pin and marks them on the board.
- F8 and Shift F8 step through the findings and mark each on the board.
- Plus and minus zoom the board, and 0 fits it.
- Enter in the part search picks the first match, and Escape empties the box.
- The DS1302 clock works in the simulator, with libraries and starter programs.
- ADXL345 accelerometer and VL53L0X distance sensor work in the simulator, with libraries and starter programs.
- The Projects box has a search field.
- Paste a project, a KiCad netlist or a schematic with `Ctrl V` to open it.
- `Ctrl K` has Zoom to the selection.
- The Nets panel deletes a whole net, and pointing at a net there marks it on the board.
- `Shift R` turns a part, or a selection, anticlockwise.
- `R` turns a selection of several parts as one piece.
- `Ctrl K` also finds the parts on your board, by name such as `R3` or by value, and selects the one you pick.
- Copy a picture of the board, from the right-click menu or `Ctrl K`, and paste it into a message.
- A right-click menu for the board, parts, the library and the side panel tabs. It also arranges the page: show or hide each bar and panel tab, move the parts library to the other side, or reset the layout.
- About twenty more parts work in Simulate: buck and boost modules, the TL431, the logic level converter, the microphone, current and heart-rate modules, the IR receiver, optocouplers, the reflective sensor, the 3-pin fan and the piezo disc.
- The starter programs now drive RGB LEDs and 7-segment digits, and read DIP, tilt and reed switches. An RGB LED used to stay dark.
- Auto now wires buttons, switches, knobs, light and temperature sensors, analog sensor modules, RGB LEDs, buzzers and 7-segment digits to the board, so dropping one gives a circuit you can press and turn in Simulate. On a 3.3 V board, gas and sound sensor outputs reach 5 V, so Auto puts a voltage divider on each.
- Asking for a part by its full name gets that part; "DIP switch 4 position" used to place the 2 position one.
- MicroPython on ESP32 boards takes pins above GPIO 29; `Pin(42)` used to fail with "invalid pin".
- Auto now wires the data, clock and select pins of SPI screens and chips on ESP32 boards, so the starter program drives them.
- While a circuit runs, a change to the code takes effect as soon as you stop typing. A line that does not compile yet leaves the old program running.
- The trimmer on the contrast pin of a character LCD starts where the letters can be read. Before, it started half way and the screen stayed blank until you turned it.
- The program written for an OLED or an LCD with an I2C backpack now writes on the screen. Before, it only listed the bus and the screen stayed blank.
- The KY-038 sound sensor and the JSN-SR04T distance sensor work in the simulator.
- SH1106 screens work from C++ with Adafruit_SH110X, and their starter program writes on them.
- The photo check rings places on a perfboard where a bridge seems to have a gap, or where solder seems to join two nets, and lists them first. It compares colours, so it is a pointer and not a test.
- The demo gallery has 26 circuits in five groups, from a voltage divider to ESP32 sensors, and `examples/` has eight more projects.
- A board dropped with a part no longer hangs its antenna or USB socket over the edge, and an ESP32 board feeding a sensor no longer warns that nothing supplies it.
- Export the circuit as a printed circuit board: a KiCad PCB file, or Gerber and drill files in a zip for a board maker. Parts stay where they are on your board; the copper is routed again on two layers, so solder traces and jumpers are not copied.
- A settings page (`Ctrl ,`) with search, a JSON view and a reset for each setting: theme, spacing, accent colour, which bars are shown, hole numbers, part names, Auto, routing style, code text size and the letter for each tool. It replaces the theme and text size box.
- An icon bar on the left, side bars that hide (`Ctrl B`, `Ctrl Alt B`) and resize by dragging, the library on either side, and a board-only mode (`Ctrl .`). Spacing is compact unless you choose roomy.
- ESP32 boards: Espressif's development boards for the ESP32, S2, S3, C2, C3, C5, C6, C61, H2 and P4, and the Seeed XIAO ESP32-C3, S3 and C6. MicroPython for them runs in the simulator, and "BME280 with ESP32-S3" builds a wired circuit with its program.
- Two ESP32 demos in the gallery and two in `examples/`.
- Parts of your own can be sensors: name up to four values with a range and the voltage they put on a pin, and change them while the circuit runs.
- A **New part** button above the part list.
- Simulate has one Inputs table for every switch, button, key, knob and sensor value. A push button is closed only while you hold it (or locked), and sliders have a field for an exact value. The board shows states as small labels instead of large glows.
- A click on a finding in Checks marks where it comes from and scrolls there: the pins and holes at fault, the copper that joins two nets in a short, or the gaps left in a net.
- In Simulate, clicking a wire or a part on the board plots it, not only a pin. A part shows the voltage across it, and its current and power where the simulator knows them.
- A button next to the board size makes the board just large enough for what is on it.
- With the Jumper tool, click a pin of an off-board part and then a hole or pin on the board to run a jumper between them.
- Pin names are written on the parts, and the solder side shows the parts faintly behind the copper.
- Arduino sketches run on an Arduino Uno (a new part, wired with jumpers), a bare ATmega328P and an ATtiny85.
- The schematic draws signal nets as wires until you edit it. Supply and ground keep their names and symbols.
- Search understands values and everyday words: `220 ohm`, `10uF`, `button`, `red led`. A part placed this way gets the value. Small typos still find it.
- `Ctrl K` offers what you can do with the selected part, and finds zoom and mirror.
- Double-click a resistor, capacitor, diode or LED to type its value on the board.
- A hint by the pointer while you connect two pins.

### Changed

- Text and button sizes keep to one scale, and the delete buttons in the Nets panel line up.
- The board size in the status bar opens the board settings.
- A message stays while the pointer is on it.
- A click on the share link selects all of it.
- The zoom buttons name their keys.
- Enter in the board size boxes applies the size.
- Resetting the build steps takes a second press.
- Enter in the block name box saves the block.
- Clicking the net, error or wiring count in the status bar opens its panel.
- Ctrl K shows the keys of the actions for the selected part.
- Clicking the project name selects it, ready to be typed over.
- The zoom buttons turn off when the board cannot go closer or farther.
- Deleting a saved block takes a second press, like projects and versions.
- The browser tab is named after the open project.
- The project list opens with the search box ready, and Enter opens the first match.
- The Nets panel names each pin.
- `Page Up` and `Page Down` move a page in the `Ctrl K` list, `Ctrl Home` and `Ctrl End` go to its ends.
- `Home` and `End` go to the ends of the right-click menu.
- The browser asks before closing a board that could not be saved.
- The export menu is grouped by kind of file.
- Undo and Redo are greyed out when there is nothing to undo or redo.
- `Shift` with an arrow key moves five holes.
- Auto is off by default. Turn it on with its button; the choice is remembered.
- A solder bridge is described as straight lines from corner to corner, not as a list of every pad.
- The top bar stays on one line, the side panels are narrower at 1024 px, and a phone opens zoomed on the parts with Route in view.
- A part chosen in the list is placed once per click. Hold `Shift` to place several.

### Fixed

- The routing summary says "1 solder bridge", not "1 solder bridges".
- Build with an empty description box does nothing instead of showing an error.
- The view buttons report which one is on.
- The start gallery says "1 part", not "1 parts".
- Escape in a value or net name field puts the old text back.
- A saved version with one part says "1 part".
- The shortcut list shows the redo, paste and search keys, and the desktop ones.
- The status bar and the Projects box say "1 part", not "1 parts".
- `Ctrl Z` undoes with Caps Lock on.
- While a circuit runs, screens, voltages and other board drawings no longer cover the schematic. On the solder side, and for a screen wired off the board, no screen is drawn on the board; lit parts seen from below are marked where they sit.
- The 1-channel relay module now works in Simulate: it shows whether the program has pulled it in.
- On an ESP32 DevKit V1, Auto now feeds 5 V parts from the VIN pin. An I2C display or clock beside it was wired to 3.3 V and never answered.
- On laptop screens the describe box and the hint beside the steps are no longer cut off.
- Auto-place, Find a better layout and Auto no longer put parts under a module that reaches past its pins, such as a sensor board.
- The gear next to the board size opens its settings in a box; before, they appeared in the side panel and were easy to miss.
- Jumper wires no longer run across other parts' pins: they are drawn, and measured for cutting, around them.
- `R` turns a part while you place it, also right after searching for it.
- The solder side can be used like the component side: select, move, rotate, connect and delete parts. Traces and jumpers can be picked and deleted on both sides.
- Dragging on the board no longer highlights the page's text or turns the pointer into a text cursor.
- A part wired off the board no longer gets a lead on every pin. Only the pins you connect get one.

## [2.1.0] - 2026-12-23

### Added

- Back up everything to one file and restore it without overwriting anything.
- Version history: keep the board under a name and restore it later, per project.
- A light theme and two larger text sizes, under the sun and moon button. Dark stays the usual look.
- Print button and `Ctrl P`: both sides of the board at true size, straight from the app. The wire cut sheet, drill template and footprint sheets can be printed too. The macOS app opens them in your browser to print.
- Note tool (`N`): write labels on the board, and drag part name tags out of the way. Both print with the board and the build guide.

### Fixed

- Windows from 801 to 1090 px wide no longer scroll sideways. The tool row wraps instead.
- A project file with an odd value where a name belongs no longer stops the loader with an internal error.

### Changed

- Corner radii follow four named sizes, and scripts take their colours from the stylesheet.

## [2.0.0] - 2026-12-23

### Added

- Board settings, the gear next to the board size: hole spacing, the edge beyond the outer holes, board thickness, size, and your own size for any part on the board. Saved with the project.
- Live bench (experimental): connect a board over USB in Chrome or Edge, read and send serial text, run a program on a Pico with MicroPython or save it as `main.py`, and see where its output differs from the simulator’s. Not yet tried on a real board.
- Share: a link that holds the whole project. Opening one shows the board read only, with Open a copy. The link needs the page to be on the web.
- The build also writes `dist/web`, a folder for a web server. That copy opens without a network and can be installed.
- Import of KiCad schematics (`.kicad_sch`), with their sheets: no netlist export needed. Updating a board works as it does with a netlist.
- The schematic can be edited: move and turn symbols, draw and delete wires, label pins and add parts. It edits the same nets as the board, and undo covers both.
- A part, pin or net chosen in one view stays marked in the other, and the Part panel shows a small picture of the other view.
- 3D view of the board, both sides, with part bodies at the heights the checks use, solder bridges and jumpers. Turn, move and zoom it with mouse, fingers or keys, save a picture, or export a .glb model.
- Optimise layout: a search that moves, turns and swaps parts for less wire, fewer jumpers and less room, on perfboard and stripboard. It shows the numbers before and after, can be stopped, and applies as one undo step. On a fixed set of 20 circuits the median wire length plus jumpers went from 31.5 to 18 compared with Auto-place and Route.
- Breadboard stage: a solderless breadboard with its real copper pattern in two sizes, jumper wiring, checks and a build guide without soldering. Move to breadboard and back keeps the parts and nets, and parts that cannot go on a breadboard are named.
- Parts you can trust: a datasheet link and a "pins checked against datasheet" mark in the Part panel, a 1:1 footprint sheet, **Measure mine** for modules whose size differs, and a link that opens a filled-in issue for a wrong pinout. The pins of 50 common parts were compared with the maker's datasheet or pinout diagram.
- Any part can be wired off the board instead of soldered into it: drag it below the board, or use **Add off the board, with wires**. This works on perfboard, stripboard and breadboard.
- Parts can go on the case: **Wire off board** takes a pot, jack, switch, LED or battery off the board and joins its pins to pads by flying leads. The board drawing shows lugs, wire colours and lengths, and the leads are in the checks, Route and Auto-place, the build steps, the printed guide, the cut sheet and the parts list.
- Case and drill template: place the case parts and the board in a stock box or one of your own size, see what collides, and print the holes 1:1.

### Changed

- Body sizes were checked part by part against maker drawings and product pages: 411 of 539 parts now have a sourced size, and `src/catalog/sizes.json` lists the other 128 as unverified with the reason. Many bodies are now larger, for example the Arduino Nano, chips in DIP, box headers, right-angle headers, capacitors, screw terminals and several module boards, so a layout that was tight may now report overlapping parts.
- Generated circuits use a 6.3 mm electrolytic capacitor where they used the 16 mm one, and capacitors are drawn at their listed diameter.
- The plain A4988 and DRV8825 carriers have their pin rows 0.5 in apart, as the real modules do. A saved project with one keeps its nets, but the copper to that module needs routing again.

### Fixed

- Auto-place and stripboard layouts no longer leave a body hanging over the right or bottom edge of the board.
- Parts that sit close together can be moved as a group.
- A share link opened right after closing another one is no longer lost.
- Imported modules and dev boards are drawn where their board really is around the pins, not centred on them (for example the LCD 16x2 and the ESP32-DevKitC).
- The simulator settles when a diode or LED sits straight across a supply.
- Moving to a breadboard keeps the supply capacitor of a chip within reach of it.
- Rotate and the other buttons in the Part panel act on the selected part even while a part is still being placed.

## [1.57.0] - 2026-12-23

### Added

- Resistors and axial diodes can stand on end over two neighbouring holes (`U`), with the height and the build step to match.
- Stripboard: knife cuts between two holes. Route makes them where there is no hole to spare, so double-row headers and modules now work, and `Shift`-click with Cut track makes one by hand.
- Netlist update follows renumbered parts and lists the connections that are gone.
- KiCad import knows older symbol names and the other 74 logic families.

### Fixed

- Deleting a module now removes both supply headers Auto added, not just leaves them because they shared ground.
- Smallest board works on stripboard and takes about a second there, not ten with no size found.
- A damaged project or Wokwi file is refused in words instead of a program error.
- Auto no longer leaves the nRF24L01 and other two-row modules shorted on stripboard.

## [1.56.0] - 2026-12-23

### Added

- Keep a part in place (`L`, the part menu or the Part panel): Auto-place and a switch to or from stripboard arrange the other parts round it.

### Fixed

- Reloading the page with `Ctrl`+`R` no longer rotates the selected part.

## [1.55.0] - 2026-12-23

### Added

- Hole numbers along the board, matching the `(column, row)` of the build steps, mirrored on the solder side. Also on the printed build guide and the 1:1 print sheet.

### Fixed

- On stripboard, clicking beside the board with Cut track no longer adds a cut outside it.

## [1.54.0] - 2026-12-23

### Added

- Import a newer KiCad netlist onto the open board: placed parts and hand-laid copper stay, new parts are placed and routed, and parts the netlist no longer has are named and kept.

## [1.53.1] - 2026-12-23

### Fixed

- Auto now powers the LM386, DS1302, L293D, SN754410 and DS1307, and grounds the ULN2003 and ULN2803. The DS1302 gets its three signal wires and no I2C pull-up.
- Between 1401 and 1600 px the zoom buttons no longer cover the tool bar.
- Deleting a part also removes the supply header Auto added for it, unless something else uses it.

### Changed

- Auto says when a motor supply needs connecting by hand, and when a part on stripboard needs a cut between neighbouring holes.
- The desktop app sets a Content Security Policy.

## [1.53.0] - 2026-12-22

### Added

- Python starter programs for colour displays (ST7735, ST7789, ILI9341), stepper drivers, the ULN2003 board and the TB6612FNG.

### Changed

- On a phone the code editor uses the whole width, with the output below the code.

## [1.52.0] - 2026-12-22

### Added

- Colour displays on SPI (ST7735, ST7789, ILI9341) show their picture, from sketches with the Adafruit libraries, `.hex` files and MicroPython. A wrong wire is named.
- Motor drivers: TB6612FNG and DRV8833 for DC motors, A4988 and DRV8825 for stepper motors, with the angle or the reason they stand still.

### Changed

- Voltage regulators need a real input, have a current limit and show their heat. The simulator warns when one gets too little or too much, or needs a heat sink.

## [1.51.0] - 2026-12-22

### Added

- Mounting holes: one in each corner, or wherever you click. Parts, solder and jumpers keep clear of the screws, and the build guide says how far apart to drill.

### Changed

- On a phone or small tablet the board stays on top and one panel opens below it. Pinch to zoom, drag a part with a finger, and rotate or remove it in the Part panel.
- The build guide says which leg goes in which hole and how each part is marked, and lists the wire to have ready.

### Fixed

- A click on a part no longer misses when a jumper crosses it.

## [1.50.0] - 2026-12-22

### Added

- Pins over time: while code runs, every pin of the board under the other, with the bytes of I2C, SPI and serial, and a list of messages to jump to. Save as VCD for PulseView.
- Checks for what the pins of a board stand: 5 V on a 3.3 V pin, also through a button, potentiometer or pull-up, and loads that draw too much from one pin or from all together.

### Changed

- The scope measures between two points, can stop at a rise or a fall, and saves its curves as CSV or as a picture.

### Fixed

- No more 5 V warnings for the HC-SR501, displays with RW on ground, and the pins of a Pico 2 that stand 5 V. The Pico weather example fed its bus with 5 V.

## [1.49.0] - 2026-12-22

### Added

- The code editor offers names, the pins you have wired and short help while you type, for Python and Arduino.
- Python has picozero, `re`, and libraries for the simulated sensors, clocks, port expanders and displays. A Raspberry Pi also has `datetime`, `csv`, `logging` and other standard modules, and the libraries of Adafruit and RPLCD.

### Changed

- Python programs can use files, threads and the second core of a Pico. Errors, the standard functions and gpiozero follow their documentation more closely.

## [1.48.0] - 2026-12-22

### Added

- MicroPython runs in the simulator on a Raspberry Pi Pico, with the pins, PWM, ADC, I2C, SPI, timers and interrupts of the board. Stop at a line, step, and look at variables.
- Python runs on the full-size Raspberry Pi models, with gpiozero, RPi.GPIO and smbus2.
- 18 Raspberry Pi boards: Pico 2 and Pico 2 W, and the GPIO header of the models 1 to 5, Zero, 400 and 500.
- **Write code** and a new export write a Python program that fits the wiring. Wokwi projects bring their `main.py` along.

### Changed

- Auto feeds sensors on a 3.3 V board from 3.3 V, pulls the I2C bus up to 3.3 V, and lowers the echo of an HC-SR04 with two resistors.

### Fixed

- Small letters on OLED displays came out as other letters, for example "bii" for "ell".

## [1.47.0] - 2026-12-22

### Added

- WS2812B light strips show their colours, with the Adafruit_NeoPixel library or a compiled program.
- Port expanders PCF8574 and MCP23017, 24LC64 and 24LC256 memory, and the converters MCP3008, MCP4725 and PCF8591.
- Thermocouple amplifiers MAX6675 and MAX31855, and the HX711 for scales, each with a slider.
- Their libraries in the code editor. Auto wires them, including the resistor in the data wire of a light strip.

## [1.46.1] - 2026-12-22

### Changed

- When a sketch talks to an I2C address where nothing answers, the editor says why: another address on the bus, SDA and SCL the wrong way round, a missing wire or no power. A sketch that scans the bus is left alone.

## [1.46.0] - 2026-12-22

### Added

- 32 logic chips in the simulator: flip-flops, latches, registers, buffers, decoders, multiplexers, shift registers, counters, the CD4511 and analog switches.
- Zener diodes, RGB LEDs, optocouplers, resistor networks, single op amps, the LM311 and negative regulators are simulated as well.
- The Part panel says when a part is not simulated.

### Fixed

- A net with a negative voltage in its name, such as -12V, got a positive supply in the simulator.

## [1.45.0] - 2026-12-22

### Added

- Keypads, rotary encoders and joysticks can be worked while the circuit runs, and the Keypad library reads them.
- Stepper motors: a 28BYJ-48 shows its angle and says when the steps come too fast. The Stepper library works, and the ULN2003 driver board has the motor plugged in.
- ULN2003, ULN2803, L293D and SN754410 driver chips in the simulator.
- Auto wires all of these, and the sketch written for the board uses them.

### Fixed

- A board with an Arduino but no net called GND had no ground in the simulator, so its voltages were wrong.

## [1.44.0] - 2026-12-22

### Added

- Displays on plain pins work in the simulator: character LCDs (16 x 2 and 20 x 4), the TM1637 clock display, the 8 x 8 matrix with a MAX7219, and seven-segment digits made of LEDs, also when they are lit one after the other.
- The LiquidCrystal, TM1637Display and LedControl libraries in the code editor.
- Auto wires these displays to the Arduino pins their examples use, adds the resistor for the light and the trimmer for the contrast, and the sketch written for the board drives them.

### Fixed

- Seven-segment digits were drawn upside down or sideways on the board.

## [1.43.0] - 2026-12-22

### Added

- DHT11, DHT22 and DS18B20 in the simulator, with the DHT, OneWire and DallasTemperature libraries. Compiled programs can read them too.
- Sensor modules without a chip to program: soil moisture, gas, light, magnet, LM35 and TMP36 have a slider. Motion, obstacle, touch, Hall and reed sensors are triggered with a click.
- SRD relays switch their contacts. Coil resistance and voltages are from the data sheet.

### Fixed

- The normally closed contact of a relay was marked as a pin that must stay unconnected.

## [1.42.0] - 2026-12-22

### Added

- Eight kinds of I2C sensors answer Arduino code in the simulator: BME280, BMP280, AHT20, SHT31, MPU6050, INA219, ADS1115 and the BH1750 as before. Sliders set what they see. The INA219 and the ADS1115 measure the simulated board.
- Their Adafruit libraries work in the code editor, and the sketch written for a board reads its sensors.
- Address pins such as ADDR, SDO and AD0 change the address, and the checks warn when two devices share one.

### Fixed

- Auto and the exported sketch no longer take the SDA pin of SPI card readers and displays for I2C.

## [1.41.1] - 2026-12-22

### Added

- Six more circuits from a sentence: MOSFET switch, op amp amplifier, night light, LED strings, LM317 supply for any voltage from 1.25 to 37 V, and high-pass filter. Two of them are also ready-made blocks.
- The simulator knows the LM317.

### Fixed

- LEDs in a row with one shared resistor are no longer reported as having none.

## [1.41.0] - 2026-12-22

### Added

- **Parts drawer** under Smart > Bench. Say what you have at home and it shows what this board still needs, offers a close value from the drawer, and takes the parts out when the board is built.
- Shopping list export.

## [1.40.1] - 2026-12-22

### Changed

- The simulator has a proper scope: up to four nets with a time axis, lowest, highest and mean voltage, frequency and duty. A repeating signal stands still, and pointing at a paused curve reads one moment. When a signal is too fast for the chosen time, it says so instead of showing a wrong frequency.
- With a short time on the scope the simulator takes finer steps, so fast oscillators run at the right frequency.

## [1.40.0] - 2026-12-22

### Added

- **Real part values** under Smart > Check. It simulates the circuit with resistors, capacitors and supplies off by their tolerance, shows the range each voltage and frequency can end up in, and names the part that matters most.

## [1.39.1] - 2026-12-22

### Changed

- The build guide export is now a page with pictures. It lists the parts and wires, shows both sides of the board, and gives every step a cut-out of the board with the holes marked and a box to tick. It prints on A4 and opens on a phone.

## [1.39.0] - 2026-12-22

### Added

- **My module differs** in the Part panel. Modules with the same name come with different pin orders. Set the names as they are printed on yours and the nets follow them. The order is saved in the project, and new boards start with it.

## [1.38.1] - 2026-12-22

### Changed

- The code editor draws printed numbers as curves, beside the serial text. Labels such as `temp:21.5` name them.

## [1.38.0] - 2026-12-22

### Added

- Import a Wokwi project, as a zip or as its `diagram.json` and sketch. Breadboard connections become nets, the parts are placed and routed on perfboard, and the sketch runs in Simulate.
- Files can be dropped onto the window to open them.

## [1.37.1] - 2026-12-22

### Changed

- Build can read each step aloud, and a foot pedal or presentation remote moves through the steps.

## [1.37.0] - 2026-12-22

### Added

- Smart > Wires to cut lists every jumper with its length and colour, and prints a sheet in true size to lay the wires on and cut. Supplies are red or orange, ground is black, and signals never use those colours.
- Build steps and the jumper list say how long to cut each wire and which colour to use.

## [1.36.0] - 2026-12-22

### Changed

- Every Smart tool opens a page of its own with a way back. Results used to appear above the list, sometimes out of sight.
- The router comparison uses the same names as the routing menu.
- A net called `VBUS` counts as a supply everywhere. The fault finder, the simulator and copied blocks used to miss it.

### Fixed

- Taking a pin off a net on stripboard could leave the project without its list of track cuts.

### For contributors

- The project follows one principle, "one job, one place", and a test checks it. The large files are split, and shared rules exist once.
- All code is formatted with Prettier and checked with ESLint: `npm run format`, `npm run lint`.
- Node.js 22 or later is needed.

## [1.35.0] - 2026-12-22

### Added

- Compare with a photo: take a picture of your soldered board, mark its corner holes, and it is straightened and laid over the plan. A list shows each bridge that has to join and each spot where solder must not touch, cut out of your photo. The photo is not uploaded or saved.

## [1.34.0] - 2026-12-22

### Added

- Write Arduino code in Simulate and run it on the Nano on your board, without the Arduino IDE. The editor starts with a sketch that fits your wiring.
- Stop at a line, run one line at a time, and see the variables. The circuit stands still meanwhile, so you can probe it.
- Mistakes are explained with their line, such as a missing semicolon, a misspelled name, `=` instead of `==`, `60 * 1000` not fitting in an int, or an index outside an array.
- It says when code and wiring disagree: a pin that is not connected, a missing `pinMode`, PWM on a pin that has none.
- Included libraries: Wire, Servo, EEPROM, SPI, LiquidCrystal_I2C, Adafruit_SSD1306, RTClib and BH1750.
- The sketch is saved with the project. `.ino` files can be opened and saved.

## [1.33.0] - 2026-12-22

### Added

- A progress bar above the board shows how far a project is, from parts to a tested board, and what to do next. Click a stage to go there.
- Simulate colours the copper by voltage. Point at a pin to probe it, click it to plot it.
- While testing, type the voltage your meter shows. A right reading ticks the step. A wrong one opens the fault finder with your readings filled in, and its answer leads back to the joints to redo.
- The Part tab says what a part does in your circuit, with its voltage, current and power.
- Pointing at a pin or a net name lights up everything on that net.

### Changed

- Meter readings are saved with the project. They are cleared when the circuit changes.

### Fixed

- Expected voltages sometimes stayed missing until the next click.

## [1.32.0] - 2026-12-22

### Added

- I2C devices answer Arduino code in Simulate: SSD1306 and SH1106 displays, the 1602 LCD with I2C backpack, DS1307 and DS3231 clocks, and the BH1750 light sensor. Displays show their picture on the board and in the panel.
- Servos report their angle, and a passive buzzer its pitch. It can play aloud.
- 138 chips, transistors, diodes and regulators were compared pin by pin with the KiCad library. The Part tab says which.

### Fixed

- NE5534: pin 5 is COMP and pin 8 COMP/BAL. Both were named wrongly.
- Auto now powers modules whose supply pin was not marked, such as the DS3231, the SG90 servo, the HC-12 and several breakouts.
- Pulse lengths seen by servos and sensors in Simulate were up to 0.1 ms off.

## [1.31.0] - 2026-12-22

### Added

- Stripboard. Switch the kind of board in the toolbar and the parts are arranged and wired again for strips, with track cuts and as few jumpers as it can find. Cut tracks by hand, follow the cuts in Build, and everything else works as on perfboard. Undo brings the perfboard back.

## [1.30.0] - 2026-12-22

### Added

- Arduino code runs in Simulate. Load the `.hex` file the Arduino IDE exports, and the Nano drives the board: digital pins, PWM, analog inputs, serial in and out, SPI and the HC-SR04. A pin demo is built in. I2C devices do not answer yet.
- LEDs show the colour in their value, such as `green`, on the board and when lit.

## [1.29.0] - 2026-12-22

### Added

- Desktop app for Linux (`.AppImage`, `.deb`, `.rpm`) and Windows (installer), next to macOS.
- Example projects in `examples/`, a documentation folder and a contributor guide.
- `npm run dev` rebuilds and reloads the page while you work on it.

### Changed

- Save project uses the project's name for the file.
- Menus, number fields and selects look the same on every system.

### Fixed

- File dialogs no longer block the window. On Linux that froze the app.

## [1.28.0] - 2026-12-22

- Export > Arduino sketch: a program with your board's pin numbers that tests each LED, button, analog sensor, distance sensor, shift register and I2C bus. For the Nano, Pro Mini, Pro Micro and Pico.

## [1.27.0] - 2026-12-22

- Select several parts with a box or Shift-click, then move, copy, cut, paste, duplicate or remove them together. Copying keeps their wiring and joins VCC, GND and other rails.
- Save a selection as a block for any project. 5 V supply, 3.3 V supply and 555 clock are ready made.

## [1.26.0] - 2026-12-22

- Import a KiCad netlist (.net): parts are matched to the catalogue and to your own parts, then placed and routed. Parts it cannot match are listed, not guessed.

## [1.25.0] - 2026-12-22

- Describe a part that is not in the catalogue: name, pins, rows and body size, with a live drawing. It works with Auto, routing and the checks.
- Project files carry the parts you described, so they open on another computer.

## [1.24.0] - 2026-12-22

- Build mode ends with a test plan: shorts to rule out before power, then the voltage each net should read.
- Fault finder: type your meter readings and it names the bad joints, reversed parts, wrong resistors or solder bridges that explain them, and what to measure next.

## [1.23.0] - 2026-12-22

- Describe a part with a board, such as "HC-SR04 with Arduino" or "BME280 with Pico", and both are placed and wired. It says which pins are left to you.
- A 74HC595 added beside an Arduino Nano gets data, clock and latch on D11, D13 and D10.
- The start screen lists your recent projects.

## [1.22.0] - 2026-12-22

- Checks opens with a verdict: errors to fix, wiring still open, or ready to solder.
- Smart tools are grouped into Make, Improve, Check and Build.
- Part labels on the board no longer cover each other.
- Export the board as a PNG. In the browser every export now has a Download button.
- Ctrl/Cmd + wheel or pinch zooms; drag with the middle button to pan.

## [1.21.0] - 2026-12-22

- Projects: name a board, keep as many as you like, duplicate and delete them. New, demos and imports no longer write over your work.
- Command search (Ctrl/Cmd+K) for commands, parts, projects and demos.
- Shortcut list (?), Ctrl/Cmd+O for projects, Ctrl/Cmd+S to save the project to a file.
- Right-click a part to rotate, duplicate, inspect or remove it.
- The toolbar is now two rows: files and search above, board tools below.

## [1.20.0] - 2026-12-22

- Warnings for a missing decoupling capacitor, I2C pull-up or gate resistor have an "Add the part" button.
- Fixed: the I2C check no longer warns when the pull-up goes to VCC.

## [1.19.0] - 2026-12-22

- Text to circuit understands "traffic light": an Arduino Nano with three LEDs.

## [1.18.0] - 2026-12-22

- Auto now places parts so their bodies stay on the board when there is room.

## [1.17.0] - 2026-12-22

- New board rule: a part whose body sticks out past the edge is reported.

## [1.16.0] - 2026-12-22

- With Auto on, the board grows when a part does not fit instead of refusing it.

## [1.15.0] - 2026-12-22

- Fixed: the 555 circuit built from text now includes the 100 nF supply capacitor its own check asked for.

## [1.14.0] - 2026-12-22

- Fixed: dropping a part next to another no longer shorts its own leads or ties outputs to each other or to a supply.
- Fixed: a power pin that was joined to a neighbour now still reaches its supply rail.
- Auto ties an op-amp's V- to ground.

## [1.13.0] - 2026-12-22

- Fixed: part names with commas no longer split into extra columns in the BOM CSV.

## [1.12.0] - 2026-12-22

- Export > Check report: board rules, electrical checks and the wiring result as plain text.

## [1.11.0] - 2026-12-22

- New check: a resistor, capacitor, inductor, LED or diode with both leads on the same net.

## [1.10.0] - 2026-12-22

- New check: a capacitor whose value states a voltage rating, such as 100u 16V, sitting across more than that.

## [1.9.0] - 2026-12-22

- Ctrl+D (Cmd+D on macOS) copies the selected part to the nearest free spot.
- Arrow keys move the selected part one hole at a time.

## [1.8.0] - 2026-12-22

- Resistor colour bands are written out in the Part tab and in the build guide.
- Values written like 4k7 are now drawn with the right bands.

## [1.7.0] - 2026-12-22

- New check: a resistor wired straight between two supply rails that would exceed its power rating.
- Export > Jumper list (CSV): net, both holes and the straight distance in mm for each jumper.

## [1.6.0] - 2026-12-22

- Drag a part from the list onto the board. It snaps to a free spot, and pins one hole apart are joined.
- Auto: a placed part gets power, ground, the resistor or capacitor it needs, and routing. With a Nano or Pico on the board, LEDs and sensors go to free pins.
- Deleting a part also removes the parts added for it.

## [1.5.0] - 2026-12-22

- New checks: an electrolytic capacitor or LED put backwards across the supply, and a diode that shorts the supply.
- Part search accepts several words in any order, such as "zener 5.1".

## [1.4.0] - 2026-12-22

- Schematic view, drawn from the nets, with SVG export.
- Print sheet at true size: component side and mirrored solder side.
- New checks: transistor-switched relay or motor without a flyback diode, MOSFET gate with no pull resistor.

## [1.3.0] - 2026-12-22

- macOS app (Apple silicon): native menus, open and save dialogs, the same interface as the browser build.

## [1.2.0] - 2026-12-22

- Simulate mode: run the board in the browser. LEDs light, switches and buttons respond, pots turn, and a scope shows any net. 5 V is assumed on VCC when the board has no supply.

## [1.1.0] - 2026-12-22

- Circuit simulator written in Rust (`sim/`): resistors, capacitors, inductors, diodes, BJTs, MOSFETs, switches, logic gates, op-amps, comparators, the 555, the CD4017 and the 74HC595.
- Build mode: the Build tab shows one step at a time, highlights it on the board, flips to the solder side for bridges and jumpers, and saves your progress in the project.

## [1.0.0] - 2026-12-22

First release.

- 521 parts with drawings and pinouts.
- Hand wiring: solder traces, jumper wires, erase, undo. Hand copper is kept by the autorouter.
- Autorouter with four styles, DRC, ERC, LVS.
- Text to circuit, auto-place, router comparison, power budget, MCU pin check, smallest board, design score.
- Step-by-step soldering guide.
- Export netlist, SPICE, BOM, SVG, project JSON and guide; import project JSON with validation.
