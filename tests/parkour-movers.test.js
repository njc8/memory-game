// The parkour course's moving parts (src/parkour/movers.js) and what the climbing bot does with them
// (tests/parkour-sim.mjs), on a small course built by hand on a flat world: a ride between two stones, a
// piston that shoves you off a walkway, a car on a big wheel, a post too thin to be a block, and a jump that
// has to curve round a wall.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { configFor, parseLaunch } from '../src/config.js';
import { BLOCK } from '../src/world/blocks.js';
import { makeBody } from '../src/player/physics.js';
import { periodOf, along, offsetAt, boxAt, localTime, createMoverSet, standsOnBox } from '../src/parkour/movers.js';
import { simGame, tick, climb, segment, jumpWindow, standsOn, rect, inWindow } from './parkour-sim.mjs';

const CFG = configFor(parseLaunch('?mode=parkour'));
const S = BLOCK.stone.id;
function flatWorld() {
  const w = new World(CFG.world, 1);
  w.data.fill(0);
  return w;
}
// a block stone: cells x0..x1, z0..z1 with their top layer at top - 1
function block(w, x0, z0, x1, z1, top, extra = {}) {
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) w.setRaw(x, top - 1, z, S);
  return { x0, z0, x1, z1, top, move: 'jump', section: 1, ...extra };
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('paths: a line rests, eases over and back; a piston punches straight; a circle keeps its car upright', () => {
  const line = { id: 'l', box: { x0: 0, y0: 0, z0: 0, x1: 2, y1: 1, z1: 2 }, path: { kind: 'line', to: { x: 6, y: 0, z: 0 }, hold: 1, travel: 2 } };
  assert.equal(periodOf(line), 6);
  assert.equal(along(line, 0.5), 0);
  assert.equal(along(line, 2), 0.5, 'half way in the middle of the travel');
  assert.equal(along(line, 3.5), 1);
  assert.equal(along(line, 5), 0.5);
  assert.deepEqual(offsetAt(line, 3.2), { x: 6, y: 0, z: 0 });
  const piston = { id: 'p', box: line.box, path: { kind: 'piston', to: { x: 0, y: 0, z: -2 }, rest: 1, out: 0.5, travel: 0.25 } };
  assert.equal(periodOf(piston), 2);
  assert.equal(along(piston, 1.125), 0.5, 'straight, not eased');
  assert.equal(along(piston, 1.5), 1);
  assert.equal(along(piston, 2 - 0.125), 0.5);
  const wheel = { id: 'c', box: line.box, path: { kind: 'circle', r: 5, axis: 'z' }, period: 20 };
  assert.ok(near(offsetAt(wheel, 0).y, 0) && near(offsetAt(wheel, 10).y, 10) && near(offsetAt(wheel, 5).x, 5), 'bottom, top, and toward +x first');
  assert.ok(near(boxAt(wheel, 10).y1 - boxAt(wheel, 10).y0, 1), 'upright: the same box, moved');
  const carousel = { ...wheel, path: { kind: 'circle', r: 5, axis: 'y' } };
  assert.ok(near(offsetAt(carousel, 10).z, 10) && near(offsetAt(carousel, 10).y, 0) && near(offsetAt(carousel, 5).x, 5), 'flat: round to the south and back');
  const deco = createMoverSet([{ ...line, id: 'a' }, { ...line, id: 'b', solid: false }]);
  assert.deepEqual(deco.solids.map(q => q.id), ['a'], 'only solid parts go to the physics');
  assert.equal(localTime({ ...line, phase: 1 }, 5.5), 0.5, 'phase and wrap');
  assert.ok(inWindow(5.9, { from: 5.5, to: 0.5 }, 6) && inWindow(0.2, { from: 5.5, to: 0.5 }, 6) && !inWindow(3, { from: 5.5, to: 0.5 }, 6), 'a window past the end of the period');
});

