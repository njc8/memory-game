# Lane report: S-p4 (the office director, story mode v3 part 1)

Task: sequence the office of docs/STORY.md v3 across lanes R, H, D, C and A (docs/PHASE4.md "S: the office director").
The opening, five office stretches with their errands, the five arrivals' choreography, the flat lines for using things, and the rules that keep the office from ever waiting on the player.
The island's chapters are untouched (part 2).

## Files touched

- `src/story/story.js`: the director.
  It keeps the clock, the guards, the steps, the stretches and the chapters; the arrivals moved out.
  New step `opening` (chapter 0) before chapter 1's `office`.
- `src/story/arrivals.js` (new): one function per arrival (`firstColour`, `printer`, `sheep`, `dark`, `morning`), each `async (c, variant)` over a context of the director's own helpers.
- `src/story/office-words.js` (new): the two opening lines and the flat line per kind of thing.
- `src/story/chapters.js`: office and arrival numbers only.
  `STORY.autoPlay` 15, `STORY.refuseWait` 10, `STORY.dolly` 1.2 (the orchestrator's note: lane C tuned the dive), `CHAPTERS[2].window` `'pages'`, each chapter's `office` stretch, and `STORY.opening / reach / sayHold / sit / chairPath / first / printer / sheep / dark / morning / sheepLeaves`.
  Phase 3's interruption numbers that nothing reads any more are gone (`look`, `blindsRise`, `blindsLook`, `flicker`, `dripRise`, `dawnRise`, `dawnHold`, `bleatAfter`, `flowerAfter` at the top level).
- `src/ui/office-ui.js` (new): `createOfficeUi(game) -> { update(dt), showOpening(lines) -> Promise, say(text, seconds), dispose() }`.
- `styles/office-story.css`: the black, the two lines, the flat line.
- Tests: `tests/story-engine.test.js` (46), `tests/story-arrivals.test.js` (13), `tests/story-chapters.test.js` (18), `tests/office-words.test.js` (5).
  The engine tests play the whole office in order against recording fakes of the room, the haunt, the desktop, the camera, the walker and the office's words, and then: no walker, no haunt, no lanes at all, a player who never stands, a player who stands and never sits, a Promise that never settles in every new call, a save restored at each chapter, a scene cut off mid-arrival.
  The arrival tests play each arrival by itself against a small recording context.

## Key decisions

- **The opening is chapter 0, step `opening`.**
  `walker.lock(true)`, `props.blackout(true)` (the room is dark and its hum gone under the black), `officeUi.showOpening(OPENING)`, 1 s of dark floor while the black lifts, `props.lightsOn(2.5)` (lane R's ends the blackout), 0.6 s, then `begin(1)` opens the desktop.
  A save written during it has chapter 0 and plays it again; any later save skips it.
  `story:step {chapter: 0, step: 'opening'}` is emitted (lane A already listens for it).
- **`office-ui.js` owns its own timing** (0.9 s of black, then 3.3 s a line, the black lifting over 1.4 s); the Promise resolves as the black starts to lift, so the lights come on under it.
  `showOpening([])` lifts the black at once (how the story cuts it short).
  Its clock stops in `boot`, `title`, `paused`, `dead`.
- **The flat line is a small grey plate** in the computer's own system type and greys (the look of the desktop's "Today" list), bottom centre, 2.5 s, then a 0.6 s fade.
  Readable over the lit room and the dark one.
- **A stretch is a few numbers in `CHAPTERS[n].office`**, read by one `updateOffice`:
  - 1: `{breakAt: 20, seated: 25, reach: 'cooler', max: 60}`.
    Arrival 1 starts within 2 m of `spots.cooler` on your feet or on `office:use` of the cooler (only once the break is up), 25 s after the break if you never stood, or 60 s in.
  - 2: `{errand: 'print', errandFrom: 4, errandBy: 8, reach: 'printer', wait: 20, max: 30}`.
    "Print the report." comes up when a task is finished (not before 4 s) or 8 s in.
  - 3 and 4: "Shred the report." at 2 s, then the spreadsheet or Sync lined up (1 s after a finished task, or at 9 s / 7 s whatever is on screen), the arrival 4 s / 3 s into it, `max` 20 / 16.
  - 5: the shredding at 2 s, the morning at 5 s.
- **Stages rest the room unseen.**
  Phase 3 called `stage(n)` right after the interruption, with the player still in the room.
  In v3 that would let a rest state snap away what the arrival raised (lane R's lights back on while you walk the painted path in the dark, lane H's sheep going idle instead of looking at you, the wall glow off).
  So `stage(n)` is always `{instant: true}` and is called when a part starts and right after the flip into the game; never between an arrival and its dive.
  The one exception is inside arrival 4: `office.setStage(4, {instant: true})` under the black, so `blackout(false)` restores a room whose strip lights stay off.
- **`hold(key, undo)` / `putAway(key)` / `release(key)`.**
  Anything a scene raises that is not part of a stage registers how to put it away (the break pop-up, the dot, the black, the lock on the chair, the leaves, the live island, the path, the game window).
  The scene puts it away at its moment; whatever is still held when a scene is cancelled or breaks is put away then.
  This is what makes `debug.arrival(n)` and `debug.goto(n)` safe to call mid-arrival.
- **Play from the chair.**
  While the window waits and you are standing, `haunt.pathTo(feet)` is kept (again after 2 m of wandering, at most once a second), `haunt.clearPath()` when you sit.
  One timer of `STORY.autoPlay` from the window opening; then, or on Play, `walker.sitDown()` if you are standing, then the dive.
- **Arrival 1** exactly as the contract, with two additions: the other monitors go dark `order: 'far'`, and the break pop-up is put away with the screen (at `dot(true)`), not at the hush.
- **Arrival 3 runs beside lane D's one call**: `showGameWindow('spreadsheet')` paints the cells and grows the window by itself (about 9.7 s), and lane H's sheep takes about 10.6 s to cross the floor.
  So the sheep sets out 0.3 s in, unseen behind the cabinets, and stops to look at you about a second after Play appears; the bleat, grass and flower come while it walks.
  The arrival ends when the window is open: a click on Play never waits for the sheep.
- **Arrival 5 overlaps its steps** (the part is 15 s all told): the screens start to turn 1.2 s into the 3 s of rising light, and the window starts on yours 1.2 s after that.
- **Arrival 4 keys on lane D's `desktop:sync {below}`** (the bar passing zero), then 1 s, then the black; with no such event, 4.2 s.
- **`audio.play('office:wind', {seconds})`** is called by the story with the pages (8 s) and at every dive (lane A's module expects the story to ask; neither lane C's dolly nor lane H's pages does).
- **The ending's office side**: `haunt.live(true)` while the walls peel and `haunt.sheep('leave')` 1.2 s before you stand, both in lane H's contract and called by nobody else.
- **The shredder has no line.**
  docs/STORY.md's table has nine rows and none for the shredder, so `office-words.js` gives it none (the brief's test wording was "every kind except chair").
  `SILENT = ['chair', 'shredder']`; one line of data and one test line to change if a line is wanted.
- **`debug.arrival(n)`** returns a Promise: true when the arrival has played, false if it was cut off.
  `debug.arrived` reads true while the story waits for Play.
- **Cut-off scenes are clean**: the story's waits, tweens and cues never leave an unhandled rejection behind, and a scene replaced before it began never begins.

## Proof

- Unit: `node --test 'tests/*.test.js'` 949 of 949 (story engine 46, arrivals 13, chapters 18, office words 5).
- Smoke, twice, both clean (no page errors, no `[boot]` stub lines): `node tests/smoke.mjs --lane S4 --port 8405 --out /private/tmp/claude-501/gallery-S4/run2 --eval /private/tmp/claude-501/gallery-S4/office-look.eval.js`.
  Boot 630 ms and 863 ms, 61 fps both times, 24 of 24 and 27 of 27 checks.
  The eval is not in the repo (lane S owns no eval file): it plays the opening, uses a thing, walks to the cooler with real keys for arrival 1, walks back, sits, presses Play, comes back to work, then plays arrivals 2 to 5 with `debug.arrival`, and ends by standing and never sitting.
- Cost: `story.update` median 0 ms, p95 0.1 ms, p99 0.1 ms over 8543 frames; the worst frame, 1.9 ms, was inside chapter 1's play (the island's route search), not the office.
- Measured in the page: the opening 11.9 s; arrival 1 about 15.5 s from the cooler to Play (hush, 1.2 s of silence, lights 4 s, dots 1.6 s, others off 2.5 s, bloom 5.3 s); arrival 2 13.3 s; arrival 3 9.8 s with the sheep looking at 10.8 s; arrival 4 12.9 s (black from 4.0 s to 6.0 s); arrival 5 8.7 s; a standing player seated by the story 15.3 s after getting up.
- Screenshots in `/private/tmp/claude-501/gallery-S4/run2/`: `s4-01-opening-line-1`, `s4-03-the-dark-floor`, `s4-07-say-the-longest-line`, `s4-08-the-movement-break`, `s4-10-lights-dying-a`, `s4-12-a-dot-on-every-monitor`, `s4-14-the-bloom`, `s4-16-the-painted-path-to-your-feet`, `s4-19-seated-memory-game-and-play`, `s4-42-pages-down-the-aisle`, `s4-54-the-sheep-looks-at-you`, `s4-63-fireflies-and-the-far-wall`, `s4-65-say-in-the-dark`, `s4-72-the-island-on-every-monitor`, `s4-74-standing-by-the-window-in-the-morning`.

