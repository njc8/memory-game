// Story mode's island: the paper block (kept: block ids never move), the open yard where you arrive with
// the kid's old chest standing on its grass (docs/STORY.md "Your own house": there is no house on the
// island any more, chapter 3 builds your own on the plan drawn in the yard), what the story's chests hold,
// and the yard point.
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
import { OLD_CHEST, LAWN, PLAN, housePlanAt } from '../src/world/gen-story.js';
import { raycastSketch } from '../src/player/interaction.js';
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
  for (const k of ['spawn', 'oldChest', 'housePlan', 'chests', 'yard', 'mine', 'meadowDesk']) assert.ok(res[k], 'returns ' + k);
  assert.deepEqual(res2.housePlan, res.housePlan, 'the same seed draws the same plan');
  for (const k of ['house', 'cabin', 'desk', 'papers', 'flower']) assert.equal(res[k], undefined, 'no old house and no prologue: ' + k);
  assert.equal(res.info.mode, 'story');
  assert.equal(world.genInfo.story.oldChest, res.oldChest);
  assert.equal(world.genInfo.story.house, undefined);
  assert.equal(world.genInfo.story.cabin, undefined);
  assert.throws(() => generate(new World(CONFIG.world, 1), 1, { mode: 'moon' }), /unknown world mode/);
  const flat = generate(new World(CONFIG.world, 5), 5, { mode: 'flat' });
  assert.equal(flat.oldChest, undefined, 'the flat world has no old chest');
  assert.equal(flat.chests, undefined, 'and no filled chests');
  assert.equal(flat.housePlan, undefined, 'and no plan of a house');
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

// ---------------------------------------------------------------- the plan of your house (chapter 3)
// The house chapter 3 has you build block by block, on a plan drawn in pencil in the yard: a 4 x 4
// footprint, plank walls two high with log corner posts, a doorway in the wall facing the yard point, a
// flat plank roof. 38 cells.
const LOG = BLOCK.oak_log.id, PLANK = BLOCK.oak_planks.id;
// A world with some cells read as something else (a cell of the plan filled in), without touching the world.
function overlay(world, cells) {
  const m = new Map(cells.map(k => [key(k), k.id]));
  return { get: (x, y, z) => { const v = m.get(x + ',' + y + ',' + z); return v === undefined ? world.get(x, y, z) : v; }, inBounds: (x, y, z) => world.inBounds(x, y, z) };
}
// Where someone can stand to build: on the ground round the house (or in its room), walked to on foot from
// in front of the doorway, feet on the ground's level with room for the body. `w` is the world as it is.
function standCells(w, plan) {
  const y = plan.door.y, b = plan.inside, out = [];
  const okAt = (x, z) => BLOCKS[w.get(x, y - 1, z)].solid && !BLOCKS[w.get(x, y, z)].solid && !BLOCKS[w.get(x, y + 1, z)].solid;
  const near = (x, z) => x >= b.x0 - 6 && x <= b.x1 + 6 && z >= b.z0 - 6 && z <= b.z1 + 6;
  const out0 = { x: plan.door.x + (plan.door.x > b.x1 ? 1 : plan.door.x < b.x0 ? -1 : 0), z: plan.door.z + (plan.door.z > b.z1 ? 1 : plan.door.z < b.z0 ? -1 : 0) };
  const seen = new Set([out0.x + ',' + out0.z]), queue = [out0];
  while (queue.length) {
    const c = queue.shift();
    out.push({ x: c.x, y, z: c.z });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: c.x + dx, z: c.z + dz }, k = n.x + ',' + n.z;
      if (seen.has(k) || !near(n.x, n.z) || !okAt(n.x, n.z)) continue;
      seen.add(k); queue.push(n);
    }
  }
  return out;
}
// Can a click from a standing spot fill this cell of the plan? The game's own targeting (lane P's
// raycastSketch): the view ray from the eye stops at the first empty cell of the plan in reach, before any
// solid block. Aimed at the cell's middle and the middles of its faces. Never from a spot the body would
// share with the new block.
const AIMS = [[0, 0, 0], [0.45, 0, 0], [-0.45, 0, 0], [0, 0.45, 0], [0, -0.45, 0], [0, 0, 0.45], [0, 0, -0.45]];
function reachable(w, empty, stands, cell) {
  const sketch = { has: (x, y, z) => empty.has(x + ',' + y + ',' + z) && w.get(x, y, z) === AIR };
  for (const s of stands) {
    if (s.x === cell.x && s.z === cell.z && (cell.y === s.y || cell.y === s.y + 1)) continue;
    const o = { x: s.x + 0.5, y: s.y + EYE, z: s.z + 0.5 };
    if (Math.hypot(cell.x + 0.5 - o.x, cell.y + 0.5 - o.y, cell.z + 0.5 - o.z) > CONFIG.player.reach + 1) continue;
    for (const [ax, ay, az] of AIMS) {
      const d = { x: cell.x + 0.5 + ax - o.x, y: cell.y + 0.5 + ay - o.y, z: cell.z + 0.5 + az - o.z }, l = Math.hypot(d.x, d.y, d.z);
      const hit = raycastSketch(w, sketch, o, { x: d.x / l, y: d.y / l, z: d.z / l }, CONFIG.player.reach);
      if (hit && hit.x === cell.x && hit.y === cell.y && hit.z === cell.z) return s;
    }
  }
  return null;
}
// Build the house by clicks, choosing each next cell with `pick` among those a click can fill now. Returns
// the cells left when no click can fill any (none: the house is done).
function buildBy(world, plan, pick) {
  const filled = [], left = plan.cells.slice();
  while (left.length) {
    const w = overlay(world, filled), empty = new Set(left.map(key)), stands = standCells(w, plan);
    const can = left.filter(c => reachable(w, empty, stands, c));
    if (!can.length) return left;
    const c = pick(can);
    filled.push(c);
    left.splice(left.indexOf(c), 1);
  }
  return left;
}

