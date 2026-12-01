// Memories: what a player remembers, and how remembering one thing brings back others. Pure (no DOM).
//
// Three kinds of rule (docs/lanes/I.md):
//   collect - remembered when harvested (blocks call collect with block.drops; sheep with their wool)
//   craft   - craftable with one click once every item in `needs` is remembered
//   group   - remembered all together the moment any of a group's `trigger` items is remembered
// collect and craft change player.unlocked and player.inventory directly because only the authority
// (src/core/authority.js) and the entities lane call them.
import { items } from './items.js';

export const COLLECT = [
  'grass', 'dirt', 'sand', 'gravel', 'clay', 'snow', 'path',
  'oak_log', 'birch_log', 'pine_log', 'oak_leaves', 'birch_leaves', 'pine_leaves',
  'flower_red', 'flower_yellow', 'flower_blue', 'flower_white', 'tall_grass', 'pumpkin', 'hay_bale',
  'stone', 'cobblestone', 'sandstone', 'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore',
  'coal', 'raw_iron', 'raw_gold', 'diamond', 'wool_white', 'leather', 'crafting_table', 'chest',
];

// key -> the items you must remember before you can craft it.
export const CRAFTS = {
  oak_planks: ['oak_log'],
  birch_planks: ['birch_log'],
  pine_planks: ['pine_log'],
  bookshelf: ['oak_planks', 'leather'],
  torch: ['stick', 'coal'],
  coal_block: ['coal'],
  iron_ingot: ['raw_iron', 'furnace'],
  gold_ingot: ['raw_gold', 'furnace'],
  glass: ['sand', 'furnace'],
  bricks: ['clay', 'furnace'],
  gold_block: ['gold_ingot'],
  wool_red: ['wool_white', 'flower_red'],
  wool_yellow: ['wool_white', 'flower_yellow'],
  wool_blue: ['wool_white', 'flower_blue'],
  wool_pink: ['wool_white', 'flower_red', 'flower_white'],
  wool_purple: ['wool_white', 'flower_red', 'flower_blue'],
  wool_green: ['wool_white', 'oak_leaves'],
  wool_charcoal: ['wool_white', 'coal'],
};

const toolsOf = tier => ['pickaxe', 'axe', 'shovel', 'sword'].map(t => tier + '_' + t);

// `name` is what the player reads: "You remember woodworking".
export const GROUPS = [
  {
    key: 'woodworking', name: 'woodworking',
    trigger: ['oak_planks', 'birch_planks', 'pine_planks'],
    keys: ['stick', 'crafting_table', 'chest', 'sign', ...toolsOf('wood')],
    hint: 'Craft any planks to remember woodworking.',
  },
  {
    key: 'stoneworking', name: 'stoneworking',
    trigger: ['cobblestone'],
    keys: [...toolsOf('stone'), 'furnace', 'stone_bricks'],
    hint: 'Mine stone with a wooden pickaxe to remember stoneworking.',
  },
  {
    key: 'ironworking', name: 'ironworking',
    trigger: ['iron_ingot'],
    keys: [...toolsOf('iron'), 'iron_block', 'lantern'],
    hint: 'Craft an iron ingot to remember ironworking.',
  },
  {
    key: 'goldworking', name: 'goldworking',
    trigger: ['gold_ingot'],
    keys: toolsOf('gold'),
    hint: 'Craft a gold ingot to remember goldworking.',
  },
  {
    key: 'diamond', name: 'diamond crafting',
    trigger: ['diamond'],
    keys: [...toolsOf('diamond'), 'diamond_block'],
    hint: 'Mine diamond ore with an iron pickaxe to remember diamond crafting.',
  },
];

