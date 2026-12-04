// Block registry: the single source of truth for every block's look, physics, light and harvesting.
// Ids are stored in Uint8Arrays and saved to disk: NEVER renumber an existing id. Append new blocks at the end.
//
// Fields
//   id, key, name
//   render      'none' | 'cube' | 'glass' | 'water' | 'cross' | 'torch' | 'lantern' | 'sign'
//               cube = full opaque cube; glass = transparent cube (transparent pass);
//               water = top surface only, transparent; cross = small decoration (flowers, tall grass);
//               torch / lantern = small emissive models built by the mesher; sign = a post with a
//               plank board (players write on it; the text is drawn by the notes overlay).
//   opaque      hides the neighbour's touching face (meshing) - true only for 'cube'
//   solid       collides with bodies
//   lightBlock  stops light completely
//   lightFilter extra light lost when light passes through (0..15) for non-blocking blocks
//   emit        block light emitted (0..15)
//   colors      { top, side, bottom } sRGB hex; sideTop = colour at the top edge of side faces (grass turf)
//   accent      sRGB hex used by surface patterns (ore flecks, mortar, book spines ...)
//   kinds       { top, side, bottom } surface pattern ids, see PATTERN below
//   hardness    seconds to break with the right tool type at tier 0 (bare hand); Infinity = unbreakable
//   tool        'pickaxe' | 'axe' | 'shovel' | null (null: every tool breaks it at hand speed)
//   tier        minimum tool tier that HARVESTS it (0 hand, 1 wood or gold, 2 stone, 3 iron, 4 diamond)
//   drops       item keys remembered when harvested (default [key])
//   replaceable placing a block into this cell overwrites it (air, water, tall grass)
//   sound       material sound family for audio: soft sand wood stone clay leaf glass wool metal snow
//   category    inventory catalog group: nature building ore light furniture wool
//   slip        0 = ordinary grip; above 0 the ground is slippery: on it the ground acceleration is scaled
//               by slip and the walking speed raised (ice: src/player/controller.js)
//   bounce      landing on it (not crouched) springs the body back up (the bouncy castle)

export const PATTERN = {
  NONE: 0,
  PLANKS: 1,          // three horizontal boards per face, random end joints
  BARK: 2,            // vertical wavy bark strokes (oak, pine)
  BIRCH: 3,           // short dark horizontal dashes on pale bark
  STONE: 4,           // hairline cracks and sparse speckles
  LEAVES: 5,          // small scalloped "u" marks
  GRASS_TOP: 6,       // short grass tick strokes
  GRASS_SIDE: 7,      // wavy turf line near the top edge
  TILES: 8,           // offset roof-tile rows
  SAND: 9,            // fine stipple
  RINGS: 10,          // concentric growth rings (log tops)
  SNOW: 11,           // almost bare, a few soft sparkle dots
  DIRT: 12,           // sparse stipple
  PATH: 13,           // denser stipple, a few pebble outlines
  COBBLE: 14,         // rounded stone cells outlined in ink
  ORE: 15,            // STONE plus clustered flecks in the accent colour
  BRICKS: 16,         // small offset bricks, mortar in accent colour
  STONE_BRICKS: 17,   // two rows of large offset blocks
  GLASS: 18,          // inset frame plus two diagonal glints
  WOOL: 19,           // rows of knit "v" stitches in the accent colour
  GRAVEL: 20,         // pebble circles of varying size
  METAL: 21,          // bevelled inset square, four rivet dots, accent sheen stroke
  TABLE_TOP: 22,      // 2x2 grid with a few tool marks
  BOOKS: 23,          // shelf lines and book spines (accent plus hashed hues)
  HAY: 24,            // horizontal straw strokes with a binding band in accent
  PUMPKIN: 25,        // vertical ribs in accent
  FURNACE: 26,        // cobble with a dark opening and an accent glow line
  CHEST: 27,          // lid seam and a latch in accent
  SANDSTONE: 28,      // horizontal strata lines
  CLAY: 29,           // smooth, a few soft dots
  NEEDLES: 30,        // short diagonal needle strokes (pine leaves)
  COAL_BLOCK: 31,     // dense charcoal scribble
  ICE: 32,            // smooth: a soft sheen, long diagonal glints in accent, faint hairline cracks
  BOUNCE: 33,         // 2 x 2 puffy quilted cushions, stitched seams, a button where they meet
};

export const BLOCKS = [];
export const BLOCK = {};

const DEFAULTS = {
  render: 'cube', opaque: true, solid: true, lightBlock: true, lightFilter: 0, emit: 0,
  colors: null, accent: null, kinds: null, hardness: 1, tool: null, tier: 0, drops: null,
  replaceable: false, sound: 'stone', category: 'building', breakable: true, slip: 0, bounce: false,
};

