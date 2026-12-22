// What several tests need.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCatalog } from '../src/core/doc.mjs';
import { generate } from '../src/core/recipes.mjs';

export const read = file => fs.readFileSync(new URL('../' + file, import.meta.url));
export const catalogFile = JSON.parse(read('src/catalog/catalog.json'));
export const cat = makeCatalog(catalogFile);

// a circuit made from a sentence
export const gen = text => {
  const made = generate(text, cat);
  assert.ok(made.ok, text);
  return made;
};
