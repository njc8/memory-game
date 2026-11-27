// Voxel ray traversal (Amanatides and Woo). Pure JS.
import { isTargetable } from './blocks.js';

// origin, dir: {x,y,z} (dir need not be normalised). Returns null or
// { x, y, z, id, dist, face: [nx, ny, nz], px, py, pz } where p* is the empty cell in front of the hit face.
export function raycastVoxels(world, origin, dir, maxDist, test = isTargetable) {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const dx = dir.x / len, dy = dir.y / len, dz = dir.z / len;
  let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
  const tdx = dx ? Math.abs(1 / dx) : Infinity, tdy = dy ? Math.abs(1 / dy) : Infinity, tdz = dz ? Math.abs(1 / dz) : Infinity;
  let tmx = dx ? (sx > 0 ? x + 1 - origin.x : origin.x - x) * tdx : Infinity;
  let tmy = dy ? (sy > 0 ? y + 1 - origin.y : origin.y - y) * tdy : Infinity;
  let tmz = dz ? (sz > 0 ? z + 1 - origin.z : origin.z - z) * tdz : Infinity;
  let px = x, py = y, pz = z, t = 0, face = [0, 0, 0];
  for (let i = 0; i < 256 && t <= maxDist; i++) {
    const id = world.get(x, y, z);
    if (test(id)) return { x, y, z, id, dist: t, face, px, py, pz };
    px = x; py = y; pz = z;
    if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; face = [-sx, 0, 0]; }
    else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; face = [0, -sy, 0]; }
    else { z += sz; t = tmz; tmz += tdz; face = [0, 0, -sz]; }
  }
  return null;
}
