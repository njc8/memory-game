// The parkour course (phase 5, lane parkour): its own world for ?mode=parkour. docs/PHASE5.md "Lane parkour".
// gen.js generate(world, seed, {mode: 'parkour'}) calls buildParkour(ctx, phase) with the same generation
// context every phase gets and its phase timer, then recomputes the tops and finishes.
//
// A small painted island in a wide sea, and in the middle a climb from the grass to a garden above the
// clouds, 45 blocks up. Seven sections, each with its own look and one idea, then the summit:
//   1 garden    stepping stones across a pond, then stacks of garden stones rising to the big tree
//   2 tree      a spiral of leaf clumps and branch ends round the trunk of a huge oak
//   3 beams     narrow plank beams on tall posts, straight and diagonal, out of the canopy
//   4 water     a water tower: a glass column you swim up (Space) and climb out of at the top
//   5 pillars   one block wide sandstone pillars at changing heights
//   6 sprint    toy-box wool platforms with gaps that want a sprint jump (double tap W)
//   7 clouds    cloud steps up to the summit
//   summit      a little sunlit garden with the golden trophy on a pedestal
// The course is fixed: every block of it comes from the numbers below, never from the seed, so every run is
// the same climb and times compare. The seed (config.parkour.seed) only scatters the island's flowers and
// trees, which never touch the course (it is cleared round every stone and along every jump).
//
// buildParkour returns { spawn, course }:
//   spawn   {x, y, z, yaw, pitch} the middle of the start pad, facing the first stepping stone
//   course  {
//     ground       the height your feet are at on the island's grass
//     sea          the water level (world.sea)
//     sections     [{n, key, name}] the seven sections in order
//     path         [stone] every standing place of the climb in order, from the start pad to the summit;
//                  a stone is {x0, z0, x1, z1, top, section, move, cp?}: inclusive block cells, the height
//                  the feet stand at, and how you get onto it from the stone before: 'start', 'jump', 'walk'
//                  (a step or a step up), 'sprint' (a sprint jump) or 'swim' (up the water tower)
//     checkpoints  [{n, x, y, z, yaw, pad}] the first stone of each section (n 1..7): where you wake after a
//                  fall, on the middle of the pad, facing on along the course; pad is the stone
//     trophy       {x0, y0, z0, x1, y1, z1, x, y, z} the golden trophy and its pedestal as a box (world
//                  units), and its middle
//     summit       {x, y, z, r} the garden at the top: its middle at feet height, and its radius
//     tube         {x0, z0, x1, z1, y0, y1} the water tower's water (inclusive cells)
//   }
import { oak, birch, flowersAndGrass } from './gen-plants.js';
import { hash2 } from './noise.js';

export const PARKOUR = {
  sea: 20,          // the water level (world.sea)
  ground: 21,       // the grass layer: feet stand at 22
  islandR: 40,      // the island's radius round the middle of the world (the shore wanders a little)
  trunk: 2,         // the big oak's trunk: cells -2..1 round the middle, 4 x 4
  sky: 4,           // blocks kept clear above every stone and along every jump
};

export const SECTIONS = [
  { n: 1, key: 'garden', name: 'The garden' },
  { n: 2, key: 'tree', name: 'The big tree' },
  { n: 3, key: 'beams', name: 'The beams' },
  { n: 4, key: 'water', name: 'The water tower' },
  { n: 5, key: 'pillars', name: 'The pillars' },
  { n: 6, key: 'sprint', name: 'The toy box' },
  { n: 7, key: 'clouds', name: 'The clouds' },
];

export function buildParkour(ctx, phase) {
  let course = null;
  phase('island', shapeIsland);
  phase('tree', growBigTree);
  phase('plants', plantIsland);
  phase('course', c => { course = buildCourse(c); });
  const s = course.checkpoints[0];
  return { spawn: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: -0.12 }, course };
}

