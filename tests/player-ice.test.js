// Ice and the bouncy castle (blocks 56 and 57, src/world/blocks.js) with the game's real movement:
// src/player/controller.js over src/player/physics.js, driven by tests/parkour-sim.mjs's simGame over a real
// World. Ice: slow to speed up and slow to stop, 1.5 times faster on top, and a run off it keeps its speed in
// the air until other ground. The castle springs a landing back up; Shift lands softly; a step onto it does
// nothing. Off ice and off the castle nothing about movement changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { World } from '../src/world/world.js';
import { configFor, parseLaunch } from '../src/config.js';
import { BLOCK, BLOCKS, PATTERN } from '../src/world/blocks.js';
import { items } from '../src/items/items.js';
import { simGame, standsOn } from './parkour-sim.mjs';

const CFG = configFor(parseLaunch('?mode=parkour'));
const P = CFG.player, HW = P.halfWidth, Y = 10, DT = 1 / 60;
const ICE = BLOCK.ice.id, STONE = BLOCK.stone.id, BOUNCE = BLOCK.bounce.id, WATER = BLOCK.water.id;

// An empty world with floors [id, x0, x1, z0, z1] (inclusive cells) laid at y = Y - 1: the feet stand at Y.
function world(...floors) {
  const w = new World(CFG.world, 1);
  for (const [id, x0, x1, z0, z1, y = Y - 1] of floors) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) w.setRaw(x, y, z, id);
  return w;
}

// The local player at x, y, z facing +x (yaw -pi/2), with its sounds recorded.
function player(w, x, { y = Y, z = 11.5, onGround = true, yaw = -Math.PI / 2 } = {}) {
  const g = simGame(w, { config: CFG }), p = g.localPlayer, b = p.body, sounds = [];
  g.audio.play = (name, o) => sounds.push({ name, ...o });
  b.pos.x = x; b.pos.y = y; b.pos.z = z; b.onGround = onGround; p.yaw = yaw;
  return { g, p, b, inp: g.input, sounds, step() { g.controller.update(DT); g.input.endFrame(); } };
}
// W tapped twice (down 2 frames, up 3, then held): a sprint, the way tests/parkour-sim.mjs does it.
const sprintKeys = (inp, f) => { if (f === 0 || f === 5) inp.down('KeyW'); else if (f === 2) inp.up('KeyW'); };
const hspeed = b => Math.hypot(b.vel.x, b.vel.z);

test('ice and the bouncy castle are blocks 56 and 57: solid opaque cubes with their own look, never items', () => {
  const ice = BLOCKS[56], castle = BLOCKS[57];
  assert.equal(ice.key, 'ice'); assert.equal(ice.name, 'Ice');
  assert.equal(castle.key, 'bounce'); assert.equal(castle.name, 'Bouncy Castle');
  for (const b of [ice, castle]) {
    assert.equal(b.render, 'cube');
    assert.ok(b.solid && b.opaque && b.lightBlock && b.breakable, b.key + ' is a solid opaque cube');
    assert.equal(items.has(b.key), false, b.key + ' is not in the satchel catalog');
    assert.equal(items.itemOfBlock(b.id), null);
    assert.ok(!items.ITEMS.some(it => it.blockId === b.id));
  }
  assert.equal(ice.slip, 0.1); assert.equal(ice.bounce, false); assert.equal(ice.sound, 'glass'); assert.equal(ice.category, 'nature');
  assert.equal(castle.slip, 0); assert.equal(castle.bounce, true); assert.equal(castle.sound, 'wool'); assert.equal(castle.category, 'wool');
  for (const f of ['top', 'side', 'bottom']) { assert.equal(ice.kinds[f], PATTERN.ICE); assert.equal(castle.kinds[f], PATTERN.BOUNCE); }
  // every other block keeps its grip and never bounces
  for (const b of BLOCKS) if (b && b.id < 56) { assert.equal(b.slip, 0, b.key); assert.equal(b.bounce, false, b.key); }
  // every pattern id is its own, and the shader draws each one
  const ids = Object.values(PATTERN);
  assert.equal(new Set(ids).size, ids.length, 'pattern ids are unique');
  const glsl = fs.readFileSync(new URL('../src/render/patterns.js', import.meta.url), 'utf8');
  for (const k of ids) if (k > 0) assert.ok(glsl.includes('(k == ' + k + ')'), 'memPattern draws pattern ' + k);
});

