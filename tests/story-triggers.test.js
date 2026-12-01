// Story triggers: each play-list check fed fake worlds, bodies and clocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK, AIR, WATER } from '../src/world/blocks.js';
import { makeBody } from '../src/player/physics.js';
import { CONFIG } from '../src/config.js';
import { generate } from '../src/world/gen.js';
import {
  ITEM_IDS, itemForKey, itemsForHarvest, houseCluster, houseClusterBox, placedCentre, prettyRow, onTower, onMountain, naturalSurface, dugDown,
  farFrom, createSunsetWatch, createNightWatch, createDiveWatch, isPlaced,
  sketchLeft, insideBox, lightInside, placedLights, sheltered,
} from '../src/story/triggers.js';

// 48 x 80 x 48, stone up to y 20 (so the surface is 20 and you stand at 21).
function flatWorld(top = 20) {
  const w = new World({ sx: 48, sy: 80, sz: 48, chunk: 16, sea: 4 });
  for (let z = 0; z < 48; z++) for (let x = 0; x < 48; x++) for (let y = 0; y <= top; y++) w.setRaw(x, y, z, BLOCK.stone.id);
  w.recomputeTops();
  return w;
}
const place = (w, x, y, z, key) => w.set(x, y, z, BLOCK[key].id, { by: 'local' });
function bodyAt(x, y, z, { onGround = true, inWater = false } = {}) {
  const b = makeBody({ halfWidth: 0.3, height: 1.8 });
  b.pos.x = x; b.pos.y = y; b.pos.z = z; b.onGround = onGround; b.inWater = inWater;
  return b;
}

test('the twelve items, in display order', () => {
  assert.deepEqual(ITEM_IDS, ['punch_tree', 'bad_house', 'name_sheep', 'sunset', 'first_night', 'dig_down',
    'tower', 'high_dive', 'get_lost', 'diamonds', 'mountain_top', 'pretty_thing']);
});

test('remembering a log or a diamond, or harvesting one', () => {
  assert.equal(itemForKey('oak_log'), 'punch_tree');
  assert.equal(itemForKey('pine_log'), 'punch_tree');
  assert.equal(itemForKey('diamond'), 'diamonds');
  assert.equal(itemForKey('diamond_ore'), null, 'the ore alone is not the gem');
  assert.equal(itemForKey('oak_planks'), null);
  assert.deepEqual(itemsForHarvest(BLOCK.birch_log.id, true), ['punch_tree']);
  assert.deepEqual(itemsForHarvest(BLOCK.diamond_ore.id, true), ['diamonds']);
  assert.deepEqual(itemsForHarvest(BLOCK.diamond_ore.id, false), [], 'broken without the right pickaxe: nothing remembered');
  assert.deepEqual(itemsForHarvest(BLOCK.stone.id, true), []);
});

test('placed blocks: edits with the block that is there now, never generated ground', () => {
  const w = flatWorld();
  place(w, 5, 21, 5, 'oak_planks');
  assert.ok(isPlaced(w, 5, 21, 5));
  assert.ok(!isPlaced(w, 5, 20, 5), 'generated stone');
  w.set(5, 21, 5, AIR);
  assert.ok(!isPlaced(w, 5, 21, 5), 'broken again');
});

test('bad_house: 15 placed blocks inside one 7 x 7 x 7 box', () => {
  const w = flatWorld();
  // a lopsided ring of walls 5 x 5, two high: 14 blocks first
  const ring = [];
  for (let x = 10; x <= 14; x++) { ring.push([x, 10]); ring.push([x, 14]); }
  for (let z = 11; z <= 13; z++) { ring.push([10, z]); ring.push([14, z]); }
  let n = 0;
  for (const [x, z] of ring) {
    for (const y of [21, 22]) {
      if (n === 14) break;
      place(w, x, y, z, 'oak_planks'); n++;
      assert.equal(houseCluster(w, x, y, z), false, 'not yet at ' + n);
    }
  }
  place(w, 12, 23, 12, 'oak_planks');
  assert.equal(houseCluster(w, 12, 23, 12), true, 'the 15th block');
});

