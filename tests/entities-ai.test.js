// Creature decisions (src/entities/ai.js) on a small hand-built world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK, WATER } from '../src/world/blocks.js';
import { makeBody } from '../src/player/physics.js';
import { TYPES } from '../src/entities/types.js';
import { probeGround, steer, yawTo, wrapAngle, turnToward, think, startFlee, aimArrow, rayBox } from '../src/entities/ai.js';

const GROUND = 10;     // grass at y = 10, feet stand at y = 11

function flatWorld() {
  const w = new World({ sx: 32, sy: 24, sz: 32, chunk: 16, sea: 4 }, 1);
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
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
