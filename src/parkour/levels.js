// The parkour levels: what the game, the title cards and the leaderboard know about each climb without
// building it (src/world/gen-parkour-levels.js builds them). Pure data, the same in a page, in node and on the
// server (server/board.js reads the keys and floors).
//
//   key          ?mode=parkour&level=<key>, the leaderboard's level, and the builder's name
//   name, line   the level's name and one line about it, on the title cards and the leaderboard
//   difficulty   'Easy' | 'Medium' | 'Hard', as the title cards show it
//   checkpoints  how many checkpoints the course has (tests/parkour-levels.test.js holds the course to it)
//   floor        seconds: no climb is faster than this (well under the practised bot's time, which the tests
//                check), so the leaderboard refuses anything quicker
//   time         the time of day the level is held at (src/core/time.js: 0.47 a warm afternoon, 0.665 dusk)
//   hints        rows the "How to climb" panel adds for this level: [{ keys: [...], action }] (src/parkour/ui.js)
//   margins      the narrowest press window a jump may have, seconds at [60, 30] fps, for 'jump' and 'sprint'
//                moves (tests/parkour-levels.test.js; default MARGINS): the hard level asks for sharper timing
//   bestKey      localStorage: your best time on this level, in this browser
//   room         the relay's peer room its ghosts meet in (1 to 24 of A-Z, 0-9, _ and -)
// The island keeps the keys it had before there were levels, so a best kept then is still yours.
export const LEVELS = [
  {
    key: 'island', name: 'The painted island', difficulty: 'Easy', checkpoints: 7, floor: 25, time: 0.47,
    line: 'From a garden pond, round a huge oak and up a water tower to a garden above the clouds.',
    bestKey: 'memory-game-parkour-v1', room: 'PARKOUR',
  },
  {
    key: 'peak', name: 'The snowy peak', difficulty: 'Medium', checkpoints: 7, floor: 32, time: 0.47,
    line: 'Up a snowy mountain from the pine wood: cliff ledges, a crevasse and a knife-edge ridge.',
    bestKey: 'memory-game-parkour-peak-v1', room: 'PARKOUR-PEAK',
  },
  {
    key: 'fair', name: 'The winter fair', difficulty: 'Hard', checkpoints: 9, floor: 60, time: 0.665,
    margins: { jump: [0.2, 0.166], sprint: [0.166, 0.133] },
    line: 'A fair on a frozen lake at dusk: ice, a bouncy castle, piston stalls and rides, up the big wheel.',
    bestKey: 'memory-game-parkour-fair-v1', room: 'PARKOUR-FAIR',
    hints: [
      { keys: ['Shift'], tag: 'on ice', action: 'Stop sliding at an edge' },
      { keys: ['Shift'], tag: 'bouncy', action: 'Land soft, no bounce' },
    ],
  },
];

export const DEFAULT_LEVEL = 'island';
// The narrowest press windows a level's jumps may have unless it says otherwise (seconds at 60 and 30 fps).
export const MARGINS = { jump: [0.25, 0.2], sprint: [0.2, 0.15] };
export const LEVEL_KEYS = LEVELS.map(l => l.key);
const BY_KEY = new Map(LEVELS.map(l => [l.key, l]));

// A level by key, or null when there is none by that name.
export const findLevel = key => BY_KEY.get(String(key == null ? '' : key).trim().toLowerCase()) || null;
// A level by key, or the default level.
export const levelOf = key => findLevel(key) || BY_KEY.get(DEFAULT_LEVEL);
