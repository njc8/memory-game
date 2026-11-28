// Plants: trees by region (oaks in the forest and dotted over the meadow, birches in the grove, pines
// on the highlands), pumpkin patches at the forest edge, flower clusters and tall grass.
// Trunks stand only on grass or dirt and leaves only fill air, so nothing overwrites the world.
import { smooth, hash2 } from './noise.js';
import { NO_FLOWERS } from './gen-story.js';

// Sixteen compass directions (unit vectors written out, so no trig is needed).
const DIRS16 = [[1, 0], [0.924, 0.383], [0.707, 0.707], [0.383, 0.924], [0, 1], [-0.383, 0.924], [-0.707, 0.707], [-0.924, 0.383],
  [-1, 0], [-0.924, -0.383], [-0.707, -0.707], [-0.383, -0.924], [0, -1], [0.383, -0.924], [0.707, -0.707], [0.924, -0.383]];

export function growPlants(ctx) {
  const { sx, sz } = ctx;
  // ground = highest block of terrain and structures, before any plant grows
  const ground = new Int16Array(sx * sz);
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    let y = ctx.sy - 1;
    while (y > 0 && ctx.world.get(x, y, z) === 0) y--;
    ground[z * sx + x] = y;
  }
  ctx.ground = ground;
  // keep trees out of cave mouths
  for (const m of ctx.info.mouths) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const x = m.x + dx, z = m.z + dz;
    if (x >= 0 && z >= 0 && x < sx && z < sz) ctx.reserved[z * sx + x] |= 2;
  }
  const trees = plantTrees(ctx);
  pumpkinPatches(ctx);
  flowersAndGrass(ctx);
  ctx.info.trees = trees;
}

// Weight of the pine highlands at a column: the highlands, below the bare stone.
const pineWeight = (ctx, i) => smooth(0.04, 0.3, ctx.high[i]);

function plantTrees(ctx) {
  const { sx, sz, sea, B, ground } = ctx;
  const rand = ctx.rand(80);
  const taken = new Uint8Array(sx * sz);
  const c = ctx.info.cabin, spx = c.x + 4, spz = c.z + 9;
  const counts = { oak: 0, birch: 0, pine: 0 };
  for (let gz = 1; gz < sz / 3 - 1; gz++) for (let gx = 1; gx < sx / 3 - 1; gx++) {
    const x = gx * 3 + rand.int(3), z = gz * 3 + rand.int(3), i = z * sx + x;
    const roll = rand(), pick = rand(), size = rand();
    const forest = ctx.forest[i], grove = ctx.grove[i], meadow = ctx.meadow[i], pine = pineWeight(ctx, i);
    const rest = Math.max(0, 1 - Math.max(forest, grove, meadow, pine));
    const wOak = forest * 0.62 + meadow * 0.075 + rest * 0.07;
    const wBirch = grove * 0.42 + rest * 0.025;
    const wPine = pine * 0.5 + rest * 0.005;
    if (roll >= wOak + wBirch + wPine) continue;
    const g = ground[i], id = ctx.world.get(x, g, z);
    if ((id !== B.grass && id !== B.dirt) || g <= sea + 1 || g !== ctx.H[i] || ctx.reserved[i]) continue;
    // no tree (leaves included) within 8 blocks of the cabin's walls, measured square like the walls
    // (the walls are 2 from the middle and a canopy reaches 3 from its trunk), no trunk within 4 of spawn
    if (Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) < 13 || (x - spx) ** 2 + (z - spz) ** 2 < 5 * 5) continue;
    let crowded = false;
    for (let dz = -2; dz <= 2 && !crowded; dz++) for (let dx = -2; dx <= 2; dx++) if (taken[(z + dz) * sx + x + dx]) { crowded = true; break; }
    if (crowded) continue;
    const t = pick * (wOak + wBirch + wPine);
    const kind = t < wOak ? 'oak' : t < wOak + wBirch ? 'birch' : 'pine';
    const ok = kind === 'oak' ? oak(ctx, x, g, z, size, rand) : kind === 'birch' ? birch(ctx, x, g, z, size, rand) : pineTree(ctx, x, g, z, size, rand);
    if (ok) { taken[i] = 1; counts[kind]++; }
  }
  return counts;
}

