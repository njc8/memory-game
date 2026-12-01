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
import { nearestTree } from '../src/story/route.js';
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
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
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
// The house's cells by part. The room's shell is `walls` (h 1 to 3) and `roof`: the lowest roof layer over the
// room and over the walls, five by five. `eave` is that layer's overhang, one block out all round (not the
// shell: what is gone from it stays gone). `upper` is the three roof layers above.
function houseCells(c) {
  const walls = [], roof = [], eave = [], upper = [];
  for (let h = 1; h <= 7; h++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const p = { x: c.x + dx, y: c.y + h, z: c.z + dz }, id = wholeHouse(c, p.x, p.y, p.z);
    if (id <= 0) continue;
    (h <= 3 ? walls : h > 4 ? upper : Math.max(Math.abs(dx), Math.abs(dz)) === 3 ? eave : roof).push({ ...p, id });
  }
  return { walls, roof, eave, upper };
}
// From the middle of the room, through everything that is not solid: every way out of the footprint's
// wall-high slab, as the cell it leaves from and the direction it leaves in.
function leaks(w, h, c) {
  const inSlab = (x, y, z) => x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1 && y >= h.floorY && y <= h.inside.y1;
  const seen = new Set(), out = [], stack = [[c.x, h.floorY, c.z]];
  while (stack.length) {
    const [x, y, z] = stack.pop(), k = x + ',' + y + ',' + z;
    if (seen.has(k)) continue;
    seen.add(k);
    for (const [dx, dy, dz] of N6) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (BLOCKS[w.get(nx, ny, nz)].solid) continue;
      if (inSlab(nx, ny, nz)) stack.push([nx, ny, nz]); else out.push({ from: x + ',' + y + ',' + z, up: dy });
    }
  }
  return out;
}
// Groups cells that touch (faces, edges or corners) into patches.
function patches(cells) {
  const left = new Map(cells.map(k => [key(k), k])), out = [];
  while (left.size) {
    const first = left.values().next().value, patch = [], stack = [first];
    left.delete(key(first));
    while (stack.length) {
      const k = stack.pop();
      patch.push(k);
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const n = left.get(key({ x: k.x + dx, y: k.y + dy, z: k.z + dz }));
        if (n) { left.delete(key(n)); stack.push(n); }
      }
    }
    out.push(patch);
  }
  return out;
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

eachSeed('eleven to fourteen cells are missing: each is air now and held planks, a log or roof bricks in the whole house', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  assert.ok(h.sketch.length >= 11 && h.sketch.length <= 14, 'sketched cells: ' + h.sketch.length);
  assert.equal(new Set(h.sketch.map(key)).size, h.sketch.length, 'no cell twice');
  const kinds = new Set();
  for (const k of h.sketch) {
    assert.equal(world.get(k.x, k.y, k.z), AIR, 'air in the world: ' + key(k));
    const was = wholeHouse(c, k.x, k.y, k.z);
    assert.ok(was > 0, 'solid in the whole house: ' + key(k));
    assert.equal(k.id, was, 'the block it had: ' + BLOCKS[k.id].key + ' at ' + key(k));
    assert.ok(k.y <= c.y + 4, 'a wall cell or the roof\'s lowest layer, never an upper roof layer');
    assert.ok(Math.max(Math.abs(k.x - c.x), Math.abs(k.z - c.z)) <= 2, 'the room\'s shell, never the eave: ' + key(k));
    // not buried: at least one face is open to the air, so its pencil outline shows from somewhere
    assert.ok(N6.some(([dx, dy, dz]) => world.get(k.x + dx, k.y + dy, k.z + dz) === AIR), 'a buried cell: ' + key(k));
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
    // with every other cell already filled in (the hardest order), and with none filled yet (the first click,
    // and what the pencil outlines look like: every one in plain sight of somewhere you can stand)
    const last = reachFrom(mended, stands, k), first = reachFrom(overlay(world, [k]), stands, k);
    assert.ok(last, 'seed ' + seed + ': out of reach once the others are back: ' + key(k));
    assert.ok(first, 'seed ' + seed + ': out of reach at first: ' + key(k));
    if (last.inRoom) fromFloor++; else fromYard++;
  }
  assert.ok(fromYard >= 1 && fromFloor >= 1, 'some from the yard, some from the floor');
});