test('ice is slow to stop: let go of a sprint and you slide on, where stone stops you within a metre', () => {
  const slide = id => {
    const s = player(world([id, 0, 90, 9, 13]), 2.5);
    for (let f = 0; f < 3 / DT; f++) { sprintKeys(s.inp, f); s.step(); }
    const x0 = s.b.pos.x, v0 = hspeed(s.b);
    s.inp.up('KeyW');
    for (let f = 0; f < 8 / DT; f++) s.step();
    assert.ok(hspeed(s.b) < 0.01 && s.b.onGround && s.b.pos.y === Y, 'came to rest on the floor');
    return { slid: s.b.pos.x - x0, v0 };
  };
  const stone = slide(STONE), ice = slide(ICE);
  assert.ok(stone.slid < 1, 'stone stops a ' + stone.v0.toFixed(2) + ' m/s sprint in ' + stone.slid.toFixed(2) + ' m');
  assert.ok(ice.slid > 3, 'ice lets a ' + ice.v0.toFixed(2) + ' m/s sprint slide ' + ice.slid.toFixed(2) + ' m');
});

test('ice is 1.5 times faster on top, and slow to get there', () => {
  const run = sprint => {
    const s = player(world([ICE, 0, 120, 9, 13]), 2.5);
    const start = sprint ? 5 : 0, early = start + Math.round(0.5 / DT);
    let at05 = 0;
    for (let f = 0; f < 4.5 / DT; f++) {
      if (sprint) sprintKeys(s.inp, f); else if (f === 0) s.inp.down('KeyW');
      s.step();
      if (f === early) at05 = hspeed(s.b);
    }
    assert.equal(s.p.sprinting, sprint);
    return { top: hspeed(s.b), at05 };
  };
  for (const [sprint, want] of [[true, P.sprint * 1.5], [false, P.walk * 1.5]]) {
    const r = run(sprint), what = sprint ? 'sprint' : 'walk';
    assert.ok(Math.abs(r.top - want) / want < 0.03, what + ' on ice tops out at ' + r.top.toFixed(3) + ' m/s, want ~' + want.toFixed(2));
    assert.ok(r.at05 < want * 0.6, what + ': half a second in it is only at ' + r.at05.toFixed(2) + ' m/s');
  }
  // on stone the same sprint is at full speed within a third of a second
  const s = player(world([STONE, 0, 60, 9, 13]), 2.5);
  for (let f = 0; f < 5 + 0.33 / DT; f++) { sprintKeys(s.inp, f); s.step(); }
  assert.ok(hspeed(s.b) > P.sprint * 0.97, 'stone: ' + hspeed(s.b).toFixed(2) + ' m/s');
});

// A sprint along a runway of `len` blocks (x 10 .. 10 + len - 1, z 10..12) and a jump on the last frame the
// body still stands on it, toward a 3 x 3 stone landing `gap` blocks on (or a long floor: wide = true).
// `phase` moves the start back a little, so the press falls at a different point of the frame.
function runJump(id, len, gap, { phase = 0, wide = false } = {}) {
  const edge = 10 + len, land = { x0: edge + gap, x1: edge + gap + (wide ? 12 : 2), z0: 10, z1: 12, top: Y };
  const s = player(world([id, 10, edge - 1, 10, 12], [STONE, land.x0, land.x1, 10, 12]), 10.31 + phase);
  let x0 = null, press = -1, first = null, airRun = false;
  for (let f = 0; f < 10 / DT; f++) {
    sprintKeys(s.inp, f);
    if (x0 === null && f > 5 && s.b.onGround && s.b.pos.x + s.b.vel.x * DT >= edge + HW) { s.inp.down('Space'); x0 = s.b.pos.x; press = f; }
    if (f === press + 6) s.inp.up('Space');
    if (x0 !== null && first === null && !s.b.onGround && s.b.iceRun) airRun = true;
    s.step();
    if (x0 !== null && first === null && s.b.onGround && f > 0) first = { x: s.b.pos.x, y: s.b.pos.y, z: s.b.pos.z, iceRun: s.b.iceRun };
    if (first) { s.inp.up('KeyW'); }
    if (s.b.pos.y < Y - 3) break;
  }
  return { x0, first, travel: first ? first.x - x0 : null, ok: !!first && standsOn(land, first) && standsOn(land, s.b.pos) && s.b.onGround, airRun, b: s.b };
}

