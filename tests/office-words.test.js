// The office's words (src/story/office-words.js): the two opening lines and the flat line for each kind of
// thing on the floor, as docs/STORY.md has them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENING, KINDS, USE_LINES, SILENT, lineFor, WORK, workLine } from '../src/story/office-words.js';
import { TASKS, STAGED, ERRANDS, todoLine } from '../src/office/desktop-words.js';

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

test('the work line: what docs/PHASE5.md has it say, plain and flat', () => {
  assert.equal(WORK.label, 'Work');
  assert.equal(WORK.prefix, 'Work: ');
  assert.equal(WORK.breakSeated, 'Stand up (W A S D) and walk to the water cooler.');
  assert.equal(WORK.breakStanding, 'Walk to the water cooler.');
  assert.equal(WORK.sitDown, 'Sit back down: click your chair.');
  for (const t of Object.values(WORK)) {
    assert.ok(!t.includes('\u2014'), 'no em dash: ' + t);
    assert.ok(!/[!]|\d+ (of|left)|%/.test(t), 'no cheer and no count: ' + t);
  }
  // the lines that are sentences: one short line each, ending in a full stop
  for (const t of [WORK.breakSeated, WORK.breakStanding, WORK.sitDown]) {
    assert.ok(t.length <= 60 && t.endsWith('.') && t === t.trim() && !t.includes('\n'), t);
  }
});

test('workLine makes a sentence of any task on the Today list, the new chores included', () => {
  assert.equal(workLine('Stamp 8 invoices APPROVED'), 'Work: Stamp 8 invoices APPROVED.');
  assert.equal(workLine('Done.'), 'Work: Done.', 'never two full stops');
  for (const v of ['', '   ', null, undefined, 3]) assert.equal(workLine(v), '');
  for (const name of [...TASKS, ...STAGED, ...ERRANDS]) {
    for (const round of [0, 1, 2]) {
      const t = workLine(todoLine(name, round));
      assert.ok(t.startsWith('Work: ') && t.endsWith('.'), name + ': ' + t);
      assert.ok(!t.includes('\u2014'), 'no em dash: ' + t);
      assert.ok(t.length <= 60, 'fits the line: ' + t);
    }
  }
});
