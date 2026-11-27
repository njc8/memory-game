// Ores: veins grown through stone by depth band, exposed coal and iron on the mountain's cliff faces,
// and diamond veins set into cave walls so a lantern-lit cave shows a few.
// Veins keep being added until each ore reaches its goal, so the counts hold for every seed.
import { hash2 } from './noise.js';

// goal is ~1.4x the minimum the game promises (docs/lanes/G.md), so even unlucky seeds are generous.
const ORES = [
  { key: 'coal_ore', yMin: 4, yMax: 61, size: [4, 10], goal: 2100 },
  { key: 'iron_ore', yMin: 3, yMax: 47, size: [3, 8], goal: 1260 },
  { key: 'gold_ore', yMin: 2, yMax: 31, size: [2, 6], goal: 360 },
  { key: 'diamond_ore', yMin: 2, yMax: 21, size: [1, 4], goal: 170 },
];
const DIAMOND_WALL_VEINS = 14;

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export function placeOres(ctx) {
  const counts = {};
  for (const ore of ORES) counts[ore.key] = 0;
  cliffOres(ctx, counts);
  for (let k = 0; k < ORES.length; k++) depthVeins(ctx, ORES[k], k, counts);
  diamondWalls(ctx, counts);
  ctx.info.ores = counts;
}

// Grow one vein by a random walk from (x, y, z) through stone. Returns the number of blocks placed.
function vein(ctx, x, y, z, id, size, yMin, yMax, rand, cells) {
  const { sx, sy, sz, plane, data, B } = ctx;
  const stone = B.stone;
  const ok = (xx, yy, zz) => xx >= 0 && zz >= 0 && xx < sx && zz < sz && yy >= yMin && yy <= yMax && yy < sy
    && data[yy * plane + zz * sx + xx] === stone;
  if (!ok(x, y, z)) return 0;
  data[y * plane + z * sx + x] = id;
  const px = [x], py = [y], pz = [z];
  for (let tries = 0; px.length < size && tries < size * 6; tries++) {
    const j = rand.int(px.length), d = N6[rand.int(6)];
    const nx = px[j] + d[0], ny = py[j] + d[1], nz = pz[j] + d[2];
    if (!ok(nx, ny, nz)) continue;
    data[ny * plane + nz * sx + nx] = id;
    px.push(nx); py.push(ny); pz.push(nz);
  }
  if (cells) for (let j = 0; j < px.length; j++) cells.push(px[j], py[j], pz[j]);
  return px.length;
}

// Veins scattered through the island's stone; a share of them clustered around spawn.
function depthVeins(ctx, ore, k, counts) {
  const { sx, H, L, B } = ctx;
  const rand = ctx.rand(40 + k), id = B[ore.key];
  const spx = L.cabin.x + 4, spz = L.cabin.z + 9;
  for (let n = 0; n < 4000 && counts[ore.key] < ore.goal; n++) {
    let x, z;
    if (rand() < 0.45) { x = spx + rand.range(-46, 46); z = spz + rand.range(-46, 46); }
    else { x = L.cx + rand.range(-104, 104); z = L.cz + rand.range(-104, 104); }
    x = Math.floor(x); z = Math.floor(z);
    const rx = x - L.cx, rz = z - L.cz;
    if (rx * rx + rz * rz > 104 * 104 || x < 1 || z < 1 || x >= sx - 1 || z >= ctx.sz - 1) continue;
    const top = Math.min(ore.yMax, H[z * sx + x] - 4);
    if (top < ore.yMin) continue;
    const y = ore.yMin + rand.int(top - ore.yMin + 1);
    const size = ore.size[0] + rand.int(ore.size[1] - ore.size[0] + 1);
    counts[ore.key] += vein(ctx, x, y, z, id, size, ore.yMin, ore.yMax, rand);
  }
}

// Coal (and some iron) showing on the mountain's stone faces: start veins on exposed cliff blocks.
function cliffOres(ctx, counts) {
  const { sx, sz, plane, data, H, B } = ctx;
  const rand = ctx.rand(50), hs = ctx.hashSeed(50);
  for (let z = 2; z < sz - 2; z++) for (let x = 2; x < sx - 2; x++) {
    const i = z * sx + x;
    if (ctx.high[i] < 0.12) continue;
    const h = H[i];
    const low = Math.min(H[i - 1], H[i + 1], H[i - sx], H[i + sx]);
    if (h - low < 3) continue;
    for (let y = low + 1; y <= h; y++) {
      if (data[y * plane + i] !== B.stone) continue;
      const r = hash2(x * 7 + y, z, hs);
      if (r < 0.03) counts.coal_ore += vein(ctx, x, y, z, B.coal_ore, 4 + rand.int(4), 4, 66, rand);
      else if (r < 0.042 && y < 48) counts.iron_ore += vein(ctx, x, y, z, B.iron_ore, 3 + rand.int(3), 3, 47, rand);
    }
  }
}

// Diamond veins grown from stone that faces cave air, spread apart, until enough veins show in caves.
function diamondWalls(ctx, counts) {
  const { sx, sz, plane, data, H, B } = ctx;
  const id = B.diamond_ore, rand = ctx.rand(60);
  const touchesAir = (x, y, z) => {
    for (const d of N6) {
      const xx = x + d[0], yy = y + d[1], zz = z + d[2];
      if (xx >= 0 && zz >= 0 && xx < sx && zz < sz && yy > 0 && data[yy * plane + zz * sx + xx] === 0) return true;
    }
    return false;
  };
  // wall candidates: stone below y 22, well under the surface, next to cave air
  const cand = [];
  for (let y = 3; y <= 21; y++) for (let z = 1; z < sz - 1; z++) for (let x = 1; x < sx - 1; x++) {
    const i = z * sx + x;
    if (data[y * plane + i] !== B.stone || y > H[i] - 6) continue;
    if (data[y * plane + i + 1] === 0 || data[y * plane + i - 1] === 0 || data[y * plane + i + sx] === 0
      || data[y * plane + i - sx] === 0 || data[(y + 1) * plane + i] === 0 || data[(y - 1) * plane + i] === 0) cand.push(x, y, z);
  }
  const chosen = [];
  const n = cand.length / 3;
  for (let t = 0; t < 400 && chosen.length < DIAMOND_WALL_VEINS * 3 && n > 0; t++) {
    const j = rand.int(n) * 3, x = cand[j], y = cand[j + 1], z = cand[j + 2];
    let far = true;
    for (let c = 0; c < chosen.length; c += 3) {
      const dx = chosen[c] - x, dz = chosen[c + 2] - z;
      if (dx * dx + dz * dz < 100) { far = false; break; }
    }
    if (!far) continue;
    const cells = [];
    const got = vein(ctx, x, y, z, id, 2 + rand.int(3), 2, 21, rand, cells);
    if (!got) continue;
    counts.diamond_ore += got;
    let shows = false;
    for (let c = 0; c < cells.length && !shows; c += 3) shows = touchesAir(cells[c], cells[c + 1], cells[c + 2]);
    if (shows) chosen.push(x, y, z);
  }
  ctx.info.diamondWallVeins = chosen.length / 3;
}
