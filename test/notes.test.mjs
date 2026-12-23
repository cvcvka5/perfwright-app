// Notes written on the board and name tags moved by hand: kept in the file, drawn on screen and in print.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cat } from './helpers.mjs';
import { addNote, addPart, moveTag, newDoc, parseProject, printSheet, setNote, svg } from '../src/core/index.mjs';

const base = () => addPart(newDoc(30, 20), cat, 'ne555', 5, 5);

test('a note is added, changed and, with no text, removed', () => {
  let d = addNote(base(), 2, 3, ' +5V ');
  assert.deepEqual(d.notes, [{ x: 2, y: 3, text: '+5V' }]);
  d = setNote(d, 0, { text: 'IN', x: 4 });
  assert.deepEqual(d.notes, [{ x: 4, y: 3, text: 'IN' }]);
  assert.equal(setNote(d, 0, { text: '  ' }).notes, undefined);
  assert.equal(addNote(base(), 1, 1, '').notes, undefined);
});

test('a name tag moves by quarters of a hole, not far, and can be put back', () => {
  const d = moveTag(base(), 'U1', [2.1, -30]);
  assert.deepEqual(d.parts[0].tag, [2, -20]);
  assert.equal(moveTag(d, 'U1', null).parts[0].tag, undefined);
});

test('the project file keeps notes and tags, and only well formed ones', () => {
  const d = moveTag(addNote(base(), 2, 3, 'IN'), 'U1', [1.5, 2]);
  const back = parseProject(JSON.stringify(d), cat);
  assert.deepEqual(back.notes, d.notes);
  assert.deepEqual(back.parts[0].tag, [1.5, 2]);
  const bad = tweak => JSON.stringify(tweak(JSON.parse(JSON.stringify(d))));
  assert.throws(
    () =>
      parseProject(
        bad(j => ((j.notes[0].x = 1e9), j)),
        cat,
      ),
    /note/,
  );
  assert.throws(
    () =>
      parseProject(
        bad(j => ((j.notes = Array(201).fill(j.notes[0])), j)),
        cat,
      ),
    /notes/,
  );
  assert.throws(
    () =>
      parseProject(
        bad(j => ((j.parts[0].tag = [999, 0]), j)),
        cat,
      ),
    /name tag/,
  );
  const sneaky = parseProject(
    bad(j => ((j.notes[0].text = '<script>'), j)),
    cat,
  );
  assert.equal(sneaky.notes[0].text, 'script');
});

test('notes are drawn on both sides of the board and on the 1:1 sheet', () => {
  const d = addNote(base(), 2, 3, 'MAINS');
  for (const view of ['top', 'bottom']) assert.match(svg(d, cat, { view }), /data-note="0"[\s\S]*?MAINS/);
  assert.equal(printSheet(d, cat).split('MAINS').length, 3);
  assert.doesNotMatch(svg(d, cat, { labels: false }), /MAINS/);
});

test('a moved tag is drawn where it was put', () => {
  const at = picture => /data-tag="U1"[^>]*><rect x="([\d.]+)" y="([\d.]+)"/.exec(picture).slice(1).map(Number);
  assert.deepEqual(at(svg(moveTag(base(), 'U1', [3, 4]), cat, { cell: 10 })), [80, 90]);
});

test('a print sheet can hold one side, and two sides keep their own holes', () => {
  const one = printSheet(base(), cat, ['top']),
    both = printSheet(base(), cat);
  assert.doesNotMatch(one, /Solder side/);
  assert.match(one, /width="96.2mm" height="72.8mm"/);
  assert.equal(new Set(both.match(/<pattern id="[\w-]+"/g)).size, 2);
});
