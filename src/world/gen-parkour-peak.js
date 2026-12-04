// The snowy peak, a parkour level (src/parkour/levels.js): gen-parkour-levels.js calls build(ctx, phase) for
// ?mode=parkour&level=peak. The course is laid with the course kit (parkour-kit.js), as every level's is.
//
// A steep grey mountain with a snow cap, rising out of a pine wood on an island in the sea. The climb winds up
// its south face and along its crest to a stone cairn on the summit, 44 blocks up. Hard: mostly one block
// landings, long sprint jumps, exposed heights. Seven sections, then the summit:
//   1 wood      tree stumps and fallen logs between the pines, north to the mountain's foot
//   2 boulders  rounded boulder tops up the foothill, west under the cliff
//   3 ledges    one block wide ledges along the foot of a sheer cliff, west, then up the buttress at its end
//   4 crevasse  back east along a deep crack behind the cliff's top, on snow bridges and ledges, two sprints
//   5 chimney   up a cleft through the east tower, zig-zagging between ledges on its two walls
//   6 ridge     west along the knife-edge crest, one block wide, broken by two sprint jumps
//   7 cairn     snowy steps round the summit block, up to the cairn and the golden trophy
// Every stone you stand on past the boulders is snow on grey rock, so the way on shows from every pad.
// The course is fixed: every stone comes from the numbers below, never from the seed, and so does the
// mountain (its lumps come from noise with a fixed seed, so the rock round every jump is the same in every
// world). The seed (config.parkour.seed) only scatters the pines and the rocks of the wood, which keep off
// the course (and the course is cleared round every stone and along every jump anyway).
//
// The mountain is a height map: the crest, the summit block, the east tower, the bench the crack runs along
// and the cliff under it, lumpy, then stepped two blocks at a time, so no slope of it can be walked up (the
// climb is the only way up). Round the course it is carved: under every stone the rock stops two below its
// top, beside one it is never a single step from it (no ledge of rock to walk along instead of jumping), and
// wherever a jump runs into the face a worn trail is cut. A wall the trail only grazes stands whole: the kit
// clears the sky round the course and the wall is put back after.
import { createCourseKit, islandTerrain } from './parkour-kit.js';
import { makeNoise, hash2 } from './noise.js';

export const SEA = 20;
export const SECTIONS = [
  { n: 1, key: 'wood', name: 'The pine wood' },
  { n: 2, key: 'boulders', name: 'The boulders' },
  { n: 3, key: 'ledges', name: 'The ledges' },
  { n: 4, key: 'crevasse', name: 'The crevasse' },
  { n: 5, key: 'chimney', name: 'The chimney' },
  { n: 6, key: 'ridge', name: 'The ridge' },
  { n: 7, key: 'cairn', name: 'The summit cairn' },
];

const G = 21;               // the grass layer: feet stand at 22 (the course's ground)
const ISLAND_R = 46;
const SNOW = 41;            // rock tops at or above this are snow (the line wanders three blocks either way)
const SHAPE_SEED = 0x9eac;  // the mountain's lumps: a fixed seed, so the land is the same in every world
const R = 54;               // the mountain's height map covers local -R..R

