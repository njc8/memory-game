# Lane report: phase 4 / lane R (the room)

Task: turn phase 3's one-desk office into the office floor of `docs/STORY.md` v3 and expose what `docs/PHASE4.md` "R: game.office" lists.
That is the bigger room, twelve desks, the fixtures, strip lights and other monitors that switch, collision, the list of usable things, and the peel scaled to the new room.

## Files touched
- `src/office/props.js` (pure, node-tested):
  - the layout: `ROOM` (24 x 6 x 18 with a 20 x 3 x 14 interior), `DESKS`, `MINE`, `HOME`, `seatOf` / `screenOf`, the fixtures (`COOLER`, `PRINTER`, `SHREDDER`, `CABINETS`, `PLANT`, `DOOR`, `READER`, `BOARD`, `CLOCK`, `STRIPS`), `SPOTS`, `AISLE`, `STAND`;
  - `SOLIDS`, `THINGS`, `boxToWorld(place, box)`, `groundFor(place)`;
  - new builders: `buildScreen`, `buildBoard`, `buildPlant`, `buildCooler`, `buildPrinter`, `buildShredder`, `buildCabinet`, `buildStripTrays`, `buildStripDiffusers`; `translateMesh`;
  - light: `stripSources`, `monitorSource`, `createFieldSampler`, `maxField`, `fieldReach`;
  - the plans: `lightsOutPlan`, `lightsOnPlan`, `ROWS_FAR_FIRST`, `STUTTER`, `screenOrder`;
  - the peel: `tessellate(m, ku, kv)`, `floorDepth`, `sinkOf` / `sunk`, `revealBand`, the floor threshold re-centred on your chair;
  - `STAGES` / `STAGE_MOVES` gain `rows` and `monitors`.
- `src/office/officeWorld.js`: `createOffice(game)`.
  - New fields `bounds`, `desks`, `spots` (new entries), `things`, `ground`, `stand`; `props.lightsOut / lightsOn / blackout / monitors`; `state` gains `rows`, `rowsOf`, `blackout`, `monitors`, `hidden`.
  - One light field per switch, a `Slot` per desk and per fixture, the screens' mesh and shader, the ground-aware peel.
- `tests/office-props.test.js`: 20 tests (was 9).
- `tests/office-stages.eval.js`: rewritten proof eval with checks.
- `src/render/mesher.js`, `src/render/chunks.js`, `tests/render-mesher.test.js` (given to this lane for one thing): a hidden cell can be open to the sky, `chunks.hide(x, y, z, {open: true})`.

## Key decisions
- **Coordinates.**
  The room's own frame keeps phase 3's convention and grows: x 2..22, z 2..16, floor at y 1.
  A desk's parts (`buildDesk`, `buildChair`, `buildComputer`, `buildLamp`, `buildCup`, `buildPaper`, `buildDrips`) are still written round one "home" desk (`HOME`), and a built mesh is moved to its column with `translateMesh` (`DESKS[i].dx`, `.dz`).
  So the eleven others are byte-for-byte the same desk, and nothing in the desk builders changed.
  The voxel World uses one 32-block chunk, so the whole shell is one `meshChunk` call.
- **The floor plan.**
  Desk columns at x 6.5, 10.5, 14.5, 18.5 and rows at z 2.5, 6.5, 10.5: 1.8 m between desks (the middle gap is the centre aisle), a 3.4 m west aisle, a 2.4 m east aisle, two cross aisles and a 4-block strip along the back wall.
  Yours is row 0, column 1; its desk cell is still `places.meadowDesk`, flush against the front wall as in phase 3.
- **The cabinets stand one block off the west wall.**
  I read "a one-block gap behind them (the sheep comes out of it)" as a gap between the row and the wall, open at its back end toward the cooler's corner.
  `spots.gap` is the floor just outside that back end (a clear spot to walk from); `spots.gapInside` is a step inside it, hidden behind the last cabinet.
  The orchestrator confirmed this reading.
- **`ground`.**
  `get` is solid for every island cell that is not the room's inside, so a body can never leave whatever it does.
  Every box in `ground.boxes` is at least 1.2 m tall (`SOLID_MIN`), so a body with `stepUp` cannot climb the shredder or the plant.
  One box per desk covers the desk and its computer; the printer's box includes its tray.
