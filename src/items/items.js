// The item registry: every block you can hold, plus materials and tools. Pure data and lookups (no DOM,
// no three.js) so node can test it. Items never run out and never stack; a key is all a slot holds.
//
// Item def: { key, name, kind: 'block' | 'material' | 'tool', category, blockId?, tool?: {type, material, tier, speed} }
// ITEMS is in catalog order: by CATEGORIES, then registry order inside each category.
import { BLOCKS, TOOL_SPEED } from '../world/blocks.js';

export const CATEGORIES = [
  { key: 'nature', name: 'Nature' },
  { key: 'building', name: 'Building' },
  { key: 'wool', name: 'Wool' },
  { key: 'ore', name: 'Ores & metals' },
  { key: 'light', name: 'Light' },
  { key: 'furniture', name: 'Furniture' },
  { key: 'tools', name: 'Tools' },
  { key: 'materials', name: 'Materials' },
];

// paper is the story's work, never a memory; ice and the bouncy castle are parkour course blocks
const NOT_ITEMS = new Set(['water', 'deep_stone', 'paper', 'ice', 'bounce']);

export const MATERIALS = [
  ['stick', 'Stick'],
  ['coal', 'Coal'],
  ['raw_iron', 'Raw Iron'],
  ['iron_ingot', 'Iron Ingot'],
  ['raw_gold', 'Raw Gold'],
  ['gold_ingot', 'Gold Ingot'],
  ['diamond', 'Diamond'],
  ['leather', 'Leather'],
];

// Tool materials, in catalog order. tier = what it can harvest (blocks.js `tier`); speed = mining speed.
// Gold mines fastest of all but only harvests what wood can.
export const TOOL_MATERIALS = [
  { key: 'wood', name: 'Wooden', tier: 1, speed: TOOL_SPEED[1] },
  { key: 'stone', name: 'Stone', tier: 2, speed: TOOL_SPEED[2] },
  { key: 'iron', name: 'Iron', tier: 3, speed: TOOL_SPEED[3] },
  { key: 'gold', name: 'Golden', tier: 1, speed: 12 },
  { key: 'diamond', name: 'Diamond', tier: 4, speed: TOOL_SPEED[4] },
];
export const TOOL_TYPES = [
  { key: 'pickaxe', name: 'Pickaxe' },
  { key: 'axe', name: 'Axe' },
  { key: 'shovel', name: 'Shovel' },
  { key: 'sword', name: 'Sword' },
];

// Melee damage by tool type and material. Anything else (or an empty hand) hits for 1.
const DAMAGE = {
  sword: { wood: 4, gold: 4, stone: 5, iron: 6, diamond: 7 },
  axe: { wood: 3, gold: 3, stone: 4, iron: 5, diamond: 6 },
  pickaxe: { wood: 2, gold: 2, stone: 3, iron: 4, diamond: 5 },
  shovel: { wood: 2, gold: 2, stone: 2, iron: 3, diamond: 4 },
};

function build() {
  const list = [];
  for (const b of BLOCKS) {
    if (!b || b.render === 'none' || !b.breakable || NOT_ITEMS.has(b.key)) continue;
    list.push({ key: b.key, name: b.name, kind: 'block', blockId: b.id, category: b.category });
  }
  for (const m of TOOL_MATERIALS) for (const ty of TOOL_TYPES) {
    const tool = Object.freeze({ type: ty.key, material: m.key, tier: m.tier, speed: m.speed });
    list.push({ key: m.key + '_' + ty.key, name: m.name + ' ' + ty.name, kind: 'tool', category: 'tools', tool });
  }
  for (const [key, name] of MATERIALS) list.push({ key, name, kind: 'material', category: 'materials' });
  const order = new Map(CATEGORIES.map((c, i) => [c.key, i]));
  return list
    .map((it, i) => ({ it, i }))
    .sort((a, b) => (order.get(a.it.category) - order.get(b.it.category)) || (a.i - b.i))
    .map(({ it }) => Object.freeze(it));
}

const ITEMS = build();
const BY_KEY = new Map(ITEMS.map(it => [it.key, it]));

export const items = {
  ITEMS,
  CATEGORIES,
  get: key => BY_KEY.get(key) || null,
  has: key => BY_KEY.has(key),
  nameOf: key => (BY_KEY.get(key) || { name: '' }).name,
  categoryName: cat => (CATEGORIES.find(c => c.key === cat) || { name: '' }).name,
  blockOf(key) {
    const it = BY_KEY.get(key);
    return it && it.kind === 'block' ? it.blockId : null;
  },
  itemOfBlock(blockId) {
    const b = BLOCKS[blockId];
    return b && BY_KEY.has(b.key) ? b.key : null;
  },
  toolOf(key) {
    const it = BY_KEY.get(key);
    if (!it || it.kind !== 'tool') return null;
    return { type: it.tool.type, tier: it.tool.tier, speed: it.tool.speed };
  },
  damageOf(key) {
    const it = BY_KEY.get(key);
    if (!it || it.kind !== 'tool') return 1;
    return DAMAGE[it.tool.type][it.tool.material];
  },
};
