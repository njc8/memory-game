// Story mode (lane V1, phase 2): the paper block and the prologue in the cabin.
// Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, breakInfo } from '../src/world/blocks.js';
import { items } from '../src/items/items.js';
import { generate } from '../src/world/gen.js';
import { FLOWER_CLEAR } from '../src/world/gen-story.js';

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
const EYE = CONFIG.player.eye;
// First solid block on the straight line from a to b (stopping just short of b's block), or null.
function firstHit(w, a, b) {
  const bx = Math.floor(b.x), by = Math.floor(b.y), bz = Math.floor(b.z);
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 100);
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = Math.floor(a.x + (b.x - a.x) * t), y = Math.floor(a.y + (b.y - a.y) * t), z = Math.floor(a.z + (b.z - a.z) * t);
    if (x === bx && y === by && z === bz) return null;
    if (solid(w, x, y, z)) return { x, y, z, id: w.get(x, y, z) };
  }
  return null;
}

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

test('story is the default mode and returns the prologue places', () => {
  const { world, res } = story(12345);
  const plain = new World(CONFIG.world, 12345);
  const res2 = generate(plain, 12345);
  assert.deepEqual(Array.from(plain.data.subarray(0, 4096)), Array.from(world.data.subarray(0, 4096)));
  let same = true;
  for (let i = 0; i < world.data.length && same; i++) same = world.data[i] === plain.data[i];
  assert.ok(same, 'generate(world, seed) builds the story island');
  assert.deepEqual(res2.spawn, res.spawn);
  assert.deepEqual(res.notes.map(n => n.text), ['DONT TELL ANYONE'], 'the one generated note is the kid\'s sign');
  for (const k of ['spawn', 'desk', 'cabin', 'flower', 'papers', 'yard', 'mine', 'meadowDesk']) assert.ok(res[k], 'returns ' + k);
  for (const k of ['x0', 'z0', 'x1', 'z1']) assert.equal(typeof res.cabin[k], 'number');
  assert.equal(res.info.mode, 'story');
  const g = world.genInfo.story;
  assert.deepEqual({ desk: g.desk, cabin: g.cabin, flower: g.flower, papers: g.papers }, { desk: res.desk, cabin: res.cabin, flower: res.flower, papers: res.papers });
  assert.throws(() => generate(new World(CONFIG.world, 1), 1, { mode: 'moon' }), /unknown world mode/);
});

test('the desk stands inside the cabin with a stack of paper on it, the only paper in the world', () => {
  for (const seed of SEEDS) {
    const { world, res } = story(seed);
    const { desk, papers, cabin } = res;
    assert.equal(world.get(desk.x, desk.y, desk.z), BLOCK.crafting_table.id, 'the desk is a table');
    assert.ok(inside(cabin, desk.x, desk.z) && desk.x > cabin.x0 && desk.z > cabin.z0, 'the desk is in the room');
    assert.ok(papers.length >= 2, 'a stack, not a sheet');
    papers.forEach((p, k) => {
      assert.equal(world.get(p.x, p.y, p.z), BLOCK.paper.id);
      assert.deepEqual(p, { x: desk.x, y: desk.y + 1 + k, z: desk.z }, 'stacked on the desk');
    });
    assert.ok(solid(world, desk.x, papers[papers.length - 1].y + 1, desk.z), 'paper up to the ceiling');
    let count = 0;
    for (let i = 0; i < world.data.length; i++) if (world.data[i] === BLOCK.paper.id) count++;
    assert.equal(count, papers.length, 'seed ' + seed);
    // a lamp on the desk and the furniture the cabin always had
    const has = key => {
      for (let y = desk.y; y <= desk.y + 2; y++) for (let z = cabin.z0 + 1; z < cabin.z1; z++) for (let x = cabin.x0 + 1; x < cabin.x1; x++) if (world.get(x, y, z) === BLOCK[key].id) return true;
      return false;
    };
    assert.ok(has('torch') && has('chest'), 'lamp and chest');
  }
});