// ---------------------------------------------------------------- the course
// Every stone, in local coordinates round the middle of the world (x east, z south). A stone is
// [x0, z0, x1, z1, top, kind, move]; each section starts with its pad { pad: [x0, z0, x1, z1, top], post }.
// kind says what it is made of and what holds it up:
//   stump   a pine log column from the ground          log     a pine log beam on a stump at each end
//   boulder a lump of rock on the foothill              ledge   snow on a stone block out of a wall
//   bridge  a snow beam across the crack                snow    a snowy step on a column of rock
//   ridge   snow on the knife-edge crest
// A pad's lantern post stands beside it, out of the way of the jumps on and off it.
const COURSE = [
  { n: 1, pad: [-12, 30, -11, 31, 22], post: [-13, 31], move: 'start', stones: [
    [-9, 30, -9, 30, 23, 'stump'],
    [-7, 31, -7, 31, 24, 'stump'],
    [-5, 31, -5, 31, 23, 'stump'],
    [-3, 30, -3, 30, 24, 'stump'],
    [-1, 31, -1, 31, 23, 'stump'],
    [1, 30, 1, 30, 24, 'stump'],
    [3, 29, 5, 29, 23, 'log'],
    [9, 29, 11, 29, 23, 'log', 'sprint'],
    [13, 28, 13, 28, 24, 'stump'],
    [15, 26, 15, 26, 25, 'stump'],
    [13, 24, 13, 24, 24, 'stump'],
    [11, 22, 11, 22, 24, 'stump'],
    [12, 18, 12, 20, 25, 'log'],
  ] },
  { n: 2, pad: [12, 15, 13, 16, 26], post: [14, 14], stones: [
    [10, 14, 10, 14, 27, 'boulder'],
    [7, 13, 8, 14, 27, 'boulder'],
    [5, 15, 5, 15, 28, 'boulder'],
    [3, 13, 3, 13, 28, 'boulder'],
    [5, 11, 5, 11, 29, 'boulder'],
    [3, 9, 3, 9, 30, 'boulder'],
    [1, 11, 1, 11, 30, 'boulder'],
    [-1, 13, -1, 13, 31, 'boulder'],
  ] },
  { n: 3, pad: [-2, 10, -1, 11, 32], post: [0, 10], stones: [
    [-4, 9, -4, 9, 33, 'ledge'],
    [-8, 9, -6, 9, 33, 'ledge'],
    [-10, 9, -10, 9, 34, 'ledge'],
    [-12, 9, -12, 9, 34, 'ledge'],
    [-14, 9, -14, 9, 35, 'ledge'],
    [-18, 9, -16, 9, 35, 'ledge'],
    [-23, 9, -22, 9, 35, 'snow', 'sprint'],
    [-22, 7, -22, 7, 36, 'snow'],
    [-20, 5, -20, 5, 36, 'snow'],
    [-22, 3, -22, 3, 37, 'snow'],
    [-20, 1, -20, 1, 38, 'snow'],
  ] },
  { n: 4, pad: [-18, 1, -17, 2, 39], post: [-18, 3], stones: [
    [-15, 1, -15, 3, 40, 'bridge'],
    [-13, 1, -11, 1, 40, 'ledge'],
    [-7, 1, -5, 1, 40, 'ledge', 'sprint'],
    [-3, 1, -3, 1, 41, 'ledge'],
    [-1, 3, -1, 3, 41, 'ledge'],
    [1, 1, 1, 3, 42, 'bridge'],
    [3, 3, 5, 3, 43, 'ledge'],
    [9, 3, 11, 3, 43, 'ledge', 'sprint'],
    [13, 4, 13, 4, 44, 'snow'],
  ] },
  { n: 5, pad: [15, 2, 16, 3, 45], post: [16, 4], stones: [
    [15, 0, 15, 0, 46, 'ledge'],
    [17, -1, 17, -1, 47, 'ledge'],
    [15, -2, 15, -2, 48, 'ledge'],
    [17, -3, 17, -3, 49, 'ledge'],
    [15, -4, 15, -4, 50, 'ledge'],
    [17, -5, 17, -5, 51, 'ledge'],
    [15, -6, 15, -6, 52, 'ledge'],
    [17, -7, 17, -7, 53, 'ledge'],
    [15, -8, 15, -8, 54, 'ledge'],
    [17, -9, 17, -9, 55, 'ledge'],
    [15, -10, 15, -10, 56, 'ledge'],
  ] },
  { n: 6, pad: [15, -14, 18, -12, 57], post: [19, -12], stones: [
    [9, -13, 11, -13, 57, 'ridge', 'sprint'],
    [7, -13, 7, -13, 58, 'ridge'],
    [3, -13, 5, -13, 58, 'ridge'],
    [-3, -13, -1, -13, 58, 'ridge', 'sprint'],
    [-5, -13, -5, -13, 59, 'ridge'],
  ] },
  { n: 7, pad: [-8, -14, -7, -13, 60], post: [-6, -15], stones: [
    [-10, -16, -10, -16, 61, 'snow'],
    [-14, -18, -12, -18, 61, 'snow'],
    [-20, -18, -18, -18, 61, 'snow', 'sprint'],
    [-21, -16, -21, -16, 62, 'snow'],
    [-22, -14, -22, -14, 63, 'snow'],
    [-21, -12, -21, -12, 63, 'snow'],
    [-22, -10, -22, -10, 64, 'snow'],
    [-20, -8, -20, -8, 64, 'snow'],
    [-18, -9, -18, -9, 65, 'snow'],
  ] },
];
// The summit: a small flat top of snow (TOP) on the peak, the trophy in it, the cairn on its far edge. The
// summit stone (the last of the path) is the strip of it you come up onto, in front of the trophy.
const TOP = { x0: -18, z0: -15, x1: -13, z1: -11 };
const SUMMIT = { x0: -17, z0: -11, x1: -16, z1: -11, top: 66 };
const TROPHY = { x: -15, z: -13 };
const CAIRN = { x: -18, z: -13 };
// The crack the crevasse crosses: open over z 1..3 from x -16 to 12, its floor far below the path.
const CRACK = { x0: -16, x1: 12, z0: 1, z1: 3, floor: 32 };
// The chimney: a cleft three wide (x 15..17) through the east tower, its floor level with its pad.
const CHIMNEY = { x0: 15, x1: 17, z0: -11, z1: 4, floor: 44 };

