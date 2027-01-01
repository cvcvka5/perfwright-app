// What the command line and the MCP server can do with a project file: search parts, check, route and export.
// Reading and writing files happens only here; the core stays the same as in the page.
import { readStock } from '../core/stock.mjs';
import { withRoutes } from '../core/doc.mjs';
import { catalog, loadProject, projectText, readInput, writeNew } from './project.mjs';
import { drc, erc, lvs } from '../core/checks.mjs';
import { notIgnored } from '../core/ignore.mjs';
import { route, ROUTE_PROFILES } from '../core/route.mjs';
import { exportBom, exportNetlist, exportReport, exportShopping, exportSpice, exportWires } from '../core/exports.mjs';
import { datasheet } from '../core/datasheet.mjs';
import { drillSheet } from '../core/enclosure.mjs';
import { exportSketch } from '../core/sketch.mjs';
import { exportPython } from '../core/pystarter.mjs';
import { guide } from '../core/guide.mjs';
import { guidebook } from '../core/guidebook.mjs';
import { cutSheet } from '../core/cutlist.mjs';
import { schematic, printSheet } from '../core/schematic.mjs';
import { svg } from '../core/draw.mjs';
import { gerberFiles, kicadPcb } from '../core/pcb.mjs';
import { makeZip } from '../core/zip.mjs';
import { stepFile } from '../core/step.mjs';
import { buildScene } from '../core/scene.mjs';
import { glb } from '../core/gltf.mjs';

export { loadProject, writeNew };

export function searchParts(query = '', limit = 20) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  return catalog()
    .parts.filter(p => {
      const text = `${p.id} ${p.name} ${p.cat} ${p.fp}`.toLowerCase();
      return words.every(w => text.includes(w));
    })
    .slice(0, limit)
    .map(p => ({ id: p.id, name: p.name, kind: p.cat, package: p.fp, pins: p.pins.map(q => `${q.n}:${q.name}`) }));
}

export function checkProject(file) {
  const { cat, doc } = loadProject(file),
    wiring = lvs(doc, cat),
    findings = notIgnored(doc, [...drc(doc, cat), ...erc(doc, cat)]).map(({ sev, code, msg }) => ({
      severity: sev,
      code,
      message: msg,
    }));
  return {
    board: `${doc.board.cols} x ${doc.board.rows}`,
    parts: doc.parts.length,
    nets: doc.nets.length,
    wired: wiring.matched,
    open: wiring.opens.length,
    short: wiring.shorts.length,
    ok: !findings.some(f => f.severity === 'error') && !wiring.opens.length && !wiring.shorts.length,
    findings,
  };
}

// Routes every net and returns the project text with the new routes in it. Everything else in the file is kept.
export function routeProject(file, { profile } = {}) {
  if (profile && !Object.hasOwn(ROUTE_PROFILES, profile))
    throw new Error(`Unknown profile "${profile}". Choose one of: ${Object.keys(ROUTE_PROFILES).join(', ')}.`);
  const { cat, doc } = loadProject(file),
    made = route(doc, cat, { profile }),
    routed = withRoutes(doc, made.routes),
    kept = JSON.parse(readInput(file).replace(/^\ufeff/, ''));
  return {
    text: JSON.stringify({ ...kept, routes: routed.routes }, null, 1),
    failed: made.failed,
    stats: made.stats,
  };
}

const must = result => {
  if (result.error) throw new Error(result.error);
  return result;
};
const complete = result => {
  if (result.failed.length)
    throw new Error(`No room to route ${result.failed.join(', ')}. Move parts apart and export again.`);
  return result;
};

const drill = d => {
  if (!d.doc.enclosure) throw new Error('The project has no case yet.');
  return drillSheet(d.doc, d.cat, d.name);
};
const datasheetPages = d => {
  const pages = datasheet(d.doc, d.cat, { name: d.name, ...d.doc.info });
  return makeZip(pages.map((text, i) => ({ name: `datasheet-${i + 1}.svg`, text })));
};

export const FORMATS = {
  json: ['json', d => projectText(d)],
  bom: ['csv', d => exportBom(d.doc, d.cat)],
  shopping: ['csv', d => exportShopping(d.doc, d.cat, d.stock || [])],
  wires: ['csv', d => exportWires(d.doc, d.cat)],
  netlist: ['txt', d => exportNetlist(d.doc, d.cat)],
  spice: ['cir', d => exportSpice(d.doc, d.cat)],
  report: ['txt', d => exportReport(d.doc, d.cat)],
  step: ['step', d => stepFile(d.doc, d.cat, d.name)],
  glb: ['glb', d => glb(buildScene(d.doc, d.cat))],
  svg: ['svg', d => svg(d.doc, d.cat, {})],
  schematic: ['svg', d => schematic(d.doc, d.cat)],
  print: ['svg', d => printSheet(d.doc, d.cat)],
  cuts: ['svg', d => cutSheet(d.doc, d.name, d.cat)],
  drill: ['svg', d => drill(d)],
  datasheet: ['zip', d => datasheetPages(d)],
  guide: ['html', d => guidebook(d.doc, d.cat, guide(d.doc, d.cat).steps, d.name)],
  kicad: ['kicad_pcb', d => complete(kicadPcb(d.doc, d.cat)).text],
  gerber: ['zip', d => makeZip(complete(gerberFiles(d.doc, d.cat, 'board')).files)],
  sketch: ['ino', d => must(exportSketch(d.doc, d.cat, d.name)).text],
  python: ['py', d => must(exportPython(d.doc, d.cat, d.name)).text],
};

export function exportProject(file, format, stock) {
  if (!Object.hasOwn(FORMATS, format))
    throw new Error(`Unknown format "${format}". Choose one of: ${Object.keys(FORMATS).join(', ')}.`);
  const project = loadProject(file),
    [ending, make] = FORMATS[format];
  if (!project.doc.parts.length) throw new Error('The project has no parts yet.');
  return {
    ending,
    data: make({ ...project, ...(stock ? { stock: readStock(JSON.stringify(stock), project.cat) } : {}) }),
  };
}
