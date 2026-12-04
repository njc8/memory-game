// Lane I: items, memories (unlocks) and the inventory. Run with `node --test tests/`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { items, CATEGORIES } from '../src/items/items.js';
import { createMemories, COLLECT, CRAFTS, GROUPS, hintFor } from '../src/items/memories.js';
import { createInventory } from '../src/items/inventory.js';
import { Events } from '../src/core/events.js';
import { BLOCKS, BLOCK, TOOL_SPEED, breakInfo } from '../src/world/blocks.js';

function setup() {
  const bus = new Events();
  const played = [];
  const events = [];
  for (const type of ['item:unlocked', 'memory:group', 'inventory:changed']) bus.on(type, e => events.push([type, e]));
  const player = { id: 'local', unlocked: new Set(), inventory: createInventory() };
  const game = { bus, audio: { play: n => played.push(n) }, localPlayer: player };
  return { game, player, memories: createMemories(game), events, played };
}

const keys = () => items.ITEMS.map(i => i.key);

test('every item has a name, a known category and a hint, with no em dash', () => {
  const cats = new Set(CATEGORIES.map(c => c.key));
  assert.equal(items.ITEMS.length, new Set(keys()).size, 'item keys are unique');
  for (const it of items.ITEMS) {
    assert.ok(it.name && typeof it.name === 'string', it.key + ' has a name');
    assert.ok(cats.has(it.category), it.key + ' has a known category: ' + it.category);
    const hint = hintFor(it.key);
    assert.ok(hint.length > 10, it.key + ' has a hint');
    assert.ok(!/\u2014/.test(it.name + hint), it.key + ' uses no em dash');
  }
});

test('block items are every breakable visible block except water, deep stone, paper and the parkour blocks', () => {
  const expected = BLOCKS.filter(b => b.render !== 'none' && b.breakable && !['water', 'deep_stone', 'paper', 'ice', 'bounce'].includes(b.key)).map(b => b.key);
  const got = items.ITEMS.filter(i => i.kind === 'block').map(i => i.key);
  assert.deepEqual(new Set(got), new Set(expected));
  for (const k of got) {
    assert.equal(items.blockOf(k), BLOCK[k].id);
    assert.equal(items.itemOfBlock(BLOCK[k].id), k);
    assert.equal(items.get(k).category, BLOCK[k].category);
  }
  assert.equal(items.blockOf('stick'), null);
  assert.equal(items.itemOfBlock(BLOCK.water.id), null);
  assert.equal(items.itemOfBlock(BLOCK.air.id), null);
});

test('catalog order follows the categories', () => {
  const order = CATEGORIES.map(c => c.key);
  let last = 0;
  for (const it of items.ITEMS) {
    const i = order.indexOf(it.category);
    assert.ok(i >= last, it.key + ' is in category order');
    last = i;
  }
});

test('every craft and group names real items, and every item can be remembered somehow', () => {
  for (const k of COLLECT) assert.ok(items.get(k), 'collect ' + k);
  for (const [k, needs] of Object.entries(CRAFTS)) {
    assert.ok(items.get(k), 'craft ' + k);
    for (const n of needs) assert.ok(items.get(n), k + ' needs ' + n);
  }
  for (const g of GROUPS) {
    for (const k of g.trigger.concat(g.keys)) assert.ok(items.get(k), g.key + ' names ' + k);
  }
  const ruled = new Set([...COLLECT, ...Object.keys(CRAFTS), ...GROUPS.flatMap(g => g.keys)]);
  for (const k of keys()) assert.ok(ruled.has(k), k + ' has an unlock rule');
});

test('collecting everything harvestable and crafting until nothing changes remembers all items', () => {
  const { player, memories } = setup();
  memories.collect(player, COLLECT);
  for (let pass = 0; pass < 10; pass++) {
    for (const k of Object.keys(CRAFTS)) if (memories.canCraft(player, k)) memories.craft(player, k);
  }
  for (const k of keys()) assert.ok(player.unlocked.has(k), k + ' is reachable');
});

