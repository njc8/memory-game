// Story mode's island: the paper block (kept: block ids never move), the kid's old house in ruins
// (docs/STORY.md "The old house", docs/PHASE4.md lane W), what the story's chests hold, and the yard point.
// Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, breakInfo } from '../src/world/blocks.js';
import { raycastVoxels } from '../src/world/raycast.js';
import { items } from '../src/items/items.js';
import { generate } from '../src/world/gen.js';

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
const inside = (c, x, z) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1;
const key = o => o.x + ',' + o.y + ',' + o.z;
const EYE = CONFIG.player.eye;
// docs/PHASE4.md: a missing cell is within 4.5 blocks, in line of sight, of where a player can stand.
const REACH = 4.5;

// The house as the kid built it (docs/STORY.md: five by five, plank walls three high with log corners, a
// doorway in the east wall, a window in each other wall, a stepped roof of four layers of bricks), written
// out here on its own so the generator is checked against the design and not against itself.
// c is {x, z, y}: the cabin's middle and the yard's height. Returns the block the whole house's shell holds
// in a cell, AIR for the doorway and the windows, or -1 where the cell is not the shell's (the room, the yard).
function wholeHouse(c, x, y, z) {
  const dx = x - c.x, dz = z - c.z, h = y - c.y, ax = Math.abs(dx), az = Math.abs(dz);
  if (h >= 4 && h <= 7) return Math.max(ax, az) <= 7 - h ? BLOCK.bricks.id : -1;
  if (h >= 1 && h <= 3 && Math.max(ax, az) === 2) {
    if (dx === 2 && dz === 0 && h <= 2) return AIR;
    if (h === 2 && ((dz === 2 && dx === 0) || (dx === -2 && dz === 0) || (dz === -2 && dx === 0))) return AIR;
    return ax === 2 && az === 2 ? BLOCK.oak_log.id : BLOCK.oak_planks.id;
  }
  return -1;
}
// Every cell of the shell: the walls (h 1 to 3) and the roof (h 4 to 7).
function shellCells(c) {
  const walls = [], roof = [];
  for (let h = 1; h <= 7; h++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const p = { x: c.x + dx, y: c.y + h, z: c.z + dz }, id = wholeHouse(c, p.x, p.y, p.z);
    if (id > 0) (h <= 3 ? walls : roof).push({ ...p, id });
  }
  return { walls, roof };
}
// A world with some cells read as something else (a sketched cell filled in), without touching the world.
function overlay(world, cells) {
  const m = new Map(cells.map(k => [key(k), k.id]));
  return { get: (x, y, z) => { const v = m.get(x + ',' + y + ',' + z); return v === undefined ? world.get(x, y, z) : v; } };
}
// Where a player can stand to do the mending: on the ground outside (the yard's grass or the path, the
// doorway too) or on the floor inside (boards, or the turf where one rotted), feet at the floor's height,
// with room for the body. Not on the rubble, the stump, the hay or the furniture.
function standCells(w, house) {
  const out = [], y = house.floorY, room = house.inside;
  const GROUND = new Set([BLOCK.grass.id, BLOCK.dirt.id, BLOCK.path.id]), FLOOR = new Set([BLOCK.oak_planks.id, BLOCK.grass.id]);
  for (let z = house.z0 - 6; z <= house.z1 + 6; z++) for (let x = house.x0 - 6; x <= house.x1 + 6; x++) {
    const under = w.get(x, y - 1, z), inRoom = x >= room.x0 && x <= room.x1 && z >= room.z0 && z <= room.z1;
    if (!(inRoom ? FLOOR : GROUND).has(under)) continue;
    if (BLOCKS[w.get(x, y, z)].solid || BLOCKS[w.get(x, y + 1, z)].solid) continue;
    out.push({ x, y, z, inRoom });
  }
  return out;
}
// A click can fill a cell when the game's own view ray (src/world/raycast.js: it stops at anything that is
// not air, a tuft of grass too) from the eye of someone standing there to the cell's middle meets that cell
// first, within REACH. `w` reads the cell as filled. Returns the standing cell it works from, or null.
function reachFrom(w, stands, cell) {
  for (const s of stands) {
    const o = { x: s.x + 0.5, y: s.y + EYE, z: s.z + 0.5 };
    const d = { x: cell.x + 0.5 - o.x, y: cell.y + 0.5 - o.y, z: cell.z + 0.5 - o.z };
    if (Math.hypot(d.x, d.y, d.z) > REACH) continue;
    const hit = raycastVoxels(w, o, d, REACH, id => id !== AIR);
    if (hit && hit.x === cell.x && hit.y === cell.y && hit.z === cell.z) return s;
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

test('story is the default mode and returns its places', () => {
  const { world, res } = story(12345);
  const plain = new World(CONFIG.world, 12345);
  const res2 = generate(plain, 12345);
  let same = true;
  for (let i = 0; i < world.data.length && same; i++) same = world.data[i] === plain.data[i];
  assert.ok(same, 'generate(world, seed) builds the story island');
  assert.deepEqual(res2.spawn, res.spawn);
  assert.deepEqual(res2.house, res.house, 'the same seed ruins the house the same way');
  assert.deepEqual(res2.chests, res.chests);
  assert.deepEqual(res2.info.cabin, res.info.cabin, 'the same rubble and grass');
  assert.deepEqual(res.notes.map(n => n.text), ['DONT TELL ANYONE'], 'the one generated note is the kid\'s sign');
  for (const k of ['spawn', 'cabin', 'house', 'chests', 'yard', 'mine', 'meadowDesk']) assert.ok(res[k], 'returns ' + k);
  for (const k of ['desk', 'papers', 'flower']) assert.equal(res[k], undefined, 'no phase 2 prologue: ' + k);
  for (const k of ['x0', 'z0', 'x1', 'z1']) assert.equal(typeof res.cabin[k], 'number');
  assert.equal(res.info.mode, 'story');
  assert.deepEqual(world.genInfo.story.cabin, res.cabin);
  assert.equal(world.genInfo.story.house, res.house);
  assert.throws(() => generate(new World(CONFIG.world, 1), 1, { mode: 'moon' }), /unknown world mode/);
  const flat = generate(new World(CONFIG.world, 5), 5, { mode: 'flat' });
  assert.equal(flat.house, undefined, 'the flat world has no old house');
  assert.equal(flat.chests, undefined, 'and no filled chests');
});

eachSeed('places.house: the footprint, the floor, the doorway, the chest and the room', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  assert.deepEqual(Object.keys(h).sort(), ['chest', 'door', 'floorY', 'inside', 'sketch', 'x0', 'x1', 'z0', 'z1']);
  assert.deepEqual({ x0: h.x0, z0: h.z0, x1: h.x1, z1: h.z1 }, res.cabin, 'the cabin\'s footprint');
  assert.deepEqual([h.x1 - h.x0, h.z1 - h.z0], [4, 4], 'five by five');
  // the floor: your feet are at floorY on it
  assert.equal(h.floorY, c.y + 1);
  assert.deepEqual(h.inside, { x0: h.x0 + 1, y0: h.floorY, z0: h.z0 + 1, x1: h.x1 - 1, y1: h.floorY + 2, z1: h.z1 - 1 }, 'within the walls, from the floor\'s top to under the roof');
  for (let z = h.inside.z0; z <= h.inside.z1; z++) for (let x = h.inside.x0; x <= h.inside.x1; x++) {
    assert.ok(solid(world, x, h.floorY - 1, z), 'a floor under the room');
    assert.equal(wholeHouse(c, x, h.inside.y1 + 1, z), BLOCK.bricks.id, 'the roof\'s lowest layer is right over the room');
  }
  // the doorway's lower cell, in the east wall, open two high
  assert.deepEqual(h.door, { x: h.x1, y: h.floorY, z: c.z });
  assert.equal(world.get(h.door.x, h.door.y, h.door.z), AIR);
  assert.equal(world.get(h.door.x, h.door.y + 1, h.door.z), AIR);
  assert.equal(world.get(h.chest.x, h.chest.y, h.chest.z), BLOCK.chest.id);
  for (const k of h.sketch) for (const a of ['x', 'y', 'z', 'id']) assert.ok(Number.isInteger(k[a]), 'sketch ' + a);
});

eachSeed('eight to ten cells are missing: each is air now and held planks, a log or roof bricks in the whole house', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  assert.ok(h.sketch.length >= 8 && h.sketch.length <= 10, 'sketched cells: ' + h.sketch.length);
  assert.equal(new Set(h.sketch.map(key)).size, h.sketch.length, 'no cell twice');
  const kinds = new Set();
  for (const k of h.sketch) {
    assert.equal(world.get(k.x, k.y, k.z), AIR, 'air in the world: ' + key(k));
    const was = wholeHouse(c, k.x, k.y, k.z);
    assert.ok(was > 0, 'solid in the whole house: ' + key(k));
    assert.equal(k.id, was, 'the block it had: ' + BLOCKS[k.id].key + ' at ' + key(k));
    assert.ok(k.y <= c.y + 4, 'a wall cell or the roof\'s lowest layer, never an upper roof layer');
    kinds.add(BLOCKS[k.id].key);
  }
  assert.deepEqual([...kinds].sort(), ['bricks', 'oak_log', 'oak_planks'], 'a log corner, wall planks and roof bricks');
  // lower cells come first: nothing on the list is under a cell listed before it
  h.sketch.forEach((k, i) => {
    for (const up of h.sketch.slice(0, i)) assert.ok(!(up.x === k.x && up.z === k.z && up.y > k.y), 'listed bottom up');
  });
});