eachSeed('filled in, the room is closed: four whole walls, a whole roof over the room and the walls, no way out but the door and the windows', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  const mended = overlay(world, h.sketch), { walls, roof } = houseCells(c);
  assert.equal(walls.length, 16 * 3 - 2 - 3, 'the walls, apart from the doorway and the three windows');
  for (const k of walls) assert.equal(mended.get(k.x, k.y, k.z), k.id, 'a whole wall at ' + key(k));
  assert.equal(roof.length, 25);
  for (const k of roof) assert.equal(mended.get(k.x, k.y, k.z), BLOCK.bricks.id, 'roof at ' + key(k));
  // everything missing from the shell is on the list, and nothing else is
  const listed = new Set(h.sketch.map(key));
  for (const k of walls.concat(roof)) assert.equal(world.get(k.x, k.y, k.z) !== k.id, listed.has(key(k)), 'listed exactly when missing: ' + key(k));
  assert.equal(h.sketch.length, walls.concat(roof).filter(k => world.get(k.x, k.y, k.z) !== k.id).length);
  // flood fill from the middle of the room: the only ways out are the doorway and the three windows, each
  // one cell wide (the doorway two high), and none goes up
  const at = (dx, hh, dz) => (c.x + dx) + ',' + (c.y + hh) + ',' + (c.z + dz);
  const ways = new Set([at(2, 1, 0), at(2, 2, 0), at(0, 2, 2), at(-2, 2, 0), at(0, 2, -2)]);
  const out = leaks(mended, h, c);
  for (const o of out) {
    assert.equal(o.up, 0, 'seed ' + seed + ': the room is open upward or downward at ' + o.from);
    assert.ok(ways.has(o.from), 'seed ' + seed + ': a way out at ' + o.from);
  }
  assert.deepEqual([...new Set(out.map(o => o.from))].sort(), [...ways].sort(), 'the doorway and every window are open (nothing grows or lies across them)');
  // as it stands the room is open to the sky, and the south window is two cells tall
  const now = leaks(world, h, c);
  assert.ok(now.some(o => o.up === 1), 'the ruin is open to the sky');
  assert.ok(now.some(o => o.from === at(0, 3, 2) && o.up === 0), 'the south window has lost its lintel');
});

