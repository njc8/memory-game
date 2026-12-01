// Story mode's places in the island (docs/STORY.md, v3). The story begins in a grey office, not in the
// island. The cabin by the yard is the house the kid built, eleven years on (chapter 3 repairs it):
//   furnishCabin  the kid's chest under the west window and a crafting table beside it
//   ruinHouse     the weather: a corner down, part of the roof fallen in, rubble, grass through the floor,
//                 and no torch anywhere near; what has to be put back is listed as the house's sketch
// The island's spawn is the yard point outside it (gen-places.js placeYard), where the story first puts
// you, looking at the broken corner.
// The ending's desk spot in the meadow (placeMeadowDesk) is chosen here too.
// furnishCabin runs after the places phase (the cabin shell exists); ruinHouse after the mine and the meadow
// desk (they are worked out on the whole cabin, so neither moves) and before the plants.
import { BLOCK } from './blocks.js';

const set = (ctx, x, y, z, id) => ctx.world.setRaw(x, y, z, id);

export function furnishCabin(ctx) {
  const { B } = ctx, c = ctx.info.cabin, X = c.x, Z = c.z, y = c.y + 1;
  // inside: the kid's chest under the west window, straight ahead of the doorway, the crafting table beside it
  set(ctx, X - 1, y, Z, B.chest);
  set(ctx, X - 1, y, Z + 1, B.crafting_table);
  Object.assign(c, { chest: { x: X - 1, y, z: Z }, table: { x: X - 1, y, z: Z + 1 } });
  // the cabin footprint, walls included, as inclusive block coordinates: you are inside while
  // x0 <= floor(x) <= x1 and z0 <= floor(z) <= z1
  const cabin = { x0: c.x - 2, z0: c.z - 2, x1: c.x + 2, z1: c.z + 2 };
  ctx.info.story = { ...(ctx.info.story || {}), cabin };
}

// ---------------------------------------------------------------- the old house

// The ruin's shape, as [dx, h, dz]: blocks east and south of the cabin's middle, and above the yard (the
// floor is h 0, the walls h 1 to 3, the roof's lowest layer h 4). The damage is at the south-east: the
// corner the yard point looks at, beside the door, so the house is broken from the first minute and still
// a house (the other three corners, most of every wall and most of the roof stand).
//
// RUIN_SKETCH is what has to be put back, lower cells first: the corner post down to a stump, the top
// plank of the wall on either side of it, the eave's corner block over the post, and the roof's lowest
// layer where it fell in over the south-east quarter of the room. Nine cells, each at h 2 or more: above
// the ground and the floor, so no rubble or grass is ever in one and nobody walks into one (only someone
// who climbs onto the stump stands in the cell over it). Each can be clicked whatever order the others
// are filled in: the wall cells and the eave from the yard, the roof cells from the floor under them.
// The roof cells over the walls stay: closed in by the wall under them and the roof beside them, they
// could not be reached once those were back.
const RUIN_SKETCH = [
  [2, 2, 2], [2, 3, 2],
  [1, 3, 2], [2, 3, 1],
  [3, 4, 3],
  [0, 4, 0], [1, 4, 0], [0, 4, 1], [1, 4, 1],
];
// Gone for good, and not on the list: the upper roof layers over the hole (worked out from the list: the
// hole is open to the sky), and the second layer's rim over the fallen corner, so the roof is plainly
// broken from the yard, not only from inside.
const RUIN_RIM = [[2, 5, 2], [1, 5, 2], [2, 5, 1]];
const ROOF_TOP = 7;
// What fell still lies about, one block high. On the floor under the hole a roof brick: never in the
// doorway's row (the way from the door to the chest stays clear).
const RUBBLE_FLOOR = [[1, 1], [0, 1]];
// At the foot of the fallen corner a plank, and sometimes a second brick. The log by the door
// (gen-places.js) is the post's top. Never on the doorstep or the cell beside it.
const RUBBLE_PLANK = [[3, 3], [2, 3], [1, 3]];
const RUBBLE_BRICK = [[3, 2], [2, 4], [4, 3]];
// Floor boards that may have rotted to turf with tall grass on it: any but the doorway's row (a tuft
// there would be what you click when you mean the chest) and the table's cell.
const GRASS_FLOOR = [[-1, -1], [0, -1], [1, -1], [0, 1], [1, 1]];