## For the orchestrator and the other lanes

- **Decision wanted: the shredder's line.** None in docs/STORY.md's table, so none in the game (see Key decisions).
- **Lane C's `tests/e2e-story2.eval.js` is still phase 3's.**
  The debug hooks it uses all work as before, but its check "ch2: the head turns to the glowing blinds and back" fails by design now (arrival 2 has no scripted look).
  At `hurry(1.5)` the story's cap on `refuseClose` is 9.3 real seconds, shorter than a 10 s self-bloom: run the ending at `hurry(1)`.
  Arrivals take 9 to 16 real seconds each, inside its 20 s waits.
- **`state.step` is the director's phase word** (`opening`, `office`, `window`, ...), read by the evals, and `story:step {step: 'opening'}` is heard by lane A.
  Part 2's lane J contract wants `state.step` as the step line's object; its UI already ignores a string.
  One of the two needs another name when part 2 is wired.
- **Contract gaps met on the way** (each resolved as above, none needing a change in another lane's file): who plays `office:wind`; the ending's `haunt.sheep('leave')` and `haunt.live`; lane D's one-call `'spreadsheet'` cannot hold its window for the sheep; lane R's `setStage` plays a change of its own on a single step forward, which the story never uses.
- **The cooler glugs only when it is used.** Walking within 2 m starts the first colour without `office:use`, so without lane A's glug.
- **Seen in the page, outside this lane:**
  - `s4-63-fireflies-and-the-far-wall.png` (both runs): a blue jagged streak at the upper right while the head is turned to the far wall during arrival 4.
    It looks like lane D's page, with its streaked soak, projected from a monitor at the very edge of the view.
  - The office controls panel shows "W A S D: stand up" during the opening, while the chair is locked (lane D).
  - Standing beside the desk, the controls panel sits over the corner of the monitor (`s4-74`).

## Dead ends

- A fallback office UI made by the story itself (the brief asked for it until lane C's wiring landed): it landed mid-lane, so the fallback was removed again.
- A guard so "Same as mine." is never said of your own desk: lane R only lists the other eleven as things, so it was dead code.
- Tweening `haunt.fireflies` and `haunt.wallGlow` from the story: lane H eases them itself, so the contract's single calls are right.
- Hiding the break pop-up at the hush: it looked like the computer reacting before the room did.
- Making arrival 3 wait for the sheep as well as the window: in the page Play was up 4 s before the sheep arrived, and a click on it did nothing until then.
- Calling `props.lightsOn` the moment the opening's words end: the first rows struck behind a black that was still nearly opaque.

## Gotchas

- `begin()` and `cancel()` put away everything held; a scene that calls `begin()` must still do it last.
- `debug.hurry(k)` speeds the story's waits, not the lanes' animations: above about 1.5 the caps on real-time lane calls (`showOpening`, the bloom, `refuseClose`'s 10 s) start to win.
- The node fakes answer at once, so engine-test timings are the story's own waits only.
- Other lanes' methods are read through getters at call time, so a lane that loads late or is a stub is simply skipped.

## Useful for

Future work on the office's choreography and timing (`src/story/arrivals.js`, `STORY` in `chapters.js`), the opening, the office's words, part 2's wiring into the director, and anyone writing evals against `story.debug`.
