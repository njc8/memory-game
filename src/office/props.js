// Lane O: what the office is made of, as pure JS (no three.js, no DOM), so node tests can run all of it.
// officeWorld.js turns this into meshes and animates it.
//
//   ROOM, WINDOW, SEAT, SCREEN, SPOTS   the layout, in the office's own block coordinates (x east, y up,
//                                       z south; the chair faces -z, toward the desk on the north wall)
//   buildOfficeWorld()                  the room as a tiny voxel World: floor, walls, ceiling, the window hole
//   officeLight(world, sources)         block light from point sources (the lamp, the monitor, the window),
//                                       shaped like lane L's grid so the mesher reads it directly
//   createBuilder(light)                small props in the mesher's own vertex layout (render/mesher.js), so
//                                       the memory material draws them like the island's blocks: ink edges,
//                                       patterns, the light grid; tiled faces keep line weights even
//   build*(b, ...)                      every prop: desk, chair, computer, lamp, cup, clock, blinds, ...
//   splitShell(mesh)                    the mesher's room mesh cut into the six paper panels that peel
//   PANELS, peelVertex(), floorSink()   the peel: walls and ceiling roll up like paper and vanish, the floor
//                                       sinks under the meadow from the walls inward
//   STAGES                              what the room looks like after each of the five interruptions
//   placement(spot)                     where the office stands in the island: the chair on the meadow desk
//                                       cell (places.meadowDesk), facing its yaw (snapped to a quarter turn)
import { World } from '../world/world.js';
import { BLOCK, BLOCKS } from '../world/blocks.js';
import { FACES } from '../render/mesher.js';

// ---------------------------------------------------------------- layout (office block coordinates)
// The interior is the cells x0..x1-1, y0..y1-1, z0..z1-1; the shell is one cell thick around it.
export const ROOM = { sx: 12, sy: 8, sz: 12, x0: 2, x1: 9, y0: 1, y1: 4, z0: 2, z1: 7 };
// The window: a hole through the back wall (z = ROOM.z1), behind the chair.
export const WINDOW = { x0: 4, x1: 7, y0: 2, y1: 3, z: ROOM.z1 };
export const FLOOR_Y = ROOM.y0;                // the floor's top surface
export const SEATED_EYE = 1.18;                // metres from the floor to the eye (lane C's SEATED_EYE)
// The chair's eye: the centre of a block column, so the office lines up with the island's grid.
export const SEAT = { x: 5.5, y: FLOOR_Y + SEATED_EYE, z: 3.5, yaw: 0, pitch: -0.03 };
export const DESK_TOP = FLOOR_Y + 0.76;
// The centre of the block column the desk stands on (what places.meadowDesk names in the island).
export const DESK_CELL = { x: 5.5, z: 2.5 };
// The screen rectangle (its front face), facing +z toward the chair.
export const BEZEL_Z = 2.6;
export const SCREEN = { x: 5.5, y: 2.2, z: BEZEL_Z - 0.0015, w: 0.96, h: 0.6 };
export const BLINDS = { x0: 3.9, x1: 7.1, top: 3.12, bottom: 1.9, z: ROOM.z1 - 0.07 };
export const BLOCKS_USED = { wall: 'clay', floor: 'sand', ceiling: 'clay' };

// Points other lanes may want to look at (camera moves), local coordinates.
export const SPOTS = {
  screen: { x: SCREEN.x, y: SCREEN.y, z: SCREEN.z },
  blinds: { x: (BLINDS.x0 + BLINDS.x1) / 2, y: (BLINDS.top + BLINDS.bottom) / 2, z: BLINDS.z },
  lamp: { x: 4.95, y: 2.1, z: 2.72 },
  cup: { x: 6.25, y: DESK_TOP + 0.12, z: 2.45 },
  keyboard: { x: 5.5, y: DESK_TOP + 0.03, z: 2.71 },
  clock: { x: 6.55, y: 2.85, z: ROOM.z0 + 0.03 },
  door: { x: ROOM.x1 - 0.02, y: 2.0, z: 5.05 },
  chair: { x: 5.5, y: FLOOR_Y + 0.46, z: 3.64 },
};

// Light sources (cell, level 0..15). The lamp is the room's light; the monitor glows a little; the window
// lights the back of the room while the blinds glow.
export const LIGHTS = { lamp: { x: 4, y: 2, z: 2, level: 11 }, monitor: { x: 5, y: 2, z: 2, level: 6 }, window: { level: 7 } };

export const inInterior = (x, y, z) => x >= ROOM.x0 && x < ROOM.x1 && y >= ROOM.y0 && y < ROOM.y1 && z >= ROOM.z0 && z < ROOM.z1;
export const inWindow = (x, y, z) => z === WINDOW.z && x >= WINDOW.x0 && x < WINDOW.x1 && y >= WINDOW.y0 && y < WINDOW.y1;

// ---------------------------------------------------------------- the room as a voxel world
export function buildOfficeWorld(blocks = BLOCKS_USED) {
  const { sx, sy, sz, x0, x1, y0, y1, z0, z1 } = ROOM;
  const world = new World({ sx, sy, sz, chunk: 16, sea: 0 }, 1);
  const id = k => BLOCK[k].id;
  const wall = id(blocks.wall), floor = id(blocks.floor), ceil = id(blocks.ceiling);
  for (let z = z0 - 1; z <= z1; z++) for (let x = x0 - 1; x <= x1; x++) {
    world.setRaw(x, y0 - 1, z, floor);
    world.setRaw(x, y1, z, ceil);
    for (let y = y0; y < y1; y++) {
      const edge = x === x0 - 1 || x === x1 || z === z0 - 1 || z === z1;
      if (edge && !inWindow(x, y, z)) world.setRaw(x, y, z, wall);
    }
  }
  world.recomputeTops();
  world.spawn = { x: SEAT.x, y: FLOOR_Y, z: SEAT.z, yaw: 0 };
  return world;
}

// The window's light enters from the cells just inside the opening.
export function windowSources(level = LIGHTS.window.level) {
  const out = [];
  for (let x = WINDOW.x0; x < WINDOW.x1; x++) for (let y = WINDOW.y0; y < WINDOW.y1; y++) out.push({ x, y, z: WINDOW.z - 1, level });
  return out;
}

// ---------------------------------------------------------------- light
// Block light from point sources with lane L's rule (src/world/light.js): entering a cell costs
// 1 + lightFilter, light-blocking cells stay dark. No sky reaches into the room. The returned object is the
// shape the mesher reads ({sky, block} as Uint8Arrays of the world's size) plus getters.
export function officeLight(world, sources) {
  const { sx, sy, sz, data } = world, n = sx * sy * sz, plane = sx * sz;
  const sky = new Uint8Array(n), block = new Uint8Array(n);
  const buckets = Array.from({ length: 16 }, () => []);
  for (const s of sources) {
    if (!world.inBounds(s.x, s.y, s.z) || !(s.level > 0)) continue;
    const i = world.index(s.x, s.y, s.z), lv = Math.min(15, s.level | 0);
    if (lv > block[i]) { block[i] = lv; buckets[lv].push(i); }
  }
  const cost = id => { const b = BLOCKS[id]; return !b || b.lightBlock ? 255 : 1 + (b.lightFilter | 0); };
  for (let lv = 15; lv >= 2; lv--) {
    const st = buckets[lv];
    while (st.length) {
      const i = st.pop();
      if (block[i] !== lv) continue;
      const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / plane);
      const nb = [x > 0 ? i - 1 : -1, x < sx - 1 ? i + 1 : -1, z > 0 ? i - sx : -1, z < sz - 1 ? i + sx : -1, y > 0 ? i - plane : -1, y < sy - 1 ? i + plane : -1];
      for (const j of nb) {
        if (j < 0) continue;
        const l = lv - cost(data[j]);
        if (l > block[j]) { block[j] = l; buckets[l].push(j); }
      }
    }
  }
  const idx = (x, y, z) => (world.inBounds(x, y, z) ? world.index(x, y, z) : -1);
  return {
    sky, block,
    getSky: (x, y, z) => { const i = idx(x, y, z); return i < 0 ? 0 : sky[i]; },
    getBlock: (x, y, z) => { const i = idx(x, y, z); return i < 0 ? 0 : block[i]; },
  };
}

