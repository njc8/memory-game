// Lane C: getting up, walking and sitting down with the real cinema and the real walker together: who has
// the camera when, that it never snaps between them, and what scripted moves do while you are on your feet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinema, diveEase, diveKick, wrapAngle } from '../src/office/cinema.js';
import { createWalker, EYE, STAND_SECONDS } from '../src/office/walker.js';
import { CONFIG } from '../src/config.js';
import { BLOCK } from '../src/world/blocks.js';
import { makeBody } from '../src/player/physics.js';
import { Events } from '../src/core/events.js';
import { fakeCamera, fakeInput } from './player-helpers.mjs';

const DT = 1 / 60;
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const STONE = BLOCK.stone.id;
// A room 12 by 10, floor at y 30: x 100..112, z 200..210. The chair faces -z, the desk and screen ahead of it.
const BOUNDS = { x0: 100, z0: 200, x1: 112, z1: 210, floorY: 30, ceilY: 33 };
const SEAT = { x: 104.5, y: 31.18, z: 203.5, yaw: 0, pitch: -0.03 };
const STAND = { x: 105.3, y: 30, z: 203.6, yaw: 0 };
const CHAIR = { id: 'chair', kind: 'chair', x0: 104.2, y0: 30, z0: 203.3, x1: 104.8, y1: 31, z1: 203.9 };

function makeGame() {
  const P = CONFIG.player;
  const camera = fakeCamera(); camera.aspect = 1.6;
  const player = { id: 'local', body: makeBody({ halfWidth: P.halfWidth, height: P.height }), yaw: 0.3, pitch: 0 };
  player.body.pos.x = 50; player.body.pos.y = 30; player.body.pos.z = 50;
  const rushes = [];
  const game = {
    config: CONFIG, bus: new Events(), mode: 'play', layer: 'office', settings: { sensitivity: 1 },
    renderer: { camera }, localPlayer: player, input: fakeInput(),
    office: {
      seat: { ...SEAT },
      monitor: { x: 104.5, y: 31.2, z: 202.6, w: 0.96, h: 0.6, normal: { x: 0, y: 0, z: 1 } },
      bounds: BOUNDS, stand: { ...STAND }, things: [CHAIR],
      ground: { boxes: [], get: (x, y, z) => (x < 100 || x >= 112 || z < 200 || z >= 210 || y < 30 || y >= 33 ? STONE : 0) },
      haunt: { rush(seconds) { rushes.push(seconds); return Promise.resolve(); } },
    },
    rushes, postures: [],
  };
  game.input.enabled = false; game.input.locked = false;
  game.cinema = createCinema(game);
  game.walker = createWalker(game);
  game.bus.on('office:posture', e => game.postures.push(e.posture));
  return game;
}
const camAt = game => { const c = game.renderer.camera; return { x: c.position.x, y: c.position.y, z: c.position.z, yaw: c.rotation.y, pitch: c.rotation.x, fov: c.fov }; };
// main.js's frame: the cinema, then the walker. Returns the largest step the camera took in one frame.
function run(game, seconds, each) {
  let last = camAt(game), jump = 0, turn = 0;
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    if (each) each(i);
    game.cinema.update(DT);
    game.walker.update(DT);
    game.input.endFrame();
    const c = camAt(game);
    jump = Math.max(jump, Math.hypot(c.x - last.x, c.y - last.y, c.z - last.z));
    turn = Math.max(turn, Math.abs(wrapAngle(c.yaw - last.yaw)), Math.abs(c.pitch - last.pitch));
    last = c;
  }
  return { jump, turn };
}
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
async function standing() {
  const game = makeGame();
  run(game, 0.1);
  const up = game.walker.standUp();
  run(game, STAND_SECONDS + 0.1);
  await up;
  return game;
}
const flip = (game, next) => { const prev = game.layer; game.layer = next; game.bus.emit('layer', { layer: next, prev }); };

