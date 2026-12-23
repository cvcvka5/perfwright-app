// Parts you can trust: your own measurements, the 1:1 footprint sheet, the issue link and the datasheet marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addConductor } from '../src/core/copper.mjs';
import { addPart, makeCatalog, newDoc, partDef, pinHoles, PITCH } from '../src/core/doc.mjs';
import { footprintSheet } from '../src/core/footprint.mjs';
import { extract, insertBlock } from '../src/core/group.mjs';
import { measurable, measuredDef, setMeasured, sizeOf, useParts } from '../src/core/measured.mjs';
import { setPinout } from '../src/core/pinout.mjs';
import { parseProject } from '../src/core/project.mjs';
import { wrongPinoutUrl } from '../src/core/report.mjs';
import { catalogFile, read } from './helpers.mjs';

const fresh = () => makeCatalog(structuredClone(catalogFile));

test('what can be measured follows from where the pins are', () => {
  const cat = fresh();
  assert.deepEqual(measurable(cat.get('ne555')), { kind: 'rows', holes: 3 });
  assert.deepEqual(measurable(cat.get('hc-sr04')), { kind: 'row', holes: 1 });
  assert.deepEqual(measurable(cat.get('res-quarter')), { kind: 'row', holes: cat.get('res-quarter').g.pins[1][0] });
  assert.equal(measurable(cat.get('tact-6x6')).kind, 'rows');
});

test('measuring changes pins, body and height, and pin 1 stays put', () => {
  const cat = fresh(),
    before = structuredClone(cat.get('ne555'));
  const def = measuredDef(before, { spacing: 6, width: 17.8, length: 12, height: 9 });
  assert.deepEqual(def.g.pins[0], [0, 0]);
  assert.deepEqual(def.g.pins[7], [6, 0]);
  assert.ok(Math.abs(def.g.body.w * PITCH - 17.8) < 1e-6 && Math.abs(def.g.body.h * PITCH - 12) < 1e-6);
  assert.equal(def.g.h, 9);
  assert.equal(def.g.body.x + def.g.body.w / 2, 3, 'the body stays centred between the rows');
  assert.deepEqual(cat.get('ne555'), before, 'the catalogue itself is not changed');
  const row = measuredDef(cat.get('hc-sr04'), { spacing: 2, width: 45, length: 20, height: 15 });
  assert.deepEqual(row.g.pins, [
    [0, 0],
    [2, 0],
    [4, 0],
    [6, 0],
  ]);
  for (const bad of [{ width: 0 }, { length: 500 }, { height: -1 }, { spacing: 2.5 }, { spacing: 99 }, { width: 'x' }])
    assert.throws(
      () => measuredDef(before, { spacing: 3, width: 8, length: 9, height: 4, ...bad }),
      JSON.stringify(bad),
    );
});

test('a project carries its measurements, and the catalogue answers with them', () => {
  const cat = fresh();
  let doc = addPart(newDoc(30, 20), cat, 'ne555', 4, 4);
  doc = addConductor(doc, cat, 'trace', [
    [4, 4],
    [4, 3],
  ]);
  const taller = setMeasured(doc, cat, 'ne555', { spacing: 3, width: 6.4, length: 9.8, height: 7 });
  assert.equal(taller.routes.traces.length, 1, 'the pins did not move, so the copper stays');
  const wider = setMeasured(doc, cat, 'ne555', { spacing: 4, width: 9, length: 9.8, height: 7 });
  assert.equal(wider.routes.traces.length, 0);
  assert.equal(doc.measured, undefined);

  useParts(cat, wider);
  assert.equal(pinHoles(wider.parts[0], cat)[7].x, 8);
  assert.equal(partDef(wider.parts[0], cat).g.h, 7);
  assert.deepEqual(sizeOf(wider, cat.get('ne555')), { spacing: 4, width: 9, length: 9.8, height: 7 });
  useParts(cat, doc);
  assert.equal(pinHoles(doc.parts[0], cat)[7].x, 7);

  // together with another pin order
  const both = setPinout(taller, fresh(), 'hc-sr04', [4, 3, 2, 1]);
  const sensor = setMeasured(both, cat, 'hc-sr04', { spacing: 2, width: 45, length: 20, height: 15 });
  useParts(cat, sensor);
  assert.equal(cat.get('hc-sr04').pins[0].name, 'GND');
  assert.deepEqual(cat.get('hc-sr04').g.pins[1], [2, 0]);
  useParts(cat, {});

  const opened = parseProject(JSON.stringify(wider), fresh());
  assert.deepEqual(opened.measured, wider.measured);
  assert.deepEqual(setMeasured(wider, cat, 'ne555', null).measured, undefined);
  for (const bad of [{ 'no-such': wider.measured.ne555 }, { ne555: { width: 1e9 } }, { ne555: null }, 'x'])
    assert.equal(parseProject({ ...wider, measured: bad }, fresh()).measured, undefined, JSON.stringify(bad));
  assert.equal(parseProject(doc, fresh()).measured, undefined, 'older files are unchanged');
});