// Light at a point for props: the cells around it (trilinear), skipping light-blocking cells the way the
// mesher's corner smoothing does, so a clock on the wall is not darkened by the wall. Bytes 0..255.
export function lightSampler(world, grid) {
  return function (x, y, z) {
    const fx = x - 0.5, fy = y - 0.5, fz = z - 0.5;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const tx = fx - ix, ty = fy - iy, tz = fz - iz;
    let s = 0, w = 0;
    for (let c = 0; c < 8; c++) {
      const cx = ix + (c & 1), cy = iy + ((c >> 1) & 1), cz = iz + ((c >> 2) & 1);
      if (!world.inBounds(cx, cy, cz)) continue;
      const b = BLOCKS[world.get(cx, cy, cz)];
      if (b && b.lightBlock) continue;
      const k = ((c & 1) ? tx : 1 - tx) * (((c >> 1) & 1) ? ty : 1 - ty) * (((c >> 2) & 1) ? tz : 1 - tz);
      s += grid.getBlock(cx, cy, cz) * k; w += k;
    }
    const blk = w > 1e-6 ? s / w : 0;
    return [0, Math.max(0, Math.min(255, Math.round(blk * 17)))];
  };
}

// ---------------------------------------------------------------- the prop builder
// Emits quads in the mesher's vertex layout (see render/mesher.js): position f32 x3, normal i8 x4,
// colour u8 x4 (sRGB), accent u8 x4, face u8 x4 (u * 255, v * 255, pattern kind, ink edge bits), light u8 x4
// (sky, block, ambient occlusion, emit). Materials:
//   { color: '#rrggbb', accent?, kind?: n | {top, side, bottom}, emit?: 0..1, sky?: 0..1 }
// emit makes a surface painted (in colour at any colour level) and glowing; sky (when given) replaces the
// sampled sky light, which sets how strongly an emitting surface glows (0: strongly, 1: softly) and lets the
// room's soft daylight reach painted things.
export const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const FACE_TYPE = [1, 1, 0, 2, 1, 1];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const UV_FULL = [[0, 0], [255, 0], [255, 255], [0, 255]];
const NO_LIGHT = () => [0, 0];

export function createBuilder(light = NO_LIGHT) {
  let cap = 0, nv = 0, ni = 0;
  let P, N, C, A, F, L, I;
  function grow(minV) {
    const c = Math.max(256, cap * 2, minV);
    const np = new Float32Array(c * 3), nn = new Int8Array(c * 4), nc = new Uint8Array(c * 4), na = new Uint8Array(c * 4), nf = new Uint8Array(c * 4), nl = new Uint8Array(c * 4), nidx = new Uint32Array(c * 1.5);
    if (cap) { np.set(P); nn.set(N); nc.set(C); na.set(A); nf.set(F); nl.set(L); nidx.set(I); }
    P = np; N = nn; C = nc; A = na; F = nf; L = nl; I = nidx; cap = c;
  }
  grow(256);
  const mats = new Map();
  function mat(m) {
    let r = mats.get(m);
    if (r) return r;
    const col = hexRGB(m.color || '#999999'), acc = m.accent ? hexRGB(m.accent) : col.map(v => v * 0.8);
    const k = m.kind == null ? 0 : m.kind;
    const kinds = typeof k === 'number' ? [k, k, k] : [k.top ?? k.side ?? 0, k.side ?? 0, k.bottom ?? k.side ?? 0];
    r = { col, acc, kinds, emit: Math.round(Math.min(1, Math.max(0, m.emit || 0)) * 255), sky: m.sky == null ? null : Math.round(Math.min(1, Math.max(0, m.sky)) * 255) };
    mats.set(m, r);
    return r;
  }

  // One quad: p = 4 corners [x, y, z] in the (u, v) order (-1,-1), (1,-1), (1,1), (-1,1); n = unit normal.
  function quad(p, n, m, kindType = 1, edges = 15, uv = UV_FULL) {
    const r = mat(m);
    if (nv + 4 > cap) grow(nv + 4);
    const s = nv;
    for (let q = 0; q < 4; q++) {
      const [x, y, z] = p[q], k = nv * 4, k3 = nv * 3;
      P[k3] = x; P[k3 + 1] = y; P[k3 + 2] = z;
      N[k] = Math.round(n[0] * 127); N[k + 1] = Math.round(n[1] * 127); N[k + 2] = Math.round(n[2] * 127); N[k + 3] = 0;
      C[k] = r.col[0]; C[k + 1] = r.col[1]; C[k + 2] = r.col[2]; C[k + 3] = 255;
      A[k] = r.acc[0]; A[k + 1] = r.acc[1]; A[k + 2] = r.acc[2]; A[k + 3] = 255;
      F[k] = uv[q][0]; F[k + 1] = uv[q][1]; F[k + 2] = r.kinds[kindType] || 0; F[k + 3] = edges;
      const lt = light(x + n[0] * 0.15, y + n[1] * 0.15, z + n[2] * 0.15);
      L[k] = r.sky == null ? lt[0] : r.sky; L[k + 1] = r.sky == null ? lt[1] : 0; L[k + 2] = 255; L[k + 3] = r.emit;
      nv++;
    }
    I[ni++] = s; I[ni++] = s + 1; I[ni++] = s + 2; I[ni++] = s; I[ni++] = s + 2; I[ni++] = s + 3;
  }

  // An oriented box: min/max in its own frame, then o.rot (3 x 3, row-major) about o.pivot (default: the
  // box centre). Faces longer than o.tile (default 0.5) are split into tiles with ink only on the outer
  // border, so lines and patterns keep the weight they have on a small face. o.skip: face bits to leave out
  // (1 << f in mesher.js FACES order: +x, -x, +y, -y, +z, -z). o.edges: ink edge bits per tile border.
  function box(min, max, m, o = {}) {
    const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const h = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
    const R = o.rot || null, pv = o.pivot || c, tile = o.tile || 0.5, skip = o.skip || 0, edgeMask = o.edges == null ? 15 : o.edges;
    const tr = p => {
      if (!R) return p;
      const x = p[0] - pv[0], y = p[1] - pv[1], z = p[2] - pv[2];
      return [pv[0] + R[0] * x + R[1] * y + R[2] * z, pv[1] + R[3] * x + R[4] * y + R[5] * z, pv[2] + R[6] * x + R[7] * y + R[8] * z];
    };
    const rn = v => (R ? [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]] : v);
    for (let f = 0; f < 6; f++) {
      if (skip & (1 << f)) continue;
      const F0 = FACES[f], n = F0.n, u = F0.u, v = F0.v;
      const hu = Math.abs(u[0] * h[0] + u[1] * h[1] + u[2] * h[2]), hv = Math.abs(v[0] * h[0] + v[1] * h[1] + v[2] * h[2]);
      const hn = Math.abs(n[0] * h[0] + n[1] * h[1] + n[2] * h[2]);
      const nu = Math.max(1, Math.round((2 * hu) / tile)), nvv = Math.max(1, Math.round((2 * hv) / tile));
      const fc = [c[0] + n[0] * hn, c[1] + n[1] * hn, c[2] + n[2] * hn], wn = rn(n);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nvv; j++) {
        const pts = CORNERS.map(([su, sv]) => {
          const a = -hu + ((i + (su + 1) / 2) * 2 * hu) / nu, b = -hv + ((j + (sv + 1) / 2) * 2 * hv) / nvv;
          return tr([fc[0] + u[0] * a + v[0] * b, fc[1] + u[1] * a + v[1] * b, fc[2] + u[2] * a + v[2] * b]);
        });
        const e = ((i === 0 ? 1 : 0) | (i === nu - 1 ? 2 : 0) | (j === 0 ? 4 : 0) | (j === nvv - 1 ? 8 : 0)) & edgeMask;
        quad(pts, wn, m, FACE_TYPE[f], e);
      }
    }
  }

  // A box along a segment (arms, legs, pencils): square section `w` (or [w, d]), from p0 to p1.
  function beam(p0, p1, w, m, o = {}) {
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], len = Math.hypot(d[0], d[1], d[2]) || 1e-6;
    const R = frameFromY([d[0] / len, d[1] / len, d[2] / len], o.twist || 0);
    const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
    const [wx, wz] = Array.isArray(w) ? w : [w, w];
    box([c[0] - wx / 2, c[1] - len / 2, c[2] - wz / 2], [c[0] + wx / 2, c[1] + len / 2, c[2] + wz / 2], m, { ...o, rot: R, pivot: c });
  }

  // A flat disc facing n (radius r, seg pie slices) with an ink line round its rim; `ua` is any vector in
  // its plane (where slice 0 starts).
  // o.radius(k): a different radius at each rim point (ragged puddles); o.twoSided: also its back.
  function disc(c, n, ua, r, seg, m, o = {}) {
    const U = normalize(cross(cross(n, ua), n)), V = cross(n, U);
    const rad = k => (o.radius ? o.radius(k % seg) : r);
    const rim = k => { const a = (k / seg) * Math.PI * 2, rr = rad(k); return [c[0] + rr * (Math.cos(a) * U[0] + Math.sin(a) * V[0]), c[1] + rr * (Math.cos(a) * U[1] + Math.sin(a) * V[1]), c[2] + rr * (Math.cos(a) * U[2] + Math.sin(a) * V[2])]; };
    const edge = o.rim === false ? 0 : 2, nb = [-n[0], -n[1], -n[2]];
    for (let s = 0; s < seg; s++) {
      quad([c, rim(s), rim(s + 1), c], n, m, 1, edge);
      if (o.twoSided) quad([c, rim(s + 1), rim(s), c], nb, m, 1, edge);
    }
  }
  // A cone's side (a lamp shade): from radius r0 at c to r1 at c + axis * len.
  function frustum(c, axis, ua, r0, r1, len, seg, m, o = {}) {
    const U = normalize(cross(cross(axis, ua), axis)), V = cross(axis, U), inward = o.inside ? -1 : 1;
    const at = (a, t, r) => [c[0] + r * (Math.cos(a) * U[0] + Math.sin(a) * V[0]) + axis[0] * t, c[1] + r * (Math.cos(a) * U[1] + Math.sin(a) * V[1]) + axis[1] * t, c[2] + r * (Math.cos(a) * U[2] + Math.sin(a) * V[2]) + axis[2] * t];
    const slope = (r0 - r1) / len;
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const rad = [Math.cos(am) * U[0] + Math.sin(am) * V[0], Math.cos(am) * U[1] + Math.sin(am) * V[1], Math.cos(am) * U[2] + Math.sin(am) * V[2]];
      const nn = normalize([inward * (rad[0] + axis[0] * slope), inward * (rad[1] + axis[1] * slope), inward * (rad[2] + axis[2] * slope)]);
      const pts = o.inside ? [at(a1, 0, r0), at(a0, 0, r0), at(a0, len, r1), at(a1, len, r1)] : [at(a0, 0, r0), at(a1, 0, r0), at(a1, len, r1), at(a0, len, r1)];
      quad(pts, nn, m, 1, o.edges == null ? 12 : o.edges);
    }
  }

  // The side of an upright prism (cups, the clock's rim): seg flat faces from radius r, between y0 and y1
  // along `axis` (unit), around centre c.
  function ring(c, axis, ua, r, len, seg, m, o = {}) {
    const U = normalize(cross(cross(axis, ua), axis)), V = cross(axis, U);
    const at = (a, t) => [c[0] + r * (Math.cos(a) * U[0] + Math.sin(a) * V[0]) + axis[0] * t, c[1] + r * (Math.cos(a) * U[1] + Math.sin(a) * V[1]) + axis[1] * t, c[2] + r * (Math.cos(a) * U[2] + Math.sin(a) * V[2]) + axis[2] * t];
    const inward = o.inside ? -1 : 1, edges = o.edges == null ? 12 : o.edges;
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const nn = [inward * (Math.cos(am) * U[0] + Math.sin(am) * V[0]), inward * (Math.cos(am) * U[1] + Math.sin(am) * V[1]), inward * (Math.cos(am) * U[2] + Math.sin(am) * V[2])];
      const pts = o.inside ? [at(a1, 0), at(a0, 0), at(a0, len), at(a1, len)] : [at(a0, 0), at(a1, 0), at(a1, len), at(a0, len)];
      quad(pts, nn, m, 1, edges);
    }
  }

  function finish() {
    if (!nv) return null;
    const index = nv > 65535 ? I.slice(0, ni) : Uint16Array.from(I.subarray(0, ni));
    return {
      position: P.slice(0, nv * 3), normal: N.slice(0, nv * 4), color: C.slice(0, nv * 4), accent: A.slice(0, nv * 4),
      face: F.slice(0, nv * 4), light: L.slice(0, nv * 4), index, vertexCount: nv, indexCount: ni,
    };
  }
  return { quad, box, beam, disc, ring, frustum, finish, get vertexCount() { return nv; } };
}

