// The office's words (src/story/office-words.js): the two opening lines and the flat line for each kind of
// thing on the floor, as docs/STORY.md has them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENING, KINDS, USE_LINES, SILENT, lineFor } from '../src/story/office-words.js';

// lane R's contract (docs/PHASE4.md): the kinds office.things can hold
const R_KINDS = ['door', 'clock', 'blinds', 'cooler', 'printer', 'shredder', 'desk', 'cabinet', 'plant', 'board', 'chair'];

test('the opening is the two lines of docs/STORY.md, and nothing more', () => {
  assert.deepEqual(OPENING, ['There is always one more thing to finish first.', 'I can\'t remember the last time I played.']);
});

test('every kind of thing in the room has its flat line, except the chair', () => {
  assert.deepEqual(KINDS, R_KINDS);
  for (const kind of R_KINDS) {
    if (SILENT.includes(kind)) { assert.equal(lineFor(kind), '', kind + ' says nothing'); continue; }
    assert.ok(lineFor(kind).length > 0, 'a line for ' + kind);
  }
  assert.deepEqual(SILENT, ['chair']);
  assert.deepEqual(Object.keys(USE_LINES).sort(), R_KINDS.filter(k => !SILENT.includes(k)).sort(), 'no line for a kind the room does not have');
});

test('the lines are docs/STORY.md\'s table, word for word', () => {
  assert.deepEqual(USE_LINES, {
    door: 'Opens at 5:00.',
    clock: '11:56. Still.',
    blinds: 'They don\'t open.',
    cooler: 'Lukewarm.',
    printer: 'Paper jam. There is no paper in it.',
    shredder: 'Nothing to shred.',
    desk: 'Same as mine.',
    cabinet: 'Empty. I checked them all once.',
    plant: 'Plastic.',
    board: 'Notices must be approved before posting.',
  });
});

test('one short flat line each: no em dash, under 48 characters', () => {
  for (const s of [...OPENING, ...Object.values(USE_LINES)]) {
    assert.ok(!s.includes('\u2014'), 'no em dash: ' + s);
    assert.ok(s.length < 48, 'short: ' + s + ' (' + s.length + ')');
    assert.equal(s, s.trim());
    assert.ok(!/\n/.test(s), 'one line: ' + s);
  }
});

test('lineFor is safe with anything', () => {
  assert.equal(lineFor('door'), 'Opens at 5:00.');
  for (const k of [undefined, null, 3, '', 'sheep', 'constructor', 'toString', '__proto__']) assert.equal(lineFor(k), '');
});
