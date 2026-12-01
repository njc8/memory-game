// Story mode (lane W, phases 3 and 4): the kid's old mine off a cave mouth near the meadow (chapter 5), its
// doorway fallen in (two blocks of rubble a wooden pickaxe breaks), and the ending's desk spot in the meadow
// with the lake in view. Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR, breakInfo } from '../src/world/blocks.js';
import { createLight } from '../src/world/light.js';
import { raycastVoxels } from '../src/world/raycast.js';
import { items } from '../src/items/items.js';
import { generate, LAYOUT } from '../src/world/gen.js';
import { MINE_NOTE, MINE_REACH } from '../src/world/gen-mine.js';
import { DESK_PAD } from '../src/world/gen-story.js';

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
// The same island once the rubble is out of the mine's doorway (what a pickaxe leaves): the two rubble cells
// are air and nothing else differs. Everything about walking the mine is tested on this world.
const open = new Map();
function opened(seed) {
  if (!open.has(seed)) {
    const { world, res } = story(seed), w = new World(CONFIG.world, seed);
    w.data.set(world.data);
    for (const r of res.mine.rubble) w.setRaw(r.x, r.y, r.z, AIR);
    w.recomputeTops();
    open.set(seed, { world: w, res });
  }
  return open.get(seed);
}
const lights = new Map();
function lit(seed) {
  if (!lights.has(seed)) { const l = createLight(opened(seed).world); l.computeAll(); lights.set(seed, l); }
  return lights.get(seed);
}
const solid = (w, x, y, z) => BLOCKS[w.get(x, y, z)].solid;
const same = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const MID = CONFIG.world.sx / 2;

// Walking as the controller does it (src/player/physics.js): feet in a cell with ground under it and two
// clear cells for the 1.8-block body; level moves, or a block up or down where the lower of the two cells
// is clear three high (the step-up needs room for the body a block higher). Every move works both ways.
const stand = (w, x, y, z) => solid(w, x, y - 1, z) && !solid(w, x, y, z) && !solid(w, x, y + 1, z) && w.get(x, y, z) !== BLOCK.water.id;
function canStep(w, a, b) {
  if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) !== 1 || Math.abs(a.y - b.y) > 1) return false;
  if (!stand(w, a.x, a.y, a.z) || !stand(w, b.x, b.y, b.z)) return false;
  const low = a.y < b.y ? a : b.y < a.y ? b : null;
  return !low || !solid(w, low.x, low.y + 2, low.z);
}
function walkable(w, from, to, box) {
  const key = c => c.x + ',' + c.y + ',' + c.z, seen = new Set([key(from)]), queue = [from];
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    if (same(c, to)) return q + 1;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1, -1]) {
      const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
      if (n.x < box.x0 || n.x > box.x1 || n.z < box.z0 || n.z > box.z1 || seen.has(key(n)) || !canStep(w, c, n)) continue;
      seen.add(key(n));
      queue.push(n);
    }
  }
  return 0;
}
// The tunnel part of the route: from the doorway to the last cell before the room.
function tunnelOf(mine) {
  const i = mine.route.findIndex(c => same(c, mine.entrance));
  return mine.route.slice(i, i + mine.tunnel);
}
// Every air (or torch, chest-free) cell of the mine, by flood fill from the doorway, never back out into
// the cave: the cell in front of the doorway is closed off. Stops early if it leaks.
function mineAir(w, mine) {
  const door = mine.entrance, before = mine.route[mine.route.findIndex(c => same(c, door)) - 1];
  const open = (x, y, z) => !solid(w, x, y, z) && !(x === before.x && z === before.z && y >= before.y - 1 && y <= before.y + 2);
  const key = (x, y, z) => (y * 256 + z) * 256 + x, seen = new Set(), cells = [];
  const stack = [[door.x, door.y, door.z], [door.x, door.y + 1, door.z]];
  while (stack.length && cells.length < 2000) {
    const [x, y, z] = stack.pop(), k = key(x, y, z);
    if (seen.has(k) || !open(x, y, z)) continue;
    seen.add(k); cells.push([x, y, z]);
    for (const [dx, dy, dz] of N6) stack.push([x + dx, y + dy, z + dz]);
  }
  return cells;
}