// ---------------------------------------------------------------- small vector helpers
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const normalize = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// Rotation matrices (3 x 3, row-major).
export const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
export const mul3 = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
// A rotation taking +y to `dir` (unit), with a twist about it.
function frameFromY(dir, twist) {
  const ref = Math.abs(dir[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  let X = normalize(cross(ref, dir)); if (dir[1] > 0.95 || dir[1] < -0.95) X = normalize(cross(dir, [0, 0, 1]));
  let Z = cross(X, dir);
  if (twist) { const c = Math.cos(twist), s = Math.sin(twist); const X2 = X.map((v, i) => v * c + Z[i] * s), Z2 = Z.map((v, i) => -X[i] * s + v * c); X = X2; Z = Z2; }
  // columns are X, dir, Z
  return [X[0], dir[0], Z[0], X[1], dir[1], Z[1], X[2], dir[2], Z[2]];
}

// ---------------------------------------------------------------- materials (colours are for the painted
// ending; in the grey office everything but the emitting things is drawn as a pencil sketch)
const K = { NONE: 0, PLANKS: 1, STONE: 4, SANDSTONE: 28, METAL: 21, WOOL: 19, CLAY: 29, TABLE: 22 };
export const M = {
  wood: { color: '#b98a58', accent: '#8c6a4c', kind: K.PLANKS },
  woodDark: { color: '#8c6a4c', accent: '#6b4f3a', kind: K.NONE },
  plastic: { color: '#5c5c5e', kind: K.NONE },
  plasticLight: { color: '#c9c6bf', kind: K.NONE },
  fabric: { color: '#4d4a4a', accent: '#363434', kind: K.WOOL },
  metal: { color: '#b9b4aa', accent: '#8d8a84', kind: K.NONE },
  paper: { color: '#fbf9f3', accent: '#d9d2c3', kind: { top: K.NONE, side: K.SANDSTONE, bottom: K.NONE } },
  wall: { color: '#b7bcc4', kind: K.NONE },
  door: { color: '#a8794f', accent: '#8c6a4c', kind: K.NONE },
  key: { color: '#e8e4da', kind: K.NONE },
  clockFace: { color: '#f4f0e4', kind: K.NONE },
  ink: { color: '#3a3633', kind: K.NONE },
  inkFill: { color: '#2e2c2a', kind: K.NONE, emit: 1, sky: 1 },
  pencil: { color: '#f2cf5b', kind: K.NONE },
  pencilTip: { color: '#3a3633', kind: K.NONE },
};
// Emitting materials.
export const GLOW = {
  screen: { color: '#8f9396', kind: K.NONE, emit: 1, sky: 1 },
  screenOut: { color: '#6f777c', kind: K.NONE, emit: 0.12, sky: 1 },
  bulbOn: { color: '#fffaf0', kind: K.NONE, emit: 1, sky: 0 },
  bulbOff: { color: '#d8d4cc', kind: K.NONE },
};
const GOLD = '#f6c56a';
export const PAINT = ['#6f8fd6', '#7fb36a', '#f2cf5b', '#d96556', '#9c7cc9', '#6aa7c4'];
const painted = (color, o = {}) => ({ color, kind: 0, emit: 1, sky: 1, ...o });
// The same things standing in the island after the ending: ordinary surfaces, the island paints them.
const outdoor = color => ({ color, kind: 0 });

// ---------------------------------------------------------------- props
const D = DESK_TOP;

// The desk: a plank top on a drawer pedestal (left) and two legs (right), a modesty panel behind.
export function buildDesk(b, m = M) {
  b.box([4.4, D - 0.05, 2.02], [6.6, D, 3.15], m.wood, { tile: 0.55 });
  b.box([4.46, FLOOR_Y, 2.06], [4.96, D - 0.05, 3.1], m.woodDark, { tile: 0.36, skip: 1 << 3 });
  for (let k = 0; k < 3; k++) {
    const y0 = FLOOR_Y + 0.06 + k * 0.22, y1 = y0 + 0.19;
    b.box([4.5, y0, 3.1], [4.92, y1, 3.118], m.wood, { tile: 0.42 });
    b.box([4.66, (y0 + y1) / 2 - 0.012, 3.118], [4.76, (y0 + y1) / 2 + 0.012, 3.135], m.metal);
  }
  for (const z of [2.08, 3.04]) b.box([6.48, FLOOR_Y, z], [6.55, D - 0.05, z + 0.07], m.woodDark, { skip: 1 << 3 });
  b.box([4.96, FLOOR_Y + 0.28, 2.06], [6.48, D - 0.05, 2.09], m.woodDark, { tile: 0.5 });
}

// The chair: a cushion on a gas lift and a five-legged base, a backrest behind the eye.
export function buildChair(b, m = M) {
  const cx = 5.5, cz = 3.64, seatY = FLOOR_Y + 0.46;
  b.box([cx - 0.25, seatY - 0.07, cz - 0.24], [cx + 0.25, seatY, cz + 0.24], m.fabric, { tile: 0.25 });
  b.box([cx - 0.23, seatY + 0.1, 3.9], [cx + 0.23, seatY + 0.52, 3.95], m.fabric, { rot: rotX(0.12), pivot: [cx, seatY + 0.1, 3.92], tile: 0.25 });
  b.box([cx - 0.03, seatY - 0.06, 3.86], [cx + 0.03, seatY + 0.14, 3.92], m.plastic);
  b.box([cx - 0.03, FLOOR_Y + 0.09, cz - 0.03], [cx + 0.03, seatY - 0.07, cz + 0.03], m.metal);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3, ex = cx + Math.sin(a) * 0.28, ez = cz + Math.cos(a) * 0.28;
    b.beam([cx, FLOOR_Y + 0.07, cz], [ex, FLOOR_Y + 0.055, ez], [0.04, 0.03], m.plastic);
    b.box([ex - 0.025, FLOOR_Y, ez - 0.025], [ex + 0.025, FLOOR_Y + 0.04, ez + 0.025], m.plastic);
  }
}

// The computer: a monitor with a wide lower lip (where the paint drips), its stand, the keyboard and mouse.
export function buildComputer(b, m = M, screen = GLOW.screen) {
  const S = SCREEN, x0 = S.x - S.w / 2, x1 = S.x + S.w / 2, y0 = S.y - S.h / 2, y1 = S.y + S.h / 2;
  // the bezel as a frame around the screen hole, and a back
  b.box([x0 - 0.04, y0 - 0.08, 2.52], [x1 + 0.04, y0, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x0 - 0.04, y1, 2.52], [x1 + 0.04, y1 + 0.04, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x0 - 0.04, y0, 2.52], [x0, y1, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x1, y0, 2.52], [x1 + 0.04, y1, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x0, y0, 2.52], [x1, y1, 2.56], m.plastic, { tile: 0.35, skip: 1 << 4 });
  b.box([S.x - 0.3, y0 + 0.05, 2.45], [S.x + 0.3, y1 - 0.12, 2.52], m.plastic, { tile: 0.3 });
  b.box([S.x - 0.04, D, 2.4], [S.x + 0.04, y0 + 0.1, 2.46], m.plastic);
  b.box([S.x - 0.18, D, 2.28], [S.x + 0.18, D + 0.015, 2.52], m.plastic, { tile: 0.36 });
  // the screen itself: its own face, set just inside the bezel
  b.quad([[x0, y0, S.z], [x1, y0, S.z], [x1, y1, S.z], [x0, y1, S.z]], [0, 0, 1], screen, 1, 0);
  // keyboard: a low tray tucked under the monitor's lip, four rows of keys and a space bar
  const kz0 = 2.58, kz1 = 2.84, kx0 = 5.12, kx1 = 5.88;
  b.box([kx0, D, kz0], [kx1, D + 0.018, kz1], m.plasticLight, { tile: 0.38, skip: 1 << 3 });
  const kw = (kx1 - kx0 - 0.04) / 13;
  for (let r = 0; r < 4; r++) for (let k = 0; k < 13; k++) {
    const x = kx0 + 0.02 + k * kw, z = kz0 + 0.02 + r * 0.05;
    b.box([x + 0.004, D + 0.018, z + 0.004], [x + kw - 0.004, D + 0.03, z + 0.042], m.key, { skip: 1 << 3 });
  }
  b.box([kx0 + 0.02 + 3 * kw, D + 0.018, kz0 + 0.214], [kx0 + 0.02 + 10 * kw, D + 0.03, kz0 + 0.246], m.key, { skip: 1 << 3 });
  // mouse on its pad
  b.box([6.0, D, 2.64], [6.24, D + 0.004, 2.86], m.fabric, { tile: 0.24, skip: 1 << 3 });
  b.box([6.09, D + 0.004, 2.7], [6.15, D + 0.028, 2.81], m.plasticLight, { skip: 1 << 3 });
}

// The desk lamp (an anglepoise): base, two arms, a shade tipped toward the keyboard, the bulb under it.
export function buildLamp(b, on, m = M) {
  const base = [4.73, D, 2.33], elbow = [4.7, D + 0.42, 2.27], head = LAMP_HEAD;
  b.box([4.62, D, 2.24], [4.84, D + 0.03, 2.42], m.metal, { skip: 1 << 3 });
  b.beam([base[0], D + 0.03, base[2]], elbow, 0.022, m.metal);
  b.beam(elbow, head, 0.02, m.metal);
  b.box([elbow[0] - 0.03, elbow[1] - 0.025, elbow[2] - 0.025], [elbow[0] + 0.03, elbow[1] + 0.025, elbow[2] + 0.025], m.plastic);
  // the shade: a cone opening toward the keyboard, a cap on its back, the bulb inside its mouth
  const ax = LAMP_AXIS;
  b.frustum(head, ax, [0, 1, 0], 0.035, 0.085, 0.13, 12, m.metal);
  b.frustum(head, ax, [0, 1, 0], 0.033, 0.082, 0.128, 12, m.metal, { inside: true, edges: 0 });
  b.disc(head, [-ax[0], -ax[1], -ax[2]], [0, 1, 0], 0.035, 12, m.metal);
  const bc = [head[0] + ax[0] * 0.085, head[1] + ax[1] * 0.085, head[2] + ax[2] * 0.085];
  b.disc(bc, ax, [0, 1, 0], 0.03, 10, on ? GLOW.bulbOn : GLOW.bulbOff, { rim: false });
  return { bulb: bc };
}
const LAMP_HEAD = [4.93, D + 0.4, 2.62];
const LAMP_AXIS = normalize([0.35, -0.75, 0.55]);
export function lampBulb() { return [LAMP_HEAD[0] + LAMP_AXIS[0] * 0.11, LAMP_HEAD[1] + LAMP_AXIS[1] * 0.11, LAMP_HEAD[2] + LAMP_AXIS[2] * 0.11]; }

// The pencil cup: an eight-sided cup with four pencils leaning out of it.
export const CUP = { x: 6.25, z: 2.45, r: 0.045, h: 0.11 };
export function buildCup(b, m = M) {
  const { x, z, r, h } = CUP;
  b.ring([x, D, z], [0, 1, 0], [1, 0, 0], r, h, 8, m.plastic);
  b.disc([x, D + h - 0.006, z], [0, 1, 0], [1, 0, 0], r - 0.002, 8, m.ink, { rim: false });   // the dark inside, just under the rim
  const leans = [[0.12, 0.05, 0.19], [-0.15, 0.08, 0.17], [0.05, -0.16, 0.2], [-0.04, 0.13, 0.15]];
  leans.forEach(([ax, az, len], k) => {
    const bx = x + (k % 2 ? -0.015 : 0.016), bz = z + (k < 2 ? -0.01 : 0.014);
    const top = [bx + Math.sin(ax) * len, D + 0.01 + Math.cos(Math.hypot(ax, az)) * len, bz + Math.sin(az) * len];
    b.beam([bx, D + 0.01, bz], top, 0.008, k === 2 ? m.ink : m.pencil, { twist: k });
    const tip = [top[0] + Math.sin(ax) * 0.018, top[1] + 0.018, top[2] + Math.sin(az) * 0.018];
    b.beam(top, tip, 0.004, m.pencilTip);
  });
}
// The top of the cup's rim, where the flower grows from.
export const CUP_RIM = { x: CUP.x, y: D + CUP.h, z: CUP.z };

// The flower that grows out of the pencil cup (interruption 3), built around its own origin (the rim
// centre) so it can grow by scaling. Painted.
export function buildFlower(b, outdoors = false) {
  const pm = outdoors ? outdoor : painted;
  const stem = pm('#5b8f45'), leaf = pm('#6fa457'), petal = pm('#e4675a'), heart = pm('#f2c14e');
  const top = [0.012, 0.24, 0.02];
  b.beam([0, -0.06, 0], [top[0] * 0.5, top[1] * 0.55, top[2] * 0.4], 0.009, stem);
  b.beam([top[0] * 0.5, top[1] * 0.55, top[2] * 0.4], top, 0.008, stem);
  leafQuad(b, [0.004, 0.08, 0], [0.07, 0.12, 0.02], 0.022, leaf);
  leafQuad(b, [0.006, 0.13, 0.005], [-0.06, 0.17, -0.01], 0.018, leaf);
  // the bloom faces the chair (+z) and a little up: six round petals round a yellow heart
  const n = normalize([0, 0.5, 1]), R = frameFromY(n, 0);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, c = applyMat(R, [Math.cos(a) * 0.03, 0.002 + (k % 2) * 0.002, Math.sin(a) * 0.03], top);
    b.disc(c, n, [Math.cos(a), 0, Math.sin(a)], 0.024, 9, petal, { rim: false, twoSided: true, radius: j => 0.024 * (1 - 0.25 * Math.abs(Math.cos((j / 9) * Math.PI * 2))) });
  }
  const hc = applyMat(R, [0, 0.008, 0], top);
  b.disc(hc, n, [1, 0, 0], 0.017, 10, heart, { rim: false, twoSided: true });
  b.box([hc[0] - 0.01, hc[1] - 0.01, hc[2] - 0.01], [hc[0] + 0.01, hc[1] + 0.006, hc[2] + 0.01], heart, { rot: R, pivot: hc, edges: 0 });
}
const applyMat = (R, v, o) => [o[0] + R[0] * v[0] + R[1] * v[1] + R[2] * v[2], o[1] + R[3] * v[0] + R[4] * v[1] + R[5] * v[2], o[2] + R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];

