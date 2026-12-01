# Lane report: N, phase 4 (the hand: a squared-off arm)

## Task

Replace the rounded first-person mitten with a squared-off forearm and a blocky fist, in the game's own paper grain and ink outline.
It sits where the mitten sat, covers no more of the view, and everything the hand did keeps working: every held model and pose, the idle sway, the swing, mining and placing, the light of a held torch.

## Files touched

- `src/player/hand-models.js`
  - `buildMitten()` is gone; `buildArm()` returns `{ group, forearm }`: the fist and thumb (one mesh) and the forearm (its own group, hanging from the wrist inside the fist).
  - `bevelBoxArrays(w, h, d, bevel, tiles, at)` and `joinArrays(parts)`: a box with flat faces and a slight bevel as plain arrays (pure, node-tested), with a texture rectangle per face.
  - `ARM`: every measurement of the arm in one place (fist, thumb, wrist, forearm, lean, follow).
  - `bendForearm(out, rig, part)`: the forearm's turn at the wrist.
  - Held-item poses retuned for the fist; `SWORD_POSE` is new; tool handles are shorter at the hidden end.
  - The knit texture is deleted (only the mitten used it).
- `src/player/hand-blocktex.js`
  - `armSkinCanvas()`, `ARM_TILES`, `SKIN`: one 256 x 256 sheet of skin for the whole arm (plain face, fist top with the gaps between four fingers, back of the hand with knuckle curves, forearm).