// The course as a flat list of stones (local), in order: the section each belongs to, the summit last.
function courseStones() {
  const out = [];
  for (const sec of COURSE) {
    const [x0, z0, x1, z1, top] = sec.pad;
    out.push({ n: sec.n, x0, z0, x1, z1, top, kind: 'pad', move: sec.move || 'jump', post: sec.post });
    for (const [a0, b0, a1, b1, t, kind, move = 'jump'] of sec.stones) out.push({ n: sec.n, x0: a0, z0: b0, x1: a1, z1: b1, top: t, kind, move });
  }
  out.push({ n: 8, ...SUMMIT, kind: 'summit', move: 'jump' });
  return out;
}

export function build(ctx, phase) {
  let course = null;
  const land = { stones: courseStones() };
  phase('island', c => islandTerrain(c, { floor: G, sea: SEA, r: ISLAND_R, salt: 304 }));
  phase('mountain', c => shapeMountain(c, land));
  phase('wood', c => plantWood(c, land));
  phase('course', c => { course = layCourse(c, land); });
  const s = course.checkpoints[0];
  return { spawn: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: -0.12 }, course };
}

// ---------------------------------------------------------------- the mountain
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const even = h => 2 * Math.floor(h / 2);       // the land is stepped two blocks at a time, carved or not
const lerp = (a, b, t) => a + (b - a) * t;
const middle = s => ({ x: (s.x0 + s.x1 + 1) / 2, z: (s.z0 + s.z1 + 1) / 2 });
const cellsOf = s => { const out = []; for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) out.push([x, z]); return out; };

