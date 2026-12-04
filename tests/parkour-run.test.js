// One climb (src/parkour/run.js): the clock, checkpoints, falls, the trophy and the best time, on the real
// course from gen-parkour.js. Pure node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { generate } from '../src/world/gen.js';
import { configFor, parseLaunch } from '../src/config.js';
import { createRun, formatTime, touches, rayBox, on } from '../src/parkour/run.js';

const CFG = configFor(parseLaunch('?mode=parkour'));
const W = new World(CFG.world, CFG.parkour.seed);
const C = generate(W, CFG.parkour.seed, { mode: 'parkour' }).course;
const CP = C.checkpoints;

const body = (x, y, z, more = {}) => ({ pos: { x, y, z }, hw: 0.3, h: 1.8, onGround: true, inWater: false, ...more });
const at = (cp, more) => body(cp.x, cp.y, cp.z, more);
const memoryStore = (best = null) => { const s = { best, saved: [] }; return Object.assign(s, { load: () => s.best, save(v) { s.best = v; s.saved.push(v); } }); };
const types = ev => ev.map(e => e.type);

test('formatTime: minutes, seconds, tenths, never rounded up', () => {
  assert.equal(formatTime(0), '0:00.0');
  assert.equal(formatTime(102.34), '1:42.3');
  assert.equal(formatTime(59.99), '0:59.9');
  assert.equal(formatTime(600), '10:00.0');
  assert.equal(formatTime(-3), '0:00.0');
  assert.equal(formatTime(NaN), '0:00.0');
});

test('the clock waits on the start pad, starts when you step off, and runs only while playing', () => {
  const run = createRun(C, CFG.parkour, memoryStore());
  assert.equal(run.state, 'ready');
  assert.deepEqual(run.step(1, at(CP[0])), []);
  assert.equal(run.time, 0, 'standing on the pad: no time');
  const off = body(CP[0].x, CP[0].y, CP[0].pad.z0 - 0.5, { onGround: false });
  assert.deepEqual(types(run.step(0.1, off)), ['start']);
  assert.equal(run.state, 'running');
  assert.ok(Math.abs(run.time - 0.1) < 1e-9);
  run.step(0.5, off, { playing: false });
  assert.ok(Math.abs(run.time - 0.1) < 1e-9, 'paused: the clock stops');
  run.step(0.25, off);
  assert.ok(Math.abs(run.time - 0.35) < 1e-9);
});

test('checkpoints: each counts once, in order, and only standing on its pad', () => {
  const run = createRun(C, CFG.parkour, memoryStore());
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1, { onGround: false }));
  assert.deepEqual(run.step(0.1, at(CP[2], { onGround: false })).filter(e => e.type === 'checkpoint'), [], 'in the air above the pad: not yet');
  assert.deepEqual(run.step(0.1, at(CP[1])).filter(e => e.type === 'checkpoint'), [{ type: 'checkpoint', n: 2, of: 7 }]);
  assert.deepEqual(run.step(0.1, at(CP[1])).filter(e => e.type === 'checkpoint'), [], 'only once');
  assert.deepEqual(run.step(0.1, at(CP[4])).filter(e => e.type === 'checkpoint'), [{ type: 'checkpoint', n: 5, of: 7 }]);
  assert.deepEqual(run.step(0.1, at(CP[2])).filter(e => e.type === 'checkpoint'), [], 'an earlier pad does not take you back');
  assert.equal(run.checkpoint, 5);
  assert.equal(run.current, CP[4]);
});

test('falls: well below the checkpoint, or down on the island or in the sea past section 1; never while flying', () => {
  const run = createRun(C, CFG.parkour, memoryStore());
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  // section 1 is on the ground: walking about on the grass or in the pond is no fall
  assert.deepEqual(run.step(0.1, body(CP[0].x + 6, C.ground, CP[0].z)), []);
  assert.deepEqual(run.step(0.1, body(CP[0].x, C.ground - 1, CP[0].z - 7, { inWater: true, onGround: true })), []);
  run.step(0.1, at(CP[4]));
  assert.equal(run.checkpoint, 5);
  assert.deepEqual(run.step(0.1, body(CP[4].x, CP[4].y - 3, CP[4].z, { onGround: false })), [], '3 below: still climbing');
  assert.deepEqual(run.step(0.1, body(CP[4].x, CP[4].y - 4.5, CP[4].z, { onGround: false })), [{ type: 'fall', n: 5 }]);
  assert.equal(run.falling, true);
  assert.deepEqual(run.step(0.1, body(CP[4].x, CP[4].y - 9, CP[4].z, { onGround: false })), [], 'one fall at a time');
  const t = run.time;
  run.respawned();
  assert.ok(run.time > t - 1e-9, 'the clock ran on through the fall');
  // checkpoint 2: down on the grass is a fall even though it is only 4 below
  const r2 = createRun(C, CFG.parkour, memoryStore());
  r2.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  r2.step(0.1, at(CP[1]));
  assert.deepEqual(types(r2.step(0.1, body(CP[1].x + 3, C.ground, CP[1].z + 3))), ['fall']);
  r2.respawned();
  assert.deepEqual(types(r2.step(0.1, body(CP[1].x, C.sea + 0.3, CP[1].z + 60, { inWater: true, onGround: false }))), ['fall'], 'the sea');
  r2.respawned();
  assert.deepEqual(r2.step(0.1, body(CP[1].x, 5, CP[1].z, { onGround: false }), { flying: true }), [], 'never while flying');
});

