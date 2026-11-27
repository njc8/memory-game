// Lane L: sky and block light. Run with `node --test tests/`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR } from '../src/world/blocks.js';
import { createLight } from '../src/world/light.js';

const B = BLOCK;
const STONE = B.stone.id, DEEP = B.deep_stone.id, DIRT = B.dirt.id, GRASS = B.grass.id, SAND = B.sand.id;
const LEAVES = B.oak_leaves.id, LOG = B.oak_log.id, WATER = B.water.id, GLASS = B.glass.id;
const LANTERN = B.lantern.id, TORCH = B.torch.id, TALL_GRASS = B.tall_grass.id, DIAMOND_ORE = B.diamond_ore.id;
// The registry has no opaque emitter right now, but the rules cover one (an emitter is a source even when it
// is a lightBlock), so this test process registers one at an unused id. createLight reads BLOCKS when created.
const GLOW = 250;
BLOCKS[GLOW] = { ...BLOCKS[STONE], id: GLOW, key: 'test_glowstone', name: 'Test Glowstone', emit: 4 };

// ------------------------------------------------------------------ helpers
const small = (o = {}) => new World({ sx: 32, sy: 32, sz: 32, chunk: 16, sea: 4, ...o });

function fill(w, x0, y0, z0, x1, y1, z1, id) {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) w.setRaw(x, y, z, id);
}
function flatGround(w, top = 4) {
  fill(w, 0, 1, 0, w.sx - 1, top, w.sz - 1, STONE);
  fill(w, 0, 0, 0, w.sx - 1, 0, w.sz - 1, DEEP);
  w.recomputeTops();
  return w;
}
function lit(w) { const L = createLight(w); L.computeAll(); return L; }
// Mirror main.js: every world.set goes to the light; returns the list of key arrays per edit.
function wire(w, L) {
  const log = [];
  w.addListener((x, y, z, prev, id) => log.push(L.onBlockChanged(x, y, z, prev, id)));
  return log;
}
function coords(w, i) { const x = i % w.sx, r = (i - x) / w.sx; return [x, (r - (r % w.sz)) / w.sz, r % w.sz]; }

function assertSameAsFresh(w, L, label) {
  const F = lit(w);
  for (const ch of ['sky', 'block']) {
    const a = L[ch], b = F[ch];
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) assert.fail(`${label}: ${ch} at ${coords(w, i)} is ${a[i]}, a full recompute says ${b[i]}`);
    }
  }
}
// The chunks a correct onBlockChanged must report for a before/after pair: every chunk holding a changed
// cell, plus the chunk one cell across any border that cell touches (diagonals included).
function expectedKeys(w, before, L) {
  const keys = new Set();
  for (let i = 0; i < L.sky.length; i++) {
    if (L.sky[i] === before.sky[i] && L.block[i] === before.block[i]) continue;
    const [x, , z] = coords(w, i);
    const cx = Math.floor(x / w.chunk), cz = Math.floor(z / w.chunk), lx = x % w.chunk, lz = z % w.chunk;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === -1 && lx !== 0) continue;
      if (dx === 1 && lx !== w.chunk - 1) continue;
      if (dz === -1 && lz !== 0) continue;
      if (dz === 1 && lz !== w.chunk - 1) continue;
      const a = cx + dx, b = cz + dz;
      if (a >= 0 && b >= 0 && a < w.cx && b < w.cz) keys.add(w.chunkKey(a, b));
    }
  }
  return keys;
}
const snap = L => ({ sky: L.sky.slice(), block: L.block.slice() });

