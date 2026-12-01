// The parkour course (src/world/gen-parkour.js): deterministic, in order, and every move of it makeable with
// the game's real movement (src/player/controller.js over src/player/physics.js, config.player), with a margin.
// tests/parkour-sim.mjs runs the moves: a jump is tried with every press frame of the run-up, from rest at the
// back of the stone, at 60 and at 30 frames a second; the press window that lands and stays is its margin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { generate } from '../src/world/gen.js';
import { configFor, parseLaunch } from '../src/config.js';
import { BLOCK, BLOCKS } from '../src/world/blocks.js';
import { SECTIONS } from '../src/world/gen-parkour.js';
import { jumpWindow, tryWalk, trySwim, standsOn, climb } from './parkour-sim.mjs';

const CFG = configFor(parseLaunch('?mode=parkour'));
const build = (seed = CFG.parkour.seed) => {
  const w = new World(CFG.world, seed);
  const t0 = performance.now();
  const out = generate(w, seed, { mode: 'parkour' });
  return { w, out, ms: performance.now() - t0 };
};
const { w: W, out: OUT, ms: MS } = build();
const C = OUT.course, PATH = C.path;
// Margins: an ordinary jump has at least this much time to press Space in (seconds, at 60 / 30 fps);
// a sprint jump (the toy box) a little less, as it is the section's own challenge.
const JUMP = [0.25, 0.2], SPRINT = [0.2, 0.15];
const name = (i) => `move ${i} (section ${PATH[i].section}, ${PATH[i].move})`;

test('generation: deterministic, quick, and the course does not depend on the seed', () => {
  const again = build();
  assert.deepEqual(again.w.data, W.data, 'same seed, same world');
  assert.deepEqual(again.out.course, C);
  const other = build(12345);
  assert.deepEqual(other.out.course, C, 'another seed: the same course');
  // the best of the three builds: the first runs before the JIT has warmed up, and a busy machine stalls any one
  const ms = Math.min(MS, again.ms, other.ms);
  assert.ok(ms < 500, 'generated in ' + Math.round(ms) + ' ms');
  for (const s of PATH) for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) {
    assert.equal(other.w.get(x, s.top - 1, z), W.get(x, s.top - 1, z), 'the same stone at ' + [x, s.top - 1, z]);
  }
  assert.equal(OUT.info.mode, 'parkour');
  assert.equal(W.sea, C.sea);
});

test('the shape: seven sections, checkpoints 1 to 7 in order at their first stones, about 45 blocks of climb', () => {
  assert.deepEqual(C.sections.map(s => s.n), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(C.sections.map(s => s.key), SECTIONS.map(s => s.key));
  assert.deepEqual(C.checkpoints.map(c => c.n), [1, 2, 3, 4, 5, 6, 7]);
  for (const cp of C.checkpoints) {
    const first = PATH.findIndex(s => s.section === cp.n);
    assert.equal(cp.index, first, 'checkpoint ' + cp.n + ' is the first stone of its section');
    assert.equal(cp.pad, PATH[first]);
    assert.ok(standsOn(cp.pad, cp), 'waking on the pad');
    // facing on: toward the next stone
    const next = PATH[first + 1], tx = (next.x0 + next.x1 + 1) / 2, tz = (next.z0 + next.z1 + 1) / 2;
    const fx = -Math.sin(cp.yaw), fz = -Math.cos(cp.yaw), d = Math.hypot(tx - cp.x, tz - cp.z);
    assert.ok((fx * (tx - cp.x) + fz * (tz - cp.z)) / d > 0.99, 'checkpoint ' + cp.n + ' faces the next stone');
  }
  for (let i = 1; i < C.checkpoints.length; i++) assert.ok(C.checkpoints[i].y > C.checkpoints[i - 1].y, 'each checkpoint is higher');
  const sections = PATH.map(s => s.section);
  assert.deepEqual(sections, [...sections].sort((a, b) => a - b), 'the path runs through the sections in order');
  const climb = C.summit.y - C.checkpoints[0].y;
  assert.ok(climb >= 42 && climb <= 48, 'climb ' + climb);
  assert.ok(C.trophy.y1 + 3 < W.sy, 'room above the trophy');
  assert.deepEqual({ x: OUT.spawn.x, y: OUT.spawn.y, z: OUT.spawn.z, yaw: OUT.spawn.yaw }, { x: C.checkpoints[0].x, y: C.checkpoints[0].y, z: C.checkpoints[0].z, yaw: C.checkpoints[0].yaw });
});

test('every stone is solid where you stand and clear above, and checkpoints have their lantern', () => {
  for (const [i, s] of PATH.entries()) {
    if (s.water) continue;
    for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) {
      assert.ok(BLOCKS[W.get(x, s.top - 1, z)].solid, name(i) + ': solid under ' + [x, z]);
      for (let y = s.top; y < s.top + 2; y++) {
        if (s.summit && Math.abs(x - (C.trophy.x - 0.5)) <= 1 && Math.abs(z - (C.trophy.z - 0.5)) <= 1) continue;
        assert.ok(!BLOCKS[W.get(x, y, z)].solid, name(i) + ': clear above ' + [x, y, z]);
      }
    }
    if (s.cp) assert.equal(W.get(s.post.x, s.top + 2, s.post.z), BLOCK.lantern.id, 'a lantern on the post of ' + name(i));
  }
  // the trophy: gold on a pedestal in the middle of the summit garden
  const t = C.trophy, tx = Math.floor(t.x), tz = Math.floor(t.z);
  for (const [dx, dz] of [[0, 0], [-1, -1], [1, 1], [-1, 1]]) assert.equal(W.get(tx + dx, t.y0, tz + dz), BLOCK.stone_bricks.id, 'the pedestal under the whole cup');
  assert.equal(W.get(tx, t.y0 + 1, tz), BLOCK.gold_block.id);
  assert.equal(W.get(tx + 1, t.y0 + 2, tz), BLOCK.gold_block.id);
  assert.equal(W.get(tx, C.summit.y - 1, tz + 3), BLOCK.grass.id, 'grass round the trophy');
});

