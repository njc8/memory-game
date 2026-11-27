# Lane report: E (entities: animals, night monsters, remote-player models, combat, spawning)

Task: `createEntities(game)` with the contract (`update`, `list`, `raycast`, `damage`, `occupies`, `spawn`), sheep shearing that remembers wool, cow leather, pig and chicken, sleepwalkers (zombie) and archers (skeleton) with arrows that exist only at night and dissolve at dawn, the remote-player model, the spawner, all drawn in the watercolour-and-ink style.

## Files touched
- `src/entities/types.js` - the creature table (hp, body size, speeds, turn rate, calls, scrap colours, cow `loot: ['leather']`), sheep colours, spawn weights. Pure data.
- `src/entities/ai.js` - pure decisions: `probeGround` (wall / drop over 3 / water deeper than 1), `steer` with detour angles, `think` per kind (animal idle/wander/graze/flee, zombie chase and strike, skeleton keep 6-12 and shoot with line of sight), `aimArrow` (ballistic with error), `rayBox`. Returns actions; never touches the authority.
- `src/entities/spawner.js` - pure spawn rules (`animalSpotY`, `monsterSpotY`, `outOfView`, `hostileCapFor`, `chooseWeighted`, `ringPoint`) and `createSpawner(game, entities)` with `prefill` (meadow sheep plus herds at boot) and `update` (herds, night monsters, despawn).
- `src/entities/models.js` - box models per type, facing -Z, feet at y = 0, numbered parts for the shader (see the header).
- `src/entities/view.js` - three.js: canvas atlas, model geometry, the instanced body / outline / depth materials, blob shadows, name tags, `animate` (walk cycle, head look, graze/peck/root, wings, arms, fleece), `sync`.
- `src/entities/particles.js` - one Points call: paper scraps (deaths), fleece tufts (shearing), ink dust (dawn, arrow hits).
- `src/entities/entities.js` - the manager: lifecycle, physics and steering, knockback, separation, shearing, deaths, arrows, the dawn dissolve, light tint, idle calls, cost stats (`entities.stats.ms`).
- `tests/entities-ai.test.js`, `tests/entities-spawner.test.js` - 18 node tests on a hand-built `World`.