function def(id, key, name, o) {
  if (BLOCKS[id]) throw new Error('duplicate block id ' + id);
  const b = Object.assign({}, DEFAULTS, o, { id, key, name });
  if (b.render !== 'cube') { b.opaque = false; if (o.lightBlock === undefined) b.lightBlock = false; }
  if (typeof b.colors === 'string') b.colors = { top: b.colors, side: b.colors, bottom: b.colors };
  if (b.colors) { b.colors.top = b.colors.top || b.colors.side; b.colors.bottom = b.colors.bottom || b.colors.side; }
  if (typeof b.kinds === 'number') b.kinds = { top: b.kinds, side: b.kinds, bottom: b.kinds };
  if (!b.kinds) b.kinds = { top: 0, side: 0, bottom: 0 };
  b.kinds.top = b.kinds.top ?? b.kinds.side; b.kinds.bottom = b.kinds.bottom ?? b.kinds.side;
  if (!b.drops) b.drops = b.render === 'none' ? [] : [key];
  BLOCKS[id] = b; BLOCK[key] = b;
  return b;
}

const P = PATTERN;
const soil = { tool: 'shovel', sound: 'soft', category: 'nature' };
const rock = { tool: 'pickaxe', tier: 1, sound: 'stone' };
const wood = { tool: 'axe', sound: 'wood' };
const leaf = { hardness: 0.3, sound: 'leaf', category: 'nature', lightBlock: false, lightFilter: 1 };
const deco = { render: 'cross', solid: false, hardness: 0.05, sound: 'leaf', category: 'nature' };

