// An MCP server over stdio, one JSON-RPC message a line, so an agent can make, change, test and export projects that
// open in the web app. The tools call the same core as the page.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { packShare, SHARE_ADDRESS } from '../core/share.mjs';
import { footprintSheet } from '../core/footprint.mjs';
import { FORMATS, checkProject, exportProject, routeProject, searchParts } from './api.mjs';
import { loadProject, projectText, writeNew, catalog, readInput } from './project.mjs';
import { applyOps, OPS } from './edit.mjs';
import { create, importFrom } from './create.mjs';
import {
  describePart,
  listLibrary,
  inspect,
  SECTION_NAMES,
  summary,
  explainPart,
  diagnose,
  drift,
  changes,
  drawer,
} from './inspect.mjs';
import { simulate } from './simulate.mjs';

const at = file => new URL('../../' + file, import.meta.url);
const VERSION = JSON.parse(fs.readFileSync(at('package.json'))).version;
const PROTOCOL = '2025-06-18';
const SKILL = 'skills/perfwright/SKILL.md';
const guideText = () => fs.readFileSync(at(SKILL), 'utf8');

const text = description => ({ type: 'string', description });
const flag = description => ({ type: 'boolean', description });
const object = description => ({ type: 'object', description });
const list = (description, items = { type: 'object' }) => ({ type: 'array', description, items });
const project = text('Path of a Perfwright project file (.json)');
const overwrite = flag('Replace the output file if it is already there');
const tool = (name, description, properties, required, run) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required },
  run,
});

const save = (file, state, force) => {
  writeNew(file, projectText(state), force);
  return { written: path.resolve(file) };
};
const link = async state => SHARE_ADDRESS + (await packShare(projectText(state)));

