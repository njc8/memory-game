# Memory Game - architecture and contracts

Memory Game is a first-person block-building survival game that looks and feels like a memory.
The world is painted in watercolour where you are and where you have been, a pencil sketch farther out, and blank paper at the edges.
This document is the contract between the parallel build lanes.
If something here is ambiguous, ask the orchestrator; do not guess.

## Principles

- **Playing a memory.** Every system speaks the language of remembering: you *remember* an item when you first get it, the catalog tab is called *Remembered*, dying is *losing the thread* and you *wake up* by the cabin, night monsters are drawn like charcoal nightmares and dissolve at dawn. Keep the theme in the art and the words; mechanics stay those of the genre (no special lantern mechanics; a lantern is just a light, and players write on ordinary signs).
- **Plays like a survival block game, never runs out like creative.** Breaking and placing work like survival: hold to break, right-click to place, tools and tiers matter. But items never run out and never stack: each slot holds one kind of thing, forever. You get an item by harvesting it (or crafting it with one click), and from then on it lives in the *Remembered* tab.
- **Abundant and fast.** Ores, trees, animals and caves are plentiful near spawn so a player sees most of the game within a few minutes.
- **Original, not a copy.** The mechanics are the shared language of the block-building genre, but the look (watercolour, paper, ink), names, models, sounds and music are our own. Do not copy textures, music, item names or creatures that belong to any specific existing game.
- **Multiplayer-ready.** Shared state changes only through `game.authority` (see `src/core/authority.js` and `docs/MULTIPLAYER.md`). Never mutate the world, health, unlocks or inventory directly from input or UI code.
- **One broken lane never breaks the game.** `src/main.js` loads every lane module defensively and falls back to `src/core/stubs.js`.

## Tech

- Plain ES modules, no build step, served as static files (GitHub Pages ready). `index.html` maps `three` to `vendor/three.module.js` (three.js r159).
- Pure-logic modules (`world/*`, `items/items.js`, `items/memories.js`, `items/inventory.js`, `player/physics.js`, `core/time.js`) must not touch the DOM or WebGL so they can be unit-tested in node with `node --test 'tests/*.test.js'`.
- Text the player sees never uses the em dash. Use a plain hyphen or rewrite the sentence.
- UI rule: never put a coloured strip on one edge of a card or row. Carry colour with a dot, an icon, a fill or a glyph.

## Repository layout and ownership

| Path | Owner | What |
|---|---|---|
| `index.html`, `src/main.js`, `src/config.js`, `src/core/*`, `src/world/blocks.js`, `src/world/world.js`, `src/world/raycast.js`, `src/player/physics.js`, `src/render/shared.js`, `styles/base.css`, `tests/smoke.mjs`, `docs/*` | orchestrator | contracts, wiring, shared helpers |
| `src/world/gen.js`, `src/world/noise.js`, `tests/gen.test.js` | lane G | world generation |
| `src/world/light.js`, `tests/light.test.js` | lane L | sky and block light |
| `src/render/*` except `shared.js` | lane R | meshing, materials, sky, paper post pass, effects, memory map |
| `src/player/input.js`, `controller.js`, `interaction.js`, `hand.js` | lane P | input, movement, breaking/placing/attacking, first-person mitten |
| `src/items/*`, `src/ui/inventoryScreen.js`, `styles/inventory.css`, `tests/items.test.js` | lane I | items, unlocks ("memories"), inventory, icons, the two-tab inventory screen |
| `src/ui/hud.js`, `src/ui/menus.js`, `src/ui/notes.js`, `styles/hud.css` | lane U | HUD, controls panel, menus, words written on signs |
| `src/entities/*` | lane E | animals, night monsters, remote-player models, combat on entities, spawning |
| `src/audio/*` | lane A | all sound and music, synthesized in the browser |

Edit only files your lane owns.
If you need a change in a file you do not own (including `main.js`, `blocks.js`, `authority.js`), stop and ask the orchestrator with the exact change you need.
New files are fine inside your own directory or with your lane's prefix.

## Running and testing

- Serve: `python3 -m http.server <port> --bind 127.0.0.1` from the repo root, open `http://127.0.0.1:<port>/?debug`.
- `?debug` exposes `window.__game` and `game.debugPlay()` (enter play without pointer lock), and the N key skips time forward.
- Smoke test: `node tests/smoke.mjs --lane <X> --port <your port> --out <abs dir> [--eval <file>] [--size 1280x800]`. It serves the repo, boots headless Chrome, enters play, runs your eval script (the body of an async function receiving `game`, `sleep`, `shot`), saves screenshots and prints page errors. It takes and returns a heavy slot automatically (`~/.claude/scripts/heavy-slot.sh`); never run headless Chrome any other way.
- Unit tests: `node --test 'tests/*.test.js'` (pure modules only).
- A lane module that fails to load shows up in the smoke output as `[boot] lane X: ... using the stub`. Your lane is not done while that line names your lane.

## The game object

`main.js` builds one `game` object and passes it to every factory. Fields:

| Field | Type | Notes |
|---|---|---|
| `config` | `CONFIG` from `src/config.js` | tunables |
| `bus` | `Events` | see Events below |
| `seed` | number | world seed |
| `mode` | `'boot' \| 'title' \| 'play' \| 'paused' \| 'inventory' \| 'note' \| 'resuming' \| 'dead'` | read-only for lanes |
| `clock()` | () => seconds | time since boot, for cooldowns |
| `world` | `World` (`src/world/world.js`) | voxels, `spawn`, `notes`, listeners |
| `time` | from `src/core/time.js` | `t`, `day`, `phase()`, `isNight()`, `look()`, `sunDirection()`, `nightAmount()` |
| `light` | lane L | `getSky(x,y,z)`, `getBlock(x,y,z)` 0..15 |
| `items` | lane I `items` object | registry and tool stats |
| `iconFor(key)` | lane I | returns a canvas |
| `createInventory()` | lane I | inventory factory |
| `players` | `Map<id, Player>` | the local player now, remote players later |
| `localPlayer` | `Player` | |
| `authority` | `src/core/authority.js` | the only way to change shared state |
| `memories` | lane I | unlocks and crafting |
| `renderer` | lane R | scene, camera, effects |
| `audio` | lane A | `play(name, opts)` |
| `input`, `controller`, `interaction`, `hand` | lane P | |
| `entities` | lane E | |
| `hud`, `menus`, `notes` | lane U | |
| `inventoryScreen` | lane I | |
| `settings`, `setSetting(key, value)` | main.js | `{sensitivity, volume, sound}` persisted in localStorage; emits `settings:changed` |
| `start({fresh})`, `resume()`, `wake()`, `openInventory(tab)`, `openOverlay(name)`, `closeOverlay()`, `forgetWorld()` | main.js | mode transitions for UI buttons |

### Player

```js
{
  id, name,
  body,            // from makeBody(): pos (feet centre), vel, hw, h, onGround, inWater, headInWater, sneak, eyeOffset, landSpeed
  yaw, pitch,      // radians; camera.rotation.set(pitch, yaw, 0) with order 'YXZ'; forward = (-sin yaw, 0, -cos yaw)
  health, maxHealth, dead, lastHurt, lastAttack,
  unlocked,        // Set of item keys this player remembers
  inventory,       // from createInventory()
  sprinting, sneaking,
}
```

## Events (`game.bus`)

| Event | Payload | Emitted by |
|---|---|---|
| `block:broken` | `{x,y,z,id,by,harvest}` | authority |
| `block:placed` | `{x,y,z,id,by}` | authority |
| `item:unlocked` | `{id (player), key, source: 'block'\|'craft'\|'group'\|'mob'}` | memories |
| `memory:group` | `{id (player), group, name, keys: [...]}` | memories, when a whole group is remembered at once |
| `inventory:changed` | `{id}` | authority, memories |
| `inventory:selected` | `{id, slot}` | authority |
| `hint` | `{playerId, key, blockId?, text?}` | authority (e.g. `needs-tool`), others |
| `player:damaged` | `{id, amount, source}` | authority |
| `player:healed` | `{id, health}` | main.js |
| `player:died` / `player:respawned` | `{id, source?}` | authority |
| `entity:spawned` / `entity:removed` | `{id, type}` | entities |
| `entity:hurt` / `entity:died` | `{id, type, by, x, y, z}` | entities |
| `entity:sheared` | `{id, by, wool}` | entities, when a sheep is shorn |
| `note:changed` | `{x,y,z,text,by}` | authority |
| `time:phase` | `{phase, day}` | main.js |
| `input:lock` | `{locked, drag?}` | input |
| `mode` | `{mode, prev}` | main.js |
| `settings:changed` | `{key, value}` | main.js |

## Module contracts

Each lane exports exactly these names. Extra exports are fine.

### Lane G - `src/world/gen.js`

`generate(world, seed) -> { spawn: {x,y,z,yaw}, notes: [{x,y,z,text}] }`.
Fills `world` with `world.setRaw`, calls `world.recomputeTops()`, sets `world.spawn`. Deterministic for a seed. Under 2.5 s in the browser for 256 x 80 x 256.

### Lane L - `src/world/light.js`

`createLight(world) -> light` with
- `computeAll()` - full sky and block light (sky light 15 straight down from open sky, BFS spread with -1 per step, `lightFilter` extra loss, `lightBlock` stops it; block light BFS from `emit`).
- `onBlockChanged(x, y, z, prevId, newId) -> number[]` - incremental relight, returns the chunk keys (`world.chunkKey(cx, cz)`) whose light changed so they can be remeshed.
- `getSky(x,y,z)`, `getBlock(x,y,z)` - 0..15; out of bounds: sky 15 above the world, 0 below.
- `sky`, `block` - the `Uint8Array`s, indexed like `world.data`.

### Lane R - `src/render/renderer.js`