eachSeed('it is a ruin and still a house: a corner down to a stump, a ragged stretch of roof open to the sky, a window frame down', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin, { walls, roof } = houseCells(c);
  const stands = k => world.get(k.x, k.y, k.z) === k.id;
  const wallsUp = walls.filter(stands).length, roofUp = roof.filter(stands).length;
  assert.ok(wallsUp / walls.length >= 0.8, 'most of the walls stand: ' + wallsUp + '/' + walls.length);
  assert.ok(roofUp / roof.length >= 0.7, 'most of the roof over the room and the walls stands: ' + roofUp + '/' + roof.length);
  // nothing of the shell is in the wrong place
  for (const k of walls.concat(roof)) assert.ok(stands(k) || world.get(k.x, k.y, k.z) === AIR, 'something else in the shell at ' + key(k));
  // one corner has collapsed from the top down, its lowest log still standing; the other three are whole
  let fallen = 0;
  for (const [dx, dz] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
    const logs = [1, 2, 3].map(hh => world.get(c.x + dx, c.y + hh, c.z + dz) === BLOCK.oak_log.id);
    if (logs.every(Boolean)) continue;
    fallen++;
    assert.deepEqual([dx, dz], [2, 2], 'the south-east corner, the one the yard looks at');
    assert.deepEqual(logs, [true, false, false], 'a stump');
    // and the wall beside it has lost its top
    assert.equal(world.get(c.x + dx - Math.sign(dx), c.y + 3, c.z + dz), AIR);
    assert.equal(world.get(c.x + dx, c.y + 3, c.z + dz - Math.sign(dz)), AIR);
  }
  assert.equal(fallen, 1, 'one corner');
  // the hole in the roof's lowest layer: five or six cells, ragged (not a rectangle), in one piece, part of it
  // over the room, every one open to the sky
  const hole = h.sketch.filter(k => k.y === c.y + 4);
  assert.ok(hole.length >= 5 && hole.length <= 6, 'the hole: ' + hole.length + ' cells');
  const xs = hole.map(k => k.x), zs = hole.map(k => k.z);
  assert.ok((Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...zs) - Math.min(...zs) + 1) > hole.length, 'a ragged shape, not a rectangle');
  assert.equal(patches(hole).length, 1, 'one hole');
  const overRoom = hole.filter(k => inside(h.inside, k.x, k.z)).length;
  assert.ok(overRoom >= 2 && overRoom <= 5, 'over part of the room: ' + overRoom + ' of 9');
  for (const k of hole) for (let y = k.y; y < world.sy; y++) assert.equal(world.get(k.x, y, k.z), AIR, 'open to the sky over ' + key(k));
  // one window's frame is down: that window is two cells tall
  const tall = [[0, 2], [-2, 0], [0, -2]].filter(([dx, dz]) => world.get(c.x + dx, c.y + 3, c.z + dz) === AIR || world.get(c.x + dx, c.y + 1, c.z + dz) === AIR);
  assert.deepEqual(tall, [[0, 2]], 'the south window, the one the yard sees');
  // from the yard point the break shows: the first thing in view toward at least four of the missing cells
  // is where that cell was (nothing stands in front of it)
  const eye = { x: res.yard.x, y: res.yard.y + EYE, z: res.yard.z };
  let seen = 0;
  for (const k of h.sketch) {
    const d = { x: k.x + 0.5 - eye.x, y: k.y + 0.5 - eye.y, z: k.z + 0.5 - eye.z };
    const hit = raycastVoxels(overlay(world, [k]), eye, d, 20, id => id !== AIR);
    if (hit && key(hit) === key(k)) seen++;
  }
  assert.ok(seen >= 4, 'missing cells in view from the yard: ' + seen);
});

eachSeed('the roof\'s upper layers are down to four to six stray bricks, scattered, none over the hole', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  const above = [];
  for (let y = c.y + 5; y < world.sy; y++) for (let z = h.z0 - 3; z <= h.z1 + 3; z++) for (let x = h.x0 - 3; x <= h.x1 + 3; x++) {
    if (world.get(x, y, z) === BLOCK.bricks.id) above.push({ x, y, z });
  }
  assert.ok(above.length >= 4 && above.length <= 6, 'bricks above the lowest roof layer: ' + above.length);
  assert.deepEqual(above.map(key).sort(), c.strays.map(key).sort());
  const listed = new Set(h.sketch.map(key));
  for (const k of above) {
    assert.equal(k.y, c.y + 5, 'the second layer only: the third and the top are gone');
    assert.equal(world.get(k.x, k.y - 1, k.z), BLOCK.bricks.id, 'lying on the lowest layer');
    assert.ok(!listed.has(key({ ...k, y: k.y - 1 })), 'none over the hole');
    assert.ok(!above.some(o => Math.abs(o.x - k.x) + Math.abs(o.z - k.z) === 1), 'none beside another');
    assert.ok(above.filter(o => o.x === k.x).length <= 2 && above.filter(o => o.z === k.z).length <= 2, 'never three in a line');
  }
  // the yard sees some of them: one at the south edge, one at the east edge
  assert.ok(above.some(k => k.z === h.z1) && above.some(k => k.x === h.x1));
  // and the stepped roof is gone: nothing at all in its third and top layers
  for (let y = c.y + 6; y <= c.y + 7; y++) for (let z = h.z0; z <= h.z1; z++) for (let x = h.x0; x <= h.x1; x++) assert.equal(world.get(x, y, z), AIR);
});

