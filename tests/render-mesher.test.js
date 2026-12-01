// Mesher tests: face culling, ambient occlusion, ink edge flags, light sampling, the water / glass passes,
// the small models, hidden (popping) cells and meshing speed. Run with `node --test tests/`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK } from '../src/world/blocks.js';
import { meshChunk, meshBlock, AOF } from '../src/render/mesher.js';

const B = Object.fromEntries(Object.entries(BLOCK).map(([k, b]) => [k, b.id]));
const small = () => new World({ sx: 32, sy: 32, sz: 32, chunk: 16, sea: 4 });
const faces = m => (m ? m.vertexCount / 4 : 0);

// Per-vertex helpers over the packed buffers.
const vtx = (m, i) => ({
  x: m.position[i * 3], y: m.position[i * 3 + 1], z: m.position[i * 3 + 2],
  nx: m.normal[i * 4] / 127, ny: m.normal[i * 4 + 1] / 127, nz: m.normal[i * 4 + 2] / 127,
  u: m.face[i * 4] / 255, v: m.face[i * 4 + 1] / 255, kind: m.face[i * 4 + 2], edges: m.face[i * 4 + 3],
  sky: m.light[i * 4], blk: m.light[i * 4 + 1], ao: m.light[i * 4 + 2], emit: m.light[i * 4 + 3],
});
const allVerts = m => Array.from({ length: m ? m.vertexCount : 0 }, (_, i) => vtx(m, i));
// The four vertices of the face of cell (x, y, z) whose normal is n (quads are 4 consecutive vertices).
function faceOf(m, x, y, z, n) {
  const want = [x + 0.5 + n[0] * 0.5, y + 0.5 + n[1] * 0.5, z + 0.5 + n[2] * 0.5];
  for (let q = 0; q < m.vertexCount; q += 4) {
    const vs = [0, 1, 2, 3].map(k => vtx(m, q + k));
    const c = [0, 1, 2].map(a => vs.reduce((s, p) => s + [p.x, p.y, p.z][a], 0) / 4);
    if (vs[0].nx === n[0] && vs[0].ny === n[1] && vs[0].nz === n[2] && c.every((v, a) => Math.abs(v - want[a]) < 1e-5)) return vs;
  }
  return [];
}
// A light object with plain arrays (the shape lane L exposes).
function fakeLight(world, skyFn = () => 15, blkFn = () => 0) {
  const sky = new Uint8Array(world.data.length), block = new Uint8Array(world.data.length);
  for (let y = 0; y < world.sy; y++) for (let z = 0; z < world.sz; z++) for (let x = 0; x < world.sx; x++) {
    const i = world.index(x, y, z);
    sky[i] = skyFn(x, y, z); block[i] = blkFn(x, y, z);
  }
  return { sky, block, getSky: (x, y, z) => sky[world.index(x, y, z)], getBlock: (x, y, z) => block[world.index(x, y, z)] };
}

test('a lone cube has six faces, ink on every edge and no occlusion', () => {
  const w = small(); w.setRaw(5, 5, 5, B.stone);
  const m = meshChunk(w, null, 0, 0).solid;
  assert.equal(faces(m), 6);
  assert.equal(m.indexCount, 36);
  assert.ok(m.index instanceof Uint16Array);
  for (const p of allVerts(m)) {
    assert.equal(p.edges, 15);
    assert.equal(p.ao, Math.round(AOF[3] * 255));
    assert.equal(p.kind, BLOCK.stone.kinds.side);
  }
  assert.equal(m.minY, 5); assert.equal(m.maxY, 6);
});

test('touching cubes cull the shared faces', () => {
  const w = small(); w.setRaw(5, 5, 5, B.stone); w.setRaw(6, 5, 5, B.stone);
  assert.equal(faces(meshChunk(w, null, 0, 0).solid), 10);
});

