// The story engine end to end in node: a small world with a cabin, a desk and a flower, the real event
// bus and clock, and fake renderer / entities / audio / light that record what the story asked of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCKS, BLOCK, AIR } from '../src/world/blocks.js';
import { Events } from '../src/core/events.js';
import { createTime } from '../src/core/time.js';
import { makeBody } from '../src/player/physics.js';
import { createStory, ITEM_IDS, STORY } from '../src/story/story.js';

// Lane V1 appends block 55 paper; stand one in if this checkout does not have it yet.
if (!BLOCK.paper) {
  BLOCKS[55] = { ...BLOCKS[44], id: 55, key: 'paper', name: 'Paper Stack', hardness: 0.2, drops: [] };
  BLOCK.paper = BLOCKS[55];
}
const PAPER = BLOCK.paper.id;

// A 160 x 80 x 160 meadow at y 20 with a 5 x 5 cabin (walls x 40..44, z 40..44), a desk at 41,21,42
// with three papers on it, a red flower by the door at 46,21,42 and the yard 9 blocks south.
function setup({ mode, t = 0.45 } = {}) {
  const world = new World({ sx: 160, sy: 80, sz: 160, chunk: 16, sea: 4 });
  for (let z = 0; z < 160; z++) for (let x = 0; x < 160; x++) for (let y = 0; y <= 20; y++) world.setRaw(x, y, z, y === 20 ? BLOCK.grass.id : BLOCK.stone.id);
  world.setRaw(41, 21, 42, BLOCK.crafting_table.id);
  for (let y = 22; y <= 24; y++) world.setRaw(41, y, 42, PAPER);
  world.setRaw(46, 21, 42, BLOCK.flower_red.id);
  world.recomputeTops();
  world.spawn = { x: 42.5, y: 21, z: 42.5, yaw: 0 };
  const places = {
    desk: { x: 41, y: 21, z: 42 }, cabin: { x0: 40, z0: 40, x1: 44, z1: 44 }, flower: { x: 46, y: 21, z: 42 },
    yard: { x: 46.5, y: 21, z: 51.5, yaw: 0.4 }, papers: [22, 23, 24].map(y => ({ x: 41, y, z: 42 })),
  };

  const bus = new Events(), events = [];
  for (const name of ['story:tick', 'story:phase', 'story:inbox', 'story:lure']) bus.on(name, e => events.push([name, e]));
  const body = makeBody({ halfWidth: 0.3, height: 1.8 });
  body.pos.x = 42.5; body.pos.y = 21; body.pos.z = 42.5; body.onGround = true;
  const me = { id: 'local', name: 'You', body, dead: false, unlocked: new Set() };
  const rec = { colour: [], stamps: [], sounds: [], spawned: [], pops: [] };
  const entities = {
    list: [],
    spawn(type, x, y, z) { const e = { id: 'e' + entities.list.length, type, body: { pos: { x, y, z } } }; entities.list.push(e); rec.spawned.push(e); return e; },
  };
  const game = {
    bus, world, mode, places,
    time: createTime({ length: 450, start: 0.3 }),
    players: new Map([['local', me]]), localPlayer: me,
    renderer: { setColorLevel: v => rec.colour.push(v), memory: { stamp: (...a) => rec.stamps.push(a) }, effects: { popBlock: (...a) => rec.pops.push(a) } },
    entities,
    audio: { play: (name, o) => rec.sounds.push([name, o]) },
    light: { getSky: () => 15 },
  };
  game.time.t = t;        // whatever main.js restored from the save
  const story = createStory(game);
  return { game, story, world, me, body, bus, events, rec, places };
}
const run = (s, seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) { s.game.time.update(dt); s.story.update(dt); } };
const stepOut = s => { s.body.pos.x = 47.5; s.story.update(1 / 30); };
const breakAt = (s, x, y, z, by = 'local') => {
  const id = s.world.get(x, y, z);
  s.world.set(x, y, z, AIR, { by });
  s.bus.emit('block:broken', { x, y, z, id, by, harvest: true });
};
const named = (s, name) => s.events.filter(([n]) => n === name).map(([, e]) => e);