test('the plan\'s shape: 38 cells, a log post at each corner, plank walls two high round a 2 x 2 room, a doorway, a flat plank roof', () => {
  const B = Object.fromEntries(Object.keys(BLOCK).map(k => [k, BLOCK[k].id]));
  const plan = housePlanAt(10, 20, 30, [0, 1], 0, B);
  assert.equal(plan.cells.length, 38);
  assert.equal(new Set(plan.cells.map(key)).size, 38, 'no cell twice');
  plan.cells.forEach((k, i) => { for (const up of plan.cells.slice(0, i)) assert.ok(up.y <= k.y, 'listed bottom up'); });
  const at = (x, y, z) => plan.cells.find(k => k.x === x && k.y === y && k.z === z);
  for (const y of [31, 32]) for (const [x, z] of [[10, 20], [13, 20], [10, 23], [13, 23]]) assert.equal(at(x, y, z).id, LOG, 'a corner post');
  assert.equal(plan.cells.filter(k => k.id === LOG).length, 8);
  assert.equal(plan.cells.filter(k => k.y < 33 && k.id === PLANK).length, 14, 'fourteen planks of wall');
  assert.equal(plan.cells.filter(k => k.y === 33).length, 16, 'a 4 x 4 roof');
  assert.ok(plan.cells.filter(k => k.y === 33).every(k => k.id === PLANK));
  assert.deepEqual(plan.door, { x: 11, y: 31, z: 23 }, 'the doorway in the south wall, its first middle cell');
  assert.ok(!at(11, 31, 23) && !at(11, 32, 23), 'two high and open');
  assert.deepEqual(plan.inside, { x0: 11, y0: 31, z0: 21, x1: 12, y1: 32, z1: 22 });
  assert.deepEqual(plan.centre, { x: 12, y: 31, z: 22 }, 'the middle of the room\'s floor, in metres');
  for (let y = 31; y <= 32; y++) for (let z = 21; z <= 22; z++) for (let x = 11; x <= 12; x++) assert.ok(!at(x, y, z), 'the room is open');
  // a doorway on each side, either middle cell
  assert.deepEqual(housePlanAt(10, 20, 30, [1, 0], 1, B).door, { x: 13, y: 31, z: 22 });
  assert.deepEqual(housePlanAt(10, 20, 30, [-1, 0], 0, B).door, { x: 10, y: 31, z: 21 });
  assert.deepEqual(housePlanAt(10, 20, 30, [0, -1], 1, B).door, { x: 12, y: 31, z: 20 });
  assert.equal(PLAN.size, 4);
});