test('a run off ice keeps its speed in the air: it makes a 5-block gap that the same run on stone cannot', () => {
  // A long runway reaches near the top speed; the press is on the last frame before the edge, at six frame phases.
  for (let phase = 0; phase < 0.3; phase += 0.05) {
    const ice = runJump(ICE, 24, 5, { phase }), stone = runJump(STONE, 24, 5, { phase });
    assert.ok(ice.ok, 'ice (phase ' + phase.toFixed(2) + '): from x ' + ice.x0.toFixed(3) + ' lands at ' + (ice.first ? ice.first.x.toFixed(3) : 'nothing'));
    assert.ok(ice.airRun, 'the jump is an ice run');
    assert.equal(ice.first.iceRun, false, 'landing on stone ends the ice run');
    assert.ok(!stone.ok, 'stone (phase ' + phase.toFixed(2) + ') falls short');
  }
  // From a 12-block runway the jump goes about half a metre farther than off stone.
  const ice = runJump(ICE, 12, 4, { wide: true }), stone = runJump(STONE, 12, 4, { wide: true });
  assert.ok(ice.travel > stone.travel + 0.4, 'ice ' + ice.travel.toFixed(3) + ' m against stone ' + stone.travel.toFixed(3) + ' m');
  // Steering in the air still works after an ice run: strafing turns the flight sideways.
  const s = player(world([ICE, 0, 40, 0, 30]), 2.5, { z: 15.5 });
  for (let f = 0; f < 2 / DT; f++) { sprintKeys(s.inp, f); s.step(); }
  s.inp.down('Space'); s.step(); s.inp.up('Space');
  assert.ok(!s.b.onGround && s.b.iceRun);
  const z0 = s.b.pos.z;
  s.inp.down('KeyA');
  for (let f = 0; f < 20; f++) s.step();
  assert.ok(s.b.pos.z < z0 - 0.3, 'strafed ' + (z0 - s.b.pos.z).toFixed(2) + ' m to the left in the air');
});

test('off ice nothing changes: a stone sprint jump flies exactly as it did before ice existed', () => {
  // Recorded from the controller before ice and the castle were added: 12 stone blocks, a sprint, Space two
  // frames before the edge, and the body 30 frames into the flight holding W, letting go of it, or strafing.
  const before = {
    hold: { x: 25.353468752072597, y: 10.86111111111111, z: 11.5 },
    letgo: { x: 24.312750111549423, y: 10.86111111111111, z: 11.5 },
    strafe: { x: 25.048649319570607, y: 10.86111111111111, z: 10.764100791978821 },
  };
  for (const mode of Object.keys(before)) {
    const s = player(world([STONE, 10, 21, 10, 12], [STONE, 27, 29, 10, 12]), 10.31);
    let jumped = -1, at = null;
    for (let f = 0; f < 10 / DT && !at; f++) {
      sprintKeys(s.inp, f);
      if (jumped < 0 && s.b.onGround && f > 5 && s.b.pos.x + s.b.vel.x * DT * 2 >= 22 + HW) { s.inp.down('Space'); jumped = f; }
      if (jumped >= 0 && f === jumped + 6) s.inp.up('Space');
      if (jumped >= 0 && f === jumped + 10) { if (mode === 'letgo') s.inp.up('KeyW'); else if (mode === 'strafe') s.inp.down('KeyA'); }
      s.step();
      assert.ok(!s.b.iceRun, 'never an ice run on stone');
      if (jumped >= 0 && f === jumped + 30) at = { x: s.b.pos.x, y: s.b.pos.y, z: s.b.pos.z };
    }
    assert.equal(jumped, 122, mode + ': the jump is pressed on the same frame');
    for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(at[k] - before[mode][k]) < 1e-9, mode + ' ' + k + ': ' + at[k] + ' was ' + before[mode][k]);
  }
});

test('crouching on ice never slides off an edge', () => {
  // A sprint on a 21 x 21 ice floor toward its far side (x or z 21), then W let go and Shift held some
  // distance before the edge: the slide carries on and stops at the edge. Without Shift the same slide goes over.
  for (const [yaw, z] of [[-Math.PI / 2, 10.5], [-Math.PI / 2 - 0.6, 2.5]]) {     // along +x; toward +x and +z
    for (const before of [0.5, 2, 5]) {
      const go = shift => {
        const s = player(world([ICE, 0, 20, 0, 20]), 2.5, { yaw, z });
        let held = false;
        for (let f = 0; f < 8 / DT; f++) {
          if (!held) sprintKeys(s.inp, f);
          if (!held && f > 5 && (s.b.pos.x > 21 - before || s.b.pos.z > 21 - before)) {
            held = true; s.inp.up('KeyW');
            if (shift) s.inp.down('ShiftLeft');
          }
          s.step();
          if (s.b.pos.y < Y - 2) break;
        }
        return s.b;
      };
      const what = 'yaw ' + yaw.toFixed(2) + ', Shift ' + before + ' m before the edge';
      const b = go(true);
      assert.ok(b.onGround && b.pos.y === Y, what + ': still on the ice at ' + [b.pos.x, b.pos.y, b.pos.z].map(v => v.toFixed(2)));
      assert.ok(b.pos.x < 21 + HW && b.pos.z < 21 + HW, what + ': at the edge, not past it');
      assert.ok(hspeed(b) < 0.01, what + ': stopped');
      if (before <= 2) assert.ok(go(false).pos.y < Y, what + ': without Shift the slide goes over');
    }
  }
});

