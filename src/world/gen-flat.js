// The multiplayer world (docs/PHASE2.md, "Worlds"): a flat lawn for a class to build on together.
// Grass at y 30 over three layers of soil, stone and a deep-stone floor; copses of oak and birch with
// open lawns between them, flower clusters and tall grass, and one pond near the middle whose water
// lies level with the grass. You arrive in the middle of the world, on a clear lawn, looking at the pond.
// Same rules as the island: deterministic from the seed, exact arithmetic for anything that decides a
// block (see noise.js), each phase with its own salted random stream.
import { smooth } from './noise.js';
import { oak, birch, flowersAndGrass } from './gen-plants.js';

export const FLAT = {
  ground: 30,     // the grass layer; also the world's water level (world.sea), so the pond refills like the sea
  soil: 3,        // layers of soil under the grass
  pond: { dx: 13, dz: -10, rx: 7.5, rz: 5.5 },   // offset from the middle; up to 3 deep
  lawn: 12,       // no trees this close to the spawn
  edge: 4,        // nor this close to the edge of the world
};

// Layers, plus the region weights the plant code reads: copses (oak in `forest`, birch in `grove`)
// and a light meadow everywhere for flowers and tall grass.
export function fillFlat(ctx) {
  const { sx, sz, plane, data, B } = ctx, G = FLAT.ground, soilTop = G - FLAT.soil;
  const nCopse = ctx.noise(90), nKind = ctx.noise(91);
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = z * sx + x;
    data[i] = B.deep_stone;
    for (let y = 1; y < soilTop; y++) data[y * plane + i] = B.stone;
    for (let y = soilTop; y < G; y++) data[y * plane + i] = B.dirt;
    data[G * plane + i] = B.grass;
    const copse = smooth(0.07, 0.24, nCopse.fbm2(x / 38, z / 38, 3));
    const b = smooth(-0.03, 0.09, nKind.fbm2(x / 64 + 11, z / 64 - 5, 2));
    ctx.H[i] = G;
    ctx.land[i] = 1;
    ctx.forest[i] = copse * (1 - b);
    ctx.grove[i] = copse * b;
    ctx.meadow[i] = 0.25 * (1 - copse);
  }
  // a clear lawn at the spawn: no trees within FLAT.lawn, nothing at all on the spawn block's neighbours
  const { cx, cz } = ctx.L, r = FLAT.lawn;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dz * dz > r * r) continue;
    ctx.reserved[(cz + dz) * sx + cx + dx] |= Math.abs(dx) <= 1 && Math.abs(dz) <= 1 ? 1 : 2;
  }
}

// One pond: an irregular oval, deepest in the middle, on a bed of sand, clay and gravel, with a sandy rim.
export function digPond(ctx) {
  const { sx, sz, plane, data, B } = ctx, G = FLAT.ground, P = FLAT.pond;
  const px = ctx.L.cx + P.dx + 0.5, pz = ctx.L.cz + P.dz + 0.5, nP = ctx.noise(93), nBed = ctx.noise(94);
  let water = 0;
  const reach = Math.ceil(Math.max(P.rx, P.rz) * 2.4);
  for (let z = Math.floor(pz) - reach; z <= pz + reach; z++) for (let x = Math.floor(px) - reach; x <= px + reach; x++) {
    if (x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1) continue;
    const i = z * sx + x, lx = (x + 0.5 - px) / P.rx, lz = (z + 0.5 - pz) / P.rz;
    const ld = Math.sqrt(lx * lx + lz * lz) + 0.35 * nP.fbm2(x / 6, z / 6, 2);
    if (ld < 2.2) ctx.reserved[i] |= 2;   // no tree leans over the water
    if (ld >= 1.3) continue;
    if (ld >= 1) {                         // the rim
      data[G * plane + i] = B.sand;
      data[(G - 1) * plane + i] = B.sand;
      continue;
    }
    const depth = ld < 0.4 ? 3 : ld < 0.72 ? 2 : 1, bed = G - depth;
    for (let y = bed + 1; y <= G; y++) data[y * plane + i] = B.water;
    const n = nBed.n2(x / 3.3, z / 3.3);
    data[bed * plane + i] = n > 0.38 ? B.gravel : n < -0.3 ? B.clay : B.sand;
    data[(bed - 1) * plane + i] = B.sand;
    ctx.H[i] = bed;
    water += depth;
  }
  ctx.info.pond = { x: Math.floor(px), z: Math.floor(pz), water };
}

// Trees in the copses (and a few alone on the lawns), then flowers and tall grass.
export function plantFlat(ctx) {
  const { sx, sz, B } = ctx, G = FLAT.ground, E = FLAT.edge, rand = ctx.rand(92);
  // the plant code reads the ground under each column before anything grows
  const ground = new Int16Array(sx * sz).fill(G);
  ctx.ground = ground;
  const taken = new Uint8Array(sx * sz), counts = { oak: 0, birch: 0 };
  for (let gz = 0; gz < sz / 4; gz++) for (let gx = 0; gx < sx / 4; gx++) {
    const x = gx * 4 + rand.int(4), z = gz * 4 + rand.int(4), i = z * sx + x;
    const roll = rand(), pick = rand(), size = rand();
    const f = ctx.forest[i], g = ctx.grove[i];
    if (roll >= 0.006 + 0.5 * (f + g)) continue;
    if (x < E || z < E || x >= sx - E || z >= sz - E || ctx.reserved[i] || ctx.world.get(x, G, z) !== B.grass) continue;
    let crowded = false;
    for (let dz = -2; dz <= 2 && !crowded; dz++) for (let dx = -2; dx <= 2; dx++) if (taken[(z + dz) * sx + x + dx]) { crowded = true; break; }
    if (crowded) continue;
    const kind = f + g < 0.05 ? (pick < 0.3 ? 'birch' : 'oak') : g > f ? 'birch' : 'oak';
    const ok = kind === 'oak' ? oak(ctx, x, G, z, size, rand) : birch(ctx, x, G, z, size, rand);
    if (ok) { taken[i] = 1; counts[kind]++; }
  }
  ctx.info.trees = counts;
  flowersAndGrass(ctx);
}

// The middle of the world, two clear blocks for the body, looking at the pond.
export function placeFlatSpawn(ctx) {
  const { cx, cz } = ctx.L, y = FLAT.ground + 1, p = ctx.info.pond;
  ctx.world.setRaw(cx, y, cz, 0);
  ctx.world.setRaw(cx, y + 1, cz, 0);
  const px = cx + 0.5, pz = cz + 0.5;
  const yaw = Math.atan2(-(p.x + 0.5 - px), -(p.z + 0.5 - pz));
  return { x: px, y, z: pz, yaw };
}
