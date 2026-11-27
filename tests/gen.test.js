// World generation (lane G): determinism, speed, water, caves, ores, the cabin, spawn and the memories.
// Run with `node --test tests/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, WATER } from '../src/world/blocks.js';
import { generate } from '../src/world/gen.js';

const SEED = 12345;
const cache = new Map();
function gen(seed = SEED) {
  if (!cache.has(seed)) {
    const world = new World(CONFIG.world, seed);
    const t0 = performance.now();
    const res = generate(world, seed);
    cache.set(seed, { world, res, ms: performance.now() - t0 });
  }
  return cache.get(seed);
}
function fnv(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return h >>> 0;
}
const solid = (w, x, y, z) => BLOCKS[w.get(x, y, z)].solid;

test('the same seed gives the same bytes, a different seed a different island', () => {
  const a = gen(SEED).world, b = new World(CONFIG.world, SEED);
  generate(b, SEED);
  assert.equal(fnv(a.data), fnv(b.data));
  assert.notEqual(fnv(gen(777).world.data), fnv(a.data));
});

test('generation fits the 2.5 s budget', () => {
  gen(SEED);
  const world = new World(CONFIG.world, 4242);
  const t0 = performance.now();
  generate(world, 4242);
  const ms = performance.now() - t0;
  console.log('  generation took ' + Math.round(ms) + ' ms');
  assert.ok(ms < 2500, 'took ' + ms + ' ms');
});

test('deep stone floors the world', () => {
  const { world } = gen();
  for (let z = 0; z < world.sz; z += 7) for (let x = 0; x < world.sx; x += 7) assert.equal(world.get(x, 0, z), BLOCK.deep_stone.id);
});

test('water only at or below sea level, never resting on or beside air', () => {
  for (const seed of [SEED, 777]) {
    const { world } = gen(seed);
    const { sx, sy, sz, sea } = world;
    let bad = 0, above = 0;
    for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      if (world.get(x, y, z) !== WATER) continue;
      if (y > sea) { above++; continue; }
      for (const [dx, dy, dz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= sx || zz >= sz) continue;
        if (world.get(xx, y + dy, zz) === AIR) bad++;
      }
    }
    assert.equal(above, 0, 'water above sea level');
    assert.equal(bad, 0, 'water next to or above air (seed ' + seed + ')');
  }
});

test('the regions are where the layout puts them', () => {
  const { world } = gen();
  const c = world.sx / 2;
  // the lake holds water, the sea reaches every corner, the mountain is tall and snowy
  assert.equal(world.get(c + 28, world.sea, c - 26), WATER);
  for (const [x, z] of [[2, 2], [253, 2], [2, 253], [253, 253]]) assert.equal(world.get(x, world.sea, z), WATER);
  let peak = 0, snow = 0;
  for (let z = c - 80; z < c; z++) for (let x = c - 90; x < c; x++) {
    const t = world.topY(x, z);
    peak = Math.max(peak, t);
    if (world.get(x, t, z) === BLOCK.snow.id) snow++;
  }
  assert.ok(peak >= 60 && peak <= 72, 'peak ' + peak);
  assert.ok(snow > 30, 'snow ' + snow);
  // the meadow is gentle, 30-34 (a cave mouth may dip below; trees and boulders may stand above)
  let inRange = 0, all = 0;
  for (let z = c - 22; z <= c + 22; z++) for (let x = c - 22; x <= c + 22; x++) {
    if ((x - c) ** 2 + (z - c) ** 2 > 22 * 22) continue;
    let t = world.topY(x, z);
    while (t > 0 && !['grass', 'dirt', 'path', 'sand'].includes(BLOCKS[world.get(x, t, z)].key) && t > 20) t--;
    all++;
    if (t >= 30 && t <= 34) inRange++;
  }
  assert.ok(inRange / all > 0.95, 'meadow in 30-34: ' + inRange + '/' + all);
});

