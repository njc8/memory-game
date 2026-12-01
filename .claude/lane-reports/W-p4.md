# Lane report: W (the world, phase 4)

Task: story mode's island for v3: the cabin becomes the kid's old house in ruins with a list of the cells to put back (chapter 3), the story's two chests get their contents, and the mine's doorway is filled with two blocks of rubble (chapter 5).
A second pass made the ruin rougher, so it reads as abandoned at a glance from the yard point.
Multiplayer's flat world is untouched.

## Files touched
- `src/world/gen-places.js`: the cabin is still built whole here; `doorTorch` became `doorLog` (the log stays, the torch is gone); comments.
- `src/world/gen-story.js`: `furnishCabin` (chest and crafting table, no torch), new `ruinHouse` (the ruin, its yard and `house`), new `storyChests`.
- `src/world/gen.js`: new phase `ruin`, last before `tops`; `generate` returns `house` and `chests`; the contract comment.
- `src/world/gen-mine.js`: `mine.rubble` (two cobblestone blocks in the doorway), and a guard that keeps the mine's torches away from the house.
- `tests/gen-story.test.js` (194 tests), `tests/gen-mine.test.js` (135), `tests/gen.test.js` (16): twelve seeds each for everything the contract names.
- `tests/story-triggers.test.js`: one test of lane J's, by the orchestrator's word: the generated house's count is now 11 to 14.
- `tests/gen-smoke.js`, `tests/gen-mine-smoke.js`: the ruin's screenshots, the same house mended, the rubble from the cave side.
- `src/world/gen-plants.js`: not touched.