test('houseClusterBox: the fullest 7 x 7 x 7 box round a cell, and the middle of what was placed in it', () => {
  const w = flatWorld();
  // walls round a 3 x 3 floor (outer 5 x 5, x and z 10..14), two high, and a roof over them at y 23
  for (let y = 21; y <= 22; y++) for (let z = 10; z <= 14; z++) for (let x = 10; x <= 14; x++) {
    if (x === 10 || x === 14 || z === 10 || z === 14) place(w, x, y, z, 'oak_planks');
  }
  assert.equal(houseClusterBox(w, 10, 21, 10).n, 32, 'the walls alone: 32 blocks');
  for (let z = 10; z <= 14; z++) for (let x = 10; x <= 14; x++) place(w, x, 23, z, 'oak_planks');
  const box = houseClusterBox(w, 12, 21, 14);
  assert.equal(box.n, 57, 'walls and roof, all of it in one box');
  assert.deepEqual([box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0], [6, 6, 6]);
  assert.ok(box.x0 <= 10 && box.x1 >= 14 && box.z0 <= 10 && box.z1 >= 14 && box.y0 <= 21 && box.y1 >= 23, JSON.stringify(box));
  assert.ok(box.x0 <= 12 && box.x1 >= 12 && box.y0 <= 21 && box.y1 >= 21 && box.z0 <= 14 && box.z1 >= 14, 'it holds the cell asked about');
  // the middle of the house: over the middle of the floor, a little up the walls
  const mid = placedCentre(w, box);
  assert.ok(Math.abs(mid.x - 12.5) < 1e-9 && Math.abs(mid.z - 12.5) < 1e-9, JSON.stringify(mid));
  assert.ok(mid.y > 22 && mid.y < 23.5, 'between the walls and the roof: ' + mid.y);
  assert.equal(houseCluster(w, 12, 21, 14), true, 'the same answer as bad_house');
  // too few, or too far
  assert.equal(houseClusterBox(flatWorld(), 12, 21, 12), null);
  assert.equal(houseClusterBox(w, 30, 21, 30), null, 'nowhere near it');
  assert.equal(placedCentre(w, { x0: 30, y0: 21, z0: 30, x1: 32, y1: 23, z1: 32 }), null, 'nothing placed there');
});

test('bad_house: 15 blocks strung out in a long line do not make a house', () => {
  const w = flatWorld();
  for (let x = 2; x < 17; x++) place(w, x, 21, 20, 'cobblestone');
  for (let x = 2; x < 17; x++) assert.equal(houseCluster(w, x, 21, 20), false);
  // generated stone right under them never counts
  assert.equal(houseCluster(w, 9, 20, 20), false);
});

test('pretty_thing: four colours side by side', () => {
  const w = flatWorld();
  place(w, 5, 21, 5, 'wool_red'); place(w, 6, 21, 5, 'wool_blue'); place(w, 7, 21, 5, 'flower_yellow');
  assert.equal(prettyRow(w, 7, 21, 5), false, 'three is not enough');
  place(w, 8, 21, 5, 'wool_green');
  assert.equal(prettyRow(w, 8, 21, 5), true, 'along x');
  assert.equal(prettyRow(w, 6, 21, 5), true, 'from any block in the row');
});

