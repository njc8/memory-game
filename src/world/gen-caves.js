// Caves: spaghetti tunnels from 3D noise, a handful of larger caverns, and entrance tunnels that open
// near spawn so a new player finds a cave in the first minute.
//
// Water never sits on or beside cave air: maxCarve keeps every carve at least 4 blocks below the
// lowest water within 2 columns. The cabin yard and spawn are never undercut near the surface.
import { clamp, smooth } from './noise.js';

// Cavern spots (offsets from the world centre, y) with seeded jitter. The first four always exist.
const CAVERNS = [
  { dx: -30, dz: 22, y: 15 },    // under the west meadow: the nearest entrance leads here
  { dx: -42, dz: -34, y: 20 },   // under the mountain
  { dx: 14, dz: 40, y: 13 },     // under the south meadow toward the grove
  { dx: -40, dz: 46, y: 14 },    // under the oak forest
  { dx: 52, dz: 2, y: 13 },      // under the east (some seeds)
];

// Entrance sites as offsets from the spawn column. kind 'pit' opens in flat ground and ramps down;
// 'hill' tunnels into a hillside first. target = index into the caverns.
const ENTRANCES = [
  { dx: -13, dz: 8, kind: 'pit', target: 0 },     // ~15 blocks from spawn
  { dx: -27, dz: -6, kind: 'pit', target: 0 },    // ~28
  { dx: 30, dz: 22, kind: 'pit', target: 2 },     // ~37
  { dx: -31, dz: -22, kind: 'hill', target: 1 },  // ~38, the foothills toward the mountain
];

export function carveCaves(ctx) {
  computeMaxCarve(ctx);
  carveSpaghetti(ctx);
  const caverns = carveCaverns(ctx);
  carveEntrances(ctx, caverns);
  regrass(ctx);
}

// Where carving bared the soil to the sky, grass grows back, so openings read as holes in a green field.
function regrass(ctx) {
  const { plane, data, H, B } = ctx;
  for (let i = 0; i < plane; i++) {
    let y = H[i];
    while (y > 0 && data[y * plane + i] === 0) y--;
    if (y < H[i] && data[y * plane + i] === B.dirt) data[y * plane + i] = B.grass;
  }
}

function computeMaxCarve(ctx) {
  const { sx, sz, sea, H, maxCarve, L } = ctx, n = sx * sz, BIG = 32767;
  // lowest water cell per column, then a 5 x 5 minimum filter
  const wb = new Int16Array(n).fill(BIG), tmp = new Int16Array(n);
  for (let i = 0; i < n; i++) if (H[i] < sea) wb[i] = H[i] + 1;
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    let m = BIG;
    for (let k = -2; k <= 2; k++) { const xx = x + k; if (xx >= 0 && xx < sx) m = Math.min(m, wb[z * sx + xx]); }
    tmp[z * sx + x] = m;
  }
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    let m = BIG;
    for (let k = -2; k <= 2; k++) { const zz = z + k; if (zz >= 0 && zz < sz) m = Math.min(m, tmp[zz * sx + x]); }
    const i = z * sx + x;
    maxCarve[i] = Math.min(H[i], m - 4);
  }
  // the cabin yard and spawn: caves may pass far below but never break through
  const c = L.cabin;
  for (let z = c.z - 9; z <= c.z + 14; z++) for (let x = c.x - 9; x <= c.x + 10; x++) {
    const i = z * sx + x;
    maxCarve[i] = Math.min(maxCarve[i], H[i] - 10);
  }
  // the lookout ledge stays whole
  const lk = ctx.info.lookout;
  if (lk) for (let z = lk.z - 4; z <= lk.z + 4; z++) for (let x = lk.x - 4; x <= lk.x + 4; x++) {
    const i = z * sx + x;
    maxCarve[i] = Math.min(maxCarve[i], H[i] - 6);
  }
}