test('each face winds counter-clockwise seen from outside', () => {
  const w = small(); w.setRaw(5, 5, 5, B.dirt);
  const m = meshChunk(w, null, 0, 0).solid;
  for (let t = 0; t < m.indexCount; t += 3) {
    const [a, b, c] = [m.index[t], m.index[t + 1], m.index[t + 2]].map(i => vtx(m, i));
    const e1 = [b.x - a.x, b.y - a.y, b.z - a.z], e2 = [c.x - a.x, c.y - a.y, c.z - a.z];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    assert.ok(cr[0] * a.nx + cr[1] * a.ny + cr[2] * a.nz > 0, 'triangle faces along its normal');
  }
});

test('ink edges: none inside a flat floor, silhouettes at its border, a crease where a block stands on it', () => {
  const w = small();
  for (let z = 4; z <= 6; z++) for (let x = 4; x <= 6; x++) w.setRaw(x, 4, z, B.stone);
  let m = meshChunk(w, null, 0, 0).solid;
  // top face: u = +x, v = -z. Bits: 1 at u0 (-x), 2 at u1 (+x), 4 at v0 (+z), 8 at v1 (-z)
  assert.deepEqual([...new Set(faceOf(m, 5, 4, 5, [0, 1, 0]).map(p => p.edges))], [0]);
  assert.deepEqual([...new Set(faceOf(m, 4, 4, 4, [0, 1, 0]).map(p => p.edges))], [1 | 8]);
  w.setRaw(5, 5, 5, B.stone);
  m = meshChunk(w, null, 0, 0).solid;
  assert.deepEqual([...new Set(faceOf(m, 6, 4, 5, [0, 1, 0]).map(p => p.edges))], [1 | 2], 'crease toward the block, silhouette on the far side');
});

test('ambient occlusion darkens the corners next to a wall', () => {
  const w = small();
  for (let z = 8; z <= 12; z++) for (let x = 8; x <= 12; x++) w.setRaw(x, 4, z, B.stone);
  w.setRaw(11, 5, 10, B.stone);
  const top = faceOf(meshChunk(w, null, 0, 0).solid, 10, 4, 10, [0, 1, 0]);
  assert.equal(top.length, 4);
  for (const p of top) {
    if (p.x === 11) assert.equal(p.ao, Math.round(AOF[2] * 255), 'one side occluder: AO level 2');
    else assert.equal(p.ao, 255);
  }
  // a block in the corner of two walls: both sides occluded -> darkest
  w.setRaw(10, 5, 9, B.stone);
  const top2 = faceOf(meshChunk(w, null, 0, 0).solid, 10, 4, 10, [0, 1, 0]);
  const corner = top2.find(p => p.x === 11 && p.z === 10);
  assert.equal(corner.ao, Math.round(AOF[0] * 255));
});

test('light is the average of the four open cells around each vertex', () => {
  const w = small();
  for (let z = 2; z <= 6; z++) for (let x = 2; x <= 6; x++) w.setRaw(x, 4, z, B.stone);
  const L = fakeLight(w, (x, y) => (y >= 5 ? x % 16 : 0), (x, y, z) => (x === 4 && y === 5 && z === 4 ? 13 : 0));
  const top = faceOf(meshChunk(w, L, 0, 0).solid, 4, 4, 4, [0, 1, 0]);
  for (const p of top) {
    const expectSky = p.x === 4 ? (3 + 4) / 2 : (4 + 5) / 2;
    assert.equal(p.sky, Math.round(expectSky * 17));
    assert.equal(p.blk, Math.round((13 / 4) * 17), 'the lit cell is one of the four around every vertex');
  }
  // a stone above-left blocks light: it drops out of the average instead of counting as darkness
  w.setRaw(3, 5, 4, B.stone);
  const L2 = fakeLight(w, (x, y) => (y >= 5 ? 15 : 0));
  L2.sky[w.index(3, 5, 4)] = 0;
  const top2 = faceOf(meshChunk(w, L2, 0, 0).solid, 4, 4, 4, [0, 1, 0]);
  for (const p of top2) assert.equal(p.sky, 255);
});

test('light falls back to getSky/getBlock when there are no arrays, and to full sky without light', () => {
  const w = small(); w.setRaw(5, 5, 5, B.stone);
  const fn = { getSky: () => 6, getBlock: () => 3 };
  for (const p of allVerts(meshChunk(w, fn, 0, 0).solid)) { assert.equal(p.sky, 6 * 17); assert.equal(p.blk, 3 * 17); }
  for (const p of allVerts(meshChunk(w, null, 0, 0).solid)) { assert.equal(p.sky, 255); assert.equal(p.blk, 0); }
});

