# Lane parkour (phase 5): the third mode

## Task

Build Parkour (docs/PHASE5.md "Lane parkour"): `?mode=parkour` and a Parkour button on the title card, a fixed seven-section course to the summit 45 blocks up, checkpoints, a clock with a best time, the paper wipe after a fall, R to restart, a pause card, and the golden trophy with fireworks, music, wings and the prize card.
Every jump proven makeable with the real movement, with a margin.

## Files touched

- `src/config.js`: `MODES` has `parkour`; `isMulti(mode)` (only host and join read a room and a relay); `flyRules()` (the fly numbers, shared by `creativeRules()` and the parkour wings); `config.parkour` (seed, time, bestKey, fall, wipe, note, touch), null in every other mode; parkour has no monsters or herds (`passiveCap` 0: only the four sheep the spawner always lays down), no world save (`save.key` null), `day.start` the held afternoon.
- `src/main.js`: `multi` is host or join (was "not story"); a parkour launch generates mode `parkour` from `config.parkour.seed`, uses `noSave()`, holds time (`speed` 0), makes the authority refuse break, place, damage, attack, craft, slots, chests and notes, skips `interaction.update` (no breaking cracks or highlight), blocks E and N, loads `src/parkour/parkour.js` as `game.parkour` (stub `noParkour`), steps it every frame. `'prize'` is a new overlay mode (in `OVERLAYS` and `live()`); Esc on it closes the overlay. The errand wiring is untouched.
- `src/ui/menus.js`: a third title button, Parkour (loads `?mode=parkour` through `navigate`); `showParkour()` the parkour page's first card (Begin the climb, your best, Back to the title); a parkour pause card (Resume, Restart the climb, the sound switch, volume, sensitivity, Back to the title).
- `src/world/gen-parkour.js`: the island, the big oak and the course; returns `{spawn, course}` (format in the file's header).
- `src/parkour/run.js` (pure): one climb as state; `formatTime`, `touches`, `rayBox`.
- `src/parkour/parkour.js`: the glue (game.parkour).
- `src/parkour/ui.js`: the clock, the "How to climb" panel, the crayon checkpoint note, the paper wipe, the prize card.
- `src/parkour/fireworks.js`: paint fireworks on a 2D canvas over the view, simulated in world space.
- `styles/parkour.css` (linked in `index.html`), `README.md` (a Parkour section).
- Tests: `tests/player-modes.test.js` (parkour, story, host, join), `tests/parkour-sim.mjs` (the movement simulator), `tests/parkour-course.test.js`, `tests/parkour-run.test.js`, `tests/parkour.eval.js`.
- Not touched: `src/player/controller.js`, `src/player/interaction.js`, `src/core/authority.js` (the rules are applied from main.js instead), hud.js, audio, office, story, gen.js.

## Key decisions

- **The course is data, the seed only decorates.** Every stone is a literal in `buildCourse`; the seed scatters flowers and the shore trees. A test generates with another seed and gets the same course.
- **Proof with the real controller, not a formula.** `tests/parkour-sim.mjs` drives `createController` (so the real acceleration, step-up, sneak edge rule, water and jump code) over the real generated world. For each jump it sweeps the frame Space is pressed over the whole run-up, from rest at the back of the stone, and counts the press window that lands on the target and stays (letting go of W once over a small target, as a player does). Required: 0.25 s at 60 fps and 0.2 s at 30 fps for ordinary jumps; 0.2 s and 0.15 s for the sprint jumps. The smallest ordinary window on the course is 0.283 s; the sprint drop of the toy box is the tightest move at 0.200 / 0.167 s.
- **What movement allows** (measured): a jump rises 1.42 blocks, so +1 is the most any jump climbs, and a grounded body steps up one block with no jump at all. So the rises are hops of +1 with a one-block gap, and the climb comes from the spiral and the water tower. A walking jump crosses 3 blocks level at the very edge (5 frames); a sprint crosses 3 comfortably and 4 when dropping one, so the toy box uses those.
- **Swimming up a column works.** Water holds you; Space swims up at 3.4 m/s; out at the top the bank climb lifts you over a notch in the glass level with the ledge. 11 blocks in 3.65 s in node, and in the browser with real keys.
- **The spiral is hand placed.** A circle of 2 x 2 pads at 27 degrees was only 0.15 apart; the square spiral hugs the trunk with 2 x 2 pads one block apart, eight to a lap. Later sections are mirrored west so checkpoint 3 lands where the spiral ends.
- **Rules from main.js, not the shared modules.** The authority's state-changing methods return false in parkour; `interaction.update` is skipped. Nothing in controller.js, interaction.js or authority.js changed, so story and multiplayer are exactly as before.
- **Wings are `config.creative = flyRules()`.** The controller already flies from `config.creative`; the parkour mode sets it at the trophy and clears it on Climb again or R. Nothing else reads `config.creative` once boot is over in a way that matters here (the HUD reads it at creation; the authority's uses are refused anyway).
- **The trophy has a 3 x 3 pedestal under its 3 x 3 cup.** The first one (1 x 1 pedestal) let you slide under the cup's rim after touching it, and then you could not fly up. Now nothing overhangs.
- **Falls:** well below the current checkpoint (4 blocks), or on the island's ground or in the sea once past checkpoint 1 (section 1 is on the ground: falling into the pond there is just wading). None once the climb is done or while flying.
- **The clock** starts when the feet leave the start pad, runs only in `play`, keeps running through a fall's wipe (the fall costs time), stops at the trophy.

## Dead ends

- A circular spiral (pads placed by angle) put 2 x 2 pads nearly touching; switched to the hand-placed square spiral.
- Jump windows measured without letting go of W in the air made one-block targets look tight (players slide off); the simulator now brakes once over a small target, which is what people do.
- The bot first aimed at the middle of every stone and walked off the diagonal beam; it now aims at the nearest cell (and one more toward the middle for jumps).

## Gotchas

- The smoke harness calls `debugPlay()` before the eval, so the eval re-shows the title cards itself (`menus.showTitle(...)`) and replaces `menus.navigate` to catch the Parkour button's URL instead of leaving the page.
- A debug teleport to a lower checkpoint after reaching a higher one is a fall (correctly); the eval restarts the climb first.
- `renderer.project()` returns a new object each call; the fireworks read A's coordinates before projecting B anyway.
- The HUD's survival goal line ("Hold left click on a tree") and toasts live in `#ui > .lh-top`; `styles/parkour.css` hides them with the hearts, hotbar, held item, dial and the HUD's controls panel under `body.is-parkour`.
- This Mac was under heavy load during the runs (load average up to 99): `tests/light.test.js`'s timing test failed once in the full suite and passes alone; one eval run read 34 fps at the start and 39 on the beams. The eval now compares the beams with the start pad measured just before.

## Proof

- Unit: `node --test 'tests/*.test.js'` 1083 tests; under this load one timing test of another lane fails per full run (`light.test.js` once, `gen-flat.test.js` once, each over its time budget), and both pass alone (20 / 20). Mine: `parkour-course` 9, `parkour-run` 7, `player-modes` 6, all pass.
- Every move of the course: 49 jumps (4 of them sprint jumps), 6 walks, 1 swim, all within the margins above at 60 and 30 fps. The toy box's sprint gaps leave a walking jump at most 0.083 s (5 frames) or nothing.
- A practised climb (the node bot, real controller, no stops, no falls): 55.7 s at 60 fps, 53.9 s at 30 fps. A careful first climb, estimated from the per-move simulations (stopping on every stone, 1.5 s to line up each jump, six falls): about 3 minutes 6 s.
- `tests/parkour.eval.js` (real input): 37 / 37 PASS, no page errors, on a quiet run (boot 614 ms, 61 fps, generation 29 ms) and on the final run on battery under load (boot 1411 ms, 33.5 fps, the beams 39.5 against 37 on the start pad, generation 89 ms). The eval's own climb (teleports to each checkpoint, real keys in between) stops the clock at about 6 s; it is a test, not a climb time.
- `tests/e2e-modes.eval.js` on the story page: 49 / 49 PASS, no page errors, 61 fps.
- Generation: 29 to 35 ms in the browser on a quiet machine, under 500 ms in node even under load. `parkour.update` costs 2 to 2.5 microseconds a frame.
- Screenshots: `/private/tmp/claude-501/gallery-parkour5/final2/`, `/private/tmp/claude-501/gallery-parkour5/final/` and `/private/tmp/claude-501/gallery-parkour5/eval3/` (the fireworks, the flight), `/private/tmp/claude-501/gallery-parkour5/modes/00-title.png` (the story title with Parkour).

## Useful for

- Any course or obstacle work: `tests/parkour-sim.mjs` (`jumpWindow`, `tryWalk`, `trySwim`, `climb`) answers "can a player make this?" with the real movement in milliseconds.
- More parkour courses: `buildCourse`'s `stone()` / `pad()` helpers and the path format; run.js only needs `checkpoints`, `ground`, `sea`, `trophy`.
- Paint fireworks for any celebration (`src/parkour/fireworks.js`): `show({x, y, z}, yaw)`.
