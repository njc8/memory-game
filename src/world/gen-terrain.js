// Terrain: the heightmap with its regions, then the solid columns (stone, soil, sand, snow) and water.
import { clamp, lerp, smooth, hash2 } from './noise.js';

const dist = (x, z, p) => { const dx = x - p.x, dz = z - p.z; return Math.sqrt(dx * dx + dz * dz); };

// Fills ctx.H and the region weights, then flattens the cabin yard and cuts the mountain lookout.
export function shapeTerrain(ctx) {
  const { sx, sz, L, H } = ctx;
  const nWarp = ctx.noise(1), nWarp2 = ctx.noise(2), nRoll = ctx.noise(3), nDet = ctx.noise(4), nLake = ctx.noise(5);
  const hi = L.highlands;
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = z * sx + x, px = x + 0.5, pz = z + 0.5;
    const rx = px - L.cx, rz = pz - L.cz, r = Math.sqrt(rx * rx + rz * rz);
    // fbm2 spreads about +-0.2 (max +-0.65), so warps are scaled to move borders by up to ~12 blocks
    const warp = nWarp.fbm2(x / 34, z / 34, 3), warp2 = nWarp2.fbm2(x / 27 + 50, z / 27, 3);

    // region weights, with noisy borders so nothing meets along a circle
    const meadow = 1 - smooth(L.meadow.r - 6, L.meadow.r + 10, dist(px, pz, L.meadow) + 22 * warp);
    const forest = 1 - smooth(L.forest.r - 8, L.forest.r + 6, dist(px, pz, L.forest) + 26 * warp2);
    const grove = 1 - smooth(L.grove.r - 6, L.grove.r + 6, dist(px, pz, L.grove) + 20 * warp);
    const high = clamp(1 - (dist(px, pz, hi) + 26 * warp2) / hi.r, 0, 1);

    // rolling land everywhere
    const roll = nRoll.fbm2(x / 56, z / 56, 3), det = nDet.fbm2(x / 15, z / 15, 2);
    let h = 33 + 11 * roll + 3 * det;
    h = lerp(h, 32 + 4 * roll + 1.2 * det, meadow);                             // meadow stays 30-34
    h += grove * (1 + 6 * smooth(-0.25, 0.35, nWarp2.fbm2(x / 18, z / 18, 2))); // soft birch hills
    h += forest * 3 * det;

    // highlands: foothills for the pines, then a ridged mountain with terraced cliffs
    if (high > 0) {
      const ridge = nRoll.ridge2(x / 26 + 9, z / 26 - 4, 3);
      const s = smooth(0.2, 1, high);
      h += 12 * smooth(0, 0.5, high) + 40 * s * Math.sqrt(s) * (0.45 + 0.75 * ridge) + 6 * high * nDet.n2(x / 9, z / 9);
      if (h > 66) h = 66 + (h - 66) * 0.5;
      const tm = smooth(0.1, 0.35, high) * (0.55 + 0.45 * smooth(-0.3, 0.3, nDet.n2(x / 18, z / 18)));
      if (tm > 0) {
        const T = 6, k = Math.floor(h / T), f = h / T - k;
        h = lerp(h, (k + smooth(0.62, 0.95, f)) * T, tm);
      }
    }

    // the coast: land sinks to a beach, then a shallow sea floor to the world edge
    const coastR = L.coastR + 30 * nWarp.fbm2(x / 44 + 20, z / 44 - 7, 3) + 8 * nDet.fbm2(x / 13, z / 13, 2);
    const land = 1 - smooth(coastR - 12, coastR + 3, r);
    const floor = 23 - 5 * smooth(coastR, coastR + 24, r) + 3 * det;
    h = floor + (h - floor) * land;

    // the lake: an irregular bowl dipping below sea level, with a gentle sandy shore
    const lx = (px - L.lake.x) / L.lake.rx, lz = (pz - L.lake.z) / L.lake.rz;
    const ld = Math.sqrt(lx * lx + lz * lz) + 0.7 * nLake.fbm2(x / 10 + 3, z / 10 + 3, 2);
    if (ld < 2.2) {
      const prof = ld < 1 ? 25.4 - 6 * smooth(0, 0.75, 1 - ld) : 26.2 + (h - 26.2) * smooth(1, 2.2, ld);
      if (prof < h) h = prof;
    }
    if (land > 0.98 && ld > 1.4 && h < 28) h = 28 + (h - 28) * 0.3;   // no stray inland ponds

    H[i] = clamp(Math.round(h), 4, 72);
    ctx.meadow[i] = meadow; ctx.forest[i] = forest; ctx.grove[i] = grove; ctx.high[i] = high;
    ctx.land[i] = land; ctx.lakeD[i] = ld;
  }
  flattenCabinYard(ctx);
  cutLookout(ctx);
}

// The cabin sits on a flat yard; the yard stretches south over the spawn point so the first view is clear.
function flattenCabinYard(ctx) {
  const { sx, H, L } = ctx, c = L.cabin;
  const hb = clamp(H[c.z * sx + c.x], 31, 33);
  for (let z = c.z - 16; z <= c.z + 28; z++) for (let x = c.x - 16; x <= c.x + 16; x++) {
    const px = x - c.x, pz = z - c.z > 0 ? (z - c.z) * 0.55 : z - c.z;
    const k = 1 - smooth(7, 15, Math.sqrt(px * px + pz * pz));
    if (k > 0) H[z * sx + x] = Math.round(lerp(H[z * sx + x], hb, k));
  }
  ctx.info.cabin = { x: c.x, z: c.z, y: hb };
}