// A leaf: a diamond from `base` to `tip`, `w` wide, folded a little along its midrib, both sides.
export function leafQuad(b, base, tip, w, m) {
  const d = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]], dy = cross(d, [0, 1, 0]);
  const side = normalize(Math.hypot(dy[0], dy[1], dy[2]) > 1e-6 ? dy : [1, 0, 0]);
  const mid = [base[0] + d[0] * 0.45, base[1] + d[1] * 0.45, base[2] + d[2] * 0.45];
  const up = normalize(cross(side, d));
  const l = [mid[0] + side[0] * w + up[0] * w * 0.3, mid[1] + side[1] * w + up[1] * w * 0.3, mid[2] + side[2] * w + up[2] * w * 0.3];
  const r = [mid[0] - side[0] * w + up[0] * w * 0.3, mid[1] - side[1] * w + up[1] * w * 0.3, mid[2] - side[2] * w + up[2] * w * 0.3];
  b.quad([base, l, tip, r], up, m, 1, 0);
  b.quad([base, r, tip, l], [-up[0], -up[1], -up[2]], m, 1, 0);
}

// The wall clock that never moves: a pale face with twelve ticks, a dark rim, hands at a minute to five.
export const CLOCK = { x: 6.55, y: 2.85, z: ROOM.z0, r: 0.19, time: { h: 4, m: 59, s: 37 } };
export function buildClock(b, m = M) {
  const { x, y, z, r } = CLOCK, f = z + 0.045;
  b.ring([x, y, z], [0, 0, 1], [1, 0, 0], r + 0.015, 0.045, 20, m.plastic, { edges: 12 });
  b.disc([x, y, f + 0.0005], [0, 0, 1], [1, 0, 0], r + 0.015, 20, m.plastic);
  b.disc([x, y, f + 0.002], [0, 0, 1], [1, 0, 0], r - 0.01, 20, m.clockFace);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, s = k % 3 ? 0.018 : 0.032, w = k % 3 ? 0.005 : 0.009, rr = r - 0.03 - s / 2;
    const cx = x + Math.sin(a) * rr, cy = y + Math.cos(a) * rr;
    b.box([cx - w / 2, cy - s / 2, f + 0.002], [cx + w / 2, cy + s / 2, f + 0.006], m.inkFill, { rot: rotZ(-a), pivot: [cx, cy, f + 0.004], edges: 0 });
  }
  const t = CLOCK.time, hand = (ang, len, w, dz, mm) => {
    const cx = x + Math.sin(ang) * len / 2 * 0.8, cy = y + Math.cos(ang) * len / 2 * 0.8;
    b.box([cx - w / 2, cy - len / 2, f + dz], [cx + w / 2, cy + len / 2, f + dz + 0.004], mm, { rot: rotZ(-ang), pivot: [cx, cy, f + dz], edges: 0 });
  };
  hand(((t.h + t.m / 60) / 12) * Math.PI * 2, r * 0.55, 0.014, 0.006, m.inkFill);
  hand((t.m / 60) * Math.PI * 2, r * 0.85, 0.009, 0.01, m.inkFill);
  hand((t.s / 60) * Math.PI * 2, r * 0.9, 0.003, 0.014, m.inkFill);
  b.box([x - 0.012, y - 0.012, f + 0.002], [x + 0.012, y + 0.012, f + 0.02], m.inkFill, { edges: 0 });
}

