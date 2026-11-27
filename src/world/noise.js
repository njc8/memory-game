// Seeded randomness and gradient noise for world generation. Pure JS, no DOM.
//
// Saves rebuild the world from its seed, so generation must give the same bytes on every machine and
// every browser. Everything here uses only + - * /, Math.floor, Math.sqrt, Math.abs and Math.imul,
// which are exact in IEEE doubles; Math.sin / pow / exp are avoided because their last bits differ
// between JS engines.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Hermite smoothstep from a to b.
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Mix a seed with a salt into a well-spread 32-bit integer (for independent random streams).
export function mixSeed(seed, salt) {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

// mulberry32: a small fast PRNG returning floats in [0, 1).
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = n => Math.floor(next() * n);              // 0 .. n-1
  next.range = (a0, b0) => a0 + (b0 - a0) * next();    // [a0, b0)
  return next;
}

// Stateless hashes of integer coordinates, in [0, 1).
export function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
export function hash3(x, y, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// 12 cube-edge gradients (plus 4 repeats so a 4-bit index can pick one), as in improved Perlin noise.
const GX = new Float64Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, -1, 0, 0]);
const GY = new Float64Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, 1, -1, -1]);
const GZ = new Float64Array([0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 0, 1, -1]);
// 8 gradients for 2D noise (unit axes and diagonals scaled to similar reach).
const G2X = new Float64Array([1, -1, 1, -1, 1.4142, -1.4142, 0, 0]);
const G2Z = new Float64Array([1, 1, -1, -1, 0, 0, 1.4142, -1.4142]);

// Seeded Perlin gradient noise. n2 and n3 return roughly -1..1 (most values within -0.6..0.6).
export function makeNoise(seed) {
  const r = rng(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  function n2(x, z) {
    const xf0 = Math.floor(x), zf0 = Math.floor(z);
    const X = xf0 & 255, Z = zf0 & 255;
    const xf = x - xf0, zf = z - zf0;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = zf * zf * zf * (zf * (zf * 6 - 15) + 10);
    const a = perm[X] + Z, b = perm[X + 1] + Z;
    const h00 = perm[a] & 7, h10 = perm[b] & 7, h01 = perm[a + 1] & 7, h11 = perm[b + 1] & 7;
    const g00 = G2X[h00] * xf + G2Z[h00] * zf;
    const g10 = G2X[h10] * (xf - 1) + G2Z[h10] * zf;
    const g01 = G2X[h01] * xf + G2Z[h01] * (zf - 1);
    const g11 = G2X[h11] * (xf - 1) + G2Z[h11] * (zf - 1);
    const x0 = g00 + u * (g10 - g00), x1 = g01 + u * (g11 - g01);
    return x0 + v * (x1 - x0);
  }

  function n3(x, y, z) {
    const xf0 = Math.floor(x), yf0 = Math.floor(y), zf0 = Math.floor(z);
    const X = xf0 & 255, Y = yf0 & 255, Z = zf0 & 255;
    x -= xf0; y -= yf0; z -= zf0;
    const u = x * x * x * (x * (x * 6 - 15) + 10);
    const v = y * y * y * (y * (y * 6 - 15) + 10);
    const w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
    const x1 = x - 1, y1 = y - 1, z1 = z - 1;
    let h;
    h = perm[AA] & 15; const g000 = GX[h] * x + GY[h] * y + GZ[h] * z;
    h = perm[BA] & 15; const g100 = GX[h] * x1 + GY[h] * y + GZ[h] * z;
    h = perm[AB] & 15; const g010 = GX[h] * x + GY[h] * y1 + GZ[h] * z;
    h = perm[BB] & 15; const g110 = GX[h] * x1 + GY[h] * y1 + GZ[h] * z;
    h = perm[AA + 1] & 15; const g001 = GX[h] * x + GY[h] * y + GZ[h] * z1;
    h = perm[BA + 1] & 15; const g101 = GX[h] * x1 + GY[h] * y + GZ[h] * z1;
    h = perm[AB + 1] & 15; const g011 = GX[h] * x + GY[h] * y1 + GZ[h] * z1;
    h = perm[BB + 1] & 15; const g111 = GX[h] * x1 + GY[h] * y1 + GZ[h] * z1;
    const a0 = g000 + u * (g100 - g000), a1 = g010 + u * (g110 - g010);
    const b0 = g001 + u * (g101 - g001), b1 = g011 + u * (g111 - g011);
    const c0 = a0 + v * (a1 - a0), c1 = b0 + v * (b1 - b0);
    return c0 + w * (c1 - c0);
  }

  // Fractal sum of n2, normalised by the amplitude total so it stays roughly -1..1.
  function fbm2(x, z, octaves = 4) {
    let s = 0, a = 1, f = 1, t = 0;
    for (let i = 0; i < octaves; i++) {
      s += a * n2(x * f + i * 17.31, z * f - i * 9.73);
      t += a; a *= 0.5; f *= 2.03;
    }
    return s / t;
  }

  // Ridged noise in 0..1: sharp crests where n2 crosses zero (mountain ridges).
  function ridge2(x, z, octaves = 3) {
    let s = 0, a = 1, f = 1, t = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(n2(x * f + i * 31.7, z * f + i * 11.3));
      s += a * n * n; t += a; a *= 0.5; f *= 2.1;
    }
    return s / t;
  }

  return { n2, n3, fbm2, ridge2 };
}
