# Command line and agents

The same router, checks and exports run without the page. You need [Node](https://nodejs.org) 22 or newer and a copy of this repository:

```sh
git clone https://github.com/cvcvka5/perfwright-app.git
cd perfwright-app && npm ci
node bin/perfwright.mjs help
node bin/perfwright.mjs --version
```

The project file is the one **Export > Project JSON** saves. The [file format](file-format.md) describes it.

```sh
node bin/perfwright.mjs check  board.json                 # rule, electrical and wiring problems
node bin/perfwright.mjs route  board.json -o routed.json  # route every net
node bin/perfwright.mjs export routed.json step           # one file: gerber, kicad, step, bom, guide, ...
node bin/perfwright.mjs parts  relay module               # search the parts catalogue
```

A file that is already there is not replaced unless you add `--force`. The exit status is 0 when all is well, 1 when a check finds an error or a net stays unrouted, and 2 when the command could not run, so a build script can stop on it. `check --json` prints the findings for another program to read.

## MCP server

`node bin/perfwright.mjs mcp` speaks the [Model Context Protocol](https://modelcontextprotocol.io) over standard input and output, so an agent can make projects that open in the web app. Point your agent at it with the full path:

```json
{
  "mcpServers": {
    "perfwright": { "command": "node", "args": ["/path/to/perfwright-app/bin/perfwright.mjs", "mcp"] }
  }
}
```

| Tool | What it does |
|---|---|
| `guide` | How to use the other tools |
| `search_parts`, `describe_part`, `list_library` | Parts, pins, demos, circuits and case boxes |
| `create_project` | A new project from a sentence, a demo, or parts and nets, placed and routed |
| `edit_project` | Parts, wiring, board, routes, code, case, schematic and more, as a list of operations |
| `import_project` | KiCad netlist or schematic, Wokwi diagram, share link |
| `inspect_project`, `check_project`, `route_project` | Read, check and route |
| `simulate_project`, `diagnose_board` | Run the circuit, its programs or a `.hex`, record a `.vcd` timeline; find faults from measured voltages |
| `export_project`, `share_link` | Write files; make a link that opens the project |

`simulate_project` and `diagnose_board` need the simulator built once with `npm run build`, which needs Rust. The live bench over USB, PNG and PDF export, the photo check, version history, breakpoints and view settings are only in the app.

The server reads and writes the files the agent names, with your permissions. It does not replace a file unless the agent asks to, except that `edit_project` without `out` saves back to the project it changed.

## Agent skill

[skills/perfwright/SKILL.md](../skills/perfwright/SKILL.md) tells an agent how to work with the server. If your agent has a skills folder, copy it there. Otherwise it can read the file as instructions; the server also serves it as `perfwright://guide`.
