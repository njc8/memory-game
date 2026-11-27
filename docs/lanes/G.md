# Lane G - world generation

Port: 8101. Files you own: `src/world/gen.js`, `src/world/noise.js`, `tests/gen.test.js` (and any `src/world/gen-*.js` helpers you add).
Contract: `generate(world, seed) -> { spawn: {x, y, z, yaw}, notes: [{x, y, z, text}] }` (see `docs/ARCHITECTURE.md`).
Pure JS: no three.js, no DOM. Use `world.setRaw`, then `world.recomputeTops()`, then set `world.spawn`.
Block ids come from `BLOCK` in `src/world/blocks.js` (`BLOCK.oak_log.id`, ...). Never invent ids.

## The island (256 x 80 x 256, sea level 26)

A single island remembered by a child: everything worth finding is within a few minutes' walk.
The layout is fixed so every playthrough (and every gallery visitor) gets the same geography; the seed only changes the detail (exact shapes, tree positions, cave paths, ore spots).
Coordinates below are offsets from the world centre (128, 128); +x is east, -z is north.

| Region | Where | Character |
|---|---|---|
| Spawn meadow | centre, radius ~22 | gentle rolling grass, y 30-34, many flowers and tall grass, sheep country |
| Lake | (+28, -26), about 26 x 18, irregular | water to sea level 26, sand rim, clay patches on the bed, a few gravel spots |
| Oak forest | (-34, +28), radius ~26 | dense oaks, tall grass, some pumpkins at its edge |
| Birch grove | (+36, +30), radius ~20 | birches on soft hills |
| Highlands and mountain | (-46, -42), radius ~40 | pine forests climbing to stone cliffs; peaks y 60-72; stone tops above y 52, snow above y 62; exposed coal and iron on cliff faces |
| Coast | everywhere beyond radius ~108 | beaches (sand on top of sandstone), then shallow sea to the world edge with a sand/gravel/clay floor |

Blend regions smoothly with noise; no hard seams.
Water exists only at or below sea level and only where terrain is below it (lake, sea). Do not leave floating water.

## Underground

- `deep_stone` at y = 0 everywhere (and patchily at y = 1). Stone below the soil (soil 3-4 blocks deep, sand on beaches).
- Caves: 3D-noise tunnels ("spaghetti") 2-5 blocks wide from y 6 up to the surface, plus 3-5 larger caverns. At least 3 cave mouths open to the surface within 45 blocks of spawn, one within 20. Never carve within 3 blocks below any water (no flooding), never carve the spawn cabin's footprint.
- Ores, abundant (targets for the whole world, check them in tests):

| Ore | Where | Vein size | Count (blocks) |
|---|---|---|---|
| coal_ore | stone, y < 62, plus cliff faces | 4-10 | >= 1500 |
| iron_ore | stone, y < 48 | 3-8 | >= 900 |
| gold_ore | stone, y < 32 | 2-6 | >= 250 |
| moonstone_ore | stone, y < 22 | 1-4 | >= 120, and at least 10 veins touching cave air |

- Surface outcrops: within 30 blocks of spawn place 3-4 small stone boulders/outcrops with at least two visible coal_ore blocks and one visible iron_ore block, so a new player finds stone and ore in the first minute.

## Surface detail

- Trees: oak (spawn meadow sparse, ~1 per 120 grass blocks; oak forest dense), birch (grove), pine (highlands: trunk 6-9, conical canopy of `pine_leaves`). Trunks only on grass/dirt; leaves only replace air. No trees within 8 blocks of the cabin or 4 blocks of spawn.
- Flowers in clusters of 3-8 (four colours, region-weighted: meadow all four, forest red/white, grove yellow/blue), `tall_grass` on ~15% of meadow grass, pumpkin patches (2-4 pumpkins) at the oak forest edge, 2-3 hay bales by the cabin.
- Snow layer on top of stone above y 62 (`snow` blocks).

## The cabin (the first house) and spawn

Rebuild the cabin from `prototypes/memory-walk.html` (search for "the cabin from the first night") on a flattened plateau ~10 blocks north of the meadow centre:
log corners, plank walls, a door gap and windows, a stepped clay roof (4 layers), a lantern inside, plus a `crafting_table` and a `chest` inside.
A lantern post (two oak logs + lantern) by the door, a `path` from the door toward the lake, and a small garden of hay bales and pumpkins.
Spawn: 8-10 blocks south of the cabin on solid ground with two air blocks above, facing the cabin (yaw so the camera looks at it; forward = (-sin yaw, 0, -cos yaw)).

## Example memories

Return these as `notes`, each on a lantern post (oak log post of 1-2 blocks with a `lantern` on top) at a landmark:

| Where | Text |
|---|---|
| post by the cabin door | I built my first house before dark and sat inside listening to the rain. |
| lake shore at the end of the path | The music always seemed to start right as the sun went down. |
| the cave mouth nearest spawn | My cousin and I tried to dig all the way to the bottom of the world. |
| birch grove | We named every sheep. I still remember Biscuit. |
| a lookout ledge high on the mountain | From up here you could see the whole world we made. |

## Budget and tests

- Deterministic: same seed, same bytes. Under 2.5 s in Chrome on an M4 for the full world (log the time in the smoke run with `console.info`).
- `tests/gen.test.js` (node): determinism (hash two runs), spawn is standable (solid below, 2 air above, inside the cabin's view), ore counts meet the table, at least 3 cave mouths within 45 blocks, the cabin's lantern and crafting table exist, no water above sea level, generation time.
- Smoke screenshots (eval script): from spawn looking at the cabin, from 40 blocks up looking down over spawn, at a cave mouth, at the mountain. Use `game.localPlayer.body.pos` and `game.localPlayer.yaw/pitch` to place the camera, and `game.renderer` as is (the render lane may still be landing; stub output is fine for checking layout).