test('standing up: the view rises out of the chair to the place to stand in 0.7 s, and never snaps', async () => {
  const game = makeGame(), cin = game.cinema, w = game.walker;
  run(game, 0.1);
  assert.ok(cin.drivesCamera && !cin.afoot);
  let up = false;
  w.standUp().then(() => { up = true; });
  assert.ok(cin.active, 'the rise is a cinema move');
  const a = run(game, 0.35);
  const mid = camAt(game);
  assert.ok(mid.y > SEAT.y + 0.05 && mid.y < 30 + EYE - 0.05 && mid.x > SEAT.x + 0.1, 'half way up and over: ' + JSON.stringify(mid));
  assert.ok(cin.drivesCamera && !up);
  const b = run(game, 0.45);
  await flush();
  assert.ok(up && !cin.active && cin.afoot && !cin.drivesCamera, 'on your feet: the walker has the camera');
  const c = camAt(game);
  assert.ok(near(c.x, STAND.x) && near(c.y, 30 + EYE) && near(c.z, STAND.z) && near(c.yaw, 0) && near(c.pitch, 0) && near(c.fov, CONFIG.render.fov), JSON.stringify(c));
  // 0.9 m in 0.7 s, eased: at most a few centimetres a frame (a snap would be the better part of a metre)
  assert.ok(Math.max(a.jump, b.jump) < 0.05 && Math.max(a.turn, b.turn) < 0.03, 'no snap: ' + JSON.stringify([a, b]));
  // and walking is the walker's: the cinema leaves the camera alone
  const d = run(game, 1, () => { game.input.keys.KeyW = true; });
  assert.ok(camAt(game).z < STAND.z - 1.5 && d.jump < 0.05);
});

test('sitting down: from wherever you stand the view settles into the chair, looking at the screen', async () => {
  const game = await standing(), cin = game.cinema, w = game.walker;
  w.yaw = 2.2; w.pitch = -0.4;                 // looking back over your shoulder, down at the chair
  run(game, 0.2);
  let down = false;
  w.sitDown().then(() => { down = true; });
  assert.ok(cin.active && cin.drivesCamera && !cin.afoot, 'the cinema has the camera back at once');
  const a = run(game, 0.4);
  assert.equal(w.posture, 'standing', 'until you are in the chair');
  const b = run(game, 0.4);
  await flush();
  assert.ok(down && w.posture === 'seated' && !cin.active);
  const c = camAt(game);
  assert.ok(near(c.x, SEAT.x) && near(c.y, SEAT.y) && near(c.z, SEAT.z) && near(c.yaw, SEAT.yaw) && near(c.pitch, SEAT.pitch), 'phase 3\'s seated view: ' + JSON.stringify(c));
  // the head comes round 126 degrees in about half a second: quick, but a turn, not a cut
  assert.ok(Math.max(a.jump, b.jump) < 0.05 && Math.max(a.turn, b.turn) < 0.15, 'no snap: ' + JSON.stringify([a, b]));
  assert.deepEqual(game.postures, ['standing', 'seated']);
  // seated look works again (a pointer-locked mouse, as the dive can hold one)
  game.input.enabled = true; game.input.locked = true;
  game.input.lookDelta.x = -100;
  run(game, DT);
  assert.ok(near(camAt(game).yaw, 0.22), 'the seated look is the cinema\'s again');
});

test('a sit-down from across the room takes longer, in proportion, and still ends in the chair', async () => {
  const game = await standing(), w = game.walker;
  w.yaw = -Math.PI / 2;
  run(game, 3, () => { game.input.keys.KeyW = true; });      // to the far side
  game.input.keys.KeyW = false;
  assert.ok(w.pos.x > 110);
  let down = false;
  w.sitDown().then(() => { down = true; });
  const a = run(game, 0.9);
  await flush();
  assert.ok(!down, 'not in 0.7 s from 6 m away');
  const b = run(game, 1.2);
  await flush();
  assert.ok(down && near(camAt(game).x, SEAT.x) && near(camAt(game).z, SEAT.z));
  assert.ok(Math.max(a.jump, b.jump) < 0.2, 'eased all the way: ' + Math.max(a.jump, b.jump).toFixed(3));
});

test('look and lookAt turn the standing view: the walker\'s own yaw and pitch', async () => {
  const game = await standing(), cin = game.cinema, w = game.walker;
  let done = false;
  cin.look(1.2, 0.3, 0.5).then(() => { done = true; });
  assert.ok(cin.active && !cin.drivesCamera);
  const z0 = w.pos.z;
  const a = run(game, 0.45, () => { game.input.keys.KeyW = true; game.input.lookDelta.x = 40; });
  game.input.keys.KeyW = false;
  const a2 = run(game, 0.15);
  await flush();
  assert.ok(done && near(w.yaw, 1.2) && near(w.pitch, 0.3), 'turned: ' + w.yaw + ', ' + w.pitch);
  assert.ok(near(camAt(game).yaw, 1.2) && near(camAt(game).pitch, 0.3), 'and shown');
  assert.ok(near(w.pos.z, z0, 0.03), 'no walking while the cinema moves');
  assert.ok(Math.max(a.turn, a2.turn) < 0.08, 'smoothly: ' + Math.max(a.turn, a2.turn));
  // lookAt aims from the walker's eye
  const door = { x: 112, y: 31.2, z: 203.6 };
  await Promise.all([cin.lookAt(door, 0.4), (run(game, 0.5), null)]);
  assert.ok(near(w.yaw, -Math.PI / 2, 0.01) && w.pitch < 0 && w.pitch > -0.1, 'facing the door: ' + w.yaw + ', ' + w.pitch);
  assert.ok(near(game.localPlayer.yaw, 0.3), 'the island player is left alone');
});

