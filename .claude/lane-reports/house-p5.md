# Lane report: house (phase 5)

## Task

docs/PHASE5.md "Lane house": no old house on the island any more.
Chapter 3 asks you to build a little house of your own and light it with the torch from the kid's old chest, with light help if you get lost.
Chapter 4's refuge is the house you built.

## Files touched

- `src/world/gen-places.js`: the cabin build and the door log are gone; `clearYard` levels and clears the old pad (the same pad, grass where the floor was); `placeYard` looks at the old chest. The garden, the path and the boulders keep their places.
- `src/world/gen-story.js`: `furnishCabin` and `ruinHouse` are gone; new `placeOldChest` (the chest, two flowers on its far side, the lawn cleared of plants) and `storyChests(oldChest, mine)`; exports `OLD_CHEST` and `LAWN`.
- `src/world/gen.js`: phases `places, mine, meadow, plants, yard`; returns `oldChest` instead of `cabin` and `house`.
- `src/story/triggers.js`: `houseClusterBox()` (the fullest 7 x 7 x 7 box, `houseCluster` now wraps it), `placedCentre()`; `sketchLeft`, `insideBox`, `lightInside` removed (nothing read them).
- `src/story/steps.js`: chapter 3's steps `hold` (optional), `build`, `chest`, `take`, `place` (with its `alt` sentence); `optional` and `alt` in the step data; `ringFor` / `satchelRingFor` for chapter 3.
- `src/story/story.js` (island part only): the yard instead of the cabin, the old chest, the house section (build detection, lit, home), the refuge in the fight and `houseCall`, the save's `track.home`, `debug.home`; the sketch code is gone. One shared line changed: `hint()` now also refreshes the step line when only its sentence changes.
- `src/story/chapters.js`: `STORY.stepAllow['3:build']` 75 (and `'3:sketch'` gone), comments on `placeRing` / `fillSplash` / `houseCall`, chapter 3's time comment.
- `src/story/route.js`, `src/story/fight.js`: comments only.
- Tests: `tests/gen-story.test.js` (rewritten: the yard and the chest, 12 seeds each), `tests/gen.test.js`, `tests/story-steps.test.js` (the orchestrator's chapter 3 skip removed), `tests/story-triggers.test.js`, `tests/story-engine.test.js` (island tests), `tests/story-fight.test.js` (a title), new `tests/house-shelter.test.js`, `tests/story-ui.eval.js` (new chapter 3 facts), `tests/gen-smoke.js` (yard shots), new `tests/house.eval.js`.
- Not touched: `src/entities/ai.js` (its one house comment is still true), `src/world/gen-mine.js`, `src/world/gen-plants.js`, the UI files.

## Key decisions

- **The chest and the lawn are set down last** (phase `yard`, after the plants, as the ruin was), and the yard keeps the same reserved mask as before.
  Over 72 seeds, old generator against new: the mine (route included), the meadow desk and every block outside the yard are byte-identical.
  Widening the reserved mask instead would have reshuffled flower clusters island-wide (a reserved cell costs a cluster extra random draws).
- **The chest** stands one west and three south of the yard's middle, on the grass, about eight blocks from the yard point, with the hay bales and pumpkins behind it as seen from the yard point. The two flowers grow on its west and north-west, off any line a click from the yard side takes. No crafting table: crafting is one click in the satchel, nothing needs one.
- **`ctx.info.cabin` stays** as the yard's middle: `gen-terrain`, `gen-caves`, `gen-ores` and `gen-mine` read it (as `L.cabin`) and are not mine.
- **Your house** is the fullest 7 x 7 x 7 box of 15+ placed blocks round where you placed. Only a placement can make a new one, and it is always inside the box it completes, so each placement asks once at that cell (about 2200 map lookups); a break asks again at the cell it was found at, then at the last 16 you placed. At the chapter's start (a resumed save) placed solid blocks are bucketed by 4 and only cells with 15+ round them are asked (at most 200).
- **Lit** is the existing `sheltered()`, unchanged; looked at only when a block changes. `placedCentre` counts solid blocks only, so the torch does not move the ring.
- **`hold`** is "Press E, then click the planks." with `met: holdsBlock || built || lit`, marked `optional`: the STORY.md table test skips optional steps.
- **"Close it in"** is the `place` step's `alt` sentence (same id and index, so the UI slides without a tick). This needed `hint()` to compare the sentence too.
- **Rings**: the old chest for `chest` and `take`, the middle of your build (`STORY.placeRing` 0.6 m) for `place` and its alt; nothing for `hold` (the satchel ring is on the planks) or `build`.
- **Safety nets**: a debug jump with no planks remembered gets oak planks (packed, not in hand, so the `hold` line is real); an island with no old chest hands over the torch.
- **Home** is set in `goalMet(3)` from the lit light, so `debug.goal()` / `skip()` leave none (yard as refuge), as specified. Saved as `track.home` at `v: 3`; a damaged one reads as none.

## Dead ends

- Counting the torch in the house's middle: the ring jumped when the torch went down.
- The eval's first roof order: blocks over the side walls placed after the row's middle were shadowed by it; wall tops go first in each row now.
- Fixed sleeps in the eval on a loaded Mac: the target lagged and a 50 ms tap fell between frames. It now waits for the target to match and holds each press across a rendered frame.

## Gotchas

- **`STORY.fillSplash` is no longer read** but `tests/story-chapters.test.js` (lane pace's file) pins it at 1.2; it stays until that line goes. Same file pins `placeRing` 0.6 (kept).
- **The chapter 3 commit (`3413de7`) also carries chapter 4's refuge** (the horde's `around`, `houseCall`, the save): the director's edits went in together; its tests are in the same commit.
- `src/items/memories.js` hints still say "take the one inside the cabin" (crafting table, chest) and name the cabin's roof, door and hay; not mine.
- `tests/e2e-story2.eval.js` and `tests/e2e.eval.js` still read `places.house` and the sketch: the integration pass's.
- The crayon ring is drawn over everything, so the chest's ring shows through your house's wall when the chest is behind it (lane J's ring, by design).
- `sheltered()` is forgiving: a doorway plus a three-wide hole in another wall still counts (the corners hold); a whole wall gone does not.

## Proof

- Unit: `node --test 'tests/*.test.js'` 975 of 975. A 150-seed sweep of `tests/gen-story.test.js` (temporary copy): 1202 of 1202.
- Generation: node 98 to 156 ms (`yard` phase 0 ms); in the page 126 to 140 ms on a quiet machine (505 ms in the last run, the Mac under load).
- Smoke `node tests/smoke.mjs --lane house5 --port 8145 --out /private/tmp/claude-501/gallery-house5/run5 --eval tests/house.eval.js`: 15 of 15 checks, no page errors, boot 2566 ms and 55.5 fps (machine loaded; run3 on a quieter one: boot 803 ms, 61 fps, 14 of 15 with the eval's own thought-timing race, since fixed).
- `story.update` while building in the page: median 0 to 0.1 ms, p95 0.1 to 0.5 ms, max 0.8 ms.
- Screenshots in `/private/tmp/claude-501/gallery-house5/run5/`: `house5-01-chapter1-yard-facing-the-tree`, `house5-02-chapter1-yard-the-old-chest`, `house5-04-satchel-planks-circled`, `house5-05-the-build-half-done`, `house5-06-walls-and-roof`, `house5-07-the-old-chest-circled`, `house5-08-take-the-torch`, `house5-09-close-it-in`, `house5-10-the-lit-house-mine`, `house5-11-lit-inside`.

## Useful for

Anything about chapter 3 or the yard: the island's yard and chest (`gen-story.js` `placeOldChest`), what counts as your house and as lit (`triggers.js`), chapter 3's steps (`steps.js`), the home and the fight's refuge (`story.js` "your own house"), and `tests/house.eval.js` as a pattern for placing blocks with real clicks (`placeAt`).