const TOOLS = [
  tool('guide', 'How to use these tools and the project format. Read this first.', {}, [], () => guideText()),
  tool(
    'search_parts',
    'Search the parts catalogue. Returns ids, packages and pin names.',
    { query: text('Words to look for, such as "esp32" or "relay module"'), limit: { type: 'integer' } },
    ['query'],
    a => searchParts(a.query, a.limit),
  ),
  tool(
    'describe_part',
    'One part in full: pins and where they sit, size in holes, whether it is simulated, how to wire it to a board.',
    { id: text('Part id from search_parts') },
    ['id'],
    a => describePart(a.id),
  ),
  tool(
    'list_library',
    'Built-in demos, circuits the text box can build, part words, boards, categories and case boxes.',
    { kind: text('demos, circuits, partWords, boardWords, categories, boxes or faces. All when left out') },
    [],
    a => listLibrary(a.kind),
  ),
  tool(
    'create_project',
    'Make a new project file that opens in the web app. Start from a description, a demo, or parts and nets (they are placed and routed for you). Without any of these the board is empty.',
    {
      out: text('Where to write the project, such as blinker.json'),
      name: text('Name shown in the app'),
      description: text('A sentence like the app text box takes, such as "555 blinker 2 Hz"'),
      demo: text('A demo from list_library'),
      parts: list('[{ "ref": "R1", "id": "res-quarter", "value": "330", "x"?, "y"?, "rot"?, "on_case"? }]'),
      nets: object('{ "GND": ["M1.GND", "D1.K"], "LED": ["M1.D13", "R1.1"] }; pins by number or name'),
      board: object('{ "cols", "rows", "kind": "perf" | "strip" | "bread" }'),
      ops: list('edit_project operations to run on the new project'),
      program: flag('Add a starter program for the board that runs code'),
      share: flag('Also return a link that opens the project in the web app'),
      overwrite,
    },
    ['out'],
    async a => {
      const { state, notes } = create(a);
      return {
        ...save(a.out, state, a.overwrite === true),
        ...(notes?.length ? { notes } : {}),
        ...summary(state),
        parts: inspect(state, ['parts']).parts.map(p => `${p.ref} ${p.name}`),
        ...(a.share ? { link: await link(state) } : {}),
      };
    },
  ),
  tool(
    'edit_project',
    `Change a project with a list of operations; all succeed or nothing is saved. Routes are redone when the circuit changes. Operations: ${Object.keys(OPS).join(', ')}. See the guide for their fields.`,
    {
      project,
      ops: list('[{ "op": "add_part", "id": "led-5mm" }, { "op": "connect", "pins": ["D1.A", "R1.2"] }]'),
      out: text('Save to another file and keep this one as it is'),
      route: flag('false: leave the routes alone'),
      overwrite,
    },
    ['project', 'ops'],
    a => {
      const state = loadProject(a.project),
        results = applyOps(state, a.ops, { reroute: a.route !== false }),
        file = a.out || a.project;
      return { ...save(file, state, !a.out || a.overwrite === true), results, ...summary(state) };
    },
  ),
  tool(
    'import_project',
    'Make a project from a KiCad netlist or schematic (also zipped), a Wokwi diagram.json or zip, or a share link.',
    {
      from: text('File path or share link'),
      out: text('Where to write the project'),
      sketch: text('Code that belongs to a Wokwi diagram'),
      update: text('An open project that a newer KiCad netlist or schematic updates, keeping its layout'),
      name: text('Name shown in the app'),
      overwrite,
    },
    ['from', 'out'],
    async a => {
      const { state, report } = await importFrom(a);
      return { ...save(a.out, state, a.overwrite === true), ...report, ...summary(state) };
    },
  ),
  tool(
    'inspect_project',
    `Read a project. "include" takes: ${SECTION_NAMES.join(', ')}. "explain" tells what one part does in this circuit, "compare_with" lists what changed against another project file.`,
    {
      project,
      include: list('Sections to return; summary, parts and nets when left out', { type: 'string' }),
      explain: text('A part reference'),
      compare_with: text('An older project file'),
      stock: list('Parts already owned: [{ "id", "value", "count" }]. Returns what is missing and close substitutes'),
    },
    ['project'],
    a => {
      const state = loadProject(a.project);
      if (a.explain) return explainPart(state, a.explain);
      if (a.compare_with) return { changes: changes(loadProject(a.compare_with), state) };
      if (a.stock) return { drawer: drawer(state, a.stock) };
      return inspect(state, a.include);
    },
  ),
  tool(
    'check_project',
    'Check a project: board rules, electrical rules and whether the routes match the nets.',
    { project },
    ['project'],
    a => checkProject(a.project),
  ),
  tool(
    'route_project',
    'Route every net of a project and write the routed project to a new file.',
    { project, out: text('Where to write the routed project'), profile: text('Router profile'), overwrite },
    ['project', 'out'],
    a => {
      const made = routeProject(a.project, { profile: a.profile });
      writeNew(a.out, made.text, a.overwrite === true);
      return { written: a.out, notRouted: made.failed, ...made.stats };
    },
  ),
  tool(
    'simulate_project',
    "Run the circuit and its programs in the app's simulator. Returns net voltages, LED, motor and relay currents, displays, servos, tones and serial output.",
    {
      project,
      seconds: { type: 'number', description: 'Circuit time, up to 30. Default 1' },
      inputs: object('Values from the start: {"SW1": true, "RV1": 0.8, "M2:cm": 40}. The result lists the names'),
      events: list('[{ "at": 0.5, "set": {"SW1": false}, "send": "text to the serial port", "board": "M1" }]'),
      programs: object('Code to try without saving it, by board reference'),
      watch: list('Nets or pins to report; all nets when left out', { type: 'string' }),
      board: text('Board that "hex", "timeline" and "real_serial" belong to; the first one when left out'),
      hex: text('Compiled .hex file to run on an ATmega328P board instead of its sketch'),
      timeline: text('Write every pin change and the I2C, SPI and serial bytes to this .vcd file (PulseView, GTKWave)'),
      real_serial: text('Serial output of the real board, to compare with the simulated one'),
      overwrite,
    },
    ['project'],
    async a => {
      const hex = a.hex && readInput(a.hex),
        { vcd, ...result } = await simulate(loadProject(a.project), { ...a, hex });
      if (vcd !== undefined) writeNew(a.timeline, vcd, a.overwrite === true);
      return { ...result, ...(a.timeline ? { timeline: a.timeline } : {}) };
    },
  ),
  tool(
    'diagnose_board',
    'For a built board: give the voltages you measured and get the likely faults. Or set "tolerance" to see what real part tolerances do.',
    { project, readings: object('{"OUT": 4.9, "THR": "moving"}'), tolerance: flag('Run the tolerance analysis') },
    ['project'],
    a => (a.tolerance ? drift(loadProject(a.project)) : diagnose(loadProject(a.project), a.readings)),
  ),
  tool(
    'export_project',
    `Write files from a project. Formats: ${Object.keys(FORMATS).join(', ')}, footprint (needs "part").`,
    {
      project,
      format: { type: 'string', enum: [...Object.keys(FORMATS), 'footprint'] },
      formats: list('Several formats at once; "out" is then a folder', { type: 'string' }),
      out: text('File to write, or a folder for "formats"'),
      part: text('Part id, for the footprint sheet'),
      stock: list('Parts already owned, for the shopping list: [{ "id": "led-5mm", "value": "", "count": 5 }]'),
      overwrite,
    },
    ['project', 'out'],
    a => {
      if (a.format === 'footprint') {
        const def = catalog().get(a.part);
        if (!def) throw new Error('"part" is a part id');
        writeNew(a.out, footprintSheet(def), a.overwrite === true);
        return { written: a.out };
      }
      if (!a.formats) {
        writeNew(a.out, exportProject(a.project, a.format, a.stock).data, a.overwrite === true);
        return { written: a.out };
      }
      const written = [],
        failed = {};
      for (const format of a.formats)
        try {
          const { ending, data } = exportProject(a.project, format, a.stock),
            file = path.join(a.out, `${format}.${ending}`);
          writeNew(file, data, a.overwrite === true);
          written.push(file);
        } catch (e) {
          failed[format] = e.message;
        }
      return { written, failed };
    },
  ),
  tool(
    'share_link',
    'A link that opens the project in the web app. The whole project travels inside the link.',
    { project },
    ['project'],
    async a => ({ link: await link(loadProject(a.project)) }),
  ),
];

