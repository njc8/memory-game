// Creature decisions (src/entities/ai.js) on a small hand-built world, and the manager that carries them out
// (src/entities/entities.js) with a stand-in view.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import { World } from '../src/world/world.js';
import { BLOCK, WATER } from '../src/world/blocks.js';
import { makeBody } from '../src/player/physics.js';
import { Events } from '../src/core/events.js';
import { createAuthority } from '../src/core/authority.js';
import { CONFIG } from '../src/config.js';
import { items } from '../src/items/items.js';
import { TYPES } from '../src/entities/types.js';
import { probeGround, steer, yawTo, wrapAngle, turnToward, think, startFlee, aimArrow, rayBox, leapVelocity, flinch, burstHits } from '../src/entities/ai.js';

// entities.js draws through view.js, which imports three.js by the bare name the page's import map resolves.
// Node has no import map, so point 'three' at the vendored copy before loading the manager.
const THREE_URL = new URL('../vendor/three.module.js', import.meta.url).href;
if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' ? { url: THREE_URL, shortCircuit: true } : next(spec, ctx)) });
} else {
  nodeModule.register('data:text/javascript,' + encodeURIComponent(
    `export const resolve = (s, c, n) => (s === 'three' ? { url: ${JSON.stringify(THREE_URL)}, shortCircuit: true } : n(s, c));`));
}
const { createEntities } = await import('../src/entities/entities.js');

const GROUND = 10;     // grass at y = 10, feet stand at y = 11

function flatWorld(size = 32) {
  const w = new World({ sx: size, sy: 24, sz: size, chunk: 16, sea: 4 }, 1);
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    for (let y = 0; y < GROUND; y++) w.setRaw(x, y, z, BLOCK.stone.id);
    w.setRaw(x, GROUND, z, BLOCK.grass.id);
  }
  w.recomputeTops();
  return w;
}

function mob(type, x, z) {
  const T = TYPES[type];
  const body = makeBody({ halfWidth: T.hw, height: T.h });
  body.pos.x = x; body.pos.y = GROUND + 1; body.pos.z = z; body.onGround = true;
  return { id: 'e1', type, body, yaw: 0, state: 'idle', stateT: 5, moveX: 0, moveZ: 0, moveSpeed: 0 };
}

const fixed = v => () => v;
const player = (x, z, extra = {}) => ({ id: 'p', x, y: GROUND + 1, z, eyeY: GROUND + 2.62, dead: false, ...extra });

test('yawTo faces the given direction with the player convention', () => {
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1], [0.6, -0.8]]) {
    const yaw = yawTo(dx, dz);
    assert.ok(Math.abs(-Math.sin(yaw) - dx) < 1e-9 && Math.abs(-Math.cos(yaw) - dz) < 1e-9);
  }
  assert.ok(Math.abs(wrapAngle(3 * Math.PI) - Math.PI) < 1e-9 || Math.abs(wrapAngle(3 * Math.PI) + Math.PI) < 1e-9);
  assert.equal(turnToward(0, 1, 0.25), 0.25);
  assert.ok(Math.abs(turnToward(3, -3, 0.1) - 3.1) < 1e-9, 'turns the short way round, through pi');
  assert.ok(Math.abs(turnToward(3, -3, 1) + 3) < 1e-9, 'and lands on the goal');
});

test('probeGround: flat, step, wall, drops and water', () => {
  const w = flatWorld(), y = GROUND + 1;
  assert.equal(probeGround(w, 10.5, y, 10.5, 1, 0, 0.9), 'ok');
  w.setRaw(11, y, 10, BLOCK.stone.id);
  assert.equal(probeGround(w, 10.5, y, 10.5, 1, 0, 0.9), 'ok', 'a one-block step is climbable');
  w.setRaw(11, y + 1, 10, BLOCK.stone.id);
  assert.equal(probeGround(w, 10.5, y, 10.5, 1, 0, 0.9), 'wall');
  // a pit 5 deep to the -x side, 3 deep to +z
  for (let d = 0; d < 5; d++) w.setRaw(9, GROUND - d, 10, 0);
  assert.equal(probeGround(w, 10.5, y, 10.5, -1, 0, 0.9), 'drop');
  for (let d = 0; d < 3; d++) w.setRaw(10, GROUND - d, 11, 0);
  assert.equal(probeGround(w, 10.5, y, 10.5, 0, 1, 0.9), 'ok', 'a drop of 3 is fine');
  // water: one deep is wading, two deep is avoided unless already swimming
  w.setRaw(10, GROUND, 9, WATER);
  assert.equal(probeGround(w, 10.5, y, 10.5, 0, -1, 0.9), 'ok');
  w.setRaw(10, GROUND - 1, 9, WATER);
  assert.equal(probeGround(w, 10.5, y, 10.5, 0, -1, 0.9), 'water');
  assert.equal(probeGround(w, 10.5, y, 10.5, 0, -1, 0.9, true), 'ok');
});

test('steer detours around a wall and stops when boxed in', () => {
  const w = flatWorld(), e = mob('zombie', 10.5, 10.5), y = GROUND + 1;
  for (const yy of [y, y + 1]) w.setRaw(11, yy, 10, BLOCK.stone.id);
  assert.equal(steer(e, w, 1, 0, 2), true);
  assert.ok(e.moveSpeed === 2 && Math.abs(e.moveZ) > 0.5, 'took a detour angle');
  assert.equal(steer(e, w, 1, 0, 2, false), false, 'no detours: blocked');
  assert.equal(e.moveSpeed, 0);
});

test('zombie chases the nearest player in range and strikes on a cooldown', () => {
  const w = flatWorld(), T = TYPES.zombie, e = mob('zombie', 5.5, 5.5);
  const ctx = { world: w, rand: fixed(0.5), dt: 0.05, players: [player(10.5, 5.5)], los: () => true };
  assert.equal(think(e, T, ctx), null);
  assert.equal(e.state, 'chase');
  assert.equal(e.moveSpeed, T.chase);
  assert.ok(e.moveX > 0.9, 'heads toward the player');
  ctx.players = [player(6.4, 5.5)];
  assert.deepEqual(think(e, T, ctx), { attack: 'p' });
  assert.equal(think(e, T, ctx), null, 'cooldown');
  for (let t = 0; t < 1.3; t += ctx.dt) think(e, T, ctx);
  e.cool = 0;
  assert.deepEqual(think(e, T, ctx), { attack: 'p' });
  ctx.players = [player(30.5, 30.5)];
  e.cool = 0;
  think(e, T, ctx);
  assert.notEqual(e.state, 'chase', 'too far away: wanders instead');
  ctx.players = [player(6, 5.5, { dead: true })];
  assert.equal(think(e, T, ctx), null, 'ignores the dead');
});