eachSeed('every missing cell can be clicked from the ground outside or the floor inside, whatever order they are filled in', seed => {
  const { world, res } = story(seed), h = res.house;
  const stands = standCells(world, h), listed = new Set(h.sketch.map(key));
  assert.ok(stands.filter(s => s.inRoom).length >= 4, 'room to stand on the floor');
  // nobody has to stand in a missing cell
  for (const s of stands) assert.ok(!listed.has(key(s)) && !listed.has(key({ ...s, y: s.y + 1 })));
  const mended = overlay(world, h.sketch);
  let fromYard = 0, fromFloor = 0;
  for (const k of h.sketch) {
    // with every other cell already filled in (the hardest order), and with none filled yet (the first click)
    const last = reachFrom(mended, stands, k), first = reachFrom(overlay(world, [k]), stands, k);
    assert.ok(last, 'seed ' + seed + ': out of reach once the others are back: ' + key(k));
    assert.ok(first, 'seed ' + seed + ': out of reach at first: ' + key(k));
    if (last.inRoom) fromFloor++; else fromYard++;
  }
  assert.ok(fromYard >= 1 && fromFloor >= 1, 'some from the yard, some from the floor');
});

eachSeed('filled in, the house has four whole walls and a full lowest roof layer', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  const mended = overlay(world, h.sketch), { walls, roof } = shellCells(c);
  assert.equal(walls.length, 16 * 3 - 2 - 3, 'the walls, apart from the doorway and the three windows');
  for (const k of walls) assert.equal(mended.get(k.x, k.y, k.z), k.id, 'a whole wall at ' + key(k));
  const lowest = roof.filter(k => k.y === c.y + 4);
  assert.equal(lowest.length, 49);
  for (const k of lowest) assert.equal(mended.get(k.x, k.y, k.z), BLOCK.bricks.id, 'roof at ' + key(k));
  // the doorway and the windows are still open
  for (const [dx, hh, dz] of [[2, 1, 0], [2, 2, 0], [0, 2, 2], [-2, 2, 0], [0, 2, -2]]) assert.equal(mended.get(c.x + dx, c.y + hh, c.z + dz), AIR);
  // and the room is closed to the sky: every column of it has the roof over it
  for (let z = h.inside.z0; z <= h.inside.z1; z++) for (let x = h.inside.x0; x <= h.inside.x1; x++) assert.equal(mended.get(x, h.inside.y1 + 1, z), BLOCK.bricks.id);
});

