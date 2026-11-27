# Lane I - items, memories (unlocks), inventory, icons, the satchel screen

Port: 8105. Files you own: `src/items/items.js`, `src/items/memories.js`, `src/items/inventory.js`, `src/items/icons.js`, `src/ui/inventoryScreen.js`, `styles/inventory.css`, `tests/items.test.js`.
Contracts: `docs/ARCHITECTURE.md`, Lane I. Change player state only through `game.authority` (`setSlot`, `craft`) from the UI; `memories.collect/craft` mutate `player.unlocked` and `player.inventory` directly because the authority calls them.
`items.js`, `memories.js`, `inventory.js` must be pure (no DOM, no three.js) so node can test them.

## The idea

Nothing ever runs out and nothing stacks. Each satchel slot holds one kind of thing, forever. You *remember* an item the first time you harvest it (or craft it with one click), and from then on it lives in the **Remembered** tab, where you can drag it back into your satchel any time.
Crafting is instant and generous: crafting your first planks remembers every wooden thing at once.

## items.js

- Block items: every block in `BLOCKS` with `render !== 'none'`, `breakable`, except `water`, `deep_stone`. Key and name from the block; `kind: 'block'`, `blockId`, `category` from the block.
- Materials (`kind: 'material'`): `stick` Stick, `coal` Coal, `raw_iron` Raw Iron, `iron_ingot` Iron Ingot, `raw_gold` Raw Gold, `gold_ingot` Gold Ingot, `diamond` Diamond, `leather` Leather.
- Tools (`kind: 'tool'`): five materials, keys `<material>_<type>` with materials `wood stone iron gold diamond` and types `pickaxe axe shovel sword` (`wood_pickaxe`, `gold_axe`, `diamond_sword` ...). Names like "Wooden Pickaxe", "Stone Axe", "Iron Shovel", "Golden Sword", "Diamond Pickaxe". `toolOf(key)` returns `{type, tier, speed}`: wood tier 1 speed 2, stone tier 2 speed 4, iron tier 3 speed 6, gold tier 1 speed 12 (fast but only harvests what wood can), diamond tier 4 speed 9; null for non-tools.
- `damageOf(key)`: hand or non-tool 1; by material wood / gold / stone / iron / diamond: sword 4/4/5/6/7, axe 3/3/4/5/6, pickaxe 2/2/3/4/5, shovel 2/2/2/3/4.
- Categories for the catalog, in this order: Nature, Building, Wool, Ores & metals, Light, Furniture, Tools, Materials.

## memories.js - what unlocks what

Three kinds of rule:

1. **collect** - remembered when harvested (`authority.breakBlock` calls `collect(player, block.drops)`; a block's `drops` already lists extra items, e.g. `coal_ore` drops `coal_ore` and `coal`). Animals also call `collect` (`wool_white` from sheep, coloured wool from coloured sheep, `leather` from cows).
2. **craft** - shown with a **Craft** button once every item in `needs` is remembered; one click remembers it and puts it in the satchel.
3. **group** - remembered automatically, all together, the moment any `trigger` item is remembered (from collecting or crafting).

| Item(s) | Rule |
|---|---|
| grass, dirt, sand, gravel, clay, snow, path, oak_log, birch_log, pine_log, oak_leaves, birch_leaves, pine_leaves, the four flowers, tall_grass, pumpkin, hay_bale, stone, cobblestone, sandstone, coal_ore, iron_ore, gold_ore, diamond_ore, coal, raw_iron, raw_gold, diamond, wool_white, leather, crafting_table, chest | collect |
| oak_planks / birch_planks / pine_planks | craft, needs the matching log |
| **Woodworking** group, trigger any planks: stick, crafting_table, chest, sign, wood_pickaxe, wood_axe, wood_shovel, wood_sword | group |
| bookshelf | craft: oak_planks + leather |
| **Stoneworking** group, trigger cobblestone: stone_pickaxe, stone_axe, stone_shovel, stone_sword, furnace, stone_bricks | group |
| torch | craft: stick + coal |
| coal_block | craft: coal |
| iron_ingot | craft: raw_iron + furnace |
| gold_ingot | craft: raw_gold + furnace |
| glass | craft: sand + furnace |
| bricks | craft: clay + furnace |
| **Ironworking** group, trigger iron_ingot: iron_pickaxe, iron_axe, iron_shovel, iron_sword, iron_block, lantern | group |
| gold_block | craft: gold_ingot |
| **Goldworking** group, trigger gold_ingot: gold_pickaxe, gold_axe, gold_shovel, gold_sword | group |
| **Diamond** group, trigger diamond: diamond_pickaxe, diamond_axe, diamond_shovel, diamond_sword, diamond_block | group |
| wool_red | craft: wool_white + flower_red |
| wool_yellow | craft: wool_white + flower_yellow |
| wool_blue | craft: wool_white + flower_blue |
| wool_pink | craft: wool_white + flower_red + flower_white |
| wool_purple | craft: wool_white + flower_red + flower_blue |
| wool_green | craft: wool_white + oak_leaves |
| wool_charcoal | craft: wool_white + coal |

Items listed both as collect and in a group (crafting_table, chest) can be remembered either way.
`collect(player, keys, info)`: for each key not yet remembered, remember it, emit `item:unlocked`, run group triggers (emit `memory:group` with the group's name like "woodworking"); then if the key is an item that is not already in the satchel, `inventory.add` it and emit `inventory:changed`. Group items are only remembered (not added to the satchel) so the satchel never floods.
`craft(player, key)`: only if `state === 'craftable'`; remember it (source `'craft'`), run triggers, add to the satchel, emit events, `game.audio.play('craft')`.

### Hints for things not yet remembered (`hintFor`)

Every item needs one plain, specific sentence telling the player how to remember it. Examples:
- Oak Log: "Hold left click on an oak tree in the meadow or the forest."
- Coal Ore: "Look for dark-flecked stone on rocks near the cabin and in caves. Mine it with any pickaxe."
- Iron Ore: "Peach-flecked stone in caves and cliffs. It needs a stone pickaxe."
- Diamond Ore: "Pale blue gems deep in the caves, below the other ores. It needs an iron pickaxe."
- Leather: "Cows leave leather behind when you defeat them."
- White Wool: "Gently hit a sheep."
- Oak Planks: "Remember an oak log, then craft planks here."
- Wooden tools: "Craft any planks to remember woodworking."
Craft hints name the missing ingredients.

## inventory.js

Per the contract: 36 slots (0-8 hotbar, 9-35 satchel), no duplicates, `add` fills the first empty hotbar slot then the satchel, returns -1 if full (it is still remembered). New players start empty-handed.

## icons.js

Hand-drawn 64 x 64 canvas icons, cached by key. Blocks as small isometric cubes (top lighter, right side darker) with a 1.5 px ink outline and a hint of the block's pattern (plank lines, ore flecks in the accent colour, brick mortar, wool stitches); flowers, tall grass, torch and lantern as little drawings; tools as drawn shapes (handle in wood brown, head in the tier colour wood `#b88a58`, stone `#9d9e98`, iron `#dcdad4`, gold `#e8c24a`, diamond `#7fe3e6`); materials as simple shapes. Keep the ink colour fixed brown `#4f3f35` inside icons so they read on both paper and night UI. Draw with a slight hand wobble.

## The satchel screen (`inventoryScreen.js`, `styles/inventory.css`)

Opened by `game.openInventory(tab)` (main.js handles E and Esc; the screen's close button calls `game.closeOverlay()`). A centred paper card in the prototype's style (sketchy radius, ink border, Caveat headings, Figtree body), sized to fit 1280 x 720 without scrolling.

- Two tabs: **Satchel** and **Remembered**. The 9 hotbar slots stay visible at the bottom in both tabs.
- Satchel tab: 27 slots and a "Let it go" drop target (dropping removes it from the satchel; it stays remembered and can be brought back).
- Remembered tab: a search box (focused when the tab opens; "/" focuses it; filters by name as you type), category chips, and a grid of every item with three states: remembered (normal), craftable (a small "Craft" badge, soft glow; click crafts instantly with an ink sparkle), not remembered (faded, lock icon). Hover or keyboard focus shows a tooltip: name, and for locked items "Not remembered yet." plus the hint, for craftable items the ingredients. A counter: "Remembered 23 of 82".
- Interactions: drag and drop between any slots (pointer events, works with mouse and touch); click a remembered catalog item to put it into the selected hotbar slot (or the first empty one); shift-click a satchel item to move it to the hotbar; right-click a slot to empty it; pressing 1-9 while hovering an item puts it in that hotbar slot. Every change goes through `game.authority.setSlot` / `game.authority.craft`; re-render on `inventory:changed` and `item:unlocked`.
- Sounds: `game.audio.play('ui:open' | 'ui:close' | 'ui:click' | 'craft')`.
- Accessible: real buttons, aria-labels, visible focus, no colour-only state (the lock icon and the Craft badge carry the state).

## Tests (`tests/items.test.js`, node)

Every item has a name, category, and a hint; every craft/group reference names a real item; collecting oak_log then crafting oak_planks remembers the whole woodworking group; coloured wool requires its flowers; `collect` adds to the satchel without duplicates; `toolOf`/`damageOf` match the tables; inventory `add` order.