// How to remember each collected item. One plain, specific sentence (or two), no em dash.
const COLLECT_HINTS = {
  grass: 'Dig the grassy ground in the meadow. Your hands are enough.',
  dirt: 'Dig into any grassy ground. Soil comes up with it.',
  sand: 'Dig the pale sand around the lake or along the beaches.',
  gravel: 'Dig the pebbly grey patches by the lake or on the sea floor.',
  clay: 'Dig the smooth grey clay on the lake bed. The cabin roof is made of it too.',
  snow: 'Climb the mountain to the northwest. Snow lies on the highest peaks.',
  path: 'Dig up the worn path that runs from the cabin door toward the lake.',
  oak_log: 'Hold left click on an oak tree in the meadow or the forest.',
  birch_log: 'Hold left click on a pale birch tree in the grove to the southeast.',
  pine_log: 'Hold left click on a tall pine in the highlands to the northwest.',
  oak_leaves: 'Pull leaves from any oak tree. Your hands are enough.',
  birch_leaves: 'Pull leaves from a birch tree in the grove to the southeast.',
  pine_leaves: 'Pull needles from a pine tree in the highlands to the northwest.',
  flower_red: 'Pick a red flower in the meadow or the oak forest.',
  flower_yellow: 'Pick a yellow flower in the meadow or the birch grove.',
  flower_blue: 'Pick a blue flower in the meadow or the birch grove.',
  flower_white: 'Pick a white flower in the meadow or the oak forest.',
  tall_grass: 'Pull up tall grass in the meadow.',
  pumpkin: 'Look for pumpkins in the cabin garden or at the edge of the oak forest.',
  hay_bale: 'Hay bales sit beside the cabin. Break one with your hands.',
  stone: 'Mine bare grey stone with a wooden pickaxe. The boulders near the cabin are a good start.',
  cobblestone: 'Mine stone with a wooden pickaxe and it comes loose as cobblestone.',
  sandstone: 'Dig under the beach sand on the coast, then mine the sandstone with a wooden pickaxe.',
  coal_ore: 'Look for dark-flecked stone on rocks near the cabin and in caves. Mine it with any pickaxe.',
  iron_ore: 'Peach-flecked stone in caves and cliffs. It needs a stone pickaxe.',
  gold_ore: 'Golden flecks deep in the caves. It needs an iron pickaxe.',
  diamond_ore: 'Pale blue gems deep in the caves, below the other ores. It needs an iron pickaxe.',
  coal: 'Mine coal ore with any pickaxe.',
  raw_iron: 'Mine iron ore with a stone pickaxe.',
  raw_gold: 'Mine gold ore with an iron pickaxe.',
  diamond: 'Mine diamond ore with an iron pickaxe.',
  wool_white: 'Gently hit a sheep.',
  leather: 'Cows leave leather behind when you defeat them.',
  crafting_table: 'Craft any planks to remember woodworking, or take the one inside the cabin.',
  chest: 'Craft any planks to remember woodworking, or take the one inside the cabin.',
};

// What crafting makes, as the player would say it ("then craft torches here").
const CRAFT_NOUN = {
  oak_planks: 'planks', birch_planks: 'birch planks', pine_planks: 'pine planks', bookshelf: 'a bookshelf',
  torch: 'torches', coal_block: 'a block of coal', iron_ingot: 'iron ingots', gold_ingot: 'gold ingots',
  glass: 'glass', bricks: 'bricks', gold_block: 'a block of gold',
  wool_red: 'red wool', wool_yellow: 'yellow wool', wool_blue: 'blue wool', wool_pink: 'pink wool',
  wool_purple: 'purple wool', wool_green: 'green wool', wool_charcoal: 'charcoal wool',
};
// Extra ways to remember a craftable item.
const CRAFT_ALSO = {
  wool_red: 'Red sheep give it too.', wool_yellow: 'Yellow sheep give it too.', wool_blue: 'Blue sheep give it too.',
  wool_pink: 'Pink sheep give it too.', wool_charcoal: 'Charcoal sheep give it too.',
};
// Ingredients as they read in a sentence ("Remember an oak log").
const INGREDIENT = {
  oak_log: 'an oak log', birch_log: 'a birch log', pine_log: 'a pine log', stick: 'a stick', coal: 'coal',
  raw_iron: 'raw iron', raw_gold: 'raw gold', furnace: 'a furnace', sand: 'sand', clay: 'clay',
  gold_ingot: 'a gold ingot', oak_planks: 'oak planks', leather: 'leather', wool_white: 'white wool', flower_red: 'a red flower', flower_yellow: 'a yellow flower',
  flower_blue: 'a blue flower', flower_white: 'a white flower', oak_leaves: 'oak leaves',
};