// A plain office door on the east wall, with two inset panels and a handle.
export function buildDoor(b, m = M) {
  const x = ROOM.x1, z0 = 4.55, z1 = 5.55, y1 = FLOOR_Y + 2.05;
  b.box([x - 0.04, FLOOR_Y, z0 - 0.06], [x, y1 + 0.06, z0], m.woodDark);
  b.box([x - 0.04, FLOOR_Y, z1], [x, y1 + 0.06, z1 + 0.06], m.woodDark);
  b.box([x - 0.04, y1, z0], [x, y1 + 0.06, z1], m.woodDark);
  b.box([x - 0.025, FLOOR_Y, z0], [x, y1, z1], m.door, { tile: 0.5 });
  b.box([x - 0.035, FLOOR_Y + 0.15, z0 + 0.14], [x - 0.025, FLOOR_Y + 0.85, z1 - 0.14], m.door);
  b.box([x - 0.035, FLOOR_Y + 1.05, z0 + 0.14], [x - 0.025, FLOOR_Y + 1.85, z1 - 0.14], m.door);
  b.box([x - 0.09, FLOOR_Y + 0.98, z0 + 0.08], [x - 0.025, FLOOR_Y + 1.01, z0 + 0.2], m.metal);
}

// A wall calendar on the west wall: a month of squares, the days so far crossed out.
export function buildCalendar(b, m = M) {
  const x = ROOM.x0, z0 = 3.0, z1 = 3.5, y0 = 2.05, y1 = 2.72, hy = 2.48;
  b.box([x, y0, z0], [x + 0.006, y1, z1], m.paper, { tile: 0.3 });
  b.box([x + 0.006, hy, z0 + 0.02], [x + 0.008, y1 - 0.03, z1 - 0.02], { color: '#d9d2c3', kind: 22 }, { tile: 0.5 });
  const cw = (z1 - z0 - 0.04) / 7, ch = (hy - y0 - 0.05) / 5;
  for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) {
    const zc = z1 - 0.02 - (c + 0.5) * cw, yc = hy - 0.02 - (r + 0.5) * ch, day = r * 7 + c;
    b.box([x + 0.006, yc - ch * 0.42, zc - cw * 0.42], [x + 0.009, yc + ch * 0.42, zc + cw * 0.42], m.paper, { edges: 15 });
    if (day < 26) {
      b.beam([x + 0.011, yc - ch * 0.3, zc - cw * 0.3], [x + 0.011, yc + ch * 0.3, zc + cw * 0.3], 0.003, m.inkFill, { edges: 0 });
      b.beam([x + 0.011, yc - ch * 0.3, zc + cw * 0.3], [x + 0.011, yc + ch * 0.3, zc - cw * 0.3], 0.003, m.inkFill, { edges: 0 });
    }
  }
  b.beam([x + 0.01, y1 + 0.02, (z0 + z1) / 2], [x + 0.01, y1 - 0.01, (z0 + z1) / 2], 0.006, m.metal);
}

// A dead strip light on the ceiling.
export function buildCeilingLight(b, m = M) {
  const y = ROOM.y1;
  b.box([4.9, y - 0.06, 4.25], [6.1, y, 4.65], m.metal, { tile: 0.4 });
  b.box([4.96, y - 0.07, 4.31], [6.04, y - 0.06, 4.59], m.plasticLight, { tile: 0.36 });
}

// A paper stack on the left of the desk, and a sill under the window.
export function buildPaper(b, m = M) {
  const R = rotY(0.1), pv = [4.74, D, 2.95];
  for (let k = 0; k < 3; k++) {
    const r = rotY(0.1 + (k - 1) * 0.05);
    b.box([4.6 + k * 0.004, D + k * 0.014, 2.8], [4.88 + k * 0.004, D + (k + 1) * 0.014, 3.1], m.paper, { rot: r, pivot: pv, skip: 1 << 3 });
  }
  return R;
}
export function buildSill(b, m = M) {
  b.box([WINDOW.x0 - 0.12, WINDOW.y0 - 0.04, WINDOW.z - 0.1], [WINDOW.x1 + 0.12, WINDOW.y0, WINDOW.z + 0.02], m.wood, { tile: 0.55 });
}

