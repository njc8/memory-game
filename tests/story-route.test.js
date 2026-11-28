// The painted path's route finding in node (src/story/route.js): walking around walls, up steps and
// ramps, down into a cave, and a partial route when the goal cannot be walked to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK } from '../src/world/blocks.js';
import { createRouteSearch, nearestBlock, nearestTree, nearestOnRoute, standable, footCell, ROUTE } from '../src/story/route.js';

const G = 20, ID = k => BLOCK[k].id;
function meadow(sx = 64, sz = 64) {
  const world = new World({ sx, sy: 48, sz, chunk: 16, sea: 2 });
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) for (let y = 0; y <= G; y++) world.setRaw(x, y, z, y === G ? ID('grass') : ID('stone'));
  world.recomputeTops();
  return world;
}
const at = (x, z, y = G + 1) => ({ x: x + 0.5, y, z: z + 0.5 });
const walk = (w, from, to, opts) => { const s = createRouteSearch(w, from, to, opts); s.step(Infinity); return s; };
// every step of a route is one a body can take: neighbours (8-way), up at most 1, down at most 3, standable
function assertWalkable(w, path) {
  for (let i = 0; i < path.length; i++) {
    const c = path[i];
    assert.ok(standable(w, c.x, c.y, c.z), 'standable at ' + JSON.stringify(c));
    if (!i) continue;
    const p = path[i - 1];
    assert.ok(Math.max(Math.abs(c.x - p.x), Math.abs(c.z - p.z)) === 1, 'one step at a time');
    assert.ok(c.y - p.y <= 1 && p.y - c.y <= ROUTE.drop, 'a step a body can take');
  }
}

test('across open ground the route is about as long as the straight line', () => {
  const w = meadow();
  const s = walk(w, at(5, 5), { x: 40, y: G + 1, z: 30 });
  assert.equal(s.status, 'found');
  assertWalkable(w, s.path);
  const end = s.path[s.path.length - 1];
  assert.ok(Math.max(Math.abs(end.x - 40), Math.abs(end.z - 30)) <= ROUTE.near);
  assert.ok(s.path.length <= 38, 'no detours: ' + s.path.length);
});

test('a wall in the way: the route walks round it, never through', () => {
  const w = meadow();
  for (let z = 0; z < 50; z++) for (let y = G + 1; y <= G + 3; y++) w.setRaw(30, y, z, ID('stone'));
  w.recomputeTops();
  const s = walk(w, at(20, 10), { x: 40, y: G + 1, z: 10 });
  assert.equal(s.status, 'found');
  assertWalkable(w, s.path);
  assert.ok(s.path.every(c => c.x !== 30 || c.z >= 50), 'goes round the end of the wall');
});

test('steps up one block at a time; a two-block cliff is climbed by its ramp', () => {
  const w = meadow();
  // a plateau x >= 32 two blocks high, with a one-block-at-a-time ramp at z 50..51
  for (let z = 0; z < 64; z++) for (let x = 32; x < 64; x++) { w.setRaw(x, G + 1, z, ID('dirt')); w.setRaw(x, G + 2, z, ID('grass')); }
  for (let z = 50; z <= 51; z++) w.setRaw(31, G + 1, z, ID('grass'));
  w.recomputeTops();
  const s = walk(w, at(20, 20), { x: 40, y: G + 3, z: 20 });
  assert.equal(s.status, 'found');
  assertWalkable(w, s.path);
  assert.ok(s.path.some(c => c.x === 31 && (c.z === 50 || c.z === 51)), 'takes the ramp');
});

test('a goal nobody can walk to still gets a route that points at it', () => {
  const w = meadow();
  // the goal sealed inside a stone box
  for (let z = 38; z <= 44; z++) for (let x = 38; x <= 44; x++) for (let y = G + 1; y <= G + 5; y++) w.setRaw(x, y, z, ID('stone'));
  w.setRaw(41, G + 2, 41, 0); w.setRaw(41, G + 3, 41, 0);
  w.recomputeTops();
  const s = walk(w, at(10, 10), { x: 41, y: G + 2, z: 41 }, { maxNodes: 4000 });
  assert.equal(s.status, 'partial');
  const end = s.path[s.path.length - 1];
  assert.ok(Math.hypot(end.x - 41, end.z - 41) <= 1.5, 'the tail runs on to the goal');
});

test('the search runs a budget per call, so a frame never waits for it', () => {
  const w = meadow();
  const s = createRouteSearch(w, at(2, 2), { x: 60, y: G + 1, z: 60 });
  let calls = 0;
  while (s.step(10) === 'searching') calls++;
  assert.ok(calls >= 2, 'took several calls: ' + calls);
  assert.equal(s.status, 'found');
});