test('grass sides carry the turf colour on their top edge; faces use the per-face pattern', () => {
  const w = small(); w.setRaw(5, 5, 5, B.grass);
  const m = meshChunk(w, null, 0, 0).solid;
  const side = faceOf(m, 5, 5, 5, [1, 0, 0]).map(p => p);
  const idx = allVerts(m).map((p, i) => ({ p, i })).filter(({ p }) => p.nx === 1);
  const topV = idx.find(({ p }) => p.y === 6), botV = idx.find(({ p }) => p.y === 5);
  assert.ok(m.color[topV.i * 4 + 1] > m.color[botV.i * 4 + 1], 'top edge greener than the soil below');
  assert.equal(side[0].kind, BLOCK.grass.kinds.side);
  assert.equal(faceOf(m, 5, 5, 5, [0, 1, 0])[0].kind, BLOCK.grass.kinds.top);
  assert.equal(faceOf(m, 5, 5, 5, [0, -1, 0])[0].kind, BLOCK.grass.kinds.bottom);
});

test('water: a lowered surface where it meets air, sides only toward air, nothing between water cells', () => {
  const w = small();
  for (let x = 4; x <= 5; x++) w.setRaw(x, 3, 4, B.water);
  w.setRaw(4, 2, 4, B.stone); w.setRaw(5, 2, 4, B.stone);
  const r = meshChunk(w, null, 0, 0);
  const m = r.water;
  // 2 tops + 2 ends (+x of 5, -x of 4) + 2 x 2 sides (+-z) = 8; bottoms sit on stone
  assert.equal(faces(m), 8);
  for (const p of allVerts(m)) assert.ok(p.y <= 4 - 0.12 + 1e-6, 'nothing pokes above the lowered surface');
  assert.ok(allVerts(m).some(p => Math.abs(p.y - 3.88) < 1e-6));
  assert.equal(r.glass, null);
});

test('glass: faces culled against glass and opaque cubes, its own buffer', () => {
  const w = small();
  w.setRaw(4, 4, 4, B.glass); w.setRaw(5, 4, 4, B.glass); w.setRaw(6, 4, 4, B.stone);
  const r = meshChunk(w, null, 0, 0);
  assert.equal(faces(r.glass), 9, '2 x 6 minus the shared pair minus the face against stone');
  assert.equal(faces(r.solid), 6, 'stone still draws its face toward the glass');
  assert.equal(allVerts(r.glass)[0].kind, BLOCK.glass.kinds.side);
});

test('models: flowers and grass blades, a torch and a lantern with emissive parts and glow lights', () => {
  const w = small();
  w.setRaw(3, 4, 3, B.flower_red); w.setRaw(6, 4, 3, B.tall_grass);
  let r = meshChunk(w, null, 0, 0);
  assert.ok(faces(r.solid) >= 5 * 5, 'stem, four petals, heart; five blades');
  assert.equal(r.lights.length, 0);
  assert.ok(allVerts(r.solid).every(p => p.edges === 0 && p.emit === 0));
  const w2 = small(); w2.setRaw(8, 4, 9, B.torch); w2.setRaw(10, 4, 9, B.lantern);
  r = meshChunk(w2, null, 0, 0);
  assert.deepEqual([...r.lights], [8.5, 4.72, 9.5, 2, 10.5, 4.3, 9.5, 1].map(v => Math.fround(v)));
  assert.ok(allVerts(r.solid).some(p => p.emit === 255), 'flame and lantern body glow');
  assert.ok(allVerts(r.solid).every(p => p.y >= 4 && p.y <= 5));
});

test('a sign: a post and an ink-outlined plank board along the x axis', () => {
  const w = small(); w.setRaw(7, 4, 7, B.sign);
  const r = meshChunk(w, null, 0, 0);
  const vs = allVerts(r.solid);
  assert.equal(r.lights.length, 0);
  const board = vs.filter(p => p.kind === BLOCK.sign.kinds.side);
  assert.equal(board.length, 24, 'a six-sided board with the planks pattern');
  assert.ok(board.every(p => p.edges === 15), 'outlined in ink');
  const xs = board.map(p => p.x), zs = board.map(p => p.z);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 0.8 && Math.max(...zs) - Math.min(...zs) < 0.15, 'wide along x, thin along z');
  assert.ok(vs.every(p => p.y >= 4 && p.y <= 5));
});

