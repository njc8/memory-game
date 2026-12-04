// Every parkour level (src/parkour/levels.js, built by src/world/gen-parkour-levels.js) holds to the same bar
// as the first one (tests/parkour-course.test.js has the island's own checks): deterministic, in order, inside
// the world, and every move of it makeable with the game's real movement, with a margin, at 60 and 30 fps.
// tests/parkour-sim.mjs runs the moves (src/player/controller.js over src/player/physics.js, config.player).
//
//   node --test tests/parkour-levels.test.js                      every level
//   LEVEL=peak node --test tests/parkour-levels.test.js           one level
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { generate } from '../src/world/gen.js';
import { configFor, parseLaunch } from '../src/config.js';
import { BLOCK, BLOCKS } from '../src/world/blocks.js';
import { LEVELS, MARGINS } from '../src/parkour/levels.js';
import { PARKOUR_BUILDERS } from '../src/world/gen-parkour-levels.js';
import { jumpWindow, tryWalk, trySwim, standsOn, climb, segment, rect, inWindow, windowWidth } from './parkour-sim.mjs';
import { createMoverSet, periodOf, boxAt, localTime } from '../src/parkour/movers.js';

// Margins: an ordinary jump has at least this much time to press Space in (seconds, at 60 / 30 fps); a sprint
// jump a little less, as sprinting is its own challenge. MARGINS (the island's numbers) unless the level asks
// for sharper timing (levels.js `margins`: the hard level).
const FALL = configFor(parseLaunch('?mode=parkour')).parkour.fall;     // blocks under a checkpoint that count as a fall
const EDGE = 8;                                                           // blocks kept from the world's edges
const WINDOW = 0.5;                       // seconds: the narrowest moment a timed move may be started in
const CLOCKS = [0, 2.3, 4.9, 7.7, 11.1];  // the movers' clock when a climb starts: the bot must finish from any
const only = process.env.LEVEL ? String(process.env.LEVEL) : null;

test('the levels: one builder per level, one level per builder, keys and names all different', () => {
  assert.deepEqual(Object.keys(PARKOUR_BUILDERS).sort(), LEVELS.map(l => l.key).sort());
  for (const k of ['key', 'name', 'bestKey', 'room']) assert.equal(new Set(LEVELS.map(l => l[k])).size, LEVELS.length, 'every ' + k + ' differs');
  for (const l of LEVELS) {
    assert.ok(['Easy', 'Medium', 'Hard'].includes(l.difficulty), l.key + ': ' + l.difficulty);
    assert.ok(l.line && l.line.length < 110, l.key + ': one short line');
    assert.ok(Number.isFinite(l.floor) && l.floor > 0, l.key + ': a floor');
    const M = l.margins || MARGINS;
    for (const k of ['jump', 'sprint']) assert.ok(M[k][0] >= 0.15 && M[k][1] >= 0.1 && M[k][0] <= MARGINS[k][0], l.key + ': ' + k + ' margins no tighter than fair, no looser than the default');
  }
});

