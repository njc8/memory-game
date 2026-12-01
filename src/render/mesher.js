// Chunk mesher. Pure JS: no three.js, no DOM, so it runs (and is tested) in node.
//
// meshChunk(world, light, cx, cz, opts) turns one 16 x sy x 16 column into three vertex buffers:
//   solid  opaque cubes plus the small models (flowers, grass blades, torches, lanterns)
//   water  water surfaces (top where water meets air, sides and bottom where it meets air)
//   glass  glass cubes (faces culled against opaque blocks and other glass)
// and `lights`, the emissive models in the chunk ([x, y, z, type] * n, type 1 lantern, 2 torch) for glow sprites.
//
// Vertex layout. Every attribute is 4-byte aligned (Metal requires aligned vertex strides; ANGLE would
// otherwise convert each buffer on the CPU at upload).
//   position Float32 x3       world-space position
//   normal   Int8    x4 norm  face normal, w unused
//   color    Uint8   x4 norm  base colour in sRGB (converted to linear in the vertex shader), a unused
//   accent   Uint8   x4 norm  accent colour in sRGB (ore flecks, mortar, stitches ...), a unused
//   face     Uint8   x4 raw   u * 255, v * 255 (position on the face), pattern kind (PATTERN id),
//                             edge bits for ink lines: 1 = edge at u 0, 2 = u 1, 4 = v 0, 8 = v 1
//   light    Uint8   x4 norm  sky light 0..1, block light 0..1, ambient occlusion factor, emit 0..1
// index: Uint16Array (or Uint32Array above 65535 vertices).
import { BLOCKS, PATTERN } from '../world/blocks.js';

// ---------------------------------------------------------------- block tables (built once)
export const R_NONE = 0, R_CUBE = 1, R_GLASS = 2, R_WATER = 3, R_CROSS = 4, R_TORCH = 5, R_LANTERN = 6, R_SIGN = 7;
const RENDER_CODE = { none: R_NONE, cube: R_CUBE, glass: R_GLASS, water: R_WATER, cross: R_CROSS, torch: R_TORCH, lantern: R_LANTERN, sign: R_SIGN };
const N = 256;
const RENDER = new Uint8Array(N);       // render class
const OPAQUE = new Uint8Array(N);       // hides touching faces, darkens AO, draws silhouettes
const GLASSY = new Uint8Array(N);       // opaque or glass: what glass faces are culled against
const PASS = new Uint8Array(N);         // light passes through (cell light value is meaningful)
const EMIT = new Uint8Array(N);         // emit 0..255
const COLS = new Float32Array(N * 12);  // sRGB 0..255, face type: 0 top, 1 side, 2 bottom, 3 side at its top edge
const ACC = new Float32Array(N * 3);    // accent sRGB 0..255
const KIND = new Uint8Array(N * 3);     // pattern per face type: 0 top, 1 side, 2 bottom
const MEADOW = new Uint8Array(N);       // grass tops get the prototype's meadow colour drift
const HAS_SIDETOP = new Uint8Array(N);
const FLOWERY = new Uint8Array(N);      // cross blocks with an accent (stem colour) are flowers, the rest grass blades

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
for (let id = 0; id < N; id++) {
  const b = BLOCKS[id];
  if (!b) continue;
  const r = RENDER_CODE[b.render] ?? R_NONE;
  RENDER[id] = r;
  OPAQUE[id] = r === R_CUBE ? 1 : 0;
  GLASSY[id] = r === R_CUBE || r === R_GLASS ? 1 : 0;
  PASS[id] = b.lightBlock ? 0 : 1;
  EMIT[id] = Math.round(Math.min(1, (b.emit || 0) / 15) * 255);
  const c = b.colors || { top: '#999999', side: '#999999', bottom: '#999999' };
  const top = hex(c.top || c.side), side = hex(c.side), bottom = hex(c.bottom || c.side), sideTop = c.sideTop ? hex(c.sideTop) : side;
  [top, side, bottom, sideTop].forEach((col, t) => { for (let k = 0; k < 3; k++) COLS[id * 12 + t * 3 + k] = col[k]; });
  HAS_SIDETOP[id] = c.sideTop ? 1 : 0;
  const acc = b.accent ? hex(b.accent) : side.map(v => v * 0.8);
  for (let k = 0; k < 3; k++) ACC[id * 3 + k] = acc[k];
  KIND[id * 3] = b.kinds.top; KIND[id * 3 + 1] = b.kinds.side; KIND[id * 3 + 2] = b.kinds.bottom;
  MEADOW[id] = b.kinds.top === PATTERN.GRASS_TOP ? 1 : 0;
  FLOWERY[id] = r === R_CROSS && b.accent ? 1 : 0;
}
const DEEP = BLOCKS.findIndex(b => b && b.key === 'deep_stone');