eachSeed('a ragged eave: six to eight of the overhanging cells are gone, in uneven runs, and none of them is on the list', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin, { eave, roof } = houseCells(c);
  assert.equal(eave.length, 24);
  const gone = eave.filter(k => world.get(k.x, k.y, k.z) !== BLOCK.bricks.id), goneKeys = new Set(gone.map(key));
  assert.ok(gone.length >= 6 && gone.length <= 8, 'overhang cells gone: ' + gone.length);
  assert.deepEqual([...goneKeys].sort(), c.eave.map(key).sort());
  const open = gone.filter(k => world.get(k.x, k.y, k.z) === AIR).length;
  assert.ok(open >= 6, 'open to the air (ivy may fill the rest): ' + open);
  const listed = new Set(h.sketch.map(key));
  for (const k of gone) assert.ok(!listed.has(key(k)), 'an overhang cell on the list');
  // mending does not bring them back
  const mended = overlay(world, h.sketch);
  for (const k of gone) assert.notEqual(mended.get(k.x, k.y, k.z), BLOCK.bricks.id);
  // the outline is broken on both sides the yard sees
  assert.ok(gone.some(k => k.z === c.z + 3), 'the south side');
  assert.ok(gone.some(k => k.x === c.x + 3), 'the east side');
  // uneven runs: walking round the eave, a run of three or more on one side, and a single gap somewhere else
  const ring = [];
  for (let dx = -3; dx < 3; dx++) ring.push([dx, -3]);
  for (let dz = -3; dz < 3; dz++) ring.push([3, dz]);
  for (let dx = 3; dx > -3; dx--) ring.push([dx, 3]);
  for (let dz = 3; dz > -3; dz--) ring.push([-3, dz]);
  const out = ring.map(([dx, dz]) => goneKeys.has(key({ x: c.x + dx, y: c.y + 4, z: c.z + dz })));
  let singles = 0;
  for (let i = 0; i < 24; i++) if (out[i] && !out[(i + 23) % 24] && !out[(i + 1) % 24]) singles++;
  assert.ok(singles >= 1, 'a single gap');
  const side = fn => { let best = 0, run = 0; for (let t = -3; t <= 3; t++) { run = goneKeys.has(key(fn(t))) ? run + 1 : 0; best = Math.max(best, run); } return best; };
  const runs = [side(t => ({ x: c.x + t, y: c.y + 4, z: c.z + 3 })), side(t => ({ x: c.x + t, y: c.y + 4, z: c.z - 3 })), side(t => ({ x: c.x + 3, y: c.y + 4, z: c.z + t })), side(t => ({ x: c.x - 3, y: c.y + 4, z: c.z + t }))];
  assert.ok(Math.max(...runs) >= 3, 'a run of three on one side: ' + runs);
  // no brick is left hanging in the air: the roof's bricks are one piece, as it stands and when it is mended
  for (const w of [world, mended]) {
    const bricks = eave.concat(roof).filter(k => w.get(k.x, k.y, k.z) === BLOCK.bricks.id).concat(c.strays);
    const left = new Set(bricks.map(key)), stack = [bricks[0]];
    left.delete(key(bricks[0]));
    while (stack.length) {
      const k = stack.pop();
      for (const [dx, dy, dz] of N6) { const n = { x: k.x + dx, y: k.y + dy, z: k.z + dz }; if (left.delete(key(n))) stack.push(n); }
    }
    assert.equal(left.size, 0, 'seed ' + seed + ': bricks hanging in the air: ' + [...left]);
  }
});