test('an oak log then oak planks remembers the whole woodworking group', () => {
  const { player, memories, events, played } = setup();
  assert.equal(memories.state(player, 'oak_planks'), 'locked');
  memories.collect(player, ['oak_log'], { source: 'block' });
  assert.equal(memories.state(player, 'oak_planks'), 'craftable');
  assert.equal(memories.state(player, 'birch_planks'), 'locked');
  assert.equal(memories.craft(player, 'oak_planks'), true);
  assert.deepEqual(played, ['craft']);
  const wood = GROUPS.find(g => g.key === 'woodworking');
  for (const k of wood.keys) assert.equal(memories.state(player, k), 'unlocked', k);
  const group = events.find(([t]) => t === 'memory:group');
  assert.ok(group, 'memory:group emitted');
  assert.equal(group[1].group, 'woodworking');
  assert.equal(group[1].name, 'woodworking');
  assert.deepEqual(group[1].keys, wood.keys);
  const sources = events.filter(([t]) => t === 'item:unlocked').map(([, e]) => e.key + ':' + e.source);
  assert.ok(sources.includes('oak_log:block'));
  assert.ok(sources.includes('oak_planks:craft'));
  assert.ok(sources.includes('wood_pickaxe:group'));
  // Group items are remembered, not packed: only the log and the planks are in the satchel. The gathered
  // log passed over the empty hand; the planks you made came to it.
  assert.deepEqual(player.inventory.slots.slice(0, 3), ['oak_planks', 'oak_log', null]);
  assert.equal(player.inventory.held(), 'oak_planks', 'what you make is in your hand');
  assert.ok(events.some(([t]) => t === 'inventory:changed'));
  // Crafting something already remembered does nothing.
  assert.equal(memories.craft(player, 'oak_planks'), false);
});

test('crafting needs every ingredient remembered', () => {
  const { player, memories } = setup();
  assert.equal(memories.craft(player, 'torch'), false);
  memories.collect(player, ['coal']);
  assert.equal(memories.state(player, 'torch'), 'locked');
  memories.collect(player, ['oak_log']);
  memories.craft(player, 'oak_planks');          // woodworking brings back the stick
  assert.equal(memories.state(player, 'torch'), 'craftable');
  assert.equal(memories.state(player, 'iron_ingot'), 'locked');
});

test('coloured wool needs its flowers', () => {
  const { player, memories } = setup();
  memories.collect(player, ['wool_white'], { source: 'mob' });
  for (const k of ['wool_red', 'wool_yellow', 'wool_blue', 'wool_pink', 'wool_purple', 'wool_green']) {
    assert.equal(memories.state(player, k), 'locked', k + ' without flowers');
  }
  memories.collect(player, ['flower_red']);
  assert.equal(memories.state(player, 'wool_red'), 'craftable');
  assert.equal(memories.state(player, 'wool_pink'), 'locked', 'pink also needs a white flower');
  assert.equal(memories.state(player, 'wool_purple'), 'locked', 'purple also needs a blue flower');
  memories.collect(player, ['flower_white']);
  assert.equal(memories.state(player, 'wool_pink'), 'craftable');
  assert.equal(memories.craft(player, 'wool_pink'), true);
  assert.equal(memories.state(player, 'wool_pink'), 'unlocked');
  assert.equal(memories.state(player, 'wool_green'), 'locked');
  memories.collect(player, ['oak_leaves']);
  assert.equal(memories.state(player, 'wool_green'), 'craftable');
});

test('a coloured sheep can give its wool directly', () => {
  const { player, memories, events } = setup();
  memories.collect(player, ['wool_red', 'wool_white'], { source: 'mob' });
  assert.equal(memories.state(player, 'wool_red'), 'unlocked');
  assert.ok(events.some(([t, e]) => t === 'item:unlocked' && e.key === 'wool_red' && e.source === 'mob'));
});