def(0, 'air', 'Air', { render: 'none', solid: false, breakable: false, replaceable: true, hardness: 0 });
def(1, 'grass', 'Grass', { ...soil, hardness: 0.6, colors: { top: '#8fbf6a', side: '#a07b58', sideTop: '#86ad60', bottom: '#a07a58' }, kinds: { top: P.GRASS_TOP, side: P.GRASS_SIDE, bottom: P.DIRT }, drops: ['grass', 'dirt'] });
def(2, 'dirt', 'Soil', { ...soil, hardness: 0.5, colors: '#a07a58', kinds: P.DIRT });
def(3, 'stone', 'Stone', { ...rock, hardness: 2.0, colors: '#aaaba4', kinds: P.STONE, category: 'nature', drops: ['stone', 'cobblestone'] });
def(4, 'cobblestone', 'Cobblestone', { ...rock, hardness: 2.0, colors: '#9d9e98', accent: '#85867f', kinds: P.COBBLE });
def(5, 'sand', 'Sand', { ...soil, hardness: 0.5, colors: '#e6d6a8', kinds: P.SAND, sound: 'sand' });
def(6, 'gravel', 'Gravel', { ...soil, hardness: 0.6, colors: '#a59e94', accent: '#8a837a', kinds: P.GRAVEL, sound: 'sand' });
def(7, 'clay', 'Clay', { ...soil, hardness: 0.6, colors: '#b7bcc4', kinds: P.CLAY, sound: 'clay' });
def(8, 'water', 'Water', { render: 'water', solid: false, breakable: false, replaceable: true, lightFilter: 2, colors: '#6aa7c4', hardness: Infinity, sound: 'soft', category: 'nature', drops: [] });
def(9, 'oak_log', 'Oak Log', { ...wood, hardness: 2.0, colors: { top: '#bf9a6c', side: '#8c6a4c' }, kinds: { top: P.RINGS, side: P.BARK }, category: 'nature' });
def(10, 'oak_leaves', 'Oak Leaves', { ...leaf, colors: '#5f9a55', kinds: P.LEAVES });
def(11, 'oak_planks', 'Oak Planks', { ...wood, hardness: 1.5, colors: '#cc9d66', kinds: P.PLANKS });
def(12, 'birch_log', 'Birch Log', { ...wood, hardness: 2.0, colors: { top: '#cfb88f', side: '#ebe4d4' }, accent: '#4a4038', kinds: { top: P.RINGS, side: P.BIRCH }, category: 'nature' });
def(13, 'birch_leaves', 'Birch Leaves', { ...leaf, colors: '#9cc46c', kinds: P.LEAVES });
def(14, 'birch_planks', 'Birch Planks', { ...wood, hardness: 1.5, colors: '#e0c89a', kinds: P.PLANKS });
def(15, 'pine_log', 'Pine Log', { ...wood, hardness: 2.0, colors: { top: '#a88763', side: '#6b4f3a' }, kinds: { top: P.RINGS, side: P.BARK }, category: 'nature' });
def(16, 'pine_leaves', 'Pine Needles', { ...leaf, colors: '#4f7d5a', kinds: P.NEEDLES });
def(17, 'pine_planks', 'Pine Planks', { ...wood, hardness: 1.5, colors: '#a8794f', kinds: P.PLANKS });
def(18, 'snow', 'Snow', { ...soil, hardness: 0.3, colors: '#f3f1ea', kinds: P.SNOW, sound: 'snow' });
def(19, 'coal_ore', 'Coal Ore', { ...rock, hardness: 2.5, colors: '#aaaba4', accent: '#353434', kinds: P.ORE, category: 'ore', drops: ['coal_ore', 'coal'] });
def(20, 'iron_ore', 'Iron Ore', { ...rock, tier: 2, hardness: 3.0, colors: '#aaaba4', accent: '#d8a27e', kinds: P.ORE, category: 'ore', drops: ['iron_ore', 'raw_iron'] });
def(21, 'gold_ore', 'Gold Ore', { ...rock, tier: 3, hardness: 3.0, colors: '#aaaba4', accent: '#f2c94c', kinds: P.ORE, category: 'ore', drops: ['gold_ore', 'raw_gold'] });
def(22, 'diamond_ore', 'Diamond Ore', { ...rock, tier: 3, hardness: 3.5, colors: '#aaaba4', accent: '#7fe3e6', kinds: P.ORE, category: 'ore', drops: ['diamond_ore', 'diamond'] });
def(23, 'iron_block', 'Block of Iron', { ...rock, tier: 2, hardness: 3.0, colors: '#d9d6cf', accent: '#b9b4aa', kinds: P.METAL, sound: 'metal', category: 'ore' });
def(24, 'gold_block', 'Block of Gold', { ...rock, tier: 3, hardness: 3.0, colors: '#f2cd5c', accent: '#d9a93a', kinds: P.METAL, sound: 'metal', category: 'ore' });
def(25, 'diamond_block', 'Block of Diamond', { ...rock, tier: 3, hardness: 3.5, colors: '#a8ecec', accent: '#6cc9cc', kinds: P.METAL, sound: 'metal', category: 'ore' });
def(26, 'coal_block', 'Block of Coal', { ...rock, hardness: 2.5, colors: '#3e3b39', accent: '#2b2927', kinds: P.COAL_BLOCK, category: 'ore' });
def(27, 'stone_bricks', 'Stone Bricks', { ...rock, hardness: 2.0, colors: '#a4a59f', accent: '#8c8d87', kinds: P.STONE_BRICKS });
def(28, 'bricks', 'Bricks', { ...rock, hardness: 2.0, colors: '#b5654b', accent: '#e8d8c4', kinds: P.BRICKS, sound: 'clay' });
def(29, 'sandstone', 'Sandstone', { ...rock, hardness: 1.0, colors: '#e2cf9e', accent: '#c9b27f', kinds: P.SANDSTONE, category: 'nature' });
def(30, 'glass', 'Glass', { render: 'glass', hardness: 0.4, colors: '#dfeef2', kinds: P.GLASS, sound: 'glass' });
def(31, 'lantern', 'Lantern', { render: 'lantern', solid: false, hardness: 0.4, emit: 15, colors: '#ffd27a', accent: '#4a3323', sound: 'glass', category: 'light' });
def(32, 'torch', 'Torch', { render: 'torch', solid: false, hardness: 0.05, emit: 13, colors: '#8c6a4c', accent: '#ffcf6a', sound: 'wood', category: 'light' });
def(33, 'flower_red', 'Red Flower', { ...deco, colors: '#e4675a', accent: '#5b8f45' });
def(34, 'flower_yellow', 'Yellow Flower', { ...deco, colors: '#f6d55c', accent: '#5b8f45' });
def(35, 'flower_blue', 'Blue Flower', { ...deco, colors: '#7f9be0', accent: '#5b8f45' });
def(36, 'flower_white', 'White Flower', { ...deco, colors: '#f4f0e4', accent: '#5b8f45' });
def(37, 'tall_grass', 'Tall Grass', { ...deco, colors: '#79a957', replaceable: true });
def(38, 'crafting_table', 'Crafting Table', { ...wood, hardness: 1.5, colors: { top: '#c99a62', side: '#b8875a' }, accent: '#6b4f3a', kinds: { top: P.TABLE_TOP, side: P.PLANKS, bottom: P.PLANKS }, category: 'furniture' });
def(39, 'furnace', 'Furnace', { ...rock, hardness: 2.5, colors: { top: '#9d9e98', side: '#9d9e98' }, accent: '#f29a4b', kinds: { top: P.COBBLE, side: P.FURNACE }, category: 'furniture' });
def(40, 'chest', 'Chest', { ...wood, hardness: 1.5, colors: { top: '#c08c57', side: '#b9844f' }, accent: '#e2c27a', kinds: { top: P.PLANKS, side: P.CHEST }, category: 'furniture' });
def(41, 'bookshelf', 'Bookshelf', { ...wood, hardness: 1.5, colors: { top: '#cc9d66', side: '#b98a58' }, accent: '#7a4a3a', kinds: { top: P.PLANKS, side: P.BOOKS }, category: 'furniture' });
def(42, 'hay_bale', 'Hay Bale', { hardness: 0.5, colors: { top: '#e8cc6c', side: '#e3c35f' }, accent: '#b8962f', kinds: P.HAY, sound: 'leaf', category: 'nature' });
def(43, 'pumpkin', 'Pumpkin', { ...wood, hardness: 0.8, colors: { top: '#d9893f', side: '#e88a3a' }, accent: '#c46a22', kinds: P.PUMPKIN, category: 'nature' });
def(44, 'wool_white', 'White Wool', { hardness: 0.6, colors: '#f2eee6', accent: '#d8d1c3', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(45, 'wool_red', 'Red Wool', { hardness: 0.6, colors: '#d96556', accent: '#b44a3e', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(46, 'wool_yellow', 'Yellow Wool', { hardness: 0.6, colors: '#f2cf5b', accent: '#cfa93a', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(47, 'wool_green', 'Green Wool', { hardness: 0.6, colors: '#7fb36a', accent: '#5f9150', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(48, 'wool_blue', 'Blue Wool', { hardness: 0.6, colors: '#6f8fd6', accent: '#5370b5', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(49, 'wool_purple', 'Purple Wool', { hardness: 0.6, colors: '#9c7cc9', accent: '#7c5ea8', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(50, 'wool_pink', 'Pink Wool', { hardness: 0.6, colors: '#f0a3b8', accent: '#d07f96', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(51, 'wool_charcoal', 'Charcoal Wool', { hardness: 0.6, colors: '#4d4a4a', accent: '#363434', kinds: P.WOOL, sound: 'wool', category: 'wool' });
def(52, 'path', 'Worn Path', { ...soil, hardness: 0.5, colors: { top: '#c9ad7f', side: '#a07a58' }, kinds: { top: P.PATH, side: P.DIRT } });
def(53, 'deep_stone', 'Deep Stone', { colors: '#6f6f6b', kinds: P.STONE, hardness: Infinity, breakable: false, drops: [], category: 'nature' });
def(54, 'sign', 'Sign', { render: 'sign', solid: false, hardness: 1.0, tool: 'axe', colors: '#cc9d66', accent: '#8c6a4c', kinds: P.PLANKS, sound: 'wood', category: 'furniture' });
// The story's work: a ream of paper on the desk (docs/STORY.md). Breaking it remembers nothing.
// Its sides reuse the sandstone strata as the edges of stacked sheets; the top is a blank sheet.
def(55, 'paper', 'Paper Stack', { hardness: 0.2, tool: null, colors: { top: '#fbf9f3', side: '#f1ede4' }, accent: '#d9d2c3', kinds: { top: P.NONE, side: P.SANDSTONE, bottom: P.NONE }, drops: [], sound: 'leaf', category: 'furniture' });
// Parkour course blocks (never items, see NOT_ITEMS in src/items/items.js). Ice is slippery: slow to speed
// up, slow to stop, faster on top, and a run off it carries its speed through the air. The bouncy castle
// springs you back up when you land on it (crouch to land softly).
def(56, 'ice', 'Ice', { hardness: 0.5, colors: '#96c9e6', accent: '#f4fbfe', kinds: P.ICE, sound: 'glass', category: 'nature', slip: 0.1 });
def(57, 'bounce', 'Bouncy Castle', { hardness: 0.6, colors: '#ee7d9a', accent: '#f8b7c8', kinds: P.BOUNCE, sound: 'wool', category: 'wool', bounce: true });

export const AIR = 0;
export const WATER = BLOCK.water.id;
export const TOOL_SPEED = [1, 2, 4, 6, 9];   // by tier: hand, wood, stone, iron, diamond (gold tools: tier 1, speed 12)

// How long breaking takes and whether it is harvested (remembered).
// tool: { type: 'pickaxe'|'axe'|'shovel'|'sword', tier: 1..4, speed? } or null for an empty hand / non-tool item.
// speed overrides TOOL_SPEED[tier] (gold tools harvest like wood but mine fastest).
export function breakInfo(block, tool) {
  if (!block || !block.breakable) return { time: Infinity, harvest: false };
  const rightType = !!(tool && block.tool && tool.type === block.tool);
  const tier = rightType ? tool.tier : 0;
  const harvest = block.tier === 0 || (rightType && tier >= block.tier);
  let time = block.hardness / (rightType ? (tool.speed || TOOL_SPEED[tier]) : 1);
  if (!harvest) time *= 3;
  return { time: Math.max(0.05, time), harvest };
}

export const isTargetable = id => id !== AIR && id !== WATER;
