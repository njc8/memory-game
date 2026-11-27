# Lane report: I (items, memories, inventory, icons, satchel screen)

Task: build the item registry, unlock rules ("memories"), the 36-slot satchel, hand-drawn icons and the two-tab satchel screen for Memory Game.

## Files touched
- `src/items/items.js` - registry of 80 items (51 blocks, 8 materials, 20 tools) in catalog order, `CATEGORIES`, `toolOf` / `damageOf` per material (wood, stone, iron, gold, diamond), plus `has`, `nameOf`, `categoryName`.
- `src/items/memories.js` - `COLLECT`, `CRAFTS`, `GROUPS` tables, `createMemories(game)` with `collect`, `craft`, `canCraft`, `state`, `hintFor(key, player?)`, `needsFor`, `missingFor`, `groupOf`; one hint sentence for every item.
- `src/items/inventory.js` - `createInventory()` with swap-on-set, `firstEmpty`, `indexOf`, and a `fromJSON` that repairs damaged saves in place.
- `src/items/icons.js` - `iconFor(key)` (cached 64 x 64 canvas) and `iconURL(key, size)` (cached PNG data URL); every drawing works in a 64-unit space.
- `src/ui/inventoryScreen.js`, `styles/inventory.css` - the satchel screen.
- `tests/items.test.js` - 22 node tests (registry, rules, reachability of every item, groups, wool, bookshelf, sign, tools, inventory order, swaps, save repair).

## Key decisions
- `inventory.set(i, key)` swaps when `key` already sits in slot j (slot j takes slot i's old item). This keeps "no duplicates" and makes one `authority.setSlot` call a complete move or swap, which suits multiplayer. Middle-click pick-block and catalog drags rely on it.
- `collect` packs only items that are newly remembered. Something the player let go stays out of the satchel even when harvested again, so "Let it go" means something. This is my reading of the brief's "for each key not yet remembered ... then add". If the orchestrator wants every harvest to re-pack, it is one line in `collect` (pass `toSatchel` for already-known keys too).
- Group items are remembered with `item:unlocked` `source: 'group'`, followed by one `memory:group` `{group, name, keys}` that lists only the newly remembered keys. The group names players read are woodworking, stoneworking, ironworking, goldworking and "diamond crafting".
- `item:unlocked` also carries `slot` (where it was packed, or -1). It is emitted after packing, so listeners already see the item in the satchel.
- `memories.craft` plays `'craft'` only for `game.localPlayer`. Memories does not play `'unlock'` or `'group'`, because no lane is assigned those chimes yet.
- `hintFor(key, player)`: with a player, craft hints name only the ingredients still missing. Coloured wools also mention the coloured sheep.
- Satchel tab: a 27-slot grid, a "Let it go" target, a "Remembered lately" strip (newest remembered items that are not carried, read from `player.unlocked` insertion order, which saves preserve), and a "Ready to craft" strip. The strips fill the fixed panel height and support the HUD's "Open your satchel (E) to take them".
- Clicks:
  - A catalog or strip item goes to the hotbar: if it is already in the hotbar, it is just selected. Otherwise it goes into the selected slot when that slot is empty, else the first empty hotbar slot. When the hotbar is full, the held item moves to the satchel. Either way the new item ends up in hand.
  - Clicking a hotbar slot selects it; shift-click sends it to the satchel.
  - Clicking or shift-clicking a satchel slot sends it to the hotbar.
  - Right click, or Delete on a focused slot, empties the slot.
  - Pressing 1-9 while hovering or focusing an item puts it in that hotbar slot.
- Both panels have the same fixed height, so switching tabs never moves the hotbar. The catalog shows all 80 items without scrolling at 1280 x 720 (14 columns by 6 rows).
- The screen closes itself on any `mode` event that leaves `'inventory'` (for example dying while it is open).
- z-index 6: above the HUD (0) and toasts (4), below lane U's menus (10). Craft news ("You remember woodworking.") shows inside the card header because the card covers the toasts.

## Dead ends
- Putting the "Remembered N of M" counter in the header made the category chips wrap onto two ragged lines next to the search box. It now sits in the search row, and the chips get their own row.
- A first Satchel tab with only "Ready to craft" left a dead band in the middle of the card. The "Remembered lately" strip fixed that and is useful in its own right.

## Gotchas / non-obvious constraints
- The smoke harness serves files with `python3 -m http.server`, whose listen backlog is 5. Chrome's burst of about 20 parallel module requests sometimes gets `ERR_CONNECTION_RESET`. Whichever lane module is hit then falls back to its stub, and if a core import is hit, boot times out. I saw `game.memories` stubbed twice and one 60 s title timeout this way. A server with a bigger backlog would fix it (`tests/smoke.mjs` is the orchestrator's file).
- `node --test tests/` does not find the files on Node 26; use `node --test 'tests/*.test.js'` (fixed in the docs by ae5c9ee).
- zsh does not word-split `$VAR`, so list commit paths literally.
- main.js handles E and Esc. E typed into the search box does not close the screen (main.js checks for an INPUT); Esc always closes it.
- Pre-rendering 80 icons at 128 px costs about 140 ms, so the screen prewarms them in `requestIdleCallback` slices after boot and the first open takes about 9 ms. 64 px `iconFor` canvases take about 5-14 ms for all 80.
- Per-frame cost of this lane: zero. Everything renders on events (`inventory:changed`, `inventory:selected`, `item:unlocked`, `memory:group`); a full re-render including a craft takes about 8 ms.

## Useful for
- future work touching: unlock rules and hints (`src/items/memories.js` tables), new blocks (items appear automatically from `BLOCKS`; a new `render` kind needs a drawing in `icons.js` `drawItem`), inventory semantics used by the authority and pick-block, and the satchel UI.
