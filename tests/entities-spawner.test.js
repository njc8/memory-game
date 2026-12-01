// Spawn rules (src/entities/spawner.js) on a small hand-built world with a fake light grid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK, WATER } from '../src/world/blocks.js';
import { createTime } from '../src/core/time.js';
import { CONFIG } from '../src/config.js';
import { items } from '../src/items/items.js';
import { TYPES, MONSTER_WEIGHTS } from '../src/entities/types.js';
import {
  chooseWeighted, ringPoint, outOfView, animalSpotY, monsterSpotY, surfaceSpotY, hostileCapFor, createSpawner,
  SAFE_RADIUS, HORDE_STRAY, HORDE_REACH, TWO_HITS_WITH,
} from '../src/entities/spawner.js';

const GROUND = 10;
function flatWorld(size = 128) {
  const w = new World({ sx: size, sy: 32, sz: size, chunk: 16, sea: 4 }, 1);
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    for (let y = 0; y < GROUND; y++) w.setRaw(x, y, z, BLOCK.stone.id);
    w.setRaw(x, GROUND, z, BLOCK.grass.id);
  }
  w.recomputeTops();
  w.spawn = { x: size / 2 + 0.5, y: GROUND + 1, z: size / 2 + 0.5, yaw: 0 };
  return w;
}
const openSky = { getSky: () => 15, getBlock: () => 0 };

test('chooseWeighted picks by weight', () => {
  const t = [['a', 1], ['b', 3]];
  assert.equal(chooseWeighted(t, 0), 'a');
  assert.equal(chooseWeighted(t, 0.24), 'a');
  assert.equal(chooseWeighted(t, 0.26), 'b');
  assert.equal(chooseWeighted(t, 0.999), 'b');
});

test('ringPoint stays in the ring', () => {
  for (let i = 0; i < 200; i++) {
    const p = ringPoint(5, 5, 18, 40, Math.random), d = Math.hypot(p.x - 5, p.z - 5);
    assert.ok(d >= 18 - 1e-9 && d <= 40 + 1e-9);
  }
});

test('outOfView: behind and to the side, not ahead', () => {
  const pl = { body: { pos: { x: 0, y: 0, z: 0 } }, yaw: 0 };        // facing -z
  assert.equal(outOfView(pl, 0, -20), false);
  assert.equal(outOfView(pl, 0, 20), true);
  assert.equal(outOfView(pl, 20, 0), true);
});

test('animals stand on grass under open sky with room for their body', () => {
  const w = flatWorld();
  assert.equal(animalSpotY(w, openSky, 10, 10, TYPES.sheep), GROUND + 1);
  w.setRaw(11, GROUND, 10, BLOCK.stone.id); w.recomputeTops();
  assert.equal(animalSpotY(w, openSky, 11, 10, TYPES.sheep), -1, 'not on stone');
  assert.equal(animalSpotY(w, { getSky: () => 9, getBlock: () => 0 }, 10, 10, TYPES.sheep), -1, 'sky light under 10');
  w.setRaw(12, GROUND + 2, 12, BLOCK.oak_leaves.id); w.recomputeTops();
  assert.equal(animalSpotY(w, openSky, 12, 12, TYPES.cow), -1, 'top is leaves');
  assert.equal(animalSpotY(w, openSky, -3, 10, TYPES.sheep), -1, 'out of the world');
});

test('monsters: solid floor, two free cells, dark, away from the cabin, not in water', () => {
  const w = flatWorld(), T = TYPES.zombie;
  assert.equal(monsterSpotY(w, openSky, 10, 10, T, w.spawn, GROUND + 1), GROUND + 1);
  const sx = Math.floor(w.spawn.x), sz = Math.floor(w.spawn.z);
  assert.equal(monsterSpotY(w, openSky, sx + SAFE_RADIUS - 2, sz, T, w.spawn, GROUND + 1), -1, 'the cabin is safe');
  assert.equal(monsterSpotY(w, { getSky: () => 15, getBlock: () => 7 }, 10, 10, T, w.spawn, GROUND + 1), -1, 'too bright');
  w.setRaw(14, GROUND + 1, 14, WATER);
  w.setRaw(14, GROUND + 2, 14, WATER);
  w.recomputeTops();
  assert.equal(monsterSpotY(w, openSky, 14, 14, T, w.spawn, GROUND + 1), -1, 'never in water');
  w.setRaw(20, GROUND + 1, 20, BLOCK.oak_leaves.id); w.recomputeTops();
  assert.equal(monsterSpotY(w, openSky, 20, 20, T, w.spawn, GROUND + 1, () => 0), -1, 'not on a treetop, and the leaves cover the grass');
});

