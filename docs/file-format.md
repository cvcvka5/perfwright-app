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
| `parts[].ref` | Letters and a number, such as `U1`. Unique |
| `parts[].id` | Part id from the catalogue, or `own-…` |
| `parts[].x`, `y` | Hole of pin 1. `(0, 0)` is top left, seen from the component side |
| `parts[].rot` | Quarter turns clockwise, 0 to 3 |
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
| `board.mounts[]` | Mounting holes for M3 screws, as `[x, y]`. The eight holes around each one stay free. Up to 40 |
| `routes.cuts[]` | Stripboard only: `{ x, y }`, holes where the strip is cut. With `between: true` it is a knife cut between `x` and `x + 1` |
| `manual` | Laid by hand, so the router leaves it alone |
| `pinouts` | Parts whose pins sit in another order than in the catalogue: by part id, the usual number of the pin in each place, such as `[2, 1, 3, 4]` |
| `done` | Build steps ticked off |
| `ran` | Fingerprint of the circuit that was last simulated |
| `readings` | Meter readings by net: a voltage, or `"moving"` |
| `sketch` | The program, as text: an Arduino sketch or Python, as the board needs it |
| `enclosure` | The case plan: `box` (`1590A`, `1590B`, `125B`, `1590N1`, `1590BB`, `1591B`, `1591C`, `1591D` or `custom`); for `custom` a `size` of `{ l, w, h, wall }` in mm |
| `enclosure.board` | `{ face, x, y }`: the board is fixed to the `lid` or behind the `top`, shifted from its middle in mm. `turn: true` turns it a quarter |
| `enclosure.place` | By part reference: `{ face, x, y }`, with `face` one of `top`, `lid`, `front`, `back`, `left`, `right`, and `x`, `y` in mm from the middle of the face, seen from outside (right and down). `d` sets the hole diameter |
| `own` | Parts described by the user, in the form `makeOwn` in `src/core/parts.mjs` takes |

A block is saved in the same form.