// Ages the cabin eleven years (docs/STORY.md, "The old house"). Sets world.genInfo.story.house:
//   x0, z0, x1, z1   the footprint, walls included, inclusive block coordinates (the same as story.cabin)
//   floorY           the height your feet are at on the floor (the floor's blocks are one below)
//   door {x, y, z}   the doorway's lower cell, in the east wall
//   chest {x, y, z}  the kid's chest (it holds the torch; see storyChests)
//   sketch [{x, y, z, id}]  the missing cells, each air now, with the block it holds in the whole house
//                    (planks, a log, roof bricks); filled in, the four walls and the roof's lowest layer are whole
//   inside {x0, y0, z0, x1, y1, z1}  the room's air as inclusive block coordinates: within the walls, from
//                    the floor's top to under the roof (a torch placed in one of these cells is inside)
// The shape is the same on every island; the seed only moves the rubble and the grass.
export function ruinHouse(ctx) {
  const { B, world } = ctx, c = ctx.info.cabin, X = c.x, Z = c.z, hb = c.y, rand = ctx.rand(72);
  const at = (dx, h, dz) => ({ x: X + dx, y: hb + h, z: Z + dz });
  // the list first, read off the whole house, then the blocks go
  const sketch = RUIN_SKETCH.map(([dx, h, dz]) => { const p = at(dx, h, dz); return { ...p, id: world.get(p.x, p.y, p.z) }; });
  for (const p of sketch) {
    set(ctx, p.x, p.y, p.z, 0);
    if (p.y === hb + 4) for (let y = p.y + 1; y <= hb + ROOF_TOP; y++) set(ctx, p.x, y, p.z, 0);   // open to the sky
  }
  for (const [dx, h, dz] of RUIN_RIM) set(ctx, X + dx, hb + h, Z + dz, 0);
  // rubble
  const rubble = c.log ? [{ ...c.log, id: B.oak_log }] : [];
  const drop = (spots, id) => {
    const [dx, dz] = spots[rand.int(spots.length)], p = at(dx, 1, dz);
    set(ctx, p.x, p.y, p.z, id);
    rubble.push({ ...p, id });
    return p;
  };
  const brick = drop(RUBBLE_FLOOR, B.bricks);
  drop(RUBBLE_PLANK, B.oak_planks);
  if (rand() < 0.5) drop(RUBBLE_BRICK, B.bricks);
  // two or three floor boards rotted through, tall grass growing in the turf
  const spots = GRASS_FLOOR.map(([dx, dz]) => at(dx, 0, dz)).filter(p => p.x !== brick.x || p.z !== brick.z);
  const grass = [];
  for (let n = 2 + rand.int(2); n > 0; n--) {
    const p = spots.splice(rand.int(spots.length), 1)[0];
    set(ctx, p.x, p.y, p.z, B.grass);
    set(ctx, p.x, p.y + 1, p.z, B.tall_grass);
    grass.push({ x: p.x, y: p.y + 1, z: p.z });
  }
  Object.assign(c, { rubble, grass });
  const house = {
    x0: X - 2, z0: Z - 2, x1: X + 2, z1: Z + 2,
    floorY: hb + 1,
    door: { ...c.door },
    chest: { ...c.chest },
    sketch,
    inside: { x0: X - 1, y0: hb + 1, z0: Z - 1, x1: X + 1, y1: hb + 3, z1: Z + 1 },
  };
  (ctx.info.story || (ctx.info.story = {})).house = house;
}

// What the story's two chests hold (lane K's world.chests; main.js loads them): the kid's torch in the
// house, the kid's diamond in the mine. `once`: a thing taken from one of these leaves the chest.
export function storyChests(house, mine) {
  const chests = [];
  if (house) chests.push({ ...house.chest, items: ['torch'], once: true });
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
// Runs after the places (it keeps off the cabin's yard, the path and the boulders) and before the plants.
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
    if (Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) < 9) continue;     // off the cabin's yard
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
    const x = c.x + 4, z = c.z + 9, g = top(x, z);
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
