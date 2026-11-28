// Shared AABB-vs-voxel physics for the local player, remote players and mobs. Pure JS.
// A body's pos is the centre of its feet. Works with THREE.Vector3 or plain {x,y,z} objects.
import { BLOCKS, WATER } from '../world/blocks.js';

export function makeBody({ halfWidth = 0.3, height = 1.8, stepUp = true } = {}) {
  return {
    pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 },
    hw: halfWidth, h: height, stepUp,
    onGround: false, inWater: false, headInWater: false,
    sneak: false, hitWall: false,
    eyeOffset: 0,      // negative right after a step-up; decays to 0 (smooth camera)
    landSpeed: 0,      // downward speed at the last landing; read and reset by the owner
  };
}

export const isSolid = (world, x, y, z) => BLOCKS[world.get(x, y, z)].solid;

function hitsBlocks(world, px, py, pz, hw, h) {
  const x0 = Math.floor(px - hw), x1 = Math.floor(px + hw - 1e-4);
  const y0 = Math.floor(py), y1 = Math.floor(py + h - 1e-4);
  const z0 = Math.floor(pz - hw), z1 = Math.floor(pz + hw - 1e-4);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (BLOCKS[world.get(x, y, z)].solid) return true;
  }
  return false;
}

// The first of world.boxes (solid things that are not blocks) a body there overlaps, or null.
export function hitBox(world, px, py, pz, hw, h) {
  const list = world.boxes;
  if (!list || !list.length) return null;
  for (const q of list) {
    if (px + hw > q.x0 && px - hw < q.x1 && py + h > q.y0 && py < q.y1 && pz + hw > q.z0 && pz - hw < q.z1) return q;
  }
  return null;
}

export function hitsWorld(world, px, py, pz, hw, h) {
  return hitsBlocks(world, px, py, pz, hw, h) || hitBox(world, px, py, pz, hw, h) !== null;
}

// Integrate gravity and velocity with collisions. The caller sets vel.x / vel.z (and jump impulses on vel.y).
export function moveBody(world, b, dt, { gravity = 26, fly = false } = {}) {
  const fx = Math.floor(b.pos.x), fz = Math.floor(b.pos.z);
  b.inWater = world.get(fx, Math.floor(b.pos.y + 0.4), fz) === WATER;
  b.headInWater = world.get(fx, Math.floor(b.pos.y + b.h - 0.2), fz) === WATER;
  if (!fly) {
    if (b.inWater) b.vel.y = Math.max(b.vel.y - gravity * 0.25 * dt, -3);
    else b.vel.y = Math.max(b.vel.y - gravity * dt, -45);
  }
  const grounded = b.onGround;
  b.onGround = false; b.hitWall = false;
  const speed = Math.max(Math.abs(b.vel.x), Math.abs(b.vel.y), Math.abs(b.vel.z));
  const steps = Math.max(1, Math.ceil(speed * dt / 0.3));
  const sdt = dt / steps;
  for (let s = 0; s < steps; s++) {
    axis(world, b, 'x', b.vel.x * sdt, grounded, fly);
    axis(world, b, 'z', b.vel.z * sdt, grounded, fly);
    axis(world, b, 'y', b.vel.y * sdt, grounded, fly);
  }
  if (fly) b.onGround = false;
  b.eyeOffset *= Math.exp(-dt * 14);
  return b;
}

function axis(world, b, ax, d, grounded, fly) {
  if (!d) return;
  const p = b.pos, old = p[ax];
  p[ax] += d;
  if (ax !== 'y' && b.sneak && grounded && !fly && !hitsWorld(world, p.x, p.y - 0.1, p.z, b.hw, 0.1)) {
    p[ax] = old; b.vel[ax] = 0; return;      // sneaking never walks off an edge
  }
  if (!hitsWorld(world, p.x, p.y, p.z, b.hw, b.h)) return;
  if (ax !== 'y') {
    if (b.stepUp && grounded && !fly) {
      const ny = Math.floor(p.y + 1e-3) + 1;
      if (ny - p.y <= 1.05 && !hitsWorld(world, p.x, ny, p.z, b.hw, b.h)) { b.eyeOffset -= ny - p.y; p.y = ny; return; }
    }
    p[ax] = old; b.vel[ax] = 0; b.hitWall = true;
  } else {
    // onto (or up against) whatever was hit: a block's face on the grid, a box's own top or bottom
    const q = hitBox(world, p.x, p.y, p.z, b.hw, b.h), block = hitsBlocks(world, p.x, p.y, p.z, b.hw, b.h);
    if (d < 0) {
      p.y = Math.max(block ? Math.floor(p.y) + 1 : -Infinity, q ? q.y1 : -Infinity);
      b.landSpeed = -b.vel.y; b.vel.y = 0; b.onGround = true;
    } else {
      p.y = Math.min(block ? Math.floor(p.y + b.h) - b.h - 1e-3 : Infinity, q ? q.y0 - b.h - 1e-3 : Infinity);
      b.vel.y = 0;
    }
  }
}