test('skeleton keeps its distance and shoots only with line of sight', () => {
  const w = flatWorld(), T = TYPES.skeleton, e = mob('skeleton', 5.5, 5.5);
  const ctx = { world: w, rand: fixed(0.5), dt: 0.05, players: [player(8.5, 5.5)], los: () => true };
  e.cool = 5;
  think(e, T, ctx);
  assert.ok(e.moveSpeed > 0 && e.moveX < -0.5, 'backs away when closer than 6');
  e.body.pos.x = 5.5; ctx.players = [player(25.5, 5.5)];
  think(e, T, ctx);
  assert.ok(e.moveSpeed > 0 && e.moveX > 0.5, 'closes in when farther than 12');
  ctx.players = [player(14.5, 5.5)];
  e.cool = 0;
  ctx.los = () => false;
  assert.equal(think(e, T, ctx), null, 'no shot without line of sight');
  e.cool = 0;
  ctx.los = () => true;
  assert.deepEqual(think(e, T, ctx), { shoot: 'p' });
  assert.ok(e.cool > 1.8, 'then waits about 2.2 s');
});

test('spider: closes in, makes room when too close, and crouches only in range with a clear line', () => {
  const w = flatWorld(), T = TYPES.spider, [lo, hi] = T.leapFrom;
  assert.equal(T.kind, 'monster');
  assert.equal(T.hp, 10);
  assert.deepEqual([lo, hi, T.crouch, T.hit], [3, 6, 0.5, 2]);
  const ctx = { world: w, rand: fixed(0.5), dt: 1 / 64, players: [player(15.5, 5.5)], los: () => true, gravity: 26 };
  const e = mob('spider', 5.5, 5.5);
  assert.equal(think(e, T, ctx), null);
  assert.equal(e.state, 'chase');
  assert.equal(e.moveSpeed, T.chase, 'runs at you from 10 blocks');
  assert.ok(T.chase > TYPES.zombie.chase && e.moveX > 0.9);
  ctx.players = [player(7.5, 5.5)];
  think(e, T, ctx);
  assert.ok(e.state === 'chase' && e.moveSpeed === T.chase && e.moveX < -0.9, 'two blocks is too close to leap: it backs off');
  ctx.players = [player(10, 5.5)];
  ctx.los = () => false;
  think(e, T, ctx);
  assert.ok(e.state === 'chase' && e.moveX > 0.9, 'in range but no clear line: it keeps coming');
  ctx.los = () => true;
  e.leapCool = 1;
  think(e, T, ctx);
  assert.ok(e.state === 'chase' && Math.abs(e.moveZ) > 0.9, 'getting its breath back: it circles');
  e.leapCool = 0;
  e.body.onGround = false;
  think(e, T, ctx);
  assert.equal(e.state, 'chase', 'never from mid-air');
  e.body.onGround = true;
  ctx.players = [player(10, 5.5, { y: GROUND + 5 })];
  think(e, T, ctx);
  assert.equal(e.state, 'chase', 'nor at someone far above it');
  ctx.players = [player(10, 5.5)];
  assert.equal(think(e, T, ctx), null);
  assert.equal(e.state, 'crouch');
  assert.equal(e.moveSpeed, 0, 'it stops to crouch');
});

test('spider: the crouch lasts half a second with leap rising to 1, then it leaps at where you stand', () => {
  const w = flatWorld(), T = TYPES.spider, dt = 1 / 64;
  const ctx = { world: w, rand: fixed(0.5), dt, players: [player(10, 5.5)], los: () => true, gravity: 26 };
  const e = mob('spider', 5.5, 5.5);
  think(e, T, ctx);
  assert.equal(e.state, 'crouch');
  const rise = [];
  let act = null, ticks = 0;
  while (!act && ticks < 100) { act = think(e, T, ctx); rise.push(e.leap); ticks++; }
  assert.equal(ticks * dt, T.crouch, 'half a second of crouching');
  assert.ok(rise[0] > 0 && rise[0] < 0.1 && rise.every((v, i) => i === 0 || v >= rise[i - 1]), 'leap only rises');
  assert.equal(e.leap, 1);
  assert.equal(e.state, 'leap');
  assert.ok(act.leap && act.leap.x > 0 && act.leap.y > 0 && Math.abs(act.leap.z) < 1e-9, 'up and toward the player');
  assert.ok(Math.abs(e.moveSpeed - Math.hypot(act.leap.x, act.leap.z)) < 1e-9 && e.moveX > 0.99, 'the flight keeps the launch speed');
  // in the air: nothing changes until it is down
  e.body.onGround = false;
  for (let i = 0; i < 20; i++) assert.equal(think(e, T, ctx), null);
  assert.ok(e.state === 'leap' && e.leap === 1);
  // down within reach: a hit, pushed the way it flew
  e.body.pos.x = 9.6; e.body.onGround = true;
  assert.deepEqual(think(e, T, ctx), { attack: 'p', dir: { x: e.moveX, z: e.moveZ } });
  assert.equal(e.state, 'chase');
  assert.equal(e.leapCool, T.leapEvery);
  const fall = [];
  for (let i = 0; i < 40; i++) { think(e, T, ctx); fall.push(e.leap); }
  assert.ok(fall[0] < 1 && fall.every((v, i) => i === 0 || v <= fall[i - 1]), 'then leap falls back');
  assert.equal(e.leap, 0);
});

test('spider: a crouch is called off when you are gone, and a landing out of reach hurts no one', () => {
  const w = flatWorld(), T = TYPES.spider, dt = 1 / 64;
  const ctx = { world: w, rand: fixed(0.5), dt, players: [player(10, 5.5)], los: () => true, gravity: 26 };
  const e = mob('spider', 5.5, 5.5);
  think(e, T, ctx);
  ctx.players = [player(16, 5.5)];                       // ran off during the crouch
  for (let i = 0; i < 40; i++) assert.equal(think(e, T, ctx), null);
  assert.equal(e.state, 'chase', 'no leap at someone ten blocks away');
  ctx.players = [player(10, 5.5)];
  e.leap = 0;
  let act = null;
  for (let i = 0; i < 100 && !act; i++) act = think(e, T, ctx);
  assert.ok(act.leap);
  e.body.onGround = false;
  think(e, T, ctx);
  ctx.players = [player(10, 8.5)];                       // stepped three blocks aside
  e.body.pos.x = 10; e.body.onGround = true;
  for (let i = 0; i < 10; i++) assert.equal(think(e, T, ctx), null, 'landed where you were: no hit');
  assert.equal(e.state, 'chase');
});

