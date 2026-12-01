// The painted-where-you-have-been map: one value per world column (world.sx x world.sz), uploaded as a
// texture the memory material reads. Rules from memory-walk.html: the ground within 7 blocks of the local
// player paints in over about a second (only while they are near the ground, not flying high above it);
// it then slowly fades back to a permanent floor of 62% of the strongest paint it ever had. stamp() paints
// a disc; permanent stamps raise the floor too (blocks you placed, lanterns with memories). erase() takes
// a disc back to pencil, what was remembered for good included (a blot bursting).
// In story mode the colour level (colour.js) scales the trail: at level 0 walking paints nothing (stamps
// still do), and the trail's strength and radius grow with every tick.
// Pure JS: `bytes` is what the renderer uploads; update() returns true when it changed.

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createMemoryMap(world) {
  const W = world.sx, D = world.sz, size = W * D;
  const mem = new Float32Array(size), floor = new Float32Array(size), bytes = new Uint8Array(size);
  let frame = 0, fading = true, dirty = true;

  function stamp(cx, cz, r, v, permanent) {
    for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 0 || z < 0 || x >= W || z >= D) continue;
      const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
      if (d > r) continue;
      const s = v * (1 - smooth(r * 0.45, r, d)), i = z * W + x;
      if (s > mem[i]) mem[i] = s;
      if (permanent && s > floor[i]) floor[i] = s;
    }
    fading = dirty = true;
  }

  // Back to pencil: the map, and the permanent floor under it, wiped in a disc of radius r blocks round
  // cx, cz with a soft edge (nothing left inside 45% of the radius, untouched at the rim, like a stamp
  // turned inside out). The bytes are brought up to date at once, so the caller can upload them.
  function erase(cx, cz, r) {
    if (!(r > 0) || !Number.isFinite(cx) || !Number.isFinite(cz)) return false;
    let any = false;
    for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 0 || z < 0 || x >= W || z >= D) continue;
      const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
      if (d > r) continue;
      const k = smooth(r * 0.45, r, d), i = z * W + x;
      if (mem[i] === 0 && floor[i] === 0) continue;
      mem[i] *= k; floor[i] *= k;
      bytes[i] = mem[i] * 255;
      any = true;
    }
    return any;
  }

  // outdoors: false while the player is underground or indoors (the flat map would paint the surface above them).
  // strength (0..1) and radiusK scale the trail (colour level); the defaults are the normal look.
  function update(dt, pos, outdoors = true, strength = 1, radiusK = 1) {
    if (pos && outdoors && strength > 0) {
      const px = pos.x, pz = pos.z, R = 7 * radiusK, r0 = 2.5 * radiusK;
      const ground = world.topY(Math.floor(px), Math.floor(pz));
      if (pos.y - ground < 5) {
        for (let z = Math.floor(pz - R); z <= Math.ceil(pz + R); z++) for (let x = Math.floor(px - R); x <= Math.ceil(px + R); x++) {
          if (x < 0 || z < 0 || x >= W || z >= D) continue;
          const i = z * W + x, target = strength * (1 - smooth(r0, R, Math.hypot(x + 0.5 - px, z + 0.5 - pz)));
          if (target > mem[i]) { mem[i] = Math.min(target, mem[i] + dt * 1.3); fading = dirty = true; }
          if (mem[i] * 0.62 > floor[i]) floor[i] = mem[i] * 0.62;
        }
      }
    }
    if (fading) {
      let any = false;
      const k = dt * 0.035;
      for (let i = 0; i < size; i++) {
        const m = mem[i], f = floor[i];
        if (m > f) { mem[i] = m - k > f ? m - k : f; any = true; }
      }
      fading = any;
      dirty = dirty || any;
    }
    if (dirty && ++frame % 3 === 0) {
      for (let i = 0; i < size; i++) bytes[i] = mem[i] * 255;
      dirty = false;
      return true;
    }
    return false;
  }

  // Saved form: the permanent memory, one byte per column.
  function toBytes() {
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i++) out[i] = Math.round(Math.max(floor[i], 0) * 255);
    return out;
  }
  function fromBytes(b) {
    if (!b || b.length !== size) return false;
    for (let i = 0; i < size; i++) { const v = b[i] / 255; floor[i] = v; mem[i] = Math.max(mem[i], v); }
    fading = dirty = true;
    return true;
  }
  // Painted amount 0..1 at a column (for tests and debugging).
  const at = (x, z) => (x >= 0 && z >= 0 && x < W && z < D ? mem[Math.floor(z) * W + Math.floor(x)] : 0);

  return { width: W, depth: D, bytes, stamp, erase, update, toBytes, fromBytes, at, mem, floor };
}
