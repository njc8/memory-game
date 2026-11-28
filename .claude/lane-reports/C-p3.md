# Lane report: C phase 3 (camera and wiring)

Task: story mode v2's camera (`createCinema`: the seated office view, scripted looks, the dolly into the monitor and the pull-out, paint and paper wipes), the layer gating and wiring in `main.js`, and `tests/e2e-story2.eval.js`, which plays the whole v2 story to the ending.

## Files touched
- `src/office/cinema.js` (new): `createCinema(game)` with `seat(pose?, s)`, `stand(s)`, `look(yaw, pitch, s)`, `lookAt(p, s)`, `dollyIntoMonitor(s)`, `pullOut(s)`, `wipe(kind, s, {hold, onCovered, from})` (all Promises; the wipe's has `.covered`), `active`, `drivesCamera`, `covered`, `wipeState`, `view`, `stats`, `update(dt)`.
  Also the pure helpers `monitorView`, `anglesTo`, `seatedLook`, `chairEye`, `wrapAngle`, `SEATED_EYE` (1.18, shared with lane O's props), `SEATED_LOOK`.
- `src/main.js`: loads O, D and C in story mode with no-op fallbacks.
  `game.layer` is an accessor (story starts `'office'`; multiplayer is always `'game'`), and `onLayer` reacts to the story's flips.
  Time, entities and regen run only in the game layer, and the frame order is story, office, cinema, controller/interaction, render, desktop.
  Pointer lock is used only in the game; in the office Esc pauses. `'desktop'` (the meadow computer) counts as a live mode.
- `src/player/controller.js`: `update(dt, {hold: true})` takes no keys or looks but keeps physics; a layer flip resets sprint, bob and FOV kick.
- `src/player/interaction.js`: stands down in the office and while `cinema.active`; clears on a layer flip.
  After the ending (`story.state.done`), a left or right click on the meadow desk calls `game.desktop.openFree()`, using `office.hitMeadowDesk` (O's exact pieces), else O's box, else `rayDesk` on `places.meadowDesk`. The desk is never broken.
- `tests/cinema-moves.test.js` and `tests/cinema-wiring.test.js` (20 node tests); `tests/e2e.eval.js` (free play after the ending); `tests/e2e-modes.eval.js` (the v2 office boot and drag look); `tests/e2e-story2.eval.js` (new).

## Key decisions
- The story director owns the flip (orchestrator); the cinema and main.js only react.
  `dollyIntoMonitor` ends with paint blooming out of the screen and holding. S flips under it, and its `wipe('paint')` call reveals the held cover instead of starting a new one.
  A held cover reveals by itself after 2.5 s, so the screen is never left covered.
- A flip office <- game while playing places the camera at the screen at once (`monitorView`: the screen just fills the view, narrowed FOV), so the cut from D's full-screen "Back to work." to the monitor is seamless.
  `pullOut` glides back to the chair; if nobody calls it within 1.2 s, the cinema pulls out by itself.
- The island player keeps its own place on `game.localPlayer` the whole time; the office pose lives in the cinema (`view`).
  In the game layer, a scripted look turns `player.yaw/pitch` itself (the controller still places the camera, held still).
- Seated look: a canvas pointer drag in the office (the input module is disabled there, so the real cursor works the desktop), or `input.lookDelta` when pointer-locked, within ±55° yaw and +30°/-42° pitch of the rest view.
  The clamp is soft: a view a scripted move left outside the range (the blinds behind you) is never pushed further out and never snaps back.
- The ending: lane O's office stands in island coordinates, so a flip to the game once the walls have peeled keeps the camera in the chair (no cut).
  `stand()` rises from there onto the measured floor and takes a 0.3 m step back. If called with no chair, it sits down where the player stands first. If the story never calls it, it stands by itself after 4 s.
- New moves take over from wherever the running one got to (its Promise resolves), so nothing snaps. Moves and wipes freeze while paused.
- Pointer lock for the game is asked for at the start of the dolly, inside the Play click's user activation.
  On the flip, main keeps an existing lock; otherwise it asks only if `navigator.userActivation.isActive`, else it shows the "click to continue" card. A refused request would count towards input.js giving up on pointer lock for the session.
- Wipes are a canvas in `#ui` at z-index 8 (above the HUD and D's desktop, below the menus at 10).
  It is drawn at a quarter of the CSS resolution into an ImageData and scaled up softly. Paint is watercolour washes multiplied into warm paper (sky, lake, meadow, a golden bloom at the origin) with darker drying edges. Paper is a sheet with a torn edge sliding right to left, with a soft shadow ahead of and behind it.
  The paint's colours and fronts are prepared once per wipe; a frame only compares and blends.

## Dead ends
- The first paint wipe blended all seven pigments by noise and came out a muddy peach-brown; the wash-by-height version reads as the island.
- The first paper edge used per-row white noise and looked like a comb; fibres now ride on a smooth line, and the shadow uses the smooth line.
- Sampling "was the screen covered at the flip" by polling cannot work: S flips and calls `wipe('paint')` in the same tick. The e2e snapshots the wipe inside the `layer` event instead.

## Gotchas
- Puppeteer's `page.evaluate` has a 180 s protocol timeout (smoke.mjs does not raise it).
  e2e-story2 runs the story clock at 1.5x (`story.debug.hurry`) and skips the thought holds after chapter 1, taking about 115 to 120 s. A busier machine could push it over; then the eval reports "finished inside the time budget" FAIL rather than hanging.
- D's `autoClose()` waits on timers, so the story can flip between frames. Anything that reads the camera between frames now sees the right layer (the cinema places it inside the flip).
- `hurry` above 1.5 shortens the story's cue timeouts below D's `autoClose()` (about 4.4 s), which makes the story move on before "Back to work." finishes.

## Seams for the orchestrator (outside lane C's files)
- Audio in the office: `src/audio/ambience.js` follows `game.localPlayer`'s island position and the hour, so the island's birds, wind and water keep playing at the desk. STORY.md wants nothing but the keyboard until the first colour.
  This needs a layer check in ambience (no phase 3 owner), for example ambience levels to 0 while `game.layer === 'office'`.
- S and O disagree on what `places.meadowDesk` is. O stands the chair on that cell with the desk 0.9 m ahead; S's `deskSpot()` treats it as the desk and puts the wake-up spot (`world.spawn`) 1.5 m behind it, which is about 1.5 m behind O's chair.
  The ending itself is fine (the cinema stands up from O's chair), but waking up after a death in free play lands behind the chair.
- smoke.mjs could take a `--protocol-timeout` (or set `protocolTimeout: 600000`) so a whole-story e2e is never at the mercy of machine load.
- The D and O monitor corner order: D's fit expected the first corner top-left, while O lists bottom-left first, so the page stayed unfitted at 0,0. D's working tree has since fixed it (uncommitted when I last ran), and e2e-story2 now checks "the computer's page lies on the monitor" (offset 0 px after the fix).

## Proof
- Unit tests: `npm test` 394 / 394 (20 are lane C's).
- `tests/e2e-story2.eval.js`: 47 / 47 PASS, no page errors, 118 s.
  It covers the office stretch, the five interruptions (the head turning to the blinds and back in chapter 2), the dive under paint for each chapter (closest 0.49 m, cover held at every flip) and playing with the goal on screen. Played for real: a tree punched, the pickaxe crafted into the hand, the night run to dawn, the kid's chest broken (diamond); chapter 3's shelter goes through the debug hook.
  It also covers "Back to work." with the pull-out to the chair, the refused close blooming, the peel, standing up in the meadow free with Things to do, the meadow computer opening on a click, and Esc walking away.
- `tests/e2e-modes.eval.js`: every check PASS. The office boot (real lanes O, D, C, the camera in the chair, no controls or lock, time and creatures still), a real pointer drag turning 0.74 rad and stopping at 0.96 rad, Esc pausing, then free play with the sheep right click and the save. All host and join checks are unchanged.
- `tests/e2e.eval.js`: 24 / 24 PASS (the survival loop in free play).
- Boot 975 to 2068 ms depending on machine load; 61 fps quiet, 49.5 fps during a loaded run.
- Per frame (browser, 1280 x 800): cinema 13 µs in the office, 12 µs in the game, 0.44 ms while a paint wipe runs (0.36 ms paper, nothing extra while a cover is held); controller 29 µs, interaction 20 µs.
- Screenshots in `/private/tmp/claude-501/gallery-C/story2e/`: `story2-10-office.png`, `story2-11-window.png` .. `story2-51-window.png` (the five interruptions), `story2-12-paint.png`, `story2-13-play.png` .. `story2-53-play.png` (the five chapters), `story2-14-thought.png`, `story2-15-back-to-work.png`, `story2-60-bloom.png`, `story2-61-walls-peel.png`, `story2-62-meadow.png`, `story2-63-free-desktop.png`.
  The wipes are in `/private/tmp/claude-501/gallery-C/wipes3/` (`wipe-paint-1-half.png`, `wipe-paint-2-held.png`, `wipe-paint-3-reveal.png`, `wipe-paper-1-half.png`, `wipe-paper-3-reveal.png`).

## Useful for
Future work touching story mode's camera, layer flips, wipes, the seated office, the ending's stand-up, pointer lock across layers, or the whole-story e2e.