// ---------------------------------------------------------------- noise (ported from the prototype)
function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PERM = new Uint8Array(512), GV = new Float32Array(256);
{
  const rand = rng(1127), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) GV[i] = rand();
}
const lerp = (a, b, t) => a + (b - a) * t;
function vn(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const h = (a, b) => GV[PERM[(PERM[a & 255] + b) & 255]];
  return lerp(lerp(h(xi, zi), h(xi + 1, zi), u), lerp(h(xi, zi + 1), h(xi + 1, zi + 1), u), v);
}
function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 4; i++) { s += a * vn(x * f, z * f); f *= 2.03; a *= 0.5; } return s / 0.9375; }
export function hash3(x, y, z) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------------------------------------------------------------- faces
// n: normal, u/v: in-plane axes with u x v = n (counter-clockwise from outside).
export const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
const SU = [-1, 1, 1, -1], SV = [-1, -1, 1, 1];
export const AOF = [0.52, 0.7, 0.85, 1.0];
const AOB = AOF.map(a => Math.round(a * 255));
const FACE_TYPE = [1, 1, 0, 2, 1, 1];
const WATER_DROP = 0.12;

// ---------------------------------------------------------------- the padded working copy
// The chunk plus a one-cell border is copied into flat arrays so every neighbour lookup is an index offset.
let PW = 0, PH = 0, PLANE = 0;
let pad = new Uint8Array(0), psky = new Uint8Array(0), pblk = new Uint8Array(0);
const OFF = new Int32Array(6), OU = new Int32Array(6), OV = new Int32Array(6);
function setDims(w, h) {
  PW = w; PH = h; PLANE = w * w;
  const size = PLANE * h;
  if (pad.length < size) { pad = new Uint8Array(size); psky = new Uint8Array(size); pblk = new Uint8Array(size); }
  const off = (d) => d[0] + d[1] * PLANE + d[2] * PW;
  for (let f = 0; f < 6; f++) { OFF[f] = off(FACES[f].n); OU[f] = off(FACES[f].u); OV[f] = off(FACES[f].v); }
}

// ---------------------------------------------------------------- output buffers
function makeBuf(cap) {
  return { cap, v: 0, i: 0, minY: Infinity, maxY: -Infinity,
    pos: new Float32Array(cap * 3), nrm: new Int8Array(cap * 4), col: new Uint8Array(cap * 4),
    acc: new Uint8Array(cap * 4), face: new Uint8Array(cap * 4), lit: new Uint8Array(cap * 4), idx: new Uint32Array(cap * 1.5) };
}
function grow(b) {
  const nb = makeBuf(b.cap * 2);
  nb.pos.set(b.pos); nb.nrm.set(b.nrm); nb.col.set(b.col); nb.acc.set(b.acc); nb.face.set(b.face); nb.lit.set(b.lit); nb.idx.set(b.idx);
  Object.assign(b, nb, { v: b.v, i: b.i, minY: b.minY, maxY: b.maxY });
}
function reset(b) { b.v = 0; b.i = 0; b.minY = Infinity; b.maxY = -Infinity; }
function finish(b) {
  if (!b.v) return null;
  const v = b.v, i = b.i;
  const index = v > 65535 ? b.idx.slice(0, i) : new Uint16Array(i);
  if (v <= 65535) index.set(b.idx.subarray(0, i));
  return {
    position: b.pos.slice(0, v * 3), normal: b.nrm.slice(0, v * 4), color: b.col.slice(0, v * 4),
    accent: b.acc.slice(0, v * 4), face: b.face.slice(0, v * 4), light: b.lit.slice(0, v * 4),
    index, vertexCount: v, indexCount: i, minY: b.minY, maxY: b.maxY,
  };
}
const SOLID = makeBuf(16384), WATERB = makeBuf(2048), GLASSB = makeBuf(1024);

