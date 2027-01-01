# Project file format

A project is a JSON file. Unknown fields are ignored. Anything invalid is refused with a reason, by `parseProject` in `src/core/project.mjs`.

```json
{
  "name": "Lamp",
  "format": 1,
  "board": { "cols": 30, "rows": 20 },
  "parts": [
    { "ref": "R1", "id": "res-quarter", "x": 5, "y": 5, "rot": 0, "value": "330" },
    { "ref": "D1", "id": "led-5mm", "x": 12, "y": 5 }
  ],
  "nets": [{ "name": "A", "pins": ["R1.2", "D1.1"] }],
  "routes": {
    "traces": [{ "net": "A", "cells": [[9, 5], [10, 5], [11, 5], [12, 5]] }],
    "wires": [{ "net": "A", "a": [9, 5], "b": [12, 5], "manual": true }]
  }
}
```

| Field | Meaning |
|---|---|
| `board` | Size in holes: 6 to 120 columns, 6 to 80 rows |
| `board.pitch`, `border`, `thickness` | Optional, in mm: hole spacing (1 to 10), edge beyond the outer holes (0.5 to 15) and board thickness (0.4 to 5). Left out when usual: 2.54, half the spacing, 1.6 |
| `parts[].ref` | Letters and a number, such as `U1`. Unique |
| `parts[].id` | Part id from the catalogue, or `own-…` |
| `parts[].x`, `y` | Hole of pin 1. `(0, 0)` is top left, seen from the component side. A part on the solder side is placed on the same component-side grid |
| `parts[].rot` | Quarter turns clockwise, 0 to 3, seen from the side the part is on |
| `parts[].side` | `"bottom"` for a part on the solder side. Left out on the component side. Its pins and its body are mirrored in x about its place `(x, y)` on the component side's grid: after the turn, a pin at `(dx, dy)` from `(x, y)` is at `(x - dx, y + dy)`. Any other value is ignored |
| `parts[].up` | `true` for a resistor or axial diode standing on end |
| `parts[].for`, `supply` | Set by Auto: the part this one was added for, or the rail it feeds |
| `parts[].uid` | Set by netlist import: KiCad's own id of the symbol, so a renumbered part is still found |
| `parts[].onCase` | `true` for a part mounted on the case. It takes no holes; `x`, `y` and `rot` are only used when it goes back on the board |
| `parts[].leads` | Case parts only: the pad of each flying lead, by pin number, such as `{ "1": [4, 17], "2": [6, 17] }`. A pin without an entry has no lead |
| `parts[].lead` | Case parts only: length of its leads in mm, 10 to 2000. Without it the length follows the case plan, or is 100 |
| `nets[].pins` | `ref.pin`. Pins count from 1 by position on the package |
| `routes.traces[].cells` | Neighbouring holes joined with solder |
| `routes.wires[]` | A jumper between two holes |
| `board.strip` | `true` for stripboard. Rows are strips |
| `board.bread` | `true` for a solderless breadboard. `cols` is 30 or 63 and `rows` is 18: rows 0, 1, 16 and 17 are the power rails, 3 to 7 are a to e, 10 to 14 are f to j, and the others have no holes. It cannot be stripboard, has no solder traces, and mounting holes are ignored |
| `board.mounts[]` | Mounting holes for M3 screws, as `[x, y]`. The eight holes around each one stay free. Up to 40 |
| `routes.cuts[]` | Stripboard only: `{ x, y }`, holes where the strip is cut. With `between: true` it is a knife cut between `x` and `x + 1` |
| `manual` | Laid by hand, so the router leaves it alone |
| `locked` | On a jumper: `routed` or `hand`, what it was before it was locked. Clearing and removing wires keep it |
| `colour`, `awg`, `amps` | On a net, or on a jumper that is on no net: the insulation colour (`black`, `red`, `orange`, `yellow`, `green`, `blue`, `white`, `violet`, `brown`, `grey`), the thickness (20, 22, 24, 26, 28 or 30) and the largest current expected. All optional |
| `pinouts` | Parts whose pins sit in another order than in the catalogue: by part id, the usual number of the pin in each place, such as `[2, 1, 3, 4]` |
| `measured` | Sizes you measured, by part id: `width`, `length` and `height` in mm, and `spacing` in holes where the pins form one or two rows. Such as `{ "ne555": { "spacing": 4, "width": 9, "length": 10, "height": 5 } }`. Optional |
| `done` | Build steps ticked off |
| `sheet` | Optional: how the schematic is drawn. Without it the drawing is automatic. It never says what is connected, `nets` does |
| `sheet.symbols` | `{ "R1": [x, y, turns] }`: where a symbol is, in drawing units from the top left (0 to 100000), and its quarter turns, 0 to 3 |
| `sheet.wires` | Pairs of pins of one net that are drawn with a line, such as `[["R1.2", "D1.1"]]`. A pair that is no longer on one net is dropped |
| `sheet.labels` | Pins whose wire was given the net's name by hand |
| `ran` | Fingerprint of the circuit that was last simulated |
| `readings` | Meter readings by net: a voltage, or `"moving"` |
| `programs` | The programs, as text, one per board that runs code: `{"M1": "…", "M2": "…"}`. Older files have a single `sketch`, which still opens and belongs to the first such board |
| `files` | The other files of a program, by board and name: `{"M1": {"motor.h": "…"}}`. Up to 20 a board; `.h`, `.hpp`, `.c`, `.cpp` and `.ino`, or `.py` |
| `enclosure` | The case plan: `box` (`1590A`, `1590B`, `125B`, `1590N1`, `1590BB`, `1591B`, `1591C`, `1591D` or `custom`); for `custom` a `size` of `{ l, w, h, wall }` in mm |
| `enclosure.board` | `{ face, x, y }`: the board is fixed to the `lid` or behind the `top`, shifted from its middle in mm. `turn: true` turns it a quarter |
| `enclosure.place` | By part reference: `{ face, x, y }`, with `face` one of `top`, `lid`, `front`, `back`, `left`, `right`, and `x`, `y` in mm from the middle of the face, seen from outside (right and down). `d` sets the hole diameter |
| `own` | Parts described by the user, in the form `makeOwn` in `src/core/parts.mjs` takes. `link`, optional, is the datasheet's web address |

A block is saved in the same form.

## Share links

A link carries one project file in the part of the address after `#`:

```
https://example.org/perfwright/#share=1.H4sIAAAA…
```

| Piece | Meaning |
|---|---|
| `#share=` | Marks a share link |
| `1.` | Version of the link format |
| the rest | The project file as UTF-8, compressed with gzip, in base64url without `=` |

It is read like any other project file. A link of more than 200 000 characters, or one that unpacks to more than 1 000 000 bytes, is refused.
