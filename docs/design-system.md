# Design system

Colours are named in `:root`, so the light theme only changes the names; a rule that writes a colour out needs its own line in the light block at the end of `app.css`. A screen that is always dark gets `class="dark"`. Every text size is written as `calc(Npx * var(--text, 1))`.

The values live in `:root` at the top of `src/ui/app.css`. Use the name, not the number. A test fails if a shared colour or radius is written out again.

## Colour

| Name | Value | For |
|---|---|---|
| `--bg` | `#0e1116` | The page behind everything |
| `--s1`, `--s2`, `--s3` | `#151a22`, `#1c232d`, `#252e3a` | Surfaces: panel, control, control under the pointer |
| `--line` | `#2b3542` | Borders and dividers |
| `--t`, `--m` | `#e8eef6`, `#9aa9bc` | Text and quieter text |
| `--a`, `--a-ink` | `#f0b94b`, `#201503` | The one accent and the text on it |
| `--copper` | `#d9874a` | Copper |
| `--ok`, `--warn`, `--bad`, `--info` | green, amber, red, blue | Findings, always with an icon so colour is not the only sign |

## Shape and type

- Corners: `--r-s` (8px) for buttons and fields, `--r` (10px) for cards, panels and grouped controls, `--r-l` (12px) for dialogs and floating bars, `--r-xs` (6px) for chips and thumbnails. A test fails on any other radius.
- Text: IBM Plex Sans 13px. Smaller sizes are 12px and 11px. Headings: 19px gallery title, 16px card title, 15px brand, 14px for the command box and the current step. The scale is closed: a test fails on any other size, half sizes included.
- Buttons are 34px high, or 28px inside a grouped control, a menu or a dense list. Only navigation (tab bars, the side rail, the part categories) and the step controls in Build are larger. A test fails on any other height.
- Scripts take colours from `INK` (`src/ui/app/state.js`), which reads the stylesheet.
- `--ruler-room` (18px) is the space kept round the board for the hole numbers, in IBM Plex Mono and `--m`.
- A dashed frame in the board-label yellow (`#ffe9ad`) marks a part kept in place.
- Icons: Lucide outlines, 18px, 1.8 stroke, in the colour of the text.

## Behaviour

- One primary button in a group: the thing most people came to do.
- Every control has a text or an `aria-label`.
- A change that replaces work asks first or can be undone.
- Panels must still work on a phone, one at a time under the board.
- At 1440, 1280 and 390px wide, every visible control has a name and no label is cut off. Text that may be shortened ends in an ellipsis.
- In a list, the same action sits at the same edge on every row.

The last two are checked on the drawn page (`test/ui/design-rules.py`).