eachSeed('story generation returns the mine and the meadow desk', seed => {
  const { world, res } = story(seed);
  const { mine, meadowDesk } = res;
  assert.ok(mine && meadowDesk);
  for (const k of ['entrance', 'chest', 'sign']) for (const a of ['x', 'y', 'z']) assert.ok(Number.isInteger(mine[k][a]), k + '.' + a);
  for (const a of ['x', 'y', 'z']) assert.ok(Number.isInteger(meadowDesk[a]));
  assert.ok(Number.isFinite(meadowDesk.yaw));
  assert.equal(world.genInfo.story.mine, mine);
  assert.equal(world.genInfo.story.meadowDesk, meadowDesk);
});

test('the flat world has no mine and no words', () => {
  const flat = generate(new World(CONFIG.world, 5), 5, { mode: 'flat' });
  assert.equal(flat.mine, undefined);
  assert.deepEqual(flat.notes, []);
});

test('the same seed digs the same mine', () => {
  const a = story(12345).res, w = new World(CONFIG.world, 12345), b = generate(w, 12345);
  assert.deepEqual(b.mine, a.mine);
  assert.deepEqual(b.meadowDesk, a.meadowDesk);
});

eachSeed('a sign beside the chest says DONT TELL ANYONE, the only words the island is generated with', seed => {
  const { world, res } = story(seed), { chest, sign } = res.mine;
  assert.equal(world.get(chest.x, chest.y, chest.z), BLOCK.chest.id);
  assert.equal(world.get(sign.x, sign.y, sign.z), BLOCK.sign.id);
  assert.ok(solid(world, sign.x, sign.y - 1, sign.z), 'the sign stands on the floor');
  assert.equal(Math.abs(sign.x - chest.x) + Math.abs(sign.z - chest.z), 1, 'right beside the chest');
  assert.equal(sign.y, chest.y);
  assert.equal(MINE_NOTE, 'DONT TELL ANYONE');
  assert.deepEqual(res.notes, [{ x: sign.x, y: sign.y, z: sign.z, text: 'DONT TELL ANYONE', by: 'you' }]);
  // what main.js does with generated notes
  for (const n of res.notes) world.notes.set(n.x + ',' + n.y + ',' + n.z, { text: n.text, by: n.by || 'a memory', at: 0, example: true });
  assert.equal(world.notes.get(sign.x + ',' + sign.y + ',' + sign.z).text, 'DONT TELL ANYONE');
  world.notes.clear();
  // the floating words (src/ui/notes.js: 1.15 above the sign's base) hang in the room's air
  assert.ok(!solid(world, sign.x, Math.floor(sign.y + 1.15), sign.z));
  let signs = 0;
  for (let i = 0; i < world.data.length; i++) if (world.data[i] === BLOCK.sign.id) signs++;
  assert.equal(signs, 1, 'one sign on the island');
});