test('the bouncy castle: a fall springs you back up, Shift lands softly, a step onto it does nothing', () => {
  const w = world([STONE, 4, 18, 6, 16], [BOUNCE, 10, 12, 10, 12]);
  // Drop from `h` blocks above the castle; returns the highest point after the first landing.
  const drop = (h, shift = false) => {
    const s = player(w, 11.5, { y: Y + h, onGround: false });
    if (shift) s.inp.down('ShiftLeft');
    let landed = false, apex = 0;
    for (let f = 0; f < 3 / DT; f++) {
      s.step();
      if (s.sounds.length) landed = true;
      if (landed) apex = Math.max(apex, s.b.pos.y - Y);
    }
    return { apex, sounds: s.sounds, b: s.b };
  };
  const three = drop(3);
  // a bounce gives back 0.92 of the landing speed: 0.92^2 of the height, less a little to the frame steps
  assert.ok(three.apex > 2.4 && three.apex <= 3 * 0.92 * 0.92, 'a fall from 3 blocks bounces ' + three.apex.toFixed(3) + ' blocks up');
  assert.deepEqual(three.sounds[0], { name: 'land', speed: 3, block: BOUNCE }, 'a soft cushioned landing, not the thud');
  const one = drop(1);
  assert.ok(one.apex > 1.9, 'even a small fall bounces above a jump: ' + one.apex.toFixed(3));
  const big = drop(12);
  assert.ok(big.apex < 15 * 15 / (2 * P.gravity), 'a long fall bounces at most 15 m/s: ' + big.apex.toFixed(3));

  const soft = drop(3, true);
  assert.equal(soft.apex, 0, 'Shift: no bounce');
  assert.ok(soft.b.onGround && soft.b.pos.y === Y);
  assert.equal(soft.sounds[0].name, 'land'); assert.ok(soft.sounds[0].speed > 9.5 && soft.sounds[0].block === undefined, 'the ordinary landing thud');

  // walking from the stone across the castle: never leaves the ground
  {
    const s = player(w, 6.5);
    s.inp.down('KeyW');
    let maxY = 0;
    for (let f = 0; f < 2 / DT; f++) { s.step(); maxY = Math.max(maxY, s.b.pos.y - Y); }
    assert.ok(s.b.pos.x > 13, 'walked across it to ' + s.b.pos.x.toFixed(2));
    assert.equal(maxY, 0, 'a step onto the castle does not bounce');
  }
  // Space held on it: a normal jump first, then every landing bounces higher than a jump
  {
    const s = player(w, 11.5);
    s.inp.down('Space');
    const apexes = []; let top = 0, up = false;
    for (let f = 0; f < 6 / DT; f++) {
      s.step();
      if (s.b.vel.y > 0) { up = true; top = Math.max(top, s.b.pos.y - Y); } else if (up) { apexes.push(top); up = false; top = 0; }
    }
    assert.ok(apexes.length >= 4, apexes.length + ' hops');
    assert.ok(Math.abs(apexes[0] - P.jump * P.jump / (2 * P.gravity)) < 0.1, 'the first is a normal jump: ' + apexes[0].toFixed(3));
    for (const a of apexes.slice(1)) assert.ok(a > 1.6, 'then a bounce: ' + a.toFixed(3));
  }
});

test('an ice run ends on any other ground, in water and on the castle', () => {
  // landing on the castle
  {
    const s = player(world([BOUNCE, 10, 12, 10, 12]), 11.5, { y: Y + 2, onGround: false });
    s.b.iceRun = true;
    while (!s.sounds.length) s.step();
    assert.ok(s.b.vel.y > 10 && !s.b.onGround, 'bounced');
    assert.equal(s.b.iceRun, false);
  }
  // falling into water
  {
    const w = world([STONE, 8, 14, 8, 14, Y - 3]);
    for (let y = Y - 2; y < Y; y++) for (let x = 8; x <= 14; x++) for (let z = 8; z <= 14; z++) w.setRaw(x, y, z, WATER);
    const s = player(w, 11.5, { y: Y + 1, onGround: false });
    s.b.iceRun = true;
    for (let f = 0; f < 60 && !s.b.inWater; f++) s.step();
    s.step();
    assert.ok(s.b.inWater); assert.equal(s.b.iceRun, false);
  }
  // standing on ice starts one, stepping onto stone ends it
  {
    const s = player(world([ICE, 0, 5, 9, 13], [STONE, 6, 12, 9, 13]), 2.5);
    s.step();
    assert.equal(s.b.iceRun, true);
    s.inp.down('KeyW');
    for (let f = 0; f < 4 / DT && s.b.pos.x < 7.5; f++) s.step();
    s.step();
    assert.equal(s.b.iceRun, false);
  }
});
