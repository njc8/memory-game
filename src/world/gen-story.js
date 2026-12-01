// Story mode's places in the island (docs/STORY.md). The story begins in a grey office, not in the island.
// There is no house on the island: chapter 3 asks you to build a little house of your own in the yard, and
// the torch to light it is in the kid's old chest, standing out on the yard's grass.
//   placeOldChest  the kid's old chest in the yard, and the lawn round it and the yard point kept clear of
//                  tall grass and flowers (room to build). It runs last, after the plants, so nothing it
//                  does reshuffles the island's trees and flowers, the mine or the meadow desk.
//   storyChests    what the story's two chests hold
// The island's spawn is the yard point (gen-places.js placeYard), where the story first puts you, looking
// over the yard toward the chest.
// The ending's desk spot in the meadow (placeMeadowDesk) is chosen here too.
import { BLOCK } from './blocks.js';
import { hash2 } from './noise.js';
import { YARD_FROM_CABIN } from './gen-places.js';

const set = (ctx, x, y, z, id) => ctx.world.setRaw(x, y, z, id);

// By block id: the small plants (flowers, tall grass).
const PLANT = new Uint8Array(256);
for (const key in BLOCK) if (BLOCK[key].render === 'cross') PLANT[BLOCK[key].id] = 1;

// ---------------------------------------------------------------- the kid's old chest

// Where the chest stands, from the yard's middle (blocks east and south): out on the open grass, about
// eight blocks north-west of the yard point, with the hay bales and the pumpkins beyond it.
export const OLD_CHEST = { dx: -1, dz: 3 };
// Two flowers have grown up against it, on its far side (west, and north-west), where no click from the
// yard has to pass.
const CHEST_FLOWERS = [[-1, 0], [-1, -1]];
// The lawn kept clear of tall grass and flowers, from the yard's middle: room to build between the yard
// point and the chest, and round both (inclusive).
export const LAWN = { dx0: -4, dz0: -1, dx1: 7, dz1: 12 };

// Sets world.genInfo.story.oldChest {x, y, z}: the chest block, standing on the yard's grass (y is the
// cell it fills, one above the grass). On world.genInfo.yard: the lawn {x0, z0, x1, z1} and how many plants
// were cleared off it. Every column of the lawn ends in a block you can stand on (grass, dirt or the path),
// or one of the garden's own (hay, pumpkins) or a boulder; nothing grows on it but the chest's two flowers.
export function placeOldChest(ctx) {
  const { B, world } = ctx, c = ctx.info.cabin, X = c.x, Z = c.z, hs = ctx.hashSeed(73);
  const lawn = { x0: X + LAWN.dx0, z0: Z + LAWN.dz0, x1: X + LAWN.dx1, z1: Z + LAWN.dz1 };
  let cleared = 0;
  for (let z = lawn.z0; z <= lawn.z1; z++) for (let x = lawn.x0; x <= lawn.x1; x++) {
    let g = ctx.sy - 1;
    while (g > 0 && world.get(x, g, z) === 0) g--;
    if (PLANT[world.get(x, g, z)]) { set(ctx, x, g, z, 0); cleared++; }
  }
  const x = X + OLD_CHEST.dx, z = Z + OLD_CHEST.dz, y = c.y + 1;
  set(ctx, x, y, z, B.chest);
  const FLOWERS = [B.flower_red, B.flower_yellow, B.flower_blue, B.flower_white];
  for (const [ox, oz] of CHEST_FLOWERS) {
    if (world.get(x + ox, y, z + oz) !== 0 || world.get(x + ox, y - 1, z + oz) !== B.grass) continue;
    set(ctx, x + ox, y, z + oz, FLOWERS[Math.floor(hash2(x + ox, z + oz, hs) * 4)]);
  }
  const oldChest = { x, y, z };
  (ctx.info.story || (ctx.info.story = {})).oldChest = oldChest;
  ctx.info.yard = { ...lawn, cleared };
  return oldChest;
}

// What the story's two chests hold (lane K's world.chests; main.js loads them): the kid's torch in the old
// chest in the yard, the kid's diamond in the mine. `once`: a thing taken from one of these leaves the chest.
export function storyChests(oldChest, mine) {
  const chests = [];
  if (oldChest) chests.push({ x: oldChest.x, y: oldChest.y, z: oldChest.z, items: ['torch'], once: true });
  if (mine) chests.push({ ...mine.chest, items: ['diamond'], once: true });
  return chests;
}

// ---------------------------------------------------------------- the ending

