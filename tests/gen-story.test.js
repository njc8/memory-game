// Story mode's island: the paper block (kept: block ids never move), the open yard where you arrive with
// the kid's old chest standing on its grass (docs/STORY.md "Your own house": there is no house on the
// island any more, chapter 3 builds your own), what the story's chests hold, and the yard point.
// Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, breakInfo } from '../src/world/blocks.js';
import { raycastVoxels } from '../src/world/raycast.js';
import { items } from '../src/items/items.js';
import { nearestTree } from '../src/story/route.js';
import { generate } from '../src/world/gen.js';
import { OLD_CHEST, LAWN } from '../src/world/gen-story.js';
import { YARD_FROM_CABIN } from '../src/world/gen-places.js';

const SEEDS = [12345, 777, 31337, 1, 42, 321, 463, 5481, 5740, 7516, 9000, 20260];
// One test per seed, so a sweep over many seeds lists every seed that fails.
const eachSeed = (name, fn) => { for (const seed of SEEDS) test(name + ' (seed ' + seed + ')', () => fn(seed)); };
const cache = new Map();
function story(seed) {
  if (!cache.has(seed)) {
    const world = new World(CONFIG.world, seed);
    cache.set(seed, { world, res: generate(world, seed, { mode: 'story' }) });
  }
  return cache.get(seed);
}
const solid = (w, x, y, z) => BLOCKS[w.get(x, y, z)].solid;
const key = o => o.x + ',' + o.y + ',' + o.z;
const EYE = CONFIG.player.eye;
const PLANTS = new Set(BLOCKS.filter(b => b && b.render === 'cross').map(b => b.id));
// Feet in this cell: ground under it and room for a 1.8-block body.
const stand = (w, x, y, z) => solid(w, x, y - 1, z) && !solid(w, x, y, z) && !solid(w, x, y + 1, z);

test('paper is block 55: a white stack, quick by hand, remembers nothing, never an item', () => {
  const p = BLOCKS[55];
  assert.equal(p, BLOCK.paper);
  assert.equal(p.name, 'Paper Stack');
  assert.equal(p.render, 'cube');
  assert.ok(p.opaque && p.solid && p.breakable);
  assert.equal(p.hardness, 0.2);
  assert.equal(p.tool, null);
  assert.deepEqual(p.drops, []);
  assert.equal(p.category, 'furniture');
  assert.deepEqual(breakInfo(p, null), { time: 0.2, harvest: true });
  assert.deepEqual(breakInfo(p, { type: 'pickaxe', tier: 4 }), { time: 0.2, harvest: true });
  // white: every channel of every face colour is light
  for (const face of ['top', 'side', 'bottom']) {
    const hex = p.colors[face];
    for (let k = 1; k < 7; k += 2) assert.ok(parseInt(hex.slice(k, k + 2), 16) >= 0xe0, face + ' ' + hex);
  }
  // the ids before it are untouched
  assert.equal(BLOCKS[54].key, 'sign');
  assert.equal(BLOCKS[53].key, 'deep_stone');
  assert.equal(items.get('paper'), null, 'paper is never an item');
});

test('story is the default mode and returns its places', () => {
  const { world, res } = story(12345);
  const plain = new World(CONFIG.world, 12345);
  const res2 = generate(plain, 12345);
  let same = true;
  for (let i = 0; i < world.data.length && same; i++) same = world.data[i] === plain.data[i];
  assert.ok(same, 'generate(world, seed) builds the story island');
  assert.deepEqual(res2.spawn, res.spawn);
  assert.deepEqual(res2.oldChest, res.oldChest, 'the same seed sets the chest down in the same place');
  assert.deepEqual(res2.chests, res.chests);
  assert.deepEqual(res2.info.yard, res.info.yard);
  assert.deepEqual(res.notes.map(n => n.text), ['DONT TELL ANYONE'], 'the one generated note is the kid\'s sign');
  for (const k of ['spawn', 'oldChest', 'chests', 'yard', 'mine', 'meadowDesk']) assert.ok(res[k], 'returns ' + k);
  for (const k of ['house', 'cabin', 'desk', 'papers', 'flower']) assert.equal(res[k], undefined, 'no old house and no prologue: ' + k);
  assert.equal(res.info.mode, 'story');
  assert.equal(world.genInfo.story.oldChest, res.oldChest);
  assert.equal(world.genInfo.story.house, undefined);
  assert.equal(world.genInfo.story.cabin, undefined);
  assert.throws(() => generate(new World(CONFIG.world, 1), 1, { mode: 'moon' }), /unknown world mode/);
  const flat = generate(new World(CONFIG.world, 5), 5, { mode: 'flat' });
  assert.equal(flat.oldChest, undefined, 'the flat world has no old chest');
  assert.equal(flat.chests, undefined, 'and no filled chests');
});