eachSeed('places.housePlan: on a flat, open site in the yard by the old chest, every cell air, the doorway facing the yard point', seed => {
  const { world, res } = story(seed), plan = res.housePlan, c = res.info.cabin, o = res.oldChest, g = c.y;
  assert.deepEqual(Object.keys(plan).sort(), ['cells', 'centre', 'door', 'inside']);
  assert.equal(plan.cells.length, 38);
  assert.equal(world.genInfo.story.housePlan, plan);
  for (const k of plan.cells) {
    for (const a of ['x', 'y', 'z', 'id']) assert.ok(Number.isInteger(k[a]), a);
    assert.ok(k.id === LOG || k.id === PLANK, 'logs and planks');
    assert.equal(world.get(k.x, k.y, k.z), AIR, 'seed ' + seed + ': an empty cell of the plan at ' + key(k));
  }
  const xs = plan.cells.map(k => k.x), zs = plan.cells.map(k => k.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  assert.deepEqual([x1 - x0, z1 - z0], [3, 3], 'a 4 x 4 footprint');
  assert.deepEqual(plan, housePlanAt(x0, z0, g, world.genInfo.housePlan.side, plan.door.x === x0 + 2 || plan.door.z === z0 + 2 ? 1 : 0, Object.fromEntries(Object.keys(BLOCK).map(k => [k, BLOCK[k].id]))));
  // in the yard, the chest about four blocks from its middle and outside the ring round it
  assert.ok(Math.max(Math.abs(plan.centre.x - c.x), Math.abs(plan.centre.z - c.z)) <= 4, 'in the yard');
  const dc = Math.hypot(o.x + 0.5 - plan.centre.x, o.z + 0.5 - plan.centre.z);
  assert.ok(dc >= 3 && dc <= 6, 'seed ' + seed + ': near the old chest: ' + dc);
  assert.ok(o.x < x0 - 1 || o.x > x1 + 1 || o.z < z0 - 1 || o.z > z1 + 1, 'the chest is off the site');
  // flat and open: grass under the footprint, solid ground round it, nothing standing on any of it
  for (let z = z0 - 1; z <= z1 + 1; z++) for (let x = x0 - 1; x <= x1 + 1; x++) {
    const inner = x >= x0 && x <= x1 && z >= z0 && z <= z1, under = world.get(x, g, z);
    if (inner) assert.ok(under === BLOCK.grass.id || under === BLOCK.dirt.id, 'seed ' + seed + ': the footprint on grass at ' + [x, z]);
    else assert.ok([BLOCK.grass.id, BLOCK.dirt.id, BLOCK.path.id].includes(under), 'seed ' + seed + ': ground round it at ' + [x, z]);
    for (let y = g + 1; y <= g + 6; y++) assert.equal(world.get(x, y, z), AIR, 'seed ' + seed + ': open above the site at ' + [x, y, z]);
  }
  // the room and the doorway
  const b = plan.inside;
  assert.deepEqual([b.x1 - b.x0, b.z1 - b.z0, b.y0, b.y1], [1, 1, g + 1, g + 2]);
  assert.deepEqual([b.x0, b.z0], [x0 + 1, z0 + 1]);
  assert.deepEqual(plan.centre, { x: x0 + 2, y: g + 1, z: z0 + 2 });
  const d = plan.door;
  assert.equal(d.y, g + 1);
  assert.ok((d.x === x0 || d.x === x1 || d.z === z0 || d.z === z1) && !((d.x === x0 || d.x === x1) && (d.z === z0 || d.z === z1)), 'in a wall, not at a corner');
  // it faces the yard point: the doorway's outward side looks at it
  const out = { x: d.x === x1 ? 1 : d.x === x0 ? -1 : 0, z: d.z === z1 ? 1 : d.z === z0 ? -1 : 0 };
  const ty = { x: res.yard.x - plan.centre.x, z: res.yard.z - plan.centre.z };
  assert.ok((out.x * ty.x + out.z * ty.z) / Math.hypot(ty.x, ty.z) > 0.5, 'seed ' + seed + ': the doorway faces the yard point');
  assert.ok(stand(world, d.x + out.x, d.y, d.z + out.z), 'room to stand in front of the doorway');
});

eachSeed('the plan does not hide the old chest from the yard point, and the house stands in view of it', seed => {
  const { world, res } = story(seed), plan = res.housePlan, o = res.oldChest, s = res.yard;
  const built = overlay(world, plan.cells);
  const eye = { x: s.x, y: s.y + EYE, z: s.z };
  for (const ty of [0.5, 0.95]) {
    const d = { x: o.x + 0.5 - eye.x, y: o.y + ty - eye.y, z: o.z + 0.5 - eye.z };
    const hit = raycastVoxels(built, eye, d, 30, id => id !== AIR);
    assert.ok(hit && key(hit) === key(o), 'seed ' + seed + ': the built house hides the chest from the yard point');
  }
  // and the house is in front of you there: its middle within 45 degrees of the way the yard point looks
  const f = { x: -Math.sin(s.yaw), z: -Math.cos(s.yaw) }, to = { x: plan.centre.x - s.x, z: plan.centre.z - s.z }, l = Math.hypot(to.x, to.z);
  assert.ok((f.x * to.x + f.z * to.z) / l > Math.cos(Math.PI / 4), 'seed ' + seed + ': the house is in view from the yard point');
  assert.ok(l < 16, 'and near: ' + l);
});

eachSeed('every cell of the plan can be filled with a click, the first and the last, from where you can stand', seed => {
  const { world, res } = story(seed), plan = res.housePlan;
  const empty = new Set(plan.cells.map(key)), none = overlay(world, []), stands = standCells(none, plan);
  assert.ok(stands.length > 40, 'room to walk round the site and into the room: ' + stands.length);
  for (const k of plan.cells) {
    // with nothing built yet: every block of the bottom layer, and every block at all from somewhere (the
    // roof over the room from inside it)
    if (k.y === plan.door.y) assert.ok(reachable(none, empty, stands, k), 'seed ' + seed + ': out of reach at first: ' + key(k));
    assert.ok(reachable(none, new Set([key(k)]), stands, k), 'seed ' + seed + ': out of reach on its own: ' + key(k));
    // and the last one, with every other built
    const rest = overlay(world, plan.cells.filter(q => q !== k)), only = new Set([key(k)]);
    assert.ok(reachable(rest, only, standCells(rest, plan), k), 'seed ' + seed + ': the last cell is out of reach: ' + key(k));
  }
});

test('the house can be built in any order: whichever cell a click fills next, the rest can always be filled', () => {
  for (const seed of SEEDS.slice(0, 3)) {
    const { world, res } = story(seed), plan = res.housePlan;
    assert.deepEqual(buildBy(world, plan, can => can[0]), [], 'seed ' + seed + ': bottom up');
    assert.deepEqual(buildBy(world, plan, can => can[can.length - 1]), [], 'seed ' + seed + ': top down, as far as it goes');
    let r = seed;
    const rand = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; };
    for (let n = 0; n < 6; n++) assert.deepEqual(buildBy(world, plan, can => can[Math.floor(rand() * can.length)]), [], 'seed ' + seed + ': a random order (' + n + ')');
  }
});