test('pretty_thing: along z and up a column too; repeats and plain blocks break the run', () => {
  const w = flatWorld();
  for (const [z, k] of [[10, 'wool_pink'], [11, 'wool_purple'], [12, 'wool_white'], [13, 'wool_charcoal']]) place(w, 20, 21, z, k);
  assert.equal(prettyRow(w, 20, 21, 13), true, 'along z');
  for (const [y, k] of [[21, 'wool_red'], [22, 'wool_yellow'], [23, 'wool_blue'], [24, 'wool_green']]) place(w, 30, y, 30, k);
  assert.equal(prettyRow(w, 30, 24, 30), true, 'a stack');

  const v = flatWorld();
  place(v, 5, 21, 5, 'wool_red'); place(v, 6, 21, 5, 'flower_red'); place(v, 7, 21, 5, 'wool_blue'); place(v, 8, 21, 5, 'wool_green');
  assert.equal(prettyRow(v, 8, 21, 5), false, 'a red flower and red wool are the same colour');
  const u = flatWorld();
  place(u, 5, 21, 5, 'wool_red'); place(u, 6, 21, 5, 'oak_planks'); place(u, 7, 21, 5, 'wool_blue'); place(u, 8, 21, 5, 'wool_green');
  assert.equal(prettyRow(u, 8, 21, 5), false, 'planks are not a colour');
  const g = flatWorld();
  g.setRaw(5, 21, 5, BLOCK.flower_white.id);    // a flower that grew there
  place(g, 6, 21, 5, 'wool_red'); place(g, 7, 21, 5, 'wool_blue'); place(g, 8, 21, 5, 'wool_green');
  assert.equal(prettyRow(g, 8, 21, 5), false, 'wild flowers do not count');
});

test('tower: standing on a block you placed at y 60 or higher', () => {
  const w = flatWorld();
  place(w, 10, 60, 10, 'dirt');
  assert.equal(onTower(w, bodyAt(10.5, 61, 10.5)), true);
  assert.equal(onTower(w, bodyAt(10.5, 61, 10.5, { onGround: false })), false, 'in the air above it');
  assert.equal(onTower(w, bodyAt(10.95, 61, 10.5)), true, 'on the edge of the block');
  place(w, 20, 59, 20, 'dirt');
  assert.equal(onTower(w, bodyAt(20.5, 60, 20.5)), false, 'y 59');
  w.setRaw(30, 62, 30, BLOCK.stone.id);
  assert.equal(onTower(w, bodyAt(30.5, 63, 30.5)), false, 'a natural cliff');
});

test('mountain_top: natural ground at y 64 or higher', () => {
  const w = flatWorld();
  w.setRaw(10, 64, 10, BLOCK.snow.id);
  w.setRaw(20, 63, 20, BLOCK.snow.id);
  assert.equal(onMountain(w, bodyAt(10.5, 65, 10.5)), true);
  assert.equal(onMountain(w, bodyAt(20.5, 64, 20.5)), false, 'y 63');
  place(w, 30, 70, 30, 'dirt');
  assert.equal(onMountain(w, bodyAt(30.5, 71, 30.5)), false, 'a placed pillar is not a mountain');
});

test('the natural surface ignores placed blocks and remembers broken ground', () => {
  const w = flatWorld();
  for (let y = 21; y < 40; y++) place(w, 4, y, 4, 'dirt');           // a pillar
  for (let y = 20; y > 12; y--) w.set(8, y, 8, AIR, { by: 'local' }); // a shaft
  const s = naturalSurface(w);
  assert.equal(w.topY(4, 4), 39);
  assert.equal(s[4 * w.sx + 4], 20, 'under the pillar');
  assert.equal(w.topY(8, 8), 12);
  assert.equal(s[8 * w.sx + 8], 20, 'over the shaft');
  assert.equal(s[0], 20, 'untouched column');
});

test('dig_down: 12 blocks under the surface, in a cell you broke', () => {
  const w = flatWorld();
  const surface = Int16Array.from(w.top);
  for (let y = 20; y >= 9; y--) w.set(8, y, 8, AIR, { by: 'local' });
  assert.equal(dugDown(w, surface, bodyAt(8.5, 10, 8.5)), false, '11 down');
  assert.equal(dugDown(w, surface, bodyAt(8.5, 9, 8.5)), true, '12 down');
  // a cave: deep, but nobody dug it
  w.setRaw(30, 5, 30, AIR); w.setRaw(30, 6, 30, AIR);
  assert.equal(dugDown(w, surface, bodyAt(30.5, 5, 30.5)), false);
  // breaking below the sea line fills with water; that still counts
  for (let y = 20; y >= 9; y--) w.set(12, y, 12, y < 12 ? WATER : AIR, { by: 'local' });
  assert.equal(dugDown(w, surface, bodyAt(12.5, 9, 12.5)), true);
});

