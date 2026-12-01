# Lane report: build (phase 5)

## Task

Nolan, playing chapter 3's free build: the step line asked for the torch before the first wall was finished, and building anywhere was too open.
The direction: force where every block goes (phase 4's pencil outlines), refuse placing anywhere else, and lead the player there.
There is still no old house: a new one is built from nothing, block by block, on a plan drawn in the yard.

## Files touched

- `src/world/gen-story.js`: new `PLAN`, `housePlanAt(x0, z0, g, side, door, B)` (the cells of a plan) and `placeHousePlan(ctx)` (the site, levelled).
- `src/world/gen.js`: new phase `plan` after `yard`; `generate()` returns `housePlan`.
- `src/player/interaction.js`: `mayPlace()`, read only while `game.sketch.only` is set; the header says the rule.
- `src/story/story.js`: chapter 3's play (the sketch object, the plan, the outlines, the refusals, the ring, the path legs, the end, home and the refuge); `game.sketch` is set again; `debug.plan`.
- `src/story/steps.js`: chapter 3's steps `build` (counted), `chest`, `take`, `place`; `ringFor` for chapter 3; the `hold` satchel ring gone.
- `src/story/triggers.js`: `emptyCells`, `insideBox` added; `placedCentre` removed.
- `src/story/chapters.js`: `fillSplash` back (1.2), `refusePulse` 1.6, `stepAllow['3:build']` 40.
- `docs/STORY.md`: the chapter 3 row and "Your own house (chapter 3)".
- Tests: `tests/gen-story.test.js` (the plan), `tests/player-interaction.test.js` (the rule), `tests/story-steps.test.js`, `tests/story-triggers.test.js`, `tests/story-engine.test.js` (chapter 3 and the refuge), `tests/house-shelter.test.js` (header only), new `tests/build.eval.js`; `tests/house.eval.js` removed (it drove the free build).
- Not touched: `src/render/*` (`src/render/sketch.js` draws whatever `game.sketch.cells()` lists, as it was), route drawing, chapter 5.

## Key decisions

- **The house:** a 4 x 4 footprint, oak log posts at the corners, oak plank walls two high round a 2 x 2 room, a doorway one wide and two high, a flat oak plank roof: 38 cells, listed bottom up, each layer round the walls from the north-west corner.
  The roof is planks like the walls: any other block would be a new memory to hand over; the log posts give the shape its edges.
- **The site:** every 4 x 4 footprint inside the levelled yard pad (64 tried) that has grass under it, a one-block ring of standable ground round it, nothing but plants up to six above, and does not hide the chest from the yard point; the winner has the chest about four blocks from its middle and sits nearest the yard's middle.
  The yard pad is levelled the same on every island, so the plan lands at the same yard-relative spot on every seed: x from the yard's middle -1 to +2, z -2 to +1, the doorway in the south wall at the yard's middle, two blocks from the chest's corner.
  No random stream is read, and only plants on the site are cleared, so nothing else on the island moves. The phase takes 0 to 9 ms.
- **The doorway** faces the yard point; of the wall's two middle cells, the one nearer the chest.
- **Fill:** each outline fills with its own block via `authority.placeBlock`, whatever is in hand. A plan block the player does not remember (oak logs for someone who only cut birch) is handed over through `memories.collect` (source `story`) the first time it is needed, so a "You remember: Oak Log" note can appear mid-build.
- **Nowhere else, for the whole chapter:** `game.sketch.only` is true from the start of chapter 3's play to its end, not only until the house stands. After the last outline, `allows()` lets a torch or lantern into the room and nothing anywhere else. A refusal calls `sketch.refused()`, and the step line pulses for `STORY.refusePulse` (1.6 s).
  A sketch whose `allows` throws is reported once and lets the block go down (as a throwing `has` is ignored): a broken story must not stop someone playing.
- **The ring** is on the nearest empty outline of the lowest unfinished layer, not simply the nearest. Plain nearest put it on a roof cell hanging in the air before any wall stood (it is closer to the eye). From the ground up reads as building.
- **The path legs:** the doorway while outlines are left; the old chest once the house stands and the torch is still in it; the doorway again for the torch. `updatePlay` re-plans when the leg changes; the route code itself is untouched.
- **The end:** every outline filled and a torch or lantern you placed in `inside`. A block broken out of the house brings its outline and the build step back, even with the torch already down.
- **Home** is the torch's cell (set when the chapter ends, saved as `track.home` as before). With no torch (a debug skip), chapter 4's refuge is the middle of the room; with no plan at all, the yard.
- **No plan on the island** (an old or hand-made `places`): no sketch, nothing refused, any light you place ends the chapter; the build step is met at once.
- `stepAllow['3:build']` is 40 s: every filled outline restarts the step's clock (the count changes), so the allowance only covers the walk to the site or one long pause.

## Dead ends

- The ring on the plain nearest outline went to the roof first (see above).
- The eval's first camera spots: the start two blocks from the tree had its leaves across half the view, and the half-built shot from a few blocks out had a sheep in front of it. The shots of the house now come from the yard point, stepping aside if a creature is on the line.

## Gotchas

- `tests/story-ui.eval.js` (not this lane's) still checks the old sentence "Hold left click to place blocks: four walls and a roof (3 of 9)." twice (its counting-step checks, around line 186); it needs "Click the pencil outlines to build your house (3 of 9)." and the stepOf(3, ...) facts it uses.
- `tests/e2e-story2.eval.js` and `tests/e2e.eval.js` (the integration pass's) read `places.house` and the phase 4 sketch.
- `docs/PHASE5.md`'s "Lane house" section still describes the free build (it is the phase plan, not this lane's).
- `triggers.js sheltered` is no longer read by the story but stays: `tests/story-chapters.test.js` (lane pace's) and `tests/house-shelter.test.js` test it.
- `src/items/memories.js` hints still name the old cabin (as lane house noted).
- The plan's oak logs and planks are handed over to a player who has never remembered them; with chapters 1 and 2 played on an oak tree (the usual one by the yard) nothing is handed over.

## Proof

- Unit: `node --test 'tests/*.test.js'` 1073 of 1073.
  The plan, over 12 seeds: deterministic, the shape, the site flat and open with a standable ring, the doorway facing the yard point, the chest in view from the yard point with the house built, every cell fillable by the game's own targeting (`raycastSketch`) from a spot a player can walk to: each bottom-layer cell first, every cell alone, every cell last.
  Built by clicks in 8 orders on 3 seeds (bottom up, top down, six random): never stuck.
- `node tests/smoke.mjs --lane build5 --port 8153 --out /private/tmp/claude-501/gallery-build5/run2 --eval tests/build.eval.js`: 16 of 16 checks, no page errors (boot 2802 ms, 31 fps: the Mac was loaded; run1 on a quieter one: 668 ms, 61 fps, also 16 of 16).
- The house takes 38 clicks, one per outline; the chapter 41 (and Esc to close the chest): the chest, the torch on its card, the torch in the room. The eval used 43 with its two deliberate refusals.
  In the eval: the walk 3 to 5 s, the build about 92 s (with its own retries of aim points and four pauses for screenshots), the chapter about 103 s. A person clicking an outline every 1.5 to 2 s and walking round the house once should build it in about 1 to 1.5 minutes, and finish the chapter in about 2.
- Screenshots in `/private/tmp/claude-501/gallery-build5/run2/`: `build5-01-chapter3-start-the-outlines-ahead`, `build5-02-the-outlines-from-the-yard`, `build5-03-half-built-19-of-38`, `build5-04-refused-off-the-plan`, `build5-05-the-lit-house-mine`, `build5-06-lit-inside`.

## Useful for

Anything about chapter 3: the plan (`gen-story.js placeHousePlan`, `housePlanAt`), the sketch object and the rule (`story.js` "your own house", `interaction.js mayPlace`), the steps (`steps.js`), and `tests/build.eval.js` as a pattern for walking a painted path with real keys and filling outlines with real clicks.