function trunkFits(ctx, x, g, z, h) {
  for (let y = g + 1; y <= g + h + 1; y++) if (ctx.world.get(x, y, z) !== 0) return false;
  return g + h + 3 < ctx.sy;
}
function leaf(ctx, x, y, z, id) {
  if (x >= 0 && z >= 0 && x < ctx.sx && z < ctx.sz && y < ctx.sy && ctx.world.get(x, y, z) === 0) ctx.world.setRaw(x, y, z, id);
}

// Round oak: trunk 4-6 with a soft ball of leaves (the prototype's tree).
export function oak(ctx, x, g, z, size, rand) {
  const { B } = ctx, th = 4 + Math.floor(size * 3);
  if (!trunkFits(ctx, x, g, z, th)) return false;
  for (let k = 1; k <= th; k++) ctx.world.setRaw(x, g + k, z, B.oak_log);
  const cy = g + th;
  for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const r2 = dx * dx + dz * dz + (dy - 0.2) * (dy - 0.2) * 1.5, lim = dy >= 1 ? 2.4 : 5.2;
    if (r2 > lim + rand() * 1.2) continue;
    if (dx === 0 && dz === 0 && dy <= 0) continue;
    leaf(ctx, x + dx, cy + dy, z + dz, B.oak_leaves);
  }
  return true;
}

// Birch: a taller, slimmer trunk with a narrow crown.
export function birch(ctx, x, g, z, size, rand) {
  const { B } = ctx, th = 5 + Math.floor(size * 3);
  if (!trunkFits(ctx, x, g, z, th)) return false;
  for (let k = 1; k <= th; k++) ctx.world.setRaw(x, g + k, z, B.birch_log);
  const top = g + th;
  for (let dy = -3; dy <= 1; dy++) {
    const r = dy <= -1 ? 2 : 1;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (dx === 0 && dz === 0 && dy <= 0) continue;
      const corner = Math.abs(dx) === r && Math.abs(dz) === r;
      if (corner && (r === 1 || dy === 1 || rand() < 0.6)) continue;
      if (dy === 1 && (dx !== 0 && dz !== 0)) continue;
      leaf(ctx, x + dx, top + dy, z + dz, B.birch_leaves);
    }
  }
  return true;
}

// Pine: trunk 6-9 and a conical canopy of alternating rings, widest near the bottom.
function pineTree(ctx, x, g, z, size, rand) {
  const { B } = ctx, th = 6 + Math.floor(size * 4);
  if (!trunkFits(ctx, x, g, z, th)) return false;
  for (let k = 1; k <= th; k++) ctx.world.setRaw(x, g + k, z, B.pine_log);
  const top = g + th, depth = th - 2;
  leaf(ctx, x, top + 1, z, B.pine_leaves);
  for (let k = 0; k <= depth; k++) {
    let r = Math.min(3, 0.6 + k * 0.42);
    if (k % 2 === 1) r -= 0.7;
    const r2 = r * r + 0.3;
    const ri = Math.ceil(r);
    for (let dz = -ri; dz <= ri; dz++) for (let dx = -ri; dx <= ri; dx++) {
      if (dx === 0 && dz === 0) continue;
      if (dx * dx + dz * dz > r2 + (rand() < 0.2 ? 1 : 0)) continue;
      leaf(ctx, x + dx, top - k, z + dz, B.pine_leaves);
    }
  }
  return true;
}

