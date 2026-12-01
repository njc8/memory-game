// How the story knows what you did. Pure JS (no DOM, no three.js): every check takes a world, a body,
// a player or a few numbers, so the story engine (story.js) stays thin and node tests can feed it.
//
//   chapters   the five goals of docs/STORY.md: a log remembered, a pickaxe in your hand, a light inside
//              a roofed space you built (`sheltered`), alive at dawn (`createDawnWatch`), something that
//              shines remembered
//   old house  story v3, chapter 3: sketched cells left to fill (`sketchLeft`), a place inside a box of
//              whole cells (`insideBox`), a light you placed inside it (`lightInside`)
//   notebook  the twelve things you used to do as a kid ("Things to do" after the ending): the v1 play list
//
// "Placed by a player" means the cell is in world.edits with the block that is there now (every gameplay
// change goes through world.set, which records it). Paper never counts as placed.
import { BLOCKS, BLOCK, AIR, WATER } from '../world/blocks.js';

// ================================================================ the five chapters

export const LOGS = ['oak_log', 'birch_log', 'pine_log'];
// Remembering any of these ends chapter 5 ("iron or diamond is remembered").
export const SHINES = ['raw_iron', 'iron_ore', 'iron_ingot', 'diamond', 'diamond_ore'];

const has = (player, keys) => !!(player && player.unlocked && keys.some(k => player.unlocked.has(k)));
// Chapter 1: a log is remembered.
export const rememberedLog = player => has(player, LOGS);
// Chapter 5: iron or diamond is remembered.
export const foundShine = player => has(player, SHINES);
// Chapter 2: a pickaxe is in your hand (any pickaxe: a wooden one is the only one you can have by then).
export function holdsPickaxe(player) {
  const inv = player && player.inventory;
  const key = inv && typeof inv.held === 'function' ? inv.held() : null;
  return typeof key === 'string' && key.endsWith('_pickaxe');
}

// The blocks that light a shelter.
export const lightIds = () => ['torch', 'lantern'].filter(k => BLOCK[k]).map(k => BLOCK[k].id);
const solidAt = (world, x, y, z) => { const b = BLOCKS[world.get(x, y, z)]; return !!(b && b.solid); };

// Chapter 3: "a torch is placed inside a roofed space you built". The light at x,y,z (a torch or lantern
// you placed) counts when all four hold:
//   roof    the first solid block straight above it, within `roof` cells, was placed by a player (so the
//           cabin, a cave or a tree never count: you built the roof)
//   cover   at least `cover` of the 9 columns around it (3 x 3) have a solid block within `roof` cells above
//           its height: the roof covers a room, not one block over a torch
//   walls   of 8 rays (4 straight, 4 diagonal) at its height and one above, at least `walls` hit a solid
//           block within `reach` cells; a doorway or a window leaves one or two open, a lean-to leaves 3+.
//           A diagonal ray also stops where it would squeeze between two solid blocks (walls without corners)
//   built   at least `placed` solid blocks placed by a player within `box` cells around it
// Returns {ok, roof, cover, walls, placed} so tests and debugging can see which part failed.
export function sheltered(world, x, y, z, R = RULES.shelter) {
  const out = { ok: false, roof: false, cover: 0, walls: 0, placed: 0 };
  const id = world.get(x, y, z);
  if (!lightIds().includes(id) || !isPlaced(world, x, y, z)) return out;
  for (let k = 1; k <= R.roof; k++) {
    if (!solidAt(world, x, y + k, z)) continue;
    out.roof = isPlaced(world, x, y + k, z);
    break;
  }
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    for (let k = 1; k <= R.roof; k++) if (solidAt(world, x + dx, y + k, z + dz)) { out.cover++; break; }
  }
  for (const [dx, dz] of RAYS) {
    let hit = false;
    for (const hy of [y, y + 1]) {
      let cx = x, cz = z;
      for (let k = 1; k <= R.reach && !hit; k++) {
        if (dx && dz && solidAt(world, cx + dx, hy, cz) && solidAt(world, cx, hy, cz + dz)) hit = true;
        cx += dx; cz += dz;
        if (solidAt(world, cx, hy, cz)) hit = true;
      }
      if (hit) break;
    }
    if (hit) out.walls++;
  }
  const b = R.box;
  for (let yy = y - 1; yy <= y + R.roof + 1; yy++) for (let zz = z - b; zz <= z + b; zz++) for (let xx = x - b; xx <= x + b; xx++) {
    if (isPlaced(world, xx, yy, zz) && solidAt(world, xx, yy, zz)) out.placed++;
  }
  out.ok = out.roof && out.cover >= R.cover && out.walls >= R.walls && out.placed >= R.placed;
  return out;
}
const RAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Every light a player placed (scanning world.edits): where a resumed chapter 3 looks first.
export function placedLights(world) {
  const ids = lightIds(), out = [], plane = world.sx * world.sz;
  for (const [i, id] of world.edits) {
    if (!ids.includes(id) || world.data[i] !== id) continue;
    const y = Math.floor(i / plane), r = i % plane;
    out.push({ x: r % world.sx, y, z: Math.floor(r / world.sx) });
  }
  return out;
}