// The ending (docs/STORY.md): the office walls peel away and the desk is standing in the meadow, the lake
// in view. On flat meadow the lake (seven blocks lower) hides behind the grass a few steps ahead, so the
// spot is on the meadow's brow above the lake: a pad of open grass DESK_PAD blocks round from which the
// lake shows at a standing player's eye height. The desk faces a quarter turn (the office is built on the
// block grid round it, src/office/props.js), so what counts is the lake in view straight ahead, inside
// DESK_CONE of that quarter turn. Among such spots the best keeps the most lake in view (up to DESK_VIEW
// of it; more does not matter), needs the least levelling, and stays off the shore and in the meadow. A pad on a slope is levelled to its middle's height (blocks cut or filled, at most
// two), the way a flat spot is worn into a hillside.
// Nothing grows on the desk's own 3 x 3, and no tree grows near it or between it and the water.
// Runs after the places (it keeps off the yard, the path and the boulders) and before the plants.
export const DESK_PAD = 2;
const DESK_SEARCH = 30;     // candidates lie within this of the meadow centre (every second column)
const DESK_MEADOW = 0.3;    // and on grass that is still mostly meadow
const DESK_WATER_MIN = 6;   // the nearest lake water is at least this far away (better ten): not on the shore
const DESK_VIEW = 0.6;      // share of the lake in view that counts fully
const DESK_CONE = 0.79;     // cos 38 degrees: about the half-width of a standing player's view
// The four ways a desk can face: forward = (-sin yaw, 0, -cos yaw) for yaw 0, pi/2, pi, -pi/2.
const QUARTERS = [[0, -1], [-1, 0], [0, 1], [1, 0]], QUARTER_YAW = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
const DESK_EYE = 1.62;      // CONFIG.player.eye: the view is judged from a standing player's eyes

