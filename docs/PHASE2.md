# Phase 2: Story mode and Multiplayer

Read `docs/ARCHITECTURE.md` (contracts, colour pipeline, language) and `docs/lanes/README.md` (git and testing rules; they still apply) first.
Story design: `docs/STORY.md` (approved; placeholder list items are the ones we build).
Multiplayer design: `docs/MULTIPLAYER.md`.
Shared worktree for this phase: `.claude/worktrees/phase2` (branch `phase2`). Six lanes work in it at once; edit only the files your lane owns below.
If something is ambiguous, stop and ask the orchestrator. Do not guess.

## What the player sees

The title card offers two buttons:

- **Story** (single player): the island, the desk prologue, the two lists from `docs/STORY.md`, the normal survival rules.
- **Multiplayer**: then **Host a world** or **Join a world** (room code + name). A flat world where everything is already remembered, breaking is near-instant, double-tap Space flies, PvP is on, no night monsters (animals yes, day and night yes), keep-inventory.

Mode is chosen by URL so each mode boots cleanly (no world swapping mid-session):
`?mode=story` (default), `?mode=host`, `?mode=join&room=ABCD&name=Sam`, optional `&relay=wss://...` (default: same origin `/relay`). Title buttons navigate to these URLs.

## Lanes and files

| Lane | Owns | Builds |
|---|---|---|
| S story engine | `src/story/*`, `tests/story-*.test.js` | the list items, triggers, work-list rules, time freeze, colour level, save state |
| J story and menu UI | `src/ui/menus.js`, `src/ui/notes.js`, new `src/ui/story-*.js`, `styles/story.css` (+ link it in `index.html`) | title mode picker and join form, the work-list panel, the crayon notebook with doodles, ticks, strike-through, ending card, sheep naming editor, floating entity names, room code in pause |
| V1 worlds | `src/world/gen*.js`, `src/world/blocks.js` (append only), `tests/gen*.test.js` | the story prologue in the cabin, the flat multiplayer world |
| V2 look and creatures | `src/render/*` (not `shared.js`), `src/entities/*`, `tests/render-*`, `tests/entities-*` | `renderer.setColorLevel`, entity naming, puppet mode, snapshots, remote players |
| M1 networking | `src/net/*`, `relay/*`, `src/core/authority.js`, `src/core/save.js`, `package.json`, `tests/net-*` | the relay server, transport, host and client, authority proxy, `nameEntity` |
| M2 modes and boot | `src/main.js`, `src/config.js`, `src/player/controller.js`, `src/player/interaction.js`, `tests/player-*`, `tests/e2e*.js` | URL modes, wiring every new module, creative rules, flying, entity right-click |

## Contracts (exact names)

### Story engine (S): `src/story/story.js`

`createStory(game) -> story` with `update(dt)`, `state`, `toJSON()`, `fromJSON(o)`.
`state = { phase: 'prologue'|'outside'|'balanced'|'done', items: {id: {done, at}}, ticks, inbox, colour }`.
Item ids, in display order: `punch_tree bad_house name_sheep sunset first_night dig_down tower high_dive get_lost diamonds mountain_top pretty_thing` (`mountain_top`: stand on natural ground at y 64 or higher; it replaces "play with someone", which is multiplayer-only).
Triggers as in `docs/STORY.md`. Use `world.top` captured at boot as "the surface" for `dig_down`, and `world.edits` to know a block was placed by a player.
Events: `story:tick {id, ticks}`, `story:phase {phase}`, `story:inbox {count}`.
Rules: prologue time is frozen (`game.time.speed = 0`, `t = 0.33`) and `colour = 0`; leaving the cabin starts time and the `outside` phase; each tick raises colour by 1/12 and calls `game.renderer.setColorLevel(colour)`; the inbox refills (+1 every 40 s outside, +2 per paper broken in the prologue) until 8 ticks, then `balanced`: papers at the desk count down 4 each; at 0 emit `story:phase done`. Permanently stamp the memory map around the coloured flower by the door at boot (`game.renderer.memory.stamp`).