eachSeed('places.oldChest: the kid\'s chest stands on the yard\'s grass, a short walk from the yard point', seed => {
  const { world, res } = story(seed), o = res.oldChest, c = res.info.cabin;
  assert.deepEqual(Object.keys(o).sort(), ['x', 'y', 'z']);
  for (const a of ['x', 'y', 'z']) assert.ok(Number.isInteger(o[a]), a);
  assert.deepEqual([o.x - c.x, o.y - c.y, o.z - c.z], [OLD_CHEST.dx, 1, OLD_CHEST.dz], 'in the yard, one above its grass');
  assert.equal(world.get(o.x, o.y, o.z), BLOCK.chest.id);
  assert.equal(world.get(o.x, o.y - 1, o.z), BLOCK.grass.id, 'on the grass');
  assert.equal(world.get(o.x, o.y + 1, o.z), AIR, 'under the open sky');
  assert.equal(world.topY(o.x, o.z), o.y);
  const d = Math.hypot(o.x + 0.5 - res.yard.x, o.z + 0.5 - res.yard.z);
  assert.ok(d >= 5 && d <= 10, 'a short walk from the yard point: ' + d);
  // the two flowers grown up against it are on its far side from the yard point
  for (const [dx, dz] of [[-1, 0], [-1, -1]]) {
    const id = world.get(o.x + dx, o.y, o.z + dz);
    assert.ok(id === AIR || PLANTS.has(id), 'a flower or nothing');
  }
  for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [0, -1], [1, -1], [-1, 1]]) assert.equal(world.get(o.x + dx, o.y, o.z + dz), AIR, 'clear on the side you come from');
});

eachSeed('room to build: the lawn between the yard point and the chest is level, open grass, and nothing grows on it', seed => {
  const { world, res } = story(seed), c = res.info.cabin, o = res.oldChest, lawn = res.info.yard;
  assert.deepEqual([lawn.x0, lawn.z0, lawn.x1, lawn.z1], [c.x + LAWN.dx0, c.z + LAWN.dz0, c.x + LAWN.dx1, c.z + LAWN.dz1]);
  const flowers = new Set([[-1, 0], [-1, -1]].map(([dx, dz]) => (o.x + dx) + ',' + (o.z + dz)));
  for (let z = lawn.z0; z <= lawn.z1; z++) for (let x = lawn.x0; x <= lawn.x1; x++) {
    let y = world.sy - 1;
    while (y > 0 && world.get(x, y, z) === AIR) y--;
    if (PLANTS.has(world.get(x, y, z))) assert.ok(flowers.has(x + ',' + z), 'seed ' + seed + ': a plant on the lawn at ' + [x, y, z]);
  }
  // a 7 x 7 square of level grass with nothing on it lies between them, so a little house fits there
  const yx = Math.floor(res.yard.x), yz = Math.floor(res.yard.z);
  let fits = null;
  for (let z0 = o.z; z0 + 6 <= yz && !fits; z0++) for (let x0 = lawn.x0; x0 + 6 <= lawn.x1 && !fits; x0++) {
    let ok = true;
    for (let z = z0; z <= z0 + 6 && ok; z++) for (let x = x0; x <= x0 + 6 && ok; x++) {
      ok = world.get(x, c.y, z) === BLOCK.grass.id && world.get(x, c.y + 1, z) === AIR && world.get(x, c.y + 2, z) === AIR;
    }
    if (ok) fits = { x0, z0 };
  }
  assert.ok(fits, 'seed ' + seed + ': no 7 x 7 of open grass between the yard point and the chest');
});

eachSeed('the chest is easy to click from the yard: from where you walk up to it, the view ray meets it first', seed => {
  const { world, res } = story(seed), o = res.oldChest;
  // standing one or two blocks to the south or the east of it (the yard point's side), looking at its top or its side
  let tried = 0;
  for (const [dx, dz] of [[0, 2], [0, 1], [1, 2], [2, 0], [1, 0], [2, 2]]) {
    const s = { x: o.x + dx, y: o.y, z: o.z + dz };
    if (!stand(world, s.x, s.y, s.z)) continue;
    tried++;
    const eye = { x: s.x + 0.5, y: s.y + EYE, z: s.z + 0.5 };
    for (const ty of [0.5, 0.95]) {
      const d = { x: o.x + 0.5 - eye.x, y: o.y + ty - eye.y, z: o.z + 0.5 - eye.z };
      const hit = raycastVoxels(world, eye, d, CONFIG.player.reach, id => id !== AIR);
      assert.ok(hit && key(hit) === key(o), 'seed ' + seed + ': from ' + key(s) + ' you see ' + (hit ? BLOCKS[hit.id].key : 'nothing'));
    }
  }
  assert.ok(tried >= 4, 'room to stand round it: ' + tried);
});

eachSeed('a short walk on foot from the yard point to the chest', seed => {
  const { world, res } = story(seed), o = res.oldChest;
  const start = [Math.floor(res.yard.x), res.yard.y, Math.floor(res.yard.z)];
  const seen = new Map([[start.join(), 0]]), queue = [start];
  let steps = -1;
  while (queue.length && steps < 0) {
    const [x, y, z] = queue.shift(), d = seen.get([x, y, z].join());
    if (Math.abs(x - o.x) + Math.abs(z - o.z) === 1 && Math.abs(y - o.y) <= 1) { steps = d; break; }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1, -1]) {
      const n = [x + dx, y + dy, z + dz];
      if (seen.has(n.join()) || !stand(world, ...n) || d > 30) continue;
      if (dy === 1 && solid(world, x, y + 2, z)) continue;
      seen.set(n.join(), d + 1);
      queue.push(n);
    }
  }
  assert.ok(steps > 0 && steps <= 14, 'seed ' + seed + ': steps to the chest ' + steps);
});