test('leapVelocity: one arc that comes down on the target, level, uphill and downhill', () => {
  const T = TYPES.spider, g = 26, dt = 1 / 60;
  for (const [d, dy] of [[3, 0], [4.5, 0], [6, 0], [5, 1], [5, -2], [0.5, 0]]) {
    const from = { x: 2, y: 11, z: 3 }, to = { x: 2 + d * 0.6, y: 11 + dy, z: 3 + d * 0.8 };
    const v = leapVelocity(from, to, T, g, dt);
    assert.ok(v.t >= 0.3 && v.t < 1, 'a short flight: ' + v.t);
    // fly it the way moveBody does: gravity first, then the move
    const p = { ...from }, vel = { x: v.x, y: v.y, z: v.z };
    let top = -Infinity;
    for (let i = 0; i < Math.round(v.t / dt); i++) { vel.y -= g * dt; p.x += vel.x * dt; p.y += vel.y * dt; p.z += vel.z * dt; top = Math.max(top, p.y); }
    assert.ok(Math.hypot(p.x - to.x, p.z - to.z) < 0.2, `covers the ${d} blocks: off by ` + Math.hypot(p.x - to.x, p.z - to.z));
    assert.ok(Math.abs(p.y - to.y) < 0.25, 'and is back at the height of the target: ' + (p.y - to.y));
    assert.ok(top > Math.max(from.y, to.y) + 0.15, 'having risen above both ends');
  }
});

test('blot: creeps up, stops within 2.5 blocks and swells for a second and a half, then bursts', () => {
  const w = flatWorld(), T = TYPES.blot, dt = 1 / 64;
  assert.equal(T.kind, 'monster');
  assert.equal(T.hp, 8);
  assert.equal(T.call, undefined, 'quiet: it has no call');
  assert.deepEqual([T.fuse, T.calm, T.swellFor, T.burst, T.burstRadius, T.blotOut], [2.5, 5, 1.5, 6, 4, 5]);
  const ctx = { world: w, rand: fixed(0.5), dt, players: [player(15.5, 5.5)], los: () => true, gravity: 26 };
  const e = mob('blot', 5.5, 5.5);
  assert.equal(think(e, T, ctx), null);
  assert.ok(e.state === 'chase' && e.moveSpeed === T.chase && e.moveX > 0.9, 'walks at you');
  assert.ok(T.chase < TYPES.zombie.chase, 'slower than a zombie');
  assert.equal(e.swell, 0);
  ctx.players = [player(8.1, 5.5)];
  think(e, T, ctx);
  assert.equal(e.state, 'chase', 'not yet at 2.6 blocks');
  ctx.players = [player(7.9, 5.5)];
  const rise = [];
  let act = null, ticks = 0;
  while (!act && ticks < 200) { act = think(e, T, ctx); rise.push(e.swell); ticks++; assert.equal(e.moveSpeed, 0, 'rooted while it swells'); }
  assert.ok(Math.abs(ticks * dt - T.swellFor) <= dt, 'swelled for ' + ticks * dt + ' s');
  assert.ok(rise[0] > 0 && rise.every((v, i) => i === 0 || v > rise[i - 1]), 'swell only rises');
  assert.equal(e.swell, 1);
  assert.deepEqual(act, { burst: true });
});

test('blot: the swell sinks back when you get more than 5 blocks away, and a hit resets it at once', () => {
  const w = flatWorld(), T = TYPES.blot, dt = 1 / 64;
  const ctx = { world: w, rand: fixed(0.5), dt, players: [player(7.5, 5.5)], los: () => true, gravity: 26 };
  const e = mob('blot', 5.5, 5.5);
  for (let i = 0; i < 48; i++) think(e, T, ctx);
  assert.ok(Math.abs(e.swell - 0.5) < 0.02, 'half swollen: ' + e.swell);
  ctx.players = [player(10, 5.5)];                       // 4.5 blocks: it has started, so it keeps on
  think(e, T, ctx);
  assert.ok(e.state === 'swell' && e.swell > 0.5 && e.moveSpeed === 0);
  ctx.players = [player(10.6, 5.5)];                     // 5.1 blocks: it gives up
  const at = e.swell;
  think(e, T, ctx);
  assert.ok(e.state === 'chase' && e.swell < at && e.moveSpeed === T.chase, 'after you again, deflating');
  let ticks = 1;
  while (e.swell > 0 && ticks < 200) { think(e, T, ctx); ticks++; }
  assert.ok(ticks * dt < 0.6, 'flat again in ' + ticks * dt + ' s');
  // a hit while it swells
  ctx.players = [player(7.5, 5.5)];
  for (let i = 0; i < 60; i++) think(e, T, ctx);
  assert.ok(e.state === 'swell' && e.swell > 0.6);
  flinch(e);
  assert.equal(e.swell, 0);
  assert.equal(e.state, 'chase');
  assert.equal(think(e, T, ctx), null);
  assert.ok(e.state === 'swell' && e.swell > 0 && e.swell < 0.02, 'and it has to start from nothing');
  // nobody left to burst at
  ctx.players = [player(7.5, 5.5, { dead: true })];
  think(e, T, ctx);
  assert.notEqual(e.state, 'swell');
  const z = mob('zombie', 5.5, 5.5);
  z.state = 'chase';
  flinch(z);
  assert.equal(z.state, 'chase', 'only a blot flinches');
});

test('blot: it needs a clear line to you to start swelling and to go on swelling', () => {
  const w = flatWorld(), T = TYPES.blot, dt = 1 / 64;
  let line = false;
  const ctx = { world: w, rand: fixed(0.5), dt, players: [player(7.5, 5.5)], los: () => line, gravity: 26 };
  const e = mob('blot', 5.5, 5.5);
  for (let i = 0; i < 64; i++) assert.equal(think(e, T, ctx), null);
  assert.deepEqual([e.state, e.swell], ['chase', 0], 'two blocks away behind a wall: nothing');
  assert.ok(e.moveSpeed === T.chase && e.moveX > 0.9, 'it keeps trying to get to you');
  line = true;
  for (let i = 0; i < 48; i++) think(e, T, ctx);
  assert.ok(e.state === 'swell' && Math.abs(e.swell - 0.5) < 0.02, 'in sight: it swells');
  line = false;                                            // you step behind the wall
  const at = e.swell;
  think(e, T, ctx);
  assert.ok(e.state === 'chase' && e.swell < at, 'out of sight: it stops and sinks back');
  for (let i = 0; i < 64; i++) assert.equal(think(e, T, ctx), null, 'and never goes off unseen');
  assert.equal(e.swell, 0);
  line = true;
  let ticks = 0, act = null;
  while (!act && ticks < 200) { act = think(e, T, ctx); ticks++; }
  assert.ok(Math.abs(ticks * dt - T.swellFor) <= dt, 'back in sight it starts from nothing: ' + ticks * dt);
});

