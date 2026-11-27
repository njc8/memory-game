# Lane L - light

Port: 8102. Files you own: `src/world/light.js`, `tests/light.test.js` (and `src/world/light-*.js` helpers).
Contract: `createLight(world)` returning `{ sky, block, computeAll(), onBlockChanged(x, y, z, prevId, newId) -> chunkKeys[], getSky(x, y, z), getBlock(x, y, z) }` (see `docs/ARCHITECTURE.md`).
Pure JS: no three.js, no DOM. Read block properties from `BLOCKS[id]`: `lightBlock`, `lightFilter`, `emit`.

## Rules (classic voxel lighting, 0..15)

- Sky light: 15 enters from above the world. It travels straight down without loss through cells that are not `lightBlock` and have `lightFilter` 0; each `lightFilter` subtracts that amount. From there it spreads in all 6 directions losing 1 per step (plus `lightFilter` of the cell it enters). `lightBlock` cells hold 0.
- Block light: every cell with `emit > 0` is a source at that level (even if the block itself is not lightBlock, like the lantern); spreads the same way.
- Out of bounds: sky 15 above the world and outside it horizontally, 0 below y 0. Block light 0.

## Behaviour

- `computeAll()` once after generation. Budget: under 1.5 s in Chrome for 256 x 80 x 256 (5.2 M cells). Use flat typed-array queues (one Int32Array ring buffer of packed indices), no objects per cell, no recursion.
- `onBlockChanged` incremental relight with the standard removal-then-refill BFS for both channels, so placing a block over a lit spot darkens correctly and removing it relights. Budget: under 4 ms for a typical edit, worst case (opening a deep shaft to the sky) under 20 ms.
- Return the keys of every chunk (`world.chunkKey(cx, cz)`, chunks are 16 x 16 columns) where any light value changed, including neighbour chunks across borders. The renderer remeshes exactly those.
- The world also changes through `world.applyEdits` before `computeAll()`; nothing special needed for that.

## Tests (`tests/light.test.js`, node)

Build small worlds with `new World({sx: 32, sy: 32, sz: 32, chunk: 16, sea: 4})`:
open field gives sky 15 at the surface; a cell under a 3 x 3 roof is darker but not 0 at the edge; a sealed room is 0; a lantern is 15 at its cell and falls off by 1 per step; leaves (`lightFilter` 1) and water (2) attenuate; removing the roof restores 15; placing then removing a block returns the light to the same values as `computeAll()` from scratch (compare full arrays); returned chunk keys include the neighbour chunk when light crosses x = 16.
Also time `computeAll()` on a full-size generated world (use the stub generator from `src/core/stubs.js` if lane G has not landed) and print it.
