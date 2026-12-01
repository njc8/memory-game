// Story mode's places in the island (docs/STORY.md, v3). The story begins in a grey office, not in the
// island. The cabin by the yard is the house the kid built, eleven years on (chapter 3 repairs it):
//   furnishCabin  the kid's chest under the west window and a crafting table beside it
//   ruinHouse     the weather: a corner down, a wide stretch of the roof fallen in, the upper roof down to
//                 a few stray bricks, a ragged eave, ivy, a yard grown up to the walls, fallen bricks and
//                 planks, grass through the floor, and no torch anywhere near; what has to be put back is
//                 listed as the house's sketch
// The island's spawn is the yard point outside it (gen-places.js placeYard), where the story first puts
// you, looking at the broken corner.
// The ending's desk spot in the meadow (placeMeadowDesk) is chosen here too.
// furnishCabin runs after the places phase (the cabin shell exists); ruinHouse runs last, after the mine
// and the meadow desk (they are worked out on the whole cabin, so neither moves) and after the plants (it
// grows the yard over them, and nothing it does reshuffles the island's own trees and flowers).
import { BLOCK } from './blocks.js';
import { hash2 } from './noise.js';
import { YARD_FROM_CABIN } from './gen-places.js';

const set = (ctx, x, y, z, id) => ctx.world.setRaw(x, y, z, id);
// By block id: solid things, and the small plants the yard grows (flowers, tall grass).
const BLOCK_SOLID = new Uint8Array(256), PLANT = new Uint8Array(256);
for (const key in BLOCK) { const b = BLOCK[key]; if (b.solid) BLOCK_SOLID[b.id] = 1; if (b.render === 'cross') PLANT[b.id] = 1; }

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

// The ruin, as [dx, h, dz] (or [dx, dz]): blocks east and south of the cabin's middle, and above the yard
// (the floor is h 0, the walls h 1 to 3, the roof's lowest layer h 4). The worst of it is at the
// south-east: the corner the yard point looks at, beside the door.
//
// The room's shell is its walls and the roof's lowest layer over the room and over the walls (five by
// five). RUIN_SKETCH is every cell of the shell that is missing, lower cells first, and so what has to be
// put back: the corner post down to a stump, the top plank of the wall on either side of it, the lintel
// of the south window (the window is two cells tall) and of the door, and six cells of roof in a ragged
// bite from the corner in over the room. Each is at h 2 or more: above the ground and the floor, so no
// rubble or grass is ever in one and nobody walks into one (only someone who climbs onto the stump
// stands in the cell over it). Each can be clicked whatever order the others are filled in: the wall
// cells from the yard, the roof over the room from the floor under it, and the roof over the walls from
// the yard, up through the gap in the eave beside it (EAVE_GONE: a roof cell over a wall is closed in
// by the wall under it and the roof beside it, unless the eave beyond it is gone for good).
const RUIN_SKETCH = [
  [2, 2, 2], [2, 3, 2],
  [1, 3, 2], [2, 3, 1],
  [0, 3, 2], [2, 3, 0],
  [1, 4, 2], [2, 4, 1], [2, 4, 2],
  [0, 4, 1], [1, 4, 1], [1, 4, 0],
];
// The eave is the lowest layer's overhang, one block out all round. It is not the room's shell: what is
// gone from it stays gone when the house is mended, and none of it is on the list.
// Always gone: the run of three along the east side down to the corner and the two round the corner on
// the south, beside the fallen roof (so every listed roof cell over a wall has open air beyond it), and
// the cell the ivy climbs through. The seed takes one more on the east and sometimes one at the back.
const EAVE_GONE = [[3, 1], [3, 2], [3, 3], [2, 3], [1, 3]];
const EAVE_IVY = [-1, 3];
const EAVE_EAST = [[3, -2], [3, -1]];
const EAVE_BACK = [[-3, -1], [-1, -3], [1, -3]];
// Of the three upper roof layers a few stray bricks of the second are left, lying on the lowest layer
// (so none is over the hole): one at the south edge and one at the east edge, where the yard sees them,
// and the rest wherever the seed drops them, none beside another and never three in a line.
const STRAY_SOUTH = [[-2, 2], [-1, 2]];
const STRAY_EAST = [[2, -2], [2, -1], [2, 0]];
// Ivy (oak leaves, no log). The big patch climbs the south wall west of the window, goes up through the
// gap in the eave and lies on the roof's edge; the small one is on the east wall north of the door.
// `sure` cells always grow, each `maybe` cell on a toss of the seed (the small patch gets one of its two
// at most, so it stays the smaller). Never in front of a window or the door, never in a listed cell,
// never between a listed cell and where you stand to click it.
const IVY_WALL = { sure: [[-1, 1, 3], [-1, 2, 3], [-1, 3, 3], [-2, 1, 3]], maybe: [[-2, 2, 3]] };
const IVY_ROOF = { sure: [[-1, 4, 3], [-1, 5, 3], [0, 5, 2]], maybe: [[0, 5, 3], [-1, 5, 1]] };
const IVY_EAST = { sure: [[3, 1, -1], [3, 2, -1]], maybe: [[3, 3, -1], [3, 1, -2]] };
// What fell lies where it landed. Under the hole inside, two roof bricks one on the other, and sometimes
// a third beside them: never in the doorway's row (the way from the door to the chest stays clear).
const DEBRIS_FLOOR_STACK = [1, 1], DEBRIS_FLOOR = [0, 1];
// At the foot of the fallen corner: a plank with a brick on it, the post's log lying beside it, and
// sometimes one more plank. The cell east of the stump never holds the stack (you click the corner
// across it from the walk).
const DEBRIS_FOOT_STACK = [[3, 3], [2, 3]], DEBRIS_FOOT_LOG = [3, 2], DEBRIS_PLANK = [[1, 3], [2, 4], [3, 4]];
// A brick or two a few blocks out in the yard's grass, off to the sides: never on the line from the yard
// point to the house, where one would stand in front of the first view like a thing put there.
const DEBRIS_YARD = [[6, 4], [6, 6], [-3, 5], [7, 2]];
// Floor boards that may have rotted to turf with tall grass on it: any but the doorway's row (a tuft
// there would be what you click when you mean the chest), the table's cell and where the bricks lie.
const GRASS_FLOOR = [[-1, -1], [0, -1], [1, -1], [0, 1]];
// The yard has grown up to the walls: how much of the open grass holds tall grass or a flower, by how
// many blocks out from the walls (1, 2, 3). About one in ten of them is a flower: three at least and
// eight at most, counting the flowers the meadow already grew there.
const YARD_GROWTH = [0.95, 0.85, 0.7], YARD_FLOWERS = 0.1, YARD_FLOWERS_MIN = 3, YARD_FLOWERS_MAX = 8;

