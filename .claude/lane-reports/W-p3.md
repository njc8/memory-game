# Lane report: W (world content, phase 3)

Task: the kid's old mine off a cave mouth near the meadow (chapter 5), with a chest, one diamond, iron on the way and a sign that says DONT TELL ANYONE, plus the ending's desk spot in the meadow with the lake in view.

## Files touched
- `src/world/gen-mine.js` (new) - `digMine`: the walk from the yard, doorway search, the tunnel plan, the checks, the dig; `MINE_NOTE`, `MINE_NOTE_BY`, `MINE_REACH`, `mineNote`.
- `src/world/gen-story.js` - `placeMeadowDesk` and `DESK_PAD` (the prologue code is untouched).
- `src/world/gen.js` - phases `mine` and `meadow` (after `story`, before `plants`); story returns `mine`, `meadowDesk`, and `notes` with the sign's words.
- `src/world/gen-plants.js` - a latent bug: the cabin's tree clearance was a circle, the rule is square (own commit).
- `tests/gen-mine.test.js` (new, 29 tests: one per seed per property), `tests/gen.test.js` and `tests/gen-story.test.js` (the one generated note), `tests/gen-mine-smoke.js` (new, screenshots).

## Contract as built
- `generate(world, seed, {mode: 'story'})` adds:
  - `mine.entrance {x, y, z}`: the doorway cell at feet height (floor at y - 1), cut in the cave wall.
  - `mine.chest`, `mine.sign`: block cells in the room at the end; the sign stands beside the chest.
  - `mine.diamond`: the one diamond ore, in the room's back wall beside the chest, at y <= 21.
  - `mine.iron [..3]`: iron ore showing in the tunnel walls on the way, each near a torch.
  - `mine.torches`, `mine.mouth {x, y, z}` (the mouth it hangs off; y is the ground there), `mine.tunnel` (cells from the doorway to the room).
  - `mine.route [{x, y, z}]`: feet cells of a walk from the yard point across the meadow, in at the mouth, through the doorway, to the cell in front of the chest; every step is walkable both ways (lane S can paint along it).
  - `meadowDesk {x, y, z, yaw}`: the cell the desk stands in (grass at y - 1, a flat 5 x 5 pad round it), yaw a quarter turn, forward = (-sin yaw, 0, -cos yaw) looks at the lake.
  - `notes`: `[{x, y, z, text: 'DONT TELL ANYONE', by: 'you'}]` at the sign. main.js already turns generated notes into `world.notes` entries; generate does not write `world.notes` itself (one channel, as before).
- Also in `world.genInfo.story.{mine, meadowDesk}` and `world.genInfo.meadowView` (how much lake the desk sees).

## Key decisions
- Walkable means what the controller can do without a jump: level moves, or a block up or down where the lower cell is clear three high (`physics.js` steps up a block only when the body fits a block higher). Every step in the tunnel gets that extra block of headroom, which is also the classic look of a kid's staircase mine.
- Plan, check, then dig. A plan is checked against the world: every dug cell is rock, wrapped in rock (26 neighbours; 6 faces as a fallback tier), at least 4 from water (`maxCarve`), and under ground (2 blocks; 1 for the first four cells). Plans that run into themselves, come out dark (a torch gap over 7, none within 2 of the doorway) or tidy (all on one wall, even spacing), or are too short, are thrown away and planned again from the same seeded stream, so a seed always gives the same mine.
- The walk starts at the yard point, not at the mouth: a pit can have a ledge you can drop to but not climb out of (seed 5481). A doorway belongs to a mouth only if its walk crosses that mouth's ground and stays direct from there (seed 777 had found one through the next mouth). Doorways must open off a roomy part of the cave (20+ air cells round them). Deep and roofed doorways come first; a doorway cut low in a pit's wall, just under the grass, only when the pit cannot be walked deeper (seed 321).
- The last stretch runs along z, so the sign's board (it faces along z) faces you as you walk into the room. The floating words hang in the room's air.
- One diamond in view: any other diamond the ore veins left in the mine's walls goes back to stone.
- The sign's byline is `you`, so the notes overlay writes "written by you" under it: the only place the old you speaks. It is one constant (`MINE_NOTE_BY`) if the orchestrator wants something else; without it main.js would show "written by a memory".
- Meadow desk: on flat meadow the lake (7 lower) hides behind the grass five steps ahead, so the spot is on the meadow's brow. Candidates are scored on lake visible ahead (inside 38 degrees of the facing, capped at 60% of the lake), minus levelling, closeness to the shore and distance out of the meadow; the best dozen of a coarse pass get a full count. The yaw is a quarter turn because lane O snaps it anyway (`props.placement`); choosing it here keeps the lake in front after the snap. Pads off by a block or two are levelled. No trunk within 8 of the desk or across the view; the desk's 3 x 3 stays bare.
- The cabin's tree clearance fix: trunks were kept 12.5 from the cabin's middle on a circle, but the rule and its test measure square from the walls, so a diagonal trunk could drop leaves 6 from a wall. Now 13, square. My tree-free strip along the walk exposed it.