test('a block keeps the measurements of its parts', () => {
  const cat = fresh();
  let doc = addPart(newDoc(30, 20), cat, 'ne555', 4, 4);
  doc = setMeasured(doc, cat, 'ne555', { spacing: 4, width: 9, length: 9.8, height: 7 });
  useParts(cat, doc);
  const block = extract(doc, cat, ['U1']);
  assert.deepEqual(block.measured, doc.measured);
  useParts(cat, {});
  const put = insertBlock(newDoc(30, 20), cat, block, 2, 2);
  assert.deepEqual(put.doc.measured, doc.measured);
});

test('the footprint sheet is at true size, with every hole and a line to check the printer', () => {
  const svg = footprintSheet(fresh().get('ne555'));
  assert.match(svg, /width="210mm" height="297mm" viewBox="0 0 210 297"/);
  const holes = [...svg.matchAll(/class="hole" cx="([\d.]+)" cy="([\d.]+)"/g)].map(m => [+m[1], +m[2]]);
  assert.equal(holes.length, 8);
  assert.ok(Math.abs(holes[7][0] - holes[0][0] - 3 * PITCH) < 0.01);
  assert.ok(Math.abs(holes[1][1] - holes[0][1] - PITCH) < 0.01);
  const check = /class="check" x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)"/.exec(svg);
  assert.equal(+check[2] - +check[1], 50);
  assert.match(svg, />1 GND</);
  assert.doesNotMatch(
    footprintSheet({
      name: '<b>',
      pins: [
        { n: 1, name: '<i>' },
        { n: 2, name: 'x' },
      ],
      g: fresh().get('led-5mm').g,
    }),
    /<b>|<i>/,
  );
});

test('the report link opens a filled-in issue and carries the catalogue pins only', () => {
  const url = new URL(wrongPinoutUrl(fresh().get('ne555'), '1.2.3'));
  assert.equal(url.origin + url.pathname, 'https://github.com/cvcvka5/perfwright-app/issues/new');
  assert.equal(url.searchParams.get('template'), 'part.yml');
  assert.equal(url.searchParams.get('kind'), 'Wrong pinout');
  assert.match(url.searchParams.get('part'), /NE555.*ne555/);
  assert.match(url.searchParams.get('details'), /1 GND.*8 VCC[\s\S]*1\.2\.3/);
});

test('a datasheet mark needs a recorded comparison of the pins the catalogue has now', () => {
  const sheets = JSON.parse(read('src/catalog/datasheets.json')).parts,
    cat = fresh();
  const marked = catalogFile.parts.filter(p => p.sheet?.checked);
  for (const [id, sheet] of Object.entries(sheets)) {
    const def = cat.get(id);
    assert.ok(def, id);
    assert.match(sheet.url, /^https?:\/\/[^\s"<>]+$/, id);
    assert.match(sheet.date, /^\d{4}-\d\d-\d\d$/, id);
    assert.equal(sheet.pins, def.pins.map(p => p.name).join(' '), `${id}: the catalogue changed, compare again`);
    assert.ok(sheet.compared.length > 20, id);
    assert.ok(sheet.datasheet.split(', ').length === def.pins.length, `${id}: one name from the datasheet per pin`);
  }
  assert.deepEqual(marked.map(p => p.id).sort(), Object.keys(sheets).sort());
});