test('hidden cells are meshed as empty (the pop animation covers them)', () => {
  const w = small();
  w.setRaw(5, 5, 5, B.stone); w.setRaw(6, 5, 5, B.stone);
  assert.equal(faces(meshChunk(w, null, 0, 0, { hide: [[6, 5, 5]] }).solid), 6);
});

test('a hidden cell keeps its own light unless it is hidden as open to the sky', () => {
  // a hill of stone, five by three by five, on a floor; the sky reaches every open cell and no solid one
  const w = small();
  for (let z = 2; z <= 10; z++) for (let x = 2; x <= 10; x++) w.setRaw(x, 4, z, B.stone);
  for (let y = 5; y <= 7; y++) for (let z = 4; z <= 8; z++) for (let x = 4; x <= 8; x++) w.setRaw(x, y, z, B.stone);
  const L = fakeLight(w, (x, y, z) => (w.get(x, y, z) ? 0 : 15));
  // hide the column through the middle of the hill: a shaft whose walls only show because of it
  const shaft = [5, 6, 7].map(y => [6, y, 6]);
  const plain = meshChunk(w, L, 0, 0, { hide: shaft }).solid;
  const zero = meshChunk(w, L, 0, 0, { hide: shaft.map(c => [...c, 0]) }).solid;
  const open = meshChunk(w, L, 0, 0, { hide: shaft.map(c => [...c, 1]) }).solid;
  // the default is what it always was: the shaft's walls and floor take the dark of the hidden stone
  assert.deepEqual(zero, plain, 'a hide entry without the flag (or with it off) meshes exactly as before');
  const walls = [[[5, 6, 6], [1, 0, 0]], [[7, 6, 6], [-1, 0, 0]], [[6, 6, 5], [0, 0, 1]], [[6, 6, 7], [0, 0, -1]], [[6, 4, 6], [0, 1, 0]]];
  for (const [[x, y, z], n] of walls) {
    const dark = faceOf(plain, x, y, z, n), lit = faceOf(open, x, y, z, n);
    assert.equal(dark.length, 4, `the shaft exposes the face of ${x},${y},${z}`); assert.equal(lit.length, 4);
    for (const p of dark) assert.equal(p.sky, 0, 'dark by default');
    for (const p of lit) assert.equal(p.sky, 255, 'full sky light when the hidden cells are open');
  }
  // nothing else changes: the same faces in the same places, the same block light, and no vertex darker
  for (const a of ['position', 'normal', 'color', 'accent', 'face', 'index']) assert.deepEqual(open[a], plain[a], a);
  assert.equal(open.vertexCount, plain.vertexCount);
  let brighter = 0;
  for (let i = 0; i < plain.vertexCount; i++) {
    assert.equal(open.light[i * 4 + 1], plain.light[i * 4 + 1], 'block light'); assert.equal(open.light[i * 4 + 2], plain.light[i * 4 + 2], 'occlusion'); assert.equal(open.light[i * 4 + 3], plain.light[i * 4 + 3], 'emit');
    assert.ok(open.light[i * 4] >= plain.light[i * 4]);
    if (open.light[i * 4] > plain.light[i * 4]) brighter++;
  }
  assert.ok(brighter >= walls.length * 4);
  // a face that never saw the shaft is untouched: the hill's own top, away from it, and its outer side
  for (const [[x, y, z], n] of [[[4, 7, 4], [0, 1, 0]], [[4, 6, 6], [-1, 0, 0]], [[8, 5, 8], [0, 0, 1]]]) assert.deepEqual(faceOf(open, x, y, z, n), faceOf(plain, x, y, z, n));
  // across a chunk border too: a hidden cell in the next column lights this one's face
  const w2 = small();
  w2.setRaw(15, 5, 5, B.stone); w2.setRaw(16, 5, 5, B.stone); w2.setRaw(16, 6, 5, B.stone); w2.setRaw(16, 4, 5, B.stone); w2.setRaw(16, 5, 4, B.stone); w2.setRaw(16, 5, 6, B.stone); w2.setRaw(17, 5, 5, B.stone);
  const L2 = fakeLight(w2, (x, y, z) => (w2.get(x, y, z) ? 0 : 15));
  for (const p of faceOf(meshChunk(w2, L2, 0, 0, { hide: [[16, 5, 5]] }).solid, 15, 5, 5, [1, 0, 0])) assert.equal(p.sky, 0);
  for (const p of faceOf(meshChunk(w2, L2, 0, 0, { hide: [[16, 5, 5, 1]] }).solid, 15, 5, 5, [1, 0, 0])) assert.equal(p.sky, 255);
});