test('monsters prefer the floor at the player height (a cave below the surface)', () => {
  const w = flatWorld();
  for (const y of [4, 5]) w.setRaw(30, y, 30, 0);           // a pocket cave with a floor at y = 4
  assert.equal(monsterSpotY(w, openSky, 30, 30, TYPES.zombie, w.spawn, 4, () => 0), 4);
  assert.equal(monsterSpotY(w, openSky, 30, 30, TYPES.zombie, w.spawn, GROUND + 1, () => 0), GROUND + 1);
});

test('the first night has half the monsters', () => {
  const time = createTime(CONFIG.day);
  assert.equal(hostileCapFor(CONFIG, time), Math.ceil(CONFIG.mobs.hostileCap / 2));
  time.day = 2;
  assert.equal(hostileCapFor(CONFIG, time), CONFIG.mobs.hostileCap);
});

// mobs: numbers to lay over config.mobs (the horde tests switch the herds off to keep the list to monsters).
function fakeGame(w, t, mobs = null) {
  const time = createTime(CONFIG.day);
  time.t = t; time.day = 2;
  const me = { id: 'local', dead: false, yaw: 0, body: { pos: { x: 40.5, y: GROUND + 1, z: 40.5 } } };
  const config = mobs ? { ...CONFIG, mobs: { ...CONFIG.mobs, ...mobs } } : CONFIG;
  return { world: w, light: openSky, time, config, players: new Map([[me.id, me]]), localPlayer: me };
}
function fakeEntities() {
  let n = 0;
  const api = {
    list: [], spawned: 0,
    spawn(type, x, y, z) {
      const e = { id: 'e' + n++, type, state: 'idle', health: TYPES[type].hp, maxHealth: TYPES[type].hp, body: { pos: { x, y, z } } };
      api.list.push(e); api.spawned++;
      return e;
    },
    remove(id) { const i = api.list.findIndex(e => e.id === id); if (i >= 0) api.list.splice(i, 1); return i >= 0; },
  };
  return api;
}

test('the spawner fills herds by day and keeps monsters under the cap at night', () => {
  const w = flatWorld();
  const day = fakeGame(w, 0.3), ents = fakeEntities(), sp = createSpawner(day, ents);
  sp.prefill();
  const sheep = ents.list.filter(e => e.type === 'sheep');
  assert.ok(sheep.length >= 4, 'meadow sheep');
  for (let i = 0; i < 400; i++) sp.update(0.1);
  const animals = ents.list.filter(e => TYPES[e.type].kind === 'animal');
  assert.ok(animals.length >= CONFIG.mobs.passiveCap - 4 && animals.length <= CONFIG.mobs.passiveCap + 4, 'animals ' + animals.length);
  assert.equal(ents.list.filter(e => TYPES[e.type].kind === 'monster').length, 0, 'no monsters by day');

  const night = fakeGame(w, 0.8), ents2 = fakeEntities(), sp2 = createSpawner(night, ents2);
  for (let i = 0; i < 600; i++) sp2.update(0.1);
  const monsters = ents2.list.filter(e => TYPES[e.type].kind === 'monster');
  assert.equal(monsters.length, CONFIG.mobs.hostileCap);
  for (const m of monsters) {
    const d = Math.hypot(m.body.pos.x - 40.5, m.body.pos.z - 40.5);
    assert.ok(d >= 17 && d <= 41, 'spawned 18-40 away, got ' + d);
    assert.ok(Math.hypot(m.body.pos.x - w.spawn.x, m.body.pos.z - w.spawn.z) >= SAFE_RADIUS);
  }
});

// A small seeded generator, so a test draws the same numbers every run.
function seeded(seed = 12345) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