test('burstHits: 6 at the centre, falling in a straight line to nothing at 4 blocks, and a shove away', () => {
  const T = TYPES.blot, at = { x: 10, y: GROUND + 1.45, z: 10 };
  const who = (id, x, z, extra) => ({ id, x, y: GROUND + 1, z, h: 1.8, dead: false, ...extra });
  const hits = burstHits(T, at, [
    who('on', 10, 10), who('one', 11, 10), who('two', 10, 12), who('three', 7, 10), who('edge', 10, 13.9), who('four', 14, 10), who('far', 10, 16),
    who('gone', 10.5, 10, { dead: true }), who('above', 10, 10, { y: GROUND + 4.45 }),
  ], { x: 0, z: -1 });
  const by = Object.fromEntries(hits.map(h => [h.id, h]));
  assert.deepEqual(hits.map(h => [h.id, h.amount]), [['on', 6], ['one', 5], ['two', 3], ['three', 2], ['above', 2]]);
  assert.ok(!by.edge && !by.four && !by.far, 'nothing at 4 blocks and beyond (and under half a point rounds to none)');
  assert.ok(!by.gone, 'not the dead');
  assert.ok(Math.abs(by.two.dir.x) < 1e-9 && Math.abs(by.two.dir.z - (1 + (T.burstPush - 1) * 0.5)) < 1e-9, 'thrown straight away, harder the closer you were');
  assert.ok(by.three.dir.x < -1 && Math.hypot(by.three.dir.x, by.three.dir.z) < Math.hypot(by.two.dir.x, by.two.dir.z));
  assert.deepEqual(by.on.dir, { x: 0, z: -T.burstPush }, 'standing right on it: thrown the way it was facing');
  assert.ok(T.burstPush >= 2, 'a strong shove');
  // someone the burst has no clear line to is not reached, however close
  const asked = [];
  const walled = burstHits(T, at, [who('one', 11, 10), who('two', 10, 12), who('far', 10, 16)], { x: 0, z: -1 }, pl => { asked.push(pl.id); return pl.id !== 'one'; });
  assert.deepEqual(walled.map(h => [h.id, h.amount]), [['two', 3]]);
  assert.deepEqual(asked, ['one', 'two'], 'only those in reach are looked for');
});

test('a startled animal runs away from the threat', () => {
  const w = flatWorld(), T = TYPES.sheep, e = mob('sheep', 15.5, 15.5);
  startFlee(e, 13.5, 15.5, 4);
  think(e, T, { world: w, rand: fixed(0.5), dt: 0.05, players: [], los: () => true });
  assert.equal(e.state, 'flee');
  assert.equal(e.moveSpeed, T.flee);
  assert.ok(e.moveX > 0.5, 'away from x = 13.5');
});

test('animals wander, graze and idle', () => {
  const w = flatWorld(), T = TYPES.sheep, e = mob('sheep', 15.5, 15.5);
  let seed = 12345;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const ctx = { world: w, rand, dt: 0.1, players: [], los: () => true };
  const seen = new Set();
  for (let i = 0; i < 1500; i++) {
    think(e, T, ctx);
    seen.add(e.state);
    e.body.pos.x += (e.moveX || 0) * e.moveSpeed * ctx.dt;      // stand-in for the physics step
    e.body.pos.z += (e.moveZ || 0) * e.moveSpeed * ctx.dt;
  }
  assert.ok(seen.has('wander') && seen.has('graze') && seen.has('idle'), [...seen].join());
});

test('aimArrow lands near the target under gravity', () => {
  const from = { x: 0, y: 1.5, z: 0 }, to = { x: 9, y: 1.1, z: 4 }, g = TYPES.arrow.gravity;
  const v = aimArrow(from, to, 19, g, 0, Math.random);
  const p = { ...from }, vel = { ...v };
  let best = Infinity;
  for (let t = 0; t < 2; t += 0.002) {
    vel.y -= g * 0.002; p.x += vel.x * 0.002; p.y += vel.y * 0.002; p.z += vel.z * 0.002;
    best = Math.min(best, Math.hypot(p.x - to.x, p.y - to.y, p.z - to.z));
  }
  assert.ok(best < 0.1, 'misses by ' + best);
});

test('rayBox hits, misses and respects range', () => {
  const o = { x: 0, y: 1, z: 0 }, d = { x: 1, y: 0, z: 0 };
  assert.ok(Math.abs(rayBox(o, d, 2, 0, -0.5, 3, 2, 0.5, 10) - 2) < 1e-9);
  assert.equal(rayBox(o, d, 2, 1.5, -0.5, 3, 2, 0.5, 10), -1);
  assert.equal(rayBox(o, d, 12, 0, -0.5, 13, 2, 0.5, 10), -1);
  assert.equal(rayBox(o, d, -0.5, 0, -0.5, 0.5, 2, 0.5, 10), 0, 'starting inside');
});