## Dead ends
- Rim-seeded walk (starting on the ground round the mouth): found pit ledges cut off from the meadow. Replaced by the walk from the yard.
- Desk on flat meadow with a 9-block shore margin: 3 seeds in 12 saw no water at all. The brow with levelling and a 6-block margin fixed every seed tried.
- Torch notches searched only ahead of their mark: gaps of 9 to 11 after turns. Now the nearest straight cell either side, and dark plans are re-planned.

## Gotchas / non-obvious constraints
- Iron ore needs a stone pickaxe (tier 2) and diamond an iron one (tier 3); chapter 2 gives a wooden pickaxe. The wooden pickaxe mines the stone all round the tunnel ("Mine stone with a wooden pickaxe to remember stoneworking"), so a stone pickaxe is one craft away, but chapter 5's "iron or diamond is remembered" cannot be met with the wooden pickaxe alone. Worth a nudge in lane S's goal text, or a different end condition.
- Saves: main.js replaces `world.notes` with the saved notes. A save made before the mine existed (phase 2) would leave the kid's sign blank, and its edits replay onto a different world (the mine, the levelled pad, a few moved trees). main.js could add generated notes for keys a save lacks; that is outside my files.
- The phase 2 prologue (paper desk in the cabin, the red flower) is still generated; v2 starts in the office, so lane S may not need it. I left it alone.
- In zsh a `$P` path list is one word; give git the paths explicitly.
- Timings swing 2x with machine load (load average was 38 with five lanes running); compare phases within one run.

## Proof
- Unit tests: `node --test 'tests/*.test.js'`: 395 pass, 0 fail (whole suite, with the other lanes' work in the tree).
- Sweeps (scratch copies of `tests/gen-mine.test.js` with other seed lists): 44 fresh and edge seeds (321, 463, 5740, 7516, 9000 + 53k), 398 of 398 pass; seeds 1 to 599 all get a mine.
- Generation in headless Chrome: 127 ms for the island, of which mine 9 ms and meadow 3 ms; node, loaded machine: mine median 17 ms, meadow 9 ms. Nothing runs per frame.
- Smoke (`node tests/smoke.mjs --lane W --port 8305 --out /private/tmp/claude-501/gallery-W/smoke --eval tests/gen-mine-smoke.js`): boot 718 ms, 61 fps, no page errors, the floating note shows "DONT TELL ANYONE / written by you". Later runs under heavier load: 1456 ms / 56.5 fps and 2359 ms / 52.5 fps.
- Screenshots:
  - `/private/tmp/claude-501/gallery-W/smoke3/31-mine-doorway.png` (the doorway in the cave wall, face on)
  - `/private/tmp/claude-501/gallery-W/smoke2/32-mine-tunnel.png` (one wide, torch notches glowing on both walls)
  - `/private/tmp/claude-501/gallery-W/smoke2/33-mine-steps.png`, `/private/tmp/claude-501/gallery-W/smoke3/34-mine-iron.png`
  - `/private/tmp/claude-501/gallery-W/smoke/35-mine-room.png`, `/private/tmp/claude-501/gallery-W/smoke2/36-mine-chest.png` (chest, sign, the words, the diamond's flecks)
  - `/private/tmp/claude-501/gallery-W/smoke/37-mine-diamond.png` ("Needs an iron pickaxe to remember")
  - `/private/tmp/claude-501/gallery-W/smoke3/41-meadow-desk-behind.png` (lane O's desk on the pad, facing the lake)

## Useful for
- Future work on the mine's look or placement (`gen-mine.js`), anything that walks the island on foot (the walk rule and `mine.route`), the ending's desk spot (`placeMeadowDesk`), or the words generated into the world (`notes`).