eachSeed('ivy climbs the south wall from the ground, through the eave and onto the roof, with a smaller patch on another side', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  const LEAVES = new Set([BLOCK.oak_leaves.id, BLOCK.birch_leaves.id, BLOCK.pine_leaves.id]);
  const LOGS = new Set([BLOCK.oak_log.id, BLOCK.birch_log.id, BLOCK.pine_log.id]);
  // every leaf near the house is the ivy's (the island's trees keep eight blocks off the walls)
  const near = [], logs = [];
  for (let y = c.y; y < c.y + 12; y++) for (let z = h.z0 - 6; z <= h.z1 + 6; z++) for (let x = h.x0 - 6; x <= h.x1 + 6; x++) {
    const id = world.get(x, y, z);
    if (LEAVES.has(id)) { near.push({ x, y, z }); assert.equal(id, BLOCK.oak_leaves.id); }
    if (LOGS.has(id)) logs.push({ x, y, z });
  }
  assert.deepEqual(near.map(key).sort(), c.ivy.map(key).sort());
  // two patches. The big one: four to seven leaves hugging the south wall, one of them on the ground, and
  // three to five more at the roof's edge and on the roof.
  const ps = patches(c.ivy).sort((a, b) => b.length - a.length);
  assert.equal(ps.length, 2, 'patches: ' + ps.map(p => p.length));
  const [big, small] = ps;
  const hugs = k => k.y >= c.y + 1 && k.y <= c.y + 3 && Math.max(Math.abs(k.x - c.x), Math.abs(k.z - c.z)) === 3 && Math.min(Math.abs(k.x - c.x), Math.abs(k.z - c.z)) <= 2;
  const onWall = big.filter(hugs), onRoof = big.filter(k => k.y >= c.y + 4);
  assert.equal(onWall.length + onRoof.length, big.length);
  assert.ok(onWall.length >= 4 && onWall.length <= 7, 'leaves on the wall: ' + onWall.length);
  assert.ok(onWall.every(k => k.z === c.z + 3), 'the south wall, which the yard point sees');
  assert.ok(onWall.some(k => k.y === c.y + 1 && world.get(k.x, k.y - 1, k.z) === BLOCK.grass.id), 'touching the ground');
  assert.ok(onRoof.length >= 3 && onRoof.length <= 5, 'leaves over the roof\'s edge and on the roof: ' + onRoof.length);
  assert.ok(onRoof.some(k => k.y === c.y + 5 && Math.max(Math.abs(k.x - c.x), Math.abs(k.z - c.z)) <= 2), 'on the roof itself');
  // nothing floats: each leaf rests on something or leans on a wall or another leaf
  for (const k of c.ivy) assert.ok(N6.some(([dx, dy, dz]) => dy <= 0 && BLOCKS[world.get(k.x + dx, k.y + dy, k.z + dz)].solid), 'a leaf in mid air at ' + key(k));
  // the small one: on another side, on the ground, against the wall
  assert.ok(small.length >= 2 && small.length <= 3 && small.length < onWall.length, 'smaller: ' + small.length);
  assert.ok(small.every(hugs) && small.every(k => k.z !== c.z + 3), 'against another wall');
  assert.ok(small.some(k => k.y === c.y + 1));
  // never in a listed cell, never across the doorway or a window, never on the walk
  const listed = new Set(h.sketch.map(key)), walk = new Set(c.walk.map(k => k.x + ',' + k.z));
  for (const k of c.ivy) {
    assert.ok(!listed.has(key(k)), 'ivy in a missing cell');
    assert.ok(!walk.has(k.x + ',' + k.z), 'ivy on the walk');
    assert.ok(!(k.x === h.door.x + 1 && k.z === h.door.z), 'ivy across the doorway');
    for (const [dx, dz] of [[0, 3], [-3, 0], [0, -3]]) assert.ok(!(k.x === c.x + dx && k.z === c.z + dz && k.y >= c.y + 2 && k.y <= c.y + 3), 'ivy across a window');
  }
  // no tree was made: the only logs are the three corner posts, the stump and the one fallen log, and none
  // has leaves where the story's nearest-tree search looks for a crown (three above its top, or beside it
  // at its top three heights)
  assert.equal(logs.length, 3 * 3 + 1 + 1, 'logs by the house: ' + logs.length);
  for (const k of logs) {
    if (LOGS.has(world.get(k.x, k.y + 1, k.z))) continue;      // not the top of its column
    for (let up = 1; up <= 3; up++) assert.ok(!LEAVES.has(world.get(k.x, k.y + up, k.z)), 'leaves over the log at ' + key(k));
    for (let up = 0; up <= 2; up++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      assert.ok(!LEAVES.has(world.get(k.x + dx, k.y + up, k.z + dz)), 'leaves beside the top of the log at ' + key(k));
    }
  }
  // and the search itself, from the yard point: the tree it finds is a real one, well away from the house
  const tree = nearestTree(world, { x: res.yard.x, y: res.yard.y, z: res.yard.z }, { radius: 40 });
  assert.ok(tree, 'a tree within reach of the yard');
  assert.ok(Math.max(h.x0 - tree.x, tree.x - h.x1, h.z0 - tree.z, tree.z - h.z1) >= 8, 'seed ' + seed + ': the nearest tree is part of the house: ' + key(tree));
});

