# Lane report: J-p4 (steps and hints, story mode v3)

## Task

The "J: steps and hints" contract of `docs/PHASE4.md`, part 2: the step line under the goal, the crayon ring in the world and its edge arrow, the four tallies of the fight, and the pure rules behind them.
The point of it: someone who has never played a block game always knows what to do next, from the first second of every chapter.
Lane S wires it into the director; until then the proof sets the state by hand.

## Files touched

- `src/story/steps.js` (new, pure): the five chapters' steps as data and `currentStep(chapter, facts)`.
- `src/story/fight.js` (new, pure): `FIGHT` and `createTally()`.
- `src/story/triggers.js`: `sketchLeft`, `insideBox`, `lightInside` added; every earlier export and test kept.
- `src/ui/story-ui.js`: draws `state.stepLine`, `state.ring`, `state.tallies`, passes `state.satchelRing` on; everything phase 3 drew still works.
- `src/ui/story-crayon.js`: `ringLoop`, `arrowLines`, `tallyGate`, `svgPath`, `CREATURES` / `paintCreature`, `RING_COLOUR`, and `crayonStroke(...).points`.
- `styles/story.css`: the step line, keycaps, tallies, ring and arrow.
- `tests/story-steps.test.js` (new, 14), `tests/story-fight.test.js` (new, 8), `tests/story-triggers.test.js` (24 kept, 5 added).
- `tests/story-ui.eval.js`: rewritten as this lane's proof (it was lane S's phase 3 walk through the whole story; that walk lives in lane C's `tests/e2e-story2.eval.js`).

## What lane S fills

### `facts`, for `currentStep(chapter, facts)`

Every field is optional; a missing one reads as "not yet".

| Field | Type | Meaning |
|---|---|---|
| `has(key)` | function -> boolean | the player remembers this item key (`player.unlocked.has`) |
| `held` | string or null | the item key in hand (`inventory.held()`) |
| `holdsBlock` | boolean | the thing in hand is a block a click would place (`items.blockOf(held) != null`) |
| `satchelOpen` | boolean | the satchel is open (not a chest) |
| `nearTree` | boolean | chapter 1: within reach of the tree the path leads to |
| `sketchLeft`, `sketchTotal` | numbers | chapter 3: `sketchLeft(world, places.house.sketch)` and `places.house.sketch.length` |
| `chestOpen` | boolean | the chapter's own chest is open on screen (3: the house's, 5: the mine's) |
| `torchTaken` | boolean | chapter 3: the torch has left the house chest |
| `torchInside` | boolean | chapter 3: `lightInside(world, places.house.inside)` |
| `swordHeld` | boolean | chapter 4: a sword is in hand |
| `tallies` | `[{type, n, of}]` | chapter 4: `tally.list()` |
| `fightDone` | boolean | chapter 4: `tally.done` |
| `mineStage` | `'cave' \| 'rubble' \| 'torches' \| 'chest'` | chapter 5, in the order you reach them: on the painted path above ground; in the cave at the mine's fallen doorway; through the doorway, where the torches lead down the tunnel; at the end of it, by the chest |
| `rubbleLeft` | number | chapter 5: rubble blocks still in the doorway (0 when clear) |
| `diamondTaken` | boolean | chapter 5: the diamond has left the mine's chest |

`currentStep` returns `{id, text, keys, n, of, index, total}` or null (every step is behind you).
`text` never carries the count; `n` and `of` do, and `stepLine(step)` weaves them ("... fill it in (3 of 9).").
With a block in hand at a breaking step (the trunk, the rubble) it returns `{id: 'scroll', text: 'Scroll to something that is not a block.', keys: ['scroll'], instead: 'trunk' | 'rubble'}` with that step's `index`.

### `game.story.state`

| Field | Shape | Drawn as |
|---|---|---|
| `stepLine` | `{text, keys, n, of, done, pulse}` or null; pass `id` and `index` through from `currentStep` | the step line under the goal |
| `ring` | `{x, y, z, kind: 'block' \| 'cell' \| 'point', r}` or null | block and cell take a cell's whole-number corner, a point takes metres and `r` metres |
| `tallies` | `[{type, n, of}]` or null | four tallies under the step line |
| `satchelRing` | item key or null | `game.inventoryScreen.highlight(key)`, once per change |