function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rolling terrain with caves, ore, water, trees and a few cave lanterns. Deterministic for a seed.
function terrain(w, seed) {
  const r = rng(seed), sea = w.sea, base = Math.round(w.sy * 0.42);
  for (let z = 0; z < w.sz; z++) for (let x = 0; x < w.sx; x++) {
    const h = Math.round(base + 4 * Math.sin(x * 0.13 + seed) + 3 * Math.cos(z * 0.11 - seed * 0.7) + 2 * Math.sin((x + z) * 0.31));
    for (let y = 0; y <= h; y++) {
      let id = y === 0 ? DEEP : y === h ? (h <= sea + 1 ? SAND : GRASS) : y > h - 3 ? DIRT : STONE;
      const cave = Math.sin(x * 0.29 + y * 0.11) + Math.sin(y * 0.47 + z * 0.23) + Math.cos(z * 0.37 - x * 0.13 + y * 0.05);
      if (y > 1 && y < h - 1 && cave > 1.55) id = AIR;
      if (id === STONE && r() < 0.01) id = r() < 0.5 ? DIAMOND_ORE : GLOW;
      w.setRaw(x, y, z, id);
    }
    for (let y = h + 1; y <= sea; y++) w.setRaw(x, y, z, WATER);
  }
  w.recomputeTops();
  for (let n = 0; n < (w.sx * w.sz) / 120; n++) {
    const x = 2 + Math.floor(r() * (w.sx - 4)), z = 2 + Math.floor(r() * (w.sz - 4)), t = w.topY(x, z);
    if (w.get(x, t, z) !== GRASS || t + 7 >= w.sy) continue;
    for (let i = 1; i <= 4; i++) w.setRaw(x, t + i, z, LOG);
    for (let dy = 3; dy <= 6; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if ((dx || dz || dy > 4) && Math.abs(dx) + Math.abs(dz) + Math.max(0, dy - 5) < 4 && w.get(x + dx, t + dy, z + dz) === AIR) w.setRaw(x + dx, t + dy, z + dz, LEAVES);
    }
  }
  for (let n = 0; n < (w.sx * w.sz) / 200; n++) {
    const x = Math.floor(r() * w.sx), z = Math.floor(r() * w.sz), y = 2 + Math.floor(r() * (w.sy / 2));
    if (w.get(x, y, z) === AIR && w.get(x, y - 1, z) !== AIR) w.setRaw(x, y, z, r() < 0.5 ? LANTERN : TORCH);
  }
  w.recomputeTops();
  return w;
}

// ------------------------------------------------------------------ static rules
test('open field: sky 15 at and above the surface, 0 inside the ground, no block light', () => {
  const w = flatGround(small());
  const L = lit(w);
  for (const [x, z] of [[0, 0], [16, 16], [31, 7]]) {
    for (let y = 5; y < 32; y++) assert.equal(L.getSky(x, y, z), 15, `sky at ${x},${y},${z}`);
    for (let y = 0; y <= 4; y++) assert.equal(L.getSky(x, y, z), 0, `ground at ${x},${y},${z}`);
  }
  assert.equal(L.block.reduce((a, b) => a + b, 0), 0);
});

test('a 3 x 3 roof shades the cells beneath it without blacking them out', () => {
  const w = flatGround(small());
  fill(w, 10, 10, 10, 12, 10, 12, STONE);
  const L = lit(w);
  assert.equal(L.getSky(11, 10, 11), 0, 'the roof itself');
  assert.equal(L.getSky(10, 9, 11), 14, 'under the roof edge');
  assert.equal(L.getSky(11, 9, 11), 13, 'under the roof centre');
  assert.equal(L.getSky(11, 5, 11), 13, 'on the ground under the centre');
  assert.equal(L.getSky(9, 9, 11), 15, 'just outside the roof');
  assert.equal(L.getSky(11, 11, 11), 15, 'on top of the roof');
});

test('a sealed room is dark in both channels', () => {
  const w = flatGround(small());
  fill(w, 8, 5, 8, 14, 11, 14, STONE);
  fill(w, 9, 6, 9, 13, 10, 13, AIR);
  const L = lit(w);
  for (let y = 6; y <= 10; y++) for (let z = 9; z <= 13; z++) for (let x = 9; x <= 13; x++) {
    assert.equal(L.getSky(x, y, z), 0, `sky at ${x},${y},${z}`);
    assert.equal(L.getBlock(x, y, z), 0, `block at ${x},${y},${z}`);
  }
});

test('a lantern is 15 at its cell and falls off by 1 per step', () => {
  const w = flatGround(small());
  fill(w, 4, 5, 4, 20, 21, 20, STONE);
  fill(w, 5, 6, 5, 19, 20, 19, AIR);
  w.setRaw(12, 13, 12, LANTERN);
  const L = lit(w);
  for (let y = 6; y <= 20; y++) for (let z = 5; z <= 19; z++) for (let x = 5; x <= 19; x++) {
    const d = Math.abs(x - 12) + Math.abs(y - 13) + Math.abs(z - 12);
    assert.equal(L.getBlock(x, y, z), Math.max(0, 15 - d), `block at ${x},${y},${z}`);
    assert.equal(L.getSky(x, y, z), 0);
  }
  assert.equal(L.getBlock(12, 13, 4), 0, 'the wall holds no light');
});