// ---------------------------------------------------------------- the old house (story v3, chapter 3)
// What the step line and the chapter's end ask about the kid's house (places.house, lane W). Lane J.

// How many of the sketched cells ([{x, y, z}], places.house.sketch) are still air: the pencil outlines
// left to fill. A cell holding anything at all counts as filled (the player may use any block).
export function sketchLeft(world, sketch) {
  if (!Array.isArray(sketch)) return 0;
  let n = 0;
  for (const c of sketch) if (c && world.get(c.x, c.y, c.z) === AIR) n++;
  return n;
}

// Is this place (feet, a point, or a cell) inside the box? A box is whole cells, inclusive at both ends,
// like every box the generator hands out (places.house.inside): inside while x0 <= floor(x) <= x1, and
// the same for y and z. A box without y0 / y1 (a footprint) is as tall as the world.
export function insideBox(pos, box) {
  if (!pos || !box) return false;
  const x = Math.floor(pos.x), y = Math.floor(pos.y + 0.01), z = Math.floor(pos.z);
  if (!(x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1)) return false;
  return (box.y0 === undefined || y >= box.y0) && (box.y1 === undefined || y <= box.y1);
}

// Chapter 3's "lit": is there a torch or lantern inside the box? With placedOnly (the default, and what
// the story asks) only a light a player placed counts, never one the world was generated with.
export function lightInside(world, box, placedOnly = true) {
  if (!box) return false;
  if (placedOnly) return placedLights(world).some(L => insideBox(L, box));
  const ids = lightIds();
  const y0 = box.y0 === undefined ? 0 : box.y0, y1 = box.y1 === undefined ? world.sy - 1 : box.y1;
  for (let y = y0; y <= y1; y++) for (let z = box.z0; z <= box.z1; z++) for (let x = box.x0; x <= box.x1; x++) {
    if (ids.includes(world.get(x, y, z))) return true;
  }
  return false;
}

// Chapter 4: alive at dawn after the night. Once the night has been seen and the morning comes, the
// chapter ends the moment you are alive: a player who loses the thread just before dawn wakes up into it.
export function createDawnWatch(R = RULES.dawn) {
  let saw = false, dawn = false;
  const morning = t => t >= R.from || t < R.until;
  return {
    get sawNight() { return saw; },
    get reachedDawn() { return dawn; },
    // s: {t, phase ('day'|'dusk'|'night'|'dawn'), alive}
    step(s) {
      if (s.phase === 'night') saw = true;
      else if (saw && morning(s.t)) dawn = true;
      return dawn && !!s.alive;
    },
    toJSON: () => ({ saw, dawn }),
    fromJSON(o) { saw = !!(o && o.saw); dawn = !!(o && o.dawn); },
  };
}

// ================================================================ the notebook ("Things to do")

// Display order (docs/PHASE2.md). mountain_top replaces "play with someone", which needs multiplayer.
export const ITEM_IDS = [
  'punch_tree', 'bad_house', 'name_sheep', 'sunset', 'first_night', 'dig_down',
  'tower', 'high_dive', 'get_lost', 'diamonds', 'mountain_top', 'pretty_thing',
];