test('get_lost: 80 blocks from the cabin', () => {
  assert.equal(farFrom({ x: 100, z: 100 }, { x: 40, z: 50 }), false);
  assert.equal(farFrom({ x: 120.1, z: 50 }, { x: 40, z: 50 }), true);
});

// ---------------------------------------------------------------- watches

const DAY = 450;
function evening(watch, { from, until, still = true, outdoors = () => true, alive = () => true }) {
  let t = from, x = 10, hit = null;
  const dt = 1 / 30;
  while (t < until) {
    if (!still) x += 0.2;
    if (watch.step(dt, { t, outdoors: outdoors(t), alive: alive(t), x, z: 5 }) && hit === null) hit = t;
    t += dt / DAY;
  }
  return hit;
}

test('sunset: stand still from golden hour into dusk', () => {
  const hit = evening(createSunsetWatch(), { from: 0.5, until: 0.72 });
  assert.ok(hit !== null && hit >= 2 / 3 && hit < 0.668, 'ticks as the sun goes down, got ' + hit);
});

test('sunset: arriving at the end of golden hour still makes it, arriving at dusk does not', () => {
  assert.ok(evening(createSunsetWatch(), { from: 0.598, until: 0.72 }) !== null, 'from 0.598: 45 s before 0.70');
  assert.equal(evening(createSunsetWatch(), { from: 0.62, until: 0.72 }), null, 'from dusk: too late');
});

test('sunset: walking around, going indoors or dying resets it', () => {
  assert.equal(evening(createSunsetWatch(), { from: 0.5, until: 0.72, still: false }), null, 'walking');
  assert.equal(evening(createSunsetWatch(), { from: 0.5, until: 0.72, outdoors: t => !(t > 0.62 && t < 0.63) }), null, 'stepped inside for a moment');
  assert.equal(evening(createSunsetWatch(), { from: 0.5, until: 0.72, alive: t => !(t > 0.64 && t < 0.645) }), null, 'lost the thread');
});

test('sunset: shuffling within a few blocks is still standing still', () => {
  const w = createSunsetWatch();
  let t = 0.55, hit = false, k = 0;
  while (t < 0.7 && !hit) { hit = w.step(1 / 30, { t, outdoors: true, alive: true, x: 10 + Math.sin(k++ / 20) * 2, z: 5 }); t += 1 / 30 / DAY; }
  assert.ok(hit);
});

test('sunset: the watch survives a save', () => {
  const a = createSunsetWatch();
  let t = 0.55;
  for (; t < 0.62; t += 1 / 30 / DAY) a.step(1 / 30, { t, outdoors: true, alive: true, x: 1, z: 1 });
  const b = createSunsetWatch();
  b.fromJSON(JSON.parse(JSON.stringify(a.toJSON())));
  assert.ok(b.watched > 30);
  let hit = false;
  for (; t < 0.7 && !hit; t += 1 / 30 / DAY) hit = b.step(1 / 30, { t, outdoors: true, alive: true, x: 1, z: 1 });
  assert.ok(hit);
});

const phaseOf = t => (t < 0.62 ? 'day' : t < 0.70 ? 'dusk' : t < 0.96 ? 'night' : 'dawn');
function overnight(watch, alive, from = 0.6, until = 1.3) {
  for (let u = from; u < until; u += 0.002) {
    const t = u % 1;
    if (watch.step({ t, phase: phaseOf(t), alive: alive(t, u) })) return u;
  }
  return null;
}

test('first_night: alive at dawn', () => {
  const hit = overnight(createNightWatch(), () => true);
  assert.ok(hit !== null && hit >= 0.96 && hit < 0.965, 'at the first light, got ' + hit);
});

test('first_night: losing the thread in the night and waking up still counts', () => {
  assert.ok(overnight(createNightWatch(), t => !(t > 0.8 && t < 0.85)) !== null);
});

test('first_night: dead through the whole morning waits for the next night', () => {
  const w = createNightWatch();
  assert.equal(overnight(w, (t, u) => !(u > 0.9 && u < 1.2), 0.6, 1.5), null);
  assert.equal(w.sawNight, false, 'reset once the morning passed');
  assert.ok(overnight(w, () => true, 1.5, 2.3) !== null, 'the next night works');
});

