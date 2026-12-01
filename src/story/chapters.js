// The five chapters of story mode (docs/STORY.md), and every number the story director uses.
// Pure data: story.js reads it, node tests check it (no em dash, one short line per goal).
//
// Each chapter: the office stretch before it (`office`: how much work it asks for, what comes once the work
// is done, and where or when its arrival starts; the fields are explained in STORY, above `wantAfter`), the
// way the game window comes back (`window`, lane D's showGameWindow variant; the arrival itself is
// src/story/arrivals.js), the goal on screen, what ends it (story.js), the one thought at the end, and the
// time of day it is played at. The steps under the goal are src/story/steps.js's, the
// fight's numbers src/story/fight.js's (both lane J's).

export const CHAPTERS = [
  null,
  {
    n: 1, gives: 'curiosity', window: 'first',
    goal: 'Punch a tree.', thought: '...huh.',
    // Three tasks, then the mandatory movement break (lane D's pop-up: "Walk to the water cooler and back.").
    // The first colour comes when you reach the cooler (office.spots[reach], or using it), and only then.
    office: { work: 3, then: 'break', reach: 'cooler' },
    time: { t: 0.1 },
  },
  {
    n: 2, gives: 'making', window: 'pages',
    goal: 'Make planks, then a wooden pickaxe.', thought: 'I used to be good at this.',
    // Two tasks, then work that makes you walk: "Print the report." (the director sets errand.haunted while
    // it is up). The printer starts when you reach it (office.spots[reach], or using it: errand:haunt).
    office: { work: 2, then: 'print', reach: 'printer' },
    time: { t: 0.22, max: 0.4 },
  },
  {
    n: 3, gives: 'a place of your own', window: 'spreadsheet',
    goal: 'Build a little house of your own before dark, and light it.', thought: 'Mine.',
    // "Print the report." first (an ordinary errand: print, collect, and the desktop brings "Shred the report."
    // after it by itself), three tasks in all, then the spreadsheet. "The cells you are filling with zeros
    // start filling with colours on their own" `into` seconds into it, with you in the chair.
    office: { first: 'print', work: 3, then: 'sheet', into: 4 },
    // the afternoon runs into golden hour and holds there until your house is lit: never dark before it
    time: { t: 0.46, max: 0.5, holdFrom: 0.58, holdAt: 0.605 },
  },
  {
    n: 4, gives: 'courage', window: 'drips',
    goal: 'Make it through the night.', thought: 'I wasn\'t scared of this before.',
    // Three tasks, then Sync: "The progress bar runs backwards to zero and keeps going." `into` seconds into it.
    office: { work: 3, then: 'sync', into: 3 },
    // The fight (docs/STORY.md "The night (chapter 4)"): from just before sunset the sky falls to deep
    // night in `fall` seconds and holds there, the moon near its height (`hold`), until the four tallies
    // are full; then the sun comes up in about `rise` seconds (`dawn` is where the day's dawn begins).
    time: { t: 0.655, hold: 0.8, dawn: 0.96, fall: 25, rise: 12 },
  },
  {
    n: 5, gives: 'wonder', window: 'final',
    goal: 'Go down into the cave and find something that shines.', thought: '',
    // The morning after the night: two tasks, and `beat` seconds after the second the light comes.
    office: { work: 2, beat: 1.5 },
    time: { t: 0.06, nextDay: true },
  },
];
export const LAST_CHAPTER = 5;
export const FREE = 6;            // state.chapter after the ending: the whole game, free