- **Light is one field per switch.**
  The phase 3 cache rebuilt every mesh per light state.
  Block light from several source sets is, cell by cell, the brightest of each set alone, so each of the 19 switches (lamp, your screen, the window, 5 rows, 11 other screens) has its own flood-filled field.
  Each mesh that stands still keeps one byte per vertex per switch that reaches it, and a state is a max over those bytes.
  No geometry is rebuilt when a row goes out, and the first use of a state costs about a millisecond, not a hitch.
  The states seen are still kept (24 per mesh), as the brief asked, so a flicker only swaps bytes.
  The few props whose shape changes (blinds, lamp, diffusers, your screen) are rebuilt against the state's grid.
- **Light levels, not look constants.**
  `OFFICE_LOOK` lives in `renderer.js` (lane H this phase), so I tuned only the levels I own: a row is a wall-to-wall line of level 13 under the ceiling.
  All five on: every floor cell is 10 or more (clean paper). One on: clean beneath it, charcoal with chalk lines 9 blocks away.
- **`lightsOn` always plays from dark.**
  The story calls it on a room that rests lit (and that it has blacked out), so it ends any blackout, cuts whatever is lit without a clack, then strikes the rows back to front with a stutter, the lamp last.
  `lightsOut` only switches what is lit and resolves at once if nothing is.
  The first step of either is applied before the call returns, so no lit frame slips out.
- **`blackout` is a cover, not a switch.**
  It hides every light and glow (and the flower, the drips and the leaves, which are painted and glow by themselves) and leaves the switches as they stand.
  A stage set during a blackout is set at once: the story sets stage 4 under arrival 4's black, and a 1.5 s lamp flicker after the black lifted would be wrong.