// Tunnels where two noise fields are both near zero: the intersection of two surfaces is a curve.
// The first field varies faster in y, so its zero sheets lie flat; the second varies slower, so its
// sheets stand up. They cross at wide angles, giving round tunnels that mostly run level.
function carveSpaghetti(ctx) {
  const { sx, sz, plane, data, H, maxCarve } = ctx;
  const nA = ctx.noise(20), nB = ctx.noise(21), nW = ctx.noise(22);
  const f = 1 / 36;
  let carved = 0;
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = z * sx + x;
    if (ctx.land[i] < 0.5) continue;
    const top = maxCarve[i];
    if (top < 6) continue;
    // tunnel width wanders between about 2 and 5 blocks
    const tw = 0.07 + 0.05 * smooth(-0.25, 0.25, nW.fbm2(x / 38, z / 38, 2));
    const surface = H[i];
    for (let y = 6; y <= top; y++) {
      let t = tw;
      if (y > surface - 4) t *= 0.7;        // fewer, smaller holes right at the surface
      if (y < 9) t *= 0.4 + 0.2 * (y - 6);  // taper toward the floor of the world
      const a = nA.n3(x * f, y * f * 1.7, z * f);
      if (a >= t || a <= -t) continue;
      const b = nB.n3(x * f + 31.3, y * f * 0.7, z * f - 17.7);
      if (a * a + b * b < t * t) { data[y * plane + i] = 0; carved++; }
    }
  }
  ctx.info.spaghetti = carved;
}

function carveCaverns(ctx) {
  const { sx, sz, plane, data, H, maxCarve, L } = ctx;
  const rand = ctx.rand(20), nC = ctx.noise(23);
  const count = 4 + (rand() < 0.6 ? 1 : 0);
  const out = [];
  for (let k = 0; k < count; k++) {
    const s = CAVERNS[k];
    const cx = L.cx + s.dx + Math.round(rand.range(-5, 5)), cz = L.cz + s.dz + Math.round(rand.range(-5, 5));
    const cy = s.y + Math.round(rand.range(-2, 2));
    const rx = rand.range(8, 12), ry = rand.range(4, 6), rz = rand.range(7, 11);
    out.push({ x: cx, y: cy, z: cz, rx, ry, rz });
    const x0 = Math.max(1, Math.floor(cx - rx - 3)), x1 = Math.min(sx - 2, Math.ceil(cx + rx + 3));
    const z0 = Math.max(1, Math.floor(cz - rz - 3)), z1 = Math.min(sz - 2, Math.ceil(cz + rz + 3));
    const y0 = Math.max(6, Math.floor(cy - ry - 2)), y1 = Math.ceil(cy + ry * 1.6 + 2);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * sx + x, yTop = Math.min(y1, maxCarve[i], H[i] - 6);
      const dx = (x + 0.5 - cx) / rx, dz = (z + 0.5 - cz) / rz, dh = dx * dx + dz * dz;
      if (dh > 1.7) continue;
      for (let y = y0; y <= yTop; y++) {
        let dy = (y + 0.5 - cy) / ry;
        dy = dy < 0 ? dy * 1.5 : dy * 0.75;    // flat floor, tall domed roof
        const e = dh + dy * dy + 0.55 * nC.n3(x / 8, y / 6, z / 8);
        if (e < 1) data[y * plane + i] = 0;
      }
    }
  }
  ctx.info.caverns = out.map(c => ({ x: c.x, y: c.y, z: c.z }));
  return out;
}

// Carve a ball, never above the column's maxCarve and never below y 6 (caves keep off the world floor).
function carveBall(ctx, px, py, pz, r) {
  const { sx, sz, plane, data, maxCarve } = ctx, r2 = r * r;
  const x0 = Math.max(0, Math.floor(px - r)), x1 = Math.min(sx - 1, Math.floor(px + r));
  const z0 = Math.max(0, Math.floor(pz - r)), z1 = Math.min(sz - 1, Math.floor(pz + r));
  const y0 = Math.max(6, Math.floor(py - r)), y1 = Math.floor(py + r);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = z * sx + x, yTop = Math.min(y1, maxCarve[i]);
    const dx = x + 0.5 - px, dz = z + 0.5 - pz, dh = dx * dx + dz * dz;
    if (dh > r2) continue;
    for (let y = y0; y <= yTop; y++) {
      const dy = y + 0.5 - py;
      if (dh + dy * dy <= r2) data[y * plane + i] = 0;
    }
  }
}