// ---------------------------------------------------------------- the island
// Grass at PARKOUR.ground over soil and stone, a sandy shore, the sea floor falling away to the edges.
function shapeIsland(ctx) {
  const { sx, sz, plane, data, B } = ctx, { cx, cz } = ctx.L, G = PARKOUR.ground, sea = PARKOUR.sea, R = PARKOUR.islandR;
  const nShore = ctx.noise(301);
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = z * sx + x, dx = x + 0.5 - cx, dz = z + 0.5 - cz;
    const r = Math.hypot(dx, dz) / (R * (1 + 0.12 * nShore.fbm2(x / 22, z / 22, 2)));
    let top, cover;
    if (r < 0.86) { top = G; cover = B.grass; }
    else if (r < 0.93) { top = G; cover = B.sand; }
    else if (r < 1) { top = sea; cover = B.sand; }
    else { top = Math.max(9, Math.round(sea - 1 - (r - 1) * 9)); cover = r < 1.25 ? B.sand : r < 1.6 ? B.gravel : B.clay; }
    data[i] = B.deep_stone;
    for (let y = 1; y < top - 3; y++) data[y * plane + i] = B.stone;
    for (let y = Math.max(1, top - 3); y < top; y++) data[y * plane + i] = cover === B.grass ? B.dirt : B.sand;
    data[top * plane + i] = cover;
    for (let y = top + 1; y <= sea; y++) data[y * plane + i] = B.water;
    ctx.H[i] = top;
    ctx.land[i] = top >= G ? 1 : 0;
    ctx.meadow[i] = top >= G && cover === B.grass ? 0.35 : 0;
  }
}

// ---------------------------------------------------------------- the big oak
// A 4 x 4 trunk from the grass to y 39 with a few roots, and a wide crown round y 42.
const TRUNK_TOP = 39, CROWN = { y: 42.5, r: 7, ry: 4.6 };
function growBigTree(ctx) {
  const { B } = ctx, { cx, cz } = ctx.L, G = PARKOUR.ground, T = PARKOUR.trunk;
  const set = (x, y, z, id) => ctx.world.setRaw(cx + x, y, cz + z, id);
  for (let y = G + 1; y <= TRUNK_TOP; y++) for (let z = -T; z < T; z++) for (let x = -T; x < T; x++) set(x, y, z, B.oak_log);
  // roots: a block or two at the foot of each face
  for (const [x, z, h] of [[-3, -1, 2], [-3, 0, 1], [2, 0, 2], [2, -2, 1], [-1, -3, 2], [0, -3, 1], [1, 2, 1], [-2, 2, 2]]) {
    for (let y = G + 1; y <= G + h; y++) set(x, y, z, B.oak_log);
  }
  // the crown: a lumpy ellipsoid of leaves, with a few boughs of log inside it
  const n = ctx.noise(311);
  const r = CROWN.r, ry = CROWN.ry;
  for (let y = Math.floor(CROWN.y - ry); y <= Math.ceil(CROWN.y + ry); y++) {
    for (let z = -r - 2; z <= r + 2; z++) for (let x = -r - 2; x <= r + 2; x++) {
      const d = Math.hypot((x + 0.5) / r, (z + 0.5) / r, (y + 0.5 - CROWN.y) / ry) + 0.16 * n.n3(x / 3, y / 3, z / 3);
      if (d < 1 && ctx.world.get(cx + x, y, cz + z) === 0) set(x, y, z, B.oak_leaves);
    }
  }
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let k = 2; k <= 5; k++) set(Math.round(dx * k - (dx < 0 ? 1 : 0)), TRUNK_TOP - 1 + (k >> 1), Math.round(dz * k - (dz < 0 ? 1 : 0)), B.oak_log);
  }
  // keep flowers and the island's own trees off the trunk and the roots
  for (let z = -6; z <= 5; z++) for (let x = -6; x <= 5; x++) ctx.reserved[(cz + z) * ctx.sx + cx + x] |= 3;
}