// Every number a trigger uses, in one place.
export const RULES = {
  house: { blocks: 15, span: 7 },        // 15 placed blocks inside one 7 x 7 x 7 box (pairwise within 6)
  sunset: { from: 0.52, until: 0.70, sunset: 2 / 3, seconds: 45, drift: 4, sky: 10 },
  morning: { from: 0.96, until: 0.1 },   // "dawn": the dawn phase and the first moments of the new day
  dig: { depth: 12 },
  tower: { y: 60 },
  dive: { fall: 8 },
  lost: { distance: 80 },
  mountain: { y: 64 },
  pretty: { run: 4 },
  shelter: { roof: 4, cover: 5, walls: 6, reach: 8, placed: 6, box: 5 },
  dawn: { from: 0.96, until: 0.2 },
};

// Remembering any of these ticks the item (docs/STORY.md: "an oak, birch or pine log remembered").
export const REMEMBER = {
  punch_tree: ['oak_log', 'birch_log', 'pine_log'],
  diamonds: ['diamond'],
};

// What colour a wool or flower block counts as for pretty_thing (a red flower and red wool are both red).
export const COLOUR_OF = {
  wool_white: 'white', wool_red: 'red', wool_yellow: 'yellow', wool_green: 'green', wool_blue: 'blue',
  wool_purple: 'purple', wool_pink: 'pink', wool_charcoal: 'charcoal',
  flower_red: 'red', flower_yellow: 'yellow', flower_blue: 'blue', flower_white: 'white',
};
const COLOUR_BY_ID = new Map();
for (const key in COLOUR_OF) if (BLOCK[key]) COLOUR_BY_ID.set(BLOCK[key].id, COLOUR_OF[key]);

export const paperId = () => (BLOCK.paper ? BLOCK.paper.id : -1);

// ---------------------------------------------------------------- remembering

// item:unlocked {key} -> the item id it ticks, or null.
export function itemForKey(key) {
  for (const id in REMEMBER) if (REMEMBER[id].includes(key)) return id;
  return null;
}
// block:broken {id, harvest}: harvesting a block remembers its drops, so a harvested log ticks
// punch_tree even when logs were already remembered (say from the cabin's corner posts in the prologue).
export function itemsForHarvest(blockId, harvest) {
  const out = [];
  const b = BLOCKS[blockId];
  if (!harvest || !b || !b.drops) return out;
  for (const id in REMEMBER) if (b.drops.some(k => REMEMBER[id].includes(k))) out.push(id);
  return out;
}

// ---------------------------------------------------------------- placed blocks

export function isPlaced(world, x, y, z) {
  if (!world.inBounds(x, y, z)) return false;
  const i = world.index(x, y, z), e = world.edits.get(i);
  return e !== undefined && e !== AIR && e !== WATER && e === world.data[i] && e !== paperId();
}

// bad_house: is there a box of `span` cells per side that holds the cell x,y,z and at least `blocks`
// placed blocks? (Per-axis distance is what "within 6 blocks of each other" means here: a set of blocks
// is pairwise within 6 on every axis exactly when its bounding box is at most 7 cells wide.)
export function houseCluster(world, x, y, z, opts) {
  return houseClusterBox(world, x, y, z, opts) !== null;
}