eachSeed('five to eight fallen blocks lie where they landed: most at the corner\'s foot and under the hole, two stacks, a brick or two out in the yard', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin, listed = new Set(h.sketch.map(key));
  const FELL = new Set([BLOCK.bricks.id, BLOCK.oak_planks.id, BLOCK.oak_log.id]);
  const walk = new Set(c.walk.map(k => k.x + ',' + k.z)), col = k => k.x + ',' + k.z;
  assert.ok(c.rubble.length >= 5 && c.rubble.length <= 8, 'fallen blocks: ' + c.rubble.length);
  assert.equal(new Set(c.rubble.map(key)).size, c.rubble.length);
  const logs = c.rubble.filter(r => r.id === BLOCK.oak_log.id);
  assert.equal(logs.length, 1, 'one log');
  assert.deepEqual(key(logs[0]), key(c.log));
  let near = 0, far = 0;
  for (const r of c.rubble) {
    assert.equal(world.get(r.x, r.y, r.z), r.id);
    assert.ok(FELL.has(r.id), 'what the house is made of');
    assert.ok(!listed.has(key(r)), 'a fallen block in a missing cell');
    assert.ok(!walk.has(col(r)), 'seed ' + seed + ': a fallen block on the walk to the door at ' + key(r));
    // never in the doorway, on the doorstep, or between the door and the chest
    assert.ok(!(r.z === h.door.z && r.x >= h.chest.x && r.x <= h.door.x + 1), 'in the way at ' + key(r));
    // on the ground, the floor, or one other fallen block
    const under = c.rubble.find(o => o.x === r.x && o.z === r.z && o.y === r.y - 1);
    assert.ok(under ? r.y === h.floorY + 1 : r.y === h.floorY && solid(world, r.x, r.y - 1, r.z), 'lying on something at ' + key(r));
    const out = Math.max(h.x0 - r.x, r.x - h.x1, h.z0 - r.z, r.z - h.z1);
    const onFloor = inside(h.inside, r.x, r.z), atFoot = !onFloor && Math.max(Math.abs(r.x - h.x1), Math.abs(r.z - h.z1)) <= 2;
    if (onFloor || atFoot) near++;
    else { far++; assert.equal(r.id, BLOCK.bricks.id, 'a brick out in the yard'); assert.ok(out >= 3 && out <= 5, 'a few blocks out: ' + out); }
  }
  assert.ok(near > c.rubble.length / 2, 'most at the foot of the fallen corner or under the hole: ' + near + ' of ' + c.rubble.length);
  assert.ok(far >= 1 && far <= 2, 'a brick or two out in the yard: ' + far);
  // none of them stands in front of the first view: the line from the yard point's eye to the middle of the
  // house, three blocks up, meets nothing before the house and what lies against its walls
  const eye = { x: res.yard.x, y: res.yard.y + EYE, z: res.yard.z }, d = { x: c.x + 0.5 - eye.x, y: c.y + 3 - eye.y, z: c.z + 0.5 - eye.z };
  const first = raycastVoxels(world, eye, d, 20, id => BLOCKS[id].solid);
  assert.ok(first && Math.max(h.x0 - first.x, first.x - h.x1, h.z0 - first.z, first.z - h.z1) <= 1, 'seed ' + seed + ': something stands in the first view at ' + (first && key(first)));
  for (const r of c.rubble) {
    // a fallen block's column is at least two blocks to the side of that line, unless it lies against the house
    const t = ((r.x + 0.5 - eye.x) * d.x + (r.z + 0.5 - eye.z) * d.z) / (d.x * d.x + d.z * d.z);
    const off = Math.hypot(r.x + 0.5 - eye.x - d.x * t, r.z + 0.5 - eye.z - d.z * t);
    const out = Math.max(h.x0 - r.x, r.x - h.x1, h.z0 - r.z, r.z - h.z1);
    assert.ok(out <= 2 || off >= 2, 'seed ' + seed + ': a brick in the foreground of the first view at ' + key(r));
  }
  assert.ok(c.rubble.some(r => inside(h.inside, r.x, r.z)) && c.rubble.some(r => !inside(h.inside, r.x, r.z)));
  // a couple of them stacked two high, none higher
  const cols = new Map();
  for (const r of c.rubble) cols.set(col(r), (cols.get(col(r)) || 0) + 1);
  assert.deepEqual([...cols.values()].filter(n => n > 1), [2, 2], 'two stacks of two');
  // what lies under the hole fell through it
  for (const r of c.rubble) if (inside(h.inside, r.x, r.z)) assert.ok(listed.has(key({ x: r.x, y: c.y + 4, z: r.z })), 'under the hole');
});

