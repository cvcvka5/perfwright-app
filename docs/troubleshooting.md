# If something goes wrong

**My projects are gone.** They live in the storage of the app or browser you made them in. Look in the same one. Clearing site data or using a private window removes them. Exported `.json` files can be imported again.

**It says "Not saved".** The browser's storage is full or blocked. Export the project, then delete old ones from the project list.

**Windows or macOS refuses to start the app.** See [Installing](install.md). The builds are not signed with a paid certificate.

**The Linux window is blank or flickers.** This is usually WebKitGTK and the graphics driver. Start it with `WEBKIT_DISABLE_DMABUF_RENDERER=1 perfwright`.

**A net could not be routed.** Enlarge the board, move the parts apart, or choose "Fewest bridges" as the routing style. Then press Route.

**The simulator leaves a part out.** It has no model for it. The list at the top of Simulate names those parts.

**A pinout is wrong.** Please [report it](https://github.com/cvcvka5/perfwright-app/issues/new?template=part.yml) with a link to the datasheet.

**Something else.** [Open an issue](https://github.com/cvcvka5/perfwright-app/issues/new/choose) and attach the exported project. It has no personal data in it apart from the names you typed.