test('a move asked for while you get up waits for you to be up, then turns the standing view', async () => {
  const game = makeGame(), cin = game.cinema, w = game.walker;
  run(game, 0.1);
  let up = false, looked = false;
  w.standUp().then(() => { up = true; });
  run(game, 0.2);
  cin.look(-1, 0, 0.4).then(() => { looked = true; });
  run(game, 0.3);
  await flush();
  assert.ok(!up && !looked && cin.active, 'the rise carries on');
  run(game, 0.3);
  await flush();
  assert.ok(up && !looked && cin.afoot, 'up first');
  assert.ok(near(camAt(game).x, STAND.x) && near(camAt(game).y, 30 + EYE), 'all the way up');
  run(game, 0.5);
  await flush();
  assert.ok(looked && near(w.yaw, -1), 'then the look, on the walker');
});

test('the dive: faster, with a kick of the field of view, and haunt.rush is told', async () => {
  const game = makeGame(), cin = game.cinema, fov0 = CONFIG.render.fov;
  run(game, 0.1);
  let covered = false;
  assert.equal(cin.diving, false);
  cin.dollyIntoMonitor(1.2).then(() => { covered = true; });
  assert.deepEqual(game.rushes, [1.2]);
  assert.equal(cin.diving, true, 'a dive is under way from its first moment');
  let widest = 0, z0 = camAt(game).z;
  const speeds = [];
  for (let i = 0; i < 12; i++) {
    run(game, 0.1);
    const c = camAt(game);
    widest = Math.max(widest, c.fov);
    speeds.push(z0 - c.z); z0 = c.z;
  }
  await flush();
  assert.ok(widest > fov0 + 5 && widest < fov0 + 10, 'the kick: ' + widest.toFixed(1) + ' from ' + fov0);
  assert.ok(covered && cin.covered, 'the paint holds at the end');
  const c = camAt(game), m = game.office.monitor;
  assert.ok(c.z - m.z < 0.6 && c.fov < fov0, 'at the screen, narrowed: ' + JSON.stringify(c));
  assert.ok(speeds[10] > speeds[2] && speeds[11] > speeds[1], 'it gathers speed: ' + speeds.map(v => v.toFixed(3)).join(' '));
  // diving until the story flips; with no flip, until the held paint has cleared by itself
  assert.equal(cin.diving, true);
  run(game, 3.6);
  assert.ok(!cin.diving, 'no flip came: the dive is over once its paint has gone');
  run(game, 1.6);
  assert.ok(!cin.active && near(camAt(game).z, SEAT.z) && near(camAt(game).fov, fov0), 'and the view has pulled back out to the chair: ' + JSON.stringify(camAt(game)));
  // the pure curves
  assert.ok(diveEase(0) === 0 && diveEase(1) === 1 && diveEase(0.5) < 0.5, 'slow off the mark');
  assert.ok(diveKick(0) === 0 && near(diveKick(0.5), 0) && near(diveKick(1), 0) && diveKick(0.25) > 8, 'the kick comes and goes');
  // a default dive is a short one
  const g2 = makeGame();
  let done2 = false;
  g2.cinema.dollyIntoMonitor().then(() => { done2 = true; });
  run(g2, 1.3);
  await flush();
  assert.ok(done2 && g2.rushes[0] === 1.2);
});

