# Lane E - entities: animals, night monsters, remote-player models, combat

Port: 8107. Files you own: everything in `src/entities/`, plus `tests/entities-*.test.js`.
Contract: `createEntities(game)` in `src/entities/entities.js` (see `docs/ARCHITECTURE.md`, Lane E).
Use `makeBody` / `moveBody` / `hitsWorld` from `src/player/physics.js` and `raycastVoxels` from `src/world/raycast.js` (shared; do not edit them).
Every material must go through `displayOut` and outlines through `makeOutlineMaterial()` (`src/render/shared.js`). Add meshes to `game.renderer.scene`.
Players are hurt only through `game.authority.damagePlayer(playerId, amount, {type, dir})`. Remember items for a player only through `game.memories.collect(player, keys, {source: 'mob'})`.

## Entity model

`{ id, type, body, yaw, health, maxHealth, state, target, mesh, hurtTime, ... }` with numeric string ids (`'e17'`). Keep the per-entity state plain data (multiplayer will send `{id, type, x, y, z, yaw, health, state}` snapshots later). `entities.list` is the live array.
`raycast(origin, dir, maxDist)`: ray against entity AABBs (body size), nearest hit `{entity, dist}`.
`damage(id, amount, {by, dir})`: subtract health, knockback `config.combat.knockback` along `dir` plus a small hop, red-ink hurt flash for 0.3 s, emit `entity:hurt` / `entity:died`, sounds. Return true if it hit.
`occupies(x, y, z)`: true if any living entity's body overlaps that cell (the authority refuses to place a block there).

## Creatures

Designs are our own: chunky, gentle, drawn in the game's watercolour-and-ink style, not copies of any other game's mobs.

| Type | HP | Behaviour |
|---|---|---|
| sheep | 8 | wanders, grazes, flees when hurt. The first hit from a player "shears" it: `collect(attacker, ['wool_white'])` (or its colour's wool for a coloured sheep: about 1 in 6 sheep is red, yellow, blue, pink or charcoal and gives that wool *and* white), the fleece shrinks for 90 s. A shorn sheep takes damage normally. |
| pig | 10 | wanders, roots, flees when hurt |
| cow | 10 | wanders slowly, flees when hurt. When a player defeats a cow it leaves leather: `collect(attacker, ['leather'])`. |
| chicken | 4 | pecks, flutters (falls slowly), flees |
| zombie | 14 | night only. Shambles at 2.6 m/s toward the nearest player within 20 blocks (line of sight not required), hits for 2 every 1.2 s within 1.2 blocks. Otherwise wanders. |
| skeleton | 12 | night only. Keeps 6-12 blocks from its target, shoots an arrow every 2.2 s when it has line of sight (`raycastVoxels`), aim with some error. Arrows are projectile entities with gravity, 2 damage, vanish on hitting a block or after 5 s. |
| player | 20 | model only for now (remote players in multiplayer): a simple painted figure with a knitted scarf and a floating name tag; not spawned in single player. |

Movement: steer toward a goal, jump when blocked by a 1-block step (`body.stepUp` handles most), avoid walking into water deeper than 1 and off drops higher than 3 (probe ahead with `hitsWorld`). No pathfinding beyond that.
Deaths: animals and monsters vanish in a puff of paper scraps (only cows give anything, leather) (`game.renderer.effects.burst` with a fitting block colour, or your own particles) and a soft sound. Nothing drops.

## Night monsters are nightmares

Zombies and skeletons are drawn like charcoal sketches: pale paper bodies with heavy ink outlines and scribbled hatching (a small canvas texture), hollow dark eyes, slightly jittery outline (re-scale the outline mesh a little every few frames). They exist only while `game.time.isNight()`. When night ends they stop, tremble and dissolve into ink dust over 2-4 s (fade out with a dissolve noise or shrinking), no damage involved.

## Spawning (`spawner.js`)

- Animals: keep up to `config.mobs.passiveCap` within 48 blocks of a player, spawned in herds of 2-4 on grass with sky light >= 10, out of the player's view when possible. Sheep are the most common, then pigs, cows, chickens. A few sheep are always placed in the spawn meadow at boot.
- Monsters: at night, keep up to `config.mobs.hostileCap`, spawned 18-40 blocks from a player on a solid block with 2 air above, block light <= 6, never within 12 blocks of `world.spawn` (the cabin is safe), never in water. Fewer in the first night (half the cap).
- Despawn anything farther than `config.mobs.despawnDistance` from every player.

## Visuals

Box models with a few parts (body, head, legs), walk cycle (leg swing scaled by speed), head turning toward the player when near, idle animations (sheep grazing, chicken pecking). Passive animals are painted in soft colours with ink outlines; tint every entity by `game.renderer.lightAt(x, y, z)` so they darken in caves and at night. Hurt flash tints toward `#c4574a`.

## Sounds

`game.audio.play('mob:<type>', {x, y, z})` occasionally while idle (sheep every 8-20 s etc.), `'mob:hurt'` and `'mob:die'` with position, `'arrow'` when a skeleton shoots, `'arrow-hit'` on impact, `'attack-hit'` when a zombie lands a hit.

## Budget

Up to 40 entities in under 2 ms per frame. Freeze AI for entities more than 64 blocks from every player.

## Proof

Smoke eval: spawn each type near the player (`entities.spawn`), screenshots by day (animals) and night (monsters, `game.time.t = 0.75`), hit a sheep (`game.authority.attackEntity`) and show `wool_white` remembered, let a zombie reach the player and show health dropping, dawn dissolve (`game.time.t = 0.97`). Unit tests for pure pieces (AI decisions, spawn rules) where practical.
