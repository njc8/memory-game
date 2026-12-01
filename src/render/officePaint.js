// The office's own memory map (story mode, lane H): where the grey room has had colour put on it.
// The office is drawn with the island's memory material at colour level 0, so a surface paints only where
// its memory map says so (or where it emits). This is that map for the room: the island's memoryMap.js at
// room scale, a few texels a block, with three layers:
//   stamp(x, z, r, v, keep)   keep true: there for good (the stain on the desk, the carpet under the grass);
//                             keep false: fades away over a few seconds (a leaf landing, a hoof)
//   hold(x, z, r, v)          stays until release() (the painted path back to the chair), then fades
//   release()                 let everything held go
//   clear()                   back to grey
//   update(dt) -> bool        fades; true when `bytes` changed (the renderer then uploads them)
//   at(x, z), keptAt(x, z)    painted amount 0..1 at an island point: now, and what stays for good
//
// The map is a torus. The memory shader looks its map up at vWorld.xz / uWorld with no origin, so the
// texture repeats every `period` blocks and island point x lands on texel floor(x * texels) mod width.
// The room, a margin round it (the walls take paint from the carpet at their foot) and a blank guard band
// fit in one period, so nothing drawn near the room ever reads the far side's paint.
// Every stamp's edge is pushed in and out by the same slow noise of the place itself, so overlapping
// stamps run together into one wet, uneven shape instead of a row of discs.
// Pure JS (node-tested): `bytes` is what the renderer uploads (renderer.setOfficePaint).

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;
function hash2(x, z) { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// Smooth value noise 0..1 (the wet edge).
export function wetNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// bounds: {x0, z0, x1, z1} the room's interior in island coordinates.
// opts: texels per block (4), margin in blocks round the interior that takes paint (1), guard: blank blocks
// between one period and the next (2), fade: seconds a full-strength passing stamp takes to go (3.5),
// wet: how far the edge wanders, as a fraction of the radius (0.5).
export function createOfficePaint(bounds, opts = {}) {
  const T = Math.max(1, Math.round(opts.texels || 4));
  const margin = opts.margin == null ? 1 : Math.max(0, opts.margin), guard = Math.max(1, Math.ceil(opts.guard == null ? 2 : opts.guard));
  const fade = opts.fade > 0 ? opts.fade : 3.5, wet = opts.wet == null ? 0.5 : opts.wet;
  const x0 = Math.floor(bounds.x0 - margin), z0 = Math.floor(bounds.z0 - margin), x1 = Math.ceil(bounds.x1 + margin), z1 = Math.ceil(bounds.z1 + margin);
  const period = { x: x1 - x0 + guard, z: z1 - z0 + guard };
  const W = period.x * T, D = period.z * T, size = W * D;
  const mem = new Float32Array(size), kept = new Float32Array(size), held = new Float32Array(size), bytes = new Uint8Array(size);
  // the texel range that may take paint, in unwrapped texel coordinates
  const tx0 = x0 * T, tx1 = x1 * T - 1, tz0 = z0 * T, tz1 = z1 * T - 1;
  let fading = false, dirty = false, holding = false;

  function put(cx, cz, r, v, layer) {
    if (!(r > 0) || !(v > 0) || !Number.isFinite(cx) || !Number.isFinite(cz)) return;
    v = Math.min(1, v);
    const reach = r / (1 - wet * 0.5);          // the noise can carry the edge this far out
    const ax = Math.max(tx0, Math.floor((cx - reach) * T)), bx = Math.min(tx1, Math.ceil((cx + reach) * T));
    const az = Math.max(tz0, Math.floor((cz - reach) * T)), bz = Math.min(tz1, Math.ceil((cz + reach) * T));
    for (let tz = az; tz <= bz; tz++) {
      const z = (tz + 0.5) / T, row = mod(tz, D) * W;
      for (let tx = ax; tx <= bx; tx++) {
        const x = (tx + 0.5) / T;
        const d = Math.hypot(x - cx, z - cz) * (1 + wet * (wetNoise(x * 1.9 + 3.1, z * 1.9 + 7.7) - 0.5));
        if (d >= r) continue;
        const s = v * (1 - smooth(r * 0.45, r, d)), i = row + mod(tx, W);
        if (s > mem[i]) { mem[i] = s; dirty = true; }
        if (layer === 1 && s > kept[i]) kept[i] = s;
        if (layer === 2 && s > held[i]) { held[i] = s; holding = true; }
      }
    }
    if (layer === 0) fading = true;
  }

  const stamp = (x, z, r, v = 1, keep = false) => put(x, z, r, v, keep ? 1 : 0);
  const hold = (x, z, r, v = 1) => put(x, z, r, v, 2);
  function release() { if (!holding) return; held.fill(0); holding = false; fading = true; }
  function clear() { mem.fill(0); kept.fill(0); held.fill(0); holding = false; fading = false; dirty = true; }

  function update(dt) {
    if (fading && dt > 0) {
      const k = dt / fade;
      let any = false;
      for (let i = 0; i < size; i++) {
        const m = mem[i], f = kept[i] > held[i] ? kept[i] : held[i];
        if (m > f) { mem[i] = m - k > f ? m - k : f; any = any || mem[i] > f; dirty = true; }
      }
      fading = any;
    }
    if (!dirty) return false;
    for (let i = 0; i < size; i++) bytes[i] = mem[i] * 255;
    dirty = false;
    return true;
  }

  const index = (x, z) => mod(Math.floor(z * T), D) * W + mod(Math.floor(x * T), W);
  const inside = (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1;
  const at = (x, z) => (inside(x, z) ? mem[index(x, z)] : 0);
  const keptAt = (x, z) => (inside(x, z) ? kept[index(x, z)] : 0);

  return {
    texels: T, width: W, depth: D, period, area: { x0, z0, x1, z1 }, bytes,
    stamp, hold, release, clear, update, at, keptAt, index,
    get fading() { return fading; },
    get holding() { return holding; },
  };
}