test('a fresh story: the prologue, frozen at noon, no colour, the flower by the door and the desk painted for good', () => {
  const s = setup();
  assert.equal(s.story.state.phase, 'prologue');
  assert.deepEqual(s.world.spawn, { x: 42.5, y: 21, z: 42.5, yaw: 0 }, 'you wake at the desk');
  assert.equal(s.game.time.speed, 0);
  assert.equal(s.game.time.t, STORY.prologueT);
  assert.equal(s.story.state.colour, 0);
  assert.equal(s.story.state.inbox, 12);
  assert.deepEqual(Object.keys(s.story.state.items), ITEM_IDS);
  assert.ok(ITEM_IDS.every(id => s.story.state.items[id].done === false));
  assert.deepEqual(s.rec.colour, [0]);
  assert.deepEqual(s.rec.stamps, [
    [46.5, 42.5, STORY.flowerStamp.r, STORY.flowerStamp.v, true],
    [41.5, 42.5, STORY.deskStamp.r, STORY.deskStamp.v, true],
  ], 'the flower in colour, the desk faintly painted so the paper reads in the sketch');
  run(s, 5);
  assert.equal(s.game.time.t, STORY.prologueT, 'the sun does not move');
});

test('prologue: nothing on the play list ticks, even remembering a log from the cabin wall', () => {
  const s = setup();
  s.bus.emit('item:unlocked', { id: 'local', key: 'oak_log' });
  s.bus.emit('block:broken', { x: 40, y: 21, z: 40, id: BLOCK.oak_log.id, by: 'local', harvest: true });
  s.bus.emit('entity:named', { id: 'e1', type: 'sheep', name: 'Wool', by: 'local' });
  assert.equal(s.story.state.ticks, 0);
  assert.equal(named(s, 'story:tick').length, 0);
});

test('prologue: each paper adds two to the inbox and comes back a moment later', () => {
  const s = setup();
  breakAt(s, 41, 24, 42);
  assert.equal(s.story.state.inbox, 14);
  assert.deepEqual(named(s, 'story:inbox').at(-1), { count: 14 });
  assert.equal(s.world.get(41, 24, 42), AIR);
  run(s, 0.5);
  assert.equal(s.world.get(41, 24, 42), AIR, 'not yet');
  run(s, 0.5);
  assert.equal(s.world.get(41, 24, 42), PAPER, 'back on the stack');
  assert.equal(s.rec.pops.length, 1);
  assert.ok(!s.world.edits.has(s.world.index(41, 23, 42)), 'only the broken one was touched');
});

test('prologue: papers broken by someone else, or other blocks, leave the inbox alone', () => {
  const s = setup();
  breakAt(s, 41, 24, 42, 'someone');
  breakAt(s, 10, 20, 10);
  assert.equal(s.story.state.inbox, 12);
});

test('prologue: after three papers a sheep turns up by the door and bleats, again every few seconds', () => {
  const s = setup();
  for (let i = 0; i < 2; i++) { breakAt(s, 41, 24, 42); run(s, 1); }
  assert.equal(s.rec.sounds.length, 0);
  breakAt(s, 41, 24, 42);
  run(s, 0.1);
  assert.equal(s.rec.spawned.length, 1, 'one sheep');
  const sheep = s.rec.spawned[0];
  assert.equal(sheep.type, 'sheep');
  assert.ok(Math.hypot(sheep.body.pos.x - 46.5, sheep.body.pos.z - 42.5) <= 4.5, 'by the flower');
  assert.ok(sheep.body.pos.x > 45, 'outside, past the door');
  assert.equal(sheep.body.pos.y, 21, 'on the grass');
  assert.equal(s.rec.sounds[0][0], 'mob:sheep');
  assert.equal(named(s, 'story:lure').length, 1);
  run(s, STORY.lureEvery + 0.1);
  assert.equal(s.rec.sounds.length, 2);
  assert.equal(s.rec.spawned.length, 1, 'the same sheep bleats again');
});