// Ages the cabin eleven years (docs/STORY.md, "The old house"). Sets world.genInfo.story.house:
//   x0, z0, x1, z1   the footprint, walls included, inclusive block coordinates (the same as story.cabin)
//   floorY           the height your feet are at on the floor (the floor's blocks are one below)
//   door {x, y, z}   the doorway's lower cell, in the east wall
//   chest {x, y, z}  the kid's chest (it holds the torch; see storyChests)
//   sketch [{x, y, z, id}]  the missing cells, each air now, with the block it holds in the whole house
//                    (planks, a log, roof bricks); filled in, the room is closed: four whole walls and
//                    the roof's lowest layer whole over the room and the walls
//   inside {x0, y0, z0, x1, y1, z1}  the room's air as inclusive block coordinates: within the walls, from
//                    the floor's top to under the roof (a torch placed in one of these cells is inside)
// and, on world.genInfo.cabin, what else it did (the tests and the smoke run read these):
//   rubble [{x, y, z, id}]  the fallen blocks; log {x, y, z}  the one log among them
//   ivy [{x, y, z}], strays [{x, y, z}]  the leaves, and the bricks left above the lowest roof layer
//   eave [{x, y, z}]  the overhang cells with no brick; grass [{x, y, z}]  the tufts on the floor
//   walk [{x, z}]     the columns kept clear from the yard point to the door
// The shape of the damage is the same on every island; the seed moves the stray bricks, the eave's
// other gaps, the ivy's edges, the fallen blocks and the grass.
export function ruinHouse(ctx) {
  const { B, world } = ctx, c = ctx.info.cabin, X = c.x, Z = c.z, hb = c.y;
  const rand = ctx.rand(72), hs = ctx.hashSeed(72);
  const at = (dx, h, dz) => ({ x: X + dx, y: hb + h, z: Z + dz });
  const get = (dx, h, dz) => world.get(X + dx, hb + h, Z + dz);
  const put = (dx, h, dz, id) => set(ctx, X + dx, hb + h, Z + dz, id);
  const pick = list => list[rand.int(list.length)];
  const toss = (o, p = 0.5) => o.sure.concat(o.maybe.filter(() => rand() < p));
  // the walk into the kid's mine stays a walk: nothing solid is dropped where it crosses the yard
  const mine = ctx.info.story && ctx.info.story.mine, route = new Set();
  if (mine) for (const r of mine.route) if (r.y >= hb && r.y <= hb + 3) route.add(r.x + ',' + r.y + ',' + r.z);
  const onRoute = (dx, h, dz) => route.has((X + dx) + ',' + (hb + h) + ',' + (Z + dz)) || route.has((X + dx) + ',' + (hb + h - 1) + ',' + (Z + dz));

  // the list first, read off the whole house, then the blocks go
  const sketch = RUIN_SKETCH.map(([dx, h, dz]) => ({ ...at(dx, h, dz), id: get(dx, h, dz) }));
  for (const p of sketch) set(ctx, p.x, p.y, p.z, 0);
  // the roof's upper layers come down; the stray bricks go back on once the ivy has its place
  for (let h = 5; h <= 7; h++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) put(dx, h, dz, 0);
  // the ragged eave
  const gaps = [...EAVE_GONE, EAVE_IVY, pick(EAVE_EAST)];
  if (rand() < 0.5) gaps.push(pick(EAVE_BACK));
  for (const [dx, dz] of gaps) put(dx, 4, dz, 0);
  const eave = gaps.map(([dx, dz]) => at(dx, 4, dz));

  // fallen things
  const rubble = [];
  const drop = (dx, h, dz, id) => {
    if (onRoute(dx, h, dz) || world.get(X + dx, hb + h - 1, Z + dz) === 0) return null;
    const p = at(dx, h, dz);
    set(ctx, p.x, p.y, p.z, id);       // onto the grass, the floor or the block under it (and whatever grew there)
    rubble.push({ ...p, id });
    return p;
  };
  const more = [0, 1, 2].filter(() => rand() < 0.5).slice(0, 2);    // up to two of the three extras
  drop(DEBRIS_FLOOR_STACK[0], 1, DEBRIS_FLOOR_STACK[1], B.bricks);
  drop(DEBRIS_FLOOR_STACK[0], 2, DEBRIS_FLOOR_STACK[1], B.bricks);
  if (more.includes(0)) drop(DEBRIS_FLOOR[0], 1, DEBRIS_FLOOR[1], B.bricks);
  const foot = pick(DEBRIS_FOOT_STACK);
  drop(foot[0], 1, foot[1], B.oak_planks);
  drop(foot[0], 2, foot[1], B.bricks);
  // the log by the door (gen-places.js) is the post's top: it lies at the corner's foot now, off the walk
  // (it stays where it was only if the way into the mine steps over it, which no island has asked for)
  let log = c.log;
  const moved = log && !route.has(log.x + ',' + (log.y + 1) + ',' + log.z) ? drop(DEBRIS_FOOT_LOG[0], 1, DEBRIS_FOOT_LOG[1], B.oak_log) : null;
  if (moved) { set(ctx, log.x, log.y, log.z, 0); log = moved; } else if (log) rubble.push({ ...log, id: B.oak_log });
  if (more.includes(1)) { const [dx, dz] = pick(DEBRIS_PLANK); drop(dx, 1, dz, B.oak_planks); }
  const out = DEBRIS_YARD.slice();
  for (let n = more.includes(2) ? 2 : 1; n > 0; n--) {
    const [dx, dz] = out.splice(rand.int(out.length), 1)[0];
    if (get(dx, 0, dz) === B.grass && !BLOCK_SOLID[get(dx, 1, dz)]) drop(dx, 1, dz, B.bricks);
  }

  // ivy. The story's nearest-tree search (src/story/route.js) takes a log for a tree when leaves are
  // within three cells above its top, or beside it at its top three heights: no leaf goes there, so a
  // corner post is never "the nearest tree".
  const crowns = (dx, h, dz) => {
    for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let top = 0;
      for (let k = 1; k <= 3; k++) if (get(dx + ox, k, dz + oz) === B.oak_log) top = k;
      if (!top) continue;
      if (ox || oz ? h >= top && h <= top + 2 : h > top && h <= top + 3) return true;
    }
    return false;
  };
  const ivy = [];
  const east = IVY_EAST.sure.concat(rand() < 0.6 ? [pick(IVY_EAST.maybe)] : []);
  for (const [dx, h, dz] of [...toss(IVY_WALL), ...toss(IVY_ROOF), ...east]) {
    if (get(dx, h, dz) !== 0 || crowns(dx, h, dz) || onRoute(dx, h, dz)) continue;
    put(dx, h, dz, B.oak_leaves);
    ivy.push(at(dx, h, dz));
  }

  // the stray bricks: on the lowest layer, not under ivy, none beside another, never three in a line
  const strays = [];
  const stray = ([dx, dz]) => {
    if (get(dx, 4, dz) !== B.bricks || get(dx, 5, dz) !== 0) return;
    if (strays.some(s => Math.abs(s[0] - dx) + Math.abs(s[1] - dz) === 1)) return;
    if (strays.filter(s => s[0] === dx).length >= 2 || strays.filter(s => s[1] === dz).length >= 2) return;
    put(dx, 5, dz, B.bricks);
    strays.push([dx, dz]);
  };
  stray(pick(STRAY_SOUTH));
  stray(pick(STRAY_EAST));
  const want = 4 + rand.int(3);
  for (let tries = 0; tries < 60 && strays.length < want; tries++) stray([rand.int(5) - 2, rand.int(5) - 2]);

  // two or three floor boards rotted through, tall grass growing in the turf
  const spots = GRASS_FLOOR.filter(([dx, dz]) => get(dx, 1, dz) === 0);
  const grass = [];
  for (let n = 2 + rand.int(2); n > 0 && spots.length; n--) {
    const [dx, dz] = spots.splice(rand.int(spots.length), 1)[0];
    put(dx, 0, dz, B.grass);
    put(dx, 1, dz, B.tall_grass);
    grass.push(at(dx, 1, dz));
  }

  // the yard: a walk one block wide stays clear from the yard point north to the path and in at the
  // door; everywhere else within three blocks of the walls the grass has grown up, thickest against them
  const walk = [];
  for (let dz = YARD_FROM_CABIN.dz; dz >= 0; dz--) walk.push([YARD_FROM_CABIN.dx, dz]);
  for (let dx = YARD_FROM_CABIN.dx - 1; dx >= 2; dx--) walk.push([dx, 0]);
  const onWalk = new Set(walk.map(([dx, dz]) => dx + ',' + dz));
  for (const [dx, dz] of walk) if (PLANT[get(dx, 1, dz)]) put(dx, 1, dz, 0);
  const FLOWERS = [B.flower_red, B.flower_yellow, B.flower_blue, B.flower_white];
  const grown = [];
  let wild = 0;
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const ring = Math.max(Math.abs(dx), Math.abs(dz)), on = get(dx, 1, dz);
    if (ring >= 3 && PLANT[on] && on !== B.tall_grass) wild++;
    if (ring < 3 || onWalk.has(dx + ',' + dz) || get(dx, 0, dz) !== B.grass || on !== 0) continue;
    const p = YARD_GROWTH[ring - 3], r = hash2(X + dx, Z + dz, hs);
    if (r < p) grown.push({ dx, dz, q: r / p });
  }
  // the lowest rolls flower (each cell's roll is its own, so the order the yard is walked in does not matter)
  const flowering = grown.slice().sort((a, b) => a.q - b.q || a.dz - b.dz || a.dx - b.dx);
  const rolled = flowering.filter(g => g.q < YARD_FLOWERS).length;
  const nFlowers = Math.max(0, Math.min(YARD_FLOWERS_MAX - wild, Math.max(YARD_FLOWERS_MIN - wild, rolled)));
  flowering.forEach((g, i) => put(g.dx, 1, g.dz, i < nFlowers ? FLOWERS[Math.floor(hash2(X + g.dx, Z + g.dz, hs + 1) * 4)] : B.tall_grass));

  Object.assign(c, {
    log, rubble, grass, ivy, eave,
    strays: strays.map(([dx, dz]) => at(dx, 5, dz)),
    walk: walk.map(([dx, dz]) => ({ x: X + dx, z: Z + dz })),
    grown: grown.length,
  });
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