// The blinds behind the chair. glow 0..1 (interruption 2): the slats tip open and warm light shows between
// them; the slats themselves pick up a little of the gold.
export function buildBlinds(b, glow, m = M) {
  const { x0, x1, top, bottom, z } = BLINDS, n = 20, step = (top - 0.06 - bottom) / n;
  const tilt = (1.18 - 0.5 * glow), lit = glow > 0.02;
  const slat = lit ? { color: mixHex('#d8d4cc', GOLD, 0.7 * glow), kind: 0, emit: 0.6 * glow, sky: 1 } : M.plasticLight;
  for (let k = 0; k < n; k++) {
    const y = top - 0.07 - k * step, c = [(x0 + x1) / 2, y, z];
    b.box([x0, y - 0.0035, z - 0.028], [x1, y + 0.0035, z + 0.028], slat, { rot: rotX(tilt), pivot: c, tile: 0.4 });
  }
  b.box([x0 - 0.03, top - 0.06, z - 0.05], [x1 + 0.03, top + 0.02, z + 0.04], m.plasticLight, { tile: 0.45 });
  b.box([x0 - 0.01, bottom - 0.03, z - 0.02], [x1 + 0.01, bottom - 0.012, z + 0.02], m.plasticLight, { tile: 0.45 });
  for (const lx of [x0 + 0.5, x1 - 0.5]) b.box([lx - 0.003, bottom - 0.02, z + 0.026], [lx + 0.003, top - 0.06, z + 0.031], m.ink, { edges: 0 });
  b.beam([x1 - 0.2, top - 0.06, z + 0.045], [x1 - 0.2, bottom + 0.25, z + 0.045], 0.008, m.plasticLight);
}

// What is behind the blinds: a sheet outside the window, dark until it glows gold (strongly, sky 0).
export function buildBackdrop(b, glow) {
  const z = WINDOW.z + 1.03, m = glow > 0.01 ? { color: mixHex('#55524c', GOLD, Math.min(1, glow * 1.4)), kind: 0, emit: glow, sky: 0 } : M.plastic;
  b.quad([[WINDOW.x1 + 0.3, WINDOW.y0 - 0.3, z], [WINDOW.x0 - 0.3, WINDOW.y0 - 0.3, z], [WINDOW.x0 - 0.3, WINDOW.y1 + 0.3, z], [WINDOW.x1 + 0.3, WINDOW.y1 + 0.3, z]], [0, 0, -1], m, 1, 0);
}

// Paint drips from under the screen onto the keyboard (interruption 4). v 0..1: the streaks run down the
// monitor's lip, hang, reach the keys and spread there. Painted, in the island's colours.
export const DRIPS = [
  { dx: -0.36, d: 0.0, w: 0.016, col: 0 }, { dx: -0.19, d: 0.18, w: 0.012, col: 1 }, { dx: -0.04, d: 0.06, w: 0.02, col: 2 },
  { dx: 0.11, d: 0.27, w: 0.013, col: 3 }, { dx: 0.24, d: 0.12, w: 0.017, col: 4 }, { dx: 0.4, d: 0.34, w: 0.012, col: 5 },
];
export function buildDrips(b, v, outdoors = false) {
  if (!(v > 0)) return;
  const S = SCREEN, y0 = S.y - S.h / 2, lip = y0 - 0.08, zf = BEZEL_Z + 0.003, key = D + 0.031, up = [0, 1, 0], fwd = [0, 0, 1];
  for (const d of DRIPS) {
    const p = Math.min(1, Math.max(0, (v - d.d) / 0.62));
    if (p <= 0) continue;
    const m = (outdoors ? outdoor : painted)(PAINT[d.col]), x = S.x + d.dx, w = d.w;
    // where it left the screen: a little pool along the bottom edge
    b.disc([x, y0 + 0.002, zf], fwd, [1, 0, 0], w * 0.9, 10, m, { rim: false, radius: k => w * (0.75 + 0.35 * Math.abs(Math.sin(k * 1.7 + d.dx * 20))) });
    // the run down the lip, ending in a round head
    const run = Math.min(1, p / 0.45), yEnd = y0 - run * (y0 - lip - 0.004);
    b.box([x - w * 0.32, yEnd, zf - 0.002], [x + w * 0.32, y0, zf], m, { edges: 0 });
    b.disc([x, yEnd, zf + 0.001], fwd, [1, 0, 0], w * 0.55, 10, m, { rim: false });
    if (p <= 0.45) continue;
    // a thread of paint from the lip down to the keys
    const fall = Math.min(1, (p - 0.45) / 0.2), yb = lip - fall * (lip - key);
    b.box([x - w * 0.14, yb, zf - 0.004], [x + w * 0.14, lip, zf - 0.0015], m, { edges: 0 });
    if (p <= 0.6) continue;
    // and the puddle spreading over the keys, ragged at the edge
    const sp = Math.min(1, (p - 0.6) / 0.4), r = 0.01 + sp * (0.022 + w * 1.4);
    b.disc([x, key + 0.0015, zf + r * 0.45], up, [1, 0, 0], r, 14, m, { rim: false, radius: k => r * (0.72 + 0.34 * Math.abs(Math.sin(k * 2.3 + d.dx * 31)) + 0.12 * Math.sin(k * 5.1)) });
    if (sp > 0.5) b.disc([x + w * 0.9, key + 0.002, zf + r * 1.3], up, [1, 0, 0], r * 0.35, 9, m, { rim: false });
  }
}

// Leaves drifting in front of the blinds and lying where they landed. leaves: [{x, y, z, yaw, tilt, roll,
// size, col}] (officeWorld.js moves them).
export const LEAF_COLOURS = ['#7fb36a', '#a3c45a', '#e3b24a', '#d98a3a', '#9cc46c'];
export function buildLeaves(b, leaves) {
  for (const l of leaves) {
    const m = painted(LEAF_COLOURS[l.col % LEAF_COLOURS.length]), R = mul3(rotY(l.yaw), mul3(rotX(l.tilt), rotZ(l.roll)));
    const at = v => applyMat(R, v, [l.x, l.y, l.z]), s = l.size;
    leafQuad(b, at([0, 0, -s]), at([0, 0, s]), s * 0.45, m);
    b.beam(at([0, 0, -s]), at([0, 0, -s * 1.35]), 0.006, m);
  }
}

// ---------------------------------------------------------------- the shell, cut into paper panels
// The mesher meshes the whole office world; splitShell keeps only faces that face into the room (or into
// the window hole) and sorts them by the wall they belong to. Returns { [panel]: [quad indices] }.
export const PANEL_KEYS = ['ceiling', 'front', 'east', 'west', 'back', 'floor'];
export function splitShell(m) {
  const out = { ceiling: [], front: [], east: [], west: [], back: [], floor: [] };
  if (!m) return out;
  const q = m.vertexCount / 4;
  for (let k = 0; k < q; k++) {
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < 4; j++) { cx += m.position[(k * 4 + j) * 3]; cy += m.position[(k * 4 + j) * 3 + 1]; cz += m.position[(k * 4 + j) * 3 + 2]; }
    cx /= 4; cy /= 4; cz /= 4;
    const nx = Math.round(m.normal[k * 16] / 127), ny = Math.round(m.normal[k * 16 + 1] / 127), nz = Math.round(m.normal[k * 16 + 2] / 127);
    const fx = Math.floor(cx + nx * 0.5), fy = Math.floor(cy + ny * 0.5), fz = Math.floor(cz + nz * 0.5);
    if (inWindow(fx, fy, fz)) { out.back.push(k); continue; }
    if (!inInterior(fx, fy, fz)) continue;
    const key = ny > 0 ? 'floor' : ny < 0 ? 'ceiling' : nx > 0 ? 'west' : nx < 0 ? 'east' : nz > 0 ? 'front' : 'back';
    out[key].push(k);
  }
  return out;
}

// A subset of quads of a mesh (indices from splitShell), as a new mesh in the same layout.
export function pickQuads(m, quads) {
  const n = quads.length, nv = n * 4;
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: new Uint16Array(n * 6), vertexCount: nv, indexCount: n * 6 };
  quads.forEach((k, i) => {
    r.position.set(m.position.subarray(k * 12, k * 12 + 12), i * 12);
    for (const a of ['normal', 'color', 'accent', 'face', 'light']) r[a].set(m[a].subarray(k * 16, k * 16 + 16), i * 16);
    // the mesher's own triangle split for this quad, rebased
    for (let j = 0; j < 6; j++) r.index[i * 6 + j] = m.index[k * 6 + j] - k * 4 + i * 4;
  });
  return r;
}