eachSeed('it is a ruin and still a house: a corner down to a stump, part of the roof open to the sky, the rest standing', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin, { walls, roof } = shellCells(c);
  const stands = k => world.get(k.x, k.y, k.z) === k.id;
  const wallsUp = walls.filter(stands).length, roofUp = roof.filter(stands).length;
  assert.ok(wallsUp / walls.length >= 0.85, 'most of the walls stand: ' + wallsUp + '/' + walls.length);
  assert.ok(roofUp / roof.length >= 0.7, 'most of the roof stands: ' + roofUp + '/' + roof.length);
  // nothing of the shell is in the wrong place
  for (const k of walls.concat(roof)) assert.ok(stands(k) || world.get(k.x, k.y, k.z) === AIR, 'something else in the shell at ' + key(k));
  // one corner has collapsed from the top down, its lowest log still standing; the other three are whole
  let fallen = 0;
  for (const [dx, dz] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
    const logs = [1, 2, 3].map(hh => world.get(c.x + dx, c.y + hh, c.z + dz) === BLOCK.oak_log.id);
    if (logs.every(Boolean)) continue;
    fallen++;
    assert.deepEqual(logs, [true, false, false], 'a stump');
    // and the wall beside it has lost its top
    assert.equal(world.get(c.x + dx - Math.sign(dx), c.y + 3, c.z + dz), AIR);
    assert.equal(world.get(c.x + dx, c.y + 3, c.z + dz - Math.sign(dz)), AIR);
  }
  assert.equal(fallen, 1, 'one corner');
  // a hole open to the sky over part of the room: its lowest layer is on the list, the layers above are gone
  const listed = new Set(h.sketch.map(key));
  let open = 0;
  for (let z = h.inside.z0; z <= h.inside.z1; z++) for (let x = h.inside.x0; x <= h.inside.x1; x++) {
    let clear = true;
    for (let y = h.inside.y1 + 1; y < world.sy && clear; y++) clear = world.get(x, y, z) === AIR;
    if (!clear) { assert.ok(!listed.has(key({ x, y: c.y + 4, z })), 'a listed roof cell with roof left over it'); continue; }
    open++;
    assert.ok(listed.has(key({ x, y: c.y + 4, z })), 'the hole\'s lowest layer is to be put back');
  }
  assert.ok(open >= 2 && open <= 5, 'part of the room, not all of it: ' + open + ' of 9');
  // the upper layers that are gone are not on the list
  const gone = roof.filter(k => !stands(k) && !listed.has(key(k)));
  assert.ok(gone.length >= open && gone.every(k => k.y > c.y + 4), 'upper roof layers simply gone: ' + gone.length);
  // from the yard point the break shows: the first thing in view toward at least three of the missing cells
  // is where that cell was (nothing stands in front of it)
  const eye = { x: res.yard.x, y: res.yard.y + EYE, z: res.yard.z };
  let seen = 0;
  for (const k of h.sketch) {
    const d = { x: k.x + 0.5 - eye.x, y: k.y + 0.5 - eye.y, z: k.z + 0.5 - eye.z };
    const hit = raycastVoxels(overlay(world, [k]), eye, d, 20, id => id !== AIR);
    if (hit && key(hit) === key(k)) seen++;
  }
  assert.ok(seen >= 3, 'missing cells in view from the yard: ' + seen);
});

