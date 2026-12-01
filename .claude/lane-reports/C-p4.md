# Lane report: C phase 4 (camera, walking and wiring)

## Task

Part 1 of story mode v3, lane C: getting up from the office chair, walking the floor, using things, sitting down, the pointer's rules while you stand, the faster and windier dive, and all wiring of the new office modules in `main.js`.
Then three part 2 jobs the orchestrator sent mid-task, each its own commit: the satchel closes straight into play, the chest overlay (`game.openChest`), and filling the world's chests at boot.

## Files touched

- `src/office/walker.js` (new): `createWalker(game)` is `game.walker`.
  - Contract fields: `posture`, `standUp()`, `sitDown()`, `lock(on)`, `pos`, `eye`, `yaw`, `pitch`, `target`, `update(dt)`.
  - Extras: `locked` (read by the stand-up rule), `stats.updateMs`.
  - Events: `office:posture`, `office:use`, `office:step`, `office:target`.
  - Pure exports for tests and for `main.js`: `viewDir`, `rayBox`, `pickThing`, `keepInside`, `mayStandUp`, `standsYouUp(game, e, focused)`, `isTyping`, `fallbackRoom`, `besideSeat`, and the numbers (`EYE` 1.62, `WALK_SPEED` 2.2, `REACH` 2.5, `STEP_LENGTH` 0.55, `USE_EVERY` 0.4, `STAND_SECONDS` 0.7).
- `src/office/cinema.js`: `rise(to, seconds)`, `settle(seconds)`, `afoot`, `diving`, `diveEase`, `diveKick`.
  `look` / `lookAt` turn the walker's own `yaw` / `pitch` while it has the camera.
  `seat()` and `dollyIntoMonitor()` sit you down first when you are on your feet.
  The dive: default 1.2 s (was 1.8), an accelerating ease, a 9 degree kick of the field of view over its first half, `office.haunt.rush(seconds)`.
  A dive whose paint clears with no flip pulls back out to the chair.
- `src/main.js`:
  - loads `./office/walker.js`, `./office/haunt.js`, `./ui/office-ui.js`; `noHaunt`, `noWalker`, `noOfficeUi`; `noOffice` and `noDesktop` and `noCinema` gained the phase 4 fields.
  - frame order: story, office, haunt, cinema, walker, (controller in the game layer), render, desktop, hud, story UI, office UI.
  - the pointer: `standing()`, `wantsPointer()`, `lockForFeet()`, `syncPointer()`, the `office:posture` listener, the stand-up keydown.
  - part 2: `backToPlay()` in `closeOverlay`, `game.openChest`, generated and saved chests.
- `src/player/input.js`: `needsGesture`, `lockSoon()`, `wantsLock`.
- `src/player/controller.js`: header comment only.
- Tests: `tests/walker-moves.test.js` (25), `tests/walker-cinema.test.js` (11), `tests/walker-input.test.js` (6), `tests/walker-proof.eval.js`, `tests/walker-lock.eval.js`, `tests/e2e-modes.eval.js` (office checks), `tests/smoke.mjs` (`__input('keydown' | 'keyup', code)`, and the two-module 404 leniency).

## To tighten at integration (the leniency asked for)

- `loadIfThere()` in `src/main.js` asks the server with a HEAD request before importing `./office/haunt.js` and `./ui/office-ui.js`, and a 404 means "use the no-op, quietly".
- Chrome logs that 404 itself, whatever the page does, so `tests/smoke.mjs` lets exactly that console line through for those two paths (`NOT_YET`).
- Both carry `TODO(integration)`.
  When both files are committed: load the two with `load()` like every other module, and delete `NOT_YET` and `notYet` from `smoke.mjs`.
- State when this was written: `src/ui/office-ui.js` is committed; `src/office/haunt.js` is in the worktree but not yet committed by lane H.

## Key decisions

- **`posture` is `'standing'` from the first moment of getting up until you are back in the chair.**
  So `posture === 'standing'` is exactly "the mouse is the view's": the lock is asked for in the keydown that starts the rise and let go once the sit-down has ended.
  Inside, the walker has four phases (seated, rising, standing, sitting); the cinema has the camera in all but standing.
