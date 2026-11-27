# Lane R - rendering

Port: 8103. Files you own: everything in `src/render/` except `shared.js`, plus `tests/render-*.test.js`.
Contract: `createRenderer(game, canvas)` in `src/render/renderer.js` (see `docs/ARCHITECTURE.md`, Lane R).
The approved look is `prototypes/memory-walk.html`: read all of it and port it. Your job is to turn that single-file demo into a chunked, lit renderer for a 256 x 80 x 256 world without losing any of the look.

## Modules (suggested split; keep `renderer.js` as the entry point)

- `mesher.js` - pure function, no three.js objects: `meshChunk(world, light, cx, cz) -> { solid, water, glass }`, each a set of typed arrays (position, normal, color, accent, vxao, uvf, edges, kind, sky, blk, emit, index). Unit-test it in node (`tests/render-mesher.test.js`): face culling, AO values, edge flags, light sampling.
- `materials.js` - the memory material (port `MEM_PARS` / `MEM_MAIN` / the pattern library from the prototype) with solid, water and glass variants. Import `GLSL_TONE`, `GLSL_NOISE`, `palette`, `displayOut` from `./shared.js` (do not redefine them).
- `chunks.js` - chunk meshes: build queue ordered by distance to the camera, a time budget per frame (about 6 ms), view distance `config.render.viewChunks` chunks, dispose on rebuild and when far.
- `sky.js`, `post.js` - the watercolour sky dome and the paper post pass from the prototype.
- `memoryMap.js` - the painted-where-you-have-been texture, now 256 x 256 (world size), with the prototype's grow/fade rules around the local player (`game.localPlayer.body.pos`), `stamp`, `toBytes`, `fromBytes`. Stamp permanently around every block placed (`block:placed`, radius 2.6) and around `world.notes` lanterns at boot (radius 4.5, 0.7).
- `effects.js` - `burst`, `setBreaking`, `popBlock`, `setHighlight` (contract).
- `renderer.js` - scene, cameras, lights, shadows, palette, the frame pipeline.

## What must carry over from the prototype

Paint near you and where you have been, pencil sketch farther out, blank paper at the edges; ink edge lines only on silhouettes and creases; hand-drawn surface patterns per block kind; watercolour shadows (cool, mid-value, never black); pigment blotches and granulation; the wash edge darkening; hatching in sketch shadows; the sky wash with paper clouds, sun disc and night stars; the post pass (wobble, pigment pooling, paper grain, edges of vision fading to paper); night as indigo paper with chalk lines; the time-of-day palette (`KEYS` in the prototype) driven by `game.time.look()` with the sun or moon direction from `game.time.sunDirection()`.
Write `palette` (in `shared.js`) every frame and call `syncOutlineMaterials()`; update the CSS variables `--paper`, `--ink`, `--paper-rgb`, `--ink-rgb` only when they change.

## New in this lane

- **Light.** The mesher samples `game.light.getSky/getBlock` from the cells in front of each face, smoothed per vertex like AO (average the 4 cells around the vertex), into `sky` and `blk` attributes (0..1). In the shader: scale the sun and sky (direct and indirect diffuse) by a curve of `sky`, add warm block light `diffuse * blockColour * pow(blk, 1.5)`, and keep a floor so a pitch-dark cave reads as deep indigo wash with chalk lines, not pure black. Caves must feel dark and torch-lit; outdoors must look like the prototype.
- **Accent colour.** A per-vertex `accent` (from `BLOCKS[id].accent`) used by the ORE, BRICKS, WOOL, METAL, BOOKS, HAY, PUMPKIN, FURNACE, CHEST, COBBLE patterns.
- **Every pattern** in `PATTERN` (`src/world/blocks.js`) implemented; the comment next to each id describes it. Keep them subtle in paint and readable in sketch, and anti-aliased with `fwidth` like the prototype.
- **Transparent passes.** `glass` cubes (pale tint, frame and glints, faces culled against other glass) and `water` (top surface, plus sides where water meets air).
- **Models built by the mesher.** `cross` (flowers: stem and petals like the prototype; tall grass: blades), `torch` (stick and a small flame with `emit`), `lantern` (the prototype's lantern body and caps, body emissive), `sign` (block id 54: a thin post with a plank board on top, planks pattern, ink outline; the board does not need to face the player, align it with the x axis). Emissive vertices glow (`emit` attribute) and also get a soft additive glow sprite at night (prototype `glow` points) for lanterns and torches within 40 blocks.
- **Effects.** Cracks: ink crack lines that grow with `progress` over the block being broken (a slightly enlarged box with a crack shader). Burst: paint chips in the block's colours, like the prototype's dust. Pop: the prototype's squash-and-stretch grow on place and shrink on break (a temporary mesh using the memory material, then the chunk remesh). Highlight: an ink outline box (LineSegments wrapped with `displayOut(..., false)`).
- **Shadows** from the sun or moon following the player (snap the shadow camera to a grid to avoid shimmer); disable the shadow when the sun is under the horizon edge to avoid streaks.
- `lightAt(x, y, z)`: 0..1 brightness from the light grid and the time of day, for entity and hand tinting.

## Budget

60 fps at 1280 x 800 on an M4 MacBook Air with view distance 7 (the paper fade hides the edge). Pixel ratio capped at `config.render.pixelRatioMax`. Meshing a chunk under 8 ms. Initial load: mesh the chunks around the player first so the title screen shows a painted view within 1 s of boot; the rest stream in.

## Proof

Smoke eval script with screenshots: spawn by day, golden hour, night (`game.time.t = 0.75`), inside a cave with a torch placed (`game.authority.placeBlock`, after unlocking with `game.localPlayer.unlocked.add('torch')`), breaking a block mid-way (call `effects.setBreaking`), and 40 blocks up looking down after walking around (the painted trail). Report fps from the smoke output.
