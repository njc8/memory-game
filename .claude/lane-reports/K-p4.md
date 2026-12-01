# Lane report: K phase 4 (chests)

## Task

What a chest holds, taking and leaving, the chest screen, saving, multiplayer sync, and the crayon ring round a satchel item.
The rule behind all of it: nothing stacks and nothing runs out, so a chest is a shelf of item keys to share, not a box of counted things.

## Files touched

- `src/world/world.js` - `world.chests` (`Map` of `'x,y,z'` to `{items: [keys], once}`), `CHEST_SLOTS` (27), `chestAt`, `setChest`, `serializeChests`, `applyChests`.
- `src/core/authority.js` - `chestTake`, `chestPut`, `CHEST_SLACK`, and a world listener that drops a shelf whenever its cell stops (or starts) being a chest block.
- `src/core/save.js` - `chests` written with the world; a damaged `chests` field is dropped on load.
- `src/net/protocol.js` - `PROTOCOL` 2, `chestTake` / `chestPut` intents, `chest:changed` / `chest:taken` events.
- `src/net/host.js` - the welcome carries `chests`; `chest:changed` travels with the whole shelf; a refused break or place also sends the chest back.
- `src/net/client.js` - `chestTake` / `chestPut` on the authority proxy (asked for, not predicted), `chest:changed` applied, the welcome's chests applied.
- `src/ui/inventoryScreen.js`, `styles/inventory.css` - the chest view on the satchel card (`openChest`, `isChestOpen`, `chestAt`) and `highlight(key)`.
- Tests: `tests/chests-state.test.js` (5), `tests/chests-authority.test.js` (12), `tests/chests-save.test.js` (3), `tests/chests-net.test.js` (8, through the real relay and the loopback), `tests/chests-proof.eval.js` (browser, host mode), `tests/chests-story.eval.js` (browser, story mode on a real boot).
- `tests/net-harness.mjs` now exports `session`, `front`, `walkTo`, `sameWorld` (moved out of `tests/net-game.test.js`); `tests/net-save.test.js` reads the story save key from the config instead of a literal.

## Key decisions

- A chest block with no entry in `world.chests` is an empty, ordinary chest.
  Placing a chest writes nothing; the first `chestPut` makes the entry.
  An emptied `once` chest keeps its entry (`{items: [], once: true}`), so it stays the world's chest.
- `world.chests` values are `{items, once}` as the lane brief says, not the bare array `docs/PHASE4.md` shows.
  Lanes W and C already use `world.setChest(x, y, z, items, once)`.
- The shelf follows the block through a world listener in the authority, not a line inside `breakBlock`.
  `breakBlock` triggers it, and so does a client's `block` message from the host, a resync, or any future code that removes the block.
  It also clears a stale shelf when a chest block appears, which is what "placing a chest starts it empty" needs after a damaged save.
- `chestTake` remembers through `game.memories.collect(player, [key], {source: 'chest'})` and then makes sure the key is carried.
  `collect` only packs things that are new, and in multiplayer everything is remembered already, so without the second step a take would do nothing there.
  A key already carried stays where it is; a full satchel still remembers.
- A take from a `once` chest removes the key even when the taker already carries it (it was there once).
- Reach is `placeBlock`'s rule with a little more slack: `config.player.reach + CHEST_SLACK` (2), from the eye to the middle of the block.
- Events: `chest:changed {x, y, z}` only when a shelf really changed; `chest:taken {x, y, z, key, by}` for every successful take, after `chest:changed` when both fire.
  A refusal changes nothing and emits nothing.
- Multiplayer follows the sign's pattern: the proxy checks what it can know (a chest block there, the key on the shelf or in the satchel, room on the shelf) and sends an intent; the host decides; `chest:changed` reaches everyone with the whole shelf attached (`chest: {items, once}` or `null`), like `note:changed` carries `note`.
  The proxy does not judge reach; the host does.
- `PROTOCOL` went from 1 to 2.
  The binary welcome layout (`MGW1`) is unchanged because its JSON part describes itself; a page on the other version gets the existing `version` refusal and its plain-words message.
- The chest view reuses the satchel card: the tabs give way to a "Chest" title, the satchel's own grid element moves under the shelf (and back), the hotbar stays in the footer.
  In a chest nothing is dragged, emptied or picked by number: a click takes or leaves.
- Words: "Click to take." and "Click to leave a copy." beside the two grids, "The shelf is empty." and "Nothing to leave yet." when there is nothing to click, and tooltips that say why a click cannot work ("Already on the shelf.", "The shelf is full.", "Already in your satchel.").
- When the chest's block goes while its screen is open the screen calls `game.closeOverlay()` itself (or just closes when the game is in `play`), so the game is never left in `inventory` mode with nothing showing.
- `highlight(key)` draws lane J's own ring: `ringLoop` and `svgPath` from `src/ui/story-crayon.js`, three drawings shown in turn, red crayon over a paper halo, the same strokes as `.st-ring` scaled for a tile.
  The module is fetched with a dynamic import on the first `highlight` (multiplayer never asks), and a plain rough loop (SVG path and a turbulence filter) stands in if it cannot load, so a hint can never take the satchel down.
- The ring is a child of the tile, so it moves and scrolls with it for free.
  The strip and catalog paddings grew to 8px (given back as negative margin) so their clipping leaves room for it.
  A "Craft" label sits over the ring so the word is never crossed out.

## Dead ends

- A first ring drawn on a canvas with `crayonStroke` and `grain` looked fine but did not match the world ring lane J was building at the same time (SVG, three boiled drawings); redrawn as SVG from `ringLoop`.
- Positioning the ring with `inset: -8px` put it 6.5px past the tile, not 8: an absolutely placed child is measured from inside the tile's 1.5px border. It is `-9.5px` now.
- A relay test that moved the host's copy of a client by hand, or jumped a client 12 blocks, raced the anti-teleport check. Tests walk clients with `walkTo`.
- A loop that goes round the tile and its "Craft" label would need 13px of room below the strip, which would show a sliver of a second strip row in narrow windows; the label over the ring needs none.

## Gotchas

- `highlight` only draws while the screen is open and only on tiles that are laid out; it is re-applied on every render, tab switch, filter change and resize, so callers just set the key.
- The screen closes itself on any `mode` event other than `inventory`.
  `game.openChest` must therefore use the `inventory` mode (lane C's does).
- `src/core/stubs.js`'s `createInventoryScreen` has no `openChest`, `highlight`, `isChestOpen` or `chestAt`; lanes C and J guard for that, but the stub should grow them.
- A host broadcast serialises messages at flush time, so `chest:changed` carries a copy of the shelf taken when the event fired.
- `docs/MULTIPLAYER.md`'s protocol table does not list chests yet (docs are the orchestrator's): the welcome has `chests`, intents add `chestTake` and `chestPut`, events add `chest:changed` and `chest:taken`.
- `src/story/story.js` (lane S) still gives the diamond for breaking the mine's chest (phase 3); with the diamond now on the shelf it should listen for `chest:taken` instead.
- The split-view picture in the proof squeezes the host's card with `zoom`, because the host page is still 1280 wide to its own media queries.
- Per-frame cost: none. Everything renders on events; the ring's boil is a CSS animation.
  First `openChest` 5 to 9 ms (it builds the places), later ones 0.7 ms, a shelf redraw 0.1 ms.

## Useful for

- future work touching: chest contents and rules, anything that reads `chest:taken` (the story's "Take the torch." and "Take what is inside." steps), the satchel card's layout, hint rings on items, adding another host-owned piece of world state to the welcome and the event list.