test('prologue: or after 20 seconds, using a sheep that is already nearby', () => {
  const s = setup();
  s.game.entities.list.push({ id: 'old', type: 'sheep', body: { pos: { x: 50.5, y: 21, z: 44.5 } } });
  run(s, 19);
  assert.equal(s.rec.sounds.length, 0);
  run(s, 1.2);
  assert.equal(s.rec.spawned.length, 0);
  assert.deepEqual(s.rec.sounds[0], ['mob:sheep', { x: 50.5, y: 22, z: 44.5 }]);
});

test('stepping out of the cabin starts time and the outside phase', () => {
  const s = setup();
  s.body.pos.x = 44.5; s.story.update(1 / 30);
  assert.equal(s.story.state.phase, 'prologue', 'standing in the doorway');
  stepOut(s);
  assert.equal(s.story.state.phase, 'outside');
  assert.equal(s.game.time.speed, 1);
  assert.deepEqual(named(s, 'story:phase'), [{ phase: 'outside' }]);
  assert.deepEqual(s.world.spawn, { x: 46.5, y: 21, z: 51.5, yaw: 0.4 }, 'waking up from now on is in the yard');
  run(s, 10);
  assert.ok(s.game.time.t > STORY.prologueT + 0.02, 'the sun moves');
  const n = s.rec.sounds.length;
  run(s, 30);
  assert.equal(s.rec.sounds.length, n, 'the sheep stops calling once you are out');
});

test('outside: the inbox keeps filling, one every 40 seconds, and papers still add two', () => {
  const s = setup();
  stepOut(s);
  run(s, 39);
  assert.equal(s.story.state.inbox, 12);
  run(s, 2);
  assert.equal(s.story.state.inbox, 13);
  run(s, 80);
  assert.equal(s.story.state.inbox, 15);
  breakAt(s, 41, 24, 42);
  assert.equal(s.story.state.inbox, 17);
});

test('ticks: each one brings back a twelfth of the colour', () => {
  const s = setup();
  stepOut(s);
  s.bus.emit('item:unlocked', { id: 'local', key: 'birch_log' });
  assert.equal(s.story.state.items.punch_tree.done, true);
  assert.ok(s.story.state.items.punch_tree.at > 0);
  assert.equal(s.story.state.ticks, 1);
  assert.ok(Math.abs(s.story.state.colour - 1 / 12) < 1e-9);
  assert.ok(Math.abs(s.rec.colour.at(-1) - 1 / 12) < 1e-9);
  assert.deepEqual(named(s, 'story:tick'), [{ id: 'punch_tree', ticks: 1 }]);
  s.bus.emit('item:unlocked', { id: 'local', key: 'oak_log' });
  assert.equal(s.story.state.ticks, 1, 'an item ticks once');
});

test('ticks: a tree punched with logs already remembered, a diamond, a named sheep', () => {
  const s = setup();
  stepOut(s);
  s.bus.emit('block:broken', { x: 60, y: 21, z: 60, id: BLOCK.pine_log.id, by: 'local', harvest: true });
  s.bus.emit('block:broken', { x: 60, y: 5, z: 60, id: BLOCK.diamond_ore.id, by: 'local', harvest: true });
  s.bus.emit('entity:named', { id: 'e3', type: 'cow', name: 'Moo', by: 'local' });
  s.bus.emit('entity:named', { id: 'e4', type: 'sheep', name: 'Wool', by: 'somebody' });
  assert.equal(s.story.state.items.name_sheep.done, false, 'a cow, or someone else naming');
  s.bus.emit('entity:named', { id: 'e4', type: 'sheep', name: 'Wool', by: 'local' });
  assert.deepEqual(named(s, 'story:tick').map(e => e.id), ['punch_tree', 'diamonds', 'name_sheep']);
});

