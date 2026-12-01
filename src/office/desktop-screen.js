// What the computer's screen is showing, in one word, and where a soak starts on it. Lane D. Pure.
//
// The page is DOM, so nothing in the room can stand in front of it. While you are on your feet it is not
// drawn at all, and the monitor in the 3D scene shows a stand-in that the room occludes properly: lane R's
// mesh for the grey work, the dot and the dark, lane H's live quad for the island. They follow
// desktop:screen {mode} on game.bus (and desktop.screenMode):
//   'work'    the grey desktop, whatever task or pop-up is on it
//   'dot'     black, with one small dot of colour in the middle
//   'dark'    fully dark: the blackout, and the dark an arrival holds after it
//   'island'  from the moment a soak starts until the game window is hidden, or its colour has drained at
//             "Back to work." (then it is 'work' again)
// ... and desktop:soak {seconds, u, v} at the moment each arrival's soak starts, so lane H can reveal its
// quad with the same timing for someone who is standing.
export const SCREEN_MODES = ['work', 'dot', 'dark', 'island'];

// island: a soak has started, or the cover is gone. blackout, dot: what the story asked for (desktop.blackout,
// desktop.dot). hold: an arrival is keeping the screen dark itself.
export function screenModeOf({ island = false, blackout = false, dot = false, hold = false } = {}) {
  if (island) return 'island';
  if (blackout) return 'dark';
  if (dot) return 'dot';
  return hold ? 'dark' : 'work';
}

// Where a soak starts on the screen: u from the left, v from the bottom, both 0..1. (A soak map's own y runs
// down from the top: desktop-soak.js soakField.) Paint that runs down the screen starts along its top edge;
// a soak that comes everywhere at once is given the middle.
export function soakOrigin(spec = {}) {
  if (spec.kind === 'streaks') return { u: 0.5, v: 1 };
  if (spec.kind === 'even') return { u: 0.5, v: 0.5 };
  const unit = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5));
  return { u: unit(spec.x ?? 0.5), v: unit(1 - (spec.y ?? 0.5)) };
}