// One vertex. col/acc are sRGB 0..255; light bytes already scaled.
function vert(b, x, y, z, f, cr, cg, cb, ar, ag, ab, u, v, kind, edges, sky, blk, ao, emit) {
  const k = b.v;
  b.pos[k * 3] = x; b.pos[k * 3 + 1] = y; b.pos[k * 3 + 2] = z;
  const n = FACES[f].n;
  b.nrm[k * 4] = n[0] * 127; b.nrm[k * 4 + 1] = n[1] * 127; b.nrm[k * 4 + 2] = n[2] * 127;
  b.col[k * 4] = cr; b.col[k * 4 + 1] = cg; b.col[k * 4 + 2] = cb; b.col[k * 4 + 3] = 255;
  b.acc[k * 4] = ar; b.acc[k * 4 + 1] = ag; b.acc[k * 4 + 2] = ab; b.acc[k * 4 + 3] = 255;
  b.face[k * 4] = u; b.face[k * 4 + 1] = v; b.face[k * 4 + 2] = kind; b.face[k * 4 + 3] = edges;
  b.lit[k * 4] = sky; b.lit[k * 4 + 1] = blk; b.lit[k * 4 + 2] = ao; b.lit[k * 4 + 3] = emit;
  if (y < b.minY) b.minY = y;
  if (y > b.maxY) b.maxY = y;
  b.v++;
}
function quad(b, flip) {
  const s = b.v - 4;
  if (b.i + 6 > b.idx.length) grow(b);
  const I = b.idx;
  if (flip) { I[b.i++] = s + 1; I[b.i++] = s + 2; I[b.i++] = s + 3; I[b.i++] = s + 1; I[b.i++] = s + 3; I[b.i++] = s; }
  else { I[b.i++] = s; I[b.i++] = s + 1; I[b.i++] = s + 2; I[b.i++] = s; I[b.i++] = s + 2; I[b.i++] = s + 3; }
}

// Smoothed light at one corner of a face: the 4 cells around the vertex in the layer in front of the face,
// skipping cells that block light (and the diagonal when both sides block it, so light never leaks
// through a corner). Returns sky * 256 + block as bytes 0..255.
let lightSky = 0, lightBlk = 0;
function cornerLight(o, s1, s2, c) {
  let sky = psky[o], blk = pblk[o], n = 1;
  const p1 = PASS[pad[s1]], p2 = PASS[pad[s2]];
  if (p1) { sky += psky[s1]; blk += pblk[s1]; n++; }
  if (p2) { sky += psky[s2]; blk += pblk[s2]; n++; }
  if ((p1 || p2) && PASS[pad[c]]) { sky += psky[c]; blk += pblk[c]; n++; }
  lightSky = Math.round((sky * 17) / n); lightBlk = Math.round((blk * 17) / n);
}

const col = new Float32Array(12);   // per-vertex colour scratch (4 vertices x rgb)
const aos = new Int32Array(4), lsum = new Int32Array(4);
const skyB = new Uint8Array(4), blkB = new Uint8Array(4);