test('an opaque emitter lights its neighbours but not through walls', () => {
  const w = flatGround(small());
  fill(w, 4, 5, 4, 20, 21, 20, STONE);
  fill(w, 5, 6, 5, 19, 20, 19, AIR);
  w.setRaw(12, 6, 12, GLOW);
  const L = lit(w);
  assert.equal(L.getBlock(12, 6, 12), 4);
  assert.equal(L.getBlock(12, 7, 12), 3);
  assert.equal(L.getBlock(13, 6, 12), 3);
  assert.equal(L.getBlock(12, 5, 12), 0, 'stone below');
});

test('leaves and water attenuate sky light; leaves attenuate lantern light', () => {
  const w = flatGround(small());
  fill(w, 0, 12, 0, 31, 12, 31, LEAVES);             // a canopy over the whole world
  let L = lit(w);
  assert.equal(L.getSky(16, 13, 16), 15);
  assert.equal(L.getSky(16, 12, 16), 14, 'in the canopy');
  assert.equal(L.getSky(16, 8, 16), 14, 'under one layer');
  fill(w, 0, 11, 0, 31, 11, 31, LEAVES);
  L = lit(w);
  assert.equal(L.getSky(16, 8, 16), 13, 'under two layers');

  const p = flatGround(small());
  fill(p, 0, 5, 0, 31, 8, 31, WATER);                 // a pool four deep, world wide
  L = lit(p);
  assert.deepEqual([9, 8, 7, 6, 5].map(y => L.getSky(16, y, 16)), [15, 13, 11, 9, 7]);

  const d = flatGround(small());
  fill(d, 4, 5, 4, 20, 21, 20, STONE);
  fill(d, 5, 6, 5, 19, 20, 19, AIR);
  d.setRaw(12, 13, 12, LANTERN);
  d.setRaw(13, 13, 12, LEAVES);
  L = lit(d);
  assert.equal(L.getBlock(13, 13, 12), 13, 'the leaf cell loses 1 extra');
  assert.equal(L.getBlock(11, 13, 12), 14, 'open side unaffected');
});

test('out of bounds: sky 15 above and beside the world, 0 below; block 0 outside', () => {
  const w = flatGround(small());
  const L = lit(w);
  assert.equal(L.getSky(5, 32, 5), 15);
  assert.equal(L.getSky(5, 500, 5), 15);
  assert.equal(L.getSky(-1, 2, 5), 15);
  assert.equal(L.getSky(5, 2, 32), 15);
  assert.equal(L.getSky(5, -1, 5), 0);
  assert.equal(L.getBlock(-1, 6, 5), 0);
  assert.equal(L.getBlock(5, -1, 5), 0);
  assert.equal(L.getBlock(5, 99, 5), 0);
  assert.equal(L.getSky(5.7, 6.2, 5.1), 15, 'float coordinates floor to their cell');
});

test('a cave cut by the side of the world takes light from outside', () => {
  const w = flatGround(small({ sx: 32, sy: 32, sz: 32 }));
  fill(w, 0, 1, 0, 31, 20, 31, STONE);
  fill(w, 0, 10, 10, 6, 10, 10, AIR);                 // tunnel from x = 0 inwards
  const L = lit(w);
  assert.equal(L.getSky(0, 10, 10), 14);
  assert.equal(L.getSky(6, 10, 10), 8);
  assert.equal(L.getSky(7, 10, 10), 0, 'stone');
});

// ------------------------------------------------------------------ incremental
test('removing the roof restores full sky light', () => {
  const w = flatGround(small());
  fill(w, 10, 10, 10, 12, 10, 12, STONE);
  const L = lit(w);
  wire(w, L);
  for (let z = 10; z <= 12; z++) for (let x = 10; x <= 12; x++) w.set(x, 10, z, AIR);
  for (let y = 5; y <= 10; y++) assert.equal(L.getSky(11, y, 11), 15, `sky at 11,${y},11`);
  assertSameAsFresh(w, L, 'after removing the roof');
});

