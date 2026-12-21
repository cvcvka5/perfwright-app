# Contributing

1. Add or update a test in `test/` for any behaviour change.
2. Run `npm test` and `npm run test:ui`.
3. Note user-visible changes in `CHANGELOG.md`.

To add a part, add one line to `src/catalog.txt`, run `npm run catalog`, and check the pinout against the datasheet.

## Releasing

Bump `version` in `package.json` and the version string in `src/ui.html`, add a changelog entry, run both test commands, tag `vX.Y.Z`, and attach `dist/index.html` to the release.