- **The walker watches the cinema; they never call each other in a circle.**
  `standUp()` calls `cinema.rise()` and `sitDown()` calls `cinema.settle()`; after that the walker only reads `cinema.drivesCamera` and `cinema.active`.
  When the cinema takes the view back by itself (`cinema.seat()` from the story, a dive while you stand) the walker follows it into the chair and says `office:posture seated` when the cinema is done.
- **Getting up and sitting down always finish.**
  Every other cinema move takes over from a running one; `look`, `lookAt`, `seat` and `dollyIntoMonitor` asked for during a rise or a settle start as it ends, in the same tick, so `cinema.active` never drops in between.
  A layer flip is the one thing that ends them early, and it puts the walker back in the chair.
- **"The dive only starts from the chair" is read as: on your feet you are sat down first, then it dives.**
  A resolved no-op would have left the story flipping to the island with no paint over the cut.
  The walker stays `'standing'` (carried) through that sit-and-dive, so the pointer lock is never dropped on the way into the game.
- **`lock(on)` stops the player, not the story.**
  Locked: W does not stand you up; on your feet you cannot walk or use things and `target` is null; the mouse still looks.
  `standUp()` and `sitDown()` are the story's calls too and go through locked or not.
- **The pointer through a dive.**
  Seated in the office a locked pointer is let go by `syncPointer()` at the top of the next frame, unless `cinema.diving`.
  That one frame is what lets the story's `await walker.sitDown()` followed by `dollyIntoMonitor()` keep the lock for the game.
- **A sit-down from far away takes longer**, in proportion to the distance past 2.5 m, up to 2.6 times 0.7 s (the story can seat you from across the room).
- **Nobody climbs a desk:** the walker's body has `stepUp: false`.
- **Footsteps count metres really moved**, so pushing at a wall is silent.
  The head bob dips once every two footsteps (2 Hz at full pace); one dip per footstep at 0.55 m would be 4 Hz.
- **The W that stands you up keeps walking if it is still held:** `input.js` hears the keydown before `main.js` does and the input was off, so `main.js` sets that key down itself after `standUp()`.
- **Creation order:** office, haunt, desktop, cinema, walker, office UI, then the story, then the story UI.
- **`noOffice.spots` is `{}`**, not null, so `office.spots.cooler` reads undefined instead of throwing.
- **Part 2, the satchel:** only mode `'inventory'` (the satchel and the chest) goes straight to play; signs and naming keep the old path through `'resuming'`.
  With the pointer free after an Esc close, a second Esc does nothing (it is not turned into a pause, since a double Esc would then read as the pause this change removes).
  A lock that arrives while an overlay is open again is let go.
- **Part 2, `openChest`:** it checks `inventoryScreen.openChest` exists before opening the overlay, so a missing chest screen opens and closes nothing.

## Dead ends

- `inOutCubic` for the rise: three times the average speed at its middle, a lurch in a 0.7 s move.
  It uses `smoother` now.
- Silencing the 404 of a missing module from the page: not possible, Chrome logs a failed resource by itself (a `fetch` HEAD as much as an `import()`).
  Hence the filter in `smoke.mjs`.
- Catching the `import()` error to tell "missing" from "broken": both are a `TypeError`, and a module with a missing dependency looks the same.
  The HEAD request is the only precise test.
- Staging single hunks of a file in the shared index: `git commit -- <path>` commits the file as it is on disk, and a plain `git commit` could sweep up another lane's staged files.
  I took lines out, committed, and put them back.

## Gotchas

- `desktop.js` listens for `keydown` on `window` in the capture phase and stops the event when its task takes the key.
  `main.js`'s stand-up handler is on `document`, so a task that swallows W, A, S, D or Space keeps you in the chair.
  That is lane D's side of the rule ("no text field of the desktop has focus").
- `navigator.userActivation`: an event built in the page carries none, a `__input` key or click does, Esc never does, and it goes stale after about five seconds.
  `tests/walker-lock.eval.js` waits for that with `stale()`.
