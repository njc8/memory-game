# Lane report: phase5-perf

Task: make the game run more smoothly (Nolan: "pretty bad frame rates") without changing anything on screen.

## Files touched
- `src/render/materials.js` - the memory material's last stage (MEM_MAIN) works out the watercolour only where its weight is not 0, the ink lines only near an inked edge, the hatching only in shade; the sun's soft shadow is not read while it has faded to nothing. `MEM_NEED(c)` switches every skip off for proofs.
- `src/render/msaa.js` (new) - the frame's 4x target in a framebuffer of the renderer's own, resolved once a frame, colour only.
- `src/render/renderer.js` - uses msaa.js; the island view's resolve drops depth; the post pass is sized through `post.setSize`.
- `src/render/post.js` - the paper grain and the edge-of-vision weight drawn once per size into an RG32F target and fetched per pixel (inline fallback without EXT_color_buffer_float).
- `tests/perf.eval.js` (new) - the frame profile of every mode (story scenes, `mode=parkour`, `mode=host&relay=loopback`), DPR 1 and 2.
- `tests/perf-look.eval.js` (new) - before/after proof in one page: pixel diff of the same frozen frame, screenshots, interleaved GPU throughput. `look=shader|resolve|post|all`.
- `tests/perf-shader.test.js` (new) - derivatives stay outside MEM_MAIN's branches; the MEM_NEED switch stays.