// The crest's top block along x (two under the ridge's stones), and the bench's: the shelf the crack runs
// along, four over the crevasse's path, falling away past the crack's west end.
const CREST = [[-26, 44], [-20, 56], [-12, 60], [-8, 58], [-4, 57], [0, 56], [6, 56], [12, 55], [20, 54], [26, 44], [32, 30]];
function crestAt(x) {
  if (x <= CREST[0][0]) return CREST[0][1] - (CREST[0][0] - x) * 2;
  for (let i = 1; i < CREST.length; i++) {
    const [x1, h1] = CREST[i], [x0, h0] = CREST[i - 1];
    if (x <= x1) return lerp(h0, h1, (x - x0) / (x1 - x0));
  }
  return CREST[CREST.length - 1][1] - (x - CREST[CREST.length - 1][0]) * 2;
}
const pathAt = x => 39.5 + clamp(x + 16, 0, 29) * 4.5 / 29;          // the crevasse's path, west to east
function benchAt(x) {
  if (x < -17) return pathAt(-17) + 4 - (-17 - x) * 2.6;
  if (x > 13) return pathAt(13) + 4 - (x - 13) * 1.5;
  return pathAt(x) + 4;
}
// the foothills under the cliff: the boulders' slope, rising west to the ledges' end, falling south
function footAt(x, z) { return 30 - (z - 10) * 1.15 - Math.max(0, x) * 0.35 + Math.min(0, x) * 0.45; }

// The mountain's height (a float, the top block) before it is stepped and carved: fixed numbers and fixed
// noise only.
function mountainHeight(x, z, n) {
  const px = x + 0.5, pz = z + 0.5;
  // calm near the crest, along the crack and on the cliff, lumpy elsewhere (the tower too)
  const calm = Math.min(clamp(Math.abs(pz + 12.5) / 4, 0.25, 1), px > -19 && px < 13.5 && pz > -4 && pz < 9.5 ? 0.3 : 1);
  const lump = calm * (2.3 * n.n2(px / 9 + 3.1, pz / 9 - 1.7) + 1.2 * n.n2(px / 4.3, pz / 4.3));
  // the crest: a knife edge along z = -12.5, falling steeply north and down to the bench south
  const cz = -12.5, dc = Math.abs(pz - cz), c = crestAt(px);
  let face;
  if (dc < 1.5) face = c - dc * 2;
  else if (pz < cz) face = c - 3 - (dc - 1.5) * 1.6;
  else if (pz <= 0.5) face = lerp(c - 3, benchAt(px), clamp((pz - cz - 1.5) / (0.5 - cz - 1.5), 0, 1));
  else if (pz <= 8.5) face = benchAt(px) - 1 - Math.max(0, pz - 4) * 0.35;
  else face = benchAt(px) - 2.5 - (pz - 8.5) * 1.8;
  // the summit block: steep on every side, its top the flat summit (laid separately)
  const ds = Math.hypot(px + 15, pz + 12);
  const summit = 62 - Math.max(0, ds - 6.5) * 2.2;
  // the east tower the chimney climbs: a block of rock, sheer on its faces, its top leaning down to the south
  const tx = Math.max(0, Math.abs(px - 17.5) - 3.5), tz = Math.max(0, pz - 1.5, -11 - pz);
  const tower = 59 - Math.max(tx, tz) * 3 - Math.max(0, pz + 4) * 0.5;
  let h = Math.max(face, summit, tower) + lump;
  // the cliff: under the bench the face stops, sheer, over the foothills; behind the ledges it runs straight,
  // further east gullies cut back into it between buttresses
  const gully = px > -2.5 && px < 13.5 && n.n2(px / 3.2 + 11.3, 7.7) > 0.12 ? 3.5 : 0;
  if (pz > 8.5 - gully && px > -18 && px < 15) h = Math.min(h, footAt(px, pz) + lump * 0.5);
  return h;
}