// ---------------------------------------------------------------- flowers and trees
// A ring of oaks and birches near the shore, and flowers and tall grass over the island, all kept off the
// course's corner of the island (reserved) and cleared off the course itself later anyway.
function plantIsland(ctx) {
  const { sx, sz, B } = ctx, { cx, cz } = ctx.L, G = PARKOUR.ground, rand = ctx.rand(320);
  ctx.ground = ctx.H;
  // the course's ground: the garden, the posts and pillars, the tower
  const keep = (x0, z0, x1, z1, bit = 2) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) ctx.reserved[(cz + z) * sx + cx + x] |= bit; };
  keep(-26, -24, 26, 30);
  let trees = 0;
  for (let k = 0; k < 90 && trees < 22; k++) {
    const a = rand() * Math.PI * 2, r = 27 + rand() * 9;
    const x = Math.floor(cx + Math.cos(a) * r), z = Math.floor(cz + Math.sin(a) * r), i = z * sx + x;
    if (ctx.reserved[i] || ctx.world.get(x, G, z) !== B.grass) continue;
    if ((rand() < 0.65 ? oak : birch)(ctx, x, G, z, rand(), rand)) {
      trees++;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) ctx.reserved[(z + dz) * sx + x + dx] |= 2;
    }
  }
  ctx.info.trees = trees;
  // flowers everywhere but on the course's own cells; the garden gets more of them below (buildCourse)
  for (let i = 0; i < sx * sz; i++) if (ctx.reserved[i] & 2) ctx.reserved[i] = (ctx.reserved[i] & ~2) | 0;
  flowersAndGrass(ctx);
}