test('the trophy: touching it stops the clock, keeps a new best, and nothing more happens until restart', () => {
  const store = memoryStore(90);
  const run = createRun(C, CFG.parkour, store);
  assert.equal(run.best, 90);
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  run.step(80, at(CP[6]));
  const t = C.trophy, beside = body(t.x0 - 0.3 - 0.1, C.summit.y, t.z);
  assert.ok(touches(t, beside.pos), 'right up against it');
  assert.ok(!touches(t, { x: t.x0 - 1, y: C.summit.y, z: t.z }), 'a step away: no');
  const ev = run.step(0.1, beside);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'finish');
  assert.equal(ev[0].newBest, true);
  assert.ok(Math.abs(ev[0].time - 80.2) < 1e-9);
  assert.equal(store.best, ev[0].time, 'kept');
  assert.equal(run.state, 'done');
  assert.deepEqual(run.step(5, beside), [], 'done: the clock stays stopped');
  assert.ok(Math.abs(run.time - 80.2) < 1e-9);
  assert.equal(run.finish(), null, 'a click on it again does nothing');
  // a slower climb does not replace the best
  run.restart();
  assert.deepEqual([run.state, run.time, run.checkpoint], ['ready', 0, 1]);
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  run.step(200, at(CP[6]));
  const slow = run.step(0.1, beside)[0];
  assert.equal(slow.newBest, false);
  assert.equal(slow.best, ev[0].time);
  assert.deepEqual(store.saved, [ev[0].time]);
});

test('a helped climb: the finish says so (it stays off the leaderboard), and a restart forgets it', () => {
  const run = createRun(C, CFG.parkour, memoryStore(null));
  assert.equal(run.assisted, false);
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  run.assisted = true;                       // parkour.js teleport(n)
  run.time = 70;
  assert.equal(run.finish().assisted, true);
  run.restart();
  assert.equal(run.assisted, false);
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  run.time = 71;
  assert.equal(run.finish().assisted, false);
});

test('R: back to the last checkpoint only while climbing, once at a time, with the clock running on', () => {
  const run = createRun(C, CFG.parkour, memoryStore(null));
  assert.equal(run.back(), null, 'not climbing yet: nothing to go back to');
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  run.step(1, at(CP[2]));
  assert.equal(run.checkpoint, 3);
  const t = run.time;
  assert.deepEqual(run.back(), { type: 'back', n: 3 });
  assert.equal(run.back(), null, 'already on the way back');
  assert.deepEqual(run.step(0.5, body(0, 0, 0)), [], 'no fall and no checkpoint while the wipe runs');
  assert.ok(run.time > t, 'the clock runs on');
  run.respawned();
  assert.equal(run.checkpoint, 3);
  assert.equal(run.state, 'running');
  run.finish();
  assert.equal(run.back(), null, 'at the top: nothing to go back to');
});

test('R on your checkpoint goes to the one before, and on and on back; on the start pad it resets the clock', () => {
  const run = createRun(C, CFG.parkour, memoryStore(null));
  const standing = cp => ({ ...at(cp), onGround: true });
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  run.step(1, standing(CP[3]));
  assert.equal(run.checkpoint, 4);
  assert.deepEqual(run.back(standing(CP[3])), { type: 'back', n: 3 }, 'on pad 4: back to 3');
  assert.equal(run.checkpoint, 3);
  run.respawned();
  assert.deepEqual(run.back(standing(CP[2])), { type: 'back', n: 2 }, 'on pad 3: back to 2');
  run.respawned();
  assert.deepEqual(run.back(standing(CP[1])), { type: 'back', n: 1 });
  run.respawned();
  const t = run.time;
  assert.ok(t > 0 && run.state === 'running', 'the clock ran on all the way back');
  assert.deepEqual(run.back(standing(CP[0])), { type: 'reset' }, 'on the start pad: start again');
  assert.equal(run.checkpoint, 1);
  assert.equal(run.falling, false, 'a reset is the caller\'s restart, not a wipe');
  // off the pad (in the air over it, or beside it): back to the checkpoint itself
  run.step(1, standing(CP[2]));
  const air = { ...at(CP[2]), onGround: false };
  assert.deepEqual(run.back(air), { type: 'back', n: 3 }, 'jumping over the pad is not standing on it');
});

test('a broken store never stops a climb', () => {
  const run = createRun(C, CFG.parkour, { load() { throw new Error('no storage'); }, save() { throw new Error('no storage'); } });
  assert.equal(run.best, null);
  run.step(0.1, body(CP[0].x, CP[0].y, CP[0].pad.z0 - 1));
  run.time = 70;
  const ev = run.finish();
  assert.equal(ev.newBest, true);
  assert.equal(run.best, 70);
});

test('rayBox: a look at the trophy from the summit hits it; a look away does not', () => {
  const t = C.trophy, eye = { x: t.x - 3, y: C.summit.y + 1.62, z: t.z };
  const d = { x: 1, y: 0, z: 0 };
  const hit = rayBox(t, eye, d);
  assert.ok(hit > 1.4 && hit < 1.6, 'hits at ' + hit);
  assert.equal(rayBox(t, eye, { x: -1, y: 0, z: 0 }), -1);
  assert.equal(rayBox(t, eye, { x: 0, y: 1, z: 0 }), -1);
  assert.ok(on(CP[0].pad, { x: CP[0].x, y: CP[0].y, z: CP[0].z }));
});