test('collect adds new memories to the satchel once, and leaves let-go slots empty', () => {
  const { player, memories, events } = setup();
  const learned = memories.collect(player, BLOCK.stone.drops, { source: 'block' });
  assert.deepEqual(learned.slice(0, 2), ['stone', 'cobblestone']);
  assert.deepEqual(player.inventory.slots.slice(0, 4), [null, 'stone', 'cobblestone', null], 'gathered things pass over the empty hand');
  assert.equal(player.inventory.held(), null);
  assert.equal(memories.state(player, 'stone_pickaxe'), 'unlocked', 'cobblestone brings back stoneworking');
  assert.equal(events.filter(([t]) => t === 'inventory:changed').length, 1, 'one inventory:changed per collect');
  memories.collect(player, BLOCK.stone.drops);
  assert.deepEqual(player.inventory.slots.filter(Boolean), ['stone', 'cobblestone'], 'no duplicates');
  player.inventory.remove(1);                       // let the stone go
  const before = events.length;
  memories.collect(player, BLOCK.stone.drops);
  assert.equal(player.inventory.has('stone'), false, 'a let-go item does not come back by itself');
  assert.equal(events.length, before, 'nothing new, no events');
  assert.equal(player.unlocked.has('stone'), true);
});

test('collect ignores unknown keys and still remembers when the satchel is full', () => {
  const { player, memories } = setup();
  memories.collect(player, ['not_a_thing']);
  assert.equal(player.unlocked.size, 0);
  const fill = keys().filter(k => k !== 'coal').slice(0, 36);
  fill.forEach((k, i) => player.inventory.set(i, k));
  memories.collect(player, ['coal']);
  assert.equal(player.unlocked.has('coal'), true);
  assert.equal(player.inventory.has('coal'), false);
});

test('craft sound plays only for the local player', () => {
  const { game, memories, played } = setup();
  const other = { id: 'guest', unlocked: new Set(['oak_log']), inventory: createInventory() };
  assert.notEqual(other, game.localPlayer);
  assert.equal(memories.craft(other, 'oak_planks'), true);
  assert.deepEqual(played, []);
});

test('craft hints name the missing ingredients', () => {
  const { player, memories } = setup();
  assert.equal(hintFor('oak_planks'), 'Remember an oak log, then craft planks here.');
  assert.match(hintFor('iron_ingot'), /raw iron and a furnace/);
  memories.collect(player, ['raw_iron']);
  assert.equal(memories.hintFor('iron_ingot', player), 'Remember a furnace, then craft iron ingots here.');
  assert.match(hintFor('wool_pink'), /white wool, a red flower and a white flower/);
  assert.match(hintFor('wool_red'), /Red sheep give it too/);
  assert.equal(hintFor('wood_pickaxe'), 'Craft any planks to remember woodworking.');
  assert.equal(memories.needsFor('torch').join(), 'stick,coal');
  assert.deepEqual(memories.needsFor('oak_log'), []);
});

test('toolOf and damageOf match the tables', () => {
  const tools = { wood: [1, 2], stone: [2, 4], iron: [3, 6], gold: [1, 12], diamond: [4, 9] };
  const damage = {
    sword: { wood: 4, gold: 4, stone: 5, iron: 6, diamond: 7 },
    axe: { wood: 3, gold: 3, stone: 4, iron: 5, diamond: 6 },
    pickaxe: { wood: 2, gold: 2, stone: 3, iron: 4, diamond: 5 },
    shovel: { wood: 2, gold: 2, stone: 2, iron: 3, diamond: 4 },
  };
  for (const [mat, [tier, speed]] of Object.entries(tools)) {
    for (const type of Object.keys(damage)) {
      const key = mat + '_' + type;
      assert.deepEqual(items.toolOf(key), { type, tier, speed }, key);
      assert.equal(items.damageOf(key), damage[type][mat], key);
    }
  }
  for (let tier = 1; tier <= 4; tier++) assert.equal(items.toolOf(['wood', 'stone', 'iron', 'diamond'][tier - 1] + '_axe').speed, TOOL_SPEED[tier]);
  assert.equal(items.ITEMS.filter(i => i.kind === 'tool').length, 20);
  assert.equal(items.get('wood_pickaxe').name, 'Wooden Pickaxe');
  assert.equal(items.get('stone_axe').name, 'Stone Axe');
  assert.equal(items.get('iron_shovel').name, 'Iron Shovel');
  assert.equal(items.get('gold_sword').name, 'Golden Sword');
  assert.equal(items.get('diamond_pickaxe').name, 'Diamond Pickaxe');
  for (const k of [null, undefined, 'stick', 'oak_log', 'nope']) {
    assert.equal(items.toolOf(k), null);
    assert.equal(items.damageOf(k), 1);
  }
});