- **The other screens are one mesh with their own small shader.**
  Eleven quads, a mode pair and a blend per quad, finished display colours (like lane H's view), so the room's light never touches them.
  The inbox is drawn once on a canvas from lane D's own words (`desktop-words.js`, read through a namespace import with fallbacks, so a renamed export cannot break the office).
  The dot matches lane D's (`.dk-dot`): warm gold with a soft halo on near-black.
  `'island'` shows `office.haunt.texture` when it is a texture, else a small painted stand-in.
- **Your own screen mirrors the computer.**
  Lane D's page is DOM, so it drew over chairs and monitors standing between you and your screen; it is no longer drawn while you stand.
  Your screen is now a twelfth quad of the same mesh, following `desktop:screen {mode}` on `game.bus` (and `game.desktop.screenMode` on the first update).
  `props.js` `OWN_SCREEN` is the table: `'work'` the inbox, `'dot'` the dot, `'dark'` and `'island'` off (lane H's live quad sits just in front for the island); with no word from the computer it is `'work'`.
  Its glow on the desk (the `screen` switch and the halo) is on for `'work'` and `'island'` only.
  `props.monitors` and the stages still address only the other eleven; `state.screen` says the mode.
- **Stage rest.**
  Rows on for stages 0 to 3 and off from 4; the other screens `'inbox'` for 0 to 3, `'off'` at 4 and `'island'` at 5.
  Stage 4 is `'off'` on the orchestrator's word: from arrival 4 the room is lit only by your own monitor, the fireflies and the painted things.
  A played step to stage 4 turns them off with the rows; arrival 5 lights them one by one with the island.
- **The peel on real ground.**
  Under the bigger footprint the island is rarely level: a 12-seed survey found hills up to 7 blocks above the floor (through the ceiling), ground up to 3 blocks below it, and trees in up to 38 columns.
  So each half-block square of floor goes down whole, as far as the ground under it; each other desk and each fixture goes down in one piece (its height plus the drop under it), all of them gone before the floor is.
  A column of the island with anything inside the room is hidden all the way up (no floating hilltops once the ceiling has rolled away) and comes back in 10 bands, each just before the floor there starts down.
  Hiding follows the peel both ways, so scrubbing it back is safe.
- **The hidden island is open air.**
  A face the island only shows because its neighbour is hidden used to sample that hidden block's light, 0 inside a hill, and drew as the island's indigo dark: a dark cliff wherever the room cut a hillside.
  `chunks.hide(x, y, z, {open: true})` gives the hidden cell sky light 15 in the mesher's padded copy, and the office hides its cells that way.
  Without the option `hide` is exactly what it was (a block popping into place in a cave must not flash daylight); `tests/render-mesher.test.js` holds both.
- **Bending cost.**
  Sheets are cut only along the way they roll (`tessellate(sheet, 1, 4)`): a quarter of the vertices phase 3's 4 x 4 would need at this size.

## Dead ends
- **Rounding the island's bands up** (back only once the floor had gone): bare, unlit earth showed for a beat where a hillside was still to come.
- **Bands that could be 0 at the start of the peel:** the far corners' hill showed inside the still-walled room at peel 0.12. Nothing comes back before the floor's turn begins now.
- **Floor thresholds below 0.07:** the far corners were already 29% sunk at the first frame of the peel; invisible at phase 3's 9 cm, a hole at 2 m. Every spot's turn now fits inside 0..1.
- **Per-light-state mesh rebuilds** (the phase 3 way, extended): 12 desks times a builder run per state is tens of milliseconds at each clack.
- **Ring and cone props with rim ink only** (the cooler's bottle, the plant's pot): in pencil they were two floating ellipses. They need their side seams inked (`edges: 15`).

## Gotchas / non-obvious constraints
- **The story blacks the room out at the opening** (`props.blackout(true)` before the two lines).
  An eval that takes the office away from the story must lift it; `office-stages.eval.js` gives the story a quiet stand-in for `game.office` and calls `blackout(false)`.
- **`officeWorld.js` cannot be imported in node** (it needs `three`): anything worth a unit test lives in `props.js`.
- **The seed is random every boot** (`main.js`), so every smoke run is another island; the eval returns `seed`.
- **A mesh built with the `PROBE` light** says which vertices take the room's light (block byte 255); painted and glowing materials (a `sky` override) do not.
- **To run a chosen seed headless** (the seed is only read from a save): in the eval, write `{v: 1, seed}` under `game.config.save.key`, boot a second game in a same-origin iframe over the page, and drive its `contentWindow.__game`.
  The confirmation of the open-air flag ran the `s2` seed that way.
- `tessellate(m, ku, kv)`: a wall face's v is the way it rolls.

## Numbers (1280 x 800)
- Plain story smoke: boot 535 ms, 61 fps, no page errors.
- Office layer at rest: 63 fps, 36 draw calls, 38.8k triangles. `office.update`: median 0.0 ms, p95 0.1 to 0.2 ms.
- `lightsOut(4)`: p95 0.1 ms, worst frame 2.5 to 6.3 ms (a state's first use). `lightsOn(2.5)`: p95 1.3 to 3 ms.
- Screens changing over 3 s: p95 0.6 to 1.3 ms.
- An animating peel: 60 fps, `office.update` median 0.8 to 1.0 ms, p95 1.9 to 2.9 ms, worst 8.4 ms (the frame that reads the ground and hides the island's columns).
- `createOffice`: about 50 ms.
- Seeds the peel was watched on: 127814435, 2018357542, 476457874, 1042638362, 201238160; 2018357542 (a hillside through the room, 493 blocks hidden) again with the open-air flag.
- `node --test tests/office-props.test.js`: 20 / 20. `tests/render-mesher.test.js`: 17 / 17.

## Seams for the orchestrator
- **Lane A:** `state.lamp` is false from the end of arrival 1's `lightsOut` until stage 1 is set, and phase 3's `office.js` read "lamp out" as night (crickets).
- **Lane H:** the other screens show `haunt.texture` whenever any of them is in `'island'` (`state.monitors`), so the view must be rendering then; it is black otherwise.
- **Lane C:** `noOffice` in `main.js` still needs the new fields.
- **Not mine:** `the sentences are the chapter table of docs/STORY.md, word for word` fails in the full unit run at the time of writing.

## Useful for
- future work touching: `src/office/props.js` and `officeWorld.js`, anything that needs many switchable lights on memory-material meshes without rebuilding them, props drawn like blocks (`createBuilder`), things that stand in the room and must be walked round (`SOLIDS`, `groundFor`), the ending's peel on uneven ground.