eachSeed('the mine hangs off a real cave mouth within reach of the meadow, its doorway cut in the cave wall', seed => {
  const { world, res } = opened(seed), m = res.mine, M = LAYOUT.meadow;
  const mouth = res.info.mouths.find(o => o.x === m.mouth.x && o.z === m.mouth.z);
  assert.ok(mouth, 'one of the generated mouths');
  assert.ok(Math.hypot(mouth.x - MID - M.dx, mouth.z - MID - M.dz) <= MINE_REACH, 'near the meadow');
  assert.ok(MINE_REACH <= 40);
  const e = m.entrance, i = m.route.findIndex(c => same(c, e)), before = m.route[i - 1];
  assert.ok(i > 0, 'the route walks in to the doorway');
  assert.equal(world.get(e.x, e.y, e.z), AIR);
  assert.equal(world.get(e.x, e.y + 1, e.z), AIR);
  assert.ok(solid(world, e.x, e.y + 2, e.z) && solid(world, e.x, e.y - 1, e.z), 'a 1 x 2 doorway: lintel and floor');
  const fx = e.x - before.x, fz = e.z - before.z;
  for (const h of [0, 1]) {
    assert.ok(solid(world, e.x + fz, e.y + h, e.z + fx) && solid(world, e.x - fz, e.y + h, e.z - fx), 'jambs');
  }
  // the cell in front of the doorway is the cave: under a rock roof, or down in the mouth's open pit
  // (the doorway cut in the pit's wall, below the grass), with more air round it than a tunnel has
  let roof = false;
  for (let y = before.y + 2; y < world.sy && !roof; y++) roof = solid(world, before.x, y, before.z);
  assert.ok(roof || before.y <= mouth.y - 2, 'inside the cave');
  let caveAir = 0;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (let dy = 0; dy <= 2; dy++) {
    if (world.get(before.x + dx, before.y + dy, before.z + dz) === AIR) caveAir++;
  }
  assert.ok(caveAir >= 20, 'the doorway opens off a cave, air around it: ' + caveAir);
  assert.ok(Math.hypot(e.x - mouth.x, e.z - mouth.z) <= 16, 'close inside the mouth');
});

eachSeed('once the rubble is out, a first-time player walks from the yard into the mine and back on foot, no jumping', seed => {
  const { world, res } = opened(seed), m = res.mine, y = res.yard;
  const yard = { x: Math.floor(y.x), y: Math.floor(y.y), z: Math.floor(y.z) };
  const front = m.route[m.route.length - 1];
  assert.equal(Math.abs(front.x - m.chest.x) + Math.abs(front.z - m.chest.z), 1, 'the route ends in front of the chest');
  const xs = [yard.x, ...m.route.map(c => c.x)], zs = [yard.z, ...m.route.map(c => c.z)];
  const box = { x0: Math.min(...xs) - 12, x1: Math.max(...xs) + 12, z0: Math.min(...zs) - 12, z1: Math.max(...zs) + 12 };
  assert.ok(walkable(world, yard, front, box) > 0, 'yard to chest');
  // the route it gives is itself that walk, one step at a time: from the yard, in at the mouth
  const r = m.route;
  assert.deepEqual(r[0], yard, 'the route starts at the yard');
  // (about its height: a hill mouth is often walked up to from below)
  assert.ok(r.some(c => Math.max(Math.abs(c.x - m.mouth.x), Math.abs(c.z - m.mouth.z)) <= 6 && c.y >= m.mouth.y - 3), 'over the mouth\'s ground');
  for (let k = 1; k < r.length; k++) assert.ok(canStep(world, r[k - 1], r[k]), 'step ' + k + ' ' + JSON.stringify([r[k - 1], r[k]]));
  assert.ok(r.length <= 120, 'not a long way round: ' + r.length);
});

