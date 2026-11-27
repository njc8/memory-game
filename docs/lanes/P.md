# Lane P - player: input, movement, interaction, the mitten

Port: 8104. Files you own: `src/player/input.js`, `src/player/controller.js`, `src/player/interaction.js`, `src/player/hand.js` (and `src/player/hand-*.js` helpers), `tests/player-*.test.js`.
Do not edit `src/player/physics.js` (shared, orchestrator-owned); use `moveBody`, `hitsWorld`, `makeBody` from it.
Contracts: `docs/ARCHITECTURE.md`, Lane P. Change shared state only through `game.authority`.
Reference: `prototypes/memory-walk.html` (input, movement feel, the mitten, hand bob and swing).

## Controls (the HUD lane prints these on screen; keep them exactly)

| Key | Action |
|---|---|
| W A S D | walk |
| Mouse | look |
| Space | jump; swim up in water |
| W W (double tap, keep holding W) | sprint; stops when W is released, when you crouch, or when you run into a wall |
| Shift (hold) | crouch: slow, never walk off an edge (like the genre's sneak), eye 0.15 lower |
| Left click (hold) | break the block / hit what you are looking at |
| Right click | place the held block; on a sign, write on it (Shift + right click places instead) |
| Middle click | pick the looked-at block into your hand, if remembered |
| 1-9, scroll wheel | choose a hotbar slot |
| Q | empty the selected slot (it stays remembered) |
| E | satchel (main.js handles E and Esc) |

## input.js

Pointer lock: `requestLock()` handles both the promise and non-promise forms of `requestPointerLock` and the error after an Esc cooldown. If pointer lock is unavailable or errors twice, switch to drag mode (drag to look, click without dragging is a left click, right button works as usual) and emit `input:lock {locked: true, drag: true}`; in drag mode Esc emits `input:lock {locked: false}`.
Track keys and buttons only while `input.enabled`; release everything on window blur and when disabled. `preventDefault` on Space, arrows and Tab while enabled. Edges (`pressed`, `clicked`) and deltas reset in `endFrame()`. Mouse sensitivity: `lookDelta` is raw pixels; the controller multiplies by `0.0022 * game.settings.sensitivity`.

## controller.js

Movement with `moveBody` and `config.player` speeds and gravity. Acceleration feel from the prototype (snappy on ground, floaty in air). Swimming: Space rises at 3.4 m/s in water, slower sinking. Crouch (Shift) sets `body.sneak`, which `moveBody` already uses to stop you walking off an edge. Sprint starts on a second W press within `config.player.sprintTapMs` (300 ms) and uses `config.player.sprint`. Never bind anything to Ctrl (Ctrl+W closes the browser tab). No fall damage, no flying.
Camera: eye height plus `body.eyeOffset` (smooth step-up), gentle view bob scaled by speed (off with `prefers-reduced-motion`), FOV kick +6 degrees while sprinting (eased), a quick roll/tilt on `player:damaged`.
Sounds: `game.audio.play('step', {block})` every stride (block id under the feet), `'land'` with `{speed}` when `body.landSpeed > 7` (reset it after reading), `'splash'` on entering water.
`placeCamera(dt)`: only position/rotate the camera from the player; on the title screen (`game.mode === 'title'`) drift the yaw slowly (prototype attract mode).

## interaction.js

- Hotbar: Digit1-9 and the wheel through `game.authority.selectSlot`. Q through `game.authority.setSlot(id, selected, null)`.
- Targeting each frame: first `game.entities.raycast(origin, dir, config.combat.reach)`, then `raycastVoxels(world, origin, dir, config.player.reach)` (`src/world/raycast.js`). Expose `interaction.target`: `null`, `{kind: 'entity', entity}` or `{kind: 'block', x, y, z, id, face, px, py, pz, needsTier}` where `needsTier` is the tool tier the block needs if the held tool cannot harvest it. Call `game.renderer.effects.setHighlight` for blocks.
- Breaking: hold left on a block, progress += dt / `breakInfo(block, tool).time` (`src/world/blocks.js`; tool from `game.items.toolOf(held)`), `effects.setBreaking({x, y, z, progress})`, `game.audio.play('hit', {block})` every 0.22 s, hand swings while mining. On completion: `game.authority.breakBlock(...)`, then `effects.popBlock(x, y, z, id, false)`, `effects.burst(x, y, z, id, 14)`, `game.audio.play('break', {block: id})`. Changing target resets progress; keep holding to start the next block after 0.15 s.
- Attacking: left click (not hold) on an entity: `game.authority.attackEntity(playerId, entity.id)`, swing, `'swing'` sound.
- Placing: right click with a block item held: `game.authority.placeBlock(id, px, py, pz, key)`; on success `effects.popBlock(px, py, pz, blockId, true)`, `effects.burst(..., 6)`, `game.audio.play('place', {block, y: py})`, swing. Holding right repeats every 0.22 s.
- Signs: right click on a sign (not crouching): `game.openOverlay('note')` then `game.notes.openEditor(x, y, z)`. Placing a sign opens the editor for it right away, like the genre does. Lanterns have no special interaction: they are just a light block.
- Middle click: pick block. If the block's item is remembered: select it if it is already in the hotbar, else put it in the selected slot with `game.authority.setSlot`.

## hand.js

Port the prototype mitten (knit texture, rounded parts, ink outlines from `makeOutlineMaterial()`, all materials wrapped with `displayOut`) into `game.renderer.handScene`, with lighting that follows the world: tint by `game.renderer.lightAt(player eye)` so the hand darkens in caves, and orient a hand light along `game.time.sunDirection()`.
Held item models, rebuilt on `inventory:selected` / `inventory:changed`:
blocks as a small cube with the block's top and side colours (lantern and torch as their little models), tools as small 3D models built from boxes (pickaxe, axe, shovel, sword: a wooden handle and a head in the tier colour - wood `#b88a58`, stone `#9d9e98`, iron `#dcdad4`, gold `#e8c24a`, diamond `#7fe3e6`), materials as simple shapes (coal lump, ingot, raw ore lump, stick, diamond, leather). An empty hand shows only the mitten.
Animation: walking bob, swing on break/place/attack (`hand.swing()`), dip and rise when the held item changes, idle breathing.

## Proof

Smoke eval scripts: walk, jump onto a block, crouch at an edge (does not fall), break a dirt block by holding (simulate with your own timing loop calling `interaction` through input state), place a block, pick block, switch items (screenshots of the hand with a block, a pickaxe and a sword). Unit tests where logic is pure (e.g. break-progress timing, targeting priorities).