- A smoke page has no pointer lock, so `input.locked` there means drag-look.
  In drag-look a press on the computer's page (when it is under the pointer) never reaches the canvas, so you cannot look or click through your own monitor while standing; with a real lock every mouse event goes to the canvas.
- `tests/walker-lock.eval.js` installs a pretend lock (`document.pointerLockElement`, `canvas.requestPointerLock`, `document.exitPointerLock`) before anything has asked for one.
  Once `input.js` has entered drag mode it stays there for the session, so the pretend lock must go in first.
- `tests/walker-proof.eval.js` and `tests/walker-lock.eval.js` stop the director (`game.story.update = () => {}`) after `story.debug.skip()` so no arrival interrupts them, and put it back.
- `STORY.dolly` (lane S, `chapters.js`) is still 1.6; the dive is tuned for about 1.2.
- At 2.2 m/s a footstep every 0.55 m is four `office:step` events a second (lane A).
- `office.stand.yaw` (lane R) faces the front wall, so the first thing you see on your feet is mostly wall and the clock.
- Not run by me: `tests/e2e-story2.eval.js` (the whole story; not my file, and the director was changing under it).
- While I worked the full unit suite had failures from files other lanes had open (`office-props`, `gen-mine` rubble, one `story-engine` test); none in my files.

## Proof

- Unit tests in my files: 63 / 63 (`walker-moves` 25, `walker-cinema` 11, `walker-input` 6, `cinema-moves` 16, `cinema-wiring` 5).
- `tests/walker-proof.eval.js`: 32 / 32 PASS on both of its runs, no page errors, boot 484 ms and 635 ms, 61 fps (60 fps while walking).
  The numbers of the first run: a real W stands you up in 716 ms with no step over 2.2 cm a frame; 15.5 m to the cooler round the desks at 2.09 m/s, 28 footsteps; the cooler and the door used; two seconds into the door and into each wall, never outside the bounds; the chair click sits you down in 773 ms; the computer's page takes a press again.
  The second run was with lane H's real `haunt.js` in the worktree.
- `tests/walker-lock.eval.js`: 19 / 19 PASS, no page errors, 10 lock requests, none refused.
- `tests/e2e-modes.eval.js`: 49 / 49 PASS, no page errors, boot 649 ms, 61 fps.
- `walker.update`: 2 µs a call in the browser on your feet with W held (3 µs averaged in the frame loop); under 100 µs is asserted in node with 30 things.
- Screenshots: `/private/tmp/claude-501/gallery-C4/proof2/` (`walker-01-seated.png` to `walker-11-seated-again.png`), `/private/tmp/claude-501/gallery-C4/lock1/` (`lock-01-office-standing.png`, `lock-02-game-pointer-free.png`, `lock-03-chest.png`), `/private/tmp/claude-501/gallery-C4/modes4/modes-01b-story-office-standing.png`.

## Useful for

Anything that touches the office's two postures, who has the camera when, pointer lock across the office and the island, the dive, closing overlays without a pause, the order modules are made and stepped in `main.js`, or proving pointer-lock behaviour in a headless page.

# Integration (after every lane had landed)

Task: the orchestrator's integration list for lane C's files: tighten the loader, bring the stand-ins up to the contracts as built, rewrite `tests/e2e-story2.eval.js` for story v3, update `tests/e2e.eval.js`, and run the other evals.
This section was written while the Mac was on battery, when no long headless run was allowed: what is marked "not yet run" was written from the code and has never been in a page.

## Done, and proven without Chrome

- **The loader is strict again.**
  `loadIfThere()` is gone from `src/main.js` and the `NOT_YET` allowance from `tests/smoke.mjs`: a missing `haunt.js` or `office-ui.js` is a `[boot]` error like any other module.
