// The office's own words in story mode v3: the two lines of exposition and the flat line each thing on the
// floor gets when you use it. Pure data, exactly as docs/STORY.md has them ("The opening", "Getting up").
// Lane S. src/ui/office-ui.js shows them; a node test checks them (tests/office-words.test.js).

// Black, then these two, one after the other. They are the only words of exposition in the game.
export const OPENING = [
  'It has been Tuesday for eleven years.',
  'I don\'t remember what I was like before.',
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
  desk: 'Same as mine.',                               // another desk: never your own
  cabinet: 'Empty. I checked them all once.',
  plant: 'Plastic.',
  board: 'Notices must be approved before posting.',
};

// Kinds with no line: clicking your chair sits you down, and docs/STORY.md's table has no row for the
// shredder (it is where the "Shred the report." errand ends; lane A gives it its grind).
export const SILENT = ['chair', 'shredder'];

// The line for a kind of thing, or '' when it has none.
export const lineFor = kind => (typeof kind === 'string' && Object.prototype.hasOwnProperty.call(USE_LINES, kind) ? USE_LINES[kind] : '');
