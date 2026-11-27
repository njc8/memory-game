// Flat mode (lane V1, phase 2): the multiplayer world.
// Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, configFor, parseLaunch } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, WATER } from '../src/world/blocks.js';
import { generate } from '../src/world/gen.js';
import { FLAT } from '../src/world/gen-flat.js';

const MULTI_SEED = configFor(parseLaunch('?mode=host')).creative.seed;
const SEEDS = [MULTI_SEED, 12345, 777];
const cache = new Map();
function flat(seed) {
  if (!cache.has(seed)) {
    const world = new World(CONFIG.world, seed);
    const res = generate(world, seed, { mode: 'flat' });
    cache.set(seed, { world, res });
  }
  return cache.get(seed);
}
function fnv(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return h >>> 0;
}
const G = FLAT.ground;
const PLANT = new Set(['oak_log', 'oak_leaves', 'birch_log', 'birch_leaves', 'tall_grass', 'flower_red', 'flower_yellow', 'flower_blue', 'flower_white'].map(k => BLOCK[k].id));

// The best of a few warm runs: the suite runs its files in parallel, so a single run (above all the first,
// cold one) can sit waiting behind another file's work and say nothing about generation itself.
function bestMs(runs, fn) {
  let best = Infinity;
  for (let i = 0; i < runs; i++) { const t0 = performance.now(); fn(); best = Math.min(best, performance.now() - t0); }
  return best;
}

test('flat mode is deterministic, quick, and sets the water level to the grass', () => {
  const { world, res } = flat(MULTI_SEED);
  let again;
  const ms = bestMs(3, () => { again = new World(CONFIG.world, MULTI_SEED); generate(again, MULTI_SEED, { mode: 'flat' }); });
  assert.equal(fnv(again.data), fnv(world.data));
  assert.notEqual(fnv(flat(777).world.data), fnv(world.data), 'the seed moves the detail');
  console.log('  flat generation took ' + Math.round(ms) + ' ms');
  assert.ok(ms < 600, 'took ' + ms + ' ms');
  assert.deepEqual(res.notes, []);
  assert.equal(res.info.mode, 'flat');
  assert.deepEqual(world.spawn, res.spawn);
  assert.equal(world.sea, G, 'the pond is the sea: breaking its bank lets water in');
  // the same World regenerated as the story island gets the island's sea back
  generate(again, 5, { mode: 'story' });
  assert.equal(again.sea, 26);
});

test('the ground is flat: grass at y 30 over soil, stone and deep stone, only plants above', () => {
  for (const seed of SEEDS) {
    const { world } = flat(seed);
    const { sx, sz, sy } = world;
    let grass = 0, other = 0;
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      const top = world.get(x, G, z);
      if (top === BLOCK.grass.id) grass++;
      else if (top === WATER || top === BLOCK.sand.id) other++;
      else assert.fail('seed ' + seed + ': ' + BLOCKS[top].key + ' at y 30 (' + x + ',' + z + ')');
      for (let y = G + 1; y < sy; y++) {
        const id = world.get(x, y, z);
        if (id !== AIR && !PLANT.has(id)) assert.fail('seed ' + seed + ': ' + BLOCKS[id].key + ' above the ground at ' + x + ',' + y + ',' + z);
      }
      if (top === BLOCK.grass.id) {
        for (let y = G - FLAT.soil; y < G; y++) assert.equal(world.get(x, y, z), BLOCK.dirt.id);
        for (let y = 1; y < G - FLAT.soil; y++) assert.equal(world.get(x, y, z), BLOCK.stone.id);
      }
      assert.equal(world.get(x, 0, z), BLOCK.deep_stone.id);
    }
    assert.ok(grass / (sx * sz) > 0.98, 'seed ' + seed + ': grass ' + grass);
    assert.ok(other > 100, 'seed ' + seed + ': a pond with its rim');
  }
});

