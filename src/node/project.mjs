// Project files on disk, as the command line and the MCP server read and write them. A file written here is read back
// with the page's own parser first, so whatever is saved opens in the web app.
import fs from 'node:fs';
import path from 'node:path';
import { makeCatalog } from '../core/doc.mjs';
import { ownUsed, parseWithOwn } from '../core/parts.mjs';
import { useParts } from '../core/measured.mjs';

const catalogText = fs.readFileSync(new URL('../catalog/catalog.json', import.meta.url), 'utf8');
// every project gets its own catalogue: its parts, sizes and pin orders must not leak into the next one
export const catalog = () => makeCatalog(JSON.parse(catalogText));

export function parseProjectText(text) {
  const cat = catalog(),
    { doc } = parseWithOwn(text, cat),
    name = typeof doc.name === 'string' && doc.name.trim() ? doc.name.trim() : 'board';
  delete doc.name;
  useParts(cat, doc);
  return { cat, doc, name };
}

export function loadProject(file) {
  if (typeof file !== 'string' || !file) throw new Error('Name the project file.');
  return parseProjectText(readInput(file));
}

export function readInput(file, encoding = 'utf8') {
  try {
    return fs.readFileSync(file, encoding);
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error(`There is no file ${file}.`);
    if (e.code === 'EISDIR') throw new Error(`${file} is a folder. Name a file in it.`);
    throw e;
  }
}

export function projectText({ cat, doc, name }) {
  const own = ownUsed(doc, cat),
    text = JSON.stringify({ name, ...doc, ...(own.length ? { own } : {}) }, null, 1);
  parseProjectText(text); // throws with the reason when the page would refuse it
  return text;
}

// Refuses to replace a file unless it is asked to.
export function writeNew(file, data, force) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  try {
    fs.writeFileSync(file, data, { flag: force ? 'w' : 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') throw new Error(`${file} is already there. Pick another name, or ask to overwrite it.`);
    throw e;
  }
}