function shapeMountain(ctx, land) {
  const { B, sx, plane, data } = ctx, { cx, cz } = ctx.L;
  const n = makeNoise(SHAPE_SEED), nm = makeNoise(SHAPE_SEED + 1);
  const W = 2 * R + 1, idx = (x, z) => (z + R) * W + (x + R);
  const hm = new Int16Array(W * W).fill(G);
  // 1. the height map, stepped two blocks at a time, never above the summit's rock, kept off the shore
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    let h = Math.min(mountainHeight(x, z, n), 62);
    const r = Math.hypot(x + 0.5, z + 0.5) / ISLAND_R;
    if (r > 0.68) h = Math.min(h, G + (0.85 - r) * 80);
    hm[idx(x, z)] = h <= G + 0.6 ? G : Math.max(G + 2, 2 * Math.round(h / 2));
  }
  for (let z = TOP.z0; z <= TOP.z1; z++) for (let x = TOP.x0; x <= TOP.x1; x++) hm[idx(x, z)] = SUMMIT.top - 2;
  // 2. the crack and the chimney
  for (let z = CRACK.z0; z <= CRACK.z1; z++) for (let x = CRACK.x0; x <= CRACK.x1; x++) hm[idx(x, z)] = Math.min(hm[idx(x, z)], CRACK.floor);
  for (let z = CHIMNEY.z0; z <= CHIMNEY.z1; z++) for (let x = CHIMNEY.x0; x <= CHIMNEY.x1; x++) hm[idx(x, z)] = Math.min(hm[idx(x, z)], CHIMNEY.floor);
  // 3. round the course
  const { stones } = land, isStone = new Uint8Array(W * W), keep = new Uint8Array(W * W);
  for (const s of stones) for (const [x, z] of cellsOf(s)) isStone[idx(x, z)] = 1;
  // a boulder sits in a mound of rock, a step lower all round
  for (const s of stones) {
    if (s.kind !== 'boulder') continue;
    for (let z = s.z0 - 2; z <= s.z1 + 2; z++) for (let x = s.x0 - 2; x <= s.x1 + 2; x++) {
      const k = idx(x, z), d = Math.max(s.x0 - x, x - s.x1, s.z0 - z, z - s.z1);
      if (!isStone[k] && d > 0) hm[k] = Math.max(hm[k], even(s.top - 1 - 2 * d));
    }
  }
  // under every stone the rock stops two under its top
  for (const s of stones) for (const [x, z] of cellsOf(s)) hm[idx(x, z)] = Math.min(hm[idx(x, z)], s.top - 2);
  // within a jump of a stone (past the wood) the rock is never within a step of it: a wall, or a drop of two
  for (const s of stones) {
    if (s.n < 2 || s.kind === 'summit') continue;
    for (let z = s.z0 - 2; z <= s.z1 + 2; z++) for (let x = s.x0 - 2; x <= s.x1 + 2; x++) {
      const k = idx(x, z);
      if (!isStone[k] && hm[k] >= s.top - 2 && hm[k] <= s.top) hm[k] = even(s.top - 3);
    }
  }
  // along every jump the land is cut to three under the lower stone (deeper in the ridge's breaks); a wall
  // the jump only grazes stands, to be put back after the kit clears the sky
  for (let i = 1; i < stones.length; i++) {
    const a = stones[i - 1], b = stones[i], lo = Math.min(a.top, b.top), hi = Math.max(a.top, b.top);
    const ma = middle(a), mb = middle(b), cut = a.kind === 'ridge' || b.kind === 'ridge' ? 6 : 3;
    for (const [x, z] of tubeCells(a, b)) {
      const k = idx(x, z);
      if (isStone[k]) continue;
      if (cellToSegment(x, z, ma.x, ma.z, mb.x, mb.z) > 0.45 && hm[k] >= hi + 1) { keep[k] = 1; continue; }
      hm[k] = Math.min(hm[k], even(lo - cut));
      keep[k] = 0;
    }
    // where a run-up starts (tests/parkour-sim.mjs runUp) the body may lean a hair past the stone's corner
    if (b.move === 'jump' || b.move === 'sprint') {
      const r = runUpAt(a, b);
      for (let z = Math.floor(r.z - 0.3); z <= Math.floor(r.z + 0.3); z++) for (let x = Math.floor(r.x - 0.3); x <= Math.floor(r.x + 0.3); x++) {
        const k = idx(x, z);
        if (isStone[k] || hm[k] < a.top - 1) continue;
        hm[k] = even(a.top - 3); keep[k] = 0;
      }
    }
  }
  // 4. the columns: rock, cobbles and scree in the top layers, grass on the foothills, snow up high
  const steep = (x, z) => {
    const h = hm[idx(x, z)];
    let d = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(x + dx) <= R && Math.abs(z + dz) <= R) d = Math.max(d, Math.abs(hm[idx(x + dx, z + dz)] - h));
    return d;
  };
  const hs = 0x51ab;
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    const h = hm[idx(x, z)];
    if (h <= G) continue;
    const i = (cz + z) * sx + cx + x;
    const m = nm.n2(x / 6, z / 6), snowLine = SNOW + Math.round(nm.n2(x / 5 + 7, z / 5) * 3);
    const flat = steep(x, z) <= 2, rnd = hash2(x, z, hs);
    let top = B.stone;
    if (h >= snowLine || (h >= 34 && flat && rnd < (h - 34) / (snowLine - 34) * 0.7)) top = B.snow;
    else if (h <= 27 + Math.round(m * 2) && flat) top = h <= 25 && m > 0.3 ? B.gravel : B.grass;
    else if (m > 0.3) top = B.gravel;
    else if (m < -0.3) top = B.cobblestone;
    // the rock is laid in beds: a rough band every six blocks, wavering across the mountain
    const bed = Math.floor(nm.n2(x / 15 + 3, z / 15 - 5) * 4);
    for (let y = G - 3; y < h; y++) {
      let id = B.stone;
      if (top === B.grass && y >= h - 2) id = B.dirt;
      else if (y >= h - 3 && (m < -0.25 || hash2(x * 7 + y, z, hs + 1) < 0.08)) id = B.cobblestone;
      else if ((((y + bed) % 6) + 6) % 6 === 0 && hash2(x, z * 3 + y, hs + 2) < 0.85) id = B.cobblestone;
      data[y * plane + i] = id;
    }
    data[h * plane + i] = top;
    ctx.H[i] = h;
    ctx.land[i] = 1;
    ctx.meadow[i] = 0;
  }
  land.hm = hm; land.idx = idx; land.keep = keep;
}

