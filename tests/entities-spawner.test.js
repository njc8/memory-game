// Spawn rules (src/entities/spawner.js) on a small hand-built world with a fake light grid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK, WATER } from '../src/world/blocks.js';
import { createTime } from '../src/core/time.js';
import { CONFIG } from '../src/config.js';
import { TYPES, MONSTER_WEIGHTS } from '../src/entities/types.js';
import { chooseWeighted, ringPoint, outOfView, animalSpotY, monsterSpotY, hostileCapFor, createSpawner, SAFE_RADIUS } from '../src/entities/spawner.js';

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

function fakeGame(w, t) {
  const time = createTime(CONFIG.day);
  time.t = t; time.day = 2;
  const me = { id: 'local', dead: false, yaw: 0, body: { pos: { x: 40.5, y: GROUND + 1, z: 40.5 } } };
  return { world: w, light: openSky, time, config: CONFIG, players: new Map([[me.id, me]]), localPlayer: me };
}
function fakeEntities() {
  const api = {
    list: [],
    spawn(type, x, y, z) { const e = { id: 'e' + api.list.length, type, state: 'idle', body: { pos: { x, y, z } } }; api.list.push(e); return e; },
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
