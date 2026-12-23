# Contributing

Thank you for helping. Small things count: a wrong pinout, a missing part, a confusing sentence.

## Ways to help

| I want to | Go to |
|---|---|
| Report a bug or a wrong pinout | [New issue](https://github.com/cvcvka5/perfwright-app/issues/new/choose) |
| Add or fix a part, no programming needed | [Adding parts](docs/adding-parts.md) |
| Improve the documentation | Edit the file and open a pull request |
| Fix a bug | Open a pull request. Mention the issue if there is one |
| Add a feature | Open an issue first, so we agree on it before you spend time |

Issues labelled `good first issue` are a good start.

## Set up

You need [Node.js](https://nodejs.org) 22 or later and [Rust](https://rustup.rs) 1.92 or later. Linux, Windows and macOS all work.

```sh
git clone https://github.com/cvcvka5/perfwright-app.git
cd perfwright-app
npm ci
rustup target add wasm32-unknown-unknown
npm run dev
```

Open <http://localhost:5173>. The page reloads when you save a file in `src/`. After a change in `sim/`, run `npm run sim`.

For the browser tests, also:

```sh
pip install playwright && playwright install chromium
```

For the desktop app, install the [system packages Tauri needs](https://v2.tauri.app/start/prerequisites/), then run `npm run app:dev`.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Development server with reload |
| `npm run build` | Writes `dist/index.html` |
| `npm test` | Tests the core, needs no browser |
| `npm run test:sim` | Tests the simulator |
| `npm run test:ui` | Builds the page and uses it in Chromium |
| `npm run format` | Formats the code, so nobody has to think about it |
| `npm run lint` | Finds unused and unknown names, and unformatted files |
| `npm run check` | Lint and all tests. Run this before a pull request |
| `npm run docs` | Updates the list of files in the architecture page |
| `npm run catalog` | Regenerates the part catalogue |
| `npm run app` | Builds the desktop app for your system |

## Finding your way

**One job, one place** is the design principle here. Every file does one job and names it in its first line. Every rule, value and feature is written down once. Read [Architecture](docs/architecture.md) for the list of files; it is short. Some usual starting points:

| Task | Where |
|---|---|
| A new board or electrical check | `drc` or `erc` in `src/core/checks.mjs` |
| A circuit from a sentence | one entry in `RECIPES` in `src/core/recipes.mjs` |
| What a net name or a value means | `src/core/names.mjs` |
| A model for a part in the simulator | `src/core/sim.mjs`, and `sim/src/lib.rs` for a new kind of element |
| How a part is drawn | `src/core/art.mjs` |
| A new export | one entry in `src/ui/app/exports.js`, and the menu in `src-tauri/src/main.rs` |
| A new Smart tool | one `addTool` in `src/ui/app/smart-tools.js`, or a file of its own if it needs a panel |
| A new panel | one `addPanel` in a new file, listed in `src/ui/app/order.mjs` |

Colours, corners, type and button rules are in the [design system](docs/design-system.md).

Before you add something, search for it. If the rule exists, use it from there. If two places need it, move it to where both can reach it.

## Pull requests

- One topic per pull request.
- A behaviour change comes with a test. A bug fix comes with a test that failed before.
- Do not weaken a test to make it pass.
- Describe changes a user notices under `## [Unreleased]` in `CHANGELOG.md`.
- Part data needs a link to the maker's datasheet.
- Add a screenshot when the look changes.
- Use a commit message that says what the change does: "Check that capacitors are rated for their net".

Plain JavaScript, no new runtime dependencies without discussion, comments that say why.

Write for someone at a workbench: short sentences and everyday words, no jargon where a plain word exists.

By contributing you agree that your work is licensed under [Apache-2.0](LICENSE), and to follow the [code of conduct](CODE_OF_CONDUCT.md).

The pictures in the README are taken from the app: `npm run build && python3 scripts/shots.py`.
