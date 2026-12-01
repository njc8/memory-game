// The five ways Memory Game arrives in the office, one function each. Lane S.
// The story director (story.js) keeps the clock, the steps and the chapters; it plays one of these when an
// office stretch ends, then waits for Play.
//
// Each arrival is `async (c, variant)`: `variant` is lane D's showGameWindow variant for the chapter
// (chapters.js), and `c` is a context of the director's own helpers:
//   c.cue(get, name, args, seconds)   call a lane method and wait for it, never longer than its own length
//                                     plus STORY.slack; a missing method or a throw goes straight on
//   c.poke(get, name, ...args)        call it and carry on
//   c.wait(seconds, pred?)            the story's own clock (it stops with the game)
//   c.tween(fn, from, to, seconds)    fn(value) every frame, on the same clock
//   c.office, c.desktop, c.cinema, c.props, c.haunt, c.walker, c.audio, c.ui, c.errand
//                                     the lane getters (each may return nothing)
//   c.hold(key, undo)                 something is up that is not part of a stage; `undo` puts it away if the
//                                     arrival is cut off. c.putAway(key) does it now, c.release(key) hands it on.
//   c.standing(), c.feet()            are you on your feet, and where (null in the chair)
//   c.followPath(seconds)             paint the way from the chair to your feet, and keep it while you stand
//   c.whenNearChair(metres, fn)       fn once you are that close to your chair (at once if you never left it)
//   c.state, c.bus, c.STORY
// So nothing here can stall the story: every lane call is guarded, every wait is the story's, and none of
// them waits on the player. An arrival made for someone standing somewhere plays just the same for someone
// who never left the chair. An arrival that is cancelled rejects out of its next wait.

const finite = (...v) => v.every(Number.isFinite);

// The island on your own screen, live (lane H renders it; lane D's window is transparent over it).
function live(c) {
  c.poke(c.haunt, 'live', true);
  c.hold('live', () => c.poke(c.haunt, 'live', false));
}

// 1. The first colour. Stillness first: the hum cuts out and the lights die row by row toward your desk.
// In the dark every monitor on the floor shows one dot of colour; they go dark again one by one until only
// yours is left, and its dot blooms into a window on the island. The colour does not stop at the edge of the
// screen: it runs over the desk and across the carpet to your feet, a painted path back to your chair, and
// leaves drift out of the screen as you come close. The lullaby is the first sound that is not the office
// (the director starts it as the colour first shows: desktop:opening).
export async function firstColour(c, variant) {
  const A = c.STORY.first;
  c.poke(c.audio, 'play', 'office:hush', { seconds: A.hush });
  await c.wait(A.still);
  await c.cue(c.props, 'lightsOut', [A.lightsOut], A.lightsOut);
  c.poke(c.props, 'monitors', 'dot');
  c.putAway('break');                                               // the pop-up goes as your screen does
  c.poke(c.desktop, 'dot', true);
  c.hold('dot', () => c.poke(c.desktop, 'dot', false));
  await c.wait(A.dots);
  await c.cue(c.props, 'monitors', ['off', { seconds: A.othersOff, order: 'far' }], A.othersOff);
  await c.wait(A.alone);
  live(c);
  const shown = c.cue(c.desktop, 'showGameWindow', [variant], A.bloom);
  c.release('dot');                                                 // the window grows out of the dot
  await c.wait(A.bleedAfter);
  c.poke(c.haunt, 'bleed', A.bleed);
  await c.wait(A.pathAfter);
  c.followPath(A.path);
  c.whenNearChair(A.leavesNear, () => {
    c.poke(c.haunt, 'leaves', 1);
    c.hold('leaves', () => c.poke(c.haunt, 'leaves', 0));
  });
  await shown;
}

// 2. The printer. It hums, clunks and prints paintings nobody sent, faster and faster; the pages spill onto
// the floor and blow down the aisle toward your desk in a wind with no source, slapping flat against the
// other monitors as they pass; the blinds blaze gold from outside and birds start up behind them; the last
// page lands on your screen and soaks in, and the window is open.
export async function printer(c, variant) {
  const A = c.STORY.printer;
  c.poke(c.desktop, 'finishTask', 'print');                         // the errand is over, whoever went ...
  c.poke(c.errand, 'reset');                                        // ... and nothing of it is left in the room
  live(c);
  c.poke(c.audio, 'play', 'office:wind', { seconds: A.pages });
  const pages = c.cue(c.haunt, 'pages', [A.pages], A.pages);
  await c.wait(A.glowAfter);
  c.poke(c.audio, 'play', 'story:birds');
  const glow = c.tween(v => c.poke(c.props, 'blindsGlow', v), 0, 1, A.glow);
  await pages;                                                      // the last page has landed on your screen
  await c.cue(c.desktop, 'showGameWindow', [variant], A.soak);
  await glow;
}

