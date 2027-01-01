# User guide

Everything Perfwright does, grouped by what you want to do. You do not need to read it all.

Just starting? Do [Your first board](getting-started.md), then the [Tutorials](tutorials.md). Quick answers are in the [FAQ](faq.md).

| I want to | Sections |
|---|---|
| The basics | [Modes](#modes) · [The next step](#the-next-step) · [Finding things](#finding-things) · [Projects](#projects) · [On a phone or tablet](#on-a-phone-or-tablet) |
| Put parts on the board | [Placing parts](#placing-parts) · [Describing a circuit](#describing-a-circuit) · [Hole numbers](#hole-numbers) · [Keeping a part in place](#keeping-a-part-in-place) · [Standing parts](#standing-parts) · [Working on several parts](#working-on-several-parts) · [Notes and name tags](#notes-and-name-tags) |
| Connect them | [Wiring](#wiring) · [The schematic](#the-schematic) · [Turning the board](#turning-the-board) |
| Choose the board | [Board settings](#board-settings) · [Stripboard](#stripboard) · [Breadboard](#breadboard) · [Mounting holes](#mounting-holes) · [Parts on the case](#parts-on-the-case) · [Case and drill template](#case-and-drill-template) · [Optimise layout](#optimise-layout) |
| Parts and pinouts | [Can you trust a part?](#can-you-trust-a-part) · [Modules with another pin order](#modules-with-another-pin-order) · [Your own parts](#your-own-parts) |
| Check and simulate | [Checks](#checks) · [Simulate](#simulate) · [Real part values](#real-part-values) |
| Build the real thing | [Parts drawer](#parts-drawer) · [Wires to cut](#wires-to-cut) · [Build](#build) · [Fault finder](#fault-finder) · [Compare with a photo](#compare-with-a-photo) · [Print](#print) |
| Share, export and keep | [Sharing a board](#sharing-a-board) · [Back up and restore](#back-up-and-restore) · [Version history](#version-history) · [3D view](#3d-view) · [Import and export](#import-and-export) · [Making a printed circuit board](#making-a-printed-circuit-board) |
| Make it yours | [Layout and settings](#layout-and-settings) · [Using it without a network](#using-it-without-a-network) · [Shortcuts](#shortcuts) |

## Modes

The four buttons at the top set what the window is for. On a phone they are the bar at the bottom.

| Mode | Left | Right |
| --- | --- | --- |
| Design | the parts library | the selected part, checks, nets, tools |
| Code | one file for each board that runs a program | the board, what the program drives, and its variables. The editor takes the middle |
| Simulate | run controls, switches and sensors | parts, voltages, scope, serial output |
| Build | the list of steps | the step you are on |

## The next step

A line above the board says which of six stages comes next (parts, wiring, checks, simulate, solder, test), with a hint and one button that takes you there. The number turns red when a stage needs attention. Changing the circuit after simulating it brings Simulate back.

## Finding things

`Ctrl`/`Cmd` + `K` searches commands, parts, projects, blocks and demos. `?` lists the shortcuts. It also finds a part or a net on your board, selects every part on a net or of one kind, and copies the parts list or the wire list to the clipboard. `F8` and `Shift` + `F8` step through the findings of the checks.

The status bar names the hole under the pointer. Click the net, error or wiring count there to open its panel, or the board size to open the board settings.

## Projects

Type the name at the top. Work is saved as you go. The folder button lists every project, where you can open, duplicate or delete them. A new project never overwrites the one before. A demo you have not changed is not kept.

## On a phone or tablet

On a small screen the board is on top and one panel at a time opens below it. The tabs are at the bottom. Tap the open tab again to give the board all the room. Swipe the toolbar sideways for the buttons that do not fit. A tablet held upright is laid out the same way, with a deeper panel and the parts in five columns.

| To | Do |
|---|---|
| Zoom | Pinch |
| Place a part | Tap it in **Library**, then tap the board |
| Move a part | Tap it, then drag it |
| Join two pins | Zoom in until the pins are easy to hit, then tap one and the other |
| Rotate, duplicate or remove a part | Tap it and open **Part** |

On a tablet, **Build** keeps previous, done and next in a bar along the bottom of the screen.

Build a board on the computer, then open the project file on the phone and follow **Build** at the bench.

On a phone, **Import** and **New project** are in the **⋯** menu at the top, next to the demo circuits.

## Placing parts

Search the library by name, pin or type, in any word order. Click a part and then the board, or drag it over.

A part placed or dragged by hand stays where you put it, also with its body or some pins past the edge, so a module can hang over the side or be wired from outside the board. A hanging pin that a net needs is a warning on perfboard and an error on a breadboard. Turning a part keeps it where it is when there is room, and otherwise moves it to the nearest free place.

Wires go with a part you move. On a board that has been routed, the copper is laid again while you drag, in the routing style chosen beside **Route**; where solder bridges cannot get through, the router uses jumpers. A wire you laid by hand keeps its end on the pin it was on.

A part put one hole from another pin is joined to it. The chain button beside **Auto** switches that off, and holding `Alt` while you let go keeps the pins apart just that once. Parts already joined stay joined when you move them; **Undo** takes the join back.

**Auto** is off until you turn it on, so a part lands where you put it and nothing else changes. With Auto on, a dropped part snaps to a free spot and gets what it needs: supply, ground, a resistor for an LED, a capacitor for a chip, pull-ups for I2C. If an Arduino or Pico is on the board, its pins are used. The board grows when a part does not fit. Auto assumes 5 V unless the part is marked 3.3 V, so check the supply before you solder.

![A dropped LED with its resistor and supply added](images/auto-drop.png)

Deleting a part also removes what Auto added for it. A motor supply above 5 V is yours to connect.

Turn Auto off again to do all of this by hand.

Each part takes the room of its body, not only of its pins. `src/catalog/sizes.json` gives, for every part in the catalogue, either the size and the maker's drawing or page it comes from, with a USB plug or a board edge that sticks out included, or says that the size is unverified and why. An unverified part has a typical size, so measure it before you build around it: **Measure mine** changes it. Bodies may touch: the checks report parts that overlap, and no gap is added for assembly.

## Describing a circuit

The box at the top right takes a whole circuit, or parts for the design that is open. Click into it or start typing to see suggestions.

Circuits replace the design on the board (Undo brings it back):

| To get | Type |
| --- | --- |
| Blinking and timing | `555 blinker 2 Hz`, `555 timer 5 s`, `two transistor flasher`, `LED chaser`, `555 tone 1 kHz` |
| LEDs and light | `LED from 5 V 10 mA`, `6 white LEDs on 12 V`, `8 LEDs on a shift register`, `night light` |
| Power | `5 V regulator`, `3.3 V supply`, `LM317 7.5 V`, `reverse polarity protection`, `5.1 V zener` |
| Switching and motors | `MOSFET switch for a 12 V motor`, `relay driver`, `motor driver for two motors`, `ULN2003 stepper driver`, `debounced button` |
| Signals and sound | `op amp gain 11`, `voltage comparator`, `LM386 audio amplifier`, `divider 9 to 3.3`, `low pass 1 kHz`, `high pass 1 kHz`, `3.3 V to 5 V level shifter` |
| With a board | `traffic light`, `HC-SR04 with Arduino`, `BME280 with Pico`, `BME280 with ESP32-S3` |

To add parts to the open design, name them: `add a gas sensor`, `add two buttons and a buzzer`, `add an RFID reader`. There are words for sensors, displays, motor and radio modules, power parts, connectors and the common passives.

It is a set of recipes, not a language model. It says so when it does not understand.

## Hole numbers

The build steps name holes as `(column, row)`, counted from `(0,0)` at the top left of the component side. The same numbers run along the top and left of the board, so you can find a hole without counting. On the solder side the column numbers run from right to left, as the holes do when you turn the board over. A small board on screen shows every fifth number.

They are also on the two board pictures of the printed build guide and on the 1:1 print sheet.

## Keeping a part in place

A connector often has to sit at the edge where the case has its opening. Put it there, then press `L` or choose **Keep in place** in the part menu. **Auto-place** and a change to or from stripboard arrange the other parts round it. A dashed frame marks it on screen. You can still drag or rotate it yourself. **Free to move** undoes this, and a copy of the part is never kept.

![A part kept in place has a dashed frame](images/keep-in-place.png)

## Standing parts

A resistor or an axial diode can stand on end, over two neighbouring holes, when there is no room to lay it down. Select it and press `U`, or use **Stand up or lay flat** in the part panel or the right-click menu. The body sits over pin 1 and the other lead bends down into the next hole. The height limit counts the standing height, and the build step tells you which way to bend. Press `U` again to lay it flat.

## Working on several parts

Drag a box around parts, or `Shift`-click them. Then drag, use the arrow keys, copy, cut, paste or delete. Copies keep the wiring between the copied parts. Supply and ground nets join the ones already on the board.

`Ctrl K` aligns the selected parts left or by their tops, and spaces three or more evenly across or down. `L` locks or frees them all, and `R` turns them as one piece. Selected resistors, capacitors, diodes or LEDs can be given one value together.

**Save as a block** keeps a selection for any project. Blocks are in the library under **Yours**, next to a few ready-made ones.

## Notes and name tags

Pick **Note** in the toolbar, or press `N`. Click a hole to write there: a supply, a signal, where the motor goes. Click a note to change or remove it, and drag it to move it.

The same tool moves the name tags of parts. Drag a tag off whatever it covers, and click it to put it back.

Notes show on both sides of the board, and notes and tags are on the build step pictures, the 1:1 print sheet and the board pictures. They are saved with the project. The 3D view and the schematic leave them out.

## Wiring

| To | Do |
|---|---|
| Say that two pins belong together | With Select (`V`), click one pin, then the other |
| Lay a solder trace | `T`, then click hole after hole. `Esc` ends it |
| Add a jumper wire | `J`, click the first end, click an empty hole for each corner, then click a pin or copper to finish. A second click on the same hole, or `Enter`, ends it there; `Backspace` takes a corner back |
| Reroute a wire or trace | Click it, then drag it |
| Change a wire's colour | Right-click a jumper (tap it on a touch screen) and pick one. Jumpers on the same net change together |
| Colour a wire to a part off the board | Right-click the wire or its pad (tap the wire on a touch screen) |
| Lock a wire | Right-click a jumper, **Lock wire**. Route, Clear routes and Remove all wires leave it. Delete and Erase still remove it, and so do Auto-place and a change of board type, which move the parts |
| Set wire thickness | Jumper menu, **Thickness and current…**. Checks warns when the current you give is more than that wire carries |
| Measure a distance | Right-click the board, **Measure a distance**, then click two holes. `Esc` ends |
| Remove copper | `E`, then click it |
| Route everything that is left | **Route**. Copper you laid by hand stays |
| Clear | **Clear routes** (More menu or `Ctrl`+`K`) removes routed copper first. Run it again for hand wiring |
| Remove every wire at once | **Remove all wires** in the board's right-click menu or `Ctrl`+`K`. The nets stay |
| Tidy up net names | In **Nets**, **Remove unnamed** drops the automatic N1, N2 nets, and **Remove all nets** drops all |

Wiring two loose pins by hand also puts them on one net. A wire that joins two different nets is kept and reported as a short.

The routing style changes the trade-off between bridges, bends and jumpers. **Tools > Compare routers** shows all four results.

## The schematic

**Schematic** above the board shows the same project as symbols. There is only one circuit: what you wire or label here changes the nets, so the board, the checks and the simulator follow. `Ctrl` + `Z` undoes changes from either view.

A board you have not arranged is drawn by itself, with the name of the net at every pin. Drag a symbol and it stays where you put it, also in the saved project.

| To | Do |
|---|---|
| Add a part | Pick it in the library and click the sheet. It gets a free place on the board and no connections |
| Move a symbol | Drag it, or use the arrow keys (`Shift` for bigger steps) |
| Turn a symbol | `R`. The part on the board does not turn |
| Draw a wire | Click one pin, then another pin or a wire. Click empty paper on the way for each corner |
| Move a piece of a wire | Drag it |
| Leave a free wire with a name | Click a pin, click empty paper, press `Enter` (or click the same spot again) and type the name. The same name elsewhere is the same net |
| Name a net at a pin | `N` or **Label**, click the pin, type the name. The same name elsewhere is the same net, and `GND` and `VCC` draw their symbols |
| Rename a net | Click one of its wires and type the new name |
| Delete a wire or label | Click it and press `Del` or the bin |
| Tidy the drawing: connected parts side by side | **Tidy up** (below the schematic); **Undo** puts it back |

Deleting a wire disconnects what it joined, unless something else still joins it: another wire, or a label at both ends. Deleting a label takes the pin, and what is wired to it, off that net.

With the keyboard, `Tab` reaches symbols, pins, wires and labels, and `Enter` chooses one, as a click does. On a phone, tap a symbol before you drag it; anywhere else a finger scrolls the sheet.

What you choose in one view stays chosen in the other: a part, a pin, or the net of a wire. The **Part** panel also shows a small picture of the part in the other view. Click it to go there.

To build a circuit from nothing: start a new project, open Schematic, add the parts and set their values in **Part**, wire and label them, then run **Tools > Auto-place** and **Route**.

On a phone the schematic opens on one part, with a small map of the sheet. The arrows step through the parts, **Whole sheet** shows everything and **Pin list** reads the connections as text.

## Turning the board

The solder side button, or `F`, turns the board over. The turn button, or `O`, turns the view a quarter at a time. Only the view turns; the layout stays as it is.

## Board settings

The gear next to the board size opens them in a box. They are saved with the project.

The button beside the gear, **Fit the board to the layout**, moves everything into the corner and cuts the board down to the smallest size that holds it, with room around mounting holes. On a narrow window the same button is inside the box. Ctrl+Z puts the old board back.

| Setting | Range | Usual |
|---|---|---|
| Columns and rows | 6 to 120, 6 to 80 | |
| Hole spacing | 1 to 10 mm | 2.54 mm |
| Edge beyond the outer holes | 0.5 to 15 mm | half the spacing |
| Board thickness | 0.4 to 5 mm | 1.6 mm |

Parts keep their size in mm, so wider holes mean a part covers fewer of them and closer holes more. Pins stay in the holes they were in: check that the parts you use really bend or fit to your spacing, because chips and headers are made for 2.54 mm. The status line, the 3D view, the case template, the wire cut sheet and the 1:1 prints all use your numbers. A breadboard keeps its own spacing.

To change the size of a part, pick it under **Part sizes**. **Usual 2.54 mm board** puts the board back.

## Stripboard

Choose **Stripboard** in the toolbar, next to the board size. The parts are arranged again, because every row of holes is now one strip of copper. Strips run from left to right.

- Two pins in the same row are connected, unless the strip is cut between them. Rows of pins, such as headers, are turned across the strips.
- **Route** adds the track cuts and the jumpers. Cuts are shown as crosses.
- **Cut track** (`T`) cuts the strip at the hole you click. `Shift`-click cuts with a knife between that hole and the one to its right. Click again to undo. Your own cuts are kept.
- Checks reports pins that share a strip and should not.
- Build starts with the cuts, seen from the copper side.

![The 555 blinker on stripboard](images/stripboard.png)

Parts with two rows of pins side by side, such as double-row headers, need the copper cut between neighbouring holes. Route marks these knife cuts with a short line, and Build tells you which two holes to part. Check each one with a meter.

## Breadboard

Try a circuit on a solderless breadboard before you solder it. Choose **Move to breadboard** (press `Ctrl`+`K`, or pick Breadboard in the board list). The parts and nets stay as they are, the parts get new places, and jumpers make the connections. Undo brings the old board back.

The board has the usual copper: in each column, rows a to e are one strip and rows f to j another, with a gap between them, and a plus and a minus rail run along the top and along the bottom. There are two sizes, 30 and 63 columns. Ground and the supplies go on the rails.

Checks works as on a soldered board and also reports a leg over a place with no hole, two legs in one hole, and two nets joined through one row. Build gives the steps in the names printed on a breadboard, such as `e12` or `+ rail 5`. Nothing on the board is soldered. The cut list allows 7 mm at each end of a jumper.

Some parts cannot go on a breadboard, mostly connectors and modules with two rows of pins side by side (their two pins would share a strip) and Raspberry Pi boards. The message names them. **Move to perfboard**, on the Checks tab, takes the same parts and nets back.

## Mounting holes

**Tools > Mounting holes** puts a hole for an M3 screw in each corner. With **Mounting hole** (`M`) you click where you want one, and click again to take it away.

A hole is drilled at 3.2 mm. The eight holes around it stay free, because the screw head covers them. Parts, solder and jumpers keep clear, and Checks says what is in the way. If you change the board size, each hole keeps its distance to the nearest edge.

Build starts with the drilling and lists how far apart the holes are, for the case. On stripboard a hole also breaks the strip. Use plastic washers or spacers on the copper side there.

## Parts on the case

Any part can hang on wires off the board instead of being soldered into it: drag it from the list and let go below the board, or press **Add off the board, with wires** in the Part panel. Pots, jacks, switches, LEDs and batteries often go on the case and not on the board. Right-click such a part and choose **Wire off board** (the same button is in the Part panel). It then takes no holes. Only the pins you connect get a pad on the board and a flying lead, so leave the ones you don't need. **Move to board** brings the part back. On a breadboard the leads plug into free holes, in rows of five that nothing else uses, and the build steps name the hole for each one.

The board is drawn with the parts on the case below it: a lug for every pin, and each lead in the colour of its wire with its length. Click a lug and then a pin on the board to connect them; the lead appears. With the Jumper tool (`J`), click a lug and then any hole to choose where the jumper lands. In the simulator you press a switch there as on the board.

- Drag a pad to move it. The arrow keys move all pads of the selected part.
- The Part panel has a box for each pin: untick it to take its lead away, tick it for a new pad. A connected pin without a lead is an error in Checks.
- A pin you connect later gets its pad by itself.
- Leads are 100 mm long unless you set a length in the Part panel, or plan a case (below), which works it out from where things sit.
- Copper, Route and Auto-place treat a pad like any pin. On stripboard the pads are chosen with room for the cuts.

Build fits the case parts, then solders one lead at a time. Wires to cut, its 1:1 sheet, the parts list and the printed guide list every lead. The printed guide has a wiring page.

## Case and drill template

**Tools > Case and drilling** plans the holes. Choose a box (Hammond 1590A, 1590B, 1590N1, 1590BB, 1591B, 1591C, 1591D or Tayda 125B) or enter your own outside sizes and wall thickness. The case parts are placed for you. Change the face and position of each, or drag its hole in the drawing. Say whether the board is fixed to the lid or behind the top, and turn or shift it.

Box sizes come from the makers' drawings, linked in the panel and on the print sheet. So do the hole diameters for the panel pot (7.1 mm, the washer bore of an M7 bushing), DC jack (8 mm), toggle switch (6.35 mm) and 3 mm and 5 mm LEDs (4.34 and 6.35 mm, with a holder). They are for the named part: measure yours, and type another diameter where it differs. Every other part needs its diameter from you.

The panel warns about bodies that collide, holes that run off a face or into a wall, and a board that does not fit. It knows the room behind the panel only for the pot, jack and toggle switch. It does not model screw bosses, nuts, knobs or the lugs of a toggle switch, and it takes the board as 1.6 mm thick with 3 mm under it. Treat it as a guide and hold the parts to the box before drilling.

**Print sheet 1:1** and **Drill template (SVG)** give each face that gets a hole, in true size, as seen from outside the closed box. Print at 100 % and check that the test line measures 50 mm.

## Optimise layout

**Optimise layout** (Tools tab, under Improve) starts from the board as it is and moves, turns and swaps parts to use less wire, fewer jumpers and less room. It routes what it tries, so the numbers it shows are those of a routed board.

- A bar shows how far it is. **Stop** ends it and keeps the best board found by then.
- **Now** and **Found** compare the copper to lay, the jumpers, the room used, and the checks.
- **Apply** takes the new layout as one step, so one **Undo** brings the old one back. **Apply on** a smaller size also cuts the board down to the layout.
- Parts kept in place do not move, mounting holes stay free, and parts that copper laid by hand reaches stay where they are.

It takes a few seconds to about a minute. The same board gives the same result. In the desktop app the search runs on the page itself, so the window answers a little slower while it searches.

The Tools tab has more helpers under **Improve** and **Check**:

| Tool | What it does |
|---|---|
| Fewer jumpers | Trades wires for solder bridges |
| Smallest board | Shows which stock board sizes still route |
| Electrical check | Missing LED resistors, clashes, decoupling and voltage levels |
| Power budget | The load on each supply |

## Can you trust a part?

The **Part** panel says what each pinout rests on. **Copy pinout** under the pinout puts the pin numbers and names on the clipboard.

- **Pins checked against datasheet** means that someone compared the pin names, one by one, with the maker's datasheet. **Datasheet** opens it. The mark covers the pins only, not the body size, and it goes away when you give the part your own pin order. 97 common chips, boards, modules, transistors, regulators and diodes carry it; a part without the mark may still be right, it just has not been compared.
- **1:1 footprint** saves a sheet with the holes and the body at true size. Print it at 100 %, measure the 50 mm line, and lay your module on it.
- **Measure mine**: modules differ from seller to seller. Enter the pin spacing and the body size you measured. The part keeps its pins and names and takes your size, in this project and on new boards, and it shows under **Yours**. Projects you share carry the size with them.
- **Report wrong pinout** opens a GitHub issue with the part filled in. Nothing is sent until you submit it there.

## Modules with another pin order

Cheap modules come with the same name and different pins. An OLED may start with GND or with VCC. Before you solder one, compare the names printed on it with **Pinout** in the Part panel. If they differ, choose **My module differs** and set the names as printed.

The nets follow the names, so VCC stays on the supply. The copper is laid again for the new places. The order is saved in the project, and new boards start with it. It works for parts with all pins in one row.

## Your own parts

Choose **New part** above the part list, or **Describe a part** under **Yours**. Give it a name, its pins, the rows and the body size from the datasheet. Name supply pins `VCC`, `3V3` or `GND` and Auto connects them.

To make a sensor, choose **Add a value** at the bottom of the form. Give it a name, a unit and a range, pick the signal pin, and say what voltage the pin has at each end of the range. In Simulate the value has a slider under **Inputs**, and a sketch reads it with `analogRead`. A part can have up to four values and needs a `GND` pin. Only analog outputs are simulated, not I2C or other data.

Your parts are saved in your library and travel inside project files. A part of your own can carry a link to its datasheet.

## Checks

Click a finding to see where it comes from. The pins and holes at fault are ringed, a short shows the copper that joins the two nets, and an unrouted net shows the gaps still to close. The board scrolls there. Click the finding again to remove the marks.


| Section | Looks for |
|---|---|
| Board rules | overlaps, shared holes, parts off the board, parts taller than the limit, a part that gets warm close to a temperature sensor |
| Electrical | missing series resistors, decoupling and pull-ups, reversed parts, overloaded resistors, clashing outputs, open inputs, under-rated capacitors, 5 V into 3.3 V pins, loads that are too much for a pin of the board |
| Wiring | copper that does not match the nets |

Put a voltage rating in a capacitor's value, such as `100u 16V`, to have it checked.

## Simulate

The circuit runs in real time. Nothing to set up: open **Simulate**.

### Switches and sensors

**Inputs** lists everything you can work: switches, push buttons, keys, potentiometers and sensor values, each with the name it has on the board.

- A push button is closed while you hold **Press**, or the button on the board. **Lock** (or `Shift` + click on the board) keeps it closed.
- A switch is set with its two buttons, or by clicking it on the board.
- A slider has a field beside it for an exact value.

Click a pin, a wire, a part or a net in the list to put it on the scope.

### Voltages and the scope

The copper is coloured by voltage: grey is ground, red the highest supply. Point at a pin to read its voltage.

A click plots what is under it, and a second click takes it off. A pin or a wire gives its voltage. A part with two ends gives the voltage across it, and where the simulator works out its current, the current in a second chart and the average power.

The **scope** draws up to four nets. Under it are the lowest, highest and mean voltage of each, and for a repeating signal its frequency and the share of time it is high. A repeating signal on the first net holds the picture still. Choose the time across the screen, from 20 ms to 10 s. Press Pause and point at the curve to read a single moment, or drag across it to measure between two points. It can stop the circuit when the first net rises or falls, and save the curves as CSV or as a picture.

### Pins over time

While a program runs, **Pins over time** shows every pin of the board that changes, one under the other, with the bytes sent over I2C, SPI and serial. Click a message to see it on the pins. Scroll to zoom, drag to go back in time. "Save as VCD" writes a file for PulseView or GTKWave.

### More than one board

Each board that runs a program keeps its own. With two or more on the design, pick one in the list above the editor to see its code, output and variables. In Simulate they all run at once on one clock, and a breakpoint on one stops them all.

Pins wired between boards carry their level and PWM to the other side. A board may see a change up to 0.1 ms late. The more boards there are, the slower the simulation runs; the time shown says how fast it is going. On Arduino boards a wire from D1 (TX) of one to D0 (RX) of the other carries `Serial`, at the speed of the line; with different speeds the listener gets rubbish, as on the bench. With SDA wired to SDA and SCL to SCL, one Arduino can be a device for the other: `Wire.begin(address)`, `onReceive` and `onRequest`. The hardware SPI of one board cannot listen to another, because that takes direct register access. Join their grounds: the simulator does it for you and says so, but the real boards need the wire.

### More than one file

A program starts as `sketch.ino` or `main.py`. **+** above the editor adds a file for the board that is shown, and the file that is open has **Rename** and **Delete**. Right-clicking the board or a file in the list on the left does the same. Arduino boards take `.h`, `.cpp`, `.c` and `.ino` files; Python boards take `.py` files.

`#include "motor.h"` and `import motor` find them. In a sketch, `.cpp`, `.c` and `.ino` files are part of the program without being included, a header goes in once, and all of them are compiled together. Names from your other files are suggested while you type, and after `#include` the list shows your headers or the libraries. **Open a file with code** adds a header, a `.c` or `.cpp` file, or a module your program imports as a new file; a sketch or script replaces the main program, and a file with the name of one you have replaces that one. Folders are not supported. **Bench** writes the `.py` files to a real board too, and asks first. From the command line, `set_program` takes `file` to write one of them; empty `code` removes it.

### Arduino code

With an Arduino Nano on the board, choose **Write code**. An editor opens under the board with a sketch that fits your wiring, and the Nano runs it.

| To | Do this |
|---|---|
| Save the file | `Ctrl` `S`, or **Save** on a phone. A `*` marks a file that is not saved |
| Run the saved code | **Run**, or `Ctrl` `Enter` |
| Stop at a line | Click its line number. Click again to remove the mark |
| Go on, or run one line | **Continue**, **Step** |
| Look at values | **Variables**, beside **Serial** |
| See printed numbers as curves | **Plot**. `Serial.print("temp:")` before a number names its curve |
| Undo and redo | `Ctrl` `Z`, `Ctrl` `Y`. Each file has its own history |
| Turn lines into comments | `Ctrl` `/` |
| Find, or find and replace | `Ctrl` `F`, `Ctrl` `H`. `Enter` goes to the next match, `Shift` `Enter` back, `Esc` closes |
| Brackets and quotes | They close themselves. Type one over a selection to put it round it |
| Move or copy a line | `Alt` `Up` or `Down`, with `Shift` to copy. `Ctrl` `Shift` `K` deletes it |
| Select a line, or the next same word | `Ctrl` `L`, `Ctrl` `D` |
| Indent or take back | `Tab` and `Shift` `Tab`, or `Ctrl` `]` and `[` |
| Get names and help while typing | Type two letters, a dot or `(`. `Enter` or `Tab` takes a name, `Esc` closes the list, `Ctrl` `Space` opens it |

**Run**, the simulator and every export use the saved code, so save first. The code is checked when you save, not while you type. Text that is not saved is kept on this computer if you close the tab, and the browser asks before it closes. The desktop app asks whether to save it.

Where a function wants a pin, the list shows the pins you have wired and the part on each.

While a sketch is stopped the circuit stands still, so you can point at pins and read their voltages.

A breakpoint stays with its line when you add or delete lines above it. One file can have up to 100,000 characters.

Problems are listed under the code with their line. Click one to go there. Some are about the wiring, such as a pin that is used in the code but not connected on the board.

#### Libraries and `.hex` files

The editor understands the C++ that most sketches use, including functions, arrays, structs, classes, pointers and `String`. Numbers have the same size as on a real Nano, so an `int` overflows at 32,767 here too. These libraries are included: Wire, Servo, EEPROM, SPI, LiquidCrystal_I2C, Adafruit_SSD1306, Adafruit_SH110X (the SH1106), Adafruit_ST7735, Adafruit_ST7789, Adafruit_ILI9341, RTClib, BH1750, and the Adafruit libraries for BME280, BMP280, AHTX0, SHT31, MPU6050, INA219 and ADS1X15, plus DHT, OneWire, DallasTemperature, LiquidCrystal, TM1637Display, LedControl, Keypad, Stepper, Adafruit_NeoPixel, HX711, max6675, Adafruit_MAX31855, Adafruit_MCP3008, Adafruit_MCP23X17, Adafruit_MCP4725 and PCF8574. Templates, inheritance, `long long`, timer interrupts and direct register access are not.

For other libraries, compile in the Arduino IDE with **Sketch > Export compiled binary** and load the `.ino.hex` file. That runs the real machine code.

#### Parts that answer a program

Digital pins, pull-ups, PWM, analog inputs, timers, interrupts, EEPROM, serial and SPI work either way, and so do a distance sensor, a servo, a passive buzzer and these I2C devices:

| Device | Address |
|---|---|
| SSD1306 and SH1106 displays, 128 x 64 | `0x3C` |
| 1602 LCD with I2C backpack | `0x27` |
| DS1307 and DS3231 clocks | `0x68` |
| BH1750 light sensor | `0x23` |
| BME280 and BMP280: temperature, air pressure, humidity | `0x76`, Adafruit boards `0x77` |
| AHT20 and SHT31: temperature and humidity | `0x38`, `0x44` |
| MPU6050: tilt and turning | `0x68` |
| INA219: current and voltage | `0x40` |
| ADS1115 and PCF8591: analog inputs | `0x48` |
| PCF8574 and MCP23017: more pins | `0x20` |
| 24LC64 and 24LC256: memory | `0x50` |
| MCP4725: a voltage output | `0x62` |

A device answers only when it is wired to A4 and A5 and has power, so this also tests your wiring. Many modules have a pin that changes the address, such as ADDR, SDO or AD0. That works here too, and the checks warn when two devices share one address. Other I2C devices do not answer.

#### Displays, sensors and motors

Displays work on any pins as well: character LCDs with four or eight data wires, the TM1637 clock display, an 8 x 8 matrix with a MAX7219, a bare MAX7219 scanning a seven-segment display (with its resistor from ISET to the supply), and seven-segment digits driven directly or one after the other. So do the line chips MAX485, MAX232 and MCP2551, the ICL7660 voltage inverter, the LM3914 bar driver and the CD4060 counter with its own oscillator. The trimmer on an LCD's contrast pin fades the letters in and out as on a real one. On your own board, turn it until they show. While the circuit runs, a change to the code takes effect when you save it. The AS5600, HMC5883L and TCS34725 boards answer on I2C.

Colour displays on SPI (ST7735, ST7789 and ILI9341) show what the program draws, the way up it draws it, from a sketch, a `.hex` file or a Python program that sends the bytes itself. The commands that start the display go over the pins one bit at a time, so a wrong wire is found and named. After that the pixels go to the display directly, because the circuit cannot be solved a million times per picture: the clock and data pins stand still, but the time passes as on a real board. The 1.8 inch ST7735 module is the kind with a black tab. If your colours are swapped or the picture is two dots off on the real one, try `INITR_GREENTAB` or `INITR_REDTAB`. Reading from these displays, touch and SD card slots are not simulated.

WS2812B strips show their colours. Give the strip a value to set the number of LEDs, 8 without one. The MCP3008 measures the board, thermocouple amplifiers (MAX6675, MAX31855) and the HX711 scale have a slider. The 25LC256 memory and the ADC0804 answer code that sets their pins. The MPR121 touch, CCS811 and SCD4x air quality, QMC5883P compass, BNO055 orientation and LSM6DS3 motion sensors are read at register level with `Wire`, and have sliders too; their makers' libraries are not included. The BNO055 gives angles, gravity and temperature, not quaternions.

Keypads and rotary encoders have buttons in the panel, joysticks have two sliders and are pressed with a click on the board. A 28BYJ-48 stepper motor shows its angle, and says when the steps come faster than it can follow. The ULN2003 driver board has that motor plugged in. ULN2003, ULN2803, L293D and SN754410 work as single chips too.

The TB6612FNG and DRV8833 boards drive DC motors both ways, brake them and let them run loose. The A4988 and DRV8825 stepper drivers count the pulses on STEP and show the angle of a motor with 200 steps for each turn, in the step size set by their mode pins. When they do nothing, the list of parts says why: RESET left open, no motor supply, or the driver switched off. Their motor has no weight here, so it never misses a step, and the current through it is not simulated. Name the net on VMOT after its voltage, for example `12V`.

DHT11, DHT22 and DS18B20 answer on any pin. A DS18B20 needs its 4.7k resistor to the supply here too.

These modules work with and without a sketch: soil moisture, MQ-2 and MQ-135 gas, LM35, TMP36, light and magnet sensors have a slider. Click a motion sensor (HC-SR501), obstacle sensor (FC-51), touch pad (TTP223), Hall switch (A3144) or reed switch on the board to trigger it. SRD relays switch their contacts when the coil gets enough voltage.

Sliders set what a sensor sees. The INA219 and the ADS1115 have none: they measure the simulated board itself. What the sketch prints appears in the panel, and you can send text back. The Nano is powered over USB. When a sketch switches pins very fast the simulation falls behind, and the panel shows by how much.

### Python

A Raspberry Pi Pico runs MicroPython, a larger Raspberry Pi runs ordinary Python. **Write code** starts with a program that fits your wiring. Everything in the table above works here too. A Pro Mini runs sketches like a Nano. A XIAO RP2040 runs MicroPython, and so do the NodeMCU and Wemos D1 mini, without Wi-Fi. Their analog input A0 is `ADC(0)` and takes 0 to 3.3 V.

| On | These libraries are included |
|---|---|
| A Pico | `machine`, `picozero`, `neopixel`, `dht`, `onewire`, `ds18x20`, `framebuf`, `asyncio`, `_thread` for the second core, `re`, `json`, `os` and files |
| A Pico, to copy to a real one as well | Displays: `ssd1306`, `sh1106`, `pico_i2c_lcd`, `gpio_lcd`, `tm1637`, `max7219`. Sensors: `bme280`, `ahtx0`, `sht31`, `bh1750`, `imu` (MPU6050), `ads1x15`, `ina219`, `hcsr04`, `hx711_gpio`. Others: `ds1307`, `pcf8574`, `mcp23017`, `rotary_irq_rp2`, `servo` |
| A Raspberry Pi | `gpiozero`, `RPi.GPIO`, `smbus2`, `spidev`, `w1thermsensor`, `RPLCD`, `mpu6050`, `ina219`, and from Adafruit `board`, `busio`, `digitalio`, `neopixel`, `adafruit_dht`, `adafruit_bme280`, `adafruit_ahtx0`, `adafruit_sht31d`, `adafruit_bh1750`, `adafruit_mpu6050`, `adafruit_ads1x15`, `adafruit_ssd1306` |
| A Raspberry Pi, from Python itself | `datetime`, `re`, `threading`, `asyncio`, `json`, `csv`, `logging`, `enum`, `dataclasses`, `itertools`, `statistics` and the usual small ones |

They are short versions with the same names. A program can write and read files. They are gone when you press **Restart**.

A program on a Raspberry Pi is over after its last line, and gpiozero lets go of its pins then. End it with `pause()` if buttons or lights should go on. On a Pico, timers and interrupts go on by themselves.

Wi-Fi, Bluetooth, PIO programs, UART devices, the camera and `match` are not simulated.

### Live bench (experimental)

The **Bench** tab under the code editor (or Ctrl+K, "Live bench") connects a real board on a USB port. It has been tested against recorded sessions and MicroPython on a computer, **not yet on a real board**.

It needs Web Serial, which Chrome and Edge on a computer have. Safari, Firefox and the macOS and Linux desktop windows do not, and the tab says so. Connecting sends nothing. Close Thonny or the Arduino IDE first, as only one program can use a port.

For a Raspberry Pi Pico with MicroPython:

- **Run on board** stops what the board is doing, restarts MicroPython and runs the program in the editor from memory. Nothing is stored.
- **Stop** sends Ctrl+C.
- **Save as main.py** replaces the `main.py` on the board, which then runs at every power-up. Press it twice.

Libraries your program imports, such as a display driver, must already be on the board. The simulator has its own; the board does not get them from here.

For any board, **Monitor** shows what it prints, and the field below sends a line to it. The arrow keys in that field bring back earlier lines, and the output can be saved as a text file or cleared. Arduino sketches cannot be uploaded from here; upload with the Arduino IDE, close its serial monitor, then connect.

**Compare** sets what the board printed beside what the simulator printed, line by line from the start, and draws the numbers as curves: solid for the board, dashed for the simulator. Lines that differ are marked. Numbers within 5 % count as the same. Run the program in the simulator too. **Clear** starts the board's side again.

### What to expect

A sketch from the editor runs at about the speed of a real Nano, but not exactly. Use a `.hex` file when microseconds matter.

Models are generic. Digital parts react one time step late. Parts without a model are listed, and results around them are incomplete. The Part panel says **not simulated** for those. Logic chips follow their function tables, but not their delays or output currents. Use it to check logic and rough currents.

Voltage regulators need a real input here. The list of parts shows what each one gives and how much heat it makes, and warns when the input is too low or too high, when it is at its current limit, and when it needs a heat sink. The numbers are typical ones from the data sheets, for a part in free air at 25 °C. When the power comes in through a connector and the net has no voltage in its name, a supply that is high enough is assumed and a note says which. Name the net `9V`, for example, to try your own.

## Real part values

A resistor marked 1k may measure 950 or 1050 ohm, and a cheap electrolytic is often further off. **Tools > Real part values** simulates your circuit with values off by the usual tolerance, first one at a time and then all in the worst direction for each net. The table gives the range each net can end up in and names the part that matters most. If the range is too wide, buy that part with a tighter tolerance.

It assumes 5 % for resistors and supplies and 20 % for capacitors. Chips, transistors and LEDs are not varied, so real spread can be wider.

## Parts drawer

**Tools > Parts drawer** compares the board with the parts you own. Type how many you have, and it lists what is missing. **Shopping list** saves that as a CSV file. If you have no 1k resistor but some 1.1k, it offers those. It suggests values within 10 %, and never a capacitor rated for a lower voltage.

To add parts that are not on this board, click one in the library and fill in **In my drawer**. When the board is finished, **I built it** takes its parts out. The drawer is stored on this computer and shared by all projects.

## Wires to cut

**Tools > Wires to cut** lists every jumper, and every lead to a part on the case, with its length and colour, so you can cut them all before you solder. The length runs from hole to hole, plus 3 mm to strip at each end. Red and orange are kept for supplies and black for ground. `Ctrl K`, **Copy the wire list**, puts the list on the clipboard. **Sheet to cut on** draws them in true size: print it at 100 %, check that the test line measures 50 mm, lay the wire on it and cut.

## Build

Steps go from low parts to tall ones, then bridges, wires and tests. The board flips by itself. Progress is saved with the project.

The first step lists the wire you need. Each part says which leg goes in which hole and how to recognise it: the stripe on a capacitor, the ring on a diode, the notch on a chip. The printed build guide has the same notes.

`N` goes to the next step that is not done. **Mark all earlier steps done** ticks everything before the current one, for a board you already started. **Reset** clears the ticks on the second press.

Tick **Read each step aloud** to keep your eyes on the board. A foot pedal or a presentation remote works too: Page Down marks a step done and goes on, Page Up goes back.

The last steps are measurements. Type what your meter shows. A right reading ticks the step. After a wrong one, **Find the fault** takes your readings to the fault finder.

## Fault finder

**Tools > Fault finder** lists each net, where to put the red probe and what a good board reads. Type what you measure, or tick **moves** when the reading keeps changing.

It then tries every bad joint, reversed diode, wrong resistor and solder bridge in the simulator. It lists the ones that give your readings and says which net to measure next. It assumes one fault at a time. **Redo** beside a result takes you back to the soldering step of that part.

## Compare with a photo

**Tools > Compare with a photo** lays a picture of your board over the plan.

1. Take the photo from straight above, in even light, with all four corners visible.
2. Say which side it shows and drag the four marks onto the corner holes. **Turn** moves the labels round if the photo is rotated.
3. Fade between plan and photo with the slider, and go through the list. It cuts out every place where solder has to join holes and every place where two nets are close.

On a solder side photo of a perfboard the app also compares each of those places with your pin joints and with the bare board next to it. A gap where no solder shows, or something that looks like solder between two nets, gets a red ring and moves to the top of the list. It is a colour comparison: glare and shadow can set it off, a cold or cracked joint looks fine to it, and it skips what a jumper covers. Stripboard is not marked, and neither is a photo where solder and board look too alike. Check every place yourself. The photo stays on your computer and is gone when you close the app.

## Print

The printer button, or `Ctrl P`, prints both sides of the board at true size, each on its own page. In the print dialog keep the scale at 100 %, not "fit to page", and lay the sheet on the board to check it. A board larger than A4 needs larger paper.

In the macOS app the sheets open in your default browser, which shows its print dialog. Set the scale to 100 % there.

**Wires to cut**, **Case and drilling** and the footprint of a part have print buttons of their own.

### Datasheet (PDF)

**Export > Datasheet (PDF)** asks for the project's name, and if you like a description, author and version. The PDF has a cover, parts, pinouts, the schematic, both sides of the board, the 3D view and the assembly steps, on a pale background that is cheap to print. With **Match real size** the board pages print 1:1 with a ruler to check against, over several pages for a large board. The headings, tables and steps can be selected and searched; labels inside the drawings cannot.

## Sharing a board

**Share a link** (in the **More** menu at the top, or Ctrl+K) makes a link that holds the whole project: parts, wiring, the program, your own parts and your build progress. Photos are left out. Nothing is uploaded. Everything is in the part of the address after `#`, which browsers do not send to a server. Anyone who has the link can read it, so do not share a program with a password in it.

Opening a link shows the board, its parts and its nets, read only. **Open a copy** adds it to your projects, next to the ones you have. No program runs until you open the copy and go to Simulate.

A link needs the page to be on the web. If you use the single file or the desktop app, the link points to `https://cvcvka5.github.io/perfwright-app/`, and works once the page is published there. A large project makes a long link, which some chat apps cut; export the file then.

## Back up and restore

Everything lives in this browser, so clearing its data clears your work. "Back up everything" (in Projects, or the Export menu) saves one file with all your projects and their versions, your own parts, saved blocks, the drawer, measured sizes and pin orders. "Restore a backup" reads it back, here or on another computer. It only adds: nothing you already have is overwritten, and restoring the same file twice changes nothing. Settings are not in the file.

## Version history

The clock button next to the project name (on a phone: search for "version") keeps the board under a name of your choosing. Do it before a change you might regret, such as moving to stripboard. Restore brings that board and its code back, and one Undo returns to where you were. **Open as new** starts a project from that version and leaves this one as it is. A project holds up to 30 versions, the oldest one making room for the next. They stay in this browser with the project and are not part of an exported file.

Route and Auto-place keep a version first, named "Before routing" or "Before auto-place", and say what they changed. The same window lists your recent changes, so you can undo back to any of them.

## 3D view

**3D** in the toolbar shows the board as a solid: parts at the height the checks use, pin joints, solder bridges and jumpers. Jumpers are on the solder side, where the build steps put them. A part taller than the height limit of the project is tinted red.

| To | Mouse | Touch | Keys |
|---|---|---|---|
| turn | drag | one finger | arrows |
| move | right or middle drag, or `Shift` + drag | two fingers | `Shift` + arrows |
| zoom | wheel | pinch | `+`, `-` |
| pick a view | **Top**, **Solder side**, **Reset** | the same buttons | `1`, `2`, `0` |

**Picture** saves what you see as a PNG. **Export .glb** saves the board as a glTF model, one object for each part, at true size, for Blender or an online viewer. **Export .step** saves the board and its parts as simple solids at true size, for drawing a case in CAD.

**Export > STEP model of the board** is the one to use in CAD. It has boxes only, without pins above the board, wires or colour.

The shapes are simple on purpose. A module is drawn inside the body size the catalogue states, so a module that overhangs its pins on your desk can look smaller here. A browser without WebGL says so, and the .glb export still works.

## Import and export

**Import** takes a Perfwright project (`.json`), a KiCad schematic (`.kicad_sch`, KiCad 6 and newer) or a KiCad netlist (in KiCad: File > Export > Netlist). Parts are matched by part number, symbol and pin name. Anything without a match is listed and left out. Describe it under **Yours**, using its KiCad value as the name, and import again.

A schematic is read directly, so there is nothing to export first. If it has sheets in other files, choose all the `.kicad_sch` files together, or a zip of the project folder. A missing sheet is named. Wires, junctions, local, global and hierarchical labels, power symbols, buses and no-connect marks are followed as KiCad follows them. Annotate the schematic first. A bus that has another name inside a sheet than outside is matched wire by wire, in order. If the two have different widths, the import is refused. Schematics of KiCad 5 (`.sch`) have to be saved with a newer KiCad. The drawing itself is not taken over, only parts and connections.

**Changed the schematic?** Import it, or export the netlist and import that, with the board open. If at least half of its parts are already there, Perfwright asks whether to update the board or start a new project. An update keeps your placed parts and hand-laid copper, takes new values, places new parts and routes again. Parts are matched by KiCad's own id of the symbol, so renumbering the schematic keeps them where they are. Without an id they are matched by reference, such as R1. Connections the netlist no longer has are listed. A part that now is something else is placed again. A part that left the netlist stays, and is named so you can delete it. Connections come from the netlist, so wiring you added between two netlist parts is replaced. Ctrl+Z undoes the whole update.

Older symbol names such as `CONN_4X2`, `CRYSTAL` or `FUSE` are recognised, and a 74LS or 74HCT chip is placed as the 74HC part with the same pins, with a note to check the voltage levels.

It also takes a project from [Wokwi](https://wokwi.com), as the downloaded `.zip` or as `diagram.json` together with `sketch.ino`. Breadboards disappear: whatever they connect becomes a net. An Arduino Uno becomes a Nano, which has the same chip and fits on a perfboard. The sketch comes along and runs in Simulate. Files can also be dropped onto the window.

| Export | For |
|---|---|
| Project JSON | backup, sharing |
| Build guide with pictures | a page to print or open on a phone at the bench: parts, wires, both sides of the board, and every step with a picture and a box to tick |
| Check report | text you can print or send |
| Arduino sketch | a program with your pin numbers that tests each connection |
| Python program | the same for a Raspberry Pi Pico in MicroPython, or for a Raspberry Pi in Python |
| BOM, shopping list, jumper list | CSV |
| Wire cut sheet 1:1 | cutting the jumpers to length |
| Netlist, SPICE | other tools |
| Board SVG or PNG, schematic SVG | pictures |
| STEP model of the board | drawing your own case in CAD: the board with its mounting holes, a box for each part's body and a block for each solder joint underneath. In millimetres, top of the board at Z = 0 |
| Print sheet 1:1 | both sides at true size. Print at 100 % and lay it on the board |

![The 555 blinker as a schematic](images/schematic.png)

## Making a printed circuit board

**Export > KiCad PCB** and **Export > Gerber files for a PCB** turn the circuit into a two-layer board. Parts, board size and mounting holes stay as you placed them. The copper is routed afresh, so your solder traces and jumpers are not copied. Parts on the case get pads where their leads land. A pin that hangs past the edge gets no pad. If it is connected, the export stops and names it, so move the part inside first.

Pads are 1.6 mm with a 1.0 mm drill, tracks 0.4 mm, vias 0.6 mm with a 0.3 mm drill, and copper of different nets stays at least 0.15 mm apart. The holes must be at least 2 mm apart. If a net finds no way, nothing is exported and the net is named.

Before ordering, open the files in KiCad or in your board maker's viewer. Check that each footprint fits the part you own, above all the drill sizes for thick leads and screw terminals. The files are checked by software; no board made from them has been built and tested.

## Layout and settings

The first visit opens a short tour of where to add parts, wire, check and build. `Esc` or **Skip tour** ends it, and **Show tour again** under Settings > Layout brings it back.

The icons at the left edge show and hide the parts library and the side panel, open search, projects and the demo circuits, leave only the board on screen, and open the settings.

| Keys | What it does |
|------|--------------|
| `Ctrl B` | Parts library |
| `Ctrl Alt B` | Side panel |
| `Ctrl .` | Only the board, and back |
| `Ctrl ,` | Settings |

On a Mac, use `Cmd` instead of `Ctrl`. Drag the inner edge of a side bar to change its width; double-click the edge to reset it.

Right-click to get a menu. On a part it rotates, duplicates, locks or removes it. On the empty board it has undo, the views, zoom and routing. On a part in the library or a panel tab it has what belongs to those. Anywhere else it ticks bars on and off, moves the parts library to the other side and resets the layout. Text boxes and the code editor keep the browser's own menu.

The settings page covers the theme, text size, spacing and accent colour, which bars are shown and on which side, hole numbers and part names, Auto and the routing style, the code text size, reading build steps aloud, and the letter for each tool. Search it by any word. A line marks what you have changed, and the arrow beside it puts the default back. The JSON button shows everything as text that you can edit or copy to another computer.

The progress strip is off until you turn it on under **Layout**. Right-click a part to **Rename** it; no two parts can share a name. In Code mode each board is a folder holding its program's files, and **Stop** ends a run while **Pause** only holds it. With **Erase** chosen, hold the button and sweep over everything you want gone.

**Simple layout**, under Settings > Layout or the Layout menu, puts away the icon bar, progress strip, status bar and zoom buttons. It leaves your own choices as they were, so turning it off brings them back.

The icon bar, resizing and hiding are for windows wider than a phone. Settings stay in this browser and are not part of a backup.

## Using it without a network

The single file `index.html` works from your disk as it always has. A copy on a web server (the folder `dist/web` after a build) also keeps itself in the browser, so it opens without a network and can be installed from the browser's menu.

## Shortcuts

| Key | |
|---|---|
| `N`, `R`, `Del` in Schematic | label a pin, turn a symbol, delete |
| `Ctrl`/`Cmd` + `K`, `O`, `S`, `Z`, `Y` | search, projects, save to a file, undo, redo |
| `V`, `T`, `J`, `M`, `E` | select, solder trace, jumper, mounting hole, erase |
| `R`, arrows, `Del` | rotate, move one hole, remove |
| `F`, `O` | turn the board over, turn the view a quarter |
| `L` | keep in place, or free to move |
| `Ctrl`/`Cmd` + `D`, `C`, `X`, `V`, `A` | duplicate, copy, cut, paste, select all |
| `Ctrl`/`Cmd` + wheel, middle drag | zoom, pan |
| Right click | menu for what is under the pointer |