eachSeed('the tunnel is cramped and hand dug: one wide, two high, square turns, steps down', seed => {
  const { world, res } = opened(seed), t = tunnelOf(res.mine);
  assert.ok(t.length >= 20 && t.length <= 60, 'length ' + t.length);
  let turns = 0, tall = 0, low = 0, oneWide = 0, straight = 0;
  for (let k = 0; k < t.length; k++) {
    const c = t[k];
    // headroom: two high, three where a step needs it (and a few over-dug spots); never more
    let h = 0;
    while (!solid(world, c.x, c.y + h, c.z) && h < 6) h++;
    assert.ok(h === 2 || h === 3, 'seed ' + seed + ' headroom ' + h + ' at ' + k);
    if (h === 3) tall++; else low++;
    if (k > 0) {
      const dy = c.y - t[k - 1].y;
      assert.ok(dy === 0 || dy === -1, 'only ever steps down, a block at a time');
    }
    if (k > 0 && k < t.length - 1) {
      const ax = c.x - t[k - 1].x, az = c.z - t[k - 1].z, bx = t[k + 1].x - c.x, bz = t[k + 1].z - c.z;
      if (ax !== bx || az !== bz) { turns++; continue; }
      straight++;
      // the walls either side are rock, or hold a torch in a notch (the dead end is the one exception)
      const wall = (x, y, z) => solid(world, x, y, z) || world.get(x, y, z) === BLOCK.torch.id;
      if (wall(c.x + az, c.y + 1, c.z + ax) && wall(c.x - az, c.y + 1, c.z - ax)
        && wall(c.x + az, c.y, c.z + ax) && wall(c.x - az, c.y, c.z - ax)) oneWide++;
    }
  }
  assert.ok(turns >= 3, 'turns ' + turns);
  assert.ok(straight - oneWide <= 2, 'one block wide: ' + oneWide + '/' + straight);
  assert.ok(tall > 0 && low > 0, 'an uneven ceiling');
  assert.ok(t[0].y - t[t.length - 1].y >= 3, 'it goes down');
  const span = a => Math.max(...t.map(c => c[a])) - Math.min(...t.map(c => c[a]));
  assert.ok(span('x') >= 4 && span('z') >= 4, 'not a straight shaft');
  // dug only into rock: the mine's air is sealed off from every other cave, and from the sky
  const air = mineAir(world, res.mine);
  assert.ok(air.length < 4 * t.length + 60, 'seed ' + seed + ': the mine leaks into a cave (' + air.length + ' cells)');
  // ground over all of it: two blocks at least past the first few cells (the doorway may be cut low in
  // a pit's wall, just under the grass)
  const near = new Set(t.slice(0, 4).map(c => c.x + ',' + c.z));
  for (const [x, y, z] of air) {
    const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => near.has((x + dx) + ',' + (z + dz)));
    assert.ok(world.topY(x, z) > y + (near.has(x + ',' + z) || side ? 0 : 1), 'ground over the mine at ' + [x, y, z]);
  }
});

eachSeed('a wobbly line of torches lights the way in', seed => {
  const { world, res } = opened(seed), t = tunnelOf(res.mine), light = lit(seed);
  const along = [];
  for (const o of res.mine.torches) {
    assert.equal(world.get(o.x, o.y, o.z), BLOCK.torch.id);
    assert.ok(solid(world, o.x, o.y - 1, o.z), 'standing on rock');
    const k = t.findIndex(c => Math.abs(c.x - o.x) + Math.abs(c.z - o.z) === 1 && o.y - c.y >= 0 && o.y - c.y <= 1);
    if (k >= 0) along.push({ k, o });
  }
  assert.ok(along.length >= 4, 'torches along the tunnel: ' + along.length);
  assert.ok(along[0].k <= 2, 'the first one by the doorway');
  for (let j = 1; j < along.length; j++) {
    const gap = along[j].k - along[j - 1].k;
    assert.ok(gap >= 2 && gap <= 7, 'spacing ' + gap);
  }
  // wobbly: notches on both walls, not evenly spaced
  const sideOf = a => { const c = t[a.k], n = t[Math.min(a.k + 1, t.length - 1)], p = t[Math.max(a.k - 1, 0)]; return Math.sign((n.x - p.x) * (a.o.z - c.z) - (n.z - p.z) * (a.o.x - c.x)); };
  const sides = new Set(along.map(sideOf));
  assert.ok(sides.size === 2, 'seed ' + seed + ': both walls');
  const gaps = new Set(along.slice(1).map((a, j) => a.k - along[j].k));
  assert.ok(gaps.size >= 2, 'uneven spacing');
  // lit all the way: no cell of the tunnel is dark
  for (const c of t) assert.ok(light.block[world.index(c.x, c.y + 1, c.z)] >= 6, 'seed ' + seed + ' dark at ' + JSON.stringify(c));
});