export function placeMeadowDesk(ctx) {
  const { sx, sz, sy, plane, data, B, L, sea } = ctx, M = L.meadow, lake = L.lake, c = ctx.info.cabin;
  const solid = new Uint8Array(256);
  for (const key in BLOCK) if (BLOCK[key].solid) solid[BLOCK[key].id] = 1;
  const top = (x, z) => { let y = sy - 1; while (y > 0 && data[y * plane + z * sx + x] === 0) y--; return y; };
  // the lake as seen: every other water column of it, a little below the water's surface
  const water = [];
  for (let z = lake.z - 18; z <= lake.z + 18; z++) for (let x = lake.x - 22; x <= lake.x + 22; x++) {
    if ((x + z) & 1 || x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1) continue;
    const i = z * sx + x;
    if (ctx.lakeD[i] < 1.3 && data[sea * plane + i] === B.water) water.push(x, z);
  }
  // nothing solid on the straight line from the eye to the water (the cell the line ends in is the water),
  // except the pad itself, which is levelled to g before anyone stands on it
  const clear = (ax, ay, az, bx, by, bz, px, pz, g) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az, n = Math.ceil(Math.sqrt(dx * dx + dy * dy + dz * dz) / 0.4);
    for (let k = 1; k < n; k++) {
      const t = k / n, x = Math.floor(ax + dx * t), y = Math.floor(ay + dy * t), z = Math.floor(az + dz * t);
      if (y > g && Math.abs(x - px) <= DESK_PAD && Math.abs(z - pz) <= DESK_PAD) continue;
      if (y >= 0 && y < sy && solid[data[y * plane + z * sx + x]]) return false;
    }
    return true;
  };
  // the walk into the kid's mine stays as it is: the pad keeps three blocks off it
  const route = new Set();
  const mine = ctx.info.story && ctx.info.story.mine;
  if (mine) for (const r of mine.route) for (let dz = -3 - DESK_PAD; dz <= 3 + DESK_PAD; dz++) for (let dx = -3 - DESK_PAD; dx <= 3 + DESK_PAD; dx++) route.add((r.z + dz) * sx + r.x + dx);
  // the lake in view straight ahead, for the quarter turn that shows the most of it (every `every`th
  // water sample: a quarter of them for a first look)
  const look = (ex, ey, ez, x, z, g, every) => {
    const seen = [0, 0, 0, 0], wx = [0, 0, 0, 0], wz = [0, 0, 0, 0];
    let near = Infinity;
    for (let k = 0; k < water.length; k += 2 * every) {
      const tx = water[k] + 0.5, tz = water[k + 1] + 0.5, d = Math.sqrt((tx - ex) * (tx - ex) + (tz - ez) * (tz - ez));
      if (d < near) near = d;
      if (d >= 48 || !clear(ex, ey, ez, tx, sea + 0.8, tz, x, z, g)) continue;
      for (let q = 0; q < 4; q++) if (((tx - ex) * QUARTERS[q][0] + (tz - ez) * QUARTERS[q][1]) / d >= DESK_CONE) { seen[q]++; wx[q] += tx; wz[q] += tz; }
    }
    let q = 0;
    for (let k = 1; k < 4; k++) if (seen[k] > seen[q]) q = k;
    return { q, seen: seen[q] * every, near, wx: seen[q] ? wx[q] / seen[q] : 0, wz: seen[q] ? wz[q] / seen[q] : 0 };
  };
  const score = (v, earth, dm) => 100 * Math.min(DESK_VIEW, v.seen / (water.length / 2)) - 1.5 * earth - 4 * Math.max(0, 10 - v.near) - 2 * Math.max(0, dm - 22);
  const pads = [];
  for (let z = M.z - DESK_SEARCH; z <= M.z + DESK_SEARCH; z += 2) for (let x = M.x - DESK_SEARCH; x <= M.x + DESK_SEARCH; x += 2) {
    const dm = Math.sqrt((x - M.x) * (x - M.x) + (z - M.z) * (z - M.z)), i = z * sx + x;
    if (dm > DESK_SEARCH || ctx.meadow[i] < DESK_MEADOW || ctx.forest[i] > 0.3) continue;
    if (Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) < 9) continue;     // off the yard
    if (ctx.info.mouths.some(m => (m.x - x) * (m.x - x) + (m.z - z) * (m.z - z) < 81) || route.has(i)) continue;
    const g = top(x, z);
    if (data[g * plane + i] !== B.grass || g <= sea + 2) continue;
    // open grass, each column within two blocks of the middle's height
    let ok = true, earth = 0;
    for (let dz = -DESK_PAD; dz <= DESK_PAD && ok; dz++) for (let dx = -DESK_PAD; dx <= DESK_PAD && ok; dx++) {
      const xx = x + dx, zz = z + dz, ii = zz * sx + xx, t = top(xx, zz);
      ok = !(ctx.reserved[ii] & 1) && Math.abs(t - g) <= 2 && data[t * plane + ii] === B.grass;
      earth += Math.abs(t - g);
    }
    if (!ok) continue;
    const v = look(x + 0.5, g + 1 + DESK_EYE, z + 0.5, x, z, g, 4);
    if (v.near < DESK_WATER_MIN || !v.seen) continue;
    pads.push({ x, z, g, dm, earth, rough: score(v, earth, dm) });
  }
  // the dozen best at a first look, then each with the whole lake
  pads.sort((a, b) => b.rough - a.rough || a.z - b.z || a.x - b.x);
  let best = null;
  for (const p of pads.slice(0, 12)) {
    const v = look(p.x + 0.5, p.g + 1 + DESK_EYE, p.z + 0.5, p.x, p.z, p.g, 1);
    if (!v.seen) continue;
    const sc = score(v, p.earth, p.dm);
    if (!best || sc > best.score) best = { x: p.x, y: p.g + 1, z: p.z, g: p.g, q: v.q, score: sc, seen: v.seen, earth: p.earth, near: Math.round(v.near * 10) / 10, wx: v.wx, wz: v.wz };
  }
  if (!best) {   // no open spot with a view (not seen on any seed): the yard point, facing the lake
    const x = c.x + YARD_FROM_CABIN.dx, z = c.z + YARD_FROM_CABIN.dz, g = top(x, z);
    best = { x, y: g + 1, z, g: -1, q: 0, score: 0, seen: 0, earth: 0, near: 0, wx: lake.x + 0.5, wz: lake.z + 0.5 };
  }
  const { x, z, g } = best;
  // level the pad: grass at g everywhere, dirt under a filled column, air over a cut one
  if (g >= 0) for (let dz = -DESK_PAD; dz <= DESK_PAD; dz++) for (let dx = -DESK_PAD; dx <= DESK_PAD; dx++) {
    const xx = x + dx, zz = z + dz, t = top(xx, zz), col = zz * sx + xx;
    for (let y = g + 1; y <= t; y++) data[y * plane + col] = 0;
    for (let y = t; y < g; y++) data[y * plane + col] = B.dirt;
    data[g * plane + col] = B.grass;
  }
  // the desk's own 3 x 3 stays bare; no tree near it or across the view (a canopy reaches three from its
  // trunk, so no trunk within eight leaves five blocks clear all round)
  const mark = (xx, zz, bits) => { if (xx >= 0 && zz >= 0 && xx < sx && zz < sz) ctx.reserved[zz * sx + xx] |= bits; };
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) mark(x + dx, z + dz, 1);
  for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) if (dx * dx + dz * dz <= 64) mark(x + dx, z + dz, 2);
  const vx = best.wx - (x + 0.5), vz = best.wz - (z + 0.5), vl = Math.sqrt(vx * vx + vz * vz) || 1;
  for (let t = 0; t <= vl; t += 1) {
    const px = Math.floor(x + 0.5 + vx / vl * t), pz = Math.floor(z + 0.5 + vz / vl * t);
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) mark(px + dx, pz + dz, 2);
  }
  // the quarter turn that looks at the most water
  const meadowDesk = { x, y: best.y, z, yaw: QUARTER_YAW[best.q] };
  (ctx.info.story || (ctx.info.story = {})).meadowDesk = meadowDesk;
  ctx.info.meadowView = { seen: best.seen, of: water.length / 2, near: best.near, earth: best.earth, fallback: best.g < 0 };
}