// Every quad of a mesh split into n x n smaller ones: positions and light interpolated, each piece its own
// face (0..1 uv, so ink lines, hatching and patterns come at 1 / n the size), ink only on the outer border.
export function subdivide(m, n = 2) {
  if (!m || n <= 1) return m;
  const q = m.vertexCount / 4, nq = q * n * n, nv = nq * 4;
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: nv > 65535 ? new Uint32Array(nq * 6) : new Uint16Array(nq * 6), vertexCount: nv, indexCount: nq * 6 };
  const CU = [0, 1, 1, 0], CV = [0, 0, 1, 1];
  let o = 0;
  for (let k = 0; k < q; k++) {
    const v0 = k * 4, edges = m.face[v0 * 4 + 3], kind = m.face[v0 * 4 + 2];
    // bilinear over the quad's corners in (u, v) order (-1,-1), (1,-1), (1,1), (-1,1)
    const lerp4 = (arr, stride, c, a, bb) => {
      const w = [(1 - a) * (1 - bb), a * (1 - bb), a * bb, (1 - a) * bb];
      return w[0] * arr[(v0) * stride + c] + w[1] * arr[(v0 + 1) * stride + c] + w[2] * arr[(v0 + 2) * stride + c] + w[3] * arr[(v0 + 3) * stride + c];
    };
    const flip = m.index[k * 6] === v0 + 1;   // the mesher's diagonal choice, kept
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const e = ((i === 0 ? 1 : 0) | (i === n - 1 ? 2 : 0) | (j === 0 ? 4 : 0) | (j === n - 1 ? 8 : 0)) & edges;
      for (let c = 0; c < 4; c++) {
        const a = (i + CU[c]) / n, bb = (j + CV[c]) / n, vi = o + c;
        for (let t = 0; t < 3; t++) r.position[vi * 3 + t] = lerp4(m.position, 3, t, a, bb);
        for (let t = 0; t < 4; t++) {
          r.normal[vi * 4 + t] = m.normal[v0 * 4 + t];
          r.color[vi * 4 + t] = Math.round(lerp4(m.color, 4, t, a, bb));
          r.accent[vi * 4 + t] = m.accent[v0 * 4 + t];
          r.light[vi * 4 + t] = Math.round(lerp4(m.light, 4, t, a, bb));
        }
        r.face[vi * 4] = CU[c] * 255; r.face[vi * 4 + 1] = CV[c] * 255; r.face[vi * 4 + 2] = kind; r.face[vi * 4 + 3] = e;
      }
      const ii = (o / 4) * 6, I = r.index;
      if (flip) { I[ii] = o + 1; I[ii + 1] = o + 2; I[ii + 2] = o + 3; I[ii + 3] = o + 1; I[ii + 4] = o + 3; I[ii + 5] = o; }
      else { I[ii] = o; I[ii + 1] = o + 1; I[ii + 2] = o + 2; I[ii + 3] = o; I[ii + 4] = o + 2; I[ii + 5] = o + 3; }
      o += 4;
    }
  }
  return r;
}

// Every quad split into k x k for bending only: uv, ink bits and pattern carry across, so the drawing is
// unchanged (lines still fall on the parent's border) while a peeling sheet curls smoothly.
export function tessellate(m, k = 4) {
  if (!m || k <= 1) return m;
  const q = m.vertexCount / 4, nq = q * k * k, nv = nq * 4;
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: nv > 65535 ? new Uint32Array(nq * 6) : new Uint16Array(nq * 6), vertexCount: nv, indexCount: nq * 6 };
  const CU = [0, 1, 1, 0], CV = [0, 0, 1, 1];
  let o = 0;
  for (let p = 0; p < q; p++) {
    const v0 = p * 4, flip = m.index[p * 6] === v0 + 1;
    const lerp4 = (arr, stride, c, a, b) => (1 - a) * (1 - b) * arr[v0 * stride + c] + a * (1 - b) * arr[(v0 + 1) * stride + c] + a * b * arr[(v0 + 2) * stride + c] + (1 - a) * b * arr[(v0 + 3) * stride + c];
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      for (let c = 0; c < 4; c++) {
        const a = (i + CU[c]) / k, b = (j + CV[c]) / k, vi = o + c;
        for (let t = 0; t < 3; t++) r.position[vi * 3 + t] = lerp4(m.position, 3, t, a, b);
        for (let t = 0; t < 4; t++) {
          r.normal[vi * 4 + t] = m.normal[v0 * 4 + t];
          r.color[vi * 4 + t] = Math.round(lerp4(m.color, 4, t, a, b));
          r.accent[vi * 4 + t] = m.accent[v0 * 4 + t];
          r.light[vi * 4 + t] = Math.round(lerp4(m.light, 4, t, a, b));
        }
        r.face[vi * 4] = Math.round(lerp4(m.face, 4, 0, a, b)); r.face[vi * 4 + 1] = Math.round(lerp4(m.face, 4, 1, a, b));
        r.face[vi * 4 + 2] = m.face[v0 * 4 + 2]; r.face[vi * 4 + 3] = m.face[v0 * 4 + 3];
      }
      const ii = (o / 4) * 6, I = r.index;
      if (flip) { I[ii] = o + 1; I[ii + 1] = o + 2; I[ii + 2] = o + 3; I[ii + 3] = o + 1; I[ii + 4] = o + 3; I[ii + 5] = o; }
      else { I[ii] = o; I[ii + 1] = o + 1; I[ii + 2] = o + 2; I[ii + 3] = o; I[ii + 4] = o + 2; I[ii + 5] = o + 3; }
      o += 4;
    }
  }
  return r;
}

// Several meshes in the same layout as one.
export function concatMeshes(list) {
  const ms = list.filter(Boolean);
  const nv = ms.reduce((s, m) => s + m.vertexCount, 0), ni = ms.reduce((s, m) => s + m.indexCount, 0);
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), vertexCount: nv, indexCount: ni };
  let v = 0, i = 0;
  for (const m of ms) {
    r.position.set(m.position, v * 3);
    for (const a of ['normal', 'color', 'accent', 'face', 'light']) r[a].set(m[a], v * 4);
    for (let k = 0; k < m.indexCount; k++) r.index[i + k] = m.index[k] + v;
    v += m.vertexCount; i += m.indexCount;
  }
  return r;
}