## Key decisions
- One InstancedMesh per type for the body and one for the ink hull, with per-instance attributes (`iTint`, `iAnim`, `iMisc`, `iDye`, `iArm`), and legs / head / arms / wings / fleece rotated in the vertex shader around per-type pivots (uniform `uPivot[9]`). 40 creatures cost about 9-16 draw calls, not about 500. `entity.mesh` stays `null`; the presentation state is plain numbers on `entity.look`.
- Bodies are `MeshBasicMaterial` with my own directional shade plus `displayOut(mat, true)`, tinted by `renderer.lightAt` (the stub renderer's constant is detected via `renderer.isStub` and replaced with the light grid and `time.nightAmount`). Not Lambert: lane R's scene lights already change with the hour, and Lambert plus `lightAt` would darken twice.
- Outlines start from `makeOutlineMaterial()` (so they follow the palette ink) and chain my `onBeforeCompile` on top. Hull thickness is constant in metres: every outline vertex carries its box-corner sign (`aOff`) and moves `uThick` along it, instead of scaling the hull. Monsters mix toward charcoal (`uCharcoal`), because the palette ink turns to pale chalk at night, exactly when they exist. Animals mix toward chalk when their own light is low, matching lane R's chalk caves.
- Night grade: lane R raises tone-mapping exposure at night (1.25 against 1.0), so tinting by `lightAt` alone left animals almost day-bright. `NIGHT_GRADE` in entities.js multiplies the tint by `palette.night`; monsters get a much lighter grade so they stay pale nightmares.
- The first hit from a player on an unshorn sheep shears it and does NOT damage it (returns true, no `entity:hurt`, a short startle, emits an extra `entity:sheared`). The fleece is part 8, scaled to 0.66 when shorn so it hides inside the pink skin box; it regrows over a few seconds after 90 s.
- Damage on a `player`-type entity forwards to `authority.damagePlayer(entity.playerId, ...)` when that id is a real player, otherwise it is only a flash and knockback (a model). That is the PvP hook: keep-inventory stays in the authority.
- Arrows are entities (`type: 'arrow'`, skipped by `raycast` and `occupies`) that collide with blocks (`raycastVoxels`, solid test) and players only, not with other creatures. Aim error is 0.05 + 0.005 x distance radians, so roughly half the shots miss at 10 blocks (gentle).
- AI freezes beyond 64 blocks from every player, but the dawn dissolve and the light tint run regardless, so no nightmare survives into daylight out at 64-80 blocks.
- Sun shadows: bodies set `castShadow` with a `customDepthMaterial` running the same vertex injection (and the dissolve discard), so swinging legs and grazing heads shadow correctly. A soft procedural blob shadow stays underneath, stronger at night when the sun shadow is off.

## Dead ends
- A blob shadow using `map: CanvasTexture` (a radial gradient) on a transparent Basic material drew nothing in lane R's pipeline, while the same mesh drew fine opaque or transparent without the map, and the canvas pixel read back alpha 242. I did not find the cause; the falloff is now computed in the shader from `uv` and needs no texture.
- Marking the player dead (`p.dead = true`) to stop monsters charging the camera for screenshots makes lane P tilt the death camera. Remove the player from `game.players` instead (the entity AI and spawner read that map), and put it back afterwards.
- Judging looks on the stub renderer is useless: it renders straight to the screen, so `displayOut` encodes sRGB a second time and everything washes out. Wait for lane R.

## Gotchas / non-obvious constraints
- Canvas textures upload with `flipY`, so the canvas's top row of atlas tiles is the upper half in v. Getting this wrong swapped grain with hatching and fleece with knit (animals came out charcoal-hatched).
- All entity body materials share one program (`customProgramCacheKey`); per-type uniforms still work because three calls `onBeforeCompile` per material and keeps the uniforms per material. Do not put type-specific `#define`s in the body shader without changing the cache key.
- InstancedMesh frustum culling uses a bounding sphere that does not follow the instances; `frustumCulled = false` on every entity mesh.
- Growing a batch (`alloc`) mid-frame copies the instance data already written that frame.
- `python3 -m http.server` occasionally resets a connection during a smoke boot, and a lane then falls back to its stub for that run only (seen once each for lanes G and E). Re-run before chasing it.
- In this session's later smoke runs headless Chrome sat at about 30.7 fps with 0 entities and with 40 alike (earlier runs were 58-61): an environment cap, not entity cost.

## Numbers
- `entities.update` with 40 creatures: 0.25-0.43 ms mean, under 0.9 ms worst frame (`entities.stats.ms`, `.last`).
- 40 creatures add 9 draw calls (4 types x body + hull, plus shadows) and no measurable GPU time beyond the timer's noise (9-12 ms either way at 1280 x 800).
- Soak at 15x time over a full cycle: first night capped at 5 monsters, the second climbing toward 10, 0 monsters by day, animals held at the cap of 24 (25 with herd overshoot), nearest monster spawn 25 blocks from the cabin.

## Useful for
- Multiplayer: entities are plain data; a snapshot is `{id, type, x: body.pos.x, y, z, yaw, health, state}` (plus `wool`, `shorn` for sheep, `name`, `scarf`, `playerId` for players). Remote players need no AI: set `body.pos` and `yaw`, and the walk cycle comes from the measured movement (`animate` reads position deltas).
- A new creature: add it to `TYPES`, `MODELS`, `CAPACITY`, `STRIDE` and `SWING` (view.js), and the spawn weights.
- Future work touching `src/entities/*`, entity combat in the authority, or anything drawn with instanced box models and ink hulls.