const listWords = words => (words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]);
const COLLECTED = new Set(COLLECT);
const GROUP_OF = new Map();
for (const g of GROUPS) for (const k of g.keys) GROUP_OF.set(k, g);
const TRIGGERS = new Map();
for (const g of GROUPS) for (const k of g.trigger) TRIGGERS.set(k, (TRIGGERS.get(k) || []).concat(g));

export const needsFor = key => (CRAFTS[key] ? CRAFTS[key].slice() : []);
export const groupOf = key => GROUP_OF.get(key) || null;

// The ingredients of `key` that `player` does not remember yet.
export function missingFor(player, key) {
  return needsFor(key).filter(k => !player || !player.unlocked.has(k));
}

export function stateOf(player, key) {
  if (!items.has(key)) return 'locked';
  if (player.unlocked.has(key)) return 'unlocked';
  const needs = CRAFTS[key];
  return needs && needs.every(k => player.unlocked.has(k)) ? 'craftable' : 'locked';
}

// How to remember `key`. With a player, craft hints name only the ingredients still missing.
export function hintFor(key, player) {
  if (COLLECT_HINTS[key]) return COLLECT_HINTS[key];
  if (CRAFTS[key]) {
    const missing = player ? missingFor(player, key) : needsFor(key);
    const make = 'craft ' + CRAFT_NOUN[key] + ' here.';
    const main = missing.length ? 'Remember ' + listWords(missing.map(k => INGREDIENT[k] || items.nameOf(k).toLowerCase())) + ', then ' + make
      : 'You remember everything it needs. Click to ' + make.replace(' here.', '.');
    return CRAFT_ALSO[key] ? main + ' ' + CRAFT_ALSO[key] : main;
  }
  const g = GROUP_OF.get(key);
  if (g) return g.hint;
  return '';
}

export function createMemories(game) {
  const bus = game.bus;

  // Remember `key` (and anything it brings back). Returns true if it was new.
  // `stats` collects what changed so the caller can emit inventory:changed once.
  function learn(player, key, source, toSatchel, stats) {
    if (!items.has(key) || player.unlocked.has(key)) return false;
    player.unlocked.add(key);
    let slot = -1;
    if (toSatchel && !player.inventory.has(key)) {
      // made or taken from a chest: straight to hand; gathered: packed, never into an empty hand
      slot = stats.hand ? player.inventory.toHand(key) : player.inventory.add(key);
      if (slot >= 0) stats.added++;
    }
    stats.learned.push(key);
    bus.emit('item:unlocked', { id: player.id, key, source, slot });
    for (const g of TRIGGERS.get(key) || []) {
      const keys = g.keys.filter(k => learn(player, k, 'group', false, stats));
      if (keys.length) bus.emit('memory:group', { id: player.id, group: g.key, name: g.name, keys });
    }
    return true;
  }

  const memories = {
    // Remember harvested things. New memories go into the satchel (first empty hotbar slot, then the
    // satchel, never an empty hand); things already remembered are left alone, so a slot you let go stays
    // empty. With info.hand (a thing taken from a chest) a new memory comes to hand instead.
    collect(player, keys, info = {}) {
      if (!player || !keys) return [];
      const stats = { learned: [], added: 0, hand: !!info.hand };
      const source = info.source || 'block', sel = player.inventory.selected;
      for (const key of keys) learn(player, key, source, true, stats);
      if (stats.added) bus.emit('inventory:changed', { id: player.id });
      if (player.inventory.selected !== sel) bus.emit('inventory:selected', { id: player.id, slot: player.inventory.selected });
      return stats.learned;
    },

    // Make `key` with one click. The thing you made comes to hand.
    craft(player, key) {
      if (!player || stateOf(player, key) !== 'craftable') return false;
      const stats = { learned: [], added: 0, hand: true }, sel = player.inventory.selected;
      learn(player, key, 'craft', true, stats);
      bus.emit('inventory:changed', { id: player.id });
      if (player.inventory.selected !== sel) bus.emit('inventory:selected', { id: player.id, slot: player.inventory.selected });
      if (player === game.localPlayer && game.audio) game.audio.play('craft');
      return true;
    },

    canCraft: (player, key) => !!player && stateOf(player, key) === 'craftable',
    state: (player, key) => stateOf(player, key),
    hintFor,
    needsFor,
    missingFor,
    groupOf,
    isCollected: key => COLLECTED.has(key),
    GROUPS,
    CRAFTS,
  };
  return memories;
}