eachSeed('grass through the floor, and nothing round the house that does not belong', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin, listed = new Set(h.sketch.map(key));
  assert.ok(c.grass.length >= 2 && c.grass.length <= 3, 'tufts: ' + c.grass.length);
  for (const g of c.grass) {
    assert.equal(world.get(g.x, g.y, g.z), BLOCK.tall_grass.id);
    assert.ok(inside(h.inside, g.x, g.z) && g.y === h.floorY, 'on the floor of the room');
    assert.equal(world.get(g.x, g.y - 1, g.z), BLOCK.grass.id, 'through a board that rotted to turf');
    assert.notEqual(g.z, h.door.z, 'no tuft between the door and the chest');
  }
  // on the house's own square (two blocks out from the walls) there is nothing but the shell, the stray
  // bricks, the furniture, the garden's hay, the fallen blocks, the ivy and what grows: no torch, and
  // nothing at all in a missing cell
  const known = new Map([...c.rubble.map(r => [key(r), r.id]), ...c.grass.map(g => [key(g), BLOCK.tall_grass.id]),
    ...c.ivy.map(k => [key(k), BLOCK.oak_leaves.id]), ...c.strays.map(k => [key(k), BLOCK.bricks.id]),
    [key(c.chest), BLOCK.chest.id], [key(c.table), BLOCK.crafting_table.id]]);
  for (let y = c.y + 1; y <= c.y + 9; y++) for (let z = h.z0 - 2; z <= h.z1 + 2; z++) for (let x = h.x0 - 2; x <= h.x1 + 2; x++) {
    const id = world.get(x, y, z), k = key({ x, y, z });
    if (listed.has(k)) { assert.equal(id, AIR, 'something in a missing cell: ' + k); continue; }
    if (id === AIR || id === BLOCK.hay_bale.id) continue;
    if (known.has(k)) { assert.equal(id, known.get(k)); continue; }
    if (BLOCKS[id].render === 'cross') {     // the yard's grass and flowers: on the ground, outside the walls
      assert.ok(y === h.floorY && !inside(res.cabin, x, z) && world.get(x, y - 1, z) === BLOCK.grass.id, 'a plant out of place at ' + k);
      continue;
    }
    if (y > c.y + 4) assert.fail('seed ' + seed + ': a stray ' + BLOCKS[id].key + ' at ' + k);
    assert.equal(id, wholeHouse(c, x, y, z), 'seed ' + seed + ': a stray ' + BLOCKS[id].key + ' at ' + k);
  }
});