test('the dive only starts from the chair: on your feet you are sat down first, without the cinema ever letting go', async () => {
  const game = await standing(), cin = game.cinema, w = game.walker;
  w.yaw = Math.PI;
  run(game, 1, () => { game.input.keys.KeyW = true; });        // a couple of metres from the desk
  game.input.keys.KeyW = false;
  assert.ok(w.pos.z > STAND.z + 1.5);
  let covered = false, idle = 0, sawChair = false, jump = 0;
  cin.dollyIntoMonitor(1.2).then(() => { covered = true; });
  assert.equal(game.rushes.length, 0, 'no rush yet: you are still across the room');
  for (let i = 0; i < 60 * 3; i++) {
    const r = run(game, DT);
    jump = Math.max(jump, r.jump);
    if (!cin.active) idle++;
    const c = camAt(game);
    if (near(c.x, SEAT.x, 0.01) && near(c.y, SEAT.y, 0.01) && near(c.z, SEAT.z, 0.01)) sawChair = true;
    if (covered) break;
    await flush();
  }
  assert.ok(covered && cin.covered, 'it ends under the paint like any dive');
  assert.ok(sawChair, 'by way of the chair');
  assert.equal(idle, 0, 'the cinema was active from the sit-down into the dive');
  assert.equal(game.rushes.length, 1);
  assert.ok(jump < 0.2, 'no snap: ' + jump.toFixed(3));
  assert.equal(w.posture, 'standing', 'the walker is carried: it is seated when the story flips or the paint clears');
  assert.equal(cin.diving, true);
  flip(game, 'game');
  assert.equal(w.posture, 'seated');
  assert.equal(cin.diving, false, 'the flip ends the dive');
  assert.deepEqual(game.postures, ['standing', 'seated']);
});

test('seat() while you are on your feet sits you down (the story\'s way), and the walker follows', async () => {
  const game = await standing(), cin = game.cinema, w = game.walker;
  let ok = false;
  cin.seat().then(() => { ok = true; });
  assert.ok(cin.drivesCamera && cin.active);
  run(game, 1);
  await flush();
  assert.ok(ok && w.posture === 'seated' && near(camAt(game).x, SEAT.x) && near(camAt(game).pitch, SEAT.pitch));
});

test('a layer flip while you are on your feet: the cinema has the camera again and the walker is in the chair', async () => {
  const game = await standing(), cin = game.cinema, w = game.walker;
  run(game, 0.5, () => { game.input.keys.KeyW = true; });
  game.input.keys.KeyW = false;
  flip(game, 'game');
  assert.ok(!cin.afoot && w.posture === 'seated');
  run(game, 0.1);
  assert.ok(!cin.drivesCamera, 'the game layer\'s camera is the controller\'s');
  flip(game, 'office');
  run(game, DT);
  assert.ok(cin.drivesCamera && camAt(game).z - game.office.monitor.z < 0.6, 'back from the game: at the screen, as ever');
  run(game, 3);
  assert.ok(near(camAt(game).z, SEAT.z), 'and pulled out to the chair');
  // and you can get up again
  const up = w.standUp();
  run(game, 0.8);
  await up;
  assert.ok(cin.afoot && near(camAt(game).y, 30 + EYE));
});

test('a flip during the rise ends it: nobody is left on their feet in the island', async () => {
  const game = makeGame(), cin = game.cinema, w = game.walker;
  run(game, 0.1);
  let up = false;
  w.standUp().then(() => { up = true; });
  run(game, 0.3);
  flip(game, 'game');
  run(game, 1);
  await flush();
  assert.ok(up && !cin.afoot && w.posture === 'seated' && !cin.active);
});

test('paused on your feet: the camera stays where you stand', async () => {
  const game = await standing();
  run(game, 0.4, () => { game.input.keys.KeyW = true; });
  const at = camAt(game);
  game.mode = 'paused';
  const r = run(game, 1, () => { game.input.keys.KeyW = true; game.input.lookDelta.x = 50; });
  assert.ok(r.jump === 0 && r.turn === 0);
  assert.deepEqual(camAt(game), at);
});

test('the dive asks for the pointer only where a browser would give it: inside a gesture, or where none is needed', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const ua = { isActive: false };
  Object.defineProperty(globalThis, 'navigator', { value: { userActivation: ua }, configurable: true, writable: true });
  try {
    const dive = needsGesture => {
      const game = makeGame();
      let asked = 0;
      game.input.locked = false; game.input.needsGesture = needsGesture; game.input.requestLock = () => { asked++; };
      run(game, 0.1);
      game.cinema.dollyIntoMonitor(0.5);
      return asked;
    };
    assert.equal(dive(true), 0, 'a real lock, and no gesture (Play pulled you in by itself): not asked, so not refused');
    assert.equal(dive(false), 1, 'drag-look needs no gesture: the "lock" is taken for the game');
    ua.isActive = true;
    assert.equal(dive(true), 1, 'the click on Play is the gesture');
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had); else delete globalThis.navigator;
  }
});
