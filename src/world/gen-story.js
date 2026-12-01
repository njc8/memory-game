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
import { YARD_FROM_CABIN, YARD_PAD } from './gen-places.js';

const set = (ctx, x, y, z, id) => ctx.world.setRaw(x, y, z, id);

// By block id: the small plants (flowers, tall grass).
const PLANT = new Uint8Array(256);
for (const key in BLOCK) if (BLOCK[key].render === 'cross') PLANT[BLOCK[key].id] = 1;
// By block id: solid.
const BLOCKS_SOLID = new Uint8Array(256);
for (const key in BLOCK) if (BLOCK[key].solid) BLOCKS_SOLID[BLOCK[key].id] = 1;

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

// ---------------------------------------------------------------- the plan of your house (chapter 3)
// There is no house on the island: chapter 3 has you build a new one, block by block, on a plan drawn in
// pencil in the yard (docs/STORY.md "Your own house"). The plan is a little house: a 4 x 4 footprint (a
// 2 x 2 room inside), plank walls two blocks high with a log post at each corner, a doorway one wide and
// two high in the wall that faces the yard point, and a flat roof of planks over all of it: 38 blocks.
// Its site is a flat, open spot of the yard near the kid's old chest: the footprint on grass, and a ring
// one block wide round it you can stand on all the way round (grass, dirt or the path; nothing on it but
// plants). The chest stays in view from the yard point, the footprint stays off the path, and of the
// spots that fit, the one nearest the yard's middle with the chest about four blocks from its middle wins.
// It runs after the old chest (phase `plan`), reads no random stream, and touches nothing but plants on
// the site, so nothing else on the island moves.
export const PLAN = { size: 4, wall: 2, chestFrom: 4 };
const PLAN_SIDES = [[0, 1], [0, -1], [1, 0], [-1, 0]];      // outward normals: south, north, east, west

// The cells of the plan for a footprint at x0, z0 on ground g, with its doorway in the wall facing
// `side` (an outward normal) at the middle column `door` (0 or 1 of the wall's two middle cells).
// -> {cells, inside, door, centre}, the cells bottom up, each layer once round the walls from the
// north-west corner.
export function housePlanAt(x0, z0, g, side, door, B) {
  const n = PLAN.size - 1, cells = [];
  const ring = [];
  for (let x = x0; x < x0 + n; x++) ring.push([x, z0]);
  for (let z = z0; z < z0 + n; z++) ring.push([x0 + n, z]);
  for (let x = x0 + n; x > x0; x--) ring.push([x, z0 + n]);
  for (let z = z0 + n; z > z0; z--) ring.push([x0, z]);
  // the doorway: the wall facing `side`, its `door`th middle cell
  const [sx, sz] = side;
  const mid = k => 1 + k;
  const dx = sx > 0 ? x0 + n : sx < 0 ? x0 : x0 + mid(door);
  const dz = sz > 0 ? z0 + n : sz < 0 ? z0 : z0 + mid(door);
  for (let y = g + 1; y <= g + PLAN.wall; y++) {
    for (const [x, z] of ring) {
      if (x === dx && z === dz) continue;
      const corner = (x === x0 || x === x0 + n) && (z === z0 || z === z0 + n);
      cells.push({ x, y, z, id: corner ? B.oak_log : B.oak_planks });
    }
  }
  const roof = g + PLAN.wall + 1;
  for (let z = z0; z <= z0 + n; z++) for (let x = x0; x <= x0 + n; x++) cells.push({ x, y: roof, z, id: B.oak_planks });
  return {
    cells,
    inside: { x0: x0 + 1, y0: g + 1, z0: z0 + 1, x1: x0 + n - 1, y1: g + PLAN.wall, z1: z0 + n - 1 },
    door: { x: dx, y: g + 1, z: dz },
    centre: { x: x0 + PLAN.size / 2, y: g + 1, z: z0 + PLAN.size / 2 },
  };
}