// Three or four patches of 2-4 pumpkins around the oak forest's edge.
function pumpkinPatches(ctx) {
  const { sx, B, ground, L } = ctx, rand = ctx.rand(81), f = L.forest;
  const start = rand.int(16), n = 3 + (rand() < 0.5 ? 1 : 0);
  let placed = 0;
  const patches = [];
  for (let p = 0; p < n; p++) {
    let site = null;
    for (let tries = 0; tries < 3 && !site; tries++) {   // evenly spaced around the forest; nudge if blocked
      const [ux, uz] = DIRS16[(start + Math.floor(p * 16 / n) + tries) % 16];
      for (let r = 20; r <= 36 && !site; r++) {
        const x = Math.round(f.x + ux * r), z = Math.round(f.z + uz * r), i = z * sx + x;
        const w = ctx.forest[i];
        if (w < 0.08 || w > 0.5 || ctx.reserved[i]) continue;
        if (ctx.world.get(x, ground[i], z) === B.grass && ctx.world.get(x, ground[i] + 1, z) === 0) site = { x, z };
      }
    }
    if (!site) continue;
    const want = 2 + rand.int(3);
    let got = 0;
    for (let t = 0; t < 20 && got < want; t++) {
      const x = site.x + rand.int(3) - 1, z = site.z + rand.int(3) - 1, i = z * sx + x, g = ground[i];
      if (ctx.world.get(x, g, z) !== B.grass || ctx.world.get(x, g + 1, z) !== 0 || ctx.reserved[i]) continue;
      ctx.world.setRaw(x, g + 1, z, B.pumpkin);
      got++;
    }
    if (got) { patches.push({ x: site.x, z: site.z, n: got }); placed += got; }
  }
  ctx.info.pumpkins = patches;
  return placed;
}

// Flowers in single-colour clusters (meadow: all four colours; forest: red and white; grove: yellow
// and blue), then tall grass on about 15% of the meadow's open grass.
export function flowersAndGrass(ctx) {
  const { sx, sz, B, ground } = ctx, rand = ctx.rand(82), hs = ctx.hashSeed(82);
  const MEADOW = [B.flower_red, B.flower_yellow, B.flower_blue, B.flower_white];
  const FOREST = [B.flower_red, B.flower_white], GROVE = [B.flower_yellow, B.flower_blue], HIGH = [B.flower_white, B.flower_blue];
  const open = (x, z) => {
    if (x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1) return -1;
    const i = z * sx + x, g = ground[i];
    if (ctx.reserved[i] & 1 || ctx.world.get(x, g, z) !== B.grass || ctx.world.get(x, g + 1, z) !== 0) return -1;
    return g;
  };
  let flowers = 0;
  for (let gz = 0; gz < sz / 6; gz++) for (let gx = 0; gx < sx / 6; gx++) {
    const x = gx * 6 + rand.int(6), z = gz * 6 + rand.int(6);
    const roll = rand(), pick = rand(), size = rand();
    if (x >= sx || z >= sz) continue;
    const i = z * sx + x, m = ctx.meadow[i], f = ctx.forest[i], gr = ctx.grove[i], hi = pineWeight(ctx, i);
    const chance = 0.12 + m * 0.5 + f * 0.18 + gr * 0.35 - hi * 0.06;
    if (roll >= chance) continue;
    const top = Math.max(m, f, gr, hi);
    const pal = top === m || top < 0.3 ? MEADOW : top === f ? FOREST : top === gr ? GROVE : HIGH;
    const id = pal[Math.floor(pick * pal.length)];
    const n = 3 + Math.floor(size * 6);
    let got = 0;
    for (let t = 0; t < n * 3 && got < n; t++) {
      const fx = x + rand.int(5) - 2, fz = z + rand.int(5) - 2, g = open(fx, fz);
      if (g < 0 || ctx.reserved[fz * sx + fx] & NO_FLOWERS) continue;   // the story flower stays the only one near the door
      ctx.world.setRaw(fx, g + 1, fz, id);
      got++;
    }
    flowers += got;
  }
  let grass = 0;
  for (let z = 1; z < sz - 1; z++) for (let x = 1; x < sx - 1; x++) {
    const g = open(x, z);
    if (g < 0) continue;
    const i = z * sx + x;
    const p = 0.07 + ctx.meadow[i] * 0.08 + ctx.forest[i] * 0.1 + ctx.grove[i] * 0.03;
    if (hash2(x, z, hs) < p) { ctx.world.setRaw(x, g + 1, z, B.tall_grass); grass++; }
  }
  ctx.info.flowers = flowers;
  ctx.info.tallGrass = grass;
}