// The same question, answered with the box: of the span x span x span boxes that hold the cell x,y,z, the
// one with the most placed blocks, {x0, y0, z0, x1, y1, z1, n} (whole cells, inclusive; n the placed
// blocks in it), if it holds at least `blocks`; else null. Chapter 3 asks it where you have been building.
// One call scans a 13 x 13 x 13 neighbourhood with a prefix sum: about 2200 map lookups.
export function houseClusterBox(world, x, y, z, { blocks = RULES.house.blocks, span = RULES.house.span } = {}) {
  const r = span - 1, n = 2 * r + 1, N = n + 1;
  const S = new Uint16Array(N * N * N);
  const at = (a, b, c) => (c * N + b) * N + a;
  let total = 0;
  for (let c = 1; c <= n; c++) for (let b = 1; b <= n; b++) for (let a = 1; a <= n; a++) {
    const v = isPlaced(world, x - r + a - 1, y - r + b - 1, z - r + c - 1) ? 1 : 0;
    total += v;
    S[at(a, b, c)] = v + S[at(a - 1, b, c)] + S[at(a, b - 1, c)] + S[at(a, b, c - 1)]
      - S[at(a - 1, b - 1, c)] - S[at(a - 1, b, c - 1)] - S[at(a, b - 1, c - 1)] + S[at(a - 1, b - 1, c - 1)];
  }
  if (total < blocks) return null;
  // windows [o, o + r] (1-based prefix coordinates) that contain the centre cell r + 1
  let best = null;
  for (let oc = 1; oc <= r + 1; oc++) for (let ob = 1; ob <= r + 1; ob++) for (let oa = 1; oa <= r + 1; oa++) {
    const a1 = oa + r, b1 = ob + r, c1 = oc + r, a0 = oa - 1, b0 = ob - 1, c0 = oc - 1;
    const sum = S[at(a1, b1, c1)] - S[at(a0, b1, c1)] - S[at(a1, b0, c1)] - S[at(a1, b1, c0)]
      + S[at(a0, b0, c1)] + S[at(a0, b1, c0)] + S[at(a1, b0, c0)] - S[at(a0, b0, c0)];
    if (sum >= blocks && (!best || sum > best.n)) {
      const x0 = x - r + oa - 1, y0 = y - r + ob - 1, z0 = z - r + oc - 1;
      best = { x0, y0, z0, x1: x0 + r, y1: y0 + r, z1: z0 + r, n: sum };
    }
  }
  return best;
}

// The middle of the placed blocks in a box of whole cells ({x0, y0, z0, x1, y1, z1}, inclusive), in
// metres: where "your house" is. Null when nothing in it was placed.
export function placedCentre(world, box) {
  let n = 0, sx = 0, sy = 0, sz = 0;
  for (let y = box.y0; y <= box.y1; y++) for (let z = box.z0; z <= box.z1; z++) for (let x = box.x0; x <= box.x1; x++) {
    if (!isPlaced(world, x, y, z)) continue;
    n++; sx += x + 0.5; sy += y + 0.5; sz += z + 0.5;
  }
  return n ? { x: sx / n, y: sy / n, z: sz / n } : null;
}