for (const level of LEVELS) {
  if (only && level.key !== only) continue;
  const key = level.key, mod = PARKOUR_BUILDERS[key];
  const CFG = configFor(parseLaunch('?mode=parkour&level=' + key));
  const build = (seed = CFG.parkour.seed) => {
    const w = new World(CFG.world, seed);
    const t0 = performance.now();
    const out = generate(w, seed, { mode: 'parkour', level: key });
    return { w, out, ms: performance.now() - t0 };
  };
  const { w: W, out: OUT, ms: MS } = build();
  const C = OUT.course, PATH = C.path, MOVERS = C.movers || [];
  const name = i => `${key}: move ${i} (section ${PATH[i].section}, ${PATH[i].move})`;
  // a move whose start or end moves, or that waits for a moving part: the timed moves, checked by segment()
  const timed = i => PATH[i - 1].wait || PATH[i - 1].mover != null || PATH[i].mover != null;

  test(`${key}: deterministic, quick, and the course does not depend on the seed`, () => {
    const again = build();
    assert.deepEqual(again.w.data, W.data, 'same seed, same world');
    assert.deepEqual(again.out.course, C);
    const other = build(12345);
    assert.deepEqual(other.out.course, C, 'another seed: the same course');
    const ms = Math.min(MS, again.ms, other.ms);
    assert.ok(ms < 500, 'generated in ' + Math.round(ms) + ' ms');
    for (const s of PATH) for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) {
      assert.equal(other.w.get(x, s.top - 1, z), W.get(x, s.top - 1, z), key + ': the same stone at ' + [x, s.top - 1, z]);
    }
    assert.equal(OUT.info.mode, 'parkour');
    assert.equal(OUT.info.level, key);
    assert.equal(W.sea, mod.SEA);
    assert.equal(C.sea, mod.SEA);
  });

  test(`${key}: its sections, one checkpoint each at its first stone, as many as the level says, facing on`, () => {
    assert.equal(C.checkpoints.length, level.checkpoints, 'levels.js says ' + level.checkpoints);
    assert.deepEqual(C.sections.map(s => s.n), C.checkpoints.map(c => c.n));
    assert.deepEqual(C.sections, mod.SECTIONS.map(s => ({ ...s })));
    assert.ok(C.checkpoints.length >= 5 && C.checkpoints.length <= 9, 'between five and nine sections');
    assert.equal(PATH[0].move, 'start');
    for (const cp of C.checkpoints) {
      const first = PATH.findIndex(s => s.section === cp.n);
      assert.equal(cp.index, first, `${key}: checkpoint ${cp.n} is the first stone of its section`);
      assert.equal(cp.pad, PATH[first]);
      assert.ok(standsOn(cp.pad, cp), 'waking on the pad');
      const next = PATH[first + 1], aim = next.via ? next.via[0] : null, r = rect(next);
      const tx = aim ? aim.x : (r.x0 + r.x1) / 2, tz = aim ? aim.z : (r.z0 + r.z1) / 2;
      const fx = -Math.sin(cp.yaw), fz = -Math.cos(cp.yaw), d = Math.hypot(tx - cp.x, tz - cp.z);
      assert.ok((fx * (tx - cp.x) + fz * (tz - cp.z)) / d > 0.99, `${key}: checkpoint ${cp.n} faces the next stone`);
    }
    const sections = PATH.map(s => s.section);
    assert.deepEqual(sections, [...sections].sort((a, b) => a - b), 'the path runs through the sections in order');
    assert.deepEqual({ x: OUT.spawn.x, y: OUT.spawn.y, z: OUT.spawn.z, yaw: OUT.spawn.yaw }, { x: C.checkpoints[0].x, y: C.checkpoints[0].y, z: C.checkpoints[0].z, yaw: C.checkpoints[0].yaw });
  });

  test(`${key}: inside the world, with room above the trophy`, () => {
    for (const [i, s] of PATH.entries()) {
      assert.ok(s.x0 >= EDGE && s.z0 >= EDGE && s.x1 < W.sx - EDGE && s.z1 < W.sz - EDGE, name(i) + ': inside the world');
      assert.ok(s.top > C.sea && s.top < W.sy - 4, name(i) + ': between the sea and the sky, at ' + s.top);
    }
    assert.ok(C.trophy.y1 + 3 < W.sy, 'room above the trophy');
  });

  test(`${key}: no stone is low enough to count as a fall from its own checkpoint, or down on the ground past section 1`, () => {
    for (const [i, s] of PATH.entries()) {
      if (s.summit) continue;
      const cp = C.checkpoints[s.section - 1];
      let low = s.top;
      if (s.mover != null) {
        const m = MOVERS.find(q => q.id === s.mover), q = {};
        for (let t = 0; t < periodOf(m); t += 0.05) low = Math.min(low, boxAt(m, t - (m.phase || 0), q).y1);
      }
      assert.ok(low > cp.y - FALL + 0.5, name(i) + ': top ' + low + ' under checkpoint ' + cp.n + ' at ' + cp.y);
      if (s.section >= 2) assert.ok(low > C.ground, name(i) + ': above the ground (' + C.ground + ') past the first section');
    }
    assert.ok(C.summit.y > C.ground);
  });

  test(`${key}: every stone is solid where you stand and clear above, and checkpoints have their lantern`, () => {
    for (const [i, s] of PATH.entries()) {
      if (s.water || s.mover != null) continue;
      if (s.box) {
        const post = MOVERS.find(m => m.path.kind === 'still' && Math.abs(m.box.y1 - s.top) < 1e-9 && m.box.x0 <= s.box.x0 + 1e-9 && m.box.x1 >= s.box.x1 - 1e-9 && m.box.z0 <= s.box.z0 + 1e-9 && m.box.z1 >= s.box.z1 - 1e-9);
        assert.ok(post, name(i) + ': a post under its top');
        for (let y = s.top; y < s.top + 2; y++) assert.ok(!BLOCKS[W.get(s.x0, y, s.z0)].solid, name(i) + ': clear above the post');
        continue;
      }
      for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) {
        assert.ok(BLOCKS[W.get(x, s.top - 1, z)].solid, name(i) + ': solid under ' + [x, z]);
        for (let y = s.top; y < s.top + 2; y++) {
          if (s.summit && Math.abs(x - (C.trophy.x - 0.5)) <= 1 && Math.abs(z - (C.trophy.z - 0.5)) <= 1) continue;
          assert.ok(!BLOCKS[W.get(x, y, z)].solid, name(i) + ': clear above ' + [x, y, z]);
        }
      }
      if (s.cp) assert.equal(W.get(s.post.x, s.top + 2, s.post.z), BLOCK.lantern.id, 'a lantern on the post of ' + name(i));
    }
    const t = C.trophy, tx = Math.floor(t.x), tz = Math.floor(t.z);
    for (const [dx, dz] of [[0, 0], [-1, -1], [1, 1], [-1, 1]]) assert.equal(W.get(tx + dx, t.y0, tz + dz), BLOCK.stone_bricks.id, 'the pedestal under the whole cup');
    assert.equal(W.get(tx, t.y0 + 1, tz), BLOCK.gold_block.id);
    assert.equal(W.get(tx + 1, t.y0 + 2, tz), BLOCK.gold_block.id);
  });

  test(`${key}: every jump is makeable with the real movement, with a margin, at 60 and 30 fps`, () => {
    let jumps = 0;
    for (let i = 1; i < PATH.length; i++) {
      const a = PATH[i - 1], b = PATH[i];
      if ((b.move !== 'jump' && b.move !== 'sprint') || timed(i)) continue;
      const sprint = b.move === 'sprint', M = level.margins || MARGINS, need = sprint ? M.sprint : M.jump;
      const f60 = jumpWindow(W, a, b, { sprint, movers: MOVERS }).seconds, f30 = jumpWindow(W, a, b, { sprint, dt: 1 / 30, movers: MOVERS }).seconds;
      assert.ok(f60 >= need[0], name(i) + ': ' + f60.toFixed(3) + ' s to press Space in at 60 fps');
      assert.ok(f30 >= need[1], name(i) + ': ' + f30.toFixed(3) + ' s at 30 fps');
      jumps++;
    }
    assert.ok(jumps >= 20, jumps + ' jumps');
  });

  test(`${key}: a sprint jump wants a sprint (walking it leaves a few frames at most)`, () => {
    for (let i = 1; i < PATH.length; i++) {
      if (PATH[i].move !== 'sprint' || timed(i)) continue;
      const walk = jumpWindow(W, PATH[i - 1], PATH[i], { movers: MOVERS }).seconds;
      assert.ok(walk <= 0.1, name(i) + ': walking it leaves ' + walk.toFixed(3) + ' s');
    }
  });

  test(`${key}: every walk is a walk, crouching too`, () => {
    for (let i = 1; i < PATH.length; i++) {
      if (PATH[i].move !== 'walk' || PATH[i].water || timed(i)) continue;
      if (PATH[i - 1].water) continue;
      assert.ok(tryWalk(W, PATH[i - 1], PATH[i], { movers: MOVERS }).ok, name(i));
      assert.ok(tryWalk(W, PATH[i - 1], PATH[i], { crouch: true, movers: MOVERS }).ok, name(i) + ' crouching');
    }
  });

  test(`${key}: every swim (holding Space and W toward the next stone) gets you out of the water onto it`, () => {
    for (let i = 1; i < PATH.length; i++) {
      if (PATH[i].move !== 'swim') continue;
      assert.ok(PATH[i - 1].water, name(i) + ': a swim starts in water');
      for (const dt of [1 / 60, 1 / 30]) assert.ok(trySwim(W, PATH[i - 1], PATH[i], { dt, movers: MOVERS }).ok, name(i) + ' at ' + Math.round(1 / dt) + ' fps');
    }
  });

  test(`${key}: the trophy is reachable from the summit, the last stone of the path`, () => {
    const last = PATH[PATH.length - 1];
    assert.ok(last.summit && last.top === C.summit.y);
    const t = C.trophy;
    const sides = [[-2, 0], [2, 0], [0, -2], [0, 2]].map(([dx, dz]) => ({ x0: Math.floor(t.x) + dx, x1: Math.floor(t.x) + dx, z0: Math.floor(t.z) + dz, z1: Math.floor(t.z) + dz, top: C.summit.y }));
    assert.ok(sides.some(side => tryWalk(W, last, side, { movers: MOVERS }).ok), "walked to one of the trophy's sides");
  });

  test(`${key}: a practised climb gets up the whole course without a stop or a fall, slower than the level's floor allows`, () => {
    for (const dt of [1 / 60, 1 / 30]) {
      for (const clock of MOVERS.length ? CLOCKS : [0]) {
        const r = climb(W, PATH, { dt, movers: MOVERS, clock });
        assert.ok(r.ok, key + ': stuck at ' + name(Math.max(1, r.failedAt)) + ' after ' + r.seconds.toFixed(1) + ' s (clock ' + clock + ', ' + Math.round(1 / dt) + ' fps)');
        assert.ok(level.floor <= 0.6 * r.seconds, key + ': the floor ' + level.floor + ' s is well under the bot\'s ' + r.seconds.toFixed(1) + ' s');
      }
    }
  });

  test(`${key}: the moving parts: each its own id, a real path, never through a block, inside the world`, () => {
    assert.equal(new Set(MOVERS.map(m => m.id)).size, MOVERS.length);
    for (const m of MOVERS) {
      assert.ok(['still', 'line', 'piston', 'circle'].includes(m.path.kind), m.id + ': ' + m.path.kind);
      const T = periodOf(m);
      assert.ok(Number.isFinite(T) && T > 0, m.id + ': a period');
      assert.ok(m.box.x1 > m.box.x0 && m.box.y1 > m.box.y0 && m.box.z1 > m.box.z0, m.id + ': a box');
      const look = m.look || {};
      assert.ok((Array.isArray(look.cells) && look.cells.length) || Number.isInteger(look.block), m.id + ': something to draw');
      if (m.solid === false) continue;
      const q = {};
      for (let t = 0; t < (m.path.kind === 'still' ? 0.01 : T); t += 0.05) {
        boxAt(m, t - (m.phase || 0), q);
        assert.ok(q.x0 >= EDGE && q.z0 >= EDGE && q.x1 <= W.sx - EDGE && q.z1 <= W.sz - EDGE && q.y0 > 0 && q.y1 < W.sy, m.id + ': inside the world');
        for (let y = Math.floor(q.y0 + 1e-6); y < Math.ceil(q.y1 - 1e-6); y++) for (let z = Math.floor(q.z0 + 1e-6); z < Math.ceil(q.z1 - 1e-6); z++) for (let x = Math.floor(q.x0 + 1e-6); x < Math.ceil(q.x1 - 1e-6); x++) {
          assert.ok(!BLOCKS[W.get(x, y, z)].solid, m.id + ': through a block at ' + [x, y, z] + ' at its time ' + t.toFixed(2));
        }
      }
    }
    for (const s of PATH) if (s.mover != null) assert.ok(MOVERS.some(m => m.id === s.mover), 'a stone on mover ' + s.mover);
  });

  test(`${key}: every timed move works from anywhere in its window, which is wide enough to start in`, () => {
    for (let i = 0; i < PATH.length - 1; i++) {
      const w = PATH[i].wait;
      if (!w) continue;
      const m = MOVERS.find(q => q.id === w.mover);
      assert.ok(m, name(i + 1) + ': waits for mover ' + w.mover);
      const T = periodOf(m), width = windowWidth(w, T);
      assert.ok(width >= WINDOW && width < T, name(i + 1) + ': a window of ' + width.toFixed(2) + ' s');
      for (const dt of [1 / 60, 1 / 30]) {
        for (let u = 0; u <= width - 0.05 + 1e-9; u += Math.min(0.1, width / 5)) {
          const clock = w.from + u - (m.phase || 0);
          const r = segment(W, PATH, i, { dt, movers: MOVERS, clock });
          assert.ok(r.ok, name(i + 1) + ': started ' + u.toFixed(2) + ' s into its window at ' + Math.round(1 / dt) + ' fps');
        }
      }
    }
  });
}
