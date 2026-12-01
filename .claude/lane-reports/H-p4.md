# Lane report: phase 4 / lane H (the haunt)

## Task
`createHaunt(game, office)` per docs/PHASE4.md "H": everything that crosses over from the island into the grey office.
Paint on the room's own surfaces, the island live on the screen, leaves, the printer's pages, grass and flowers, the sheep, fireflies, the glowing far wall, sunlight, the rush of the dive, and the stage each arrival leaves behind.
One extra job from the orchestrator: `erase(x, z, r)` on the island's memory map (for the blot).

## Files touched
- `src/render/officePaint.js` (new, pure): the office's own memory map.
  `stamp(x, z, r, v, keep)`, `hold()` / `release()` (the path's layer), `clear()`, `update(dt)`, `at()`, `keptAt()`.
- `src/render/renderer.js` (office layer only):
  - `setOfficePaint(map, {top})` binds a map to the office materials (and sets the top of its paint) and returns its texture;
  - `islandView {texture, camera, stats, width, height, on, pose, set(on, pose)}` draws the island from the island player's eye, or from an eye it is given, into a 640 x 400 target (4 samples, mipmapped) every other frame while it is on and the office layer shows;
  - `OFFICE_LOOK.memLit`, the office's value for `uMemLit`;
  - `stats.view`;
  - `memory.erase` (the orchestrator's job).
- `src/render/memoryMap.js`, `tests/render-memory.test.js`: `erase(cx, cz, r)`, two tests.
- `src/render/materials.js` (with the orchestrator's leave): two uniforms whose defaults leave the island bit for bit as it was.
  `uMemTop` (vec2, default 1e9, 2e9): the heights between which the memory map's paint fades out on the way up.
  `uMemLit` (float, default 0): how much of its colour a map-painted surface keeps out of every light's reach.
- `tests/haunt-shader.test.js` (4): pins both defaults and the shader lines as written, and does the same arithmetic in 32-bit floats to show nothing changes at the defaults.
- `src/office/haunt-room.js` (new, pure): `readRoom`, `findPath` (A* with a heap), polyline helpers, `STAGES`, and the plans (`bleedPlan`, `grassPlan`, `pagePlan`, `restingPages`, `sheepWalk` / `sheepBed` / `sheepExit` / `wanderSpot`).
- `src/office/haunt-mesh.js` (new): `PaintBatch`, `SheetBatch`, `buildSheep`, the small shaders (screen, desk light, far wall, sun shafts, fireflies).
- `src/office/haunt-art.js` (new): the three paintings and the night horizon, each drawn once on a canvas.
- `src/office/haunt-grow.js` (new): grass and flowers, the stain's drips and puddles.
- `src/office/haunt-drift.js` (new): leaves, pages, the rush.
- `src/office/haunt-sheep.js` (new): the sheep.
- `src/office/haunt.js` (new): `createHaunt`.
- `tests/haunt-paint.test.js` (9), `tests/haunt-room.test.js` (12): the pure parts.
- `tests/haunt-proof.eval.js`: every effect, each stage at rest, the ending, with checks and costs.
- `tests/haunt-story.eval.js`: the five arrivals as lane S's own director plays them (`story.debug.arrival(n)`), nothing held still.

## Key decisions
- **The office map is a torus, so no shader change was needed to bind it.**
  The shader reads `texture2D(uMem, vWorld.xz / uWorld)` with no origin.
  The office's texture wraps (RepeatWrapping) and `officeUniforms.uWorld` is its period in blocks, so island point x lands on texel `floor(x * 4) mod width`.
  One period holds the room, a block of margin (the walls' own blocks take paint) and two blank guard blocks, so nothing near the room reads the far side.
  For lane R's room that is 96 x 72 texels.
- **The map's paint has a top.**
  The map is flat, so by itself a stamp would paint the ceiling and the full height of the walls above it.
  `uMemTop` fades it out between 0.3 and 0.8 m above the desk top (set in `haunt.js`, `PAINT_TOP`), with the shader's own slow noise for an uneven edge: the carpet, the desks and the lower walls take paint, the upper walls and the ceiling never do.
  Things standing on the desk fade upward with it (the top of the monitor's bezel stays a sketch).
- **What the map paints lights itself in the dark.**
  With no block light the shader used to turn a painted surface to charcoal with a fifth of its pigment.
  With `uMemLit` at 1 (the office) it keeps 85% of its own pigment and none of the dark's wash or chalk: a surface's colour, not a glow.
  Where the room's light does reach, nothing is added.
- **Stamps have a wet edge.**
  Every stamp's radius is pushed in and out by one slow noise of the place itself, so overlapping stamps run into one uneven shape instead of a row of discs.
- **Three layers in the map:** kept (for good), passing (fades in 3.5 s), held (the path: stays until `clearPath()`).
  A new `pathTo` while a path is held keeps whatever of the new route is already painted and grows only the rest, because lane S re-routes the path as you wander.
- **Two sources of colour, as in phase 3.**
  The map paints the room's own surfaces in their own pigments (wood desk, sand carpet).
  Things from the island are quads in the mesher's vertex layout with `emit = 1`, drawn with the office's own solid material, so they get the island's watercolour treatment and glow softly in the dark.
  `PaintBatch` writes every sheet twice (one wound each way), so it works with the single-sided material of either layer: no new shader program, and the same mesh can join the island.
- **The live view.**
  A second camera at the island player's eye, the island scene into its own target, sky dome moved for the pass, its own "dark" value (the eye may stand in a cave while you sit in the open), shadows redrawn only when more of the island has been built and once a second.
  At the desk the island's columns are kept built round the island player (2 ms a frame, 4 while the view is on), so the first live frame and the first dive find it drawn.
  It also renders while the walls peel, because lane S keeps `live(true)` on through the ending.
  `live(on, view)` takes an optional eye `{x, y, z, yaw, pitch}` in island coordinates and draws from there instead (the ending looks out from the desk while the island player still stands in the mine); it lasts until the next `live()` call.
  From stage 5 the view stays on whether or not `live` is, because lane R's other monitors show `haunt.texture` then.
- **Whether the island shows on your own screen is the computer's say.**
  `live(true)` renders the view and feeds `haunt.texture`; the quad on your screen is drawn only while lane D's mode is `'island'` (`desktop:screen {mode}`, `game.desktop.screenMode`).
  Until some computer has announced a mode, the quad shows whenever `live` is on, as it always did.
  Seated, the quad is whole at once, because lane D's page is drawn over it and does the masking.
  Standing, lane D draws no page (it would cover the chairs and screens in between), so on `desktop:soak {seconds, u, v}` the quad blooms by itself from that point: an uneven wet edge in slow lobes with a band of richer, darker pigment just behind it.
  Sitting down mid-bloom shows it whole; when the mode leaves `'island'` it goes at once for a seated player and fades in 0.3 s for a standing one.
  The rule is pure (`haunt-room.js screenRule`, `soakReach`) and node-tested; the shader is `haunt-mesh.js windowMaterial`.
- **The texture holds finished display colours** (the island's materials tone-map and encode themselves).
  Draw it as it is: unlit, no `displayOut`. `haunt.screenMaterial()` gives such a material.
- **The pages are kinematic, not simulated,** so the last one lands on your screen exactly at `seconds`.
  Each has a role: five end on the carpet and three on the walls (these stay, and are the same ones `setStage(2)` restores), up to five slap onto other desks' screens, hold, and flutter down, three blow on past, the last is yours.
- **The sheep stays the haunt's until it has left.**
  It becomes one of the island's sheep (`game.entities.spawn`) when its walk out ends, or at the cut to the island once the office is gone.
  A dive mid-story leaves it in the office.
- **The grass joins the meadow** when the office is placed: same mesh, the island's material, emit off.
- **While you are inside the island the room waits:** no wandering sheep, no drifting leaves, no `office:sheep` steps for lane A to hear. Promises still settle.
- **Lane R's blackout hides the haunt** (painted things glow by themselves).
- **Stage table** (`haunt-room.js STAGES`): two things the contract left open.
  The far wall keeps 45% of its glow at stage 4 and none at 5.
  The fireflies thin to 25% at stage 5.
  The night's lights also yield to `sunlight(v)` as it rises.
- **`fireflies(1)` and `wallGlow(1)` come up gently by themselves** (2.5 s and 2 s), as lane S's arrival 4 expects.

## Dead ends
- Leaves at phase 3's size: fine three metres away at the blinds, shards in your face from the chair. They are half the size now and leaf-shaped (two halves folded on the midrib).
- The stain's threads as seven lines hanging at once: they read as strings. Each is now a drip that falls, lands and lets go, two or three in the air at a time.
- My first three paintings (a few soft blobs each) looked crude beside lane D's painted page. They are now painted in the same manner.
- Joining the island's flock the moment the desk is placed: the story asks the sheep to leave after that, so it would have popped upright instead of walking out.
- A linear-scan open list in the path search: 1 to 2 ms when the sheep chose a new spot. With a heap a search across the whole floor is 0.2 ms.
- A mark inside the moon on the far wall read as a face. It is a plain circle.

## Gotchas
- `materials.js` cannot be imported in node (it needs three.js), so `haunt-shader.test.js` reads its source. Change either shader line and that test must change with it.
- The office's pale things (the wall's clay, the keys, the paper stack) are the brightest painted surfaces in the dark room, because they keep 85% of a pale pigment.
- three r159 `compile()` skips hidden objects: `createHaunt` shows everything for one `compileAsync`.
- `haunt.update` reads `office.state` every frame (lane R's getter builds a small object).
- The screen quad is 0.6% smaller than the monitor rectangle, so none of it shows round lane D's page.
- `setStage` clears the map and stamps the stage again, so a held path goes with it (lane S paints it again).
- At the ending the island player stands in the kid's mine, so `live(true)` by itself shows the mine while the walls peel. Lane S passes the desk's view of the lake as `live(true, view)`.
- `memory.erase`: near the camera the shader paints by distance whatever the map says (`uPaint`, 9 to 23 blocks), and walking repaints the trail. An erased disc shows as pencil only beyond that, or once you have left.
- The proof evals hold or drive the story themselves; `haunt-proof.eval.js` ends in the game layer with the office placed.
  It says the computer's mode itself (a stand-in `game.desktop.screenMode` and its own `desktop:screen` / `desktop:soak` events) and stands the player up with a stand-in `game.walker.posture`.
- The haunt hides during lane R's blackout, and the story's opening leaves the room in one: an eval that forgets `props.blackout(false)` sees no quad at all.

## Numbers (headless Chrome, 1280 x 800)
- Boot 536 to 705 ms. 61 to 63 fps in every part of the proof; 60 fps through each arrival played by the story.
- `haunt.update`: 0.002 to 0.034 ms on average. Worst single update: 0.6 to 0.9 ms with the pages, 0.7 to 1.4 ms with the grass and sheep, 0.3 ms or less at rest.
- The live view, on the frames that render it: 0.37 to 0.74 ms of CPU on average (worst 2.2 ms), 100 to 126 draw calls, about 250k to 270k triangles.
  GPU, whole-frame average with it against without: 3.74 against 2.98 ms, 5.32 against 4.99 ms, and 8.53 against 7.61 ms on a busier run, so about 0.7 to 1.8 ms on the frames that render it.
- Arrival 2 takes 8.01 s for `pages(8)`; the sheep's walk takes 10.4 s and stops 1.96 m from the chair.
- The proof eval's 21 checks all pass in the last full run (it now includes arrival 1 seen standing at the cooler, 14.2 m from the screen).
  That run was on a busier machine: the live view averaged 0.7 to 1.4 ms of CPU (worst 3.1 ms) and one `haunt.update` took 3 ms while the grass grew.
- Unit tests: 28 of mine (paint 9, room 15, shader 4) and the 9 memory map tests pass.

## The sketched cells of chapter 3 (a later job, in the island)
- `src/render/sketch.js` (new): every still-empty cell of `game.sketch.cells()` drawn as a quick pencil cube.
  Twelve edges, each drawn twice a little apart with a slight wobble, in `palette.ink` (chalk at night, and turned to chalk per cell where `light.darkAt` says the place is dark), with a wash on the front faces at a tenth opaque.
  One mesh, one draw call: 312 vertices a cell (6 faces, 72 pieces of stroke), strokes widened across the screen in the vertex shader (0.022 m, never under 1.5 px).
- The cube stands 0.012 inside its cell and every stroke wanders inward from its edge, so nothing fights the blocks beside it; depth-tested, no depth written, drawn before the island's other see-through things (`renderOrder -1`), so the highlight box, water and glass come after it.
- Draw-in 0.5 s a cell, staggered 0.06 s in list order when a set appears where there was none; a filled cell fades in 0.2 s; they all fade when `game.sketch` goes null. The line weight breathes (not under reduced motion).
- `renderer.effects.setHighlight` now also tells the sketch which cell is targeted (`sketch.mark`), and that cell is drawn firmer (wider strokes, no grain, a wash twice as strong). `effects.js` was not edited.
- The pure half (edge list, strokes, stagger, buffers, the step from one frame's set to the next) is tested in node: `tests/render-sketch.test.js`, 5 tests. three.js is handed to `createSketch(THREE, ...)` rather than imported, so the file loads there.
- Cost: `renderer.stats.sketch`. Nothing while `game.sketch` is null and nothing is fading. With 12 cells the update averaged 0.002 ms; a rebuild (only when the set changes) took up to 4.4 ms once, cold, on a CPU throttled by Low Power Mode.
- Proven in one short run (`tests/render-sketch.eval.js`, 12 cells, fps 31 under the Low Power cap): every outline by day and at night, from the yard, from 12.4 blocks, from inside looking up, after four were filled, and all gone when the story let go.
  Not proven in the page: the draw-in caught half way (the screenshot landed after it had finished) and the cell under the crosshair (the eval had frozen the cinema mid-dive, so lane P's targeting stood down).
  The eval is fixed for both (`sketch.hold(t)` holds the picture at a moment; it waits for the dive to end, and asks for the highlight directly if lane P gives none), but that fix has not been run.

## Useful for
Future work on anything that puts colour into the office (`officePaint.js`, `haunt.paint`), anything shown on a screen from the island (`renderer.islandView`), props drawn in the island's look that must move every frame (`PaintBatch`), walking something round the furniture (`findPath`), and the ending's hand-over from the office to the meadow.