test('an ordinary night draws all four kinds by weight: zombie 6, skeleton 4, spider 3, blot 2', () => {
  assert.deepEqual(MONSTER_WEIGHTS, [['zombie', 6], ['skeleton', 4], ['spider', 3], ['blot', 2]]);
  for (const [type] of MONSTER_WEIGHTS) assert.equal(TYPES[type].kind, 'monster');
  assert.equal(chooseWeighted(MONSTER_WEIGHTS, 0), 'zombie');
  assert.equal(chooseWeighted(MONSTER_WEIGHTS, 6.1 / 15), 'skeleton');
  assert.equal(chooseWeighted(MONSTER_WEIGHTS, 10.1 / 15), 'spider');
  assert.equal(chooseWeighted(MONSTER_WEIGHTS, 13.1 / 15), 'blot');
  // the night spawner itself, one monster at a time
  const w = flatWorld(), night = fakeGame(w, 0.8), ents = fakeEntities(), sp = createSpawner(night, ents, seeded());
  const seen = { zombie: 0, skeleton: 0, spider: 0, blot: 0 };
  let n = 0;
  for (let i = 0; i < 4000 && n < 900; i++) {
    sp.update(0.7);
    for (const e of ents.list.splice(0)) { if (TYPES[e.type].kind === 'monster') { seen[e.type]++; n++; } }
  }
  assert.equal(n, 900);
  for (const [type, weight] of MONSTER_WEIGHTS) {
    assert.ok(Math.abs(seen[type] / n - weight / 15) < 0.05, `${type}: ${seen[type]} of ${n}, wanted about ${Math.round(n * weight / 15)}`);
  }
});

test('anything beyond the despawn distance is removed', () => {
  const w = flatWorld(), g = fakeGame(w, 0.3), ents = fakeEntities(), sp = createSpawner(g, ents);
  ents.spawn('cow', 40.5 + CONFIG.mobs.despawnDistance + 5, GROUND + 1, 40.5);
  const near = ents.spawn('cow', 45.5, GROUND + 1, 40.5);
  sp.update(1.1);
  assert.ok(!ents.list.some(e => e.body.pos.x > 100), 'far cow gone');
  assert.ok(ents.list.includes(near));
});

// ------------------------------------------------------------------ the horde
const KINDS = ['zombie', 'skeleton', 'spider', 'blot'];
const isMonster = e => TYPES[e.type].kind === 'monster';

// A quiet world for the horde: no herds, the player standing on the horde's point (the world's spawn) and
// looking toward -z. Returns everything a test pokes at.
function hordeStage({ t = 0.3, light = openSky, seed = 7, mobs = {} } = {}) {
  const w = flatWorld(), g = fakeGame(w, t, { passiveCap: 0, ...mobs }), ents = fakeEntities();
  g.light = light;
  g.items = items;
  const me = g.localPlayer, around = { x: w.spawn.x, z: w.spawn.z };
  me.body.pos.x = around.x; me.body.pos.z = around.z;
  const sp = createSpawner(g, ents, seeded(seed));
  const run = seconds => { for (let i = 0, n = Math.round(seconds / 0.1); i < n; i++) sp.update(0.1); };
  const monsters = () => ents.list.filter(isMonster);
  const count = type => ents.list.filter(e => e.type === type).length;
  const beat = pick => { for (const e of ents.list.filter(pick)) ents.remove(e.id); };
  return { w, g, ents, sp, me, around, run, monsters, count, beat };
}
const ringOf = (e, around) => Math.hypot(e.body.pos.x - around.x, e.body.pos.z - around.z);

test('surfaceSpotY: the ground a horde monster can stand on, and nothing below it', () => {
  const w = flatWorld(), T = TYPES.zombie, dark = openSky;
  assert.equal(surfaceSpotY(w, dark, 10, 10, T), GROUND + 1);
  assert.equal(surfaceSpotY(w, { getSky: () => 15, getBlock: () => 6 }, 10, 10, T), GROUND + 1, 'light 6 is dark enough');
  assert.equal(surfaceSpotY(w, { getSky: () => 15, getBlock: () => 7 }, 10, 10, T), -1, 'light above 6 is not');
  assert.equal(surfaceSpotY(w, dark, -1, 10, T), -1, 'out of the world');
  for (const y of [4, 5]) w.setRaw(30, y, 30, 0);            // a dark pocket cave under a lit surface
  const litAbove = { getSky: () => 15, getBlock: (x, y) => (y > GROUND ? 9 : 0) };
  assert.equal(surfaceSpotY(w, litAbove, 30, 30, T), -1, 'it never goes down into the cave instead');
  assert.equal(monsterSpotY(w, litAbove, 30, 30, T, null, GROUND + 1, () => 0), 4, '(the ordinary night would)');
  w.setRaw(20, GROUND + 4, 20, BLOCK.oak_leaves.id); w.recomputeTops();
  assert.equal(surfaceSpotY(w, dark, 20, 20, T), GROUND + 1, 'under a tree, not on its leaves');
  w.setRaw(22, GROUND + 2, 22, BLOCK.stone.id); w.recomputeTops();
  assert.equal(surfaceSpotY(w, dark, 22, 22, T), GROUND + 3, 'on top of what is built there');
  w.setRaw(24, GROUND + 1, 24, WATER); w.recomputeTops();
  assert.equal(surfaceSpotY(w, dark, 24, 24, T), -1, 'never in water');
});