test('gold tools mine fastest but harvest only what wood can', () => {
  const gold = items.toolOf('gold_pickaxe');
  const iron = items.toolOf('iron_pickaxe');
  assert.ok(breakInfo(BLOCK.stone, gold).time < breakInfo(BLOCK.stone, iron).time);
  assert.equal(breakInfo(BLOCK.coal_ore, gold).harvest, true);
  assert.equal(breakInfo(BLOCK.iron_ore, gold).harvest, false);
  assert.equal(breakInfo(BLOCK.diamond_ore, iron).harvest, true);
});

test('materials include diamond and leather, and moonstone is gone', () => {
  const mats = items.ITEMS.filter(i => i.kind === 'material').map(i => i.key);
  assert.deepEqual(mats, ['stick', 'coal', 'raw_iron', 'iron_ingot', 'raw_gold', 'gold_ingot', 'diamond', 'leather']);
  assert.ok(!keys().some(k => k.includes('moon')));
});

test('gold ingots remember goldworking, diamonds remember diamond crafting', () => {
  const { player, memories, events } = setup();
  memories.collect(player, ['raw_gold', 'cobblestone']);
  assert.equal(memories.state(player, 'gold_ingot'), 'craftable', 'cobblestone brought back the furnace');
  memories.craft(player, 'gold_ingot');
  for (const t of ['pickaxe', 'axe', 'shovel', 'sword']) assert.equal(memories.state(player, 'gold_' + t), 'unlocked');
  assert.equal(memories.state(player, 'gold_block'), 'craftable');
  memories.collect(player, BLOCK.diamond_ore.drops);
  for (const k of ['diamond_pickaxe', 'diamond_sword', 'diamond_block']) assert.equal(memories.state(player, k), 'unlocked', k);
  const groups = events.filter(([t]) => t === 'memory:group').map(([, e]) => e.group + ':' + e.name);
  assert.deepEqual(groups, ['stoneworking:stoneworking', 'goldworking:goldworking', 'diamond:diamond crafting']);
});

test('a sign is a furniture block remembered with woodworking', () => {
  const sign = items.get('sign');
  assert.equal(sign.kind, 'block');
  assert.equal(sign.category, 'furniture');
  assert.equal(items.blockOf('sign'), BLOCK.sign.id);
  assert.equal(hintFor('sign'), 'Craft any planks to remember woodworking.');
  const { player, memories } = setup();
  memories.collect(player, ['pine_log']);
  memories.craft(player, 'pine_planks');
  assert.equal(memories.state(player, 'sign'), 'unlocked');
  assert.equal(player.inventory.has('sign'), false, 'group items are remembered, not packed');
});

test('a bookshelf needs oak planks and leather', () => {
  const { player, memories } = setup();
  memories.collect(player, ['oak_log']);
  memories.craft(player, 'oak_planks');
  assert.equal(memories.state(player, 'bookshelf'), 'locked', 'woodworking alone is not enough');
  assert.equal(memories.hintFor('bookshelf', player), 'Remember leather, then craft a bookshelf here.');
  memories.collect(player, ['leather'], { source: 'mob' });
  assert.equal(memories.state(player, 'bookshelf'), 'craftable');
});