eachSeed('a little rubble on the ground and the floor, tall grass through the floor, none of it in a missing cell', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin, listed = new Set(h.sketch.map(key));
  const RUBBLE = new Set([BLOCK.bricks.id, BLOCK.oak_planks.id, BLOCK.oak_log.id]);
  assert.ok(c.rubble.length >= 3 && c.rubble.length <= 5, 'a few fallen blocks: ' + c.rubble.length);
  let onFloor = 0;
  for (const r of c.rubble) {
    assert.equal(world.get(r.x, r.y, r.z), r.id);
    assert.ok(RUBBLE.has(r.id), 'what the house is made of');
    assert.equal(r.y, h.floorY, 'lying on the ground or the floor');
    assert.ok(solid(world, r.x, r.y - 1, r.z) && world.get(r.x, r.y + 1, r.z) === AIR, 'one block, nothing on it');
    assert.ok(!listed.has(key(r)), 'rubble in a missing cell');
    assert.ok(Math.max(h.x0 - r.x, r.x - h.x1, h.z0 - r.z, r.z - h.z1) <= 3, 'by the house');
    // never in the doorway, on the doorstep, or between the door and the chest
    assert.ok(!(r.z === h.door.z && r.x >= h.chest.x && r.x <= h.door.x + 1), 'rubble in the way at ' + key(r));
    if (inside(h.inside, r.x, r.z)) onFloor++;
  }
  assert.ok(onFloor >= 1 && onFloor < c.rubble.length, 'some on the floor, some on the ground outside');
  assert.ok(c.grass.length >= 2 && c.grass.length <= 3, 'tufts: ' + c.grass.length);
  for (const g of c.grass) {
    assert.equal(world.get(g.x, g.y, g.z), BLOCK.tall_grass.id);
    assert.ok(inside(h.inside, g.x, g.z) && g.y === h.floorY, 'on the floor of the room');
    assert.equal(world.get(g.x, g.y - 1, g.z), BLOCK.grass.id, 'through a board that rotted to turf');
    assert.ok(!listed.has(key(g)), 'grass in a missing cell');
    assert.notEqual(g.z, h.door.z, 'no tuft between the door and the chest');
  }
  // and that is all: on the house's own square (two blocks out from the walls, where no plant grows) there
  // is nothing but the shell, the furniture, the garden's hay, the rubble and the grass (no torch, no
  // stray block in a missing cell)
  const known = new Map([...c.rubble.map(r => [key(r), r.id]), ...c.grass.map(g => [key(g), BLOCK.tall_grass.id]),
    [key(c.chest), BLOCK.chest.id], [key(c.table), BLOCK.crafting_table.id]]);
  for (let y = c.y + 1; y <= c.y + 9; y++) for (let z = h.z0 - 2; z <= h.z1 + 2; z++) for (let x = h.x0 - 2; x <= h.x1 + 2; x++) {
    const id = world.get(x, y, z), k = key({ x, y, z });
    if (id === AIR || id === BLOCK.hay_bale.id) continue;
    if (known.has(k)) { assert.equal(id, known.get(k)); continue; }
    assert.equal(id, wholeHouse(c, x, y, z), 'seed ' + seed + ': a stray ' + BLOCKS[id].key + ' at ' + k);
  }
});