Simplest wiring: `state.stepLine = step && {...step, done: false, pulse: draggedOn}`.
Keycap words the UI draws: a letter or word is a paper key (`'W'`, `'E'`, `'Esc'`); `'left click'`, `'right click'`, `'click'` (either button) and `'scroll'` are a little mouse with that part inked in.
`ringFor(chapter, step, at)` and `satchelRingFor(chapter, step, facts)` in `steps.js` say which thing each step is about; using them is optional.

## Key decisions

- **The first step not yet met, read from facts every frame.**
  So the line follows what is true: close the chest without the torch and it asks you to open it again; step back from the tree and it says walk.
- **When to tick.**
  The old line is ticked when the new step comes later in the same chapter (`index`), or the old one was `done`, or the line goes away with `state.goalDone`.
  A step back, the scroll step standing in for another, and a step of another chapter slide without a tick.
  With no `index` on either, any change ticks (the contract's plain reading).
- **The slide is driven by `update(dt)`, not CSS** (0.16 s tick, then 0.24 s cross slide).
  The eval can slow it down to photograph it, and reduced motion is one branch: the tick is held, the lines swap, nothing moves.
- **The step line is a paper tag.**
  Shadowed text alone was not sure enough over leaves, bricks and night; the tag takes `--paper` and `--ink`, so it turns indigo and chalk at night by itself.
- **While the satchel or a chest is open the step line moves above the card** (`.st-goalbox.is-over`, z-index 7); the goal and tallies wait.
  "Click the planks." has to be readable with the satchel open.
- **The ring and arrow are one full-view SVG, first in `#ui`.**
  Each frame: nine points projected with the camera's `matrixWorldInverse` and `projectionMatrix`, one `transform` attribute written, and only when it changed.
  The view size is cached on resize; nothing reads the DOM per frame.
  `vector-effect: non-scaling-stroke` keeps the crayon's width whatever the ring's size.
  Three drawings of the ring shown in turn (0.22 s each) make the line boil like a hand-drawn one.
- **Ring size.** A block or cell: the box round its eight corners on screen, times 1.24, plus 7 px; a point: `r` metres at that depth. Never under 14 px or over 44% of the view's short side.
- **Ring or arrow, with a margin between.** The ring becomes an arrow when its centre comes within 22 px of the view's edge and comes back once it is 60 px inside, so it never flickers between the two.
- **Where the arrow sits:** 300 px in from the sides (clear of the controls panel), 118 px from the top (between the toasts and the goal), 176 px from the bottom (above the hotbar).
  Ahead of you it points toward the place on screen; behind you it points the shorter way round, keeps its side when the place is almost straight behind, and never points more up or down than round.
- **"The crayon ring grows" (docs/STORY.md, Pacing) is `state.stepLine.pulse`:** the tag breathes, the ring is 1.2 times larger with a thicker line, the arrow larger. No extra field.
- **Tallies are SVG strokes in `var(--ink)`** with ten faint strokes already there, so "ten of each" reads before the first hit; a new stroke draws itself in; a full tally gets a crayon tick over its creature, which dims.
- **Creatures at 28 px:** one bold shape each (arms held out; a skull over ribs with a bow; eight legs; a splat on stubs with drops flying off). Eyes and sockets are in the colour layer so they stay dark when the ink turns to chalk.
- **`insideBox` uses whole cells, inclusive at both ends,** the convention of `places.house.inside` (lane W). A test holds the three checks against the generated house.
- **Chapter 5 runs cave, rubble, torches, chest, take** (the orchestrator's change: the rubble fills the doorway, which you reach before the tunnel's torches).
  The rubble step is decided by `rubbleLeft` alone, never by `mineStage`: only the rubble being gone means the way in is open, so a stage that says you are further along does not skip it.
  The cave step ends at stage `'rubble'` or later, the torches step at stage `'chest'`.

## Dead ends

- A count written into the count span with a leading space lost the space (an inline-block collapses it): `white-space: pre` on the span.
- A reused tag kept the previous step's count ("Take the torch (4 of 9)."): the eval caught it; the tag's remembered count is now cleared to NaN on refill.
- The first arrow (62 px, 4 px line) was easy to miss at 1280 x 800: now 1.5 times larger with a 6 px line.
- Looking for an exactly flat 15 x 15 patch for the eval's scene found none on some islands: the eval now picks the least rough ground 10 to 40 blocks from the meadow desk and levels its own pad.

## Gotchas

- **The step line is `state.stepLine`, not `state.step`** (the orchestrator's ruling; `docs/PHASE4.md`'s J contract was written with `state.step`).
  `state.step` is the director's phase word (`'office'`, `'play'`, `'opening'`, ...), read by the evals and lane A.
  This UI never reads it: the goal shows while `state.goal` is set, and an object put in `state.step` by mistake draws nothing (the eval checks both).
- Lane K's `inventoryScreen.highlight` imports `ringLoop` and `svgPath` from `story-crayon.js`: keep their shapes (`ringLoop(seed) -> [main, second]`, points round a unit circle).
- `#ui > * { pointer-events: auto }` in base.css: the ring's SVG needs `#ui > .st-ring { pointer-events: none }`.
- The ring reads `camera.matrixWorldInverse`, which three.js refreshes inside `renderer.render`; `storyUi.update` runs after it in the frame, so it is this frame's.
- Chests open in mode `inventory` (lane C's `game.openChest`), so one mode covers the satchel and a chest.
- The eval cannot switch `prefers-reduced-motion` on a running page, so it makes a second story UI while `matchMedia` says "reduce", drives it by hand and removes it.
- Sounds reuse `story:tick` (ticks) and `note:write` (the goal's strike); unknown names are ignored by the audio lane.

## Proof

- Unit: `node --test 'tests/*.test.js'` 956 of 956 pass. Story tests: steps 14, fight 8, triggers 29.
  The step sentences are checked word for word against the chapter table of `docs/STORY.md`.
- Smoke: `node tests/smoke.mjs --lane J4 --port 8417 --out /private/tmp/claude-501/gallery-J4/shots4 --eval tests/story-ui.eval.js`: 30 of 30 checks, no page errors, boot 600 ms, 61 fps (run with the line read from `state.stepLine`).
- Cost: `storyUi.update` median 0 ms, p95 0.1 ms, max 0.2 ms with the ring and the tallies showing, the same with the arrow, and with the view turning every frame (the bar is p95 0.2 ms).
- Screenshots: `/private/tmp/claude-501/gallery-J4/shots4/`, `j-day-*` and `j-night-*` (01 step with an E key, 02 ring on the trunk, 03 scroll, 04 counting step and ring on an air cell, 05 tick, 06 slide, 07 ring on the chest, 08 arrow left / right / behind, 09 to 11 tallies at 0 / part way / full), plus by day 12 pulse, 13 a done step, 14 and 15 the step line above the satchel, 16 a point ring, 17 the struck goal and the thought.

## For the orchestrator (outside lane J)

- "Put the torch inside the house." needs the torch in hand.
  Settled by the orchestrator's rule in `src/items/`: a thing you craft or take from a chest lands in your hand, and a thing you gather never lands in an empty hand.
  So `holdsBlock` is true less often, and the "Scroll to something that is not a block." step stays for when it is.
- **`nearTree` should have a little slack** (say true within 3.5 blocks, false beyond 5), or the line can flicker between "Walk to the tree." and "Hold left click on its trunk." at the boundary.
- Chapter 3's goal in `src/story/chapters.js` still reads "Build a little shelter before dark, and light it."; the spec's is "Fix up the old house before dark, and light it."
- `state.nudge` is still drawn (under the tallies) until lane S stops setting it.
- `src/core/stubs.js`'s inventory screen has no `highlight`; this lane guards for it.

## Useful for

Future work on `src/ui/story-*.js`, `styles/story.css`, `src/story/steps.js` and `fight.js`: new steps or chapters, tuning the fight's numbers, anything that should circle a thing in the world or point at it from the edge of the view, any new crayon drawing as SVG (`crayonStroke(...).points` and `svgPath`).