// Sets world.genInfo.story.housePlan (and returns it): {cells: [{x, y, z, id}], inside: {x0, y0, z0, x1,
// y1, z1} (the room, whole cells, inclusive), door: {x, y, z} (the doorway's lower cell), centre: {x, y,
// z} (metres: the middle of the room's floor)}. Every cell of the plan is air; the room and the doorway
// are air; the ground under the footprint and round it is solid. world.genInfo.housePlan: {x0, z0, side,
// tried, fits, score} for tests and the smoke run.
export function placeHousePlan(ctx) {
  const { B, world } = ctx, c = ctx.info.cabin, g = c.y, X = c.x, Z = c.z;
  const chest = ctx.info.story && ctx.info.story.oldChest;
  const S = PLAN.size, ax = c.x + YARD_FROM_CABIN.dx + 0.5, az = c.z + YARD_FROM_CABIN.dz + 0.5;
  let ay = ctx.sy - 1;
  while (ay > 0 && !BLOCKS_SOLID[world.get(ax | 0, ay, az | 0)]) ay--;
  const eye = { x: ax, y: ay + 1 + DESK_EYE, z: az };
  const GROUND = new Set([B.grass, B.dirt, B.path]);
  const open = (x, y, z) => { const id = world.get(x, y, z); return id === 0 || PLANT[id] === 1; };
  // does the straight line from the yard point's eye to the chest's middle pass through the house's box?
  const hides = (x0, z0) => {
    if (!chest) return false;
    const tx = chest.x + 0.5, ty = chest.y + 0.5, tz = chest.z + 0.5;
    for (let k = 1; k < 64; k++) {
      const t = k / 64, x = eye.x + (tx - eye.x) * t, y = eye.y + (ty - eye.y) * t, z = eye.z + (tz - eye.z) * t;
      if (x >= x0 && x < x0 + S && z >= z0 && z < z0 + S && y >= g + 1 && y < g + PLAN.wall + 2) return true;
    }
    return false;
  };
  const fits = (x0, z0) => {
    for (let z = z0 - 1; z <= z0 + S; z++) for (let x = x0 - 1; x <= x0 + S; x++) {
      const inner = x >= x0 && x < x0 + S && z >= z0 && z < z0 + S;
      const under = world.get(x, g, z);
      if (inner ? under !== B.grass && under !== B.dirt : !GROUND.has(under)) return false;
      if (!BLOCKS_SOLID[world.get(x, g - 1, z)]) return false;
      for (let y = g + 1; y <= g + PLAN.wall + 3; y++) if (!open(x, y, z)) return false;
    }
    return !hides(x0, z0);
  };
  let best = null, tried = 0, fitting = 0;
  for (let z0 = Z - YARD_PAD; z0 + S - 1 <= Z + YARD_PAD; z0++) for (let x0 = X - YARD_PAD; x0 + S - 1 <= X + YARD_PAD; x0++) {
    tried++;
    if (!fits(x0, z0)) continue;
    fitting++;
    const mx = x0 + S / 2, mz = z0 + S / 2;
    const dc = chest ? Math.hypot(chest.x + 0.5 - mx, chest.z + 0.5 - mz) : PLAN.chestFrom;
    const score = Math.abs(dc - PLAN.chestFrom) + 0.3 * Math.hypot(X + 0.5 - mx, Z + 0.5 - mz);
    if (!best || score < best.score - 1e-9) best = { x0, z0, score };
  }
  // (every island has room in its levelled yard; were one not to, the plan goes in north of the chest anyway)
  const at = best || { x0: X - 1, z0: Z - 2, score: Infinity };
  // the doorway: in the wall that faces the yard point, at the middle cell nearer the chest
  const mx = at.x0 + S / 2, mz = at.z0 + S / 2;
  let side = PLAN_SIDES[0], dot = -Infinity;
  for (const s of PLAN_SIDES) { const d = s[0] * (ax - mx) + s[1] * (az - mz); if (d > dot + 1e-9) { dot = d; side = s; } }
  let door = 0;
  if (chest) {
    const cell = k => (side[0] ? { x: side[0] > 0 ? at.x0 + S - 1 : at.x0, z: at.z0 + 1 + k } : { x: at.x0 + 1 + k, z: side[1] > 0 ? at.z0 + S - 1 : at.z0 });
    const far = k => { const q = cell(k); return Math.hypot(q.x - chest.x, q.z - chest.z); };
    door = far(1) < far(0) ? 1 : 0;
  }
  const plan = housePlanAt(at.x0, at.z0, g, side, door, B);
  // level the site: solid ground under the footprint and the ring round it, nothing on it but air (the
  // chest is never on it: a site with the chest on its ring does not fit)
  for (let z = at.z0 - 1; z <= at.z0 + S; z++) for (let x = at.x0 - 1; x <= at.x0 + S; x++) {
    if (chest && x === chest.x && z === chest.z) continue;
    for (let y = g + 1; y <= g + PLAN.wall + 3; y++) if (world.get(x, y, z) !== 0) set(ctx, x, y, z, 0);
    if (!GROUND.has(world.get(x, g, z))) set(ctx, x, g, z, B.grass);
    for (let y = g - 1; y >= g - 3 && !BLOCKS_SOLID[world.get(x, y, z)]; y--) set(ctx, x, y, z, B.dirt);
  }
  (ctx.info.story || (ctx.info.story = {})).housePlan = plan;
  ctx.info.housePlan = { x0: at.x0, z0: at.z0, side: side.slice(), tried, fits: fitting, score: Math.round(at.score * 100) / 100 };
  return plan;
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