eachSeed('iron shows in the walls on the way, and the stone around it makes the pickaxe that mines it', seed => {
  const wood = { type: 'pickaxe', tier: 1 }, stone = { type: 'pickaxe', tier: 2 };
  assert.equal(breakInfo(BLOCK.stone, wood).harvest, true, 'the wooden pickaxe from chapter 2 mines stone');
  assert.equal(breakInfo(BLOCK.iron_ore, stone).harvest, true, 'a stone pickaxe mines iron');
  const { world, res } = opened(seed), t = tunnelOf(res.mine), light = lit(seed);
  const air = new Set(t.flatMap(c => [c.x + ',' + c.y + ',' + c.z, c.x + ',' + (c.y + 1) + ',' + c.z]));
  let showing = 0, stoneWalls = 0;
  for (const o of res.mine.iron) {
    assert.equal(world.get(o.x, o.y, o.z), BLOCK.iron_ore.id);
    assert.ok(o.y < 48);
    const face = N6.map(([dx, dy, dz]) => [o.x + dx, o.y + dy, o.z + dz]).find(([x, y, z]) => air.has(x + ',' + y + ',' + z));
    if (face && light.block[world.index(...face)] >= 6) showing++;
  }
  assert.ok(showing >= 2, 'seed ' + seed + ': lit iron on the way ' + showing);
  for (const c of t) if (world.get(c.x + 1, c.y, c.z) === BLOCK.stone.id || world.get(c.x - 1, c.y, c.z) === BLOCK.stone.id) stoneWalls++;
  assert.ok(stoneWalls >= t.length / 3, 'stone walls to mine');
});

eachSeed('one diamond in the room at the end, for an iron pickaxe, the only one in the mine', seed => {
  const stone = { type: 'pickaxe', tier: 2 }, iron = { type: 'pickaxe', tier: 3 };
  assert.equal(breakInfo(BLOCK.diamond_ore, stone).harvest, false);
  assert.equal(breakInfo(BLOCK.diamond_ore, iron).harvest, true);
  const { world, res } = opened(seed), m = res.mine, light = lit(seed), d = m.diamond;
  assert.equal(world.get(d.x, d.y, d.z), BLOCK.diamond_ore.id);
  assert.ok(d.y <= 21, 'diamonds lie below y 22');
  const air = mineAir(world, m), inMine = new Set(air.map(c => c.join()));
  const exposed = new Set();
  for (const [x, y, z] of air) for (const [dx, dy, dz] of N6) {
    if (world.get(x + dx, y + dy, z + dz) === BLOCK.diamond_ore.id) exposed.add([x + dx, y + dy, z + dz].join());
  }
  assert.deepEqual([...exposed], [[d.x, d.y, d.z].join()], 'seed ' + seed + ': one diamond in view');
  // near the chest, lit, and within reach of someone standing in the room
  assert.ok(Math.abs(d.x - m.chest.x) <= 1 && Math.abs(d.z - m.chest.z) <= 1 && d.y - m.chest.y === 1, 'beside the chest');
  const face = N6.map(([dx, dy, dz]) => [d.x + dx, d.y + dy, d.z + dz]).find(c => inMine.has(c.join()));
  assert.ok(face && light.block[world.index(...face)] >= 6, 'lit');
  const front = m.route[m.route.length - 1];
  const eye = [front.x + 0.5, front.y + CONFIG.player.eye, front.z + 0.5];
  assert.ok(Math.hypot(d.x + 0.5 - eye[0], d.y + 0.5 - eye[1], d.z + 0.5 - eye[2]) < CONFIG.player.reach, 'in reach');
});

// ---------------------------------------------------------------- the rubble in the doorway (chapter 5)

test('a wooden pickaxe breaks cobblestone in about a second; a hand takes far longer and remembers nothing', () => {
  const pick = items.toolOf('wood_pickaxe');
  assert.ok(pick && pick.type === 'pickaxe', 'the pickaxe from chapter 2');
  const withPick = breakInfo(BLOCK.cobblestone, pick), byHand = breakInfo(BLOCK.cobblestone, null);
  assert.equal(withPick.harvest, true);
  assert.ok(withPick.time <= 1.5, 'time ' + withPick.time);
  assert.ok(byHand.time >= 3 * withPick.time && !byHand.harvest);
});

