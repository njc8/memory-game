import test from 'node:test';
import assert from 'node:assert/strict';
import { createController, moveIntent, wishVelocity } from '../src/player/controller.js';
import { BLOCK, WATER } from '../src/world/blocks.js';
import { CONFIG } from '../src/config.js';
import { flatWorld, makeGame, run } from './player-helpers.mjs';

const P = CONFIG.player;
// Press W, let go, press it again inside the tap window, and keep holding.
function doubleTap(game, ctl) {
  game.input.tap('KeyW'); run(game, 0.08, { controller: ctl });
  game.input.keys.KeyW = false; run(game, 0.08, { controller: ctl });
  game.input.tap('KeyW');
}
const setup = (world, opts) => { const game = makeGame(world, opts); return { game, ctl: createController(game), p: game.localPlayer, b: game.localPlayer.body }; };

test('moveIntent and wishVelocity: W walks towards -z at yaw 0, D strafes +x', () => {
  assert.deepEqual(moveIntent({ KeyW: true }), { fwd: 1, str: 0 });
  assert.deepEqual(moveIntent({ ArrowLeft: true, KeyS: true }), { fwd: -1, str: -1 });
  const v = wishVelocity(0, 1, 0, 4);
  assert.ok(Math.abs(v.x) < 1e-9 && Math.abs(v.z + 4) < 1e-9);
  const d = wishVelocity(0, 1, 1, 4);
  assert.ok(Math.abs(Math.hypot(d.x, d.z) - 4) < 1e-9, 'diagonals are not faster');
});

test('walking: about walk speed after the acceleration ramp, with footsteps on stone', () => {
  const { game, ctl, b } = setup();
  run(game, 0.3, { controller: ctl });          // settle on the floor
  const z0 = b.pos.z;
  game.input.keys.KeyW = true;
  run(game, 1, { controller: ctl });
  const moved = z0 - b.pos.z;
  assert.ok(moved > 3.6 && moved < P.walk + 0.01, 'moved ' + moved);
  assert.ok(Math.abs(b.pos.x - 16.5) < 1e-6);
  run(game, 1, { controller: ctl });
  const steps = game.sounds.filter(s => s.name === 'step');
  assert.ok(steps.length >= 3 && steps.length <= 6, steps.length + ' steps in 2 s');
  assert.equal(steps[0].opts.block, BLOCK.stone.id);
});

test('jump: apex about 1.4 m, and jumping forward lands on top of a block in front', () => {
  const { game, ctl, b } = setup();
  run(game, 0.3, { controller: ctl });
  game.input.tap('Space');
  let apex = 0;
  run(game, 1.2, { controller: ctl, each: () => { apex = Math.max(apex, b.pos.y - 10); game.input.keys.Space = false; } });
  assert.ok(apex > 1.25 && apex < 1.5, 'apex ' + apex);
  assert.equal(b.pos.y, 10);

  const world = flatWorld();
  for (let z = 0; z <= 14; z++) for (let x = 0; x < 32; x++) world.setRaw(x, 10, z, BLOCK.cobblestone.id);   // a one-block step up ahead
  const s = setup(world);
  run(s.game, 0.3, { controller: s.ctl });
  s.game.input.keys.KeyW = true; s.game.input.tap('Space');
  run(s.game, 1.2, { controller: s.ctl, each: () => { s.game.input.keys.Space = false; } });
  assert.equal(s.b.pos.y, 11, 'stands on the block');
  assert.ok(s.b.pos.z < 15);
});

test('crouch (Shift) at an edge never falls, walking without it does', () => {
  const world = flatWorld();
  for (let z = 0; z < 16; z++) for (let x = 0; x < 32; x++) for (let y = 0; y <= 9; y++) world.setRaw(x, y, z, 0);   // a cliff at z = 16
  const { game, ctl, p, b } = setup(world, { at: [16.5, 10, 17.5] });
  run(game, 0.3, { controller: ctl });
  game.input.keys.ShiftLeft = true; game.input.keys.KeyW = true;
  run(game, 3, { controller: ctl });
  assert.equal(b.pos.y, 10, 'still on the ledge');
  assert.ok(b.pos.z > 16 - b.hw && b.pos.z < 16.5, 'right at the edge: ' + b.pos.z);
  assert.ok(p.sneaking && b.sneak);
  assert.ok(game.renderer.camera.position.y < 10 + P.eye - 0.12, 'eye lowered by crouching');
  game.input.keys.ShiftLeft = false;
  run(game, 1, { controller: ctl });
  assert.ok(b.pos.y < 9, 'walked off without crouching');
});

test('crouch is slow', () => {
  const { game, ctl, b } = setup();
  run(game, 0.3, { controller: ctl });
  game.input.keys.ShiftLeft = true; game.input.keys.KeyW = true;
  const z0 = b.pos.z;
  run(game, 1, { controller: ctl });
  assert.ok(z0 - b.pos.z < P.sneak + 0.01 && z0 - b.pos.z > 1.3);
});

