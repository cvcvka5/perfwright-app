# Contributing

Thank you for helping. Small things count: a wrong pinout, a missing part, a confusing sentence.

## Ways to help

| I want to | Go to |
|---|---|
| Report a bug or a wrong pinout | [New issue](https://github.com/cvcvka5/perfwright/issues/new/choose) |
| Add or fix a part, no programming needed | [Adding parts](docs/adding-parts.md) |
| Improve the documentation | Edit the file and open a pull request |
| Fix a bug | Open a pull request. Mention the issue if there is one |
| Add a feature | Open an issue first, so we agree on it before you spend time |

Issues labelled `good first issue` are a good start.

## Set up

You need [Node.js](https://nodejs.org) 20 or later and [Rust](https://rustup.rs) 1.92 or later. Linux, Windows and macOS all work.

```sh
git clone https://github.com/cvcvka5/perfwright.git
cd perfwright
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
| `npm run check` | All tests. Run this before a pull request |
| `npm run catalog` | Regenerates the part catalogue |
| `npm run app` | Builds the desktop app for your system |

## Finding your way

Read [Architecture](docs/architecture.md) first. It is short. Some usual starting points:

| Task | Where |
|---|---|
| A new electrical check | `erc` in `src/core/engine.mjs`, test in `test/engine.test.mjs` |
| A new text recipe | `generate` in `src/core/engine.mjs` |
| A model for a part in the simulator | `src/core/sim.mjs`, and `sim/src/lib.rs` for a new kind of element |
| A new export | `exportAs` in `src/ui/index.html` and the menu in `src-tauri/src/main.rs` |
| How a part is drawn | `src/core/art.mjs` |

## Pull requests

- One topic per pull request.
- A behaviour change comes with a test. A bug fix comes with a test that failed before.
- Do not weaken a test to make it pass.
- Describe changes a user notices under `## [Unreleased]` in `CHANGELOG.md`.
- Part data needs a link to the maker's datasheet.
- Add a screenshot when the look changes.
- Use a commit message that says what the change does: "Check that capacitors are rated for their net".

Keep to the style around you: plain JavaScript, no new runtime dependencies without discussion, comments that say why.

Write for someone at a workbench: short sentences and everyday words, no jargon where a plain word exists.

By contributing you agree that your work is licensed under [Apache-2.0](LICENSE), and to follow the [code of conduct](CODE_OF_CONDUCT.md).
