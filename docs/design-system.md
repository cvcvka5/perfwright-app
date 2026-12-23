# Design system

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

- Corners: `--r-s` (8px) for buttons and fields, `--r` (10px) for cards and panels.
- Text: IBM Plex Sans 13px. Smaller sizes are 12px and 11px.
- Controls are 34px high.
- `--ruler-room` (18px) is the space kept round the board for the hole numbers, in IBM Plex Mono and `--m`.
- A dashed frame in the board-label yellow (`#ffe9ad`) marks a part kept in place.
- Icons: Lucide outlines, 18px, 1.8 stroke, in the colour of the text.

## Behaviour

- One primary button in a group: the thing most people came to do.
- Every control has a text or an `aria-label`.
- A change that replaces work asks first or can be undone.
- Panels must still work on a phone, one at a time under the board.