test('sprint: double-tap W within the window, lasts while W is held, ends on release, crouch or a wall', () => {
  const { game, ctl, p, b } = setup();
  run(game, 0.3, { controller: ctl });
  const inp = game.input;
  // A single press only walks.
  inp.tap('KeyW'); run(game, 0.6, { controller: ctl });
  assert.equal(p.sprinting, false);
  // Release, then press again late: still walking.
  inp.keys.KeyW = false; run(game, 0.5, { controller: ctl });
  inp.tap('KeyW'); run(game, 0.2, { controller: ctl });
  assert.equal(p.sprinting, false);
  // A quick double tap: sprint.
  inp.keys.KeyW = false; run(game, 0.5, { controller: ctl });
  doubleTap(game, ctl); run(game, 1, { controller: ctl });
  assert.equal(p.sprinting, true);
  assert.ok(Math.hypot(b.vel.x, b.vel.z) > P.sprint - 0.05);
  assert.ok(game.renderer.camera.fov > CONFIG.render.fov + 5, 'fov kick ' + game.renderer.camera.fov);
  // Crouch ends it, and it does not come back by itself.
  inp.keys.ShiftLeft = true; run(game, 0.1, { controller: ctl });
  inp.keys.ShiftLeft = false; run(game, 0.3, { controller: ctl });
  assert.equal(p.sprinting, false);
  // Releasing W ends it.
  inp.keys.KeyW = false; run(game, 0.5, { controller: ctl });
  doubleTap(game, ctl); run(game, 0.05, { controller: ctl });
  assert.equal(p.sprinting, true);
  inp.keys.KeyW = false; run(game, 0.05, { controller: ctl });
  assert.equal(p.sprinting, false);
  run(game, 1, { controller: ctl });
  assert.ok(game.renderer.camera.fov < CONFIG.render.fov + 0.5, 'fov eases back');
});

test('sprint ends when running into a wall', () => {
  const world = flatWorld();
  for (let x = 0; x < 32; x++) for (let y = 10; y <= 12; y++) world.setRaw(x, y, 10, BLOCK.cobblestone.id);
  const { game, ctl, p } = setup(world);
  run(game, 0.3, { controller: ctl });
  doubleTap(game, ctl); run(game, 0.2, { controller: ctl });
  assert.equal(p.sprinting, true);
  run(game, 2, { controller: ctl });
  assert.equal(p.sprinting, false);
});

test('swimming: Space rises at about 3.4 m/s; Shift sinks; entering water splashes', () => {
  const world = flatWorld({ top: 2 });
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) for (let y = 3; y <= 14; y++) world.setRaw(x, y, z, WATER);
  const { game, ctl, b } = setup(world, { at: [16.5, 18, 16.5] });
  run(game, 1.2, { controller: ctl });
  assert.ok(b.inWater);
  assert.ok(game.sounds.some(s => s.name === 'splash'), 'splash on entry');
  b.pos.y = 6; b.vel.y = 0;
  game.input.keys.Space = true;
  run(game, 0.8, { controller: ctl });
  assert.ok(Math.abs(b.vel.y - 3.4) < 0.05, 'rising at ' + b.vel.y);
  game.input.keys.Space = false; game.input.keys.ShiftLeft = true;
  run(game, 1, { controller: ctl });
  assert.ok(b.vel.y < -2.5, 'sinking at ' + b.vel.y);
  assert.equal(b.sneak, false, 'no ledge guard while swimming');
});

test('swimming at the surface into a bank climbs out', () => {
  const world = flatWorld({ top: 2 });
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
    if (z < 14) for (let y = 3; y <= 6; y++) world.setRaw(x, y, z, BLOCK.sand.id);           // the bank, top at y = 7
    else for (let y = 3; y <= 6; y++) world.setRaw(x, y, z, WATER);                          // water up to y = 7
  }
  world.sea = 6;
  const { game, ctl, b } = setup(world, { at: [16.5, 5.5, 15.5] });
  game.input.keys.KeyW = true; game.input.keys.Space = true;
  run(game, 2, { controller: ctl });
  game.input.keys.Space = false;
  run(game, 1, { controller: ctl });
  assert.equal(b.pos.y, 7, 'standing on the bank');
  assert.ok(b.pos.z < 14);
});

test('landing from a height thuds and the world border holds', () => {
  const { game, ctl, b } = setup(undefined, { at: [1.5, 14, 16.5] });
  run(game, 1, { controller: ctl });
  const land = game.sounds.find(s => s.name === 'land');
  assert.ok(land && land.opts.speed > 7);
  assert.equal(b.landSpeed, 0, 'landSpeed is reset after reading');
  game.localPlayer.yaw = Math.PI / 2;           // facing -x
  game.input.keys.KeyW = true;
  run(game, 2, { controller: ctl });
  assert.ok(b.pos.x >= b.hw && b.pos.x < 0.35, 'stopped at the border: ' + b.pos.x);
  assert.equal(b.pos.y, 10);
});