test('a rider moves with its platform; a box moving into a body pushes it out; a wall stops a rider being carried through it', () => {
  const w = flatWorld();
  const set = createMoverSet([
    { id: 'ride', box: { x0: 10, y0: 30, z0: 10, x1: 12, y1: 31, z1: 12 }, path: { kind: 'line', to: { x: 6, y: 2, z: 0 }, hold: 0.5, travel: 2 } },
    { id: 'push', box: { x0: 20, y0: 30, z0: 10, x1: 21, y1: 32, z1: 11 }, path: { kind: 'piston', to: { x: 2, y: 0, z: 0 }, rest: 0.5, out: 1, travel: 0.2 } },
  ], { world: w });
  w.boxes = set.boxes;
  const rider = makeBody(); rider.pos = { x: 11, y: 31, z: 11 };
  const stander = makeBody(); stander.pos = { x: 21.5, y: 30, z: 10.5 };
  for (let t = 0; t < 2.5; t += 1 / 60) set.step(1 / 60, [rider, stander]);
  assert.ok(standsOnBox(set.boxOf('ride'), rider.pos), 'still on top: ' + JSON.stringify(rider.pos));
  assert.ok(near(rider.pos.x, 17, 1e-6) && near(rider.pos.y, 33, 1e-6), 'carried 6 across and 2 up');
  assert.ok(stander.pos.x >= set.boxOf('push').x1 + rider.hw - 1e-6, 'pushed out ahead of the piston head');
  // a wall in the way: the rider stays, and the platform slides from under it
  const w2 = flatWorld();
  for (let y = 31; y < 34; y++) w2.setRaw(14, y, 11, S);
  const set2 = createMoverSet([{ id: 'r', box: { x0: 10, y0: 30, z0: 10, x1: 12, y1: 31, z1: 12 }, path: { kind: 'line', to: { x: 6, y: 0, z: 0 }, hold: 0.2, travel: 1 } }], { world: w2 });
  const r2 = makeBody(); r2.pos = { x: 11.5, y: 31, z: 11 };
  for (let t = 0; t < 1.2; t += 1 / 60) set2.step(1 / 60, [r2]);
  assert.ok(r2.pos.x <= 14 - r2.hw + 1e-6, 'never inside the wall: ' + r2.pos.x);
});

test('the bot rides a platform: waits for it, steps on, rides across, steps off, from any clock', () => {
  const w = flatWorld();
  const A = block(w, 10, 10, 11, 11, 31, { move: 'start' });
  // the platform: 2 x 2, rests next to A (x 13..14), rides 6 east to next to B
  const mover = { id: 'raft', box: { x0: 13, y0: 30, z0: 10, x1: 15, y1: 31, z1: 12 }, path: { kind: 'line', to: { x: 6, y: 0, z: 0 }, hold: 1.5, travel: 3 }, look: { block: S } };
  A.wait = { mover: 'raft', from: 0, to: 1.0 };
  const R = { x0: 13, z0: 10, x1: 14, z1: 11, top: 31, move: 'jump', section: 1, mover: 'raft', wait: { mover: 'raft', from: 4.5, to: 5.5 } };
  const B = block(w, 22, 10, 23, 11, 31);
  const path = [A, R, B], movers = [mover];
  for (const clock of [0, 1.1, 2.9, 4.4, 6.3, 8.0]) {
    for (const dt of [1 / 60, 1 / 30]) {
      const r = climb(w, path, { dt, movers, clock });
      assert.ok(r.ok, 'stuck at ' + r.failedAt + ' from clock ' + clock + ' at ' + Math.round(1 / dt) + ' fps');
    }
  }
  // without waiting, stepping off mid-ride falls short
  const g = simGame(w, { movers, clock: 4.5 });
  assert.ok(g.movers.boxOf('raft').x0 > 18, 'the raft has arrived at its far end by its time 4.5');
  const early = segment(w, path, 1, { movers, clock: 2.2 });
  assert.equal(early.ok, false, 'jumping off half way across: in the water');
});