export const STORY = {
  // camera and wipes (lane C), seconds; the dive is fast and windy (lane C tuned it for about 1.2 s); the
  // pull out is the ending's, the lean back (from the screen into the chair, the window still open on it)
  // ends chapters 1 to 4
  dolly: 1.2, wipe: 1.1, pullOut: 1.6, leanBack: 1.8,
  // the ending: up out of the chair and a step out from behind the desk (the monitor would hide the lake)
  standUp: 3.4,
  // anything a lane promised that has not settled this long after its own length is let go
  slack: 4,
  // ---- the office stretch (phase 5: docs/PHASE5.md "Lane pace"). Nothing in the office happens by the clock:
  // each stretch is a CHAPTERS[n].office of these fields, and its arrival comes once the work is done.
  //   work    the number of tasks to finish in this stretch first (a desktop:task {done: true}, errands
  //           included); a restored save starts the stretch again at zero
  //   first   a task lined up as the stretch begins (stretch 3: the print errand, which brings the shredding)
  //   then    what comes once the work is done: 'break' (the movement break) or a task asked for by name
  //           ('print'; the staged 'sheet' and 'sync', never part of the desktop's round), lined up
  //           `wantAfter` seconds after the last task finished, and only with you in the chair
  //   reach   the arrival starts when you reach that spot (office.spots[reach], within STORY.reach) or use the
  //           thing there, once `then` is up
  //   into    the arrival starts this many seconds into the `then` task, counted while you are seated
  //   beat    the arrival starts this many seconds after the last task (no `then`)
  // `wantAfter` is under lane D's own 1.3 s before its next task, so the round never gets in between.
  wantAfter: 1.0,
  // the work line (src/ui/office-ui.js work()): it breathes once no task has been finished for this long
  workPulse: 25,
  // the game window: how long the story waits for a click on Play before the window pulls you in anyway
  // (docs/STORY.md "What keeps it moving": no long waits)
  autoPlay: 15, autoPlayAlone: 3,     // ... and with no desktop at all (a stubbed lane D)
  // the end of a chapter
  thoughtDelay: 1.1, thoughtHold: 3.8, thoughtGap: 0.6, wonder: 3.2,
  // the ending: the close button blooms by itself if you never catch it (lane D's refuseClose is waited for
  // this long); after it the golden hour lingers (time at goldenSpeed until goldenUntil)
  refuseWait: 10, peel: 6, golden: 0.57, goldenSpeed: 0.5, goldenUntil: 0.62,
  // once the walls are gone the sheep walks out onto the grass (lane H), this long before you stand up
  sheepLeaves: 1.2,
  // the meadow paints itself in as the walls peel: a disc around the desk, its centre moving out toward the lake
  meadow: { from: 3, to: 30, ahead: 9 },
  // where you stand after it: the chair is this far behind the desk's cell, the spot this far to its side
  chairBack: 1, aside: 1.6,
  // arrival 1, the first colour (seconds, in order):
  first: {
    hush: 14,          // office:hush: the room tone and the fan stay cut this long (lane A)
    still: 1.2,        // real silence, before the first row of lights goes
    lightsOut: 4,      // lane R: the rows die one at a time toward your desk, the lamp last
    dots: 1.6,         // every monitor on the floor shows its one dot this long
    othersOff: 2.5,    // then the other eleven go dark one by one, the farthest first
    alone: 0.9,        // only yours is left, this long, before its dot blooms
    bloom: 6,          // the longest lane D's bloom into the window is waited for (it takes about 5.3 s)
    bleedAfter: 2.8,   // this far in, the bloom has all but reached the edge of the screen: the colour runs on ...
    bleed: 3,          // ... over the desk, down its legs and onto the carpet (lane H), taking this long
    pathAfter: 2.2,    // as it pools on the carpet, the painted path sets out from the chair toward your feet ...
    path: 3,           // ... and reaches them this much later
    leavesNear: 4,     // metres from your chair where leaves start to drift out of the screen
  },
  // arrival 2, the printer:
  printer: {
    pages: 8,          // lane H: paintings print faster and faster and blow down the aisle; the last lands on your screen
    glowAfter: 2.5,    // this far into the pages the blinds start to blaze gold and the birds start behind them ...
    glow: 4,           // ... the glow rising over this long
    soak: 5,           // the longest lane D's page soaking into the window is waited for
  },
  // arrival 3, the sheep (seconds, in order, from the moment the cells start to paint themselves; lane D's
  // cells and window take about 9.7 s, lane H's sheep about 10.6 s to cross the floor from behind the cabinets):
  sheep: {
    walkAfter: 0.3,    // the sheep sets out, still hidden, so it stops and looks at you as the window finishes
    bleatAfter: 1.3,   // a bleat from under the desk (the cells have been colouring for a second)
    grassAfter: 0.6,   // then grass and small flowers start through the carpet round your chair ...
    grass: 5,          // ... spreading down the aisle over this long (lane H)
    flowerAfter: 1.0,  // a flower grows out of the pencil cup
    grow: 10,          // the longest lane D's cells and the window growing out of them are waited for
  },
  // arrival 4, the dark (seconds):
  dark: {
    below: 4.2,        // the Sync bar is waited for this long to pass zero (lane D says when: about 2.9 s) ...
    under: 1.0,        // ... and keeps going this long below it before everything goes black
    black: 2,          // two full seconds of black: every light, every monitor, your own screen and its cursor
    drips: 4,          // then paint drips from the bottom of your screen onto the keys over this long
    open: 12,          // the longest lane D's window is waited for, from the bar's first step backwards
  },
  // arrival 5, the morning (seconds; the whole part is about 15 s, so its steps overlap):
  morning: {
    rise: 3,           // sunlight through the blinds and across the floor, rising with the room's own dawn
    monitorsAfter: 1.2, // this far into it the other monitors start to show the island ...
    monitors: 3,       // ... one after another, over this long (lane R)
    windowAfter: 1.2,  // and this long after they started, the window begins to open on yours (lane D takes
                       // about 5 s over it, so yours is the last screen on the floor to become the island)
    open: 8,           // the longest lane D's window is waited for
  },
  // coming back into the island for chapters 1 (resumed), 3 and 5: turned toward the way, looking a little down
  // at the ground it is painted on (chapter 5: this many steps along the old walk from its nearest step)
  aimPitch: -0.12, aimAhead: 8,
  // chapter 5: you are at the old mine's doorway within mineNear blocks of it and no more than mineLevel above
  // or below it (the meadow over the mine is not the doorway); at the chest within chestNear
  mineNear: 9, mineLevel: 3, chestNear: 4.5,
  // the painted path
  path: {
    every: 0.25,                 // seconds between stamps
    from: 3, to: 16,             // route points ahead of the player that are painted
    radius: 1.45, near: 0.95, far: 0.6,
    goal: { radius: 2.4, value: 0.9 },
    budget: 2500,                // route cells searched per frame while a route is being found
    // wandered more than offRoute blocks off the way for offFor seconds: it is found again from where you
    // are (not more often than every rerouteEvery seconds), so the crayon trail starts at your feet again
    offRoute: 4, offFor: 1, rerouteEvery: 2,
    aimNodes: 20000,             // chapter 5's way out of where you come back in is found at once, in at most this many cells
    pastMouth: 3,                // chapter 5: the ring leaves the cave's mouth for the doorway this many steps before it,
    mouthNear: 7,                // ... or once you are this close to it (a ring that big would fill the view)
  },
  // chapter 3, your house built on its plan: a filled outline gets a permanent splash of paint this wide
  // (blocks); the ring that shows where the torch goes, on the floor in the middle of the room, is this wide
  // (metres); and a block put down anywhere but an outline is refused, and the step line breathes for this
  // many seconds to say where it goes instead
  fillSplash: 1.2, placeRing: 0.6, refusePulse: 1.6,
  // chapter 4: the painted path leads back to your house (or the yard) once you have wandered this far from it
  houseCall: 24,
  // chapter 4: the horde comes when the wooden sword is first held, or this many seconds in if it never is
  // (how many come and how many it takes are FIGHT in src/story/fight.js)
  fightLate: 25,
  // every monster you beat yourself gives back exactly one heart (two health: ten hearts are twenty)
  heartPerKill: 2,
  // the step line (docs/STORY.md "Help that is always there"; the sentences are src/story/steps.js's): it
  // breathes and its ring grows once the same step has gone this many seconds without getting anywhere.
  // `default` for every step, then '<chapter>:<step id>' for the ones that take longer by nature.
  // (chapter 3's outlines: every one you fill starts it over, so this is the walk to the site or one block)
  stepAllow: { default: 25, '3:build': 40, '4:fight': 45, '5:cave': 60, '5:torches': 40 },
  // chapter 1: you are "at the tree" within treeNear blocks of its trunk, and stay so until treeFar
  treeNear: 3.5, treeFar: 5,

  // ---- story mode v3: the office floor (docs/STORY.md "The office", docs/PHASE4.md "S")
  // you have walked to a thing (the cooler, the printer) within this many metres of its spot on the floor
  reach: 2,
  // the opening (a fresh story only): the two lines on black are waited for no longer than `lines` (the page
  // takes about 3 s a line: src/ui/office-ui.js); the black lifts onto a dark floor for `dark` seconds (the
  // page's black takes 1.4 s to go, so the first row is seen to strike); then lane R's strip lights stutter
  // on over `lights`, and the computer wakes `after` that
  opening: { lines: 8, dark: 1, lights: 2.5, after: 0.6 },
  // the flat line a thing gets when you use it stays this long, then fades (src/ui/office-ui.js)
  sayHold: 2.5,
  // lane C's walker sits you down in about this long (the story does it before every dive)
  sit: 0.7,
  // the painted way back to your chair while a window waits and you are on your feet: it grows from the chair
  // to your feet over `grow` seconds; once you have wandered `wander` metres from where it led it is painted
  // again (over `again` seconds, not more often than every `every`)
  chairPath: { grow: 3, again: 1.2, wander: 2, every: 1 },
};