test('every jump is makeable with the real movement, with a margin, at 60 and 30 fps', () => {
  const report = [];
  for (let i = 1; i < PATH.length; i++) {
    const a = PATH[i - 1], b = PATH[i];
    if (b.move !== 'jump' && b.move !== 'sprint') continue;
    const sprint = b.move === 'sprint', need = sprint ? SPRINT : JUMP;
    const f60 = jumpWindow(W, a, b, { sprint }).seconds, f30 = jumpWindow(W, a, b, { sprint, dt: 1 / 30 }).seconds;
    report.push(f60);
    assert.ok(f60 >= need[0], name(i) + ': ' + f60.toFixed(3) + ' s to press Space in at 60 fps');
    assert.ok(f30 >= need[1], name(i) + ': ' + f30.toFixed(3) + ' s at 30 fps');
  }
  assert.ok(report.length >= 40, report.length + ' jumps');
});

test('the toy box: its long gaps want a sprint (a walking jump has at most a few frames, or none)', () => {
  const sprints = PATH.map((s, i) => [i, s]).filter(([, s]) => s.move === 'sprint');
  assert.ok(sprints.length >= 4);
  for (const [i, b] of sprints) {
    const walk = jumpWindow(W, PATH[i - 1], b, {}).seconds;
    assert.ok(walk <= 0.1, name(i) + ': walking it leaves ' + walk.toFixed(3) + ' s');
  }
});

test('the steps, the corners of the diagonal beam and the walk into the water tower are walks', () => {
  let n = 0;
  for (let i = 1; i < PATH.length; i++) {
    if (PATH[i].move !== 'walk') continue;
    assert.ok(tryWalk(W, PATH[i - 1], PATH[i]).ok, name(i));
    assert.ok(tryWalk(W, PATH[i - 1], PATH[i], { crouch: true }).ok, name(i) + ' crouching');
    n++;
  }
  assert.ok(n >= 5);
});

test('the water tower: holding Space (and W toward the ledge) swims you up and out onto the next pad', () => {
  const i = PATH.findIndex(s => s.move === 'swim');
  assert.ok(i > 0 && PATH[i - 1].water, 'the swim starts in the tube');
  for (const dt of [1 / 60, 1 / 30]) {
    const r = trySwim(W, PATH[i - 1], PATH[i], { dt });
    assert.ok(r.ok, 'out at ' + JSON.stringify(r.pos));
    assert.ok(r.seconds > 2 && r.seconds < 6, 'up in ' + r.seconds.toFixed(2) + ' s');
  }
  assert.ok(PATH[i].top - PATH[i - 1].top >= 10, 'a real climb');
  const t = C.tube;
  for (let y = t.y0; y <= t.y1; y++) assert.equal(W.get(t.x0, y, t.z0), BLOCK.water.id);
});

test('the trophy is reachable: the summit stone is the last of the path and you can walk from it into the trophy', () => {
  const last = PATH[PATH.length - 1];
  assert.ok(last.summit && last.top === C.summit.y);
  const t = C.trophy, toward = { x0: Math.floor(t.x) - 2, x1: Math.floor(t.x) - 2, z0: Math.floor(t.z), z1: Math.floor(t.z), top: C.summit.y };
  const r = tryWalk(W, last, toward);
  assert.ok(r.ok, "walked to the trophy's side at " + JSON.stringify(r.pos));
});

test('a practised climb: one body up the whole course without a stop or a fall, well under a minute and a half', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    const r = climb(W, PATH, { dt });
    assert.ok(r.ok, 'stuck at ' + name(Math.max(1, r.failedAt)) + ' after ' + r.seconds.toFixed(1) + ' s');
    // the bot is perfect; a person who knows the course is slower, and still under 1:30
    assert.ok(r.seconds > 40 && r.seconds < 70, 'climbed in ' + r.seconds.toFixed(1) + ' s');
  }
});