test('ticks: building a bad first house and a row of colours', () => {
  const s = setup();
  stepOut(s);
  const put = (x, y, z, key) => { s.world.set(x, y, z, BLOCK[key].id, { by: 'local' }); s.bus.emit('block:placed', { x, y, z, id: BLOCK[key].id, by: 'local' }); };
  let n = 0;
  for (let x = 60; x < 65 && n < 15; x++) for (let y = 21; y < 24 && n < 15; y++) { put(x, y, 60, 'oak_planks'); n++; }
  assert.equal(s.story.state.items.bad_house.done, true);
  ['wool_red', 'wool_yellow', 'flower_blue', 'wool_white'].forEach((k, i) => put(70 + i, 21, 70, k));
  assert.equal(s.story.state.items.pretty_thing.done, true);
});

test('ticks: per-frame places (lost, tower, mountain, dig down) and a high dive', () => {
  const s = setup();
  stepOut(s);
  const at = (x, y, z) => { s.body.pos.x = x; s.body.pos.y = y; s.body.pos.z = z; s.body.onGround = true; s.body.inWater = false; s.story.update(1 / 30); };
  at(42.5 + 81, 21, 42.5);
  assert.equal(s.story.state.items.get_lost.done, true);
  s.world.set(100, 60, 100, BLOCK.dirt.id, { by: 'local' });
  at(100.5, 61, 100.5);
  assert.equal(s.story.state.items.tower.done, true);
  s.world.setRaw(110, 64, 110, BLOCK.snow.id);
  at(110.5, 65, 110.5);
  assert.equal(s.story.state.items.mountain_top.done, true);
  for (let y = 20; y >= 9; y--) s.world.set(30, y, 30, AIR, { by: 'local' });
  at(30.5, 9, 30.5);
  assert.equal(s.story.state.items.dig_down.done, true);
  // a dive: off a 10-block pillar into water
  at(20.5, 31, 20.5);
  s.body.onGround = false;
  for (let y = 31; y > 21; y -= 0.4) { s.body.pos.y = y; s.body.inWater = y < 21.5; s.story.update(1 / 30); }
  assert.equal(s.story.state.items.high_dive.done, true);
});

test('ticks: a sunset watched, then the night survived', () => {
  const s = setup();
  stepOut(s);
  s.game.time.t = 0.55;
  run(s, 60);
  assert.equal(s.story.state.items.sunset.done, true, 'standing still at the door through the sunset');
  run(s, 0.4 * 450, 0.25);
  assert.equal(s.story.state.items.first_night.done, true);
});

