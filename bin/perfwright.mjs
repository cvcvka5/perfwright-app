#!/usr/bin/env node
// The command line: node bin/perfwright.mjs help
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { FORMATS, checkProject, exportProject, routeProject, searchParts, writeNew } from '../src/node/api.mjs';

const HELP = `Usage: perfwright <command>

  check  <project.json> [--json]                  report rule, electrical and wiring problems
  route  <project.json> [-o file] [--profile p]   route the nets (profile: balanced, traces, ...)
  export <project.json> <format> [-o file]        write one file from the project
  parts  [words...] [--json]                      search the parts catalogue
  --version                                       print the version
  mcp                                             serve these to an agent over stdio (MCP)

Formats: ${Object.keys(FORMATS).join(', ')}.
A file that is already there is kept; add --force to replace it.
Exit status: 0 fine, 1 problems found or a net not routed, 2 the command could not run.`;

async function run(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      profile: { type: 'string' },
      force: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  const [command, ...rest] = positionals;
  if (values.version)
    return console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version);
  if (values.help || !command || command === 'help') return console.log(HELP);
  if (command === 'mcp') return (await import('../src/node/mcp.mjs')).serve();
  if (command === 'parts') {
    const found = searchParts(rest.join(' '), values.json ? Infinity : 40);
    if (values.json) return console.log(JSON.stringify(found, null, 1));
    return console.log(found.map(p => `${p.id}\t${p.name}`).join('\n') || 'No part matches.');
  }
  const [file, format] = rest;
  if (!file) throw new Error('Give the project file. See: perfwright help');
  if (command === 'check') {
    const result = checkProject(file);
    if (values.json) console.log(JSON.stringify(result, null, 1));
    else {
      console.log(
        `Board ${result.board}, ${result.parts} parts, ${result.nets} nets: ${result.wired} wired, ${result.open} open, ${result.short} short`,
      );
      for (const f of result.findings) console.log(`${f.severity}: ${f.message}`);
    }
    process.exitCode = result.ok ? 0 : 1;
  } else if (command === 'route') {
    const made = routeProject(file, { profile: values.profile }),
      out = values.out || file.replace(/(\.json)?$/i, '.routed.json');
    writeNew(out, made.text, values.force);
    console.log(`Wrote ${out}: ${made.stats.wires} jumpers, ${made.failed.length} nets not routed`);
    if (made.failed.length) {
      console.log(`Not routed: ${made.failed.join(', ')}`);
      process.exitCode = 1;
    }
  } else if (command === 'export') {
    if (!format) throw new Error(`Name the format: ${Object.keys(FORMATS).join(', ')}.`);
    const { ending, data } = exportProject(file, format),
      out = values.out || `${path.basename(file).replace(/\.json$/i, '')}-${format}.${ending}`;
    writeNew(out, data, values.force);
    console.log(`Wrote ${out}`);
  } else throw new Error(`Unknown command "${command}". See: perfwright help`);
}

run(process.argv.slice(2)).catch(e => {
  console.error(e.message);
  process.exitCode = 2;
});