// ------------------------------------------------------------------ the real manager
// A game shaped like the one main.js builds, around the real manager, spawner and authority. The view is a
// stand-in (the real one needs WebGL); everything a test wants to look at is written down on the stage.
const DT = 1 / 60;
function stage({ at = [16.5, 16.5], held = 'wood_sword', size = 32 } = {}) {
  const world = flatWorld(size);
  world.spawn = { x: 16.5, y: GROUND + 1, z: 16.5, yaw: 0 };
  const bus = new Events(), P = CONFIG.player;
  const me = {
    id: 'p', name: 'You', body: makeBody({ halfWidth: P.halfWidth, height: P.height }), yaw: 0, pitch: 0,
    health: P.maxHealth, maxHealth: P.maxHealth, dead: false, lastHurt: -99, lastAttack: -9,
    unlocked: new Set([held]), inventory: { slots: [held], selected: 0 },
  };
  me.body.pos.x = at[0]; me.body.pos.y = GROUND + 1; me.body.pos.z = at[1]; me.body.onGround = true;
  const st = { world, bus, me, events: [], erased: [], puffs: [], edits: 0, night: true, clock: 0 };
  for (const k of ['entity:hurt', 'entity:died', 'entity:burst', 'player:damaged']) bus.on(k, e => st.events.push([k, e]));
  world.addListener(() => { st.edits++; });
  const game = st.game = {
    world, bus, items, config: { ...CONFIG, mobs: { ...CONFIG.mobs, hostileCap: 0, passiveCap: 0 } },
    clock: () => st.clock, players: new Map([[me.id, me]]), localPlayer: me,
    time: { day: 2, isNight: () => st.night, nightAmount: () => (st.night ? 1 : 0), sunDirection: o => o },
    light: { getSky: () => 15, getBlock: () => 0 },
    renderer: { memory: { erase: (x, z, r) => st.erased.push({ x, z, r }) } },
    audio: { play() {} },
    memories: { collect() {} },
  };
  game.authority = createAuthority(game);
  const view = {
    attach(e) { e.look = { light: [1, 1, 1], ground: e.body.pos.y }; },
    particles: { puff(x, y, z, colours) { st.puffs.push(colours); }, tufts() {}, dust() {} },
    sync() {},
  };
  const E = st.E = game.entities = createEntities(game, { view });
  for (const e of [...E.list]) E.remove(e.id);                 // the meadow sheep the spawner lays down at boot
  st.put = (type, x, z, o) => E.spawn(type, x, GROUND + 1, z, { yaw: 0, ...o });
  // Run the manager for `seconds`; each(i) runs before every step and may return true to stop.
  st.run = (seconds, each) => {
    for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
      if (each && each(i) === true) return (i * DT);
      st.clock += DT;
      E.update(DT);
    }
    return seconds;
  };
  st.of = name => st.events.filter(([k]) => k === name).map(([, e]) => e);
  return st;
}

test('manager: a monster beaten by a player names them; one the dawn takes names no one', () => {
  const st = stage(), z = st.put('zombie', 18.5, 16.5), far = st.put('zombie', 28.5, 28.5);
  st.run(0.1);
  assert.equal(z.state, 'chase');
  let hits = 0;
  st.run(6, () => { if (z.dying || z.gone) return true; if (st.game.authority.attackEntity('p', z.id)) hits++; });
  assert.equal(hits, Math.ceil(TYPES.zombie.hp / items.damageOf('wood_sword')), 'a wooden sword takes four hits on an ordinary zombie');
  assert.deepEqual(st.of('entity:died').map(e => [e.id, e.type, e.by]), [[z.id, 'zombie', 'p']]);
  st.night = false;
  st.run(5);
  assert.equal(st.E.list.length, 0, 'the other one dissolved in the light');
  assert.equal(st.of('entity:died').length, 1, 'and that is not a death anyone caused');
  assert.equal(st.edits, 0);
  assert.ok(far.gone);
});

test('manager: a spider crouches for half a second, leaps the whole way and hits you as it lands', () => {
  const st = stage(), T = TYPES.spider, sp = st.put('spider', 21.5, 16.5);       // five blocks from the player
  assert.equal(sp.leap, 0);
  assert.equal(sp.health, 10);
  assert.deepEqual([sp.body.hw, sp.body.h], [0.45, 0.6]);
  st.run(0.05);
  assert.equal(sp.state, 'crouch');
  const from = sp.body.pos.x, rise = [];
  let still = from;
  const crouched = st.run(2, () => { if (sp.state !== 'crouch') return true; rise.push(sp.leap); still = sp.body.pos.x; });
  assert.ok(Math.abs(crouched - T.crouch) < 0.04, 'crouched for ' + crouched);
  assert.ok(Math.abs(still - from) < 0.06, 'and stopped to do it: drifted ' + (still - from));
  assert.ok(rise.every((v, i) => i === 0 || v >= rise[i - 1]) && rise[rise.length - 1] > 0.9, 'leap rose toward 1');
  assert.equal(sp.state, 'leap');
  assert.equal(sp.leap, 1);
  let top = 0;
  const flown = st.run(2, () => { top = Math.max(top, sp.body.pos.y - (GROUND + 1)); return sp.state !== 'leap'; });
  assert.ok(flown > 0.3 && flown < 0.9, 'a flight of ' + flown);
  assert.ok(top > 0.4 && top < 2, 'in an arc ' + top + ' high');
  const d = Math.hypot(sp.body.pos.x - st.me.body.pos.x, sp.body.pos.z - st.me.body.pos.z);
  assert.ok(d < 0.6, 'it came down on the player, ' + d + ' away');
  const hurt = st.of('player:damaged');
  assert.deepEqual(hurt.map(h => [h.id, h.amount, h.source.type]), [['p', T.hit, 'spider']]);
  assert.equal(st.me.health, 18);
  assert.ok(hurt[0].source.dir.x < -0.9, 'shoved the way it was flying');
  assert.ok(st.me.body.vel.x < -4, 'and the player is knocked back');
  st.run(0.4);
  assert.equal(sp.leap, 0, 'leap is back at 0 soon after landing');
  assert.equal(st.of('player:damaged').length, 1, 'one leap, one hit');
});

test('manager: step aside while it is in the air and the spider lands on nothing', () => {
  const st = stage(), sp = st.put('spider', 21.5, 16.5);
  st.run(3, () => sp.state === 'leap');
  st.me.body.pos.z += 3;
  st.run(3, () => sp.state !== 'leap');
  assert.ok(Math.hypot(sp.body.pos.x - 16.5, sp.body.pos.z - 16.5) < 0.6, 'it landed where the player had been');
  assert.equal(st.of('player:damaged').length, 0);
  assert.equal(st.me.health, 20);
});

test('manager: a spider walks up a one-block step like the others', () => {
  const st = stage({ at: [6.5, 16.5] });
  for (let z = 0; z < 32; z++) for (let x = 0; x <= 14; x++) st.world.setRaw(x, GROUND + 1, z, BLOCK.grass.id);     // a terrace one block up
  st.world.recomputeTops();
  st.me.body.pos.y = GROUND + 2;
  const sp = st.put('spider', 20.5, 16.5);
  let climbedAt = null;
  st.run(6, () => {
    if (sp.body.onGround && sp.body.pos.y >= GROUND + 2 && sp.state === 'chase') climbedAt = sp.body.pos.x - st.me.body.pos.x;
    return climbedAt !== null;
  });
  assert.ok(climbedAt !== null && climbedAt > TYPES.spider.leapFrom[1], 'on the terrace while still out of leaping range: ' + climbedAt);
});

