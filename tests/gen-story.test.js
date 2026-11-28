// Story mode's island: the paper block (kept: block ids never move) and the lived-in cabin (phase 3 has no prologue).
// Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, breakInfo } from '../src/world/blocks.js';
import { items } from '../src/items/items.js';
import { generate } from '../src/world/gen.js';

const SEEDS = [12345, 777, 31337];
const cache = new Map();
function story(seed) {
  if (!cache.has(seed)) {
    const world = new World(CONFIG.world, seed);
    cache.set(seed, { world, res: generate(world, seed, { mode: 'story' }) });
  }
  return cache.get(seed);
}
const solid = (w, x, y, z) => BLOCKS[w.get(x, y, z)].solid;
const inside = (c, x, z) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1;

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
  assert.deepEqual(res.notes.map(n => n.text), ['DONT TELL ANYONE'], 'the one generated note is the kid\'s sign');
  for (const k of ['spawn', 'cabin', 'yard', 'mine', 'meadowDesk']) assert.ok(res[k], 'returns ' + k);
  for (const k of ['desk', 'papers', 'flower']) assert.equal(res[k], undefined, 'no phase 2 prologue: ' + k);
  for (const k of ['x0', 'z0', 'x1', 'z1']) assert.equal(typeof res.cabin[k], 'number');
  assert.equal(res.info.mode, 'story');
  assert.deepEqual(world.genInfo.story.cabin, res.cabin);
  assert.throws(() => generate(new World(CONFIG.world, 1), 1, { mode: 'moon' }), /unknown world mode/);
});

test('the cabin is simply lived in: a torch in the corner, a chest under the window, a crafting table; no paper anywhere', () => {
  for (const seed of SEEDS) {
    const { world, res } = story(seed);
    const c = res.info.cabin, { cabin } = res;
    assert.equal(world.get(c.torch.x, c.torch.y, c.torch.z), BLOCK.torch.id);
    assert.equal(world.get(c.chest.x, c.chest.y, c.chest.z), BLOCK.chest.id);
    assert.equal(world.get(c.table.x, c.table.y, c.table.z), BLOCK.crafting_table.id);
    for (const p of [c.torch, c.chest, c.table]) assert.ok(inside(cabin, p.x, p.z) && p.x > cabin.x0 && p.z > cabin.z0 && p.x < cabin.x1 && p.z < cabin.z1, 'in the room');
    // the chest sits under the west window
    assert.equal(c.chest.x, cabin.x0 + 1);
    assert.equal(world.get(cabin.x0, c.chest.y + 1, c.chest.z), AIR, 'the window above the chest');
    let paper = 0;
    for (let i = 0; i < world.data.length; i++) if (world.data[i] === BLOCK.paper.id) paper++;
    assert.equal(paper, 0, 'seed ' + seed + ': the paper desk is gone');
  }
});

test('the island\'s spawn is the yard point outside the cabin, looking at it', () => {
  for (const seed of SEEDS) {
    const { world, res } = story(seed);
    const s = res.spawn, y = res.yard;
    assert.deepEqual(world.spawn, s, 'world.spawn is the spawn');
    assert.deepEqual([s.x, s.y, s.z, s.yaw], [y.x, y.y, y.z, y.yaw]);
    assert.ok(!inside(res.cabin, Math.floor(s.x), Math.floor(s.z)), 'outside');
    assert.ok(solid(world, Math.floor(s.x), s.y - 1, Math.floor(s.z)), 'standing on the ground');
  }
});

test('the door stands open: a few steps take you from the middle of the room out onto the path', () => {
  for (const seed of SEEDS) {
    const { world, res } = story(seed);
    const { cabin } = res, door = res.info.cabin.door, c = res.info.cabin;
    assert.equal(door.x, cabin.x1, 'the door is in the east wall');
    assert.equal(world.get(door.x, door.y, door.z), AIR);
    assert.equal(world.get(door.x, door.y + 1, door.z), AIR);
    assert.equal(world.get(door.x + 1, door.y - 1, door.z), BLOCK.path.id, 'the doorstep is the worn path');
    // walk: standable cells (solid below, two clear above), one block across, up or down one
    const stand = (x, y, z) => solid(world, x, y - 1, z) && !solid(world, x, y, z) && !solid(world, x, y + 1, z);
    const start = [c.x, c.y + 1, c.z];
    assert.ok(stand(...start), 'room to stand in the middle of the room');
    const seen = new Map([[start.join(), 0]]), queue = [start];
    let out = -1;
    while (queue.length && out < 0) {
      const [x, y, z] = queue.shift(), d = seen.get([x, y, z].join());
      if (!inside(cabin, x, z)) { out = d; break; }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1, -1]) {
        const n = [x + dx, y + dy, z + dz];
        if (seen.has(n.join()) || !stand(...n)) continue;
        if (dy === 1 && solid(world, x, y + 2, z)) continue;
        seen.set(n.join(), d + 1);
        queue.push(n);
      }
    }
    assert.ok(out > 0 && out <= 3, 'seed ' + seed + ': steps out of the cabin ' + out);
  }
});