const shown = () => TOOLS.map(({ run: _run, ...rest }) => rest);
const content = value => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }],
});
const failure = e => ({ content: [{ type: 'text', text: e.message }], isError: true });

const TYPES = { string: 'string', boolean: 'boolean', object: 'object', array: 'object', integer: 'number' };
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function checkArguments({ inputSchema }, args) {
  if (!plain(args)) throw new Error('The arguments are an object');
  const missing = inputSchema.required.filter(k => args[k] === undefined || args[k] === '');
  if (missing.length) throw new Error(`Missing: ${missing.join(', ')}`);
  for (const [key, value] of Object.entries(args)) {
    const wanted = Object.hasOwn(inputSchema.properties, key) && inputSchema.properties[key];
    if (!wanted)
      throw new Error(`Unknown argument "${key}". It takes: ${Object.keys(inputSchema.properties).join(', ')}`);
    if (typeof value !== (TYPES[wanted.type] || wanted.type) || (wanted.type === 'array') !== Array.isArray(value))
      throw new Error(`"${key}" must be of type ${wanted.type}`);
    if (wanted.type === 'integer' && !(Number.isInteger(value) && value > 0))
      throw new Error(`"${key}" must be a whole number above 0`);
  }
}

// The answer to one message, or null when it needs none. A tool that has to wait gives a promise.
export function answer(message) {
  const { id, method, params } = message || {};
  const reply = result => ({ jsonrpc: '2.0', id, result });
  const fail = (code, msg) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: msg } });
  if (typeof method !== 'string') return fail(-32600, 'Not a request');
  if (id === undefined) return null; // a notification
  if (method === 'initialize')
    return reply({
      protocolVersion: params?.protocolVersion || PROTOCOL,
      capabilities: { tools: {}, resources: {} },
      serverInfo: { name: 'perfwright', version: VERSION },
      instructions: 'Call guide first. Projects written here open in the web app with Open, or through share_link.',
    });
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: shown() });
  if (method === 'resources/list')
    return reply({
      resources: [
        { uri: 'perfwright://guide', name: 'Guide', mimeType: 'text/markdown' },
        { uri: 'perfwright://file-format', name: 'Project file format', mimeType: 'text/markdown' },
      ],
    });
  if (method === 'resources/read') {
    const file = { 'perfwright://guide': SKILL, 'perfwright://file-format': 'docs/file-format.md' }[params?.uri];
    if (!file) return fail(-32002, `No resource ${params?.uri}`);
    return reply({
      contents: [{ uri: params.uri, mimeType: 'text/markdown', text: fs.readFileSync(at(file), 'utf8') }],
    });
  }
  if (method === 'tools/call') {
    const found = TOOLS.find(t => t.name === params?.name);
    if (!found) return fail(-32602, `Unknown tool ${params?.name}`);
    const args = params.arguments || {};
    try {
      checkArguments(found, args);
      const result = found.run(args);
      if (typeof result?.then !== 'function') return reply(content(result));
      return result.then(
        value => reply(content(value)),
        e => reply(failure(e)),
      );
    } catch (e) {
      return reply(failure(e));
    }
  }
  return fail(-32601, `Unknown method ${method}`);
}

export function serve(input = process.stdin, output = process.stdout) {
  const send = message => message && output.write(JSON.stringify(message) + '\n');
  // one at a time, in the order asked: two changes to one file must not cross
  let last = Promise.resolve();
  readline.createInterface({ input }).on('line', line => {
    if (!line.trim()) return;
    last = last.then(async () => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Not JSON' } });
      }
      try {
        send(await answer(message));
      } catch (e) {
        send({ jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32603, message: e.message } });
      }
    });
  });
}
