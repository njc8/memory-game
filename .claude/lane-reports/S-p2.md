# Lane report: S-p2 (story engine)

Task: build `createStory(game)` for phase 2 story mode: the twelve play-list triggers, the prologue / outside / balanced / done phases, the work-list inbox, the time freeze, the colour level and save state (docs/PHASE2.md "Story engine (S)", docs/STORY.md).

## Files touched
- `src/story/triggers.js` - pure checks (no DOM): `ITEM_IDS`, `RULES` (every threshold in one table), remembered-item lookups, `isPlaced`, `houseCluster`, `prettyRow`, `groundCells` / `onTower` / `onMountain`, `naturalSurface`, `dugDown`, `farFrom`, and three per-frame watches with save state: `createSunsetWatch`, `createNightWatch`, `createDiveWatch`.
- `src/story/story.js` - `createStory(game, places = game.places)`: phases, inbox, desk paper refill, the prologue sheep, time freeze, colour, the yard as wake point, events, `toJSON` / `fromJSON`. Exports `STORY` (the engine's own numbers) and re-exports `ITEM_IDS`.
- `tests/story-triggers.test.js` (24 tests), `tests/story-engine.test.js` (21 tests).

## Key decisions (all approved by the orchestrator)
- Places come from `game.places` (main.js sets it to `generate()`'s result); `createStory(game, places)` also works. Without a cabin it falls back to a 7 x 7 box around the spawn so a stub world still plays.
- S refills the desk paper itself: 0.8 s after a desk paper breaks, `world.set(x, y, z, paper, {by: 'story'})`, not through the authority (story mode is single player). It waits while the player stands in the cell, pops the block back with `effects.popBlock`, and stops once the inbox is 0, so the desk ends up clear. Pending refills are saved.
- S spawns the prologue sheep: after 3 desk papers or 20 s, it reuses a sheep within 10 blocks of the flower or spawns one 3 blocks past the flower (away from the cabin), and plays `mob:sheep` there every 6 s until you step out. It also emits `story:lure {x, y, z, entityId}` (extra, not in the contract).
- Nothing ticks in the prologue (so colour stays 0 there); a paper broken while `outside` also adds 2; inbox starts at 12.
- `bad_house` is 15 placed blocks inside one 7 x 7 x 7 box (per-axis "within 6 of each other"), found with a 13^3 prefix sum around the new block (about 2200 lookups per placement, never per frame).
- `pretty_thing` is 4 placed wool/flower blocks in a line along x, z or y with 4 different colours; red flower and red wool are the same colour. Wild flowers never count (they are not in `world.edits`).
- "Placed by a player" means `world.edits` holds the block that is there now, and never paper.
- `dig_down` uses `game.surface` (main.js copies `world.top` before saved edits); fallback `naturalSurface(world)` rebuilds the generated surface of edited columns. You must stand in a cell you broke (air or water edit), so walking into a cave does not count.
- `sunset`: 45 s of game time (dt x `time.speed`, so fast-forward works) outdoors (sky light 10+ at the eyes) within 4 blocks of one spot, during t 0.52 to 0.70; ticks once t passes 2/3. Going indoors, dying or walking off restarts it.
- `first_night`: alive at the first morning (dawn phase, or t < 0.1) after a night phase seen outside the prologue; dying and waking in the night still counts. If the whole morning passes while dead, it waits for the next night.
- `high_dive`: entering water 8+ blocks below the highest point since last on the ground or in water. Not using `body.landSpeed`: the controller reads and resets it.
- After the prologue `world.spawn` becomes `places.yard` (yaw kept; computed to face the cabin if missing; integer cells centred), on the phase change and on `fromJSON`.
- `fromJSON` emits `story:phase` / `story:inbox` with `restored: true` so pages can sync without replaying animations. A save from the outside phase with 8+ ticks comes back as `balanced`.
- Boot order: main.js restores the saved time of day, then `createStory` freezes noon for the prologue, then `fromJSON`. `createStory` remembers the restored `t` and `fromJSON` puts it back for a past-prologue story (only before the first update).

## Dead ends
- Relying on `item:unlocked` alone for `punch_tree`: the cabin's corner posts are oak logs, so a player who punches one in the prologue would never get the event again outside. Harvesting a log (`block:broken` with `harvest`) also ticks.
- Measuring "the surface" from `world.top` at story creation: main.js has already applied saved edits by then, so a shaft saved mid-dig would move the surface down. Hence `game.surface` plus the edits-aware fallback.

## Gotchas / non-obvious constraints
- `update(dt)` ignores modes `boot`, `title`, `paused` and `dead` (main.js calls it only while the world runs, but the guard keeps the inbox and the lure from counting on menus).
- `naturalSurface` treats every broken cell as former ground, so in a column where you placed then broke blocks, or picked a flower, the fallback surface can sit a little high (harder, never easier). It is only used when `game.surface` is missing.
- Desk papers are recognised by `places.papers` cells, or within 2 blocks of `places.desk`.
- Colour is `ticks / 12`; `renderer.setColorLevel` is called only if it exists (at boot with 0, on every tick, on `fromJSON`).

## Proof (smoke, headless Chrome, V1's real story island, 2026-11-27)
- `node tests/smoke.mjs --lane S --port 8201 --eval /private/tmp/claude-501/gallery-S/story.eval.js` (the eval plays the story through the real authority: papers, a tree, a 15-block house, a wool row, a tower at y 60, a snowy peak, getting lost, a lake dive, digging down, a sped-up sunset and night, then clearing the desk).
- Boot 1341 ms, 61 fps; `story.update` 0.0007 ms per frame; save 786 bytes.
- Prologue: t frozen at 0.33, speed 0, colour 0; inbox 12 -> 14 -> 16 -> 18 over three papers, papers refilled; the sheep spawned past the flower and bleated once by then.
- Stepping out: phase outside, speed 1, `world.spawn` = the yard. 10 items ticked (all but `diamonds` and `name_sheep`, which the node tests cover), colour 1/12 per tick through `setColorLevel`, balanced at 8, five desk papers took the inbox 18 -> 0 -> done.
- Screenshots: `/private/tmp/claude-501/gallery-S/run2/` (`1-prologue-desk.png`, `2-prologue-door.png`, `3-outside-house.png`, `4-golden-hour.png`, `6-done-desk.png` with lane J's notebook and the "Done for today." card).
- At done the desk keeps any paper you did not break (with V1's 2-paper stack, one stays): only broken papers stop coming back.

## Useful for
- future work touching: `src/story/*`, the play-list rules (all numbers in `RULES` and `STORY`), story save format (`toJSON().track` holds inbox timer, prologue counters, sunset and night watches, pending paper refills).