// A face of a full cube (opaque or glass). p: padded index of the cell; x, y, z: its world coordinates.
function cubeFace(b, p, x, y, z, f, id, solidTable) {
  if (b.v + 4 > b.cap) grow(b);
  const F = FACES[f], n = F.n, u = F.u, v = F.v;
  const on = OFF[f], ou = OU[f], ov = OV[f], o = p + on;
  // ink edges: silhouettes (the neighbour in the plane is open) and creases (the cell in front of it is solid)
  const ln = q => (!solidTable[pad[q]] || solidTable[pad[q + on]]) ? 1 : 0;
  const edges = ln(p - ou) | (ln(p + ou) << 1) | (ln(p - ov) << 2) | (ln(p + ov) << 3);
  const ft = FACE_TYPE[f], kind = KIND[id * 3 + ft];
  // colour: per-block variation (the prototype's 0.94..1.06 in linear, applied here in sRGB)
  const hv = Math.pow(0.94 + hash3(x, y, z) * 0.12, 1 / 2.2);
  const base = id * 12;
  if (ft === 0 && MEADOW[id]) {
    const t = fbm(x * 0.06 + 3, z * 0.06 + 9);
    for (let k = 0; k < 3; k++) { const c0 = COLS[base + k]; const cv = lerp(c0 * MEADOW_B[k], c0 * MEADOW_A[k], t) * hv; col[k] = col[3 + k] = col[6 + k] = col[9 + k] = cv; }
  } else {
    const sideTop = ft === 1 && HAS_SIDETOP[id];
    for (let q = 0; q < 4; q++) {
      const t = sideTop && SV[q] > 0 ? 3 : ft;
      for (let k = 0; k < 3; k++) col[q * 3 + k] = COLS[base + t * 3 + k] * hv;
    }
  }
  const ar = ACC[id * 3], ag = ACC[id * 3 + 1], ab = ACC[id * 3 + 2];
  const cx = x + 0.5 + n[0] * 0.5, cy = y + 0.5 + n[1] * 0.5, cz = z + 0.5 + n[2] * 0.5;
  for (let q = 0; q < 4; q++) {
    const su = SU[q], sv = SV[q];
    const s1 = o + su * ou, s2 = o + sv * ov, c = s1 + sv * ov;
    const a1 = OPAQUE[pad[s1]], a2 = OPAQUE[pad[s2]], ac = OPAQUE[pad[c]];
    const ao = a1 && a2 ? 0 : 3 - (a1 + a2 + ac);
    cornerLight(o, s1, s2, c);
    aos[q] = ao; lsum[q] = lightSky + lightBlk; skyB[q] = lightSky; blkB[q] = lightBlk;
    vert(b, cx + (su * u[0] + sv * v[0]) * 0.5, cy + (su * u[1] + sv * v[1]) * 0.5, cz + (su * u[2] + sv * v[2]) * 0.5, f,
      Math.min(255, col[q * 3]), Math.min(255, col[q * 3 + 1]), Math.min(255, col[q * 3 + 2]), ar, ag, ab,
      (su + 1) * 127.5, (sv + 1) * 127.5, kind, edges, lightSky, lightBlk, AOB[ao], EMIT[id]);
  }
  // split the quad along the brighter diagonal so AO and light interpolate without a crease
  const d02 = aos[0] + aos[2], d13 = aos[1] + aos[3];
  quad(b, d02 < d13 || (d02 === d13 && lsum[0] + lsum[2] < lsum[1] + lsum[3]));
}
const MEADOW_A = [156 / 143, 199 / 191, 107 / 106], MEADOW_B = [111 / 143, 162 / 191, 90 / 106];   // prototype GRASS_A / GRASS_B over the grass top colour

// A water face. lowerTop: drop the top edge by WATER_DROP (the surface sits a little below the block top).
function waterFace(b, p, x, y, z, f, id, lowerTop) {
  if (b.v + 4 > b.cap) grow(b);
  const F = FACES[f], n = F.n, u = F.u, v = F.v;
  const on = OFF[f], ou = OU[f], ov = OV[f], o = p + on;
  const base = id * 12 + FACE_TYPE[f] * 3, hv = Math.pow(0.97 + hash3(x, y, z) * 0.06, 1 / 2.2);
  const cr = Math.min(255, COLS[base] * hv), cg = Math.min(255, COLS[base + 1] * hv), cb = Math.min(255, COLS[base + 2] * hv);
  const cx = x + 0.5 + n[0] * 0.5, cy = y + 0.5 + n[1] * 0.5, cz = z + 0.5 + n[2] * 0.5;
  for (let q = 0; q < 4; q++) {
    const su = SU[q], sv = SV[q];
    const s1 = o + su * ou, s2 = o + sv * ov;
    cornerLight(o, s1, s2, s1 + sv * ov);
    let py = cy + (su * u[1] + sv * v[1]) * 0.5;
    if (lowerTop && (f === 2 || py > y + 0.99)) py -= WATER_DROP;
    vert(b, cx + (su * u[0] + sv * v[0]) * 0.5, py, cz + (su * u[2] + sv * v[2]) * 0.5, f,
      cr, cg, cb, ACC[id * 3], ACC[id * 3 + 1], ACC[id * 3 + 2], (su + 1) * 127.5, (sv + 1) * 127.5, 0, 0, lightSky, lightBlk, 255, 0);
  }
  quad(b, false);
}