test('down into a cave: through the mouth, along the tunnel, up to the chest', () => {
  const w = meadow();
  // a hill x 20..44 up to y 30, with a cave mouth on its west face and a tunnel running east to a chest
  for (let z = 10; z < 40; z++) for (let x = 20; x < 45; x++) for (let y = G + 1; y <= 30; y++) w.setRaw(x, y, z, ID('stone'));
  for (let x = 20; x <= 40; x++) for (let y = G + 1; y <= G + 2; y++) w.setRaw(x, y, 25, 0);        // tunnel 2 high at z 25
  w.setRaw(41, G + 1, 25, ID('chest'));
  w.recomputeTops();
  const chest = { x: 41, y: G + 1, z: 25 };
  const s = walk(w, at(5, 5), chest, { near: 1, nearY: 1 });
  assert.equal(s.status, 'found');
  assertWalkable(w, s.path);
  assert.ok(s.path.some(c => c.x === 30 && c.z === 25 && c.y === G + 1), 'walks the tunnel, not over the hill');
  assert.ok(nearestOnRoute(s.path, at(30, 25)).d < 1);
});

test('footCell settles a body in mid-jump onto its floor', () => {
  const w = meadow();
  assert.deepEqual(footCell(w, { x: 5.5, y: G + 2.4, z: 5.5 }), { x: 5, y: G + 1, z: 5 });
  assert.deepEqual(footCell(w, { x: 5.5, y: G + 1, z: 5.5 }), { x: 5, y: G + 1, z: 5 });
});

test('nearestBlock: the closest log; only ore you can see when asked for exposed ore', () => {
  const w = meadow();
  for (let y = G + 1; y <= G + 4; y++) { w.setRaw(30, y, 30, ID('oak_log')); w.setRaw(12, y, 9, ID('birch_log')); }
  w.setRaw(10, G - 3, 10, ID('coal_ore'));                  // buried
  w.setRaw(22, G, 22, ID('coal_ore'));                      // showing at the surface
  const log = nearestBlock(w, at(10, 10), ['oak_log', 'birch_log']);
  assert.deepEqual([log.x, log.z], [12, 9]);
  const coal = nearestBlock(w, at(10, 10), ['coal_ore'], { exposed: true, below: 8 });
  assert.deepEqual([coal.x, coal.y, coal.z], [22, G, 22]);
  assert.deepEqual([nearestBlock(w, at(10, 10), ['coal_ore'], { below: 8 }).x], [10]);
  assert.equal(nearestBlock(w, at(10, 10), ['diamond_ore']), null);
});

test('nearestTree: a trunk with leaves over it, never a log post under a roof or logs you placed', () => {
  const w = meadow();
  // a cabin corner post 3 blocks away: logs under a clay roof
  for (let y = G + 1; y <= G + 3; y++) w.setRaw(13, y, 10, ID('oak_log'));
  for (let x = 12; x <= 14; x++) for (let z = 9; z <= 11; z++) w.setRaw(x, G + 4, z, ID('clay'));
  // logs a player stacked 5 blocks away, with leaves on top
  for (let y = G + 1; y <= G + 3; y++) w.set(10, y, 15, ID('birch_log'), { by: 'local' });
  w.set(10, G + 4, 15, ID('birch_leaves'), { by: 'local' });
  // a real oak 12 blocks away: trunk to G + 4, leaves around and over the top
  for (let y = G + 1; y <= G + 4; y++) w.setRaw(22, y, 10, ID('oak_log'));
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.setRaw(22 + dx, G + 5, 10 + dz, ID('oak_leaves'));
  const t = nearestTree(w, at(10, 10));
  assert.deepEqual([t.x, t.y, t.z], [22, G + 1, 10], 'the oak, at its lowest log');
  assert.equal(nearestTree(w, at(10, 10), { radius: 8 }), null, 'no tree that close');
});

test('nearestOnRoute looks near the last place first and anywhere when you are far off', () => {
  const path = Array.from({ length: 100 }, (_, i) => ({ x: i, y: G + 1, z: 0 }));
  assert.equal(nearestOnRoute(path, { x: 10.5, y: G + 1, z: 0.5 }, 8).i, 10);
  assert.equal(nearestOnRoute(path, { x: 90.5, y: G + 1, z: 0.5 }, 8).i, 90);
  assert.equal(nearestOnRoute([], { x: 0, y: 0, z: 0 }).i, -1);
});