// ---------------------------------------------------------------- the course
// Every stone in local coordinates round the middle of the world (x east, z south), then placed.
function buildCourse(ctx) {
  const { B, world } = ctx, { cx, cz } = ctx.L, G = PARKOUR.ground, sea = PARKOUR.sea;
  const set = (x, y, z, id) => world.setRaw(cx + x, y, cz + z, id);
  const get = (x, y, z) => world.get(cx + x, y, cz + z);
  const path = [];
  const later = [];        // blocks placed after the clearing (the stones themselves, posts, the tower)
  const put = (x, y, z, id) => later.push([x, y, z, id]);
  let section = 1;

  // A stone: the top layer at top - 1 over x0..x1, z0..z1, and what holds it up:
  //   'float' nothing; 'stack' the same block down to the ground; 'column' `base` down to the ground;
  //   'pond' cobble down to the pond's floor
  function stone(x0, z0, x1, z1, top, id, { move = 'jump', hold = 'float', base = id, cp = false, under = null } = {}) {
    const s = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), top, section, move };
    for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) {
      put(x, top - 1, z, id);
      if (hold === 'stack' || hold === 'column') for (let y = top - 2; y > G - 1; y--) put(x, y, z, hold === 'stack' ? id : base);
      else if (hold === 'pond') for (let y = top - 2; y >= G - 2; y--) put(x, y, z, base);
      if (under) put(x, top - 2, z, under);
    }
    if (cp) s.cp = true;
    path.push(s);
    return s;
  }
  // A checkpoint pad: stone bricks, with a lantern on a post beside it at `post` (local x, z).
  function pad(x0, z0, x1, z1, top, post, opts = {}) {
    const s = stone(x0, z0, x1, z1, top, B.stone_bricks, { ...opts, cp: true });
    const [px, pz] = post;
    put(px, top - 1, pz, B.stone_bricks);
    if (opts.hold === 'column' || opts.hold === 'stack') for (let y = top - 2; y > G - 1; y--) put(px, y, pz, B.stone_bricks);
    put(px, top, pz, B.pine_log);
    put(px, top + 1, pz, B.pine_log);
    put(px, top + 2, pz, B.lantern);
    s.post = { x: px, z: pz };
    return s;
  }

  // ---- 1 the garden: across the pond on stepping stones, then up the garden stones to the tree
  section = 1;
  pad(-1, 26, 1, 28, G + 1, [2, 28], { move: 'start' });
  // the pond under the first stones
  for (let z = 12; z <= 26; z++) for (let x = -7; x <= 6; x++) {
    const d = Math.hypot((x + 0.5 + 0.5) / 5.2, (z + 0.5 - 19.5) / 6.4);
    if (d >= 1.18) continue;
    if (d >= 1) { set(x, G, z, B.sand); continue; }
    set(x, G, z, B.water); set(x, G - 1, z, d < 0.55 ? B.clay : B.sand);
    ctx.H[(cz + z) * ctx.sx + cx + x] = G - 1;
  }
  stone(0, 24, 0, 24, G + 1, B.cobblestone, { hold: 'pond' });
  stone(0, 22, 0, 22, G + 1, B.cobblestone, { hold: 'pond' });
  stone(-1, 19, 0, 20, G + 1, B.cobblestone, { hold: 'pond' });
  stone(-2, 17, -2, 17, G + 1, B.cobblestone, { hold: 'pond' });
  stone(-2, 15, -2, 15, G + 1, B.cobblestone, { hold: 'pond' });
  stone(-2, 13, -2, 13, G + 2, B.cobblestone, { hold: 'stack' });
  stone(-1, 10, 0, 11, G + 3, B.cobblestone, { hold: 'stack' });
  stone(0, 8, 0, 8, G + 3, B.cobblestone, { hold: 'stack' });
  stone(-1, 5, 0, 6, G + 4, B.cobblestone, { hold: 'stack' });

  // ---- 2 the big tree: leaf clumps and branch ends hugging the trunk, round it clockwise seen from above
  // (south, west, north, east), one block up and one block across each time
  section = 2;
  const ring = [[-1, 2], [-4, 2], [-4, -1], [-4, -4], [-1, -4], [2, -4], [2, -1], [2, 2], [-1, 2], [-4, 2], [-4, -1]];
  const T2 = G + 5;
  pad(-1, 2, 0, 3, T2, [1, 4], { hold: 'column' });
  for (let k = 1; k < 10; k++) {
    const [x0, z0] = ring[k], leafy = k % 3 !== 2;
    stone(x0, z0, x0 + 1, z0 + 1, T2 + k, leafy ? B.oak_leaves : B.oak_log, { under: leafy ? B.oak_log : null });
  }

  // ---- 3 the beams: out of the canopy on plank beams held up by tall pine posts
  section = 3;
  const T3 = T2 + 10;
  pad(-4, -1, -3, 0, T3, [-4, -2]);
  const beam = (cells, top, opts) => {
    const xs = cells.map(c => c[0]), zs = cells.map(c => c[1]);
    if (cells.length > 1 && new Set(xs).size > 1 && new Set(zs).size > 1) {
      // a diagonal beam: each cell its own stone of the path, walked corner to corner
      cells.forEach((c, i) => stone(c[0], c[1], c[0], c[1], top, B.oak_planks, { move: i ? 'walk' : (opts && opts.move) || 'jump' }));
      return;
    }
    stone(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), top, B.oak_planks, opts);
  };
  beam([[-6, -1], [-11, -1]], T3);
  beam([[-13, -1], [-17, -1]], T3 + 1);
  beam([[-19, -1]], T3 + 2);                                   // the corner: land, turn north, walk on
  beam([[-19, -2], [-19, -7]], T3 + 2, { move: 'walk' });
  beam([[-18, -9], [-17, -10], [-16, -11], [-15, -12]], T3 + 3);
  beam([[-15, -13], [-10, -13]], T3 + 4, { move: 'walk' });
  // a few posts under the beams, down to the grass (one a beam: more read as a fence from the start)
  for (const [x, z] of [[-9, -1], [-15, -1], [-19, -4], [-17, -10], [-12, -13]]) {
    const top = path.find(s => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.section === 3).top;
    for (let y = top - 2; y > G; y--) put(x, y, z, B.pine_log);
  }

  // ---- 4 the water tower: a brick tower with a glass column of water on top; in at a door at the bottom
  // (west), out over a notch at the top (east)
  section = 4;
  const T4 = T3 + 5, W = { x0: -5, z0: -14, x1: -4, z1: -13, y0: T4, y1: T4 + 11 };
  pad(-8, -14, -7, -13, T4, [-8, -15], { hold: 'column' });
  for (let z = W.z0 - 1; z <= W.z1 + 1; z++) for (let x = W.x0 - 1; x <= W.x1 + 1; x++) {
    for (let y = G + 1; y < W.y0; y++) put(x, y, z, B.stone_bricks);
    const wall = x < W.x0 || x > W.x1 || z < W.z0 || z > W.z1;
    for (let y = W.y0; y <= W.y1; y++) put(x, y, z, wall ? B.glass : B.water);
  }
  for (let z = W.z0; z <= W.z1; z++) {
    put(W.x0 - 1, W.y0, z, 0); put(W.x0 - 1, W.y0 + 1, z, 0);
    put(W.x1 + 1, W.y1, z, 0);
  }
  path.push({ x0: W.x0, z0: W.z0, x1: W.x1, z1: W.z1, top: W.y0, section, move: 'walk', water: true });

  // ---- 5 the pillars: sandstone, one block wide, from the ledge at the top of the tower
  section = 5;
  const T5 = W.y1;
  pad(W.x1 + 2, W.z0, W.x1 + 3, W.z1, T5, [W.x1 + 3, W.z0 - 1], { move: 'swim' });
  for (let y = G + 1; y < T5 - 1; y++) for (let z = W.z0; z <= W.z1; z++) put(W.x1 + 2, y, z, B.stone_bricks);
  const pillars = [[1, -13, 1], [3, -14, 2], [5, -13, 2], [7, -14, 1], [9, -15, 2], [11, -16, 3], [13, -17, 3], [15, -18, 4]];
  for (const [x, z, h] of pillars) stone(x, z, x, z, T5 + h, B.sandstone, { hold: 'stack' });

  // ---- 6 the toy box: wool platforms with long gaps, south down the east of the island
  section = 6;
  const T6 = T5 + 5;
  pad(17, -20, 18, -18, T6, [19, -20], { hold: 'column' });
  const toy = [
    [17, -14, 18, -12, T6, B.wool_red, 'sprint'],
    [17, -10, 18, -8, T6 + 1, B.wool_yellow, 'jump'],
    [17, -4, 18, -2, T6 + 1, B.wool_blue, 'sprint'],
    [17, 0, 18, 2, T6 + 2, B.wool_green, 'jump'],
    [17, 7, 18, 9, T6 + 1, B.wool_pink, 'sprint'],
    [17, 11, 18, 13, T6 + 2, B.wool_purple, 'jump'],
    [17, 15, 19, 17, T6 + 3, B.wool_yellow, 'jump'],
  ];
  for (const [x0, z0, x1, z1, top, id, move] of toy) stone(x0, z0, x1, z1, top, id, { move, under: B.oak_planks });

  // ---- 7 the clouds, west and up to the summit
  section = 7;
  const T7 = T6 + 3;
  pad(12, 15, 13, 17, T7, [13, 18], { move: 'sprint' });
  const clouds = [[8, 14, 10, 16], [7, 10, 9, 12], [3, 9, 5, 11], [-1, 10, 1, 12], [-5, 9, -3, 11], [-6, 5, -4, 7]];
  clouds.forEach(([x0, z0, x1, z1], i) => stone(x0, z0, x1, z1, T7 + 1 + i, B.wool_white));

  // ---- the summit: a little garden above the clouds with the trophy in the middle
  const TS = T7 + 7, SR = 4.6;
  for (let z = -6; z <= 6; z++) for (let x = -6; x <= 6; x++) {
    const d = Math.hypot(x + 0.5, z + 0.5);
    if (d < SR) put(x, TS - 1, z, B.grass);
    if (d < SR - 0.8) put(x, TS - 2, z, B.dirt);
    if (d < SR - 2) put(x, TS - 3, z, B.dirt);
    if (d < 1.2) put(x, TS - 4, z, B.dirt);
  }
  path.push({ x0: -3, z0: 1, x1: -1, z1: 3, top: TS, section: 8, move: 'jump', summit: true });
  const trophy = { x: 0, z: 0 };
  // a 3 x 3 pedestal right under the cup, so nothing overhangs: you touch its side, and can fly straight up
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) put(x, TS, z, B.stone_bricks);
  put(0, TS + 1, 0, B.gold_block);
  for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) put(x, TS + 2, z, x || z ? B.gold_block : B.lantern);

  // ---- clear the sky round the course, then place it
  const clear = (x, y, z) => { if (y > G && y < ctx.sy) set(x, y, z, 0); };
  for (const s of path) {
    if (s.water || s.summit) continue;
    for (let y = s.top; y < s.top + PARKOUR.sky; y++) for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) clear(x, y, z);
  }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if (a.water || b.water || b.move === 'swim') continue;
    const ax = (a.x0 + a.x1 + 1) / 2, az = (a.z0 + a.z1 + 1) / 2, bx = (b.x0 + b.x1 + 1) / 2, bz = (b.z0 + b.z1 + 1) / 2;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 3) + 1, y0 = Math.max(a.top, b.top);
    for (let k = 0; k <= n; k++) {
      const t = k / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      for (let y = y0; y < y0 + PARKOUR.sky; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (Math.hypot(dx * 0.7, dz * 0.7) > 1) continue;
        clear(Math.floor(px + dx * 0.7), y, Math.floor(pz + dz * 0.7));
      }
    }
  }
  for (const [x, y, z, id] of later) set(x, y, z, id);

  // flowers in the summit garden and round the start, a birch at the back of the summit
  const rand = ctx.rand(330), hs = ctx.hashSeed(331);
  const blooms = [B.flower_red, B.flower_yellow, B.flower_blue, B.flower_white];
  for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) {
    if (Math.abs(x) <= 1 && Math.abs(z) <= 1) continue;
    if (get(x, TS - 1, z) !== B.grass || get(x, TS, z) !== 0) continue;
    const h = hash2(cx + x, cz + z, hs);
    if (h < 0.3) set(x, TS, z, blooms[Math.floor(h * 13) % 4]);
    else if (h < 0.45) set(x, TS, z, B.tall_grass);
  }
  birch(ctx, cx - 3, TS - 1, cz - 3, 0.4, rand);
  for (let z = 22; z <= 32; z++) for (let x = -6; x <= 6; x++) {
    if (get(x, G, z) !== B.grass || get(x, G + 1, z) !== 0) continue;
    const h = hash2(cx + x, cz + z, hs + 1);
    if (h < 0.22) set(x, G + 1, z, blooms[Math.floor(h * 17) % 4]);
  }

  // ---- what the game needs to know, in world coordinates
  const W0 = s => ({ ...s, x0: s.x0 + cx, x1: s.x1 + cx, z0: s.z0 + cz, z1: s.z1 + cz, ...(s.post ? { post: { x: s.post.x + cx, z: s.post.z + cz } } : {}) });
  const wpath = path.map(W0);
  const mid = s => ({ x: (s.x0 + s.x1 + 1) / 2, z: (s.z0 + s.z1 + 1) / 2 });
  const checkpoints = [];
  wpath.forEach((s, i) => {
    if (!s.cp) return;
    const next = wpath[i + 1], m = mid(s), t = mid(next);
    checkpoints.push({ n: checkpoints.length + 1, x: m.x, y: s.top, z: m.z, yaw: Math.atan2(-(t.x - m.x), -(t.z - m.z)), pad: s, index: i });
  });
  const tx = cx + trophy.x, tz = cz + trophy.z;
  return {
    ground: G + 1, sea,
    sections: SECTIONS.map(s => ({ ...s })),
    path: wpath, checkpoints,
    trophy: { x0: tx - 1, y0: TS, z0: tz - 1, x1: tx + 2, y1: TS + 3, z1: tz + 2, x: tx + 0.5, y: TS + 1.5, z: tz + 0.5 },
    summit: { x: tx + 0.5, y: TS, z: tz + 0.5, r: SR },
    tube: { x0: W.x0 + cx, z0: W.z0 + cz, x1: W.x1 + cx, z1: W.z1 + cz, y0: W.y0, y1: W.y1 },
  };
}