test('you wake inside the cabin at the desk, facing it, with the window and the paper in view', () => {
  for (const seed of SEEDS) {
    const { world, res } = story(seed);
    const s = res.spawn, { desk, papers, cabin } = res;
    assert.deepEqual(world.spawn, s, 'world.spawn is the desk spawn');
    const x = Math.floor(s.x), y = Math.floor(s.y), z = Math.floor(s.z);
    assert.ok(x > cabin.x0 && x < cabin.x1 && z > cabin.z0 && z < cabin.z1, 'spawn inside the room');
    assert.ok(solid(world, x, y - 1, z), 'standing on the floor');
    assert.equal(world.get(x, y, z), AIR);
    assert.equal(world.get(x, y + 1, z), AIR);
    assert.equal(s.y, y, 'feet on the floor');
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    const facing = (tx, tz) => { const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz); return (fx * dx + fz * dz) / d; };
    assert.ok(facing(desk.x + 0.5, desk.z + 0.5) > Math.cos(35 * Math.PI / 180), 'the paper desk is ahead');
    assert.ok(Math.hypot(desk.x + 0.5 - s.x, desk.z + 0.5 - s.z) <= 3, 'at the desk');
    const eye = { x: s.x, y: s.y + EYE, z: s.z };
    // looking a little down: the desk top and the window both inside the vertical field of view
    assert.ok(s.pitch < 0 && s.pitch > -0.5, 'a gentle look down, pitch ' + s.pitch);
    const half = (CONFIG.render.fov / 2) * Math.PI / 180 * 0.85;
    const elevation = (tx, ty, tz) => Math.atan2(ty - eye.y, Math.hypot(tx - eye.x, tz - eye.z));
    assert.ok(Math.abs(elevation(desk.x + 0.5, desk.y + 1, desk.z + 0.5) - s.pitch) < half, 'the desk top is in view');
    assert.ok(Math.abs(elevation(cabin.x0 + 0.5, desk.y + 1.5, desk.z + 1.5) - s.pitch) < half, 'the window is in view');
    for (const p of papers) {
      const c = { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 };
      assert.ok(Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) < CONFIG.player.reach, 'paper within reach');
      assert.equal(firstHit(world, eye, c), null, 'nothing between you and the paper');
    }
    // the west window above the window table, straight ahead and clear
    const win = { x: cabin.x0, y: desk.y + 1, z: desk.z + 1 };
    assert.equal(world.get(win.x, win.y, win.z), AIR, 'window');
    assert.equal(world.get(win.x + 1, win.y, win.z), AIR, 'nothing on the window table');
    assert.ok(facing(win.x + 0.5, win.z + 0.5) > 0.99, 'the window straight ahead');
    const far = { x: win.x - 6, y: eye.y, z: win.z + 0.5 };
    const hit = firstHit(world, eye, far);
    assert.ok(!hit || hit.x < cabin.x0, 'the view goes out of the window: ' + JSON.stringify(hit));
  }
});

test('the door stands open: a few steps take you from the desk out onto the path', () => {
  for (const seed of SEEDS) {
    const { world, res } = story(seed);
    const { cabin } = res, door = res.info.cabin.door;
    assert.equal(door.x, cabin.x1, 'the door is in the east wall');
    assert.equal(world.get(door.x, door.y, door.z), AIR);
    assert.equal(world.get(door.x, door.y + 1, door.z), AIR);
    assert.equal(world.get(door.x + 1, door.y - 1, door.z), BLOCK.path.id, 'the doorstep is the worn path');
    // walk: standable cells (solid below, two clear above), one block across, up or down one
    const stand = (x, y, z) => solid(world, x, y - 1, z) && !solid(world, x, y, z) && !solid(world, x, y + 1, z);
    const start = [Math.floor(res.spawn.x), Math.floor(res.spawn.y), Math.floor(res.spawn.z)];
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

test('one red flower grows right outside the door, in view from the desk, and no other flower near it', () => {
  for (const seed of SEEDS) {
    const { world, res } = story(seed);
    const { flower, cabin } = res, door = res.info.cabin.door;
    assert.equal(world.get(flower.x, flower.y, flower.z), BLOCK.flower_red.id);
    assert.equal(world.get(flower.x, flower.y - 1, flower.z), BLOCK.grass.id, 'on grass');
    assert.ok(!inside(cabin, flower.x, flower.z), 'outside');
    assert.ok(Math.hypot(flower.x - door.x, flower.z - door.z) <= 3.5, 'right outside the door');
    assert.equal(flower.y, door.y, 'at the door\'s feet');
    assert.notEqual(world.get(flower.x, flower.y - 1, flower.z + 1), BLOCK.grass.id, 'beside the path, not on it');
    // turn around at the desk: the flower is framed by the open doorway
    const s = res.spawn, eye = { x: s.x, y: s.y + EYE, z: s.z };
    assert.equal(firstHit(world, eye, { x: flower.x + 0.5, y: flower.y + 0.35, z: flower.z + 0.5 }), null, 'seen through the door from the desk');
    const FLOWERS = new Set(['flower_red', 'flower_yellow', 'flower_blue', 'flower_white'].map(k => BLOCK[k].id));
    let others = 0;
    for (let z = flower.z - FLOWER_CLEAR; z <= flower.z + FLOWER_CLEAR; z++) for (let x = flower.x - FLOWER_CLEAR; x <= flower.x + FLOWER_CLEAR; x++) {
      if ((x - flower.x) ** 2 + (z - flower.z) ** 2 > FLOWER_CLEAR ** 2 || (x === flower.x && z === flower.z)) continue;
      for (let y = flower.y - 4; y <= flower.y + 6; y++) if (FLOWERS.has(world.get(x, y, z))) others++;
    }
    assert.equal(others, 0, 'seed ' + seed + ': other flowers within ' + FLOWER_CLEAR);
  }
});