// The cells the kit clears along the jump from a to b (the same walk as parkour-kit.js place()).
function tubeCells(a, b) {
  const ma = middle(a), mb = middle(b);
  const n = Math.ceil(Math.hypot(mb.x - ma.x, mb.z - ma.z) * 3) + 1, seen = new Set(), out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, px = ma.x + (mb.x - ma.x) * t, pz = ma.z + (mb.z - ma.z) * t;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (Math.hypot(dx * 0.7, dz * 0.7) > 1) continue;
      const x = Math.floor(px + dx * 0.7), z = Math.floor(pz + dz * 0.7), key = x * 1000 + z;
      if (!seen.has(key)) { seen.add(key); out.push([x, z]); }
    }
  }
  return out;
}
// The point a run-up from a toward b starts at: as far back on a as the body fits (tests/parkour-sim.mjs).
function runUpAt(a, b) {
  const ma = middle(a), mb = middle(b);
  let dx = mb.x - ma.x, dz = mb.z - ma.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  const reach = Math.min(dx ? ((a.x1 - a.x0 + 1) / 2) / Math.abs(dx) : Infinity, dz ? ((a.z1 - a.z0 + 1) / 2) / Math.abs(dz) : Infinity);
  const back = Math.max(0, reach - 0.35);
  return { x: ma.x - dx * back, z: ma.z - dz * back };
}
// the distance from a cell (a unit square) to the segment a-b
function cellToSegment(x, z, ax, az, bx, bz) {
  let best = Infinity;
  for (let k = 0; k <= 8; k++) {
    const t = k / 8, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
    best = Math.min(best, Math.hypot(Math.max(x - px, 0, px - (x + 1)), Math.max(z - pz, 0, pz - (z + 1))));
  }
  return best;
}