// An axis-aligned box drawn like a little block: face uv 0..1, a pattern and ink on every edge (the sign board).
function patternBox(b, x0, y0, z0, x1, y1, z1, cr, cg, cb, ar, ag, ab, kind, sky, blk) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
  for (let f = 0; f < 6; f++) {
    if (b.v + 4 > b.cap) grow(b);
    const F = FACES[f], n = F.n, u = F.u, v = F.v;
    const fx = c[0] + n[0] * h[0], fy = c[1] + n[1] * h[1], fz = c[2] + n[2] * h[2];
    for (let q = 0; q < 4; q++) {
      const su = SU[q], sv = SV[q];
      vert(b, fx + (su * u[0] + sv * v[0]) * h[0], fy + (su * u[1] + sv * v[1]) * h[1], fz + (su * u[2] + sv * v[2]) * h[2], f,
        cr, cg, cb, ar, ag, ab, (su + 1) * 127.5, (sv + 1) * 127.5, kind, 15, sky, blk, 255, 0);
    }
    quad(b, false);
  }
}

// An axis-aligned box for the small models. Colours sRGB 0..255. No ink edges, no pattern, no AO.
function box(b, x0, y0, z0, x1, y1, z1, cr, cg, cb, sky, blk, emit, skipBottom) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
  for (let f = 0; f < 6; f++) {
    if (f === 3 && skipBottom) continue;
    if (b.v + 4 > b.cap) grow(b);
    const F = FACES[f], n = F.n, u = F.u, v = F.v;
    const fx = c[0] + n[0] * h[0], fy = c[1] + n[1] * h[1], fz = c[2] + n[2] * h[2];
    for (let q = 0; q < 4; q++) {
      const su = SU[q], sv = SV[q];
      vert(b, fx + (su * u[0] + sv * v[0]) * h[0], fy + (su * u[1] + sv * v[1]) * h[1], fz + (su * u[2] + sv * v[2]) * h[2], f,
        cr, cg, cb, cr, cg, cb, 64, 26, 0, 0, sky, blk, 255, emit);
    }
    quad(b, false);
  }
}