test('mouse look follows sensitivity and pitch is clamped', () => {
  const { game, ctl, p } = setup();
  game.input.lookDelta.x = 100; ctl.update(1 / 60);
  assert.ok(Math.abs(p.yaw + 0.22) < 1e-9);
  game.settings.sensitivity = 2; game.input.lookDelta.x = -100; game.input.lookDelta.y = 100000; ctl.update(1 / 60);
  assert.ok(Math.abs(p.yaw - 0.22) < 1e-9);
  assert.equal(p.pitch, -1.55);
});

test('title drift moves only the camera; play starts on that heading, then turns back to the spawn view', () => {
  const { game, ctl, p } = setup();
  game.mode = 'title';
  for (let i = 0; i < 300; i++) ctl.placeCamera(1 / 60);
  const camYaw = game.renderer.camera.rotation.y;
  assert.equal(p.yaw, 0);
  assert.ok(Math.abs(camYaw) > 0.05);
  game.mode = 'play';
  game.bus.emit('mode', { mode: 'play', prev: 'title' });
  assert.ok(Math.abs(p.yaw - camYaw) < 1e-9);
  ctl.update(1 / 60);
  assert.ok(Math.abs(game.renderer.camera.rotation.y - camYaw) < 0.01, 'no snap');
  let last = Math.abs(game.renderer.camera.rotation.y);
  for (let i = 0; i < 150; i++) {
    ctl.update(1 / 60);
    const now = Math.abs(game.renderer.camera.rotation.y);
    assert.ok(now <= last + 1e-12, 'eases one way');
    last = now;
  }
  assert.ok(Math.abs(p.yaw) < 1e-9, 'back on the spawn heading after a couple of seconds, yaw ' + p.yaw);
  assert.ok(Math.abs(game.renderer.camera.rotation.y) < 1e-9);
});

test('hurt tilts the camera briefly', () => {
  const { game, ctl } = setup();
  run(game, 0.2, { controller: ctl });
  game.bus.emit('player:damaged', { id: 'local', amount: 2, source: { dir: { x: 1, z: 0 } } });
  run(game, 0.06, { controller: ctl });
  assert.ok(Math.abs(game.renderer.camera.rotation.z) > 0.05);
  run(game, 1, { controller: ctl });
  assert.ok(Math.abs(game.renderer.camera.rotation.z) < 0.01);
});

test('solid boxes that are not blocks (the meadow desk): you walk into them, cannot step or jump onto them, and land on their top', async () => {
  const { makeBody, moveBody, hitsWorld, hitBox } = await import('../src/player/physics.js');
  const world = flatWorld();              // grass top at y 9: feet stand at 10
  world.boxes = [{ x0: 16, y0: 10, z0: 14, x1: 18.2, y1: 11.55, z1: 15.1 }];
  const P = CONFIG.player;
  const b = makeBody({ halfWidth: P.halfWidth, height: P.height });
  b.pos.x = 17; b.pos.y = 10; b.pos.z = 18; b.onGround = true;
  // walking north (-z) into its side: stopped at its face, no step up onto it
  for (let i = 0; i < 120; i++) { b.vel.x = 0; b.vel.z = -P.walk; moveBody(world, b, 1 / 60, { gravity: P.gravity }); }
  assert.ok(Math.abs(b.pos.z - (15.1 + P.halfWidth)) < 0.08, 'stopped at the face: ' + b.pos.z);
  assert.equal(b.pos.y, 10, 'still on the ground');
  // a jump does not get you on top of it
  b.vel.y = P.jump;
  for (let i = 0; i < 90; i++) { b.vel.z = -P.walk; moveBody(world, b, 1 / 60, { gravity: P.gravity }); }
  assert.ok(b.pos.z > 15.1 && b.pos.y === 10, 'jumped and came down in front of it: ' + JSON.stringify(b.pos));
  // dropped from above, you land on its own top, not on the block grid
  b.pos.x = 17; b.pos.z = 14.5; b.pos.y = 13; b.vel.x = b.vel.z = b.vel.y = 0;
  for (let i = 0; i < 60; i++) moveBody(world, b, 1 / 60, { gravity: P.gravity });
  assert.ok(Math.abs(b.pos.y - 11.55) < 1e-9 && b.onGround, 'on its top: ' + b.pos.y);
  assert.ok(hitsWorld(world, 17, 10, 14.5, 0.3, 1.8) && hitBox(world, 17, 10, 14.5, 0.3, 1.8) === world.boxes[0]);
  assert.ok(!hitsWorld(world, 17, 10, 16, 0.3, 1.8));
});