eachSeed('no torch burns in or near the house: none within 8 blocks', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  const LIGHTS = new Set(BLOCKS.filter(b => b && b.emit > 0).map(b => b.id));
  assert.ok(LIGHTS.has(BLOCK.torch.id) && LIGHTS.has(BLOCK.lantern.id));
  // 8 blocks out from the walls on every side, from 8 under the yard up to the sky (the kid's mine, deep
  // under the meadow, keeps its torches farther off than that)
  for (let y = c.y - 8; y < world.sy; y++) for (let z = h.z0 - 8; z <= h.z1 + 8; z++) for (let x = h.x0 - 8; x <= h.x1 + 8; x++) {
    assert.ok(!LIGHTS.has(world.get(x, y, z)), 'seed ' + seed + ': a ' + BLOCKS[world.get(x, y, z)].key + ' at ' + [x, y, z]);
  }
  for (const t of res.mine.torches) assert.ok(Math.max(h.x0 - t.x, t.x - h.x1, h.z0 - t.z, t.z - h.z1, c.y - t.y) > 8, 'a mine torch near the house');
  assert.equal(c.torch, undefined);
  assert.equal(c.doorTorch, undefined);
  // the log by the door is still there, with nothing on it
  assert.equal(world.get(c.log.x, c.log.y, c.log.z), BLOCK.oak_log.id);
  assert.equal(world.get(c.log.x, c.log.y + 1, c.log.z), AIR);
});