test('placing then removing a block returns exactly the computeAll values', () => {
  const w = terrain(small({ sx: 32, sy: 32, sz: 32, sea: 10 }), 3);
  const L = lit(w);
  wire(w, L);
  const start = snap(L);
  const cases = [
    ['stone on open ground', 16, w.topY(16, 16) + 1, 16, STONE],
    ['stone in the air', 8, 28, 8, STONE],
    ['leaves in the air', 20, 27, 9, LEAVES],
    ['water on the surface', 5, w.topY(5, 25) + 1, 25, WATER],
    ['lantern on the surface', 25, w.topY(25, 5) + 1, 5, LANTERN],
    ['opaque emitter on the surface', 12, w.topY(12, 20) + 1, 20, GLOW],
    ['torch on the surface', 20, w.topY(20, 12) + 1, 12, TORCH],
  ];
  for (const [label, x, y, z, id] of cases) {
    const prev = w.get(x, y, z);
    w.set(x, y, z, id);
    assertSameAsFresh(w, L, label + ' (placed)');
    w.set(x, y, z, prev);
    assertSameAsFresh(w, L, label + ' (removed)');
    assert.deepEqual(L.sky, start.sky, label + ': sky back to the start');
    assert.deepEqual(L.block, start.block, label + ': block back to the start');
  }
});

test('capping and opening a deep shaft over a lantern-lit cave', () => {
  const w = flatGround(small(), 24);
  fill(w, 6, 3, 6, 18, 7, 18, AIR);                   // cave
  fill(w, 12, 8, 12, 12, 23, 12, AIR);                // shaft, capped by the surface block at y = 24
  w.setRaw(8, 3, 8, LANTERN);
  const L = lit(w);
  wire(w, L);
  assert.equal(L.getSky(12, 7, 12), 0, 'capped');
  w.set(12, 24, 12, AIR);
  assert.equal(L.getSky(12, 3, 12), 15, 'open: straight down without loss');
  assert.equal(L.getSky(13, 3, 12), 14);
  assertSameAsFresh(w, L, 'opened');
  w.set(12, 24, 12, GLASS);
  assertSameAsFresh(w, L, 'glazed');
  assert.equal(L.getSky(12, 3, 12), 15, 'glass lets sky light through');
  w.set(12, 24, 12, STONE);
  assertSameAsFresh(w, L, 'capped again');
  assert.equal(L.getSky(12, 3, 12), 0);
  w.set(8, 3, 8, AIR);
  assertSameAsFresh(w, L, 'lantern taken');
  assert.equal(L.block.reduce((a, b) => a + b, 0), 0);
});

test('edits that do not change light report nothing', () => {
  const w = flatGround(small());
  const L = lit(w);
  const log = wire(w, L);
  w.set(5, 5, 5, TALL_GRASS);
  w.set(5, 5, 5, GLASS);
  w.set(5, 5, 5, AIR);
  w.set(5, 2, 5, DIRT);                               // stone -> dirt underground
  assert.deepEqual(log, [[], [], [], []]);
});

test('returned chunk keys include the neighbour chunk when light crosses x = 16', () => {
  const w = small();
  fill(w, 0, 0, 0, 31, 31, 31, STONE);
  fill(w, 4, 10, 8, 27, 10, 8, AIR);                  // sealed tunnel across the chunk border at x = 16
  const L = lit(w);
  const log = wire(w, L);
  w.set(13, 10, 8, LANTERN);
  const keys = new Set(log.pop());
  assert.ok(keys.has(w.chunkKey(0, 0)) && keys.has(w.chunkKey(1, 0)), 'both sides of the border: ' + [...keys]);
  assert.equal(L.getBlock(16, 10, 8), 12);
  assert.equal(keys.size, 2);

  // Light that stops at x = 15 still changes a cell the chunk across the border meshes against.
  const v = small();
  fill(v, 0, 0, 0, 31, 31, 31, STONE);
  fill(v, 4, 10, 8, 15, 10, 8, AIR);
  const M = lit(v);
  const vlog = wire(v, M);
  v.set(8, 10, 8, LANTERN);
  assert.deepEqual(new Set(vlog.pop()), new Set([v.chunkKey(0, 0), v.chunkKey(1, 0)]));
  v.set(6, 10, 8, STONE);                             // only cells in x 4..6 change: chunk 0 alone
  assert.deepEqual(vlog.pop(), [v.chunkKey(0, 0)]);
});