test('inventory add fills the hotbar first, then the satchel, never an empty hand, then reports full', () => {
  const inv = createInventory();
  assert.equal(inv.slots.length, 36);
  assert.equal(inv.held(), null);
  const all = keys();
  for (let i = 0; i < 35; i++) assert.equal(inv.add(all[i]), i + 1, 'the empty hand (slot 0) is passed over');
  assert.equal(inv.held(), null, 'the hand that punched the first tree can punch the next');
  assert.equal(inv.add(all[35]), 0, 'the hand takes it only when nothing else is free');
  assert.equal(inv.add(all[3]), 4, 'already carried: its slot, no duplicate');
  assert.equal(inv.add(all[40]), -1, 'full');
  inv.remove(4);
  assert.equal(inv.add(all[40]), 4);
  inv.remove(20);
  inv.remove(2);
  assert.equal(inv.add(all[41]), 2, 'hotbar gap before satchel gap');
  assert.equal(inv.add(all[42]), 20);
  // the hand is whichever slot is selected, and only while it is empty
  const b = createInventory();
  b.selected = 2;
  assert.deepEqual([b.add(all[0]), b.add(all[1]), b.add(all[2])], [0, 1, 3]);
  b.set(2, all[3]);
  b.remove(1);
  assert.equal(b.add(all[4]), 1, 'a hand that holds something is no reason to skip anything');
});

test('toHand brings a thing to hand: selected where it is, else into the hand, else beside it', () => {
  const all = keys();
  const inv = createInventory();
  assert.equal(inv.toHand(all[0]), 0, 'an empty hand takes it');
  assert.equal(inv.held(), all[0]);
  assert.equal(inv.toHand(all[1]), 1, 'a full hand: the next free hotbar slot, and that is selected');
  assert.equal(inv.selected, 1);
  assert.equal(inv.toHand(all[0]), 0, 'already in the hotbar: just selected');
  assert.equal(inv.selected, 0);
  inv.set(20, all[2]);
  inv.selected = 4;
  assert.equal(inv.toHand(all[2]), 4, 'from the satchel into the empty hand');
  assert.equal(inv.get(20), null);
  // a full hotbar: the hand's own thing moves to the satchel
  const full = createInventory();
  for (let i = 0; i < 9; i++) full.set(i, all[i]);
  full.selected = 3;
  assert.equal(full.toHand(all[10]), 3);
  assert.equal(full.held(), all[10]);
  assert.equal(full.get(9), all[3], 'what the hand held is in the first free satchel slot');
  // ... and a thing from the satchel changes places with it
  full.set(30, all[11]);
  assert.equal(full.toHand(all[11]), 3);
  assert.equal(full.get(30), all[10]);
  // nothing free at all and not carried: no change
  const packed = createInventory();
  for (let i = 0; i < 36; i++) packed.set(i, all[i]);
  const before = packed.slots.join('|');
  assert.equal(packed.toHand(all[40]), -1);
  assert.equal(packed.slots.join('|'), before);
  assert.equal(inv.toHand(null), -1);
});

test('inventory set moves or swaps, never duplicates', () => {
  const inv = createInventory();
  inv.set(0, 'oak_log');
  inv.set(12, 'stone');
  inv.set(0, 'stone');                 // stone moves to 0, the log takes its old place
  assert.equal(inv.get(0), 'stone');
  assert.equal(inv.get(12), 'oak_log');
  inv.set(5, 'oak_log');               // move into an empty slot
  assert.equal(inv.get(12), null);
  assert.equal(inv.get(5), 'oak_log');
  inv.set(5, null);
  assert.equal(inv.has('oak_log'), false);
  assert.equal(inv.set(36, 'stone'), false);
  assert.equal(inv.set(-1, 'stone'), false);
  assert.equal(inv.slots.filter(Boolean).length, 1);
});

test('inventory round-trips through JSON and repairs damaged saves', () => {
  const inv = createInventory();
  inv.add('oak_log'); inv.add('torch'); inv.selected = 2;
  const copy = createInventory();
  copy.fromJSON(JSON.parse(JSON.stringify(inv.toJSON())));
  assert.deepEqual(copy.toJSON(), inv.toJSON());
  assert.equal(copy.held(), 'torch');
  const slotsRef = copy.slots;
  copy.fromJSON({ slots: ['torch', 'torch', 'nonsense', 7, 'stone'], selected: 30 });
  assert.equal(copy.slots, slotsRef, 'slots array is kept, not replaced');
  assert.deepEqual(copy.slots.slice(0, 5), ['torch', null, null, null, 'stone']);
  assert.equal(copy.slots.length, 36);
  assert.equal(copy.selected, 0);
  copy.fromJSON(null);
  assert.equal(copy.get(0), 'torch', 'a missing save changes nothing');
});