- **Stand-ins match the contracts as built.**
  - `src/core/stubs.js`: the inventory screen stub has `openChest() { return false; }`, `highlight() {}`, `isChestOpen: false`, `chestAt: null`; the entities stub has `horde() { return false; }`.
  - `src/main.js` `noOffice`: `stage`, `placed`, `state: null`, `setStage` and `playEnding` as settled Promises, `meadowDesk: null`, `placeMeadowDesk()`, `hitMeadowDesk()`.
  - `noDesktop`: `covering`, `task`, `gameWindow: 'hidden'`, `breakOpen`, `away`, `dark`, `rect`, `monitorRect`, `setStage()`, `showGameWindow` as a settled Promise, `finishTask()` returning false, and `screenMode: null`.
    It is null on purpose, not `'work'`: lane H's haunt and lane R's room read a string as "the computer has said what its screen shows", and with `'work'` the island would never show on the screen of a game whose desktop failed to load.
  - `noHaunt`: `paint.at()`, `screenMaterial()`, `stage`, `state: null` (`live(on, view)` already took any arguments).
  - `noCinema`: `seated`, `covered`, `view: null`, `wipeState: null`. `noOfficeUi`: `opening: false`.
- **No pointless "click to continue" card where there is no pointer lock.**
  The flip into the island (and the dive's own request) asked `navigator.userActivation` even when the input is drag-look, which needs no gesture.
  Every smoke page, and any browser without pointer lock, got the card whenever Play was not a real click.
  `main.js` `onLayer` and `cinema.js` `lockPointer` now ask `input.needsGesture` first.
- Unit suite: 1063 / 1063 (`node --test 'tests/*.test.js'`), with one new cinema test for the rule above.

## Written, not yet run

- `tests/e2e-story2.eval.js`: the whole of story v3 in one run, 88 checks.
  The opening; office 1 with the break, a real walk to the cooler, arrival 1 watched from there, the walk back, the chair, a real click on Play; chapter 1 with a real held click on the trunk; office 2 with a real walk to the printer and arrival 2 watched standing; chapter 2 in the satchel with real clicks on the circled things; offices 3 to 5 cut short, each arrival watched, Play clicked; chapter 3 with a real click on a sketched cell, the chest, the torch taken and put down; chapter 4 with the sword, the horde, one monster beaten with two real clicks, two hits a kind, kills that are not yours, a full kind that stops coming, a death on purpose, a save and a second page booted from it, the night held, the dawn; chapter 5 with the rubble, the chest, the diamond; the ending.
  It ends its result with a `hooks:` line: every debug hook or direct call it used, and why.
- `tests/e2e.eval.js`: the survival loop under the new rules (what is gathered is packed and the hand stays empty; what is crafted or taken from a chest lands in the hand; a held block goes down on a left click; a tool places nothing on a right click; the kid's torch taken from the old house's chest with real clicks; the satchel and the chest close straight into play; the save under `memory-game-save-v3` with the story at v 3 and the chests).
- `tests/office-drag.eval.js`: only its last case changed. It waited for phase 3's inbox coming back; story v3's first arrival takes the screen with its one dot instead.

## Waiting for the Mac to be on mains

One run each, in this order: `tests/e2e-story2.eval.js` (then whatever it needs fixing, in the eval or as a report to the lane whose code it is), `tests/e2e.eval.js`, `tests/e2e-modes.eval.js`, `tests/office-drag.eval.js`, `tests/net-two-pages.eval.js` (with `--relay --query 'mode=host&name=Ada'`).
Then this section gets its counts, boot times and frame rates, the bugs the evals found in other lanes' code, and the list of what is only proven through a debug hook.
Low Power Mode caps headless Chrome at 30 frames a second: a reading near 30 is that cap.

## Found by reading, for other lanes

- **Lane S, `src/story/story.js` `waitForPlay()`:** `wantClick` is true whenever `game.desktop.showGameWindow` is a function, and `main.js`'s no-op desktop has always had that method.
  So with a lane D that failed to load, Play is waited for the full `STORY.autoPlay` (15 s) with nothing on screen to click; `STORY.autoPlayAlone` (3 s, "with no desktop at all (a stubbed lane D)") is never used.
  `!desktop().isStub` would tell the two apart.
