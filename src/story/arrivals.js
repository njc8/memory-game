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
//   c.office, c.desktop, c.cinema, c.props, c.haunt, c.walker, c.audio, c.ui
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
  c.putAway('break');                                               // the pop-up goes with everything else
  c.poke(c.audio, 'play', 'office:hush', { seconds: A.hush });
  await c.wait(A.still);
  await c.cue(c.props, 'lightsOut', [A.lightsOut], A.lightsOut);
  c.poke(c.props, 'monitors', 'dot');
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

// 2. Light at the blinds: the glow rises and the birds start, the head turns to look; meanwhile the window
// opens on the screen, and it is there when you turn back.
export async function blinds(c, variant) {
  const S = c.STORY, O = c.office();
  c.poke(c.audio, 'play', 'story:birds');
  const glow = c.tween(v => c.poke(c.props, 'blindsGlow', v), 0, 1, S.blindsRise);
  if (O && O.blinds) await c.cue(c.cinema, 'lookAt', [O.blinds, S.look], S.look);
  await glow;
  c.poke(c.desktop, 'showGameWindow', variant);
  await c.wait(S.blindsLook);
  const seat = O && O.seat;
  if (seat && finite(seat.yaw, seat.pitch)) await c.cue(c.cinema, 'look', [seat.yaw, seat.pitch, S.look], S.look);
}

// 3. The spreadsheet paints itself into a tree and a sheep; a bleat from under the desk; a flower in the cup.
export async function spreadsheet(c, variant) {
  const S = c.STORY, O = c.office();
  const shown = c.cue(c.desktop, 'showGameWindow', [variant], 8);
  await c.wait(S.bleatAfter);
  const seat = O && O.seat;
  if (seat && finite(seat.x, seat.y, seat.z)) {
    const yaw = Number.isFinite(seat.yaw) ? seat.yaw : 0;
    c.poke(c.audio, 'play', 'mob:sheep', { x: seat.x - Math.sin(yaw) * 0.7, y: seat.y + 0.3, z: seat.z - Math.cos(yaw) * 0.7 });
  } else c.poke(c.audio, 'play', 'mob:sheep');
  await c.wait(S.flowerAfter);
  c.poke(c.props, 'cupFlower', true);
  await shown;
}

// 4. The lamp flickers out, paint drips from the screen, the progress bar runs back to zero.
export async function lamp(c, variant) {
  const S = c.STORY;
  let on = false;
  for (const s of S.flicker) { c.poke(c.props, 'lamp', on); on = !on; await c.wait(s); }
  c.poke(c.props, 'lamp', false);
  const drips = c.tween(v => c.poke(c.props, 'drips', v), 0, 1, S.dripRise);
  await c.wait(S.dripRise * 0.4);
  await c.cue(c.desktop, 'showGameWindow', [variant], 8);
  await drips;
}

// 5. The morning after the night comes to the office too: light through the blinds again, the birds, and the
// window opens by itself once more.
export async function morning(c, variant) {
  const S = c.STORY;
  c.poke(c.audio, 'play', 'story:birds');
  await c.tween(v => c.poke(c.props, 'dawn', v), 0, 1, S.dawnRise);
  await c.wait(S.dawnHold);
  await c.cue(c.desktop, 'showGameWindow', [variant], 8);
}

// By chapter: ARRIVALS[n] opens chapter n's window.
export const ARRIVALS = [null, firstColour, blinds, spreadsheet, lamp, morning];