// pretty_thing: `run` placed wool or flower blocks in a line (along x, z or y) through x,y,z, every one
// a different colour.
export function prettyRow(world, x, y, z, run = RULES.pretty.run) {
  const colourAt = (a, b, c) => (isPlaced(world, a, b, c) ? COLOUR_BY_ID.get(world.get(a, b, c)) || null : null);
  if (!colourAt(x, y, z)) return false;
  for (const [dx, dy, dz] of [[1, 0, 0], [0, 0, 1], [0, 1, 0]]) {
    const line = [];
    for (let k = -(run - 1); k <= run - 1; k++) line.push(colourAt(x + dx * k, y + dy * k, z + dz * k));
    for (let s = 0; s < run; s++) {
      const win = line.slice(s, s + run);
      if (win.every(Boolean) && new Set(win).size === run) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- where the player stands

// The solid cells under a body that is standing on the ground (one per footprint column).
export function groundCells(world, body) {
  if (!body.onGround) return [];
  const p = body.pos, y = Math.floor(p.y - 0.01), out = [];
  const x0 = Math.floor(p.x - body.hw), x1 = Math.floor(p.x + body.hw - 1e-4);
  const z0 = Math.floor(p.z - body.hw), z1 = Math.floor(p.z + body.hw - 1e-4);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (BLOCKS[world.get(x, y, z)].solid) out.push({ x, y, z });
  }
  return out;
}

// tower: standing on a block you placed at y 60 or higher.
export function onTower(world, body, minY = RULES.tower.y) {
  return groundCells(world, body).some(c => c.y >= minY && isPlaced(world, c.x, c.y, c.z));
}

// mountain_top: standing on natural ground (never edited) at y 64 or higher.
export function onMountain(world, body, minY = RULES.mountain.y) {
  return groundCells(world, body).some(c => c.y >= minY && !world.edits.has(world.index(c.x, c.y, c.z)));
}

// "The surface" for dig_down, one height per column like world.top. With saved edits already applied,
// rebuild the generated surface of every edited column: blocks someone placed do not count, cells that
// were broken (now air or water) were ground before. Only used when main.js has no game.surface.
export function naturalSurface(world) {
  const surf = Int16Array.from(world.top);
  const cols = new Set();
  const plane = world.sx * world.sz;
  for (const i of world.edits.keys()) cols.add(i % plane);
  for (const col of cols) {
    let y = world.sy - 1;
    for (; y >= 0; y--) {
      const i = y * plane + col, e = world.edits.get(i);
      if (e !== undefined) { if (e === AIR || e === WATER) break; continue; }
      const id = world.data[i];
      if (id !== AIR && BLOCKS[id].render !== 'cross') break;
    }
    surf[col] = y;
  }
  return surf;
}

// dig_down: feet at least 12 blocks below where you would stand on the surface of this column, in a
// cell you broke (so caves you walk into do not count; digging is how you got there).
export function dugDown(world, surface, body, depth = RULES.dig.depth) {
  const p = body.pos, x = Math.floor(p.x), z = Math.floor(p.z), y = Math.floor(p.y + 0.01);
  if (!world.inBounds(x, y, z)) return false;
  const s = surface[z * world.sx + x];
  if (s < 0 || s + 1 - y < depth) return false;
  const e = world.edits.get(world.index(x, y, z));
  return e === AIR || e === WATER;
}

// get_lost: this far (horizontally) from the cabin.
export function farFrom(pos, centre, distance = RULES.lost.distance) {
  return Math.hypot(pos.x - centre.x, pos.z - centre.z) >= distance;
}

// ---------------------------------------------------------------- watches over time
// Small state machines fed once per frame. Each has toJSON/fromJSON so a save mid-evening keeps them.

// sunset: stand mostly still outdoors through golden hour into dusk. Accumulates game seconds while the
// player is outdoors and within `drift` blocks of where they settled; walking off restarts it, going
// indoors or leaving the evening window resets it. Done once the sun is down with enough watched.
export function createSunsetWatch(R = RULES.sunset) {
  let acc = 0, ax = null, az = null;
  return {
    get watched() { return acc; },
    // gdt: game seconds this frame (dt * time.speed); s: {t, outdoors, alive, x, z}
    step(gdt, s) {
      if (s.t < R.from || s.t >= R.until || !s.alive || !s.outdoors) { acc = 0; ax = az = null; return false; }
      if (ax === null || Math.hypot(s.x - ax, s.z - az) > R.drift) { ax = s.x; az = s.z; acc = 0; return false; }
      acc += gdt;
      return acc >= R.seconds && s.t >= R.sunset;
    },
    toJSON: () => ({ acc, ax, az }),
    fromJSON(o) { if (o) { acc = +o.acc || 0; ax = o.ax ?? null; az = o.az ?? null; } },
  };
}

// first_night: alive at dawn after a night you were there for (dying and waking during it still counts:
// the trigger is "be alive at dawn"). If the morning passes while you are not alive, wait for the next.
export function createNightWatch(R = RULES.morning) {
  let saw = false;
  const morning = t => t >= R.from || t < R.until;
  return {
    get sawNight() { return saw; },
    // s: {t, phase ('day'|'dusk'|'night'|'dawn'), alive}
    step(s) {
      if (s.phase === 'night') { saw = true; return false; }
      if (!saw) return false;
      if (morning(s.t)) { if (s.alive) { saw = false; return true; } return false; }
      saw = false;
      return false;
    },
    toJSON: () => ({ saw }),
    fromJSON(o) { saw = !!(o && o.saw); },
  };
}

// high_dive: land in water after falling at least 8 blocks. The fall is measured from the highest point
// since the body last stood on the ground or was in water.
export function createDiveWatch(fall = RULES.dive.fall) {
  let peak = null, wasIn = false;
  return {
    step(body) {
      const y = body.pos.y;
      if (body.inWater) {
        const hit = !wasIn && peak !== null && peak - y >= fall;
        wasIn = true; peak = null;
        return hit;
      }
      wasIn = false;
      if (body.onGround || peak === null) peak = y;
      else if (y > peak) peak = y;
      return false;
    },
    reset() { peak = null; wasIn = false; },
  };
}