## Where the time went (baseline)
CPU is not the problem.
The main thread (rAF callbacks plus style, layout and paint) was 1.3 to 3 ms a frame in the office and 2 to 5 ms on the island on a quiet Mac, with one-frame spikes of 7 to 13 ms (column meshing under its 6 ms budget, a story UI frame, a first-use shader compile at an arrival).
The GPU is.
Measured offscreen with the GPU flat out, at the Retina ratio (1280 x 800 CSS at pixel ratio 1.25 = 1600 x 1000, the user's DPR 2 under `config.render.pixelRatioMax`), before any change:
- the island pass 9 to 15 ms, of which the memory material's MEM_MAIN stage was about 70% (9 ms pass, 2.6 ms without it); the office pass 6.4 ms, 1.75 ms without MEM_MAIN;
- the hand pass about 4 ms for a tiny mitten: three.js resolved the 4x target after the island, then the hand reloaded it, then three resolved it again, depth included both times;
- the post pass 1.9 to 2.5 ms, half of it the paper grain (constant per pixel);
- the shadow map about 1 ms, the sky about 1 ms.
On the quiet 60 fps run at DPR 2 the fight went to 45.7 fps (GPU timer 39 ms median) and walking in the office to 43 fps (60 ms): that is the user's complaint.

## The changes (each its own commit, each proven bit-identical)
Proof: `tests/perf-look.eval.js`, the game frozen (every update handed dt 0), the same frame drawn with the change off and on in one page, the canvas read back; maxDiff is the largest channel difference over every pixel (a sheep's fleece, which speckles on its own clock, is masked: the `masked` count).
Speed: the work the change touches, offscreen, rounds interleaved in the same page, 1600 x 1000, on battery in Low Power Mode.

| Commit | maxDiff | Speed, before -> after ms |
|---|---|---|
| Watercolour and pencil only where they show (6f3a518) | 0 in office, day, far, night, cave, parkour tree and summit, multiplayer | scene pass: office 8.96 -> 7.31, far 9.57 -> 6.75, parkour tree 22.8 -> 19.7, multiplayer 21.2 -> 19.1 |
| One colour-only resolve a frame (0b2efaf) | 0 in office, office peeling over the island, day, far, night, cave | whole frame: night 21.8 -> 15.8, cave 24.5 -> 18.9, peeling office 20.3 -> 13.6, office 3.42 -> 3.40 |
| Ink only near an inked edge, hatching only in shade (39bcfa4) | 0 in the five story scenes | scene pass vs everything worked out: office 6.24 -> 4.54, cave 8.98 -> 4.72 |
| Paper grain once per size (71550d5) | 0 in the five story scenes | post pass: 1.04 -> 0.62 (office) to 1.82 -> 0.81 (far) |
| Soft shadow skipped while faded out (bf68482) | 0 at dusk | scene pass with every shader skip at dusk 6.71 -> 5.27 (only around sunset and sunrise: the moon casts shadows too) |

## Before and after, all changes at once
The fair comparison on this Mac: `look=all`, the frame drawn the old way (full shader, paper inline, three's two resolves with depth) and the new way, interleaved in one page.
Whole frame offscreen (world, hand or office, resolve, post; shadow map held), median of 7 rounds, maxDiff 0 in every scene:

| Scene | DPR 1 (1280 x 800) before -> after ms | DPR 2 (1600 x 1000) before -> after ms |
|---|---|---|
| Office at the desk (stage 3) | 3.07 -> 2.16 (-30%) | 3.65 -> 2.80 (-23%) |
| Island by day | 4.85 -> 3.93 (-19%) | 9.18 -> 5.22 (-43%) |
| Island, looking far | 3.59 -> 2.78 (-23%) | 8.00 -> 5.87 (-27%) |
| Dusk | 4.91 -> 3.70 (-25%) | |
| Night | 5.47 -> 4.28 (-22%) | 9.18 -> 5.63 (-39%) |
| Cave | 6.07 -> 4.37 (-28%) | 9.76 -> 5.70 (-42%) |
| Parkour, the big tree | | 7.51 -> 5.12 (-32%) |
| Parkour, the summit | | 7.47 -> 5.62 (-25%) |
| Multiplayer world | | 8.53 -> 5.35 (-37%) |

Real frames, `tests/perf.eval.js`, original render files then the new ones back to back (1280 x 800, Low Power Mode capped both at 30 fps, so both hold every frame; medians / p95 / worst):

| Scene | DPR | Interval before | Main thread before | Interval after | Main thread after | Top CPU costs after (mean ms) |
|---|---|---|---|---|---|---|
| Desk, stage 0 | 1 | 33.3 / 33.4 / 33.4 | 1.9 / 2.6 / 2.8 | 33.3 / 33.4 / 33.5 | 1.3 / 2.0 / 2.6 | render:office 0.38, chunks 0.08 |
| Desk, stage 0 | 2 | 33.3 / 33.4 / 33.4 | 2.0 / 2.2 / 2.6 | 33.3 / 33.4 / 33.5 | 1.2 / 1.5 / 1.7 | render:office 0.35, chunks 0.07 |
| Desk, stage 3 | 1 | 33.3 / 33.4 / 33.4 | 2.3 / 2.7 / 3.1 | 33.3 / 33.4 / 33.4 | 1.5 / 2.0 / 2.8 | render:office 0.52, office 0.21 |
| Desk, stage 3 | 2 | 33.3 / 33.4 / 33.4 | 1.2 / 2.1 / 3.7 | 33.3 / 33.4 / 33.4 | 1.5 / 1.7 / 4.8 | render:office 0.48, office 0.21 |
| Walking, stage 3 | 1 | 33.3 / 33.4 / 33.4 | 1.4 / 2.2 / 2.8 | 33.3 / 33.4 / 33.5 | 1.7 / 2.1 / 2.7 | render:office 0.56, office 0.21 |
| Walking, stage 3 | 2 | 33.3 / 33.4 / 33.5 | 2.1 / 3.2 / 4.6 | 33.3 / 33.4 / 33.5 | 2.1 / 2.6 / 3.0 | render:office 0.61, office 0.24 |
| Arrival, live island | 1 | 33.3 / 33.4 / 33.4 | 2.6 / 4.1 / 10.7 | 33.3 / 33.4 / 33.5 | 2.7 / 5.4 / 10.0 | render:view 0.46, render:office 0.44 |
| Arrival, live island | 2 | 33.3 / 33.4 / 66.7 | 2.9 / 5.2 / 22.3 | 33.3 / 33.4 / 33.4 | 4.1 / 6.0 / 15.1 | render:view 0.66, render:office 0.54 |
| Meadow walk, day | 1 | 33.3 / 33.4 / 33.5 | 4.2 / 6.0 / 12.9 | 33.3 / 33.4 / 33.5 | 4.3 / 5.7 / 11.9 | render:island 2.0, shadow 0.58 |
| Meadow walk, day | 2 | 33.3 / 33.4 / 33.4 | 4.9 / 5.8 / 10.1 | 33.3 / 33.4 / 33.4 | 4.4 / 5.6 / 11.3 | render:island 2.06, shadow 0.58 |
| Chapter 4 fight | 1 | 33.3 / 33.4 / 33.4 | 4.6 / 6.1 / 7.8 | 33.3 / 33.4 / 33.5 | 4.4 / 6.8 / 9.1 | render:island 2.28, entities 0.73 |
| Chapter 4 fight | 2 | 33.3 / 33.4 / 33.5 | 3.5 / 6.4 / 7.2 | 33.3 / 33.4 / 33.4 | 6.5 / 8.2 / 9.5 | render:island 2.41, entities 0.73 |
| Parkour tree | 1 | 33.3 / 33.4 / 33.4 | 3.0 / 4.7 / 5.2 | 33.3 / 33.4 / 33.5 | 3.8 / 5.7 / 9.3 | render:island 2.26, shadow 0.59 |
| Parkour tree | 2 | 33.3 / 33.4 / 33.4 | 2.8 / 4.5 / 4.9 | 33.3 / 33.4 / 33.5 | 2.4 / 4.2 / 4.7 | render:island 1.47, shadow 0.35 |
| Parkour summit, fireworks | 1 | 33.3 / 33.4 / 33.5 | 3.6 / 4.7 / 13.1 | 33.3 / 33.4 / 33.5 | 3.5 / 4.6 / 9.8 | render:island 1.68, parkour 0.48 |
| Parkour summit, fireworks | 2 | 33.3 / 33.4 / 33.4 | 3.5 / 4.2 / 4.5 | 33.3 / 33.4 / 33.4 | 3.6 / 4.5 / 4.9 | render:island 1.73, shadow 0.48 |
| Multiplayer | 1 | 33.3 / 33.4 / 33.4 | 1.2 / 1.8 / 5.6 | 33.3 / 33.4 / 33.4 | 3.4 / 5.0 / 7.4 | render:island 1.56, shadow 0.44 |
| Multiplayer | 2 | 33.3 / 33.4 / 33.4 | 1.3 / 1.8 / 7.8 | 33.3 / 33.4 / 33.5 | 3.4 / 5.8 / 11.1 | render:island 1.62, shadow 0.48 |

The main-thread columns swing with the Mac's load, not the code: in the multiplayer pair every CPU label, untouched code included (entities 0.12 -> 0.32), was 2.7 times higher in the second run, with the same draw calls and triangles.

## Key decisions
- Skip only what is multiplied by exactly 0, decided from values the shader already has, so every pixel is the full sum's; derivatives before any branch (`tests/perf-shader.test.js`). No precision changes, no texture-baked noise: those would move pixels.
- Own the multisampled framebuffer (msaa.js) rather than trick three: a handle render target pointed at it with `setRenderTargetFramebuffer` is never set up by three, so three never resolves it and has nothing to dispose on resize. Same formats as three's (RGBA8, DEPTH_COMPONENT24, min(4, MAX_SAMPLES)).
- The island view (office screens) keeps three's resolve (it needs mipmaps); `properties.get(viewRT).__ignoreDepthValues = true` drops its depth resolve.
- Prove in one page, never across runs: the frozen frame drawn both ways and read back, and speed in interleaved rounds.

## Dead ends
- EXT_disjoint_timer_query per render pass: on ANGLE Metal the numbers are nonsense (skipping the post pass made the office pass read 101 ms). Whole-frame queries are sane but read the time at the clock the GPU chose: vsync-capped, Apple's GPU clocks down until the frame just fits, so the original code read lower GPU ms than the faster one. Kept in the profile as `gpu`, never used to compare.
- `gl.finish()` does not wait for the GPU in Chrome (0.1 ms for everything). `readPixels` from a target the GPU has not touched does not wait either (ANGLE waits only on a resource in use). Read back from the target the timed work wrote last.
- Saturating the real frame by calling render k times per animation frame: the interval comes in whole vsyncs, about 1 ms resolution. `perf.eval.js`'s `sat` now times 16 frames offscreen after half a second of warm-up.
- Comparing separate page runs: another lane's headless Chrome on the GPU (three heavy slots) swung one office run by 3x (7.9 vs 2.7 ms for the same code). Only in-page interleaved A/B is trustworthy here.
- Skipping the shadow map redraw when nothing moved: creatures (`view.js` castShadow) and effects cast shadows and the sun moves every frame. Not done.

## Gotchas / non-obvious constraints
- The memory material is shared by the island, the office (its own uniforms), effects' pops and the haunt's painted props: any skip must hold for both looks (the office has uColour.x 0, uMemLit 1, no directional light).
- Water's ripples are its paint (pigK = L) and glass's lines feed its alpha: both always draw their lines.
- The moon casts shadows: uShadowK is 0 only around sunset and sunrise.
- A sheep's fleece speckles on a clock of its own, so a frozen frame is not perfectly still; `perf-look.eval.js` masks pixels that change between two frames of the same side.
- `perf.eval.js` emulates DPR 2 with `renderer.setPixelRatio(min(2, pixelRatioMax))` (1.25): the smoke harness has no device scale factor option, and only the renderer reads the ratio for GPU work.

## Further wins found, not made
- The live island view renders every other frame while `live` is on even when no screen showing it is in view (standing, facing away): skippable when hidden, but its 30 Hz phase would move by a frame. Needs `haunt.js` to say which meshes show it; worth about 1 to 2 ms every other frame then.
- Specular light is still worked out where only the pencil shows (unused there): would need three's lights chunk rewritten; about 0.7 ms of the island pass at most, less in practice (the office has no directional light).
- A static shadow map for the columns plus a per-frame one for creatures: about 1 ms of GPU and 0.5 ms of CPU a frame by day, but a custom shadow pipeline; the look must be proven equal.
- JS heap growth 4 to 12 MB/s in the meadow and the fight (minor GCs, worst-frame spikes): not from the render files (they reuse their temporaries); it comes from story, UI and entity AI code owned by other lanes.
- One-frame compile hitches at an arrival (render:office 8 to 25 ms worst, 2 programs linked; the profile's `compiles`): precompile the arrival's materials before it starts; the arrivals live in `src/story/` and `haunt.js`.
- `config.render.pixelRatioMax` stays 1.25 (config.js is not this lane's, and 1.0 would be visibly softer).

## Numbers to reuse
- Commands: `node tests/smoke.mjs --lane perf5 --port 8152 --out <dir> --eval tests/perf.eval.js [--query 'mode=parkour' | 'mode=host&relay=loopback' | 'perf=desk0,fight&perfSec=3&perfDpr=1,2']`; proofs `--eval tests/perf-look.eval.js --query 'look=all&ratio=1.25'`.
- Unit tests: 1027 pass (gen-flat, light and parkour-course timing tests fail only under heavy load and pass alone).

## Useful for
- future work touching: `src/render/materials.js` (keep skips exact, run `look=shader`), the frame pipeline in `renderer.js` / `msaa.js` / `post.js` (run `look=resolve`, `look=post`, `look=all`), any performance question (run `perf.eval.js`, compare only in-page).
