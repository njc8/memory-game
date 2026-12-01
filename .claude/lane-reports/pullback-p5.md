# Lane report: pullback (phase 5, the way back to work)

Task: from Nolan after playing the whole story.
At the end of chapters 1 to 4, "Back to work." closed the game window while the game still filled the view, and only then cut to the office and pulled back to the chair.
Now you first lean back from the screen (the island still on it, the monitor's frame, the desk, the keyboard and the lamp coming into view), and only then does the cursor go to the close button, the window close, the colour drain and "Back to work." appear.
The ending after chapter 5 is unchanged.

## The repro (before)

`tests/pullback.eval.js` on the old code (`/private/tmp/claude-501/gallery-pullback5/before/`, strips `before-ch1-strip.png`, `before-ch3-strip.png`), the same timeline for chapters 1 and 3, seconds from the goal:

- 6.0 the cursor sets off over the live game (the game layer, lane D's page stretched over the whole view); 9.0 the window closes; 9.2 "Back to work." full screen.
- 10.8 the flip to the office; 10.8 to 12.3 the pull out to the chair; 12.4 the next stretch.
- The warp: the flip landed at the dive's narrowed field of view (60.2 degrees) and the pull out widened it to 70 while the eye went back 0.38 m, a dolly zoom of up to 18 to 23 degrees a second that bent the room round the screen.
  Before that, the drain soaked over a page stretched non-uniformly to the viewport, and at the cut the page jumped from that stretch to the monitor's own shape.
- What was fine already: the page was fitted to the monitor on every frame of the pull out (worst 0.1 px), no island time passed and no creature was stepped after the flip.

## Files touched

- `src/office/cinema.js`
  - The flip back from the game lands at the plain field of view (`screenView(fill, fov)` takes the field of view; `onLayer` uses `screenView(1, baseFov)`), still edge for edge.
  - `leanBack(seconds = 1.8)` (new move, exported on the cinema): from the screen into the chair. Position eased with `smoother` and arriving at the chair's distance 85% of the way; the head turning to the rest view by 90%; over the second half the chair rolls back past its rest (`leanPush`, at most 5 cm, the eye sinking up to 1.8 cm, the head lifting up to 0.035 rad) and settles forward into the rest view by the end, still at both ends. Numbers in `LEAN`.
  - `seat()` in the chair already at the rest view is no move (it was a 0.8 s glide from the rest view to itself at the start of every stretch, which made `cinema.active` true: the office panel faded out and in, the next task waited).
- `src/story/story.js` `finishChapter()` only: `setStep('leave')`, record the island position, `haunt.live(true)` held as `'live'`, the chair locked (held as `'chair'`), `flip('office')`, `cue(cinema, 'leanBack', [STORY.leanBack])`, `cue(desktop, 'autoClose', [], 3)`, `hideGameWindow`, `release('window')`, `putAway('live')`, `putAway('chair')`, `begin(ch + 1)`.
- `src/story/chapters.js`: `STORY.leanBack: 1.8` (and a comment: `pullOut` is now only the ending's).
- `docs/STORY.md` "Going in and coming back": the new order.
- Tests: `tests/cinema-moves.test.js` (+5: the plain-fov landing, `leanPush`, `leanBack` end to end, `leanBack` with nothing to lean from, `seat()` at rest), `tests/story-engine.test.js` (the chapter 1 end rewritten to the new order; +2: nothing of the next stretch while the lean and the close are waited out to their limits, and a cut off mid-lean putting the window, the live island and the chair away), new `tests/pullback.eval.js`.

## Key decisions

- **A new move, not a new `pullOut`.**
  The ending still calls `pullOut` after the window refuses to close; "leave the ending as it is" is kept literally.
  The one thing the ending shares is the landing at the flip, which is now at the plain field of view: its pull out no longer zooms either (same path, same 1.6 s).
- **No field of view change at all** rather than a smoother one: a field of view that widens while the eye moves back is the warp, however smooth.
- **The chair is locked from the flip until the window has closed.**
  Before, nobody could stand during "Back to work." (it played in the game layer, then the cinema was moving).
  Now the close plays at the desk with the camera still, and a W would have stood you up and hidden the page, the close and the words with it.
  The office panel shows its "held" row (Mouse: use the computer) during the close.
- **The game window is not touched before the flip.**
  It is still `'full'` from the Play click, the cover gone, `screenMode` `'island'`, so the page on the monitor is a hole onto lane H's live quad, and its title bar is hidden until `autoClose` slides it in.
  Nothing in lane D needed to change: `autoClose` already worked inside the office monitor.
- **The island stops at the flip as before** (main.js steps time and creatures in the game layer only); the picture keeps its shader motion through `haunt.live`.

## Dead ends

- Screenshots in real time for the lean: under load one `page.screenshot` takes 0.4 to 2.5 s, longer than the lean.
  The eval holds the page's animation frames for the four frame-exact shots and hands them back with a timestamp shifted by the hold, so main.js's clock has no gap and the camera never jumps for a screenshot.
  It cannot do that once lane D's close runs (its waits are `setTimeout` and Web Animations, which a held frame does not hold), so the last shots are real time and one can be missed on a busy machine.

## Gotchas

- `D.update(dt)` is the last thing in the frame that places anything; the eval records there and computes the page's quad from its own `matrix3d` against the monitor projected with the same camera.
- Timeline numbers in the eval are the frame clock (the dt main.js gives every lane), not wall time.
- On a busy machine lane D's 0.15 s between the window closing and "Back to work." can fall inside one frame; the eval accepts the same frame but never the words over an open window.
- `tests/e2e-story2.eval.js` (not mine) `leaveChapter()` should still hold: it waits for the flip (the camera within 0.7 m of the monitor: now 0.43 m), the chair and `desktop:window {open: false}`. Not run here.

## Proof

- Unit tests: `node --test 'tests/*.test.js'` 1032 / 1032 (parkour-course's timing test failed three times along the way under a load average over 20, and passed alone each time).
- `tests/pullback.eval.js`, final run: 42 / 42 PASS, no page errors, boot 2015 ms, 61 fps.
  Chapters 1 and 3, seconds from the goal (frame clock): the flip 5.57 / 5.55, the lean 1.79 s to 7.36 / 7.34, the cursor 7.82 / 7.80, the window closed 10.87 / 10.82, "Back to work." 11.02 / 10.95, the next stretch 12.62 / 12.55, the next task 13.21 / 13.15, the work line 13.27 / 13.22.
  The page drawn and fitted on every frame of the lean (105 and 110 frames, worst 0.06 and 0.07 px); 0.47 m back; the field of view 70 throughout; the fastest 0.64 m/s, no frame over 2.0 cm; the window open and the island live on every frame from the flip to the close; one island time from the flip to the next stretch; no creature stepped in the office; a real W during the close leaves you seated; the chair let go once the stretch begins.
- Strips (8 frames: the last of the game, the flip, the lean at a third and two thirds, the chair, the cursor, the drain, "Back to work."):
  `/private/tmp/claude-501/gallery-pullback5/after-ch3-strip.png`, `/private/tmp/claude-501/gallery-pullback5/after-ch1-strip.png` (7: its cursor shot was missed to load), and before: `/private/tmp/claude-501/gallery-pullback5/before-ch1-strip.png`, `/private/tmp/claude-501/gallery-pullback5/before-ch3-strip.png`.
  Frames: `/private/tmp/claude-501/gallery-pullback5/after/pb-<ch>-<n>-<what>.png`, `/private/tmp/claude-501/gallery-pullback5/before/pb-<ch>-<nn>-<what>.png`.

## Useful for

Anything that changes how a chapter ends or the office camera's moves; proving camera moves frame by frame in a real page (the held-frame screenshot and the per-frame fit check in `tests/pullback.eval.js`).