test('you arrive in the middle, standing on grass in a clear lawn, looking at the pond', () => {
  for (const seed of SEEDS) {
    const { world, res } = flat(seed);
    const s = res.spawn, x = Math.floor(s.x), y = Math.floor(s.y), z = Math.floor(s.z);
    assert.ok(Math.abs(s.x - world.sx / 2) <= 1 && Math.abs(s.z - world.sz / 2) <= 1, 'in the middle');
    assert.equal(y, G + 1);
    assert.equal(world.get(x, y - 1, z), BLOCK.grass.id);
    assert.equal(world.get(x, y, z), AIR);
    assert.equal(world.get(x, y + 1, z), AIR);
    const LOGS = new Set([BLOCK.oak_log.id, BLOCK.birch_log.id, BLOCK.oak_leaves.id, BLOCK.birch_leaves.id]);
    for (let dz = -FLAT.lawn + 3; dz <= FLAT.lawn - 3; dz++) for (let dx = -FLAT.lawn + 3; dx <= FLAT.lawn - 3; dx++) {
      if (dx * dx + dz * dz > (FLAT.lawn - 3) ** 2) continue;
      for (let yy = G + 1; yy < G + 12; yy++) assert.ok(!LOGS.has(world.get(x + dx, yy, z + dz)), 'a tree on the spawn lawn');
    }
    const p = res.info.pond, dx = p.x + 0.5 - s.x, dz = p.z + 0.5 - s.z, d = Math.hypot(dx, dz);
    assert.ok(d >= 10 && d <= 25, 'pond ' + d + ' away');
    assert.ok((-Math.sin(s.yaw) * dx - Math.cos(s.yaw) * dz) / d > 0.97, 'looking at the pond');
  }
});

test('the pond holds its water: level with the grass, on a bed, never beside or above air', () => {
  for (const seed of SEEDS) {
    const { world, res } = flat(seed);
    const p = res.info.pond;
    let water = 0, deep = 0;
    for (let z = p.z - 25; z <= p.z + 25; z++) for (let x = p.x - 25; x <= p.x + 25; x++) for (let y = G - 4; y <= G + 1; y++) {
      if (world.get(x, y, z) !== WATER) continue;
      water++;
      assert.ok(y <= world.sea, 'water above the water level');
      if (y <= G - 2) deep++;
      for (const [ddx, ddy, ddz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
        assert.notEqual(world.get(x + ddx, y + ddy, z + ddz), AIR, 'water next to air at ' + x + ',' + y + ',' + z);
      }
    }
    let total = 0;
    for (let i = 0; i < world.data.length; i++) if (world.data[i] === WATER) total++;
    assert.equal(total, water, 'one pond, nothing else');
    assert.equal(water, p.water);
    assert.ok(water >= 60 && deep >= 8, 'seed ' + seed + ': water ' + water + ', 3 deep ' + deep);
  }
});

test('copses of oak and birch, flowers of every colour, and tall grass dress the lawn', () => {
  for (const seed of SEEDS) {
    const { world, res } = flat(seed);
    const { sx, sz } = world;
    const trunks = { [BLOCK.oak_log.id]: 0, [BLOCK.birch_log.id]: 0 }, colours = new Set();
    let tall = 0, open = 0;
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      const above = world.get(x, G + 1, z);
      if (above in trunks) {
        trunks[above]++;
        assert.equal(world.get(x, G, z), BLOCK.grass.id, 'trunk on grass');
        assert.ok(x >= FLAT.edge && z >= FLAT.edge && x < sx - FLAT.edge && z < sz - FLAT.edge, 'clear of the edge');
      }
      if (world.get(x, G, z) !== BLOCK.grass.id) continue;
      if (above === AIR || above === BLOCK.tall_grass.id) { open++; if (above === BLOCK.tall_grass.id) tall++; }
      if (BLOCKS[above].key.startsWith('flower_')) colours.add(above);
    }
    const oaks = trunks[BLOCK.oak_log.id], birches = trunks[BLOCK.birch_log.id];
    assert.ok(oaks >= 40 && birches >= 15 && oaks + birches <= 600, 'seed ' + seed + ': oaks ' + oaks + ', birches ' + birches);
    assert.deepEqual(res.info.trees, { oak: oaks, birch: birches });
    assert.equal(colours.size, 4, 'all four flower colours');
    assert.ok(tall / open > 0.05 && tall / open < 0.2, 'tall grass share ' + (tall / open).toFixed(3));
  }
});