test('manager: a blot that bursts hurts by distance, throws you back, blots the colour out and names no one', () => {
  const st = stage(), T = TYPES.blot, b = st.put('blot', 18.5, 16.5);          // two blocks from the player
  assert.equal(b.swell, 0);
  assert.equal(b.health, 8);
  assert.deepEqual([b.body.hw, b.body.h], [0.35, 0.9]);
  const before = st.world.data.slice();
  const rise = [];
  const took = st.run(4, () => { rise.push(b.swell); return st.of('entity:burst').length > 0; });
  assert.ok(Math.abs(took - T.swellFor) < 0.06, 'it swelled for ' + took + ' s');
  assert.ok(rise.every((v, i) => i === 0 || v >= rise[i - 1]) && rise[rise.length - 1] > 0.95);
  assert.ok(Math.abs(b.body.pos.x - 18.5) < 0.05, 'without taking a step');
  assert.deepEqual(st.events.map(([k]) => k), ['entity:burst', 'player:damaged', 'entity:died'], 'the splash, the blow, then it is gone');
  assert.deepEqual(st.of('entity:burst')[0], { x: b.body.pos.x, y: GROUND + 1 + 0.45, z: 16.5 }, 'at the middle of its body');
  const hurt = st.of('player:damaged')[0];
  assert.deepEqual([hurt.id, hurt.amount, hurt.source.type], ['p', 3, 'blot'], 'half the blow at half the reach');
  assert.equal(st.me.health, 17);
  assert.ok(st.me.body.vel.x < -8 && st.me.body.vel.y >= 4, 'thrown back and up: ' + st.me.body.vel.x);
  const died = st.of('entity:died')[0];
  assert.deepEqual([died.id, died.type, died.by], [b.id, 'blot', null], 'nobody beat it');
  assert.deepEqual(st.erased, [{ x: b.body.pos.x, z: 16.5, r: 5 }], 'the colour is blotted out five blocks around');
  assert.equal(st.edits, 0, 'no block was set');
  assert.deepEqual(st.world.data, before, 'and the world is exactly as it was');
  st.run(0.5);
  assert.equal(st.E.list.length, 0, 'the blot is gone');
  assert.equal(st.of('entity:burst').length, 1);
});

test('manager: a burst far off hurts no one, and a renderer with nothing to erase is no trouble', () => {
  const st = stage(), b = st.put('blot', 18.5, 16.5);
  delete st.game.renderer.memory;
  st.run(1);
  st.me.body.pos.x = 14;                                   // 4.5 blocks: still swelling, but out of reach
  st.run(2, () => st.of('entity:burst').length > 0);
  assert.equal(st.of('entity:burst').length, 1);
  assert.equal(st.of('player:damaged').length, 0);
  assert.equal(st.me.health, 20);
  assert.equal(st.of('entity:died')[0].by, null);
  assert.ok(b.dying || b.gone);
});

test('manager: hit a swelling blot and it is knocked back with its swell at 0; beat it and it just pops', () => {
  const st = stage(), b = st.put('blot', 18.5, 16.5);
  st.me.yaw = -Math.PI / 2;                                // facing +x, at the blot
  st.run(0.8);
  assert.ok(b.swell > 0.45 && b.state === 'swell', 'half swollen: ' + b.swell);
  assert.equal(st.game.authority.attackEntity('p', b.id), true);
  assert.equal(b.swell, 0, 'reset at once');
  assert.equal(b.health, 4);
  st.run(0.25);
  assert.ok(b.body.pos.x > 18.5 + 0.5, 'knocked back to ' + b.body.pos.x);
  assert.ok(b.swell < 0.2, 'and starting again from nothing: ' + b.swell);
  st.run(0.3);
  assert.equal(st.game.authority.attackEntity('p', b.id), true);
  assert.deepEqual(st.of('entity:died').map(e => [e.id, e.by]), [[b.id, 'p']], 'the kill is the player\'s');
  assert.equal(st.of('entity:burst').length, 0, 'no burst');
  assert.equal(st.of('player:damaged').length, 0);
  assert.deepEqual(st.erased, []);
  assert.equal(st.me.health, 20);
});

test('manager: walk away from a swelling blot and it deflates and comes after you', () => {
  const st = stage(), b = st.put('blot', 18.5, 16.5);
  st.run(1);
  assert.ok(b.swell > 0.6);
  st.me.body.pos.x = 11.5;                                 // seven blocks off
  st.run(0.7);
  assert.equal(b.swell, 0);
  assert.equal(b.state, 'chase');
  assert.ok(b.body.pos.x < 18.4, 'creeping after the player');
  assert.equal(st.of('entity:burst').length, 0);
});

test('manager: a spider caught in the air at dawn comes down while it dissolves, at rest', () => {
  const st = stage(), sp = st.put('spider', 22.5, 16.5), b = st.put('blot', 18.5, 16.5);
  st.run(3, () => sp.state === 'leap' && sp.body.pos.y > GROUND + 1.4);
  assert.ok(sp.body.pos.y > GROUND + 1.4 && b.swell > 0, 'mid-leap, with the blot swelling');
  st.night = false;
  st.run(0.02);
  assert.deepEqual([sp.state, sp.leap, b.state, b.swell], ['dissolve', 0, 'dissolve', 0]);
  st.run(1);
  assert.ok(!sp.gone && sp.body.onGround && sp.body.pos.y === GROUND + 1, 'on the ground, not hanging: ' + sp.body.pos.y);
  st.run(4);
  assert.equal(st.E.list.length, 0);
  assert.deepEqual(st.events, [], 'and the dawn hurt no one and burst nothing');
});

test('manager: a client mirroring the host sees the swell rise and the burst splash, and takes no blow of its own', () => {
  const host = stage(), client = stage({ at: [8.5, 8.5] });
  const b = host.put('blot', 18.5, 16.5), sp = host.put('spider', 16.5, 21.5);
  let seenSwell = 0, seenLeap = 0;
  host.run(4, () => {
    client.E.applySnapshot(JSON.parse(JSON.stringify(host.E.snapshot())));
    client.clock += DT;
    client.E.update(DT);
    const cb = client.E.get(b.id), cs = client.E.get(sp.id);
    if (cb) seenSwell = Math.max(seenSwell, cb.swell);
    if (cs) seenLeap = Math.max(seenLeap, cs.leap);
    return host.of('entity:died').length > 0 && !host.E.get(b.id);
  });
  assert.equal(client.E.mirroring, true);
  assert.ok(seenSwell > 0.9, 'the client drew the blot swelling: ' + seenSwell);
  assert.equal(seenLeap, 1, 'and the spider crouching and jumping');
  assert.equal(host.of('entity:burst').length, 1);
  assert.deepEqual(client.events.map(([k]) => k), ['entity:burst'], 'one splash on the client, and nothing else: the host owns the blow');
  assert.ok(Math.abs(client.of('entity:burst')[0].x - host.of('entity:burst')[0].x) < 0.5);
  assert.equal(client.erased.length, 1, 'its own colour is blotted out too');
  assert.equal(client.me.health, 20);
  assert.equal(client.edits, 0);
});