eachSeed('two blocks of cobblestone fill the mine\'s doorway: the doorway cell and the one above', seed => {
  const { world, res } = story(seed), m = res.mine, e = m.entrance;
  assert.deepEqual(m.rubble, [{ x: e.x, y: e.y, z: e.z }, { x: e.x, y: e.y + 1, z: e.z }]);
  for (const r of m.rubble) assert.equal(world.get(r.x, r.y, r.z), BLOCK.cobblestone.id);
  // the doorway is shut: floor, lintel and both jambs are rock round the rubble, so the cave wall is whole
  const i = m.route.findIndex(c => same(c, e)), before = m.route[i - 1], after = m.route[i + 1];
  assert.ok(i > 0, 'the route still runs through the doorway');
  const fx = e.x - before.x, fz = e.z - before.z;
  assert.equal(Math.abs(fx) + Math.abs(fz), 1);
  assert.equal(before.y, e.y, 'level with the cave floor in front of it');
  assert.ok(solid(world, e.x, e.y - 1, e.z) && solid(world, e.x, e.y + 2, e.z), 'floor and lintel');
  for (const h of [0, 1]) assert.ok(solid(world, e.x + fz, e.y + h, e.z + fx) && solid(world, e.x - fz, e.y + h, e.z - fx), 'jambs');
  // nothing else of the mine holds rubble: the tunnel behind it is open
  assert.ok(!solid(world, after.x, after.y, after.z) && !solid(world, after.x, after.y + 1, after.z), 'the tunnel behind the rubble');
  let cobble = 0;
  for (const c of m.route) for (const h of [0, 1]) if (world.get(c.x, c.y + h, c.z) === BLOCK.cobblestone.id) cobble++;
  assert.equal(cobble, 2, 'two blocks of rubble on the way, no more');
  // opening it changes those two cells and nothing else
  const o = opened(seed).world;
  let diff = 0;
  for (let k = 0; k < world.data.length; k++) if (world.data[k] !== o.data[k]) diff++;
  assert.equal(diff, 2);
});

eachSeed('the rubble shuts the mine: no way in on foot until it is broken, and both blocks are in reach from the cave', seed => {
  const { world, res } = story(seed), m = res.mine, y = res.yard, e = m.entrance;
  const yard = { x: Math.floor(y.x), y: Math.floor(y.y), z: Math.floor(y.z) };
  const i = m.route.findIndex(c => same(c, e)), before = m.route[i - 1], front = m.route[m.route.length - 1];
  const xs = [yard.x, ...m.route.map(c => c.x)], zs = [yard.z, ...m.route.map(c => c.z)];
  const box = { x0: Math.min(...xs) - 12, x1: Math.max(...xs) + 12, z0: Math.min(...zs) - 12, z1: Math.max(...zs) + 12 };
  // you can walk to the cave side of the doorway, and stand there
  assert.ok(walkable(world, yard, before, box) > 0, 'yard to the rubble');
  assert.ok(stand(world, before.x, before.y, before.z));
  for (let k = 1; k < i; k++) assert.ok(canStep(world, m.route[k - 1], m.route[k]), 'the route to the rubble, step ' + k);
  // not past it
  assert.equal(walkable(world, yard, front, box), 0, 'seed ' + seed + ': a way round the rubble');
  assert.ok(!canStep(world, before, e));
  // standing in front of it and looking at the middle of each block's face, that block is what the pickaxe
  // meets, well within reach. Where the doorway is in an open pit a tuft of grass or a flower can grow in
  // the cell you stand in; it is the only thing that may come under the crosshair first (it breaks at a touch).
  const eye = { x: before.x + 0.5, y: before.y + CONFIG.player.eye, z: before.z + 0.5 };
  const fx = e.x - before.x, fz = e.z - before.z;
  for (const r of m.rubble) {
    const d = { x: r.x + 0.5 - 0.45 * fx - eye.x, y: r.y + 0.5 - eye.y, z: r.z + 0.5 - 0.45 * fz - eye.z };
    const hit = raycastVoxels(world, eye, d, CONFIG.player.reach, id => BLOCKS[id].solid);
    assert.ok(hit && hit.x === r.x && hit.y === r.y && hit.z === r.z, 'seed ' + seed + ': the rubble is what you hit');
    assert.ok(hit.dist < 2, 'close: ' + hit.dist);
    const first = raycastVoxels(world, eye, d, CONFIG.player.reach);
    if (first.x !== r.x || first.y !== r.y || first.z !== r.z) {
      assert.deepEqual([first.x, first.y, first.z], [before.x, before.y, before.z], 'only something growing where you stand');
      assert.ok(BLOCKS[first.id].render === 'cross' && BLOCKS[first.id].hardness <= 0.05, 'a ' + BLOCKS[first.id].key + ' in the way');
    }
  }
  // with the two blocks gone the same walk goes all the way (the walk itself is tested above)
  assert.ok(walkable(opened(seed).world, yard, front, box) > 0, 'yard to chest once it is open');
});