// A sloping tunnel from the surface down to a target, steering a little each step (walkable: it drops
// at most 0.7 blocks per block). Turning uses a small-angle rotation and renormalising: no trig.
function worm(ctx, sx0, sz0, kind, target, rand) {
  const { sx, H } = ctx, nT = ctx.noise(24);
  const surf = H[sz0 * sx + sx0];
  let px = sx0 + 0.5, pz = sz0 + 0.5, py = surf + (kind === 'hill' ? 1.2 : 0.8);
  let dx = target.x - px, dz = target.z - pz;
  let dl = Math.sqrt(dx * dx + dz * dz) || 1; dx /= dl; dz /= dl;
  for (let s = 0; s < 120; s++) {
    const mouth = kind === 'pit' && s < 4;   // open as a wide pit, then slope down at a walkable angle
    const r = mouth ? 2.3 : clamp(1.6 + 0.25 * s, 1.6, 2.1) + 0.4 * nT.n2(px / 7, pz / 7);
    carveBall(ctx, px, py, pz, r);
    const tx = target.x - px, tz = target.z - pz, hd = Math.sqrt(tx * tx + tz * tz);
    if (hd < 3 && Math.abs(target.y - py) < 2.5) break;
    // steer: turn toward the target (limited), plus a little wander
    const cross = dx * tz - dz * tx, dot = dx * tx + dz * tz;
    let a = clamp(cross / (hd || 1), -0.2, 0.2) + 0.22 * (rand() - 0.5);
    if (dot < 0 && Math.abs(cross) < 1e-6) a = 0.2;
    const ndx = dx - a * dz, ndz = dz + a * dx;
    dl = Math.sqrt(ndx * ndx + ndz * ndz); dx = ndx / dl; dz = ndz / dl;
    let dy = clamp((target.y - py) / Math.max(2, hd) * 1.3, -0.7, 0.3);
    if (kind === 'hill' && s < 7) dy = -0.1;
    if (mouth) dy = -0.9;
    px += dx; pz += dz; py += dy;
    if (px < 3 || pz < 3 || px > ctx.sx - 3 || pz > ctx.sz - 3) break;
  }
  carveBall(ctx, px, py, pz, 2.8);   // a small room where the tunnel arrives
}

function carveEntrances(ctx, caverns) {
  const { sx, sea, H, maxCarve, L } = ctx;
  const rand = ctx.rand(21);
  const c = L.cabin, spx = c.x + 4, spz = c.z + 9;   // the spawn column (see placeSpawn)
  const ok = (x, z) => {
    if (x < 8 || z < 8 || x >= ctx.sx - 8 || z >= ctx.sz - 8) return false;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const i = (z + dz) * sx + x + dx;
      if (H[i] < sea + 3 || maxCarve[i] < H[i] || ctx.lakeD[i] < 1.9) return false;
    }
    return true;
  };
  for (const e of ENTRANCES) {
    let site = null;
    for (let t = 0; t < 40 && !site; t++) {
      const j = 2 + (t >> 2);
      const x = spx + e.dx + Math.round(rand.range(-j, j)), z = spz + e.dz + Math.round(rand.range(-j, j));
      if (ok(x, z)) site = { x, z };
    }
    if (!site) continue;
    const tgt = caverns[e.target] || caverns[0];
    worm(ctx, site.x, site.z, e.kind, tgt, rand);
    const ddx = site.x - spx, ddz = site.z - spz;
    ctx.info.mouths.push({ x: site.x, z: site.z, y: H[site.z * sx + site.x], kind: e.kind, d: Math.round(Math.sqrt(ddx * ddx + ddz * ddz) * 10) / 10 });
  }
}