// The horde's own rules are tested on the spawner (tests/entities-spawner.test.js); these are the two things
// only the manager can show: real hits on real monsters, and the dawn.
const KINDS = ['zombie', 'skeleton', 'spider', 'blot'];
const isMonster = e => TYPES[e.type].kind === 'monster';
const FAR = { x: 72.5, z: 72.5 };        // a horde point too far from the player for its monsters to wake

test('manager: with twoHits each of the horde goes down to two hits of the wooden sword, and the kill is yours', () => {
  const st = stage({ size: 96 });
  assert.equal(st.E.horde({ types: KINDS, alive: 8, around: FAR, ring: [6, 12], twoHits: true }), true);
  st.run(4);
  const mine = st.E.list.filter(isMonster);
  assert.deepEqual(KINDS.map(k => mine.filter(e => e.type === k).length), [2, 2, 2, 2]);
  for (const kind of KINDS) {
    const e = mine.find(m => m.type === kind);
    assert.equal(e.health, 2 * items.damageOf('wood_sword'), kind);
    assert.equal(st.game.authority.attackEntity('p', e.id), true);
    assert.ok(!e.dying && e.health > 0, kind + ' is still up after one hit');
    st.run(CONFIG.combat.attackCooldown + 0.05);
    assert.equal(st.game.authority.attackEntity('p', e.id), true);
    assert.ok(e.dying, kind + ' is beaten by the second');
    st.run(CONFIG.combat.attackCooldown + 0.05);
  }
  assert.deepEqual(st.of('entity:died').map(d => [d.type, d.by]), KINDS.map(k => [k, 'p']));
  st.run(3);
  assert.equal(st.E.list.filter(isMonster).length, 8, 'and the horde has filled the gaps');
});

test('manager: a horde keeps its monsters through the day; stop it and the sun takes them', () => {
  const st = stage({ size: 96 });
  st.night = false;
  st.E.horde({ types: KINDS, alive: 6, around: FAR, ring: [6, 12] });
  st.run(4);
  const mine = st.E.list.filter(isMonster);
  assert.equal(mine.length, 6, 'it spawns by day');
  const wild = st.put('zombie', 40.5, 40.5);            // not the horde's: put there by hand
  st.run(6);
  assert.ok(wild.gone, 'an ordinary monster still dissolves in the light');
  assert.ok(mine.every(e => !e.gone && e.state !== 'dissolve'), 'the horde does not');
  assert.equal(st.E.horde(null), false);
  st.run(0.1);
  assert.ok(mine.every(e => e.state === 'dissolve'), 'ordinary again');
  st.run(5);
  assert.equal(st.E.list.length, 0);
  assert.equal(st.of('entity:died').length, 0, 'nobody beat them, so nothing counts on a tally');
});

test('manager: a client leaves the horde to the host', () => {
  const st = stage({ size: 96 });
  st.E.applySnapshot([]);
  assert.equal(st.E.horde({ types: KINDS, alive: 6, around: FAR, ring: [6, 12] }), false);
  st.run(3);
  assert.equal(st.E.list.length, 0);
});

test('manager: a blot that bursts leaves only its ink, on the host and on a client; a beaten one still pops in paper', () => {
  const host = stage(), client = stage({ at: [8.5, 8.5] });
  const b = host.put('blot', 18.5, 16.5);
  host.run(4, () => {
    client.E.applySnapshot(JSON.parse(JSON.stringify(host.E.snapshot())));
    client.clock += DT;
    client.E.update(DT);
    return host.of('entity:died').length > 0 && !host.E.get(b.id);
  });
  assert.equal(host.of('entity:burst').length, 1);
  assert.equal(client.of('entity:burst').length, 1);
  assert.deepEqual(host.puffs, [], 'no paper scraps in the ink splash');
  assert.deepEqual(client.puffs, [], 'nor on the client');
  // beaten by hand: the ordinary puff, in the blot's own colours and paper
  const st = stage(), beaten = st.put('blot', 22.5, 16.5), z = st.put('zombie', 24.5, 16.5);
  const mirror = stage({ at: [8.5, 8.5] });
  const share = () => { mirror.E.applySnapshot(JSON.parse(JSON.stringify(st.E.snapshot()))); mirror.clock += DT; mirror.E.update(DT); };
  st.run(0.1, share);
  for (const e of [beaten, z]) while (!e.dying) st.E.damage(e.id, 4, { by: 'p' });
  st.run(0.1, share);
  assert.equal(st.of('entity:burst').length, 0);
  assert.deepEqual(st.puffs, [[...TYPES.blot.scraps, '#f5ebdb'], [...TYPES.zombie.scraps, '#f5ebdb']]);
  assert.deepEqual(mirror.puffs, st.puffs, 'and the client sees the same two pops');
});

// ------------------------------------------------------------------ the blot and walls (the house is a refuge)
// A wall of stone across the whole stage at x = 18, on the given heights above the ground (1 is feet level).
function wallAt(st, heights, x = 18) {
  for (let z = 0; z < 32; z++) for (const h of heights) st.world.setRaw(x, GROUND + h, z, BLOCK.stone.id);
  st.world.recomputeTops();
}
// Someone else in the game, standing at (x, z).
function join(st, id, x, z) {
  const P = CONFIG.player;
  const pl = {
    id, name: id, body: makeBody({ halfWidth: P.halfWidth, height: P.height }), yaw: 0, pitch: 0,
    health: P.maxHealth, maxHealth: P.maxHealth, dead: false, lastHurt: -99, lastAttack: -9, unlocked: new Set(), inventory: { slots: [null], selected: 0 },
  };
  pl.body.pos.x = x; pl.body.pos.y = GROUND + 1; pl.body.pos.z = z; pl.body.onGround = true;
  st.game.players.set(id, pl);
  return pl;
}