eachSeed('the ending desk stands on a flat pad of meadow grass with the lake in view', seed => {
  const { world, res } = story(seed), d = res.meadowDesk, c = res.info.cabin, M = LAYOUT.meadow;
  const g = d.y - 1;
  for (let dz = -DESK_PAD; dz <= DESK_PAD; dz++) for (let dx = -DESK_PAD; dx <= DESK_PAD; dx++) {
    assert.equal(world.get(d.x + dx, g, d.z + dz), BLOCK.grass.id, 'grass pad');
    assert.ok(!solid(world, d.x + dx, d.y, d.z + dz) && !solid(world, d.x + dx, d.y + 1, d.z + dz), 'flat and open');
  }
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) assert.equal(world.get(d.x + dx, d.y, d.z + dz), AIR, 'nothing grows on the desk\'s spot');
  assert.ok(Math.hypot(d.x - MID - M.dx, d.z - MID - M.dz) <= 30, 'in the meadow');
  assert.ok(Math.max(Math.abs(d.x - c.x), Math.abs(d.z - c.z)) >= 9, 'off the cabin yard');
  // no tree close by
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) for (let y = d.y; y < d.y + 10; y++) {
    const k = BLOCKS[world.get(d.x + dx, y, d.z + dz)].key;
    assert.ok(!/_log$|_leaves$/.test(k), 'a tree by the desk');
  }
  // it faces a quarter turn (the office is built on the block grid round it), and looking that way from a
  // standing player's eyes the lake fills the view: rays to the water within 38 degrees of straight ahead
  const q = d.yaw / (Math.PI / 2);
  assert.ok(Math.abs(q - Math.round(q)) < 1e-9, 'a quarter turn: ' + d.yaw);
  const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
  const eye = { x: d.x + 0.5, y: d.y + CONFIG.player.eye, z: d.z + 0.5 };
  const L = LAYOUT.lake, lx = MID + L.dx, lz = MID + L.dz;
  let water = 0, seen = 0, nearest = Infinity;
  for (let z = lz - 18; z <= lz + 18; z += 2) for (let x = lx - 22; x <= lx + 22; x += 2) {
    if (world.get(x, world.sea, z) !== BLOCK.water.id || world.get(x, world.sea + 1, z) !== AIR) continue;
    if (Math.hypot(x - lx, z - lz) > 24) continue;
    water++;
    const dist = Math.hypot(x + 0.5 - eye.x, z + 0.5 - eye.z);
    nearest = Math.min(nearest, dist);
    if ((fx * (x + 0.5 - eye.x) + fz * (z + 0.5 - eye.z)) / dist < Math.cos(38 * Math.PI / 180)) continue;
    const n = Math.ceil(dist / 0.25);
    let blocked = false;
    for (let k = 1; k < n && !blocked; k++) {
      const t = k / n;
      blocked = solid(world, Math.floor(eye.x + (x + 0.5 - eye.x) * t), Math.floor(eye.y + (world.sea + 0.8 - eye.y) * t), Math.floor(eye.z + (z + 0.5 - eye.z) * t));
    }
    if (!blocked) seen++;
  }
  assert.ok(seen / water >= 0.3, 'lake in view ahead ' + seen + '/' + water);
  assert.ok(nearest >= 6, 'above the shore, not on it');
});