test('first_night: no night, no tick (a day that starts at noon and stays in the day)', () => {
  assert.equal(overnight(createNightWatch(), () => true, 0.3, 0.6), null);
});

function fall(watch, from, to, { water = true, groundAt = null } = {}) {
  const b = bodyAt(0.5, from, 0.5);
  watch.step(b);
  b.onGround = false;
  let hit = false;
  for (let y = from; y >= to; y -= 0.3) {
    b.pos.y = y;
    b.inWater = water && y <= to + 0.3;
    if (groundAt !== null && y <= groundAt) { b.onGround = true; b.inWater = false; }
    hit = watch.step(b) || hit;
  }
  return hit;
}

test('high_dive: falling 8 blocks into water', () => {
  assert.equal(fall(createDiveWatch(), 40, 31), true, 'about 9 blocks');
  assert.equal(fall(createDiveWatch(), 36, 31), false, 'about 5 blocks');
  assert.equal(fall(createDiveWatch(), 40, 31, { water: false }), false, 'onto land');
});

test('high_dive: a jump up first counts from the top of the jump', () => {
  const w = createDiveWatch(), b = bodyAt(0.5, 31, 0.5);
  w.step(b);
  b.onGround = false;
  for (let y = 31; y < 32.2; y += 0.2) { b.pos.y = y; w.step(b); }
  let hit = false;
  for (let y = 32.2; y > 23.8; y -= 0.3) { b.pos.y = y; b.inWater = y < 24.1; hit = w.step(b) || hit; }
  assert.equal(hit, true, '8.1 blocks from the top of the jump');
});

test('high_dive: swimming about and climbing out does not count', () => {
  const w = createDiveWatch(), b = bodyAt(0.5, 25, 0.5, { onGround: false, inWater: true });
  for (let i = 0; i < 20; i++) assert.equal(w.step(b), false);
  b.inWater = false; b.pos.y = 25.6; w.step(b);
  b.inWater = true; b.pos.y = 25; assert.equal(w.step(b), false);
});

// ---------------------------------------------------------------- the old house (story v3, chapter 3)

// A little house on the flat world: the floor is the stone at y 20, the room is x 10..12, y 21..23, z 10..12.
const INSIDE = { x0: 10, y0: 21, z0: 10, x1: 12, y1: 23, z1: 12 };

test('sketchLeft: the sketched cells still air', () => {
  const w = flatWorld();
  const sketch = [{ x: 9, y: 21, z: 10, id: BLOCK.oak_planks.id }, { x: 9, y: 22, z: 10, id: BLOCK.oak_planks.id }, { x: 13, y: 23, z: 12, id: BLOCK.oak_log.id }];
  assert.equal(sketchLeft(w, sketch), 3);
  place(w, 9, 21, 10, 'oak_planks');
  assert.equal(sketchLeft(w, sketch), 2);
  place(w, 9, 22, 10, 'cobblestone');
  assert.equal(sketchLeft(w, sketch), 1, 'any block fills a cell, not only the one it had');
  place(w, 13, 23, 12, 'oak_log');
  assert.equal(sketchLeft(w, sketch), 0);
  w.set(9, 22, 10, AIR, { by: 'local' });
  assert.equal(sketchLeft(w, sketch), 1, 'broken out again');
  assert.equal(sketchLeft(w, []), 0);
  assert.equal(sketchLeft(w, null), 0, 'no sketch: nothing left');
});