`createRenderer(game, canvas) -> renderer` with
- `scene`, `camera` (PerspectiveCamera, rotation order 'YXZ'), `handScene`, `handCamera` (lane P adds the mitten to `handScene`).
- `resize()`, `update(dt)` (mesh queue, memory painting, time-of-day palette, sky), `render(dt)` (world into the multisampled target, hand on top, paper post pass to the screen).
- `onBlockChanged(x, y, z, lightChunkKeys)` - queue remeshing.
- `effects.burst(x, y, z, blockId, count)` - paint chips flying off a block.
- `effects.setBreaking(target | null)` - `target = {x,y,z,progress 0..1}`: ink cracks spreading over the block being broken.
- `effects.popBlock(x, y, z, blockId, grow)` - the squash-and-stretch pop on place (`grow` true) or shrink on break.
- `effects.setHighlight(target | null)` - `{x,y,z}`: ink outline around the targeted block.
- `memory.stamp(x, z, radius, value, permanent)`, `memory.toBytes() -> Uint8Array`, `memory.fromBytes(bytes)` - the painted-where-you-have-been map (256 x 256).
- `project(vec3) -> {x, y, visible}` - world point to CSS pixels (name tags, notes).
- `lightAt(x, y, z) -> 0..1` - combined brightness at a point, for tinting entity materials.
- Writes `palette` in `src/render/shared.js` every frame and the CSS variables `--paper`, `--ink`, `--paper-rgb`, `--ink-rgb` on `document.documentElement` when they change.

### Lane P - `src/player/*`

- `input.js`: `createInput(game, canvas) -> input` with `keys` (code -> bool), `buttons` `{left, right, middle}`, `pressed(code)` and `clicked(button)` (edges this frame), `wheel` (steps this frame), `lookDelta {x, y}` (pixels this frame), `locked`, `enabled` (main.js sets it), `requestLock()`, `releaseLock()`, `endFrame()`. Emits `input:lock`. Falls back to drag-to-look when pointer lock is unavailable, emitting `input:lock {locked: true, drag: true}`.
- `controller.js`: `createController(game) -> { update(dt), placeCamera(dt) }`. `update` runs movement and places the camera; `placeCamera` only places the camera (used in menus; on the title screen it drifts the view slowly).
- `interaction.js`: `createInteraction(game) -> { update(dt), target }`. Hotbar selection, raycast (entities first, then blocks), hold-to-break with `breakInfo`, place, attack, pick-block, writing on signs. Calls only `game.authority.*` to change state.
- `hand.js`: `createHand(game) -> { update(dt), setHeld(itemKey), swing() }`.

### Lane I - `src/items/*`, `src/ui/inventoryScreen.js`

- `items.js` exports `items` with `ITEMS` (array of item defs), `get(key)`, `blockOf(key) -> blockId|null`, `itemOfBlock(blockId) -> key|null`, `toolOf(key) -> {type, tier, speed}|null`, `damageOf(key) -> number`.
- `memories.js` exports `createMemories(game)` with `collect(player, keys, info)`, `craft(player, key) -> bool`, `canCraft(player, key)`, `state(player, key) -> 'unlocked'|'craftable'|'locked'`, `hintFor(key) -> string`, `needsFor(key) -> string[]`.
- `inventory.js` exports `createInventory()` with `slots` (36: 0..8 hotbar, 9..35 satchel), `selected`, `get`, `set`, `has`, `add(key) -> slot|-1`, `remove(i)`, `held()`, `toJSON()`, `fromJSON(o)`.
- `icons.js` exports `iconFor(key) -> HTMLCanvasElement` (cached, 64 x 64, clone it with `cloneNode` + draw if you need several).
- `inventoryScreen.js` exports `createInventoryScreen(game)` with `open(tab)`, `close()`, `isOpen`, `toggle()`.

### Lane U - `src/ui/*`

- `hud.js`: `createHud(game) -> { update(dt), toast(text, iconKey?) }`.
- `menus.js`: `createMenus(game) -> { showTitle({canContinue}), showPause(), showDeath(), showResume(), hideAll() }`.
- `notes.js`: `createNotes(game) -> { update(dt), openEditor(x, y, z), close(), isOpen }`.

### Lane E - `src/entities/entities.js`

`createEntities(game) -> entities` with `update(dt)`, `list` (array of live entities), `raycast(origin, dir, maxDist) -> {entity, dist}|null`, `damage(entityId, amount, {by, dir}) -> bool`, `occupies(x, y, z) -> bool`, `spawn(type, x, y, z) -> entity`.

### Lane A - `src/audio/audio.js`

`createAudio(game) -> { unlock(), play(name, opts), update(dt), setEnabled(bool), setVolume(0..1) }`. Sound names are listed in `docs/lanes/A.md`; unknown names are ignored silently.

## Colour pipeline

Read the header of `src/render/shared.js`. Every material that draws into the scene must either be a lane R chunk material or be wrapped with `displayOut(material, lit)`. Ink outlines come from `makeOutlineMaterial()`.

## Language

Use these words in anything the player reads.

| Concept | Say |
|---|---|
| New world | Start a new memory |
| Continue | Return to the memory |
| Inventory | Satchel |
| Creative catalog | Remembered |
| Unlock | You remember ... |
| Locked item | Not remembered yet |
| Death | You lost the thread |
| Respawn | Wake up |
| Sign text | what someone wrote on a sign |
