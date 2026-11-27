# Lane report: game-v1 / lane R (rendering)

Task: port prototypes/memory-walk.html to a chunked, lit renderer for the 256 x 80 x 256 world (createRenderer contract).

## Files touched
- src/render/mesher.js - pure chunk mesher (node-tested): padded copy of the column plus a one-cell border, cube faces with AO, ink edge bits and smoothed sky/block light, water and glass passes, models (flowers, grass blades, torch, lantern, sign), meshBlock for pops, hidden cells.
- src/render/patterns.js - GLSL for all 31 PATTERN ids; returns (ink, accent coverage, sketch-only pencil). Ids 1..13 are the prototype's kinds unchanged.
- src/render/materials.js - the memory material (prototype MEM_PARS / MEM_MAIN) on MeshStandardMaterial: solid, water, glass variants; light stage, darkness rule, shadow fade; geometryFromMesh.
- src/render/chunks.js - chunk meshes: nearest-and-facing-first queue under a frame budget, urgent rebuilds for edits and relit columns, disposal when far, light lists for glows.
- src/render/sky.js, post.js, palette.js - prototype sky dome, paper post pass, KEYS palette sampled at game.time.look().
- src/render/memoryMap.js - pure painted-where-you-have-been map (node-tested); the renderer wraps its bytes in a texture.
- src/render/effects.js - paint chips, crack shader, pops, highlight. glow.js - additive glow points for lanterns and torches.
- src/render/renderer.js - entry: scene, cameras, lights, texel-snapped shadows, palette and CSS vars, frame pipeline, lightAt, project, setPixelRatio, stats (debug GPU timer).
- tests/render-mesher.test.js, tests/render-memory.test.js, tests/render-shots.eval.js (smoke proof script).

## Key decisions
- Every vertex attribute is 4-byte aligned (Float32 x3 position, Int8 x4 normal, Uint8 x4 for colour, accent, face, light): Metal needs aligned strides, ANGLE would otherwise convert each buffer at upload. 32 bytes per vertex. CPU arrays are dropped after upload (onUpload) and bounds are set from the column extents.
- Colours are stored as sRGB bytes and converted to linear in the vertex shader (precision in dark colours); per-block variation is the prototype's 0.94..1.06 applied as k^(1/2.2).
- Faces are emitted top-down so the surface comes first in the index buffer; early depth then rejects caves under it.
- Block light follows the prototype's lantern point lights (about 6 / (d + 1)^2 with d read back from the light level), full strength wherever the sky does not reach, only a warm tint under open daylight (uLamp). A linear-ish curve made night far too bright.
- Darkness: a spot away from sky and lamps paints as indigo wash with chalk ink (vLit). The paper itself turns indigo only when the camera is away from the sky (uCamDark, sky light only, so holding a torch does not change it). Seen from daylight, a far cave or a water edge next to a dark cell stays a hatched sketch on paper (the orchestrator's navy blot).
- Shadows fade with the sun height through a getShadow macro wrapper (uShadowK) instead of toggling castShadow (toggling recompiles every program); the sun intensity fades to 0 at the horizon clamp, so the sun-to-moon flip at sunset is invisible. Shadow camera snapped to whole texels in the light's frame.
- Sky drawn after the opaque world (renderOrder 1000, depth-tested) so its noise only runs where it shows.
- The first view's target (spawn + 8 blocks along spawn.yaw, the cabin) is stamped permanently on a fresh world, porting the prototype's hut stamp without importing lane G constants. Notes are stamped at boot and on note:changed with text; block:placed stamps 2.6.
- Pops: the placed cell is meshed as empty (chunks.hide) until the grow ends, so the pop never fights the full-size block.

## Dead ends
- Luminance-based "in shade" test greyed torch pools (orange light has low luminance): now max(lightF, blockLight * 1.5).
- Camera darkness from total light made torch-lit caves look foggy cream: must be sky light only.
- GPU timings while another lane's Chrome runs are noise (a no-shadow run read 3x slower than base). Take low percentiles of the raw per-frame value (stats.gpuLast) and alternate configs.

## Gotchas / non-obvious constraints
- macOS Low Power Mode (battery) caps headless Chrome at 30 fps; at 19% battery every frame was 33.5 ms with 3.4 ms of main-thread work and 10 ms of GPU. Check `pmset -g` before reading fps.
- python http.server sometimes resets a connection during boot: a lane module then falls back to its stub (lane G once), rerun before believing it.
- The seed is random each boot (no save in headless), so cave and lake locations change between runs; the eval searches for them.
- EXT_disjoint_timer_query_webgl2 is available in headless Chrome on this Mac; renderer.stats.gpuMs only in ?debug.
- The hand scene gets no lights from lane R; lane P owns the hand light (per its brief).
- The timing-test change (min of 3 runs, bound 20 ms) went in with commit da9ade9 (sign) because both were in the same test file; history is not amended in the shared worktree.

## Numbers
- Mesher: median 1 to 2 ms per real lane G column (about 7000 solid vertices), worst under 8 ms.
- Boot: createRenderer 65 ms (21 columns meshed), first frame 190 ms (shader compile), boot to title about 1.0 s.
- Per frame: update 0.2 to 0.5 ms, render submission 2.4 ms CPU, GPU 8 to 10 ms at 1280 x 800 (pixel ratio 1 and 1.25 within noise), 100 to 120 draw calls, 0.25 to 0.4 M triangles; 61 to 62 fps on mains power.

## Useful for
- future work touching: src/render/* (shader stages are named COLOR_STAGE / LIGHT_STAGE / MEM_MAIN in materials.js), lighting look in caves and at night, adding block render types (mesher model()), the proof script tests/render-shots.eval.js.