// ---------------------------------------------------------------- the peel
// Each wall and the ceiling is a sheet with a frame: O on its hinge edge (where the roll ends), U across,
// H from the hinge toward the edge that lets go first, N into the room. Panels peel in turn over the peel's
// 0..1 (span), the floor last. stop: how far above the hinge the roll stops (the front wall stops above
// the desk and the rest of it sinks away behind it); rmax: the largest the scroll gets.
const { x0: RX0, x1: RX1, y0: RY0, y1: RY1, z0: RZ0, z1: RZ1 } = ROOM;
export const PANELS = {
  ceiling: { O: [RX0, RY1, RZ0], U: [1, 0, 0], H: [0, 0, 1], N: [0, -1, 0], W: RX1 - RX0, L: RZ1 - RZ0, span: [0.0, 0.42], stop: 0, rmax: 0.3 },
  front: { O: [RX0, RY0, RZ0], U: [1, 0, 0], H: [0, 1, 0], N: [0, 0, 1], W: RX1 - RX0, L: RY1 - RY0, span: [0.1, 0.55], stop: 0.92, rmax: 0.13 },
  east: { O: [RX1, RY0, RZ0], U: [0, 0, 1], H: [0, 1, 0], N: [-1, 0, 0], W: RZ1 - RZ0, L: RY1 - RY0, span: [0.2, 0.65], stop: 0, rmax: 0.28 },
  west: { O: [RX0, RY0, RZ1], U: [0, 0, -1], H: [0, 1, 0], N: [1, 0, 0], W: RZ1 - RZ0, L: RY1 - RY0, span: [0.24, 0.7], stop: 0, rmax: 0.28 },
  back: { O: [RX1, RY0, RZ1], U: [-1, 0, 0], H: [0, 1, 0], N: [0, 0, -1], W: RX1 - RX0, L: RY1 - RY0, span: [0.3, 0.78], stop: 0, rmax: 0.28 },
  floor: { span: [0.5, 1.0] },
};
export const panelTime = (key, t) => { const [a, b] = PANELS[key].span; return Math.min(1, Math.max(0, (t - a) / (b - a))); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ROLL_END = 0.8, SLANT = 0.45;

// Where a point of a sheet goes when its panel is `tau` (0..1) through its peel. p: [x, y, z] (office
// coordinates), n: its normal (or null). Writes outP / outN. The sheet lets go along a slanted front that
// sweeps from the far edge toward the hinge; the part behind the front curls into the room, drawing on the
// inside, so what you see of the scroll is the blank back of the paper; the scroll tightens as it grows,
// and at the end it shrinks to nothing as it lifts away through where the wall was. inset moves the whole
// sheet that far into the room (the island's ground and hills stand right behind the walls).
// Returns false once it has vanished.
export function peelVertex(F, tau, p, n, outP, outN, inset = 0) {
  const rx = p[0] - F.O[0], ry = p[1] - F.O[1], rz = p[2] - F.O[2];
  const u = rx * F.U[0] + ry * F.U[1] + rz * F.U[2], h = rx * F.H[0] + ry * F.H[1] + rz * F.H[2];
  const o = rx * F.N[0] + ry * F.N[1] + rz * F.N[2] + inset;
  const stop = F.stop || 0, span = F.L - stop, S = span * SLANT, tr = Math.min(1, tau / ROLL_END);
  const front = stop + Math.max(0, (1 - smooth(0, 1, tr)) * (span + S) - S * Math.min(1, Math.max(0, u / F.W)));
  const R = Math.min(F.rmax || 0.3, 0.1 + 0.09 * Math.sqrt(Math.max(0, F.L - front)));
  const v = smooth(ROLL_END, 1, tau);
  let hh = h, nn = o, sinT = 0, cosT = 1;
  if (h > front) {
    // an Archimedean scroll round (front, R): the radius shrinks a little each turn so the layers never touch
    const d = h - front;
    let th = d / R;
    const r0 = R * Math.max(0.35, 1 - 0.11 * th / (Math.PI * 2));
    th = d / ((R + r0) / 2);
    const r = R * Math.max(0.35, 1 - 0.11 * th / (Math.PI * 2));
    const ro = Math.max(0.12 * r, r - o);   // things on the wall ride inside the scroll
    sinT = Math.sin(th); cosT = Math.cos(th);
    hh = front + ro * sinT;
    nn = R - ro * cosT;
    if (v > 0) {   // the end: the scroll shrinks into its axis and lifts away through the wall
      hh = front + (hh - front) * (1 - v) + 0.45 * v;
      nn = R + (nn - R) * (1 - v) - 0.9 * v;
    }
  } else if (v > 0) {
    hh = h - v * (stop + 0.4);   // what is left below a stop sinks away behind the desk
  }
  outP[0] = F.O[0] + F.U[0] * u + F.H[0] * hh + F.N[0] * nn;
  outP[1] = F.O[1] + F.U[1] * u + F.H[1] * hh + F.N[1] * nn;
  outP[2] = F.O[2] + F.U[2] * u + F.H[2] * hh + F.N[2] * nn;
  if (n && outN) {
    const nu = n[0] * F.U[0] + n[1] * F.U[1] + n[2] * F.U[2], nh = n[0] * F.H[0] + n[1] * F.H[1] + n[2] * F.H[2], nN = n[0] * F.N[0] + n[1] * F.N[1] + n[2] * F.N[2];
    const h2 = nh * cosT - nN * sinT, n2 = nh * sinT + nN * cosT;
    outN[0] = F.U[0] * nu + F.H[0] * h2 + F.N[0] * n2;
    outN[1] = F.U[1] * nu + F.H[1] * h2 + F.N[1] * n2;
    outN[2] = F.U[2] * nu + F.H[2] * h2 + F.N[2] * n2;
  }
  return tau < 1;
}

// The floor sinks under the meadow from the walls inward, with a ragged edge. Returns how far a point at
// x, z has sunk (0..1) when the floor is `tau` through its turn.
export function floorThreshold(x, z) {
  const dx = (x - SEAT.x) / 3.6, dz = (z - 3.0) / 2.9, d = Math.min(1, Math.hypot(dx, dz));
  const jitter = hash2(Math.round(x * 2), Math.round(z * 2)) - 0.5;
  return Math.min(0.95, Math.max(0.02, 0.95 - d * 0.85 + jitter * 0.18));
}
export const floorSink = (x, z, tau) => smooth(floorThreshold(x, z) - 0.07, floorThreshold(x, z) + 0.07, tau);
function hash2(x, z) { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------------------------------------------------------------- the five interruptions
// The resting look of the room after each stage (docs/STORY.md). Cumulative: the office loses one more
// piece of its grey each time.
export const STAGES = [
  { glow: 0, flower: false, lamp: true, drips: 0, peel: 0 },     // 0 the grey office
  { glow: 0, flower: false, lamp: true, drips: 0, peel: 0 },     // 1 the first colour (on the screen only)
  { glow: 1, flower: false, lamp: true, drips: 0, peel: 0 },     // 2 light at the blinds
  { glow: 1, flower: true, lamp: true, drips: 0, peel: 0 },      // 3 the flower in the pencil cup
  { glow: 1, flower: true, lamp: false, drips: 1, peel: 0 },     // 4 night: the lamp goes out, paint drips
  // 5 the window will not close: the room as stage 4 left it. Its own change, the walls peeling away, is
  // props.peel (the story times it with the camera); a peel that reaches 1 leaves the desk in the meadow.
  { glow: 1, flower: true, lamp: false, drips: 1, peel: 0 },
];
// How each stage plays when it follows the one before (seconds): [prop, to, delay, duration].
export const STAGE_MOVES = [
  [],
  [],
  [['glow', 1, 0, 2.6]],
  [['flower', 1, 0, 1.6]],
  [['lamp', 0, 0, 1.5], ['drips', 1, 1.4, 6]],
  [],
];

// ---------------------------------------------------------------- placement in the island
// The office stands where its desk is the meadow desk's cell (places.meadowDesk: the cell the desk stands
// in, grass at y - 1, forward = (-sin yaw, 0, -cos yaw) looks over the desk at the lake); the chair is in
// the cell behind it. The yaw snaps to a quarter turn and the desk's cell centre is a column centre, so the
// room's blocks line up with the island's grid (patterns hash per block).
// island = R(yaw) * (local - DESK_CELL) + spot centre, with R the three.js rotation about y.
export function placement(spot) {
  const s = spot && Number.isFinite(spot.x) ? spot : { x: 0, y: FLOOR_Y, z: 0, yaw: 0 };
  const q = ((Math.round((s.yaw || 0) / (Math.PI / 2)) % 4) + 4) % 4, yaw = q * (Math.PI / 2);
  const c = Math.round(Math.cos(yaw)), sn = Math.round(Math.sin(yaw));
  const wx = Math.floor(s.x) + 0.5, wz = Math.floor(s.z) + 0.5, wy = Math.floor(s.y);
  // translation t so that R * DESK_CELL + t = (wx, wz)
  const tx = wx - (c * DESK_CELL.x + sn * DESK_CELL.z), tz = wz - (-sn * DESK_CELL.x + c * DESK_CELL.z), ty = wy - FLOOR_Y;
  const toWorld = (p, out = {}) => { const x = p.x, z = p.z; out.x = c * x + sn * z + tx; out.y = p.y + ty; out.z = -sn * x + c * z + tz; return out; };
  const toLocal = (p, out = {}) => { const x = p.x - tx, z = p.z - tz; out.x = c * x - sn * z; out.y = p.y - ty; out.z = sn * x + c * z; return out; };
  const dirToWorld = (d, out = {}) => { out.x = c * d.x + sn * d.z; out.y = d.y; out.z = -sn * d.x + c * d.z; return out; };
  return { yaw, quarter: q, position: { x: tx, y: ty, z: tz }, toWorld, toLocal, dirToWorld, cell: { x: Math.floor(s.x), y: wy, z: Math.floor(s.z) } };
}

// The furniture's boxes (office coordinates) for clicks and anything else that needs them after the ending.
export const FURNITURE_BOXES = [
  { part: 'computer', min: [SCREEN.x - SCREEN.w / 2 - 0.04, DESK_TOP, 2.28], max: [SCREEN.x + SCREEN.w / 2 + 0.04, SCREEN.y + SCREEN.h / 2 + 0.04, 2.86] },
  { part: 'desk', min: [4.4, FLOOR_Y, 2.02], max: [6.6, DESK_TOP, 3.15] },
  { part: 'chair', min: [5.2, FLOOR_Y, 3.36], max: [5.8, FLOOR_Y + 1.0, 3.98] },
];

// ---------------------------------------------------------------- colour helpers
export function mixHex(a, b, t) {
  const A = hexRGB(a), B = hexRGB(b), c = A.map((v, i) => Math.round(v + (B[i] - v) * Math.min(1, Math.max(0, t))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
