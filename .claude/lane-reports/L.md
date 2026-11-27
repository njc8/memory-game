# Lane report: L (light)

Task: sky light and block light for Lantern Hour (`createLight(world)`), full compute plus incremental relight on every edit.

## Files touched
- `src/world/light.js` - the whole lane: `createLight(world)` returning `{ sky, block, stats, computeAll, onBlockChanged, getSky, getBlock }`.
- `tests/light.test.js` - 15 tests: the brief's static cases, incremental cases, a 500-edit fuzz against a full recompute with exact chunk-key checks, and a full-size timing run (uses lane G `generate()` when it loads, else its own cave terrain).

## Key decisions
- One fixed point for both channels.
  Each cell has a source (sky: its straight-down column value; block: `emit`), and `light = max(source, max over neighbours of light(n) - cost)`.
  `cost = 1 + lightFilter`, `lightBlock` = opaque (255).
  The sky column uses `down = lightFilter` (no -1), so light under a whole-world leaf canopy is 14 all the way down and a pool reads 13, 11, 9, 7.
  Having a source independent of neighbour values is what makes the incremental repair exact.
- Sky sources live in a private `skySrc` Uint8Array (5.2 MB), updated per edited column, so the removal wave can ask "is this cell lit only by its own source?" in O(1).
- Outside the world horizontally is treated as air under open sky (as `world.get` reports it): cells on the four side faces get a source of `15 - cost`.
  A cave cut by the world edge is lit from outside; `getSky` returning 15 beside the world is consistent with the field.
- `computeAll` uses a bucket queue (one growable Int32Array stack per level 15..2).
  Every step loses at least 1, so a cell is final when its level is popped; no cell expands twice.
  Seeding only scans each column up to its neighbours' highest blocking/filtering cell.
- `onBlockChanged`: cells whose support may have shrunk drop to their own source and a removal wave follows every strictly darker neighbour; the wave's lit border, raised sources and (if the cell got clearer) its neighbours refill through the same bucket queue.
  Edits that change neither cost nor emit (air to tall grass, glass, stone to dirt) return `[]` immediately.
- Returned chunk keys are net changes only: every write records the cell's old (sky, block) once; at the end only cells whose final value differs count.
  Each changed cell reports its chunk plus the chunk one cell across any border it sits on, diagonals included (the mesher samples a 1-cell apron for face and vertex light).
- Opaque emitters are supported (an emitter keeps its emit even when it is `lightBlock`); the registry has none since moonstone became diamond, so the test registers one at id 250.

## Timings
- Node, lane G world 256 x 80 x 256: `computeAll` 88 to 143 ms; typical edits median 0.005 ms, max 0.2 ms; deep shaft open 0.5 ms, close 1.1 to 1.4 ms.
- Chrome (smoke, lane G world): `computeAll` 80 ms at boot, 53 to 60 ms warm; 720 surface edits median 0 ms, p95 0.2 ms, max 1 ms (timer is clamped to 0.1 ms); tunnel mining max 0.1 ms; shaft open 0.1 ms.
- Stress (node): opening a 1 x 1 hole into a 100 x 70 x 100 cavern relights 29,892 cells in 1.5 to 2 ms warm (5.8 ms cold); a lantern placed or removed in open air 0.25 to 0.9 ms.
- Memory: `sky`, `block`, `skySrc`, `mark` = 4 x 5.2 MB.

## Dead ends
- None costly. Moonstone (the only opaque emitter) was renamed to diamond without `emit` mid-lane, which broke the first test run; the tests now use a test-only block.

## Gotchas / non-obvious constraints
- `onBlockChanged` reads `world.data` (already holding `newId`) and needs the true `prevId` to rebuild the old column; `world.set` listeners pass both.
- Removal entries pack `(index << 4) | level`, so worlds must stay under 2^27 cells (createLight throws otherwise).
- `node --test tests/` fails under Node 26 ("Cannot find module .../tests"); `node --test 'tests/*.test.js'` works.
- `stats` (`computeAllMs`, `lastEditMs`, `lastEditCells`, `maxEditMs`, `edits`) is an extra field, handy for debug overlays and smoke scripts.

## Useful for
- Future work touching: `src/world/light.js`, the mesher's light sampling (read `sky`/`block` directly by `world.index`), any new block with `lightFilter` or `emit`, save loading (call `computeAll()` after `applyEdits`).