test('horde: keeps its number alive around the point, by day, on a first night and inside the safe radius', () => {
  const h = hordeStage({ t: 0.3 });
  h.g.time.day = 1;
  assert.equal(h.g.time.isNight(), false);
  h.run(5);
  assert.equal(h.monsters().length, 0, 'nothing by day without a horde');
  assert.equal(h.sp.horde({ types: KINDS, alive: 14, around: h.around, ring: [7, 11] }), true);
  h.run(1);
  const early = h.monsters().length;
  assert.ok(early >= 2 && early <= 5, 'they come one after another, not all at once: ' + early);
  h.run(9);
  assert.equal(h.monsters().length, 14);
  for (const m of h.monsters()) {
    assert.ok(ringOf(m, h.around) < SAFE_RADIUS, 'inside the safe radius round the spawn');
    assert.equal(m.horde, true);
  }
  let most = 0;
  for (let i = 0; i < 300; i++) { h.sp.update(0.1); most = Math.max(most, h.monsters().length); }
  assert.equal(most, 14, 'never more than asked');
  const first = h.monsters().slice(0, 5).map(e => e.id);
  h.beat(e => first.includes(e.id));
  assert.equal(h.monsters().length, 9);
  h.run(3);
  assert.equal(h.monsters().length, 14, 'beaten ones are replaced');
  // the first night's half cap does not hold it back either
  const n = hordeStage({ t: 0.8 });
  n.g.time.day = 1;
  assert.ok(n.g.time.isNight() && hostileCapFor(n.g.config, n.g.time) === 5);
  n.sp.horde({ types: KINDS, alive: 14, around: n.around, ring: [9, 20] });
  n.run(10);
  assert.equal(n.monsters().length, 14);
});

test('horde: the ordinary night waits while a horde is set, and comes back when it stops', () => {
  const h = hordeStage({ t: 0.8 });
  h.sp.horde({ types: KINDS, alive: 3, around: h.around, ring: [9, 20] });
  let most = 0;
  for (let i = 0; i < 300; i++) { h.sp.update(0.1); most = Math.max(most, h.monsters().length); }
  assert.equal(most, 3, 'only the horde brings monsters');
  assert.equal(h.sp.horde(null), false);
  h.run(30);
  assert.equal(h.monsters().length, CONFIG.mobs.hostileCap, 'the ordinary night fills up to its cap again');
  assert.ok(h.monsters().some(m => ringOf(m, h.around) > 20), 'in its own places');
});

test('horde: spawns in the ring, behind your back, never on top of you and never in light above 6', () => {
  // the east half of the land is lit
  const lit = { getSky: () => 15, getBlock: x => (x >= 64 ? 7 : 0) };
  const h = hordeStage({ light: lit });
  h.me.body.pos.x = h.around.x - 14;                       // standing in the ring itself, looking toward -z
  h.sp.horde({ types: KINDS, alive: 14, around: h.around, ring: [9, 20] });
  const seen = [];
  for (let round = 0; round < 12; round++) { h.run(6); seen.push(...h.monsters()); h.beat(isMonster); }
  assert.equal(seen.length, 12 * 14);
  for (const m of seen) {
    const p = m.body.pos, d = ringOf(m, h.around);
    assert.ok(d >= 9 && d <= 20, 'in the ring: ' + d);
    assert.equal(p.y, GROUND + 1, 'standing on the ground');
    assert.ok(p.x % 1 === 0.5 && p.z % 1 === 0.5, 'in the middle of a cell');
    assert.ok(p.x < 64, 'never in the lit half: x ' + p.x);
    assert.ok(outOfView(h.me, p.x, p.z), 'out of view');
    assert.ok(Math.hypot(p.x - h.me.body.pos.x, p.z - h.me.body.pos.z) >= CONFIG.mobs.hordeClear, 'not on top of the player');
  }
  assert.ok(new Set(seen.map(m => m.body.pos.x + ',' + m.body.pos.z)).size > 60, 'in many different places');
  // in the dark, with the player on the point: from every side but the one being looked at
  const d = hordeStage();
  d.sp.horde({ types: KINDS, alive: 14, around: d.around, ring: [9, 20] });
  const all = [];
  for (let round = 0; round < 6; round++) { d.run(6); all.push(...d.monsters()); d.beat(isMonster); }
  const side = m => { const dx = m.body.pos.x - d.around.x, dz = m.body.pos.z - d.around.z; return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'east' : 'west') : (dz > 0 ? 'south' : 'north'); };
  const sides = {};
  for (const m of all) sides[side(m)] = (sides[side(m)] || 0) + 1;
  assert.ok(sides.east > 10 && sides.west > 10 && sides.south > 10, 'east, west and behind: ' + JSON.stringify(sides));
  assert.ok(all.every(m => outOfView(d.me, m.body.pos.x, m.body.pos.z)));
});

