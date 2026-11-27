# Lane report: P (player: input, movement, interaction, the mitten)

Task: the local player's input (pointer lock with a drag fallback), movement and camera, breaking / placing / attacking / pick block / writing on signs / the hotbar, and the first-person mitten with held-item models.

## Files touched
- `src/player/input.js` - `createInput(game, canvas)`: keys, buttons, edges, wheel steps, look deltas, pointer lock and drag mode; `createWheelStepper()` (pure) normalises mouse wheels and trackpads.
- `src/player/controller.js` - `createController(game)` -> `{ update, placeCamera, motion }`: walk, double-tap-W sprint, Shift crouch, jump, swim (Space up, Shift dives, climb out onto a bank), world border, footsteps, land and splash sounds, camera bob / FOV kick / hurt tilt / death sink / title drift. `motion` (bob phase, amount, land kick, crouch, sprint) is read by the hand. Pure helpers `moveIntent`, `wishVelocity`. No three.js import.
- `src/player/interaction.js` - `createInteraction(game)` -> `{ update, target, breaking }`: hotbar (1-9, numpad, wheel, Q), targeting (entities first, never through a closer block), hold-to-break with `breakInfo`, instant blocks on one click, attack on click, place with 0.22 s repeat (tall grass gives way), signs (right click writes, Shift places, placing a sign opens its editor), pick block (swaps out of the satchel). Pure helpers `viewDirection`, `chooseTarget`, `needsTierFor`. No three.js import.
- `src/player/hand.js` - `createHand(game)` -> `{ update, setHeld, swing, held, debug }`: rig, lights, animation.
- `src/player/hand-models.js` - `buildMitten()`, `buildHeld(game, key)`: the knit mitten (prototype port) and every held model (textured cubes, glass, flowers, tall grass, torch, lantern, sign, the four tools in five materials, coal, raw ore, ingots, stick, diamond, leather, and an icon card fallback).
- `src/player/hand-blocktex.js` - painted 64 x 64 face textures for held blocks, one hint of every `PATTERN` kind.
- `tests/player-input.test.js`, `tests/player-controller.test.js`, `tests/player-interaction.test.js`, `tests/player-helpers.mjs` - 33 node tests; the controller and interaction run against the real `World`, physics, authority, items and inventory.

## Key decisions
- Controller and interaction import no three.js (the camera is driven through its own `position.set` / `rotation.set`; the ray direction is a `Vector3` cloned from `camera.position` in the browser), so node tests drive the real movement and break timing end to end. Prefer this over pure helper extraction: the tests catch wiring bugs too.
- Pointer lock: one failure per request is counted (the promise rejection and `pointerlockerror` both fire), failures within 2 s of an unlock are the Esc cooldown and do not count, two real failures switch to drag mode for the session. Drag mode: a press that moves more than 5 px is a look drag, a still press held 180 ms becomes a held left button (so hold-to-break works), a tap is a left click.
- Wheel: a delta of 50 px or more is one notch; a lone small delta after 220 ms idle is one notch (Chrome on a Mac reports slow notches as about 4 px); a stream accumulates 50 px per step.
- The camera bob is one dip per footstep and the step sound plays at the bottom of the dip (phase advances pi per stride of 1.9 m). The hand bob uses the same phase.
- Sprint timing uses accumulated play time (not wall time), so it is deterministic in tests. A sprint ends on releasing W, on crouching, or on `hitWall` with horizontal speed under 0.8 x walk (sliding along a wall at a shallow angle keeps it).
- Title drift is an offset applied only to the camera; on leaving the title it is folded into `player.yaw` so play starts without a snap.
- Targeting uses the camera's actual rotation (including the hurt pitch kick) so the target is always what the crosshair shows.
- Ink outlines: rounded parts use a hull pushed out along smooth normals (a copy of `makeOutlineMaterial()` with a vertex offset and its own program cache key), so long thin tool handles get even lines; faceted convex shapes use the prototype's scaled copy.
- Hand light: the prototype's four light keys placed by `time.look()`, multiplied by `lightAt(eye) / lightAt(open sky above)` so the hour is not counted twice; darkness tints the hand towards the night key (indigo, like the world's darkness) instead of black; block light warms it; a held torch or lantern carries a point light that is always in the scene (reparented, intensity 0 when unused) so the light count never changes and nothing recompiles.
- The mitten is drawn at 0.75 of the prototype's size and anchored in normalised screen space (x 0.63, y -0.8 of the hand camera's half extents), so it keeps the same place from the right edge at 16:10 and 16:9 and clears the hotbar.
- Swings restart on the rising side at the current height, so mining swings every 0.22 s run together without popping; item changes swap the model at the bottom of the dip.

## Dead ends
- A first tool pose of rot (-0.95, 0.35, 0.42) showed the sword edge-on. Working it through the rig's rotation gives (-0.42, -0.08, 0.52): handle up-left-forward, broad side towards the eye (verified in screenshots).
- With the stub renderer the hand looks washed out: the stub draws the hand scene straight to the screen, so three.js sRGB-encodes on top of `displayOut`. Judge hand colour only with lane R's renderer.

## Gotchas / non-obvious constraints
- `node --test tests/` fails on Node 26 (it treats the directory as a module path). Use `node --test 'tests/*.test.js'`.
- `moveBody` steps up full blocks automatically when grounded, so walking climbs one-block ledges without a jump.
- A normal jump lands at 8.6 m/s, above the brief's 7 m/s `land` threshold, so every jump on flat ground plays `land` (as specified; lane A scales it by speed).
- `main.js` creates `entities` after `interaction` and `hand`: read `game.entities`, `game.hand`, `game.notes` lazily, never at construction.
- Pick block from the satchel calls `setSlot` twice (satchel slot gets what was in the hand, then the hand slot gets the block); lane I's `inventory.set` already swaps, but the two calls keep the no-duplicates rule with the stub inventory too.
- In smoke runs, a screenshot stalls frames and `main.js` caps dt at 0.05, so wall-clock break timings read long (about 0.7 s for a 0.5 s dirt break). The unit tests pin the real timing.

## Useful for
- future work touching: `src/player/*` (input modes, movement feel, targeting and break timing, hand poses and lighting), touch controls (drag mode is the starting point), multiplayer remote-player hands (reuse `hand-models.js`).

## Proof (smoke, real renderer)
- 1280 x 800: boot 1254 ms, 60.5 fps, no page errors. Lane P per-frame cost about 0.05 ms (controller 0.028, interaction 0.020, hand 0.005).
- 1280 x 720 and 1920 x 1080 ran at about 31 fps in headless Chrome while other lanes held heavy slots; 1280 x 800 in the same hour ran at 61, so it is not lane P (0.05 ms) and not resolution. Worth a look by lane R on real hardware.
- Proof eval: walk 2.1 m in 0.5 s; jump apex 1.35 m; jump onto a block; Shift at an edge stops 0.3 past it and never falls; double-tap W sprint 6.17 m/s with FOV 75.4; dirt by hand breaks and is remembered; right click places it back; middle click swaps stone out of the satchel; drag fallback turns, holds to break and pauses on Esc.
- Eval scripts are scratch files (not committed): `/private/tmp/claude-501/gallery-P/smoke-proof.js`, `smoke-final.js`, `smoke-light.js`, `smoke-size.js`, `smoke-best.js`.