test('balance: eight ticks stop the refill; each paper clears four; at zero the day is done', () => {
  const s = setup();
  breakAt(s, 41, 24, 42); run(s, 1);              // prologue: 14
  stepOut(s);
  run(s, 41);                                      // 15
  for (const id of ITEM_IDS.slice(0, 7)) s.story.tick(id);
  assert.equal(s.story.state.phase, 'outside');
  s.story.tick(ITEM_IDS[7]);
  assert.equal(s.story.state.phase, 'balanced');
  assert.deepEqual(named(s, 'story:phase').at(-1), { phase: 'balanced' });
  assert.deepEqual(named(s, 'story:tick').at(-1), { id: ITEM_IDS[7], ticks: 8 }, 'the tick is announced before the phase');
  const inbox = s.story.state.inbox;
  assert.equal(inbox, 15);
  run(s, 200);
  assert.equal(s.story.state.inbox, inbox, 'no more mail');
  for (let i = 0; i < 3; i++) { breakAt(s, 41, 24, 42); run(s, 1); assert.equal(s.world.get(41, 24, 42), PAPER, 'refilled while there is work'); }
  assert.equal(s.story.state.inbox, 3);
  assert.equal(s.story.state.phase, 'balanced');
  breakAt(s, 41, 24, 42);
  assert.equal(s.story.state.inbox, 0);
  assert.equal(s.story.state.phase, 'done');
  assert.deepEqual(named(s, 'story:phase').at(-1), { phase: 'done' });
  assert.deepEqual(named(s, 'story:inbox').at(-1), { count: 0 });
  for (const y of [22, 23]) assert.equal(s.world.get(41, y, 42), AIR, 'the papers left on the desk lift away');
  assert.ok(s.rec.pops.some(([x, y, z, id, grow]) => x === 41 && y === 22 && id === PAPER && grow === false), 'with a pop');
  run(s, 3);
  for (const y of [22, 23, 24]) assert.equal(s.world.get(41, y, 42), AIR, 'the desk stays clear');
  s.world.set(41, 22, 42, PAPER, { by: 'local' });
  breakAt(s, 41, 22, 42);
  assert.equal(s.story.state.inbox, 0, 'a paper put back on the desk is no more work');
  s.story.tick(ITEM_IDS[8]);
  assert.equal(s.story.state.ticks, 9, 'the play list carries on');
  assert.ok(Math.abs(s.story.state.colour - 9 / 12) < 1e-9);
});

test('a paper refill waits while you stand in its spot', () => {
  const s = setup();
  s.world.set(41, 22, 42, AIR, { by: 'local' });
  s.bus.emit('block:broken', { x: 41, y: 22, z: 42, id: PAPER, by: 'local', harvest: true });
  s.body.pos.x = 41.5; s.body.pos.y = 22; s.body.pos.z = 42.5;
  run(s, 2);
  assert.equal(s.world.get(41, 22, 42), AIR);
  s.body.pos.x = 42.5; s.body.pos.y = 21;
  run(s, 1);
  assert.equal(s.world.get(41, 22, 42), PAPER);
});

test('menus and death pause the story', () => {
  const s = setup({ mode: 'paused' });
  run(s, 30);
  assert.equal(s.rec.sounds.length, 0, 'no lure while paused');
  s.game.mode = 'play';
  stepOut(s);
  s.game.mode = 'dead';
  run(s, 100);
  assert.equal(s.story.state.inbox, 12, 'no mail while you are lost');
});

test('save and load: progress, inbox and the watches come back; time is frozen only in the prologue', () => {
  const s = setup();
  breakAt(s, 41, 24, 42); run(s, 1);
  stepOut(s);
  s.story.tick('punch_tree'); s.story.tick('name_sheep');
  s.game.time.t = 0.56; run(s, 20);
  const saved = JSON.parse(JSON.stringify(s.story.toJSON()));
  assert.equal(saved.phase, 'outside');
  assert.ok(saved.track.sunset.acc > 15, 'the sunset watch was saved mid-evening');

  // boot order in main.js: the saved time of day comes back, then the story is made, then fromJSON
  const u = setup({ t: 0.6 }), v = u.story;
  assert.equal(u.game.time.speed, 0);
  assert.ok(v.fromJSON(saved));
  assert.equal(u.game.time.t, 0.6, 'the evening is not reset to noon');
  assert.equal(u.game.time.speed, 1);
  assert.deepEqual(u.world.spawn, { x: 46.5, y: 21, z: 51.5, yaw: 0.4 }, 'wake in the yard');
  assert.equal(v.state.phase, 'outside');
  assert.equal(v.state.ticks, 2);
  assert.ok(v.state.items.punch_tree.done && v.state.items.name_sheep.done && !v.state.items.sunset.done);
  assert.ok(Math.abs(v.state.colour - 2 / 12) < 1e-9);
  assert.equal(u.rec.colour.at(-1), v.state.colour);
  assert.equal(v.state.inbox, s.story.state.inbox);
  assert.deepEqual(named(u, 'story:phase').at(-1), { phase: 'outside', restored: true });
  assert.deepEqual(named(u, 'story:inbox').at(-1), { count: v.state.inbox, restored: true });
  u.body.pos.x = 47.5;      // main.js puts the player back where they were saved
  run(u, 20);
  assert.equal(v.state.items.sunset.done, false, 'the sun is not down yet (t 0.644)');
  run(u, 15);
  assert.equal(v.state.items.sunset.done, true, 'the watch carried on from the save');

  const w = setup();
  w.story.fromJSON({ phase: 'prologue', items: {}, inbox: 18 });
  assert.equal(w.game.time.speed, 0);
  assert.equal(w.game.time.t, STORY.prologueT);
  assert.equal(w.story.state.inbox, 18);
  assert.deepEqual(w.world.spawn, { x: 42.5, y: 21, z: 42.5, yaw: 0 }, 'still at the desk');
  assert.equal(w.story.fromJSON(null), false, 'nothing saved: keep the fresh story');
});