// A small flat ledge high on the mountain's spawn-facing side, for the lookout lantern.
function cutLookout(ctx) {
  const { sx, H, L } = ctx, hi = L.highlands;
  const tx = L.cx + L.cabin.dx - hi.x, tz = L.cz - hi.z, tl = Math.sqrt(tx * tx + tz * tz);
  const ux = tx / tl, uz = tz / tl;
  // highest point on the mountain's spawn side, then walk downhill toward spawn to a good height
  let best = null;
  for (let s = 0; s <= 34; s++) for (let side = -10; side <= 10; side += 2) {
    const x = Math.round(hi.x + ux * s - uz * side), z = Math.round(hi.z + uz * s + ux * side);
    const h = H[z * sx + x];
    if (h >= 57 && h <= 64 && (!best || s * 0.4 + h > best.score)) best = { x, z, h, score: s * 0.4 + h };
  }
  if (!best) {   // no slope in range (unusual seed): use the highest spawn-side column, clamped
    for (let s = 6; s <= 30; s++) {
      const x = Math.round(hi.x + ux * s), z = Math.round(hi.z + uz * s), h = H[z * sx + x];
      if (!best || h > best.h) best = { x, z, h };
    }
  }
  const y = clamp(best.h, 50, 66);
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
    H[(best.z + dz) * sx + best.x + dx] = y;
  }
  // the post stands on the ledge's spawn-facing edge
  ctx.info.lookout = { x: Math.round(best.x + ux * 1.4), z: Math.round(best.z + uz * 1.4), y };
}

// Writes the columns: deep stone, stone, then soil / sand / snow on top, and water up to sea level.
export function fillTerrain(ctx) {
  const { sx, sz, sea, plane, data, B, H, L } = ctx;
  const nDet = ctx.noise(4), nBed = ctx.noise(6), nRock = ctx.noise(7);
  const hs = ctx.hashSeed(1);
  const hAt = (x, z) => H[clamp(z, 0, sz - 1) * sx + clamp(x, 0, sx - 1)];
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = z * sx + x, h = H[i];
    const slope = Math.max(Math.abs(h - hAt(x + 1, z)), Math.abs(h - hAt(x - 1, z)), Math.abs(h - hAt(x, z + 1)), Math.abs(h - hAt(x, z - 1)));
    const rx = x + 0.5 - L.cx, rz = z + 0.5 - L.cz, r = Math.sqrt(rx * rx + rz * rz);
    const coastal = ctx.land[i] < 0.999, nearLake = ctx.lakeD[i] < 1.8;
    const hRand = hash2(x, z, hs);

    let top, under, underDepth = 3, deep = B.stone, deepDepth = 0;
    if (h < sea) {
      if (nearLake && !coastal) {          // lake bed: sand with clay patches and a few gravel spots
        const n = nBed.n2(x / 6, z / 6), g = nBed.n2(x / 3.1 + 40, z / 3.1);
        top = g > 0.5 ? B.gravel : n > 0.12 ? B.clay : B.sand;
        under = B.sand; underDepth = 2;
      } else {                              // sea floor: sand, gravel and clay
        const n = nBed.fbm2(x / 9 + 70, z / 9, 2);
        top = n > 0.2 ? B.gravel : n < -0.22 ? B.clay : B.sand;
        under = B.sand; underDepth = 2; deep = B.sandstone; deepDepth = 2;
      }
    } else if ((h <= sea + 2 && coastal) || (h <= sea + 1 && nearLake)) {   // beach: sand over sandstone
      top = B.sand; under = B.sand; underDepth = 2 + (hRand < 0.5 ? 1 : 0); deep = B.sandstone; deepDepth = 2;
    } else {
      const high = ctx.high[i], rn = nRock.n2(x / 9, z / 9);
      const stoneTop = h >= 52 + 2.5 * rn || (high > 0.2 && slope >= 3) || slope >= 5;
      if (stoneTop) {
        top = h >= 62 + 1.5 * nDet.n2(x / 7, z / 7) ? B.snow : B.stone;
        under = B.stone; underDepth = 0;
      } else {
        top = B.grass; under = B.dirt; underDepth = 3 + (hRand < 0.5 ? 1 : 0);
      }
    }

    // bottom up: deep stone, stone, deep layer (sandstone), under layer, top
    data[i] = B.deep_stone;
    data[plane + i] = hash2(x, z, hs + 1) < 0.45 ? B.deep_stone : B.stone;
    const yUnder = h - underDepth, yDeep = yUnder - deepDepth;
    for (let y = 2; y < h; y++) data[y * plane + i] = y >= yUnder ? under : y >= yDeep ? deep : B.stone;
    if (h >= 2) data[h * plane + i] = top;
    for (let y = h + 1; y <= sea; y++) data[y * plane + i] = B.water;
  }
}