test('chunks see their neighbours across the border and the world edge', () => {
  const w = small();
  w.setRaw(15, 5, 5, B.stone); w.setRaw(16, 5, 5, B.stone);
  assert.equal(faces(meshChunk(w, null, 0, 0).solid), 5, 'the face toward the next chunk is culled');
  assert.equal(faces(meshChunk(w, null, 1, 0).solid), 5);
  const w2 = small(); w2.setRaw(0, 0, 0, B.stone);
  assert.equal(faces(meshChunk(w2, null, 0, 0).solid), 5, 'deep stone below the world hides the bottom');
});

test('meshBlock: one centred block with every edge inked', () => {
  const m = meshBlock(B.bricks, 10, 20, 30, 15, 4);
  assert.equal(m.vertexCount, 24); assert.equal(m.pass, 'solid');
  for (const p of allVerts(m)) {
    assert.ok(Math.abs(Math.abs(p.x) - 0.5) < 1e-6 || Math.abs(p.x) <= 0.5);
    assert.equal(p.edges, 15); assert.equal(p.sky, 255); assert.equal(p.blk, 4 * 17);
  }
  assert.equal(meshBlock(B.glass, 0, 0, 0).pass, 'glass');
  assert.ok(meshBlock(B.lantern, 0, 0, 0).vertexCount > 0);
});

test('a full generated chunk meshes in a few milliseconds', async () => {
  let gen = null;
  try { gen = (await import('../src/world/gen.js')).generate; } catch (e) { gen = null; }
  const w = new World({ sx: 256, sy: 80, sz: 256, chunk: 16, sea: 26 }, 7);
  if (gen) gen(w, 7);
  else {
    // fallback terrain with tunnels when lane G is not importable
    for (let z = 0; z < 256; z++) for (let x = 0; x < 256; x++) {
      const h = Math.round(34 + 5 * Math.sin(x * 0.11) + 4 * Math.cos(z * 0.09));
      for (let y = 0; y <= h; y++) {
        const cave = Math.sin(x * 0.3) * Math.cos(z * 0.27) * Math.sin(y * 0.4) > 0.35;
        w.setRaw(x, y, z, cave && y > 2 && y < h - 3 ? 0 : y === h ? B.grass : y > h - 3 ? B.dirt : B.stone);
      }
    }
  }
  // Each chunk is meshed three times and its fastest run kept, so other test files running in parallel
  // (node --test runs files concurrently) do not decide the number. The bound is generous on purpose:
  // the printed median is the figure to read (target: under 8 ms).
  const times = [];
  let verts = 0;
  for (let i = 0; i < 24; i++) {
    const cx = 4 + (i % 8), cz = 4 + Math.floor(i / 8);
    let best = Infinity, r = null;
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now();
      r = meshChunk(w, null, cx, cz);
      best = Math.min(best, performance.now() - t0);
    }
    times.push(best);
    verts += r.solid ? r.solid.vertexCount : 0;
  }
  times.sort((a, b) => a - b);
  const median = times[times.length >> 1];
  console.log(`[mesher] ${gen ? 'lane G world' : 'fallback world'}: median ${median.toFixed(2)} ms, worst ${times[times.length - 1].toFixed(2)} ms, ${Math.round(verts / 24)} solid vertices per chunk`);
  assert.ok(median < 20, 'median chunk well under a frame');
});