eachSeed('no torch burns in or near the yard: none within 8 blocks', seed => {
  const { world, res } = story(seed), c = res.info.cabin;
  const LIGHTS = new Set(BLOCKS.filter(b => b && b.emit > 0).map(b => b.id));
  assert.ok(LIGHTS.has(BLOCK.torch.id) && LIGHTS.has(BLOCK.lantern.id));
  // 8 blocks out from where the kid's walls stood on every side, from 8 under the yard up to the sky (the
  // kid's mine, deep under the meadow, keeps its torches farther off than that): the only light in the
  // yard is the one you put in your own house
  for (let y = c.y - 8; y < world.sy; y++) for (let z = c.z - 10; z <= c.z + 10; z++) for (let x = c.x - 10; x <= c.x + 10; x++) {
    assert.ok(!LIGHTS.has(world.get(x, y, z)), 'seed ' + seed + ': a ' + BLOCKS[world.get(x, y, z)].key + ' at ' + [x, y, z]);
  }
  for (const t of res.mine.torches) assert.ok(Math.max(Math.abs(t.x - c.x) - 2, Math.abs(t.z - c.z) - 2, c.y - t.y) > 8, 'a mine torch near the yard');
  let paper = 0;
  for (let i = 0; i < world.data.length; i++) if (world.data[i] === BLOCK.paper.id) paper++;
  assert.equal(paper, 0, 'seed ' + seed + ': no paper desk');
});

eachSeed('places.chests: the kid\'s torch in the old chest in the yard, the kid\'s diamond in the mine\'s, each there once', seed => {
  const { world, res } = story(seed);
  assert.deepEqual(res.chests, [
    { x: res.oldChest.x, y: res.oldChest.y, z: res.oldChest.z, items: ['torch'], once: true },
    { x: res.mine.chest.x, y: res.mine.chest.y, z: res.mine.chest.z, items: ['diamond'], once: true },
  ]);
  let chests = 0;
  for (let i = 0; i < world.data.length; i++) if (world.data[i] === BLOCK.chest.id) chests++;
  assert.equal(chests, 2, 'the island is generated with two chests, and both are filled');
  for (const ch of res.chests) {
    assert.equal(world.get(ch.x, ch.y, ch.z), BLOCK.chest.id);
    for (const k of ch.items) assert.ok(items.has(k), 'an item: ' + k);
    // what main.js does with them (lane K's world.chests)
    const shelf = world.setChest(ch.x, ch.y, ch.z, ch.items, ch.once);
    assert.deepEqual(shelf, { items: ch.items, once: true });
  }
  world.chests.clear();
});

eachSeed('the island\'s spawn is the yard point, looking over the yard at the old chest', seed => {
  const { world, res } = story(seed);
  const s = res.spawn, y = res.yard, c = res.info.cabin, o = res.oldChest;
  assert.deepEqual(world.spawn, s, 'world.spawn is the spawn');
  assert.deepEqual([s.x, s.y, s.z, s.yaw], [y.x, y.y, y.z, y.yaw]);
  assert.deepEqual([Math.floor(s.x) - c.x, Math.floor(s.z) - c.z], [YARD_FROM_CABIN.dx, YARD_FROM_CABIN.dz], '9 blocks south and 4 east of the yard\'s middle');
  assert.ok(solid(world, Math.floor(s.x), s.y - 1, Math.floor(s.z)), 'standing on the ground');
  const dx = o.x + 0.5 - s.x, dz = o.z + 0.5 - s.z, d = Math.hypot(dx, dz);
  assert.ok(-Math.sin(s.yaw) * dx / d - Math.cos(s.yaw) * dz / d > 0.999, 'facing the chest');
});

eachSeed('chapter 1\'s tree: from the yard point the nearest tree is a real one, well out of the yard', seed => {
  const { world, res } = story(seed), c = res.info.cabin;
  const tree = nearestTree(world, { x: res.yard.x, y: res.yard.y, z: res.yard.z }, { radius: 40 });
  assert.ok(tree, 'a tree within reach of the yard');
  assert.ok(Math.max(Math.abs(tree.x - c.x), Math.abs(tree.z - c.z)) >= 10, 'seed ' + seed + ': the tree is out of the yard: ' + key(tree));
  const LEAVES = new Set([BLOCK.oak_leaves.id, BLOCK.birch_leaves.id, BLOCK.pine_leaves.id]);
  let crown = false;
  for (let up = 1; up <= 4 && !crown; up++) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (LEAVES.has(world.get(tree.x + dx, tree.y + up, tree.z + dz))) crown = true;
  assert.ok(crown, 'it has leaves');
});