// ---------------------------------------------------------------- the pine wood
// Pines on the grass all round the mountain's foot, thickest round the start, and a few rocks; all kept off
// the course: a pine's needles reach three blocks from its trunk and climb like stairs, so a trunk stands
// four and a half blocks from the wood's stones and jumps, and seven from the rest (no tree top to jump
// from onto a boulder further on).
function plantWood(ctx, land) {
  const { B, sx } = ctx, { cx, cz } = ctx.L, rand = ctx.rand(340);
  const segs = land.stones.slice(0, -1).map((s, i) => [middle(s), middle(land.stones[i + 1]), land.stones[i + 1].n]);
  const near = (x, z, r, far = r) => {
    for (const s of land.stones) if (Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)) < (s.n > 1 ? far : r)) return true;
    for (const [a, b, n] of segs) if (cellToSegment(x, z, a.x, a.z, b.x, b.z) < (n > 1 ? far : r)) return true;
    return false;
  };
  const free = (x, z) => ctx.world.get(cx + x, G, cz + z) === B.grass && ctx.world.get(cx + x, G + 1, cz + z) === 0;
  let trees = 0, rocks = 0;
  for (let k = 0; k < 2600 && trees < 190; k++) {
    // half the tries in the wood round the start, half anywhere on the island
    const x = k % 2 ? Math.floor(rand() * 34 - 4) : Math.floor((rand() * 2 - 1) * 40);
    const z = k % 2 ? Math.floor(rand() * 22 + 12) : Math.floor((rand() * 2 - 1) * 40);
    if (Math.hypot(x, z) > 36.5 || !free(x, z) || near(x, z, 3, 7)) continue;
    let room = true;
    for (let dz = -2; dz <= 2 && room; dz++) for (let dx = -2; dx <= 2; dx++) if (ctx.reserved[(cz + z + dz) * sx + cx + x + dx] & 4) { room = false; break; }
    if (!room) continue;
    // close to the wood's path only a young pine, its needles kept in
    const young = near(x, z, 4.5, 7);
    if (pine(ctx, cx + x, G, cz + z, young ? rand() * 0.3 : rand(), rand, young ? 1.7 : 3.2)) {
      trees++;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) ctx.reserved[(cz + z + dz) * sx + cx + x + dx] |= 4;
    }
  }
  for (let k = 0; k < 400 && rocks < 14; k++) {
    const x = Math.floor((rand() * 2 - 1) * 36), z = Math.floor((rand() * 2 - 1) * 36);
    if (!free(x, z) || !free(x + 1, z) || near(x, z, 3.5) || (ctx.reserved[(cz + z) * sx + cx + x] & 4)) continue;
    const big = rand() < 0.4;
    for (const [dx, dz, h] of big ? [[0, 0, 2], [1, 0, 1], [0, 1, 1]] : [[0, 0, 1]]) {
      if (!free(x + dx, z + dz)) continue;
      for (let y = 1; y <= h; y++) ctx.world.setRaw(cx + x + dx, G + y, cz + z + dz, rand() < 0.5 ? B.cobblestone : B.stone);
    }
    rocks++;
  }
  ctx.info.trees = trees;
}

// A pine: a pine log trunk and stacked rings of needles, wide at the bottom (no wider than reach) and
// shrinking to a point.
function pine(ctx, x, g, z, size, rand, reach = 3.2) {
  const { B, world } = ctx, th = 7 + Math.floor(size * 5);
  for (let y = g + 1; y <= g + th + 2; y++) if (world.get(x, y, z) !== 0) return false;
  for (let k = 1; k <= th; k++) world.setRaw(x, g + k, z, B.pine_log);
  const top = g + th;
  const leaf = (lx, ly, lz) => { if (world.get(lx, ly, lz) === 0) world.setRaw(lx, ly, lz, B.pine_leaves); };
  leaf(x, top + 1, z); leaf(x, top + 2, z);
  const rings = th - 2;
  for (let k = 0; k < rings; k++) {
    let r = Math.min(reach, 0.8 + k * (2.8 + size) / rings);
    if (k % 2 === 1) r *= 0.72;
    const ri = Math.ceil(r);
    for (let dz = -ri; dz <= ri; dz++) for (let dx = -ri; dx <= ri; dx++) {
      if (!dx && !dz) continue;
      if (dx * dx + dz * dz > r * r + (rand() < 0.25 ? 0.8 : 0)) continue;
      leaf(x + dx, top - k, z + dz);
    }
  }
  return true;
}