const FLOWER_MID = hex('#f2c14e'), FLOWER_MID_WARM = hex('#d9893f');
// The small models: flowers and grass blades (cross), torches and lanterns. Light: the model's own cell.
function model(b, p, x, y, z, id, r, lights) {
  const sky = psky[p] * 17, blk = pblk[p] * 17, base = id * 12 + 3;
  const cr = COLS[base], cg = COLS[base + 1], cb = COLS[base + 2];
  const ar = ACC[id * 3], ag = ACC[id * 3 + 1], ab = ACC[id * 3 + 2];
  const r1 = hash3(x, y, z), r2 = hash3(z, x, y), r3 = hash3(y, z, x);
  if (r === R_CROSS) {
    const ox = x + 0.3 + r1 * 0.4, oz = z + 0.3 + r2 * 0.4;
    if (FLOWERY[id]) {
      const hgt = 0.26 + r3 * 0.2, py = y + hgt;
      box(b, ox - 0.022, y, oz - 0.022, ox + 0.022, py, oz + 0.022, ar, ag, ab, sky, blk, 0, true);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        box(b, ox + dx * 0.075 - 0.045, py - 0.02, oz + dz * 0.075 - 0.045, ox + dx * 0.075 + 0.045, py + 0.035, oz + dz * 0.075 + 0.045, cr, cg, cb, sky, blk, 0, false);
      }
      const mid = cg > 190 && cr > 220 && cb < 140 ? FLOWER_MID_WARM : FLOWER_MID;   // a yellow flower gets a warmer heart
      box(b, ox - 0.04, py - 0.01, oz - 0.04, ox + 0.04, py + 0.05, oz + 0.04, mid[0], mid[1], mid[2], sky, blk, 0, false);
    } else {
      // blades: a thin lower stalk and a thinner leaning tip, like the prototype's tufts
      for (let k = 0; k < 4; k++) {
        const bx = ox + (hash3(x + k, y, z) - 0.5) * 0.45, bz = oz + (hash3(x, y + k, z) - 0.5) * 0.45, hh = 0.16 + hash3(x, y, z + k) * 0.3;
        const lx = (hash3(x, z + k, y) - 0.5) * 0.07, lz = (hash3(z + k, y, x) - 0.5) * 0.07, mid = y + hh * 0.55;
        const s = Math.pow(0.95 + hash3(k, x, z) * 0.3, 1 / 2.2), r0 = Math.min(255, cr * s), g0 = Math.min(255, cg * s), b0 = Math.min(255, cb * s);
        box(b, bx - 0.017, y, bz - 0.017, bx + 0.017, mid, bz + 0.017, r0, g0, b0, sky, blk, 0, true);
        box(b, bx + lx - 0.011, mid - 0.01, bz + lz - 0.011, bx + lx + 0.011, y + hh, bz + lz + 0.011, Math.min(255, r0 * 1.06), Math.min(255, g0 * 1.06), Math.min(255, b0 * 1.06), sky, blk, 0, true);
      }
    }
  } else if (r === R_TORCH) {
    box(b, x + 0.45, y, z + 0.45, x + 0.55, y + 0.62, z + 0.55, cr, cg, cb, sky, blk, 0, true);
    box(b, x + 0.42, y + 0.58, z + 0.42, x + 0.58, y + 0.78, z + 0.58, ar, ag, ab, sky, blk, 255, false);
    if (lights) lights.push(x + 0.5, y + 0.72, z + 0.5, 2);
  } else if (r === R_LANTERN) {
    box(b, x + 0.3, y + 0.02, z + 0.3, x + 0.7, y + 0.5, z + 0.7, cr, cg, cb, sky, blk, 255, false);
    box(b, x + 0.23, y, z + 0.23, x + 0.77, y + 0.09, z + 0.77, ar, ag, ab, sky, blk, 0, true);
    box(b, x + 0.23, y + 0.5, z + 0.23, x + 0.77, y + 0.59, z + 0.77, ar, ag, ab, sky, blk, 0, false);
    box(b, x + 0.44, y + 0.59, z + 0.44, x + 0.56, y + 0.66, z + 0.56, ar, ag, ab, sky, blk, 0, false);
    if (lights) lights.push(x + 0.5, y + 0.3, z + 0.5, 1);
  } else if (r === R_SIGN) {
    // a thin post (accent) and a plank board on top along the x axis, outlined in ink
    box(b, x + 0.46, y, z + 0.46, x + 0.54, y + 0.5, z + 0.54, ar, ag, ab, sky, blk, 0, true);
    const hv = Math.pow(0.94 + r1 * 0.12, 1 / 2.2);
    patternBox(b, x + 0.06, y + 0.44, z + 0.455, x + 0.94, y + 0.94, z + 0.545,
      Math.min(255, cr * hv), Math.min(255, cg * hv), Math.min(255, cb * hv), ar, ag, ab, KIND[id * 3 + 1], sky, blk);
  }
}

// ---------------------------------------------------------------- filling the padded copy
function lightArrays(world, light) {
  const n = world.data.length;
  const ok = light && light.sky instanceof Uint8Array && light.block instanceof Uint8Array && light.sky.length === n && light.block.length === n;
  return ok ? light : null;
}

function fill(world, light, x0, z0, cs) {
  const { sx, sy, sz, data } = world, W = cs + 2;
  setDims(W, sy + 2);
  const arr = lightArrays(world, light);
  for (let y = -1; y <= sy; y++) for (let z = -1; z <= cs; z++) {
    const wz = z0 + z, row = (y + 1) * PLANE + (z + 1) * PW;
    const outside = wz < 0 || wz >= sz || y >= sy;
    if (outside || y < 0) {
      const id = outside ? 0 : DEEP, sk = outside ? 15 : 0;
      pad.fill(id, row, row + W); psky.fill(sk, row, row + W); pblk.fill(0, row, row + W);
      continue;
    }
    const wrow = (y * sz + wz) * sx;
    for (let x = -1; x <= cs; x++) {
      const wx = x0 + x, p = row + x + 1;
      if (wx < 0 || wx >= sx) { pad[p] = 0; psky[p] = 15; pblk[p] = 0; continue; }
      pad[p] = data[wrow + wx];
      if (arr) { psky[p] = arr.sky[wrow + wx]; pblk[p] = arr.block[wrow + wx]; }
      else if (light) { psky[p] = light.getSky(wx, y, wz); pblk[p] = light.getBlock(wx, y, wz); }
      else { psky[p] = 15; pblk[p] = 0; }
    }
  }
}

