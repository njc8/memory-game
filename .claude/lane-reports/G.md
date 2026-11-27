# Lane report: G (world generation)

Task: generate the fixed-layout island (terrain, regions, water, caves, ores, cabin, plants, spawn) deterministically in under 2.5 s.

## Files touched
- `src/world/noise.js` - seeded PRNG, coordinate hashes, Perlin 2D/3D, fbm, ridged noise.
- `src/world/gen.js` - `generate(world, seed)`, the `LAYOUT` table, the shared context, phase timing; sets `world.genInfo`.
- `src/world/gen-terrain.js` - heightmap with region weights, cabin yard plateau, column fill.
- `src/world/gen-caves.js` - `maxCarve` ceiling, spaghetti tunnels, caverns, entrance tunnels, regrassing.
- `src/world/gen-ores.js` - depth veins to a goal, cliff-face ore, diamond veins in cave walls.
- `src/world/gen-places.js` - cabin, door torch, garden, path, ore boulders, `placeSpawn`.
- `src/world/gen-plants.js` - trees, pumpkin patches, flowers, tall grass.
- `tests/gen.test.js` - 15 tests (determinism, budget, water, regions, verified cave mouths, ores, diamonds in caves, spawn and view, cabin, path, no lanterns or notes, outcrops, trees, decoration).
- `tests/gen-smoke.js` - smoke eval script: four screenshots plus the in-browser generation time.

## Key decisions
- Only `+ - * /`, `floor`, `sqrt`, `abs`, `imul` in anything that decides a block, because saves and joining clients (docs/MULTIPLAYER.md) regenerate from the seed in possibly different browsers; `Math.sin/pow/exp/hypot` may differ in the last bit between engines. `Math.atan2` is used only for the spawn yaw, which is not world data.
- Each phase draws from its own salted random stream (`ctx.rand(salt)`, `ctx.noise(salt)`), so editing one phase never reshuffles another phase's output.
- Geography is fixed in `LAYOUT` (offsets from the centre); the seed only moves detail. Entrance sites and boulder sites are fixed offsets from spawn with seeded jitter, so the guarantees (3+ mouths within 45, one within 20; 2 coal + 1 iron visible within 30) hold for every seed instead of depending on noise luck.
- Water safety is a per-column carve ceiling (`ctx.maxCarve`): 4 below the lowest water within 2 columns. Tests check that no water cell has air below or beside it.
- Ore veins are added until a goal of about 1.4x the promised minimum, so counts are stable across seeds (coal ~2100, iron ~1260, gold ~360, diamond ~210).
- The cabin follows the prototype exactly (door gap east, windows south, west and north, 4-layer roof in `bricks`, the terracotta of the prototype's clay tiles), plus a plank floor, and the chest and crafting table along the west wall so the door side stays open.
- Design change (856cdeb): no lanterns and no pre-written notes anywhere in the generated world; `generate` returns `notes: []`. Light is a torch on the cabin floor and a torch on a single oak log by the door. The mountain lookout ledge existed only for a memory post, so it was removed too.
- Spawn is 9 south and 4 east of the cabin centre, facing it, so the first view shows the south wall, the door side and the door torch.
- `generate` also returns `info` and sets `world.genInfo` (timings, ore counts, mouths, cabin coordinates) for tests and the smoke script; nothing else reads it.

## Dead ends
- Scaling region and coast warps as if `fbm2` spanned -1..1: its std is about 0.19, so the first coast was a near-perfect circle. Multipliers are now 20-30 blocks.
- A soft height cap at 64 made a broad flat snowfield; a pointier lift (`s * sqrt(s)`) with the cap at 66 keeps snow on the summits.
- Spaghetti with both fields squashed in y made flat 1-block "pancakes" where the two zero sheets ran parallel; making one field steep (y x0.7) and one flat (y x1.7) keeps 1-high slivers at about 2.5% of cave air.
- Entrance tunnels that start at a shallow angle read as bare dirt trenches in the game; pits now drop steeply for 4 steps with a wider radius, and bared dirt is regrassed.
- The hillside entrance failed on about 1 seed in 120 because the mountain flank and the (since removed) lookout ledge covered the site; the site search now widens to about +-11 blocks over 40 tries.

## Gotchas / non-obvious constraints
- On Node 26, `node --test tests/` fails (a directory argument is treated as a module path); the docs now say `node --test 'tests/*.test.js'`.
- Generation time: about 130-220 ms in node and 216 ms in headless Chrome for the full world; the tests also run 3 seeds, so `tests/gen.test.js` takes about 1.5 s.
- `BLOCK.clay` is grey lake clay (#b7bcc4); the roof uses `bricks` for the prototype's terracotta.
- Anything built above the terrain (the roof's eave overhangs the door step) hides the ground from a highest-block scan; read the surface from `ctx.H` downward, as `layPath` does.
- Cave mouths are recorded in `info.mouths` with `y` = the pre-carve surface height; the test verifies each one through an air flood fill to a rock-covered cave 8+ below that height.
- `world.topY` ignores cross decorations but counts leaves and logs; plant code uses its own pre-plant `ctx.ground` instead.

## Useful for
- future work touching: `src/world/gen*.js`, `src/world/noise.js`, world layout or spawn placement, anything that needs region weights (`ctx.meadow/forest/grove/high`) or cave and ore guarantees, and the cabin coordinates in `world.genInfo.cabin`.