// A mouth is real if air starts below the old surface at the site and leads, through air, to a
// cave covered by rock at least 8 blocks below the surface.
function mouthIsReal(world, m) {
  const seen = new Set(), queue = [];
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (let y = m.y - 2; y <= m.y; y++) {
    if (world.get(m.x + dx, y, m.z + dz) === AIR) queue.push([m.x + dx, y, m.z + dz]);
  }
  while (queue.length && seen.size < 40000) {
    const [x, y, z] = queue.pop(), k = (y * 256 + z) * 256 + x;
    if (seen.has(k)) continue;
    seen.add(k);
    if (y <= m.y - 8 && world.topY(x, z) > y + 2) return true;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const xx = x + dx, yy = y + dy, zz = z + dz;
      if (yy > m.y || Math.abs(xx - m.x) > 60 || Math.abs(zz - m.z) > 60) continue;
      if (world.get(xx, yy, zz) === AIR && !seen.has((yy * 256 + zz) * 256 + xx)) queue.push([xx, yy, zz]);
    }
  }
  return false;
}

test('cave mouths open near spawn: three within 45 blocks, one within 20', () => {
  for (const seed of [SEED, 777, 31337]) {
    const { world, res } = gen(seed);
    const real = res.info.mouths.filter(m => mouthIsReal(world, m));
    const near = real.filter(m => m.d <= 45), close = real.filter(m => m.d <= 20);
    assert.ok(near.length >= 3, 'seed ' + seed + ': ' + JSON.stringify(res.info.mouths));
    assert.ok(close.length >= 1, 'seed ' + seed + ': nothing within 20');
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      assert.ok(Math.hypot(near[i].x - near[j].x, near[i].z - near[j].z) >= 8, 'mouths too close');
    }
  }
});

function oreScan(world) {
  const ids = { coal_ore: BLOCK.coal_ore.id, iron_ore: BLOCK.iron_ore.id, gold_ore: BLOCK.gold_ore.id, diamond_ore: BLOCK.diamond_ore.id };
  const count = {}, maxY = {};
  for (const k in ids) { count[k] = 0; maxY[k] = -1; }
  const byId = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
  for (let y = 0; y < world.sy; y++) for (let z = 0; z < world.sz; z++) for (let x = 0; x < world.sx; x++) {
    const k = byId[world.get(x, y, z)];
    if (k) { count[k]++; if (y > maxY[k]) maxY[k] = y; }
  }
  return { count, maxY };
}

test('ores are abundant and sit at their depths', () => {
  for (const seed of [SEED, 777, 31337]) {
    const { world } = gen(seed);
    const { count, maxY } = oreScan(world);
    assert.ok(count.coal_ore >= 1500, 'coal ' + count.coal_ore);
    assert.ok(count.iron_ore >= 900, 'iron ' + count.iron_ore);
    assert.ok(count.gold_ore >= 250, 'gold ' + count.gold_ore);
    assert.ok(count.diamond_ore >= 120, 'diamond ' + count.diamond_ore);
    assert.ok(maxY.coal_ore < 67, 'coal at ' + maxY.coal_ore);   // y < 62, plus the mountain's cliff faces
    assert.ok(maxY.iron_ore < 48, 'iron at ' + maxY.iron_ore);
    assert.ok(maxY.gold_ore < 32, 'gold at ' + maxY.gold_ore);
    assert.ok(maxY.diamond_ore < 22, 'diamond at ' + maxY.diamond_ore);
  }
});

test('at least ten diamond veins show in cave walls', () => {
  const { world } = gen();
  const D = BLOCK.diamond_ore.id, seen = new Set();
  const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  let showing = 0;
  for (let y = 1; y < 22; y++) for (let z = 0; z < world.sz; z++) for (let x = 0; x < world.sx; x++) {
    const k = (y * 256 + z) * 256 + x;
    if (world.get(x, y, z) !== D || seen.has(k)) continue;
    let touches = false;
    const stack = [[x, y, z]];
    seen.add(k);
    while (stack.length) {
      const [cx, cy, cz] = stack.pop();
      for (const [dx, dy, dz] of N) {
        const xx = cx + dx, yy = cy + dy, zz = cz + dz, id = world.get(xx, yy, zz);
        if (id === AIR && yy > 0 && xx >= 0 && zz >= 0 && xx < world.sx && zz < world.sz) touches = true;
        const kk = (yy * 256 + zz) * 256 + xx;
        if (id === D && !seen.has(kk)) { seen.add(kk); stack.push([xx, yy, zz]); }
      }
    }
    if (touches) showing++;
  }
  assert.ok(showing >= 10, 'diamond veins touching cave air: ' + showing);
});