// 3. The sheep. The cells you are filling with zeros fill with colours by themselves, into a little picture of
// a tree and a sheep; a bleat from under the desk; grass and small flowers push up through the carpet round
// your chair and spread down the aisle, and a flower grows out of the pencil cup; a sheep in full colour walks
// out from behind the filing cabinets, crosses the floor, stops and looks at you; and the window grows out
// of the grid.
// Lane D paints the cells and grows the window in one call (about 10 s), and the sheep's walk across the
// floor takes as long. So the sheep sets out at once, unseen behind the cabinets, and stops to look at you
// about as the window finishes; the bleat, the grass and the flower come while it is on its way. The
// arrival is over when the window is open: a click on Play never waits for a sheep.
export async function sheep(c, variant) {
  const A = c.STORY.sheep, O = c.office();
  live(c);
  const shown = c.cue(c.desktop, 'showGameWindow', [variant], A.grow);
  await c.wait(A.walkAfter);
  c.poke(c.haunt, 'sheep', 'walk');
  await c.wait(A.bleatAfter);
  const seat = O && O.seat;
  if (seat && finite(seat.x, seat.y, seat.z)) {
    const yaw = Number.isFinite(seat.yaw) ? seat.yaw : 0;
    c.poke(c.audio, 'play', 'mob:sheep', { x: seat.x - Math.sin(yaw) * 0.7, y: seat.y + 0.3, z: seat.z - Math.cos(yaw) * 0.7 });
  } else c.poke(c.audio, 'play', 'mob:sheep');
  await c.wait(A.grassAfter);
  c.poke(c.haunt, 'grass', A.grass);
  await c.wait(A.flowerAfter);
  c.poke(c.props, 'cupFlower', true);
  await shown;
}

// 4. The dark. The Sync bar runs backwards to zero and keeps going. Every light in the building goes out,
// monitors too: two full seconds of black. Then fireflies rise out of the grass, the far wall glows like
// paper lit from behind with the island's night horizon showing through it, paint drips from the bottom of
// your screen onto the keys, and the window opens. The strip lights never come back on: the room rests at
// stage 4 before the black lifts, so what lifts it is only the fireflies, the wall and the screen.
// (Lane D runs the bar and says when it passes zero, desktop:sync {below}; it holds its window until the
// story's black has come and gone.)
export async function dark(c, variant) {
  const A = c.STORY.dark;
  live(c);
  let under = false;
  const off = c.bus.on('desktop:sync', e => { if (e && e.below) under = true; });
  const heard = () => { if (typeof off === 'function') off(); };
  c.hold('sync', heard);
  const shown = c.cue(c.desktop, 'showGameWindow', [variant], A.open);
  await c.wait(A.below, () => under);                               // the bar reaches zero ...
  c.putAway('sync');
  if (under) await c.wait(A.under);                                 // ... and keeps going
  c.poke(c.props, 'blackout', true);
  c.poke(c.desktop, 'blackout', true);
  c.hold('dark', () => { c.poke(c.props, 'blackout', false); c.poke(c.desktop, 'blackout', false); });
  await c.wait(A.black);
  c.poke(c.office, 'setStage', 4, { instant: true });
  c.putAway('dark');
  c.poke(c.haunt, 'fireflies', 1);                                  // lane H brings both up gently
  c.poke(c.haunt, 'wallGlow', 1);
  const drips = c.tween(v => c.poke(c.props, 'drips', v), 0, 1, A.drips);
  await shown;
  await drips;
}

// 5. The morning. It is the morning after the night, in the office too: real sunlight comes through the
// blinds and across the floor, the first warm light the room has had; birds; the sheep is asleep beside your
// chair; every monitor on the floor shows the island, one after another, and as the last of them turn the
// window opens on yours by itself.
export async function morning(c, variant) {
  const A = c.STORY.morning;
  live(c);
  c.poke(c.audio, 'play', 'story:birds');
  c.poke(c.haunt, 'sheep', 'sleep');
  const rise = c.tween(v => { c.poke(c.props, 'dawn', v); c.poke(c.haunt, 'sunlight', v); }, 0, 1, A.rise);
  await c.wait(A.monitorsAfter);
  const turned = c.cue(c.props, 'monitors', ['island', { seconds: A.monitors }], A.monitors);
  await c.wait(A.windowAfter);
  const shown = c.cue(c.desktop, 'showGameWindow', [variant], A.open);
  await rise;
  await turned;
  await shown;
}

// By chapter: ARRIVALS[n] opens chapter n's window.
export const ARRIVALS = [null, firstColour, printer, sheep, dark, morning];