test('horde: when the only dark ground is in view it spawns there, and when all of it is lit nothing comes', () => {
  // dark only in a wedge straight ahead of the player (who looks toward -z from the point)
  const ahead = { getSky: () => 15, getBlock: (x, y, z) => (z < 64 - 2 * Math.abs(x - 64) ? 0 : 9) };
  const h = hordeStage({ light: ahead });
  h.sp.horde({ types: KINDS, alive: 6, around: h.around, ring: [9, 20] });
  h.run(20);
  assert.equal(h.monsters().length, 6);
  for (const m of h.monsters()) {
    assert.ok(!outOfView(h.me, m.body.pos.x, m.body.pos.z), 'in view, because nowhere else is dark');
    assert.ok(ringOf(m, h.around) >= 9 && ringOf(m, h.around) <= 20);
  }
  const bright = hordeStage({ light: { getSky: () => 15, getBlock: () => 7 } });
  bright.sp.horde({ types: KINDS, alive: 14, around: bright.around, ring: [9, 20] });
  bright.run(20);
  assert.equal(bright.monsters().length, 0, 'a lit place stays safe');
});

test('horde: kinds are kept level, a kind you keep beating keeps coming, and a dropped kind stops', () => {
  const h = hordeStage();
  h.sp.horde({ types: KINDS, alive: 12, around: h.around, ring: [9, 20] });
  h.run(8);
  assert.deepEqual(KINDS.map(h.count), [3, 3, 3, 3]);
  for (let round = 0; round < 6; round++) {
    h.beat(e => e.type === 'zombie');
    h.run(3);
    assert.deepEqual(KINDS.map(h.count), [3, 3, 3, 3], 'zombies keep coming, the others are not crowded out');
  }
  // the zombie tally is full: the story calls horde again without that kind
  const before = h.ents.spawned;
  assert.equal(h.sp.horde({ types: ['skeleton', 'spider', 'blot'], alive: 12, around: h.around, ring: [9, 20] }), true);
  h.run(5);
  assert.equal(h.ents.spawned, before, 'the zombies still out count toward the number');
  const ids = new Set(h.ents.list.map(e => e.id));
  for (let round = 0; round < 6; round++) { h.beat(isMonster); h.run(6); }
  assert.deepEqual(KINDS.map(h.count), [0, 4, 4, 4]);
  assert.ok(!h.ents.list.some(e => ids.has(e.id)));
  // kinds that are not night monsters are passed over; a kind named twice is one kind
  h.sp.horde({ types: ['blot', 'sheep', 'dragon', 'blot'], alive: 4, around: h.around, ring: [9, 20] });
  h.beat(isMonster);
  h.run(4);
  assert.deepEqual([h.ents.list.length, h.count('blot')], [4, 4]);
  // no kinds left to ask for: nothing more comes, but the ones still out are still the horde's
  h.sp.horde({ types: [], alive: 4, around: h.around, ring: [9, 20] });
  h.beat(e => e.id === h.ents.list[0].id);
  h.run(4);
  assert.equal(h.ents.list.length, 3);
  assert.ok(h.ents.list.every(e => h.sp.holds(e)));
});

