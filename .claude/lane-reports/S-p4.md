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

# Part 2: the island's chapters wired into the director

Task: docs/PHASE4.md "Part 2: the island", lane S's share.
The step line, the ring and the satchel ring for every chapter; `game.sketch` and the old house's ending for chapter 3; the fight for chapter 4; the mine's stages for chapter 5; save `v: 3`; the nudges gone.
Decisions carried over from part 1's questions: the shredder says "Nothing to shred." (and nothing when it has just ended the errand), and the step line lives in `state.stepLine` (`state.step` stays the phase word).

## Files touched (part 2)

- `src/story/story.js`: the play half rewritten (facts, hints, the house, the two chests, the fight, the mine's stages), `toJSON` / `fromJSON` at `v: 3`.
- `src/story/chapters.js`: `NUDGES` removed; chapter 3's goal text; chapter 4's `time` (`t, hold, dawn, fall, rise`); `STORY.stepAllow`, `treeNear`, `treeFar`, `fillSplash`, `placeRing`, `houseCall`, `fightLate`, `mineLevel`; `shelterCall` gone.
- `src/story/office-words.js`: the shredder's line.
- `tests/story-engine.test.js` (61), `tests/story-chapters.test.js` (21), `tests/office-words.test.js` (5), `tests/story-arrivals.test.js` (13, unchanged).
  The engine test's game now has the real items, memories and authority, so placing, breaking, crafting and chest takes are the game's own; only the office lanes, the chest card and the horde are fakes.
  Its player arrives at chapter 3 the way the game leaves them: planks crafted for real, so all of woodworking is remembered.

## Key decisions (part 2)

- **`state.stepLine`** is lane J's `currentStep(chapter, facts)` plus `done` and `pulse`.
  The object is replaced only when something in it changes, so the UI is not told again every frame.
  `pulse` comes when the same step has gone its allowance (`STORY.stepAllow`: 25 s, longer for `3:sketch`, `4:fight`, `5:cave`, `5:torches`) without progress; a new count or a new stroke in the fight is progress.
  `done: true` is used once: in chapter 4, between the last stroke and the dawn, the fight's line stays, ticked.
  Everywhere else the last step and the goal are met in the same frame, and the UI ticks the line off on `goalDone`.
- **The satchel ring** is lane J's `satchelRingFor` for chapters 2, 3 and 5; in chapter 4 the director decides it itself (`wood_sword` until a sword has been in hand), because the sword is remembered long before it is held.
- **`facts`** are gathered every frame of play (`debug.facts` shows the last).
  What costs anything is looked at only when a block changes (the house: the empty cells, lane J's `sketchLeft`, `lightInside`).
- **`nearTree`** has slack: true within 3.5 blocks of the trunk, false beyond 5.
- **Rings** as briefed.
  The ring of a stand-in "scroll" step stays on the thing it wants broken.
- **`game.sketch`** is `{has, fill, cells}` from the moment chapter 3's play starts until the last cell is filled, else null.
  `has` is a Set lookup plus one `world.get`.
  A cell counts as empty when it is air, the same rule as lane J's `sketchLeft`, so the count and the clicks cannot disagree.
  `fill` goes through `authority.placeBlock`; on success: the permanent splash, and the pop, chips and place sound an ordinary placing gets (lane P leaves those to the story).
  `cells()` (not in the brief) lists the still-empty cells for whoever draws their outlines.
- **Planks for someone who has none.** `placeBlock` only places what is remembered, so a player who reaches chapter 3 with no planks at all (a debug jump) would never fill a cell.
  The story then hands over `oak_planks` once (`memories.collect`, source `story`).
- **Chapter 3 ends** when no sketched cell is air and `lightInside(world, house.inside, true)`.
  The painted path and the turn on arrival lead to `house.door`.
- **`torchTaken` is read from the chest, not from memory.**
  The brief said "taken when a `chest:taken` came from that chest, or `torch` is remembered".
  Remembering comes in groups in this game (see Gotchas), so "remembered" says nothing about the chest; `facts.torchTaken` is `!keeps[0]`: the torch has left the kid's chest, by a take or by the safety net.
  It also survives a reload, which an event flag would not.
- **The two story chests.**
  `keeps[i]` is whether each still held its thing when the story last looked (first frame, each `startPlay`, every `chest:changed` there).
  A broken chest's shelf is deleted, and `chest:changed` emitted, before `block:broken`; so when either event finds the chest block gone and `keeps` still true, the thing is handed over (`source: 'story'`).
  A story chest that was never filled at all counts as still holding its thing until you remember it.
- **The fight.**
  `game.entities.horde({types: tally.left(), alive: 14, around: <house centre>, ring: [9, 20], twoHits: true})` when a sword is first in hand or 25 s in; again, with fewer kinds, each time a tally fills; `horde(null)` when the last one does.
  `state.tallies` from then until the goal line goes (through the sunrise and the thought), not only until the last stroke.
  The sky: dusk (0.655) falls to 0.8 in 25 s and `time.speed` is 0 there until `tally.done`; then it runs so that dawn (0.96) is 12 s away, and keeps running until it is morning, so what is left of the horde dissolves while the thought is up.
  The hold is at 0.8, not 0.78: the moon is nearer the top of its arc.
  The chapter ends on the existing dawn watch, alive.
  A fresh arrival at chapter 4 starts the tally at nothing; a save or `debug.goto(4)` keeps its strokes.
- **Chapter 5's stages are kept once reached** (`cave`, `rubble`, `torches`, `chest`), and "at the doorway" also asks that you be within 3 blocks of its height.
  Without that, walking the meadow over the mine (7 blocks above the doorway, inside the 9) showed "The way in is blocked".
- **Save** `{v: 3, chapter, done, items, track: {gamePos, tally, sunset, night}}`; `shelter` is gone.

## For evals: what plays each chapter

- Every chapter: `story.debug.goto(n)`, `.office()`, `.arrived`, `.play()` (or the desktop's `debug.pressPlay()`), `.goal()`, `.skip()`, `.hurry(k)`, `.facts`, `.route`, `.clock`; `state.chapter`, `.step`, `.layer`, `.goal`, `.goalDone`, `.thought`, `.stepLine`, `.ring`, `.satchelRing`, `.tallies`, `.done`.
- 1: `debug.route.targets[0]` (and `state.ring`) is the trunk; ends when a log is remembered.
- 2: the satchel open (`inventoryScreen.isOpen`) moves the line on; ends with a pickaxe in hand.
- 3: `places.house`, `game.sketch.cells()` and `.fill(x, y, z, id)` (or a real click with `interaction.target.kind === 'sketch'`), `game.openChest`, `authority.chestTake(id, x, y, z, 'torch')`, `authority.placeBlock(id, x, y, z, 'torch')` inside `house.inside`.
  `debug.facts.sketchLeft`, `.chestOpen`, `.torchTaken`, `.torchInside`.
- 4: `authority.craft(id, 'wood_sword')` (it lands in hand) starts the horde; `entities.damage(monster, dmg, {by: id})` twice each; `state.tallies`; `game.time.t` and `.speed`; ends at dawn.
- 5: `places.mine.route`, `.entrance`, `.rubble`, `.chest`; `debug.facts.mineStage` and `.rubbleLeft`; `authority.breakBlock` on the rubble with the pickaxe selected; `game.openChest`; `authority.chestTake(..., 'diamond')`.

## Gotchas (part 2)

- **Planks remember all of woodworking at once** (`src/items/memories.js` GROUPS): the stick, the crafting table, the chest, the sign and the four wooden tools, the sword among them.
  After that `authority.craft(id, 'wood_pickaxe')` returns false: the tools are picked out of what you remember (`authority.setSlot` then `selectSlot`, which is what a click on the satchel's card does), not crafted.
  So "is it remembered" is never a test for "has the player made it"; only "is it in the hand" is.
  The rubble is cobblestone, and breaking it remembers stoneworking the same way.
- `chest:changed` for a broken chest arrives before `block:broken`, with the shelf already deleted.
- `game.sketch` is set inside `startPlay(3)`, so it is there on the first frame the chapter can be played.
- A fill is refused from the yard point: nothing is in reach there. That is by design (the painted path leads to the doorway first).
- The fight's hold is only reached if the fight lasts longer than the 25 s the night takes to fall; a faster fight goes straight to the sunrise, still 12 s long.
- The engine test's island puts the yard 50 blocks from the house; the real one is 9. Tests that care stand the player where they need them.

## Proof (part 2)

- Unit: my four files 100 of 100 (engine 61, arrivals 13, chapters 21, office words 5).
  The whole suite: 1056 of 1057; the one failure is `tests/story-triggers.test.js` "the generated old house: nine or so cells" (lane J's), against lane W's uncommitted rework of the ruin, which has 12 sketched cells.
- Smoke, twice (`node tests/smoke.mjs --lane S4 --port 8405 --out /private/tmp/claude-501/gallery-S4/part2 --eval /private/tmp/claude-501/gallery-S4/island-look.eval.js`), both with no page errors and 61 fps; boot 630 ms and 752 ms.
  The second run: 29 of 30 checks.
  The one that failed asks to see the moon held; that run beat forty monsters in 11.9 s, before the night had fallen, so there was no hold to see.
  The first run (a 34.5 s fight) saw it: `time.speed` 0 at t 0.8 from 22.8 s into the fight.
  In both, dawn came 12.0 s after the last stroke and no monster was left when the thought had gone.
- In the page: a real left click on a sketched cell filled it with planks and the line went from "(0 of 12)" to "(1 of 12)"; the other eleven filled through `game.sketch.fill` with no refusal; the real chest card showed "Take the torch." with the torch circled; the torch placed in the room ended chapter 3 with "Mine.".
  The sword in hand called the horde in the same frame (`alive: 14, around: the house's middle, ring: [9, 20], twoHits: true`); the kinds dropped out as their tallies filled (`zombie+skeleton+spider+blot`, then three, two, one, `off`); forty kills, two hits each, no deaths.
  Chapter 5: "Scroll to something that is not a block." with the torch in hand at the doorway, then "The way in is blocked ..." with the pickaxe, the ring on the lower block, then on the upper, then "Follow the old torches down.", the chest, "Take what is inside." with the diamond circled, and the ending to free play.
  Standing on the meadow 5 and 11 blocks over the doorway read as `cave`, not `rubble`.
- Cost: `story.update` median 0 ms, p95 0.1 ms, p99 0.1 to 0.2 ms over 8337 and 4150 frames.
  The worst frame (2.3 ms and 7.4 ms) was in the ending both times, in phase 3's meadow painting as the walls peel, not in the hints.
- Screenshots in `/private/tmp/claude-501/gallery-S4/part2/`: `p2-30-chapter-3-arrives-in-the-yard`, `p2-31-a-sketched-cell-under-the-crosshair`, `p2-32-one-filled-the-count-goes-up`, `p2-33-the-house-mended`, `p2-34-the-old-chest-circled`, `p2-35-take-the-torch`, `p2-36-where-the-torch-goes`, `p2-37-mine`, `p2-40-dusk-before-the-sword`, `p2-41-they-come`, `p2-42-the-tallies-fill`, `p2-43-four-full-tallies-the-sun-comes-up`, `p2-44-i-was-not-scared-of-this-before`, `p2-50-follow-the-colour`, `p2-51-the-rubble-circled`, `p2-52-the-old-torches`, `p2-53-the-kids-chest`, `p2-54-take-what-is-inside`, `p2-60-free-in-the-meadow`.
  The first run's are in `/private/tmp/claude-501/gallery-S4/part2-run1/`.

## For the orchestrator and the other lanes (part 2)

- **Lane J, `src/story/steps.js`, one line: chapter 4's first step never shows in a real game.**
  `STEPS[4][0].met` is `f => !!f.swordHeld || has(f, 'wood_sword') || fightOver(f)`.
  The sword is remembered from the moment planks are made in chapter 2, so the step is always already met: at dusk the line reads "Hold the sword and left click the monsters." while the torch is in your hand (seen in the page, `p2-40-dusk-before-the-sword.png`).
  It should be `f => !!f.swordHeld || fightOver(f)`.
  The director's side is as briefed and does not change: the horde comes when a sword is first in hand, or after 25 s.
  The satchel ring in chapter 4 no longer depends on that step: the director circles `wood_sword` until a sword has been in your hand (added after the smoke runs, covered by the engine test, not yet seen in a page).
  If the line should not go back to "Press E ..." when the player scrolls away from the sword mid-fight, I can add a fact for "a sword has been in hand this chapter"; say so.
- **Nobody draws the sketched cells.**
  docs/STORY.md has the missing blocks "sketch themselves in as pencil outlines"; lane P outlines only the one under the crosshair and lane J rings only the nearest.
  `game.sketch.cells()` gives the cells still empty (with the block each had) for whichever lane draws them.
- **Lane W's ruin has 12 sketched cells in its working copy**; the spec says 8 to 10 and lane J's test holds it to that.
- **Lane C's e2e**: the list under "For evals" above is everything it needs.
  Tools are taken to hand with `setSlot` and `selectSlot`, not `craft`.
- Things I did beyond the letter of the brief, all small: `sketch.cells()`; oak planks handed over once to a player with none; the pop, chips and place sound on a fill; `torchTaken` from the chest; the hold at 0.8; the tallies shown through the sunrise and the thought; "at the doorway" needing to be about level with it.
