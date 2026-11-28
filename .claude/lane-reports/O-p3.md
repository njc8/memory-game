# Lane report: phase3 / lane O (the office)

Task: `createOffice(game)` and `renderer.setLayer` per docs/PHASE3.md lane O.
That means the grey office as a tiny voxel world in the island's hand-drawn style, the props of the five interruptions, the paper peel at the ending, and (orchestrator addition) `placeMeadowDesk()` with `office.meadowDesk`.

## Files touched
- `src/render/renderer.js` (layer support only):
  - `setLayer('office' | 'game')` and `layer`;
  - `officeScene` with a second set of memory-material uniforms (`officeMaterials`, `officeUniforms`, `OFFICE_LOOK`);
  - `setReveal(v)` draws the island under the office during the peel, and `prepareReveal(on)` builds island columns behind the closed office ahead of it;
  - `materials` (the island's), used for the meadow desk;
  - the page's `--paper` / `--ink` follow the office palette while in it.
- `src/office/props.js` (pure, node-tested):
  - layout (`ROOM`, `WINDOW`, `SEAT`, `SCREEN`, `SPOTS`, `DESK_CELL`), `buildOfficeWorld()` (12 x 8 x 12 World) and `officeLight()` (block-light flood fill, lane L's rule);
  - `createBuilder()`, props in the mesher's vertex layout: box (tiled faces), beam, disc, ring, frustum, quad;
  - every prop, `splitShell` / `pickQuads` / `subdivide` / `tessellate` / `concatMeshes`;
  - the peel (`PANELS`, `peelVertex`, `floorThreshold`, `floorSink`), `STAGES` / `STAGE_MOVES`, `placement(spot)`, `FURNITURE_BOXES`.
- `src/office/officeWorld.js`: `createOffice(game)`.
  - The `Slot` mesh class keeps its CPU arrays, so the peel bends them and light changes swap bytes.
  - Stages, tweens, the lamp flicker, leaves, the light bars (additive ShaderMaterial), halos, the peel, and the island cells hidden inside the room.
  - `placeMeadowDesk()` and `hitMeadowDesk()`.
- `tests/office-props.test.js`: 9 tests (room, light, builder, props in bounds, shell panels, subdivide / tessellate, peel, floor sink, placement, stages, layout).
- `tests/office-stages.eval.js`: the proof eval, which uses main.js's office or makes one, sets the layer itself, poses the camera and times the animating peel.

## Key decisions
- **Placement.** The office lives in island coordinates from boot, standing on `places.meadowDesk`: the desk on that cell (W: "the cell it stands in"), the chair on the cell behind it.
  - So the peel just reveals the real meadow, and after the ending the furniture stays put. Every field other lanes read (`seat`, `monitor`, `blinds`, `spots`, `meadowDesk`) is island space, valid in both layers.
  - The yaw snaps to a quarter turn and the desk cell's centre maps to a column centre, so the room's blocks sit on the island's grid. Patterns hash per block (`cell = floor(vWorld - n / 2)`), so an off-grid room would show seams inside faces. W later moved to quarter yaws itself.
- **The office look reuses the island's shader.**
  - A second `createMemoryUniforms` set runs on the same programs. Uniforms are per material in three r159 (`materialProperties.uniforms` comes from each material's own `onBeforeCompile`).
  - Office values: colour level 0 (`uColour.x = 0`), a 1 x 1 blank memory map, grey paper / graphite / charcoal / chalk, `uCamDark = 1`, and `uBlockLight` x 6.
  - Lights: a HemisphereLight in `officeScene`, and no sun.
- **Colour in the grey office = emissive vertices.**
  - The only way a surface paints at colour level 0 is `paint = max(near, memory map, emit)`, so the flower, leaves, drips, glowing slats, backdrop, screen and bulb carry `emit`.
  - The sky byte picks how hard they glow: sky 1 gives `uEmitI` (0.25, soft, plus the office hemi light); sky 0 gives 2.4x (backdrop, bulb).
  - Solid ink marks (clock hands, ticks, calendar crosses) are painted near-black, because the sketch only draws outlines.
- **Props come from my own builder, not the mesher.** The mesher only has cube, cross, torch, lantern and sign shapes, and a pencil cup or lamp needs sub-block detail.
  - The builder writes the identical vertex layout, so props get ink edges, patterns, hatching and the light grid like blocks.
  - Long faces are tiled (0.5 m), because line width and hatch spacing are fractions of a face.
- **The shell.**
  - Meshed by `meshChunk` on the office World, then cut per quad (front cell inside the room or the window hole) into six panels.
  - `subdivide(2)` draws a room seen at 1.5 m at half-block scale (finer lines and hatching).
  - `tessellate(4)` is for bending only: uv and ink bits carry across, so the drawing is unchanged.
- **The light** is my own flood fill, not lane L's `createLight`: the room needs a lamp (11), a monitor (6) and a window (7) at custom levels with no emitting block in the cell.
  - Light states (lamp x window) are cached; a flicker only swaps light bytes.
- **Stage semantics follow how lane S calls them.**
  - S calls `setStage(ch - 1)` at each chapter start and drives the interruptions through `props.*` with its own tweens.
  - So `setStage(n)` is the resting room (one step forward plays it, any jump snaps). Stage 5 keeps stage 4's room, because S calls `setStage(5)` before it tweens `props.peel`.
  - `props.lamp(on)` switches at once, because S flickers it itself; `{flicker: s}` is available.
  - `peel(1)`, or a story found done (a save from after the ending), places the meadow desk.
- **The peel curls inward**, so the scroll shows the blank cream back of the paper: island paper, BackSide `MeshBasicMaterial` on the same geometry.
  - The front wall stops 0.92 m up with `rmax` 0.13, so its scroll never touches the desk, lamp or monitor; the part behind the desk sinks.
  - The floor sinks under the meadow from the walls inward. Island cells inside the room are hidden (`renderer.chunks.hide`) from `setStage(5)` until the floor goes there.
- **Night dims the blinds.** While the lamp is out the blinds' shown glow eases to 40% ("only the monitor glows"); S's `blindsGlow` value is untouched.

## Dead ends
- **Outward rolls:** hidden behind the unpeeled part of the wall; all you saw was a hard diagonal edge sinking.
- **Plain 1 m shell faces:** hatching at 25 cm and 3 cm lines looked like wood grain at room distance.
- **WOOL carpet:** giant zigzags. The floor is `sand` (fine stipple) now.
- **Island-strength block light:** with `uBlockLight` at island strength the 6 / (d + 1)^2 falloff put every office face "in shade", so the whole room was hatched.
- **Bending the subdivided panels directly:** 0.5 m chords around a 0.3 m scroll gave a polygon with gaps (the strip light poked out). Fixed with uv-continuous `tessellate`.
- **Warming at the first reveal:** `chunks.warm` at the first reveal rebuilt every column, already built or not (57 ms frame), and hiding cells right before it dirtied them.
  - Now `setStage(5)` hides the cells and prebuilds a few columns per frame (`prepareReveal`), and the reveal warms only if a near column is missing.

## Gotchas / non-obvious constraints
- three r159 `compile()` walks `traverseVisible`: hidden props are not precompiled. `createOffice` unhides everything for one `compileAsync`.
- A Color `scene.background` clears the target even with `autoClear` off (`forceClear` in WebGLBackground), so the office's background is nulled for the reveal's second pass.
- Background Color into a render target is treated as linear: `officeClear` is set with the sRGB numbers as `LinearSRGBColorSpace`.
- `peelVertex(F, tau, p, n, outP, outN, inset)`: inset is the 7th argument.
- `monitor.corners` run bottom-left first; lane D builds its own from centre / w / h / normal.

## Numbers (1280 x 800, mains power)
- Office layer: 63 fps, 12 to 17 draw calls, about 19k triangles.
- `office.update`: median 0.1 to 0.2 ms, p95 0.4 ms. An animating peel: median 1.7 ms, p95 2.7 ms, 60 fps. Reveal and meadow: 61 to 63 fps.
- `npm test`: 394 / 394 at the time of the last full run. Story smoke boots with no page errors. Host smoke with `--relay`: no page errors, 61 fps.
- Lane C's `e2e-story2.eval.js`: every check PASS, through the peel, standing up in the meadow and the meadow desk's computer.

## Seams for the orchestrator
- **Lane C, `cinema.js` meadowChair:** `chairEye(places.meadowDesk)` puts the eye on the desk's cell corner, so after standing up you face the monitor's back from inside the desk (e2e frame `story2-62-meadow`).
  - Use `game.office.seat` (island space, the same pose in both layers), or `meadowDesk` minus 1 m forward at the cell centre.
- **Lane C, `interaction.js` DESK_BOX:** it centres on `spot.x / spot.z` (the cell corner). `game.office.meadowDesk` is the box centre with `box: {width, depth, height, ahead}` in `rayDesk`'s shape; `office.hitMeadowDesk(o, d)` gives `{distance, part}`.
- **No collision:** the meadow desk is a mesh, so you walk through it, and nothing can break it.

## Useful for
- future work touching: `src/office/*` (except desktop / cinema), the office look (`OFFICE_LOOK` in `renderer.js`), anything that needs props drawn like blocks (`createBuilder`), deforming meshes drawn with the memory material (`Slot`, `tessellate`), the ending's peel and meadow desk.