### Story UI (J)

`src/ui/story-ui.js`: `createStoryUi(game) -> { update(dt) }` listens to `story:*` and reads `game.story.state`.
`menus.js` keeps its contract and adds the mode picker and join form; in a hosted game the pause card shows the room code from `game.net.room`.
`notes.js` adds `openNameEditor(entityId)` (opened with `game.openOverlay('name')`, saves with `game.authority.nameEntity(playerId, entityId, name)`) and floats every named entity's name above it.
Doodles are drawn by code (canvas or inline SVG) in a crayon style: no image files.

### Worlds (V1)

`generate(world, seed, { mode: 'story'|'flat' })`.
Story: the cabin becomes the prologue: a desk (use `crafting_table` or a plank table) with a stack of `paper` blocks on it, the spawn at the desk facing it, the door open toward the meadow, one red flower right outside the door; return `{ spawn, notes: [], desk: {x,y,z}, cabin: {x0,z0,x1,z1}, flower: {x,y,z} }`.
Flat: grass at y 30 over dirt and stone and `deep_stone`, a scatter of trees, flowers and a pond, spawn in the middle.
Append block `55 paper` (`Paper Stack`, white, cube, hardness 0.2, no tool, `drops: []`, category furniture).

### Look and creatures (V2)

`renderer.setColorLevel(v)` (0..1): at 0 even your surroundings are pencil sketch (memory-map stamps still paint); at 1 the normal look. Ease changes over 2 s.
Entities: `interact(entityId, playerId)` (sheep: `game.openOverlay('name')` then `game.notes.openNameEditor(entityId)`), `setName(id, name)` (emit `entity:named {id, type, name, by}`), `e.name`, `e.puppet` (no AI, no despawn), `snapshot() -> [{id, type, x, y, z, yaw, health, state, name}]`, `applySnapshot(list)` (create, update with interpolation, remove), `upsertPlayer(id, {name, x, y, z, yaw, pitch, held, health})`, `removePlayer(id)`.

### Networking (M1)

`src/net/net.js`: `createNet(game, { role: 'host'|'client', room, name, relay }) -> net` with `room`, `role`, `players`, `status`, `update(dt)`, `ready` (a Promise that resolves when a client has the world).
`relay/server.js` (Node, `ws` package): serves the repo's static files and a WebSocket at `/relay` on one port (`npm run serve`, default 8080); rooms by code; forwards messages between the host and clients; no game logic. It must also run unchanged on a small VM later.
`authority.js`: add `nameEntity(playerId, entityId, name)`; on clients `game.authority` is replaced by a proxy with the same methods that sends intents to the host.
`save.js`: story progress (`game.story.toJSON()`) and, on the host, per-player multiplayer state by name.

### Modes and boot (M2)

`main.js` reads the URL mode, generates the right world (`generate(world, seed, {mode})`), creates `game.story` + `game.storyUi` in story mode, `game.net` in host/join mode (a client waits for `net.ready` before showing the world), and wires `game.story.update`, `game.storyUi.update`, `game.net.update` into the loop. `game.mode` gains `'name'` (Esc closes it like `'note'`).
Creative rules when `config.creative` (multiplayer): every item remembered at join, breaking takes 0.12 s for every breakable block, double-tap Space toggles flying (Space up, Shift down), no hostile spawning (`config.mobs.hostileCap = 0`), PvP on.
`interaction.js`: right click on an entity calls `game.entities.interact(entity.id, playerId)`.

## Definition of done (every lane)

Unit tests green (`npm test`), `npm run smoke` clean of your lane, your own proof screenshots, lane report in `.claude/lane-reports/<lane>-p2.md`, everything committed with the shared-worktree protocol.
An integration agent runs after all six report: it merges, plays both modes end to end (two browser tabs for multiplayer), and fixes seams.
