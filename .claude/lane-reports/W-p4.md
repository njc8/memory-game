# Lane report: W (the world, phase 4)

Task: story mode's island for v3: the cabin becomes the kid's old house in ruins with a list of the cells to put back (chapter 3), the story's two chests get their contents, and the mine's doorway is filled with two blocks of rubble (chapter 5).
Multiplayer's flat world is untouched.

## Files touched
- `src/world/gen-places.js`: the cabin is still built whole here; `doorTorch` became `doorLog` (the log stays, the torch is gone); comments.
- `src/world/gen-story.js`: `furnishCabin` (chest and crafting table, no torch), new `ruinHouse` (the ruin and `house`), new `storyChests`.
- `src/world/gen.js`: new phase `ruin` after `meadow` and before `plants`; `generate` returns `house` and `chests`; the contract comment.
- `src/world/gen-mine.js`: `mine.rubble` (two cobblestone blocks in the doorway), and a guard that keeps the mine's torches away from the house.
- `tests/gen-story.test.js` (134 tests), `tests/gen-mine.test.js` (135), `tests/gen.test.js` (16): twelve seeds each for everything the contract names.
- `tests/gen-smoke.js`, `tests/gen-mine-smoke.js`: the ruin's screenshots, the same house mended, the rubble from the cave side.
- `src/world/gen-plants.js`: not touched.