test('random edits always match a full recompute and report exactly the changed chunks', () => {
  // Odd sizes: partial chunks at the far edges, non power of two strides.
  const w = terrain(new World({ sx: 40, sy: 30, sz: 36, chunk: 16, sea: 11 }), 7);
  const L = lit(w);
  const log = wire(w, L);
  const r = rng(11);
  const palette = [AIR, AIR, AIR, AIR, STONE, STONE, DIRT, LEAVES, WATER, GLASS, LANTERN, TORCH, GLOW, DIAMOND_ORE, TALL_GRASS];
  let changed = 0;
  for (let n = 0; n < 500; n++) {
    const x = Math.floor(r() * w.sx), z = Math.floor(r() * w.sz);
    const y = r() < 0.7
      ? Math.max(0, Math.min(w.sy - 1, w.topY(x, z) - 6 + Math.floor(r() * 13)))
      : Math.floor(r() * w.sy);
    const id = palette[Math.floor(r() * palette.length)];
    const before = snap(L);
    if (!w.set(x, y, z, id)) continue;
    const label = `edit ${n}: ${id} at ${x},${y},${z}`;
    assertSameAsFresh(w, L, label);
    assert.deepEqual(new Set(log[log.length - 1]), expectedKeys(w, before, L), label + ': chunk keys');
    changed++;
  }
  assert.ok(changed > 400);
});

// ------------------------------------------------------------------ timing on a full-size world
test('timing: computeAll and edits on a full-size 256 x 80 x 256 world', async () => {
  const w = new World({ sx: 256, sy: 80, sz: 256, chunk: 16, sea: 26 }, 12345);
  let source = 'lane G generate()';
  try {
    const gen = await import('../src/world/gen.js');
    gen.generate(w, 12345);
  } catch (e) {
    source = 'test terrain (lane G gen.js not available: ' + String(e.message).split('\n')[0] + ')';
    w.data.fill(0);
    terrain(w, 5);
  }
  const L = createLight(w);
  L.computeAll();                                     // warm up the JIT, then time a clean run
  const t0 = performance.now();
  L.computeAll();
  const full = performance.now() - t0;
  wire(w, L);

  // Typical edits: place a block on the surface and take it back; break the surface block and put it back.
  const r = rng(99), times = [];
  for (let n = 0; n < 200; n++) {
    const x = 1 + Math.floor(r() * 254), z = 1 + Math.floor(r() * 254), t = w.topY(x, z);
    if (t < 1 || t + 2 >= w.sy) continue;
    const top = w.get(x, t, z);
    for (const [y, id, back] of [[t + 1, STONE, w.get(x, t + 1, z)], [t, AIR, top]]) {
      if (w.set(x, y, z, id)) times.push(L.stats.lastEditMs);
      if (w.set(x, y, z, back)) times.push(L.stats.lastEditMs);
    }
  }
  times.sort((a, b) => a - b);
  const median = times[times.length >> 1], p95 = times[Math.floor(times.length * 0.95)];

  // Worst case: open (and close) a deep shaft over a big cave.
  const cx = 128, cz = 128, top = w.topY(cx, cz);
  const room = new World({ sx: 256, sy: 80, sz: 256, chunk: 16, sea: 26 });
  room.data.set(w.data);
  room.recomputeTops();
  fill(room, cx - 12, 3, cz - 12, cx + 12, 9, cz + 12, AIR);
  fill(room, cx, 10, cz, cx, top - 1, cz, AIR);
  const R = createLight(room);
  R.computeAll();
  wire(room, R);
  room.set(cx, top, cz, AIR);
  const open = R.stats.lastEditMs, openCells = R.stats.lastEditCells;
  room.set(cx, top, cz, STONE);
  const close = R.stats.lastEditMs, closeCells = R.stats.lastEditCells;
  assertSameAsFresh(room, R, 'shaft closed again');

  console.log(`[light] world from ${source}`);
  console.log(`[light] computeAll ${full.toFixed(1)} ms for ${(w.sx * w.sy * w.sz / 1e6).toFixed(2)} M cells`);
  console.log(`[light] typical edit: median ${median.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, max ${times[times.length - 1].toFixed(3)} ms over ${times.length} edits`);
  console.log(`[light] deep shaft: open ${open.toFixed(2)} ms (${openCells} cells), close ${close.toFixed(2)} ms (${closeCells} cells), depth ${top - 3}`);
  // Budgets are 1.5 s, 4 ms and 20 ms in Chrome; the asserts leave room for a loaded machine.
  assert.ok(full < 3000, 'computeAll ' + full);
  assert.ok(median < 4, 'median edit ' + median);
  assert.ok(open < 40 && close < 40, `shaft ${open} / ${close}`);
});