## Contract as built
- `places.house` (also `world.genInfo.story.house`):
  - `x0, z0, x1, z1`: the footprint, walls included, inclusive block coordinates (equal to `places.cabin`).
  - `floorY`: the height your feet are at on the floor, as `office.bounds.floorY` means it (the floor's blocks are at `floorY - 1`).
  - `door {x, y, z}`: the doorway's lower cell, in the east wall.
  - `chest {x, y, z}`: the kid's chest, under the west window, straight across the room from the doorway.
  - `sketch [{x, y, z, id}]`: twelve cells, each air in the world, `id` the block it held in the whole house (oak log, oak planks, bricks), listed lower cells first.
  - `inside {x0, y0, z0, x1, y1, z1}`: the room's air as inclusive block cells: 3 x 3 x 3, from `floorY` to under the roof.
- `places.chests`: `[{...house.chest, items: ['torch'], once: true}, {...mine.chest, items: ['diamond'], once: true}]`, the shape `world.setChest(x, y, z, items, once)` takes.
- `places.mine.rubble`: `[{x, y, z}, {x, y + 1, z}]`, the entrance cell and the one above, both cobblestone.
  `mine.route` is unchanged and runs through the lower one.
- `world.genInfo.cabin` keeps `x, z, y, door, chest, table` and gains `log` (the one fallen log), `rubble [{x, y, z, id}]`, `grass` (the floor's tufts), `ivy`, `strays` (bricks above the lowest roof layer), `eave` (overhang cells with no brick), `walk [{x, z}]` (the clear columns from the yard point to the door) and `grown`.
  `cabin.torch` and `cabin.doorTorch` are gone; nothing outside my files read them (grep of `src/` and `tests/`).

## The ruin as built
In blocks east (dx) and south (dz) of the cabin's middle and above the yard (h); the tables are at the top of the old-house section of `gen-story.js`.
- **The room's shell** is the walls and the roof's lowest layer over the room and the walls (five by five).
  Twelve of its cells are missing, and those twelve are the list: the south-east corner post down to a stump (2), the top plank on each side of it (2), the south window's lintel and the door's lintel (2), and a ragged six cells of roof from the corner in over the room (three over the walls, three over the room).
  Filled in, the room is closed: a flood fill from the middle gets out only through the doorway and the three one-cell windows, never upward.
- **The eave** (the lowest layer's overhang) is not the shell: 7 or 8 of its 24 cells are gone and stay gone.
  Five are always the same (three down the east side to the corner, two round it on the south), one is where the ivy climbs through, and the seed takes one more on the east and sometimes one at the back.
- **The upper roof**: gone but for 4 to 6 stray bricks of the second layer, lying on the lowest one, none beside another, never three in a line, one at the south edge and one at the east edge where the yard sees them.
- **Ivy** (oak leaves, no log): 4 or 5 leaves up the south wall west of the window, 3 to 5 more through the eave and on the roof's edge, and 2 or 3 on the east wall north of the door.
- **Fallen blocks**: 6 to 8. Two roof bricks stacked under the hole, a plank with a brick on it and the post's log at the corner's foot, one or two bricks out in the yard, sometimes a third brick inside or another plank outside.
- **The yard**: tall grass and three to eight flowers on 95, 85 and 70 in 100 of the bare grass one, two and three blocks out from the walls, and a walk one block wide kept clear from the yard point north to the path and in at the door.
- **The floor**: two or three boards rotted to turf with a tuft on each.
- The shape of the damage is the same on every island; the seed moves the stray bricks, the eave's other gaps, the ivy's edges, the fallen blocks and the grass.

## Key decisions
- **The damage is at the south-east corner.**
  It is the corner the yard point looks straight at and it is beside the door, so the break shows from the first minute and chapter 3's clicks are all on the way to the chest.
- **Every cell can be clicked in any order.**
  A roof cell over a wall is closed in once the wall under it and the roof beside it are back.
  The eave's permanent gaps are what open them: each listed roof cell over a wall has open air beyond it for good, so it is clicked from the yard, up through the gap.
  Wall cells are clicked from the yard, the roof over the room from the floor under it.
  The tests prove it with the game's own ray (`raycastVoxels`, which stops at anything that is not air), from the eye of every standing cell, eye to cell middle at most 4.5, both with nothing filled (what the pencil outlines look like) and with every other cell filled.
  The game's own reach is 5.5 and `authority.placeBlock` allows 7, so there is slack.
- **No listed cell is at ground level.**
  The stump keeps every cell at two blocks up or more, so no rubble, grass or walking player is in one.
- **Ivy and the nearest tree.**
  `nearestTree` (`src/story/route.js`) takes a log for a tree when leaves are within three cells above its top or beside it at its top three heights.
  The ivy's cells are chosen clear of that round every corner post, the generator refuses a leaf there, and the tests run `nearestTree` from the yard point on every seed: it finds a real tree, eight blocks or more from the walls.
- **The ruin runs last, not first.**
  The mine's walk and the meadow desk's view are worked out on the whole cabin, and the island's plants grow before the yard is touched.
  Old generator against new, cell by cell over 80 seeds: every difference is inside the house's yard (7 blocks east and west of its middle, 5 north, 9 south) or is one of the two rubble cells, and the mine, desk, spawn, notes, trees, flower and grass counts, boulders and mouths are identical.
- **The walk to the door.**
  The yard point is 4 east of the house's middle and the old door log lay on that column, so the ruin moves the log to the corner's foot.
  It is the one log among the fallen blocks.
- **Nothing solid on the way to the mine.**
  The ruin skips any spot the mine's route crosses near the house (no island tried has one: the walk leaves the yard west or south).
- **Fallen blocks keep out of the first view.**
  The bricks out in the yard lie two blocks or more to the side of the line from the yard point to the house; one on that line stood in the foreground like a thing put there.
- **Tall grass grows in turf** on the floor, never in the doorway's row (the ray stops at a tuft, so one there would be clicked in place of the chest).
- **A few flowers means a few.**
  The yard's flowers are counted with what the meadow already grew at its edge: three at least, eight at most unless the meadow brought more.
- **No torch near the house by construction.**
  A mine plan with a torch within 8 blocks of the house's walls (from 8 under the yard up) is thrown away.
  Over seeds 1 to 400 the nearest had been 9, so no island tried so far changes.
- **The tests describe the whole house themselves** (`wholeHouse` in `tests/gen-story.test.js`), so the generator is checked against the design and not against its own table.
- **The mine's tests walk the island with the rubble out** (`opened(seed)`: a copy with the two cells set to air).
  New tests on the generated island check that the rubble shuts the mine, that both blocks are in reach from the cave, and that a wooden pickaxe breaks cobblestone in one second.

## Dead ends
- The first ruin (nine cells: the corner, a 2 x 2 hole, the eave's corner block on the list, the stepped roof standing but for a bite): a tidy hut with one bite out of it. Replaced.
- Before that, an L-shaped roof hole one block wide: from the floor you look up a brick slot and see no sky.
- An eave cell on the list: the eave is not the room's shell. Its gaps are permanent now, which is also what makes the roof cells over the walls reachable.
- Ivy in front of a corner post, or on the roof beside one: it crowns the post, and chapter 1's nearest tree becomes the house.
- A yard brick at (2, 6): right on the sightline from the yard point, it filled the foreground of the first view.
- Growth at 80 in 100 against the walls: with about 15 bare cells there, one seed in the twelve came out at 7 of 15. It is 95 now.
- "No torch within 8 blocks" scanned at every height: it caught the kid's own mine torch 14 blocks underground (seed 31337). The rule is a box now, and the generator guarantees it.
- Aiming at the middle of the lower rubble block from the next cell: the ray enters the upper block first. Aim at the face.
- `node tests/smoke.mjs --help` is not help; it starts a run.

## Gotchas
- **A player can climb onto the stump** and then stands in the listed cell above it. `authority.placeBlock`, which the story's fill uses, refuses a cell a body is in; they have to step off.
- **The ray stops at plants.** `raycastVoxels` treats a tuft's whole cell as a target. The yard's grass is one block high and every listed cell is two up or more, so it is never in the way of a fill. Where the mine's doorway is in an open pit (seeds 321 and 5740 of the twelve) a tuft or flower can grow in the cell you stand in to break the rubble; it comes under the crosshair first when you aim at the lower block and breaks at a touch.
- **The doorway of the mine is dark now.** Its first torch used to show from the cave; the rubble hides it, so the ring and the painted path are what lead there.
- **Phase order matters.** `ruin` before `mine` or `meadow` changes the mine's walk order and with it the mine on some seeds; `ruin` before `plants` changes which cells a flower cluster can take and reshuffles every flower after it.
- **Old rare seeds.** A sweep of 201 other seeds passes every house test. Of 101 swept for the mine, three old checks fail, and fail the same way on phase 3's code: seed 2072 (the walk to the chest is 158 steps, the cap is 120), seed 2044 (one mine cell under a single block of ground), seed 2073 (tree leaves within 4 of the ending desk). Left alone: the contract keeps the mine and the desk as they are.
- **Frame rate on battery.** With the Mac on battery under 20% and Low Power Mode on, headless Chrome draws 30 frames a second, so the smoke run reports 31 fps whatever the game does. Read fps only on mains power.
- **The smoke page's seed is random**, and in the running game `world.spawn` is the story's: the yard point turned to the nearest tree, then the desk spot after the ending. The eval reads the position before `goto(6)` and aims the camera at the house itself.
- **Splitting one working tree into several commits** in a shared worktree: save the final files outside it, write each intermediate state from them by exact removals, test, commit with explicit paths, repeat.

## Proof
- `node --test 'tests/*.test.js'`: 1057 tests, 1057 pass, with the other lanes' work in the tree. `tests/gen*.test.js`: 350 of 350.
- Sweeps, scratch copies with other seeds: `gen-story` 3218 of 3218 on 201 seeds; `gen-mine` 1111 of 1114 on 101 (the three old ones above).
- Generation: node, 80 seeds, median 89 ms, max 150 ms; headless Chrome 135 and 145 ms on two islands; the `ruin` phase is 0 to 1 ms. Budget 2500 ms.
- Smoke (`tests/gen-smoke.js`): seed 52497756, boot 632 ms, 61 fps, no page errors; then seed 1423473182 (the screenshots below), boot 596 ms, no page errors, 31 fps on battery in Low Power Mode (see Gotchas). `tests/gen-mine-smoke.js` (seed 1653666706, before the rougher ruin; the mine is unchanged): boot 735 ms, 61 fps, no page errors, the sign's words show.
- Screenshots:
  - `/private/tmp/claude-501/gallery-W4/rough/10-yard.png` (the ruin from the yard point)
  - `/private/tmp/claude-501/gallery-W4/rough/11-house-corner.png` (the fallen corner)
  - `/private/tmp/claude-501/gallery-W4/rough/12-house-doorway.png` (the chest from the doorway)
  - `/private/tmp/claude-501/gallery-W4/rough/13-house-hole.png` (the sky through the roof)
  - `/private/tmp/claude-501/gallery-W4/rough/14-house-above.png`
  - the same five with `-mended` (every listed cell filled: whole, not new)
  - `/private/tmp/claude-501/gallery-W4/mine/31-mine-rubble.png` (the rubble from the cave side)
  - `/private/tmp/claude-501/gallery-W4/mine/31c-mine-doorway-open.png` (the same doorway with the rubble broken; the committed eval now names this shot `31b-mine-doorway-open`)

## Useful for
- Anything that fills, rings, outlines or counts the sketched cells (`places.house.sketch`), decides what is inside the house (`inside`), or loads the story's chests.
- Changing the ruin's look: the tables at the top of the old-house section of `gen-story.js`, and the rules in `tests/gen-story.test.js` that any new cell, leaf or fallen block has to pass (reach in any order, the closed room, the nearest tree, the clear walk).
- Anything that walks into the mine: treat `mine.rubble` as open or break it first.