- `src/player/hand.js`
  - Uses `buildArm()`; bends the wrist every frame; exports `REST_ROT` and `swingTurn(out, s, follow, isTool)` (the swing's numbers, unchanged, moved into one function so the test can use them).
  - A carried torch or lantern warms the hand's ambient light when it is dark.
  - `debug` gains `forearm` and a `clock` setter (smoke scripts only).
- `tests/hand-arm.test.js`: 11 node tests (the box, the sheet's tiles, the wrist).
- `tests/hand-proof.eval.js`: the proof shots, the measurements against the mitten, and a live check with a real mouse press.

## Key decisions

- **The forearm has a wrist.**
  A rigid arm (forearm locked to the fist) swings its elbow up at the camera in a chop, because the swing turns the hand about the fist: about 44,000 px covered mid-chop (estimated offline by projecting the boxes) against the mitten's measured 30,475.
  The forearm instead keeps pointing down at an elbow that is off screen and takes only `ARM.follow` (0.4) of the swing.
  The fist and whatever it holds move exactly as before; the swing itself is untouched.
- **The wrist bends, it never twists.**
  `bendForearm` moves only the forearm's long axis (a shortest-arc rotation), so the square end buried in the fist keeps its orientation and cannot swing a corner out through a face.
- **Bevelled boxes with leaning normals at the edges.**
  Each face is a 3 x 3 grid; the inner quad is flat (straight edges, flat faces), the outer ring folds over the edge with normals that lean out.
  The existing ink hull (pushed along normals) is therefore an even line all round, with no gaps at the corners.
- **One sheet, one material, four draw calls.**
  The fist and thumb are one merged mesh, the forearm another, each with its hull: 4 calls and 648 triangles (the mitten: 6 and 1,368).
- **The fist is smaller and lower than the mitten's palm** (top at y 0.0685, the mitten's at 0.085), so the square top corner is no higher on screen than the mitten's round top was.
- **Skin colour `#f1bc9b`,** a warm peach in the same family as the remote player's face (`#efd0b2`), a little deeper so it does not wash out to paper in daylight.
  Painted like the held blocks: a wash with blooms (some pinker), the entity atlas's grain specks, pigment pooled at face edges, pen strokes for the fingers.
  Nothing is taken from another game: no sleeve, no pixel pattern.
- **Grips.**
  Tools keep their pose; the handle comes out behind the knuckles.
  The sword is held higher and leans further away, so the guard rests on the fist (it used to hide inside the mitten) and the point is exactly as far from the crosshair as before (271 px).
  Blocks, lumps, the lantern, the torch, flowers and the sign come down onto the lower fist and sit behind the knuckles.
- **A carried light warms the arm in the dark.**
  The torch's point light only reaches faces turned towards the flame; the flat front of the fist got none and stayed indigo beside a lit flame.
  The extra warmth is scaled by night and cave darkness, so nothing changes by day.

## Dead ends

- A rigid arm (see above): too much of the view mid-chop, or a forearm cut short enough to show its end.
- A forearm that followed part of the swing angle by angle (Euler x, y, z each scaled): the difference includes a twist about the forearm's own axis, which swung the corners of its square end out through the fist's front face (by 0.006 units at full chop).
  The node test caught it before any render did.
- `roundedBox(w, h, d, r, 2)` as a "bevelled box": with two segments the faces pillow instead of staying flat.
- Raising the sword with its old lean would have put the point 34 px nearer the crosshair (worked out offline, never shipped); leaning it further away keeps the point where it was without hiding the guard.

## Gotchas

- `three` is a bare import that only the browser's import map resolves.
  `tests/hand-arm.test.js` maps it to `vendor/three.module.js` with `module.registerHooks` (node 22.15+) before importing `hand-models.js` and `hand.js`, and skips the geometry tests with a clear message on an older node.
- The proof eval steps the hand itself (`hand.update` is swapped for a no-op, the real one is called with chosen `dt`s).
  `update(0)` does not move the light smoothing, so it settles with two `update(1)` calls first, then sets `debug.clock = 0` and calls `update(0)`.
- Coverage is measured by rendering `handScene` alone into a probe target and counting opaque pixels; `gl.info.render` after that render is the hand's exact draw calls and triangles.
- Mid-swing a hairline, sometimes dashed, ink line shows across the forearm just under the fist.
  It is the fist's own outline seen nearly edge-on for a frame (checked by hiding each hull in turn), not z-fighting.
- Mid-chop one corner of the square fist is 4 px higher than the mitten's round top was at the same instant (596 against 600), while covering 13 % less.
  At rest it is lower (641 against 637).
- The wooden pickaxe's head overlaps hotbar slot 8 at the peak of a swing.
  The mitten did the same; the swing is unchanged.
- Held things are very dark at night without a torch (planks go almost black).
  That is the existing hand light, not new.

## Outside my files (for the orchestrator)

- The remote player model (`src/entities/models.js`, lane E1) still wears knitted mittens and a blue coat sleeve; the first-person arm is now bare skin.
- Comments that still say "mitten": `src/audio/sfx.js:194`, `src/player/interaction.js:217`, `tests/player-creative.test.js:205`, and `docs/ARCHITECTURE.md` lines 32 and 137.

## Useful for

- Anything in `src/player/hand*.js`: arm proportions (`ARM`), grips (the `pose` of each held model), hand lighting.
- Any other boxy model that wants an even ink hull: `bevelBoxArrays` + `joinArrays`.
- Remote players holding things, or a third-person arm: `buildArm()` and `buildHeld()` are reusable; the forearm rests at `ARM.lean` if nobody calls `bendForearm`.
- Any eval that needs repeatable hand poses or a pixel count of a scene: `tests/hand-proof.eval.js`.

## Proof (1280 x 800, real renderer, `?mode=host&relay=loopback`)

Smoke: boot 422 ms, 61 fps, no page errors (host world with the proof eval); story mode boot 619 ms, 61 fps, no page errors; 948 node tests pass.

| | mitten | arm |
|---|---|---|
| pixels covered, empty, at rest | 26,684 (2.61 %) | 23,445 (2.29 %) |
| most covered in an empty swing | 29,439 | 24,221 |
| most covered by the hand alone in a pickaxe swing | 30,475 | 26,365 |
| highest pixel at rest | y 637 | y 641 |
| nearest the crosshair at rest / in any swing | 376 px / 324 px | 406 px / 347 px |
| with a block / pickaxe / sword / torch | 39,128 / 34,273 / 30,670 / 29,755 | 35,988 / 31,147 / 28,608 / 26,594 |
| draw calls, triangles | 6, 1,368 | 4, 648 |
| `hand.update` per frame | 0.0004 ms | 0.0004 ms |
| textures | two 128 x 128 knit | one 256 x 256 skin |

Live, with the frame loop and a real left press: a bare fist breaks (4 swings), the pickaxe mines (3 swings, fist turns 0.81 rad, wrist bends 0.50 rad), a held block is placed (1 swing).

Screenshots: `/private/tmp/claude-501/gallery-N4/proof/` (`01` to `08` by day, `11` to `18` at night, `21` to `24` the contact sheets).
The mitten, shot by the same script before it went: `/private/tmp/claude-501/gallery-N4/mitten/`.