eachSeed('the yard has grown up to the walls, with a walk one block wide left clear from the yard point to the door', seed => {
  const { world, res } = story(seed), h = res.house, c = res.info.cabin;
  // the walk: from the yard point's cell, one step at a time, to the doorway; nothing on it or over it
  const walk = c.walk, yard = { x: Math.floor(res.yard.x), z: Math.floor(res.yard.z) };
  assert.deepEqual(walk[0], yard, 'it starts where the story puts you');
  assert.deepEqual(walk[walk.length - 1], { x: h.door.x, z: h.door.z }, 'and ends in the doorway');
  assert.equal(new Set(walk.map(k => k.x + ',' + k.z)).size, walk.length, 'one block wide: no cell twice');
  walk.forEach((k, i) => {
    if (i) assert.equal(Math.abs(k.x - walk[i - 1].x) + Math.abs(k.z - walk[i - 1].z), 1, 'one step at a time');
    assert.ok(solid(world, k.x, h.floorY - 1, k.z), 'ground under the walk');
    for (const up of [0, 1]) assert.equal(world.get(k.x, h.floorY + up, k.z), AIR, 'seed ' + seed + ': something on the walk at ' + [k.x, h.floorY + up, k.z]);
  });
  // everywhere else within three blocks of the walls, where a plant could stand (bare grass, not the walk):
  // most of it has one, and against the walls nearly all of it
  const onWalk = new Set(walk.map(k => k.x + ',' + k.z));
  const tally = [null, { can: 0, has: 0 }, { can: 0, has: 0 }, { can: 0, has: 0 }];
  let flowers = 0;
  for (let z = h.z0 - 3; z <= h.z1 + 3; z++) for (let x = h.x0 - 3; x <= h.x1 + 3; x++) {
    const out = Math.max(h.x0 - x, x - h.x1, h.z0 - z, z - h.z1);
    if (out < 1 || onWalk.has(x + ',' + z) || world.get(x, h.floorY - 1, z) !== BLOCK.grass.id) continue;
    const b = BLOCKS[world.get(x, h.floorY, z)];
    if (b.id !== AIR && b.render !== 'cross') continue;
    tally[out].can++;
    if (b.id !== AIR) { tally[out].has++; if (b.id !== BLOCK.tall_grass.id) flowers++; }
  }
  const share = t => t.has / t.can, all = { can: tally[1].can + tally[2].can + tally[3].can, has: tally[1].has + tally[2].has + tally[3].has };
  assert.ok(tally[1].can >= 6 && share(tally[1]) >= 0.5, 'right against the walls: ' + tally[1].has + '/' + tally[1].can);
  assert.ok(share(all) >= 0.45, 'thick within three blocks of them: ' + all.has + '/' + all.can);
  assert.ok(share(tally[1]) >= share(tally[3]) - 0.15, 'thickest against the walls');
  // a few flowers among the grass (the meadow's own clusters can reach in from the edge)
  assert.ok(flowers >= 3 && flowers <= all.has * 0.35, 'a few flowers: ' + flowers + ' of ' + all.has + ' plants');
  // three times what the open meadow grows (about one cell in seven)
  assert.ok(all.has >= 30, 'plants in the yard: ' + all.has);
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
  // the log that held the door torch lies at the fallen corner's foot, with nothing on it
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