// ---------------------------------------------------------------- the course
function layCourse(ctx, land) {
  const { B } = ctx;
  const kit = createCourseKit(ctx, { floor: G, sea: SEA });
  const { put } = kit;
  const ground = (x, z) => land.hm[land.idx(x, z)];
  const floorUnder = s => Math.min(...cellsOf(s).map(([x, z]) => ground(x, z)));
  const BOULDER = [B.stone, B.cobblestone, B.stone, B.gravel, B.cobblestone, B.stone];
  let n = 0, boulders = 0;
  for (const s of land.stones) {
    if (s.kind === 'summit') continue;
    if (s.n !== n) { n = s.n; kit.section(n); }
    const f = floorUnder(s), opts = { move: s.move };
    if (s.kind === 'pad') {
      kit.pad(s.x0, s.z0, s.x1, s.z1, s.top, s.post, { ...opts, hold: f < s.top - 2 ? 'column' : 'float', floor: f + 1 });
    } else if (s.kind === 'stump') {
      kit.stone(s.x0, s.z0, s.x1, s.z1, s.top, B.pine_log, { ...opts, hold: 'stack' });
    } else if (s.kind === 'log') {
      kit.stone(s.x0, s.z0, s.x1, s.z1, s.top, B.pine_log, opts);
      for (const [x, z] of [[s.x0, s.z0], [s.x1, s.z1]]) for (let y = s.top - 2; y > G; y--) put(x, y, z, B.pine_log);
    } else if (s.kind === 'boulder') {
      const id = BOULDER[boulders++ % BOULDER.length];
      kit.stone(s.x0, s.z0, s.x1, s.z1, s.top, id, { ...opts, hold: 'column', base: id === B.gravel ? B.stone : id, floor: f + 1 });
    } else if (s.kind === 'bridge') {
      kit.stone(s.x0, s.z0, s.x1, s.z1, s.top, B.snow, opts);
    } else {
      // snow on rock: on a column down to the land when it is near, else a block out of the wall
      const hold = s.kind !== 'ledge' && f >= s.top - 8 ? 'column' : 'float';
      kit.stone(s.x0, s.z0, s.x1, s.z1, s.top, B.snow, { ...opts, hold, base: B.stone, floor: f + 1, under: hold === 'float' ? B.stone : null });
    }
  }
  kit.section(7);
  const S = SUMMIT;
  kit.summit(S.x0, S.z0, S.x1, S.z1, S.top);
  for (const [x, z] of cellsOf(TOP)) put(x, S.top - 1, z, B.snow);
  const trophy = kit.trophy(TROPHY.x, TROPHY.z, S.top);
  // remember the walls the trail only grazes, clear the sky, then put them back
  const kept = [];
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    if (!land.keep[land.idx(x, z)]) continue;
    for (let y = G + 1; y <= ground(x, z); y++) kept.push([x, y, z, kit.get(x, y, z)]);
  }
  kit.place();
  for (const [x, y, z, id] of kept) if (id && kit.get(x, y, z) === 0) kit.set(x, y, z, id);
  // the cairn: a little stack of stones along the summit's far edge, off the trophy and the summit stone
  for (const [dz, h] of [[0, 3], [-1, 2], [1, 1]]) for (let y = 0; y < h; y++) kit.set(CAIRN.x, S.top + y, CAIRN.z + dz, (dz + y) % 2 ? B.stone : B.cobblestone);
  return kit.result({ sections: SECTIONS, trophy, summitR: 3 });
}