eachSeed('the chest and the crafting table are inside, the chest where someone in the doorway sees it', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin, r = h.inside;
  assert.deepEqual(h.chest, c.chest);
  assert.equal(world.get(c.table.x, c.table.y, c.table.z), BLOCK.crafting_table.id);
  for (const p of [h.chest, c.table]) {
    assert.ok(p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1 && p.z >= r.z0 && p.z <= r.z1, 'inside the walls');
    assert.equal(p.y, h.floorY, 'on the floor');
  }
  // the chest sits under the west window, straight across the room from the doorway
  assert.equal(h.chest.x, h.x0 + 1);
  assert.equal(h.chest.z, h.door.z);
  assert.equal(world.get(h.x0, h.chest.y + 1, h.chest.z), AIR, 'the window above the chest');
  // standing in the doorway, the first thing under the crosshair on the way to the chest is the chest
  const eye = { x: h.door.x + 0.5, y: h.door.y + EYE, z: h.door.z + 0.5 };
  for (const ty of [0.5, 0.95]) {
    const d = { x: h.chest.x + 0.5 - eye.x, y: h.chest.y + ty - eye.y, z: h.chest.z + 0.5 - eye.z };
    const hit = raycastVoxels(world, eye, d, CONFIG.player.reach, id => id !== AIR);
    assert.ok(hit && key(hit) === key(h.chest), 'seed ' + seed + ': from the doorway you see ' + (hit ? BLOCKS[hit.id].key : 'nothing'));
    assert.ok(hit.dist <= REACH);
  }
  let paper = 0;
  for (let i = 0; i < world.data.length; i++) if (world.data[i] === BLOCK.paper.id) paper++;
  assert.equal(paper, 0, 'seed ' + seed + ': no paper desk');
});

eachSeed('places.chests: the kid\'s torch in the house chest, the kid\'s diamond in the mine\'s, each there once', seed => {
  const { world, res } = story(seed);
  assert.deepEqual(res.chests, [
    { x: res.house.chest.x, y: res.house.chest.y, z: res.house.chest.z, items: ['torch'], once: true },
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

eachSeed('the island\'s spawn is the yard point outside the house, looking at it', seed => {
  const { world, res } = story(seed);
  const s = res.spawn, y = res.yard, c = res.info.cabin;
  assert.deepEqual(world.spawn, s, 'world.spawn is the spawn');
  assert.deepEqual([s.x, s.y, s.z, s.yaw], [y.x, y.y, y.z, y.yaw]);
  assert.deepEqual([Math.floor(s.x) - c.x, Math.floor(s.z) - c.z], [4, 9], '9 blocks south and 4 east of it');
  assert.ok(!inside(res.cabin, Math.floor(s.x), Math.floor(s.z)), 'outside');
  assert.ok(solid(world, Math.floor(s.x), s.y - 1, Math.floor(s.z)), 'standing on the ground');
});

eachSeed('the door stands open: a few steps take you from the middle of the room out onto the path', seed => {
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
  assert.ok(out > 0 && out <= 3, 'seed ' + seed + ': steps out of the house ' + out);
});
