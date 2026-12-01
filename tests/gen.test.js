// World generation (lane G): determinism, speed, water, caves, ores, the old house, the yard and the plants.
// Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, WATER } from '../src/world/blocks.js';
import { generate } from '../src/world/gen.js';

const SEED = 12345;
// Twelve islands for what story mode leans on: the same world every time, and the first view of the house.
const SEEDS = [SEED, 777, 31337, 1, 42, 321, 463, 5481, 5740, 7516, 9000, 20260];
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

test('twelve islands: the same seed gives the same bytes, the same old house, chests and rubble', () => {
  for (const seed of SEEDS) {
    const a = gen(seed), b = new World(CONFIG.world, seed), rb = generate(b, seed);
    assert.equal(fnv(b.data), fnv(a.world.data), 'seed ' + seed);
    assert.deepEqual(rb.house, a.res.house, 'seed ' + seed + ': the house');
    assert.deepEqual(rb.chests, a.res.chests, 'seed ' + seed + ': the chests');
    assert.deepEqual(rb.mine, a.res.mine, 'seed ' + seed + ': the mine and its rubble');
    assert.equal(rb.mine.rubble.length, 2);
  }
});

test('generation fits the 2.5 s budget', () => {
  gen(SEED);
  // the better of two warm runs: the suite runs its files in parallel, so one run can wait behind another file
  let ms = Infinity;
  for (let i = 0; i < 2; i++) {
    const world = new World(CONFIG.world, 4242);
    const t0 = performance.now();
    generate(world, 4242);
    ms = Math.min(ms, performance.now() - t0);
  }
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

// The yard point: the island's spawn, where story mode first puts you (tests/gen-story.test.js).
test('the yard point is standable and looks straight at the cabin', () => {
  for (const seed of SEEDS) {
    const { world, res } = gen(seed);
    const s = res.yard, x = Math.floor(s.x), y = Math.floor(s.y), z = Math.floor(s.z);
    assert.ok(solid(world, x, y - 1, z), 'solid ground under the yard point');
    assert.equal(world.get(x, y, z), AIR);
    assert.equal(world.get(x, y + 1, z), AIR);
    const c = res.info.cabin;
    const dx = c.x + 0.5 - s.x, dz = c.z + 0.5 - s.z, d = Math.hypot(dx, dz);
    assert.ok(d >= 8 && d <= 11, 'yard point ' + d + ' from the cabin');
    assert.ok(-Math.sin(s.yaw) * dx / d - Math.cos(s.yaw) * dz / d > 0.97, 'yaw faces the cabin');
    // line of sight from the eye to the cabin's middle: the first solid block belongs to the cabin
    const ex = s.x, ey = s.y + 1.62, ez = s.z, tx = c.x + 0.5, ty = c.y + 2.5, tz = c.z + 0.5;
    let hit = null;
    for (let t = 0; t <= 1 && !hit; t += 0.005) {
      const px = Math.floor(ex + (tx - ex) * t), py = Math.floor(ey + (ty - ey) * t), pz = Math.floor(ez + (tz - ez) * t);
      if (solid(world, px, py, pz)) hit = { px, py, pz };
    }
    assert.ok(hit, 'the ray reaches the cabin');
    // the house itself, or what has fallen or grown against its walls (one block out)
    assert.ok(Math.abs(hit.px - c.x) <= 3 && Math.abs(hit.pz - c.z) <= 3, 'first thing seen is the cabin: ' + JSON.stringify(hit));
  }
});

// The cabin is the kid's old house, eleven years on (its repair list and reach are in tests/gen-story.test.js).
test('the old house holds a crafting table and a chest under what is left of a brick roof, and no torch', () => {
  const { world, res } = gen();
  const c = res.info.cabin;
  const inside = key => {
    for (let y = c.y + 1; y <= c.y + 3; y++) for (let z = c.z - 1; z <= c.z + 1; z++) for (let x = c.x - 1; x <= c.x + 1; x++) {
      if (world.get(x, y, z) === BLOCK[key].id) return true;
    }
    return false;
  };
  assert.ok(inside('crafting_table') && inside('chest') && !inside('torch'));
  // the roof's lowest layer still covers the side that stands; the steps above it are down to stray bricks
  for (const [dx, dz] of [[-2, -2], [-1, -1], [0, 0], [-2, 0], [0, -2]]) assert.equal(world.get(c.x + dx, c.y + 4, c.z + dz), BLOCK.bricks.id);
  assert.equal(world.get(c.x + 1, c.y + 4, c.z + 1), AIR, 'the roof has fallen in at the south-east');
  let above = 0;
  for (let y = c.y + 5; y <= c.y + 8; y++) for (let z = c.z - 3; z <= c.z + 3; z++) for (let x = c.x - 3; x <= c.x + 3; x++) if (world.get(x, y, z) === BLOCK.bricks.id) above++;
  assert.ok(above >= 4 && above <= 6, 'stray bricks above the lowest roof layer: ' + above);
  assert.equal(world.get(c.x, c.y + 7, c.z), AIR, 'the roof\'s top block is gone');
  assert.equal(world.get(c.x + 2, c.y + 1, c.z), AIR, 'door gap');
  assert.equal(world.get(c.x + 2, c.y + 2, c.z), AIR, 'door gap');
  // three log corners stand whole; the one by the door is a stump
  for (const [dx, dz] of [[2, -2], [-2, 2], [-2, -2]]) for (let h = 1; h <= 3; h++) assert.equal(world.get(c.x + dx, c.y + h, c.z + dz), BLOCK.oak_log.id, 'log corner');
  assert.equal(world.get(c.x + 2, c.y + 1, c.z + 2), BLOCK.oak_log.id, 'the stump');
  assert.equal(world.get(c.x + 2, c.y + 2, c.z + 2), AIR, 'the fallen corner');
  // a single fallen oak log by the door and the corner, with nothing burning on it
  const t = c.log;
  assert.ok(Math.hypot(t.x - c.door.x, t.z - c.door.z) <= 4, 'the log near the door');
  assert.equal(world.get(t.x, t.y, t.z), BLOCK.oak_log.id);
  assert.equal(world.get(t.x, t.y + 1, t.z), AIR, 'no torch on it');
  assert.ok(BLOCKS[world.get(t.x, t.y - 1, t.z)].solid && world.get(t.x, t.y - 1, t.z) !== BLOCK.oak_log.id, 'a single log');
  let hay = 0;
  for (let y = c.y + 1; y <= c.y + 3; y++) for (let z = c.z - 6; z <= c.z + 6; z++) for (let x = c.x - 6; x <= c.x + 6; x++) if (world.get(x, y, z) === BLOCK.hay_bale.id) hay++;
  assert.ok(hay >= 2 && hay <= 3, 'hay bales ' + hay);
});

test('a worn path leads from the door to the lake shore', () => {
  for (const seed of [SEED, 777, 31337]) {
    const { world, res } = gen(seed);
    const c = res.info.cabin, paths = [];
    for (let z = c.z - 40; z <= c.z + 10; z++) for (let x = c.x - 5; x <= c.x + 50; x++) {
      if (world.get(x, world.topY(x, z), z) === BLOCK.path.id) paths.push([x, z]);
    }
    // the first step sits under the roof's eave, so look at yard height there
    assert.equal(world.get(c.door.x + 1, c.y, c.door.z), BLOCK.path.id, 'the path starts at the door');
    const byWater = paths.some(([x, z]) => {
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (world.get(x + dx, world.sea, z + dz) === WATER) return true;
      return false;
    });
    assert.ok(byWater && paths.length >= 10, 'seed ' + seed + ': the path reaches the lake (' + paths.length + ' blocks)');
  }
});

test('no lanterns, and no written notes but the kid\'s sign in the old mine', () => {
  for (const seed of [SEED, 777, 31337]) {
    const { world, res } = gen(seed);
    const s = res.mine.sign;
    assert.deepEqual(res.notes, [{ x: s.x, y: s.y, z: s.z, text: 'DONT TELL ANYONE', by: 'you' }]);
    const L = BLOCK.lantern.id;
    let lanterns = 0;
    for (let i = 0; i < world.data.length; i++) if (world.data[i] === L) lanterns++;
    assert.equal(lanterns, 0, 'seed ' + seed);
  }
});

test('stone outcrops near spawn show coal and iron to the sky', () => {
  for (const seed of [SEED, 777, 31337]) {
    const { world, res } = gen(seed);
    const s = res.spawn;
    const seen = { coal_ore: 0, iron_ore: 0 };
    for (let z = Math.floor(s.z) - 30; z <= s.z + 30; z++) for (let x = Math.floor(s.x) - 30; x <= s.x + 30; x++) {
      if (Math.hypot(x - s.x, z - s.z) > 30) continue;
      for (let y = 26; y < 45; y++) {
        const key = BLOCKS[world.get(x, y, z)].key;
        if (!(key in seen)) continue;
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
          if (world.get(x + dx, y + dy, z + dz) === AIR && world.topY(x + dx, z + dz) < y + dy) { seen[key]++; break; }
        }
      }
    }
    assert.ok(seen.coal_ore >= 2 && seen.iron_ore >= 1, 'seed ' + seed + ' ' + JSON.stringify(seen));
    assert.ok(res.info.boulders.length >= 3 && res.info.boulders.length <= 4);
  }
});

test('trees grow by region, on soil, clear of the cabin and spawn', () => {
  for (const seed of [SEED, 777]) {
    const { world, res } = gen(seed);
    const c = res.info.cabin, s = res.spawn, t = c.log, ivy = new Set(c.ivy.map(k => k.x + ',' + k.y + ',' + k.z));
    const LOGS = new Set([BLOCK.oak_log.id, BLOCK.birch_log.id, BLOCK.pine_log.id]);
    const LEAVES = new Set([BLOCK.oak_leaves.id, BLOCK.birch_leaves.id, BLOCK.pine_leaves.id]);
    const fromCabin = (x, z) => Math.max(Math.abs(x - c.x) - 2, Math.abs(z - c.z) - 2, 0);
    const trunks = { [BLOCK.oak_log.id]: [], [BLOCK.birch_log.id]: [], [BLOCK.pine_log.id]: [] };
    for (let z = 0; z < world.sz; z++) for (let x = 0; x < world.sx; x++) {
      for (let y = world.sea; y < world.sy; y++) {
        const id = world.get(x, y, z);
        // (the ivy on the old house is leaves with no trunk: tests/gen-story.test.js)
        if (LEAVES.has(id) && !ivy.has(x + ',' + y + ',' + z)) assert.ok(fromCabin(x, z) >= 8, 'leaves ' + fromCabin(x, z) + ' from the cabin');
        if (!LOGS.has(id) || LOGS.has(world.get(x, y - 1, z))) continue;
        if (fromCabin(x, z) === 0 || (x === t.x && z === t.z)) continue;   // the house's corners and the log by its door
        const below = world.get(x, y - 1, z);
        assert.ok(below === BLOCK.grass.id || below === BLOCK.dirt.id, 'trunk on ' + BLOCKS[below].key);
        assert.ok(fromCabin(x, z) >= 8 && Math.hypot(x + 0.5 - s.x, z + 0.5 - s.z) >= 4, 'tree too close at ' + x + ',' + z);
        trunks[id].push([x, z]);
      }
    }
    const mid = world.sx / 2;
    const near = (list, dx, dz, r) => list.filter(([x, z]) => Math.hypot(x - mid - dx, z - mid - dz) <= r).length;
    const oaks = trunks[BLOCK.oak_log.id], birches = trunks[BLOCK.birch_log.id], pines = trunks[BLOCK.pine_log.id];
    assert.ok(near(oaks, -34, 28, 22) >= 40, 'oak forest: ' + near(oaks, -34, 28, 22));
    assert.ok(near(birches, 36, 30, 18) >= 15, 'birch grove: ' + near(birches, 36, 30, 18));
    assert.ok(near(pines, -46, -42, 40) >= 20, 'highland pines: ' + near(pines, -46, -42, 40));
    const meadowTrees = near(oaks, 0, 0, 22) + near(birches, 0, 0, 22) + near(pines, 0, 0, 22);
    assert.ok(meadowTrees >= 2 && meadowTrees <= 30, 'meadow trees: ' + meadowTrees);
  }
});

test('flowers, tall grass and pumpkin patches dress the land', () => {
  const { world } = gen();
  const mid = world.sx / 2;
  const F = [BLOCK.flower_red.id, BLOCK.flower_yellow.id, BLOCK.flower_blue.id, BLOCK.flower_white.id];
  const colours = new Set();
  let grassTops = 0, tall = 0;
  for (let z = mid - 22; z <= mid + 22; z++) for (let x = mid - 22; x <= mid + 22; x++) {
    if (Math.hypot(x - mid, z - mid) > 22) continue;
    const t = world.topY(x, z);
    if (world.get(x, t, z) !== BLOCK.grass.id) continue;
    const above = world.get(x, t + 1, z);
    if (F.includes(above)) colours.add(above);
    if (above === AIR || above === BLOCK.tall_grass.id) { grassTops++; if (above === BLOCK.tall_grass.id) tall++; }
  }
  assert.equal(colours.size, 4, 'all four flower colours in the meadow');
  assert.ok(tall / grassTops > 0.1 && tall / grassTops < 0.22, 'tall grass share ' + (tall / grassTops).toFixed(3));
  let pumpkins = 0;
  for (let z = mid - 10; z <= mid + 75; z++) for (let x = mid - 80; x <= mid + 5; x++) for (let y = 27; y < 50; y++) {
    if (world.get(x, y, z) === BLOCK.pumpkin.id) pumpkins++;
  }
  assert.ok(pumpkins >= 6, 'pumpkins at the forest edge: ' + pumpkins);
});