test('manager: a blot outside a wall does not swell at you, and one that sees you through the doorway does', () => {
  const st = stage({ at: [17.3, 16.5] });
  wallAt(st, [1, 2, 3]);
  const b = st.put('blot', 19.4, 16.5);                      // 2.1 blocks away, the wall between
  let most = 0;
  st.run(5, () => { most = Math.max(most, b.swell); });
  assert.equal(most, 0, 'it never starts');
  assert.equal(st.of('entity:burst').length, 0);
  assert.equal(st.me.health, 20);
  // a doorway one block wide and two high, and the blot in front of it
  st.world.setRaw(18, GROUND + 1, 16, 0); st.world.setRaw(18, GROUND + 2, 16, 0);
  b.body.pos.x = 19.4; b.body.pos.z = 16.5;
  const took = st.run(4, () => st.of('entity:burst').length > 0);
  assert.ok(Math.abs(took - TYPES.blot.swellFor) < 0.1, 'through the doorway it swells and goes off: ' + took);
  assert.deepEqual(st.of('player:damaged').map(h => [h.id, h.amount]), [['p', 3]], 'and the blow comes through the doorway');
});

test('manager: step behind a wall and a swelling blot sinks back without going off', () => {
  const st = stage({ at: [17.3, 16.5] });
  const b = st.put('blot', 19.4, 16.5);
  st.run(1);
  assert.ok(b.swell > 0.6 && b.state === 'swell');
  wallAt(st, [1, 2, 3]);                                     // as if the player had stepped inside
  st.run(1);
  assert.equal(b.swell, 0);
  st.run(3);
  assert.equal(st.of('entity:burst').length, 0);
  assert.equal(st.me.health, 20);
});

test('manager: a burst reaches only along a clear line: not through a wall, but under a gate and over the lip of a pit', () => {
  // the blot goes off at the player to its east; someone else stands 2.1 blocks to its west
  const scene = heights => {
    const st = stage({ at: [21.4, 16.5] }), q = join(st, 'q', 17.3, 16.5);
    if (heights) wallAt(st, heights);
    st.put('blot', 19.4, 16.5);
    st.run(4, () => st.of('entity:burst').length > 0);
    return { st, q, hurt: st.of('player:damaged').map(h => [h.id, h.amount]) };
  };
  const open = scene(null);
  assert.deepEqual(open.hurt, [['p', 3], ['q', 3]], 'in the open it reaches both');
  assert.ok(open.q.body.vel.x < -5, 'and throws the second one west');
  const walled = scene([1, 2, 3]);
  assert.deepEqual(walled.hurt, [['p', 3]], 'a wall keeps the blow out');
  assert.deepEqual([walled.q.health, walled.q.body.vel.x, walled.q.body.vel.y], [20, 0, 0], 'and the shove');
  assert.equal(walled.st.of('entity:burst').length, 1, 'the burst itself still happens');
  assert.equal(walled.st.erased.length, 1, 'and still blots the colour out');
  assert.equal(walled.st.of('entity:died')[0].by, null);
  const gate = scene([2, 3]);                                // open at feet level only: the eyes are hidden, the feet are not
  assert.deepEqual(gate.hurt, [['p', 3], ['q', 3]], 'a clear line to the feet is enough');
  // alone in a pit one block deep: the feet are hidden behind its lip, the eyes are not
  const st = stage({ at: [17.5, 16.5] });
  st.world.setRaw(17, GROUND, 16, 0);
  st.me.body.pos.y = GROUND;
  st.put('blot', 19.4, 16.5);
  st.run(4, () => st.of('entity:burst').length > 0);
  assert.deepEqual(st.of('player:damaged').map(h => [h.id, h.amount]), [['p', 3]], 'a clear line to the eyes is enough');
});

// ------------------------------------------------------------------ the world's boxes (the desk left in the meadow)
// A solid thing that is not a block, as tall and as wide as a wall: bodies stop at it, so lines must too.
const SCREEN = { x0: 18, y0: GROUND + 1, z0: 0, x1: 19, y1: GROUND + 4, z1: 32 };

test('manager: a spider does not leap at you through the desk, and an archer does not shoot through it', () => {
  const st = stage();
  st.world.boxes.push(SCREEN);
  const sp = st.put('spider', 21.5, 16.5), sk = st.put('skeleton', 25.5, 16.5);
  const states = new Set();
  st.run(5, () => { states.add(sp.state); });
  assert.ok(!states.has('crouch') && !states.has('leap'), 'no clear line, no leap: ' + [...states].join());
  assert.ok(!st.E.list.some(e => e.type === 'arrow'), 'and no arrow loosed');
  assert.equal(st.me.health, 20);
  st.world.boxes.length = 0;
  st.run(5, () => st.of('player:damaged').length >= 2);
  const by = new Set(st.of('player:damaged').map(h => h.source.type));
  assert.ok(by.has('spider') || by.has('arrow'), 'with it gone they have a line: ' + [...by].join());
  assert.ok(st.me.health < 20);
  assert.ok(sk.cool > 0);
});

test('manager: an arrow stops at the desk, and a burst behind it does not reach you', () => {
  const fly = () => {
    const st = stage();
    st.E.spawn('arrow', 22.5, GROUND + 2.2, 16.5, { vel: { x: -19, y: 1.5, z: 0 } });
    return st;
  };
  const open = fly();
  open.run(1);
  assert.deepEqual(open.of('player:damaged').map(h => [h.amount, h.source.type]), [[TYPES.arrow.damage, 'arrow']], 'in the open the arrow finds the player');
  const shut = fly();
  shut.world.boxes.push(SCREEN);
  let last = 99;
  shut.run(1, () => { const a = shut.E.list.find(e => e.type === 'arrow'); if (a) last = a.body.pos.x; });
  assert.equal(shut.of('player:damaged').length, 0, 'behind the desk it does not');
  assert.ok(!shut.E.list.some(e => e.type === 'arrow') && last >= 19, 'the arrow ended at the desk: ' + last);
  // a blot goes off at the player east of it; the one west of it stands behind the desk
  const st = stage({ at: [21.4, 16.5] }), q = join(st, 'q', 17.3, 16.5);
  st.world.boxes.push(SCREEN);
  st.put('blot', 19.4, 16.5);
  st.run(4, () => st.of('entity:burst').length > 0);
  assert.deepEqual(st.of('player:damaged').map(h => [h.id, h.amount]), [['p', 3]]);
  assert.equal(q.health, 20);
});
