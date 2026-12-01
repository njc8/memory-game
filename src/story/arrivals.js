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
//   c.office, c.desktop, c.cinema, c.props, c.audio    the lane getters (each may return nothing)
//   c.state, c.bus, c.STORY
// So nothing here can stall the story: every lane call is guarded, and every wait is the story's.
// An arrival that is cancelled (a new scene takes over) rejects out of its next wait.

const finite = (...v) => v.every(Number.isFinite);

// 1. The first colour: an email with no subject, the screen dims, a painted window in the corner. Its tune is
// the first sound that is not a keyboard (the director starts it as the window appears).
export async function firstColour(c, variant) {
  await c.cue(c.desktop, 'showGameWindow', [variant], 6);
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
