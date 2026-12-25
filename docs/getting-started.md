# Getting started

This takes a 555 LED blinker from idea to solder.

## 1. Get a circuit

Type `555 blinker 2 Hz` in the box at the top right and press **Build**. The parts are placed and wired. The panel on the right explains the values it picked.

You can also:

- pick a **demo**
- drag parts from the library. With **Auto** on, a part arrives with its power, helper parts and wiring
- **import** a KiCad netlist (`.net`)

## 2. Look around

The board is shown from the component side. **Solder side** flips it, mirrored the way you will see it when you turn the real board over. **Schematic** shows the same circuit as symbols.

Click a part for its pinout and value. Drag it to move it. `R` rotates it, `Del` removes it, `Ctrl`/`Cmd` + `Z` undoes.

## 3. Check it

**Checks** starts with a verdict. Anything it finds says which part it is about. Click it to see that part on the board. Some warnings can add the missing part for you.

## 4. Simulate it

Open **Simulate**. The LED blinks. Click a net to plot it. Buttons, switches and knobs on the board work too.

## 5. Solder it

Open **Build**. Each step highlights one part, bridge or wire. Mark it done and go to the next with `Enter`. Low parts come first, so the board lies flat.

The last steps are measurements: what must not beep before you connect power, and what each net should read afterwards.

## 6. If it does not work

Open **Tools > Fault finder** and type what your meter shows. Two or three readings are often enough for it to name the likely joint.

Next: the [user guide](user-guide.md).