test('a piston shoves a body off a walkway; crossing between its punches gets you over', () => {
  const w = flatWorld();
  const A = block(w, 10, 10, 10, 10, 31, { move: 'start' });
  const walk = block(w, 11, 10, 15, 10, 31, { move: 'walk' });
  const B = block(w, 16, 10, 17, 11, 31, { move: 'walk' });
  // the pusher: a head in the wall at z 9 that punches 1 south across the middle of the walkway, every 2.4 s
  for (let y = 31; y < 34; y++) for (let x = 12; x <= 14; x++) w.setRaw(x, y, 8, S);
  const head = { id: 'jack', box: { x0: 12, y0: 31, z0: 9, x1: 15, y1: 33, z1: 10 }, path: { kind: 'piston', to: { x: 0, y: 0, z: 1 }, rest: 1.6, out: 0.5, travel: 0.15 }, look: { block: S } };
  const movers = [head];
  // stand in its way when it punches: off the walkway
  const g = simGame(w, { movers, clock: 1.0 });
  const b = g.localPlayer.body;
  b.pos.x = 13.5; b.pos.y = 31; b.pos.z = 10.5; b.onGround = true;
  for (let f = 0; f < 120; f++) tick(g, 1 / 60);
  assert.ok(b.pos.y < 30, 'shoved off: ' + JSON.stringify(b.pos));
  // start right after it pulls back: over in time
  A.wait = { mover: 'jack', from: 2.4 - 0.15 + 0.05, to: 2.4 - 0.15 + 0.05 + 0.6 };
  const path = [A, walk, B];
  const r = climb(w, path, { movers, clock: 0 });
  assert.ok(r.ok, 'crossed: stuck at ' + r.failedAt);
});

test('a big wheel: a passenger rides a whole turn on an upright car', () => {
  const w = flatWorld();
  const car = { id: 'car', box: { x0: 30, y0: 30, z0: 10, x1: 32, y1: 30.5, z1: 12 }, path: { kind: 'circle', r: 6, axis: 'z' }, period: 16, look: { block: S } };
  const g = simGame(w, { movers: [car], clock: 0 });
  const b = g.localPlayer.body;
  b.pos.x = 31; b.pos.y = 30.5; b.pos.z = 11; b.onGround = true;
  let top = 0, off = 0;
  for (let f = 0; f < 16 * 60; f++) {
    tick(g, 1 / 60);
    top = Math.max(top, b.pos.y);
    if (!standsOnBox(g.movers.boxOf('car'), b.pos)) off++;
  }
  assert.ok(top > 42, 'up to the top: ' + top);
  assert.ok(off < 3, 'on the car all the way round (' + off + ' frames off)');
});

test('a post: a jump onto a top too small to be a block', () => {
  const w = flatWorld();
  const A = block(w, 10, 10, 11, 11, 31);
  const post = { id: 'post', box: { x0: 13.35, y0: 22, z0: 10.85, x1: 13.65, y1: 31, z1: 11.15 }, path: { kind: 'still' }, look: { block: BLOCK.pine_log.id } };
  const P = { x0: 13, z0: 10, x1: 13, z1: 10, top: 31, move: 'jump', section: 1, box: { x0: 13.35, x1: 13.65, z0: 10.85, z1: 11.15 } };
  const r = jumpWindow(w, A, P, { movers: [post] });
  assert.ok(r.seconds > 0.1, 'landable: ' + r.seconds.toFixed(3) + ' s of window');
  const g = simGame(w, { movers: [post] });
  assert.ok(near(rect(P, g.movers).x1 - rect(P, g.movers).x0, 0.3), 'its top is the post\'s, 0.3 across');
  assert.ok(standsOn(P, { x: 13.5, y: 31, z: 11 }, 0.3, g.movers));
});

test('a neo: a sprint jump that curves round the end of a wall, made through a via point and never straight', () => {
  const w = flatWorld();
  const A = block(w, 7, 10, 10, 10, 31);            // a run-up along the row
  const B = block(w, 12, 10, 12, 10, 31);           // the same row, past the wall
  for (let y = 31; y < 35; y++) w.setRaw(11, y, 10, S);
  assert.equal(jumpWindow(w, A, B, { sprint: true }).seconds, 0, 'straight into the wall');
  const neo = { ...B, via: [{ x: 11.5, z: 9.2 }] };
  const curved = jumpWindow(w, A, neo, { sprint: true });
  assert.ok(curved.seconds >= 0.2, 'round it: ' + curved.seconds.toFixed(3) + ' s');
  assert.equal(jumpWindow(w, A, neo, {}).seconds < curved.seconds, true, 'easier with a sprint');
});
