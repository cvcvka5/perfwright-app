# Security

## Supported versions

Fixes go into the newest release only.

## Report a problem

Please do not open a public issue. Use [Report a vulnerability](https://github.com/cvcvka5/perfwright-app/security/advisories/new) on the Security tab. If that page is not available, open an issue that only asks for a private contact, without details.

Include the version, what happens and how to repeat it. A project file that triggers it helps most.

## What matters here

Perfwright opens files that other people made, and that is the main way in: a `.json` project or `.net` netlist that runs code, escapes into the page, or makes the desktop app read or write files you did not choose. Those are the reports to send.

The page makes no network requests and has no accounts, so there is no server side.

A wrong pinout or a missed electrical fault is a [normal issue](https://github.com/cvcvka5/perfwright-app/issues/new/choose), even though it can cost you a part.