// ---------------------------------------------------------------- public
// opts.hide: [[x, y, z, open], ...] cells meshed as if empty (a block popping into place hides its cell until
// the pop animation ends). open (optional, truthy): the cell is also open to the sky, so the faces it exposes
// take full sky light instead of the dark of the block hidden there (story mode's office hides the hillside
// it stands in until its floor peels away, and that hillside was never a cave). Without it nothing but the
// cell's block changes.
export function meshChunk(world, light, cx, cz, opts = {}) {
  const cs = world.chunk, x0 = cx * cs, z0 = cz * cs, sy = world.sy;
  fill(world, light, x0, z0, cs);
  if (opts.hide) for (const [hx, hy, hz, open] of opts.hide) {
    const lx = hx - x0, lz = hz - z0;
    if (lx < -1 || lx > cs || lz < -1 || lz > cs || hy < 0 || hy >= sy) continue;
    const p = (hy + 1) * PLANE + (lz + 1) * PW + lx + 1;
    pad[p] = 0;
    if (open) psky[p] = 15;
  }
  reset(SOLID); reset(WATERB); reset(GLASSB);
  const lights = [];
  // top-down, so the surface comes first in the index buffer and early depth rejects the caves below it
  for (let y = sy - 1; y >= 0; y--) for (let z = 0; z < cs; z++) {
    let p = (y + 1) * PLANE + (z + 1) * PW + 1;
    for (let x = 0; x < cs; x++, p++) {
      const id = pad[p];
      if (!id) continue;
      const r = RENDER[id], wx = x0 + x, wz = z0 + z;
      if (r === R_CUBE) {
        for (let f = 0; f < 6; f++) if (!OPAQUE[pad[p + OFF[f]]]) cubeFace(SOLID, p, wx, y, wz, f, id, OPAQUE);
      } else if (r === R_GLASS) {
        for (let f = 0; f < 6; f++) if (!GLASSY[pad[p + OFF[f]]]) cubeFace(GLASSB, p, wx, y, wz, f, id, GLASSY);
      } else if (r === R_WATER) {
        const up = pad[p + OFF[2]], lower = RENDER[up] !== R_WATER;
        for (let f = 0; f < 6; f++) {
          const nb = pad[p + OFF[f]];
          if (RENDER[nb] === R_WATER || OPAQUE[nb]) continue;
          waterFace(WATERB, p, wx, y, wz, f, id, lower);
        }
      } else if (r !== R_NONE) {
        model(SOLID, p, wx, y, wz, id, r, lights);
      }
    }
  }
  return { solid: finish(SOLID), water: finish(WATERB), glass: finish(GLASSB), lights: new Float32Array(lights) };
}

// One block on its own, centred on the origin (-0.5..0.5), every face drawn with ink edges all round:
// the squash-and-stretch pop. x, y, z: where it sits (keeps its colour variation); sky, blk: light 0..15.
export function meshBlock(id, x, y, z, sky = 15, blk = 0) {
  setDims(3, 3);
  pad.fill(0, 0, 27); psky.fill(sky, 0, 27); pblk.fill(blk, 0, 27);
  const p = PLANE + PW + 1;
  pad[p] = id;
  const r = RENDER[id];
  const b = r === R_GLASS ? GLASSB : r === R_WATER ? WATERB : SOLID;
  reset(b);
  if (r === R_CUBE || r === R_GLASS) for (let f = 0; f < 6; f++) cubeFace(b, p, x, y, z, f, id, r === R_GLASS ? GLASSY : OPAQUE);
  else if (r === R_WATER) for (let f = 0; f < 6; f++) waterFace(b, p, x, y, z, f, id, f === 2);
  else if (r !== R_NONE) model(b, p, x, y, z, id, r, null);
  const out = finish(b);
  if (!out) return null;
  for (let i = 0; i < out.position.length; i += 3) { out.position[i] -= x + 0.5; out.position[i + 1] -= y + 0.5; out.position[i + 2] -= z + 0.5; }
  out.minY -= y + 0.5; out.maxY -= y + 0.5;
  out.pass = r === R_GLASS ? 'glass' : r === R_WATER ? 'water' : 'solid';
  return out;
}

export const renderClass = id => RENDER[id];
export const isOpaque = id => OPAQUE[id] === 1;
