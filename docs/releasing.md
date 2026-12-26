# Releasing

`package.json` holds the version. The desktop app and the page read it from there.

1. Check that `## [Unreleased]` in `CHANGELOG.md` describes the changes, in words a user understands.
2. Set the version. New features raise the middle number, fixes the last one.

   ```sh
   npm run bump 1.30.0
   npm run check
   git commit -am "Release 1.30.0"
   ```

3. Merge to `main` through a pull request.
4. Run the **Release** workflow on `main` (Actions > Release > Run workflow).

The workflow builds for Linux, Windows and macOS, starts each app and lets it check itself, and only then publishes a release with the installers, the single-file page, checksums and the changelog entries of every version since the last release. If any system fails, nothing is published.

macOS runners use ten times as many Actions minutes as Linux ones on a private repository, and Windows runners twice as many. Pull requests therefore build macOS only when the desktop code itself changed.