test('save and load: eight ticks saved as outside come back balanced', () => {
  const s = setup();
  const items = Object.fromEntries(ITEM_IDS.slice(0, 8).map(id => [id, { done: true, at: 1 }]));
  s.story.fromJSON({ phase: 'outside', items, inbox: 20 });
  assert.equal(s.story.state.phase, 'balanced');
  assert.equal(s.story.state.ticks, 8);
});

test('the yard without a yaw faces the cabin; papers count wherever V1 stacked them', () => {
  const s = setup();
  s.places.yard = { x: 46, y: 21, z: 51 };
  s.places.papers.push({ x: 43, y: 22, z: 43 });
  s.world.setRaw(43, 22, 43, PAPER);
  breakAt(s, 43, 22, 43);
  assert.equal(s.story.state.inbox, 14, 'a paper from the list');
  stepOut(s);
  const sp = s.world.spawn;
  assert.equal(sp.x, 46.5); assert.equal(sp.z, 51.5);
  const fx = -Math.sin(sp.yaw), fz = -Math.cos(sp.yaw);
  const tx = 42.5 - sp.x, tz = 42.5 - sp.z, l = Math.hypot(tx, tz);
  assert.ok(fx * tx / l + fz * tz / l > 0.999, 'looking at the cabin');
});

test('save and load: a paper that had not come back yet still comes back', () => {
  const s = setup();
  breakAt(s, 41, 24, 42);
  const saved = JSON.parse(JSON.stringify(s.story.toJSON()));
  const u = setup();
  u.world.set(41, 24, 42, AIR, { by: 'local' });   // the saved edits
  u.story.fromJSON(saved);
  run(u, 1);
  assert.equal(u.world.get(41, 24, 42), PAPER);
});

test('a story without places or a renderer colour level still runs', () => {
  const s = setup();
  delete s.game.places;
  s.game.renderer = {};
  const story = createStory(s.game, null);
  story.update(1 / 30);
  assert.equal(story.state.phase, 'prologue');
  s.body.pos.x = 42.5 + 4; story.update(1 / 30);
  assert.equal(story.state.phase, 'outside', 'leaves a small box around the spawn');
  story.tick('tower');
  assert.equal(story.state.ticks, 1);
});

test('save and load: a day already done comes back with the desk clear', () => {
  const s = setup();
  const saved = { ...s.story.toJSON(), phase: 'done', inbox: 0 };
  for (const id of ITEM_IDS.slice(0, 8)) saved.items[id] = { done: true, at: 1 };
  const t = setup();
  assert.equal(t.world.get(41, 22, 42), PAPER);
  t.story.fromJSON(saved);
  assert.equal(t.story.state.phase, 'done');
  for (const y of [22, 23, 24]) assert.equal(t.world.get(41, y, 42), AIR, 'no paper left from an older save');
  assert.equal(t.rec.pops.length, 0, 'quietly, at load');
});