test('insideBox: whole cells, inclusive at both ends', () => {
  assert.equal(insideBox({ x: 10.5, y: 21, z: 10.5 }, INSIDE), true, 'feet on the floor');
  assert.equal(insideBox({ x: 12.99, y: 23.9, z: 12.99 }, INSIDE), true, 'the far top corner cell');
  assert.equal(insideBox({ x: 10, y: 21, z: 10 }, INSIDE), true, 'a cell by its corner');
  assert.equal(insideBox({ x: 9.99, y: 21, z: 11 }, INSIDE), false, 'in the west wall');
  assert.equal(insideBox({ x: 13, y: 21, z: 11 }, INSIDE), false, 'in the east wall');
  assert.equal(insideBox({ x: 11, y: 21, z: 13.2 }, INSIDE), false);
  assert.equal(insideBox({ x: 11, y: 24, z: 11 }, INSIDE), false, 'on the roof');
  assert.equal(insideBox({ x: 11, y: 20.5, z: 11 }, INSIDE), false, 'under the floor');
  assert.equal(insideBox({ x: 11, y: 20.995, z: 11 }, INSIDE), true, 'feet a hair under the floor line still stand on it');
  const footprint = { x0: 9, z0: 9, x1: 13, z1: 13 };
  assert.equal(insideBox({ x: 9.2, y: 70, z: 13.8 }, footprint), true, 'a footprint is as tall as the world');
  assert.equal(insideBox({ x: 14, y: 21, z: 11 }, footprint), false);
  assert.equal(insideBox(null, INSIDE), false);
  assert.equal(insideBox({ x: 11, y: 21, z: 11 }, null), false);
});

test('lightInside: a torch or lantern you placed, inside the walls', () => {
  const w = flatWorld();
  assert.equal(lightInside(w, INSIDE), false, 'dark');
  w.setRaw(11, 21, 11, BLOCK.torch.id);
  assert.equal(lightInside(w, INSIDE), false, 'a torch the world came with is not yours');
  assert.equal(lightInside(w, INSIDE, false), true, 'unless any light will do');
  place(w, 8, 21, 11, 'torch');
  assert.equal(lightInside(w, INSIDE), false, 'yours, but outside the door');
  place(w, 11, 24, 11, 'torch');
  assert.equal(lightInside(w, INSIDE), false, 'yours, but on the roof');
  place(w, 12, 22, 10, 'lantern');
  assert.equal(lightInside(w, INSIDE), true, 'a lantern on the wall inside');
  w.set(12, 22, 10, AIR, { by: 'local' });
  assert.equal(lightInside(w, INSIDE), false, 'taken down again');
  place(w, 10, 21, 12, 'torch');
  assert.equal(lightInside(w, INSIDE), true, 'the torch in the corner');
  assert.equal(placedLights(w).length, 3, 'it reads the same list a resumed chapter does');
  assert.equal(lightInside(w, null), false);
});

test('lightInside: any light inside a footprint, floor to sky', () => {
  const w = flatWorld();
  const footprint = { x0: 10, z0: 10, x1: 12, z1: 12 };
  assert.equal(lightInside(w, footprint, false), false);
  w.setRaw(11, 40, 11, BLOCK.lantern.id);
  assert.equal(lightInside(w, footprint, false), true);
  assert.equal(lightInside(w, footprint), false, 'still not one you placed');
});

// The yard the island really has (gen.js places.oldChest): no house and no light on it, so nothing is lit
// until you build a house of your own there and put a torch inside it.
test('the generated yard: no light anyone placed, and none of it is a shelter until you build one', () => {
  const world = new World(CONFIG.world, 12345);
  const { oldChest, yard } = generate(world, 12345, { mode: 'story' });
  assert.equal(placedLights(world).length, 0, 'no torch you placed');
  // a torch on the open grass between the yard point and the chest: placed, but not sheltered
  const x = Math.floor(yard.x) - 1, z = oldChest.z + 3, g = yard.y;
  world.set(x, g, z, BLOCK.torch.id, { by: 'local' });
  assert.deepEqual(placedLights(world), [{ x, y: g, z }]);
  assert.equal(sheltered(world, x, g, z).ok, false, 'out on the lawn');
  // four walls two high round it (a doorway in the south one) and a roof: now it is lit
  for (let y = g; y <= g + 1; y++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2 || (dx === 0 && dz === 2)) continue;
    world.set(x + dx, y, z + dz, BLOCK.oak_planks.id, { by: 'local' });
  }
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) world.set(x + dx, g + 2, z + dz, BLOCK.oak_planks.id, { by: 'local' });
  assert.equal(sheltered(world, x, g, z).ok, true, JSON.stringify(sheltered(world, x, g, z)));
});
