// A sheltered light (src/story/triggers.js sheltered): a torch or lantern you placed, with walls round it and
// a roof of yours over it. Chapter 3 no longer ends on it (it asks for a light in the room of the house
// built on its plan, docs/STORY.md "Your own house"), but the helper stays: small houses built by hand,
// block by block, the way a first-time player builds them: the ones that must count and the ones that
// must not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK, AIR } from '../src/world/blocks.js';
import { sheltered, houseClusterBox, placedLights } from '../src/story/triggers.js';

const G = 20;                                   // the grass is at y 20, feet stand at 21
function meadow() {
  const w = new World({ sx: 48, sy: 40, sz: 48, chunk: 16, sea: 2 });
  for (let z = 0; z < 48; z++) for (let x = 0; x < 48; x++) for (let y = 0; y <= G; y++) w.setRaw(x, y, z, y === G ? BLOCK.grass.id : BLOCK.stone.id);
  w.recomputeTops();
  return w;
}
const put = (w, x, y, z, key = 'oak_planks') => w.set(x, y, z, BLOCK[key].id, { by: 'local' });
const take = (w, x, y, z) => w.set(x, y, z, AIR, { by: 'local' });

// A house round a square room: outer walls x0..x0+n+1 and z0..z0+n+1 (an n x n room inside), `h` blocks
// high from the grass, and a flat roof one above the walls, all of `block`. `gaps` are cells left empty.
function house(w, { x0 = 10, z0 = 10, n = 3, h = 2, block = 'oak_planks', roof = true, gaps = [] } = {}) {
  const x1 = x0 + n + 1, z1 = z0 + n + 1, skip = new Set(gaps.map(c => c.x + ',' + c.y + ',' + c.z));
  for (let y = G + 1; y <= G + h; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
    if (!skip.has(x + ',' + y + ',' + z)) put(w, x, y, z, block);
  }
  if (roof) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (!skip.has(x + ',' + (G + h + 1) + ',' + z)) put(w, x, G + h + 1, z, block);
  return { x0, z0, x1, z1, mid: { x: x0 + 1 + (n >> 1), z: z0 + 1 + (n >> 1) } };
}
// a doorway two high in the middle of the south wall
const doorway = (x, z) => [{ x, y: G + 1, z }, { x, y: G + 2, z }];
const lit = (w, x, z, key = 'torch') => { put(w, x, G + 1, z, key); return sheltered(w, x, G + 1, z); };

test('four walls round a 3 x 3 floor and a roof, the torch in the middle: lit', () => {
  const w = meadow();
  const h = house(w);
  const r = lit(w, h.mid.x, h.mid.z);
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual([r.roof, r.cover, r.walls], [true, 9, 8]);
});

test('a one-block doorway still counts, wherever in the room the torch stands, even right by the door', () => {
  const w = meadow();
  const h = house(w, { gaps: doorway(12, 14) });          // the south wall is z 14; the doorway at x 12
  assert.ok(lit(w, 12, 12).ok, 'in the middle');
  const corner = lit(w, 11, 11);
  assert.ok(corner.ok, 'in the far corner ' + JSON.stringify(corner));
  const byDoor = lit(w, 12, 13);
  assert.ok(byDoor.ok, 'right inside the doorway ' + JSON.stringify(byDoor));
  assert.equal(byDoor.walls, 7, 'the one ray out through the doorway is the only one that misses');
  assert.ok(h);
});

test('a window, a doorway in another wall, a lantern, walls three high, any block: all still a house', () => {
  const w = meadow();
  house(w, { h: 3, block: 'cobblestone', gaps: [...doorway(12, 14), { x: 10, y: G + 2, z: 12 }] });
  assert.ok(lit(w, 12, 12, 'lantern').ok, 'a lantern, cobblestone, a window in the west wall');
  const v = meadow();
  house(v, { block: 'dirt', gaps: [...doorway(14, 12)] });
  assert.ok(lit(v, 12, 12).ok, 'dirt walls and roof, the door in the east wall');
});

test('a bigger house: a 5 x 5 room, the torch in the middle or against a wall', () => {
  const w = meadow();
  house(w, { n: 5, gaps: doorway(13, 16) });
  assert.ok(lit(w, 13, 13).ok, 'the middle');
  assert.ok(lit(w, 11, 13).ok, 'against the west wall');
});

test('an open lean-to (one wall and a roof) is not a house, though it is house-sized', () => {
  const w = meadow();
  for (let x = 10; x <= 14; x++) for (let y = G + 1; y <= G + 2; y++) put(w, x, y, 10);
  for (let z = 10; z <= 14; z++) for (let x = 10; x <= 14; x++) put(w, x, G + 3, z);
  const r = lit(w, 12, 11);
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.roof, true, 'it has a roof');
  assert.ok(r.walls < 6, 'but not the walls: ' + r.walls);
  assert.ok(houseClusterBox(w, 12, 21, 10), 'house-sized all the same (bad_house would tick)');
});

test('three walls and a roof (one whole side open) is not closed in', () => {
  const w = meadow();
  const gaps = [];
  for (let x = 10; x <= 14; x++) gaps.push(...doorway(x, 14));
  house(w, { gaps });
  const r = lit(w, 12, 12);
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.walls, 5);
});

test('walls with no roof, or a hole in the roof right over the torch, are not closed in', () => {
  const w = meadow();
  house(w, { roof: false, gaps: doorway(12, 14) });
  const open = lit(w, 12, 12);
  assert.deepEqual([open.ok, open.roof], [false, false]);
  const v = meadow();
  house(v, { gaps: [...doorway(12, 14), { x: 12, y: G + 3, z: 12 }] });
  const hole = lit(v, 12, 12);
  assert.deepEqual([hole.ok, hole.roof], [false, false], 'the sky shows straight above it');
  // fill the hole and it is lit
  put(v, 12, G + 3, 12);
  assert.equal(sheltered(v, 12, G + 1, 12).ok, true);
  // a three-wide hole in the north wall as well as the doorway: still closed in (the corners hold), the
  // rule is a forgiving one
  for (const x of [11, 12, 13]) for (const y of [G + 1, G + 2]) take(v, x, y, 10);
  assert.equal(sheltered(v, 12, G + 1, 12).ok, true, 'a big window is still a wall');
  // the whole north wall gone, corners and all: open
  for (const x of [10, 14]) for (const y of [G + 1, G + 2]) take(v, x, y, 10);
  assert.equal(sheltered(v, 12, G + 1, 12).ok, false, 'the north wall knocked out');
});

test('only your own: a torch the world left there, or a roof that was always there, never counts', () => {
  const w = meadow();
  house(w, { gaps: doorway(12, 14) });
  w.setRaw(12, G + 1, 12, BLOCK.torch.id);               // generated, not placed
  assert.equal(sheltered(w, 12, G + 1, 12).ok, false);
  assert.equal(placedLights(w).length, 0);
  // your walls under a roof the world made (a cave's ceiling, an overhang)
  const v = meadow();
  house(v, { roof: false, gaps: doorway(12, 14) });
  for (let z = 10; z <= 14; z++) for (let x = 10; x <= 14; x++) v.setRaw(x, G + 3, z, BLOCK.stone.id);
  const r = lit(v, 12, 12);
  assert.deepEqual([r.ok, r.roof], [false, false], 'you built the roof, or it is not your house');
  // a light put down out on the grass
  assert.equal(lit(meadow(), 30, 30).ok, false);
});