test('horde: with twoHits every monster is two hits of the wooden sword, the ones already out included', () => {
  const sword = items.damageOf(TWO_HITS_WITH);
  assert.equal(TWO_HITS_WITH, 'wood_sword');
  assert.equal(sword, 4);
  const h = hordeStage();
  const fresh = h.ents.spawn('zombie', 70.5, GROUND + 1, 70.5), hurt = h.ents.spawn('skeleton', 72.5, GROUND + 1, 70.5);
  hurt.health = 3;
  assert.equal(fresh.health, 14);
  h.sp.horde({ types: KINDS, alive: 14, around: h.around, ring: [9, 20], twoHits: true });
  assert.deepEqual([fresh.health, fresh.maxHealth, hurt.health, fresh.horde], [8, 8, 3, true], 'brought down to two hits; one already weaker is left alone');
  h.run(8);
  assert.equal(h.monsters().length, 14);
  assert.deepEqual(KINDS.map(k => h.count(k) > 0), [true, true, true, true]);
  for (const m of h.monsters()) {
    if (m === hurt) continue;
    assert.equal(m.health, 2 * sword, m.type);
    assert.equal(m.maxHealth, 2 * sword);
    assert.ok(m.health - sword > 0 && m.health - 2 * sword <= 0, 'one hit is not enough, two are');
  }
  // without it they keep their own health
  const plain = hordeStage();
  plain.sp.horde({ types: KINDS, alive: 8, around: plain.around, ring: [9, 20] });
  plain.run(6);
  for (const m of plain.monsters()) assert.equal(m.health, TYPES[m.type].hp);
});

test('horde: horde(null) stops it and lets its monsters go; a call it cannot read is refused', () => {
  const h = hordeStage();
  assert.equal(h.sp.holds({ horde: true }), false, 'nothing is held before a horde is set');
  h.sp.horde({ types: KINDS, alive: 6, around: h.around, ring: [9, 20] });
  h.run(5);
  const mine = h.monsters();
  assert.equal(mine.length, 6);
  assert.ok(mine.every(e => h.sp.holds(e)), 'held through the day while it is set');
  assert.equal(h.sp.holds({ type: 'zombie' }), false, 'a monster that is not its own is not');
  assert.equal(h.sp.horde(null), false);
  assert.ok(mine.every(e => !h.sp.holds(e)), 'ordinary monsters again');
  h.beat(e => mine.slice(0, 3).includes(e));
  h.run(10);
  assert.equal(h.monsters().length, 3, 'and no one new comes');
  for (const bad of [{}, { types: KINDS, alive: 14, ring: [9, 20] }, { types: 'zombie', alive: 1, around: h.around, ring: [9, 20] }, { types: KINDS, alive: 14, around: h.around }]) {
    assert.throws(() => h.sp.horde(bad), TypeError);
  }
  assert.equal(h.sp.holds(mine[5]), false, 'a refused call sets nothing');
});

test('horde: a monster lost far from the point no longer counts, unless it is after a player there', () => {
  const h = hordeStage();
  h.sp.horde({ types: KINDS, alive: 6, around: h.around, ring: [9, 20] });
  h.run(5);
  const [a, b] = h.monsters();
  const far = 20 + HORDE_STRAY + HORDE_REACH + 6;
  a.body.pos.x = h.around.x + far; a.body.pos.z = h.around.z;       // wandered off east
  b.body.pos.x = h.around.x - far; b.body.pos.z = h.around.z;       // and west
  h.run(3);
  assert.equal(h.monsters().length, 8, 'two more came to take their places');
  h.me.body.pos.x = h.around.x + far - 5;                           // the player goes after the first
  h.beat(e => e !== a && e !== b && ringOf(e, h.around) <= 20 && h.monsters().indexOf(e) % 2 === 0);
  const left = h.monsters().length;
  h.run(3);
  assert.equal(h.monsters().filter(e => e !== b).length, 6, 'the one being chased counts again: ' + left);
});

test('horde: its monsters wait round the point when everyone is far away, instead of being despawned', () => {
  const h = hordeStage();
  h.around.x = 24.5; h.around.z = 24.5;
  h.me.body.pos.x = 24.5; h.me.body.pos.z = 24.5;
  h.sp.horde({ types: KINDS, alive: 6, around: h.around, ring: [9, 20] });
  h.run(5);
  const mine = h.monsters().map(e => e.id), spawned = h.ents.spawned;
  h.me.body.pos.x = 120.5; h.me.body.pos.z = 120.5;                 // well past the despawn distance
  assert.ok(Math.hypot(96, 96) > CONFIG.mobs.despawnDistance + 20);
  h.run(10);
  assert.deepEqual(h.monsters().map(e => e.id), mine, 'the same six, still there');
  assert.equal(h.ents.spawned, spawned, 'no churn');
  h.sp.horde(null);
  h.run(3);
  assert.equal(h.monsters().length, 0, 'once it stops they are ordinary far-off monsters, and go');
});