## Contract as built
- `places.house` (also `world.genInfo.story.house`):
  - `x0, z0, x1, z1`: the footprint, walls included, inclusive block coordinates (equal to `places.cabin`).
  - `floorY`: the height your feet are at on the floor, as `office.bounds.floorY` means it (the floor's blocks are at `floorY - 1`).
  - `door {x, y, z}`: the doorway's lower cell, in the east wall.
  - `chest {x, y, z}`: the kid's chest, under the west window, straight across the room from the doorway.
  - `sketch [{x, y, z, id}]`: nine cells, each air in the world, `id` the block it held in the whole house (oak log, oak planks, bricks), listed lower cells first.
  - `inside {x0, y0, z0, x1, y1, z1}`: the room's air as inclusive block cells: 3 x 3 x 3, from `floorY` to under the roof.
- `places.chests`: `[{...house.chest, items: ['torch'], once: true}, {...mine.chest, items: ['diamond'], once: true}]`, the shape `world.setChest(x, y, z, items, once)` takes.
- `places.mine.rubble`: `[{x, y, z}, {x, y + 1, z}]`, the entrance cell and the one above, both cobblestone.
  `mine.route` is unchanged and runs through the lower one.
- `world.genInfo.cabin` keeps `x, z, y, door, chest, table` and gains `log` (the log by the door), `rubble [{x, y, z, id}]` and `grass [{x, y, z}]`.
  `cabin.torch` and `cabin.doorTorch` are gone; nothing outside my files read them (grep of `src/` and `tests/`).

## Key decisions
- **The ruin has one shape on every island; the seed only moves the rubble and the grass.**
  The cabin itself was already identical on every seed, the look was tuned from the fixed yard point, and STORY.md's own example says "(3 of 9)".
  So the list is always nine cells.
- **The damage is at the south-east corner.**
  It is the corner the yard point looks straight at and it is beside the door, so the break shows from the first minute and chapter 3's clicks are all on the way to the chest.
- **The nine cells:** the corner post's top two logs (a one-block stump stays), the top plank of the wall on each side of it, the eave's corner block over the post, and a 2 x 2 hole in the roof's lowest layer over the south-east quarter of the room.
- **Every cell can be clicked in any order.**
  A roof cell over a wall is closed in once the wall under it and the roof beside it are back, so none of those is on the list; they stay standing.
  Wall cells and the eave are reached from the yard, the hole's cells from the floor under them.
  The tests prove it with the game's own ray (`raycastVoxels`, which stops at anything that is not air), from the eye of every standing cell, eye to cell middle at most 4.5, both with nothing filled and with every other cell filled.
  The game's own reach is 5.5, so there is a block of slack.
- **No listed cell is at ground level.**
  The stump keeps every cell at two blocks up or more, so no rubble, grass or walking player is in one.
- **Upper roof layers.**
  Everything above the hole is gone (the top block too), plus three blocks of the second layer's rim over the fallen corner.
  Those three are not above the hole; without them the roof looked whole from the yard.
  None of it is on the list, so the mended house keeps a bite out of its upper roof.
- **The ruin is a later phase, not a different cabin.**
  The mine's walk and the meadow desk's view are worked out on the whole cabin, then `ruinHouse` runs.
  Old against new, cell by cell over 80 seeds: every difference is inside the house's square or is one of the two rubble cells, and the mine, desk, spawn, notes, trees, flowers, tall grass, boulders and mouths are identical.
- **Tall grass grows in turf.**
  Two or three floor boards become grass blocks with a tuft on top, never in the doorway's row (the ray stops at a tuft, so one there would be clicked in place of the chest) and never in the table's cell.
- **Rubble:** one roof brick on the floor under the hole, one plank at the corner's foot, half the time a second brick outside, and the old door log.
  Never in the doorway, on the doorstep, or between the door and the chest.
- **No torch near the house by construction.**
  A mine plan with a torch within 8 blocks of the house's walls (from 8 under the yard up) is thrown away.
  Over seeds 1 to 400 the nearest had been 9, so no island tried so far changes.
- **The tests describe the whole house themselves** (`wholeHouse` in `tests/gen-story.test.js`), so the generator is checked against the design and not against its own table.
- **The mine's tests walk the island with the rubble out** (`opened(seed)`: a copy with the two cells set to air).
  New tests on the generated island check that the rubble shuts the mine, that both blocks are in reach from the cave, and that a wooden pickaxe breaks cobblestone in one second.

## Dead ends
- An L-shaped roof hole one block wide along two sides of the room: from the floor you look up a brick slot and see no sky. A 2 x 2 hole shows it plainly.
- Keeping the roof's top block beside the hole: alone on its column it read as a chimney.
- Leaving the eave whole over the fallen corner: it read as a hole in a wall under a slab, not as a ruin.
- "No torch within 8 blocks" scanned at every height: it caught the kid's own mine torch 14 blocks underground (seed 31337). The rule is a box now, and the generator guarantees it.
- Aiming at the middle of the lower rubble block from the next cell: the ray enters the upper block first. Aim at the face.
- `node tests/smoke.mjs --help` is not help; it starts a run.

## Gotchas
- **A player can climb onto the stump** and then stands in the listed cell above it. Whatever fills a sketched cell must mind a body in it (`authority.placeBlock` already refuses).
- **The ray stops at plants.** `raycastVoxels` treats a tuft's whole cell as a target. Where the mine's doorway is in an open pit (seeds 321 and 5740 of the twelve) a tuft or flower can grow in the cell you stand in to break the rubble; it comes under the crosshair first when you aim at the lower block and breaks at a touch.
- **The doorway is dark now.** The mine's first torch used to show from the cave; the rubble hides it, so the ring and the painted path are what lead there.
- **Phase order matters.** Moving `ruin` before `mine` or `meadow` changes the mine's walk order and with it the mine on some seeds.
- **Old rare seeds.** A sweep of 101 fresh seeds passes every house and rubble test. Three old checks fail, and fail the same way on phase 3's code: seed 2072 (the walk to the chest is 158 steps, the cap is 120), seed 2044 (one mine cell under a single block of ground), seed 2073 (tree leaves within 4 of the ending desk). Left alone: the contract keeps the mine and the desk as they are.
- **The smoke page's seed is random**, and in the running game `world.spawn` is the story's: the yard point turned to the nearest tree, then the desk spot after the ending. The eval reads the position before `goto(6)` and aims the camera at the house itself.
- **Splitting one working tree into several commits** in a shared worktree: save the final files outside it, write each intermediate state from them by exact removals, test, commit with explicit paths, repeat.

## Proof
- `node --test 'tests/*.test.js'`: 952 tests, 952 pass, with the other lanes' work in the tree. (One run before it had a single failure in `tests/office-props.test.js`, another lane's file in the middle of an edit; it was green by the next run.) `tests/gen*.test.js`: 290 of 290.
- Sweep, scratch copies with 101 other seeds: `gen-story` 1113 of 1113; `gen-mine` 1111 of 1114 (the three old ones above).
- Generation: node, 80 seeds, median 99 ms, max 164 ms; headless Chrome 138, 158 and 172 ms on three islands; the `ruin` phase rounds to 0 ms. Budget 2500 ms.
- Smoke (`tests/gen-smoke.js`, seed 1556162409): boot 750 ms, 61 fps, no page errors. `tests/gen-mine-smoke.js` (seed 1653666706): boot 735 ms, 61 fps, no page errors, the sign's words show.
- Screenshots:
  - `/private/tmp/claude-501/gallery-W4/final/10-yard.png` (the ruin from the yard point)
  - `/private/tmp/claude-501/gallery-W4/final/11-house-corner.png` (the fallen corner)
  - `/private/tmp/claude-501/gallery-W4/final/12-house-doorway.png` (the chest from the doorway)
  - `/private/tmp/claude-501/gallery-W4/final/13-house-hole.png` (the sky through the roof)
  - `/private/tmp/claude-501/gallery-W4/final/14-house-above.png`
  - the same five with `-mended` (every listed cell filled)
  - `/private/tmp/claude-501/gallery-W4/mine/31-mine-rubble.png` (the rubble from the cave side)
  - `/private/tmp/claude-501/gallery-W4/mine/31c-mine-doorway-open.png` (the same doorway with the rubble broken; the committed eval now names this shot `31b-mine-doorway-open`)

## Useful for
- Anything that fills, rings or counts the sketched cells (`places.house.sketch`), decides what is inside the house (`inside`), or loads the story's chests.
- Changing the ruin's look: the tables at the top of the old-house section of `gen-story.js`, and the reach rule in `tests/gen-story.test.js` that any new cell has to pass.
- Anything that walks into the mine: treat `mine.rubble` as open or break it first.
