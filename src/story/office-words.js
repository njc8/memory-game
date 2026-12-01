// The office's own words in story mode v3: the two lines of exposition, the flat line each thing on the
// floor gets when you use it, and the work line (phase 5). Pure data, as docs/STORY.md has them ("The
// opening", "Getting up", "The work"). Lane S, then lane pace. src/ui/office-ui.js shows them; a node test
// checks them (tests/office-words.test.js).

// Black, then these two, one after the other. They are the only words of exposition in the game.
export const OPENING = [
  'There is always one more thing to finish first.',
  'I can\'t remember the last time I played.',
];

// The kinds of thing lane R's office.things can hold (docs/PHASE4.md, "R").
export const KINDS = ['door', 'clock', 'blinds', 'cooler', 'printer', 'shredder', 'desk', 'cabinet', 'plant', 'board', 'chair'];

// Using a thing gets one flat line in grey type, and nothing else happens.
export const USE_LINES = {
  door: 'Opens at 5:00.',
  clock: '11:56. Still.',
  blinds: 'They don\'t open.',
  cooler: 'Lukewarm.',
  printer: 'Paper jam. There is no paper in it.',
  shredder: 'Nothing to shred.',                       // (unsaid when it has just shredded the report: the errand)
  desk: 'Same as mine.',                               // another desk: never your own
  cabinet: 'Empty. I checked them all once.',
  plant: 'Plastic.',
  board: 'Notices must be approved before posting.',
};

// The one kind with no line: clicking your chair sits you down.
export const SILENT = ['chair'];

// The line for a kind of thing, or '' when it has none.
export const lineFor = kind => (typeof kind === 'string' && Object.prototype.hasOwnProperty.call(USE_LINES, kind) ? USE_LINES[kind] : '');

// The work line (phase 5, docs/PHASE5.md "Lane pace"): a plain grey line at the top of the view that always
// says what the work is right now. It never counts and never says the work is nearly done. In the flat system
// voice of the computer; a task's own line comes from the desktop's Today list (desktop-words.js todoLine).
export const WORK = {
  label: 'Work',                                            // the quiet label the line is shown under
  prefix: 'Work: ',                                         // ... and the words it stands for
  breakSeated: 'Stand up (W A S D) and walk to the water cooler.',
  breakStanding: 'Walk to the water cooler.',
  sitDown: 'Sit back down: click your chair.',
};
// "Work: " and a task's Today line, as a sentence: workLine('Stamp 8 invoices APPROVED') is
// 'Work: Stamp 8 invoices APPROVED.'. '' for no line.
export function workLine(todo) {
  const t = typeof todo === 'string' ? todo.trim() : '';
  if (!t) return '';
  return WORK.prefix + t + (/[.!?]$/.test(t) ? '' : '.');
}
