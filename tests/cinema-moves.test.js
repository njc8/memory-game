// Lane C: the story camera (src/office/cinema.js) in node. A fake office and camera, the real bus and
// player body; the wipes run their timing without a canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinema, monitorView, seatedLook, anglesTo, wrapAngle, leanPush, SEATED_LOOK, SEATED_EYE, LEAN } from '../src/office/cinema.js';
import { CONFIG } from '../src/config.js';
import { makeBody } from '../src/player/physics.js';
import { Events } from '../src/core/events.js';
import { fakeCamera } from './player-helpers.mjs';

const DT = 1 / 60;
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;

function makeGame({ layer = 'office' } = {}) {
  const P = CONFIG.player;
  const camera = fakeCamera(); camera.aspect = 1.6;
  const player = { id: 'local', body: makeBody({ halfWidth: P.halfWidth, height: P.height }), yaw: 0.3, pitch: 0, sprinting: false };
  player.body.pos.x = 100.5; player.body.pos.y = 30; player.body.pos.z = 80.5;
  const game = {
    config: CONFIG, bus: new Events(), mode: 'play', layer, settings: { sensitivity: 1 },
    renderer: { camera },
    office: {
      seat: { x: 6, y: 1.75, z: 7.2, yaw: 0, pitch: -0.12 },
      monitor: { x: 6, y: 1.55, z: 6.4, w: 0.56, h: 0.34, normal: { x: 0, y: 0, z: 1 } },
      blinds: { x: 6, y: 2.2, z: 11 },
    },
    localPlayer: player,
    places: { meadowDesk: { x: 120.5, y: 31, z: 90.5, yaw: 1.2 } },
    input: { enabled: false, locked: false, lookDelta: { x: 0, y: 0 } },
  };
  return game;
}
// what main.js does when the story sets game.layer
function flip(game, next) { const prev = game.layer; game.layer = next; game.bus.emit('layer', { layer: next, prev }); }
function run(cin, seconds) { for (let i = 0, n = Math.round(seconds / DT); i < n; i++) cin.update(DT); }
const camOf = game => game.renderer.camera;
const camAtOf = game => { const c = game.renderer.camera.position; return [c.x, c.y, c.z]; };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test('monitorView: the screen just fills the view, and the normal is turned towards the chair', () => {
  const m = { x: 0, y: 1, z: 0, w: 0.56, h: 0.34, normal: { x: 0, y: 0, z: -1 } };   // pointing into the screen
  const v = monitorView(m, { fov: 60, aspect: 1.6, toward: { x: 0, y: 1, z: 2 } });
  assert.ok(v.z > 0, 'the eye is on the chair side');
  const t = Math.tan(30 * Math.PI / 180);
  // the screen's half height and half width seen from there are at least the view's own
  assert.ok(m.h / 2 >= v.dist * t * 0.999 && m.w / 2 >= v.dist * t * 1.6 * 0.999, 'screen covers the view');
  assert.ok(near(v.yaw, 0) && near(v.pitch, 0), 'looking straight at it');
  const a = anglesTo({ x: 0, y: 0, z: 0 }, { x: -1, y: 0, z: -1 });
  assert.ok(near(a.yaw, Math.PI / 4));
});

test('seatedLook: a drag stays within range, and a view left outside by a move only comes home', () => {
  assert.equal(seatedLook(0, 2, -1, 1), 1);
  assert.equal(seatedLook(0.5, -3, -1, 1), -1);
  assert.equal(seatedLook(2.8, 0.3, -1, 1), 2.8, 'never pushed further out');
  assert.ok(near(seatedLook(2.8, -0.3, -1, 1), 2.5), 'a drag back towards the desk works');
});

test('the camera starts in the chair, and drag look stays within about 110 degrees of the desk', () => {
  const game = makeGame(), cin = createCinema(game);
  cin.update(DT);
  const cam = camOf(game), s = game.office.seat;
  assert.ok(cin.drivesCamera && near(cam.position.x, s.x) && near(cam.position.y, s.y) && near(cam.position.z, s.z));
  assert.ok(near(cam.rotation.y, s.yaw) && near(cam.rotation.x, s.pitch));
  // a pointer-locked mouse (the dolly can hold one): a long drag left stops at the edge of the range
  game.input.enabled = true; game.input.locked = true;
  for (let i = 0; i < 30; i++) { game.input.lookDelta.x = -200; cin.update(DT); }
  assert.ok(near(cam.rotation.y, s.yaw + SEATED_LOOK.yaw), 'yaw ' + cam.rotation.y);
  for (let i = 0; i < 30; i++) { game.input.lookDelta.y = 300; cin.update(DT); }
  assert.ok(near(cam.rotation.x, s.pitch - SEATED_LOOK.down), 'pitch ' + cam.rotation.x);
  assert.equal(game.localPlayer.body.pos.x, 100.5, 'the island player keeps its place');
});

test('look and lookAt turn smoothly, resolve when done, and a new move takes over without a snap', async () => {
  const game = makeGame(), cin = createCinema(game);
  cin.update(DT);
  let done = false;
  cin.lookAt(game.office.blinds, 1).then(() => { done = true; });
  assert.ok(cin.active);
  run(cin, 0.5);
  const mid = camOf(game).rotation.y;
  assert.ok(Math.abs(wrapAngle(mid)) > 0.3 && Math.abs(wrapAngle(mid)) < Math.PI - 0.3, 'half way round ' + mid);
  // the blinds are behind: a new look takes over from where the head is
  let second = false;
  cin.look(0, -0.12, 0.6).then(() => { second = true; });
  await Promise.resolve();
  assert.ok(done, 'the first move resolves when taken over');
  cin.update(DT);
  assert.ok(Math.abs(wrapAngle(camOf(game).rotation.y - mid)) < 0.1, 'no snap');
  run(cin, 0.7);
  await Promise.resolve();
  assert.ok(second && !cin.active && near(camOf(game).rotation.y, 0));
});

test('dolly into the monitor, flip, paint reveal: the screen is covered across the flip', async () => {
  const game = makeGame(), cin = createCinema(game);
  cin.update(DT);
  let covered = false;
  cin.dollyIntoMonitor(1.6).then(() => { covered = true; });
  run(cin, 0.6);
  assert.equal(cin.wipeState && cin.wipeState.phase, 'wait', 'no paint at the start of the dive');
  run(cin, 1.1);
  await flush();
  assert.ok(covered, 'resolves once the paint covers the screen');
  assert.equal(cin.wipeState.phase, 'hold');
  const cam = camOf(game), m = game.office.monitor;
  assert.ok(cam.position.z > m.z && cam.position.z - m.z < 0.4, 'right at the screen: ' + cam.position.z);
  assert.ok(cam.fov < CONFIG.render.fov, 'narrowed a little');
  // the story flips the layer under the paint, then reveals it
  flip(game, 'game');
  cin.update(DT);
  assert.ok(!cin.drivesCamera && cin.covered, 'the game camera is the controller\'s; still covered');
  let revealed = false;
  cin.wipe('paint', 1).then(() => { revealed = true; });
  assert.ok(cin.active);
  run(cin, 1.1);
  await Promise.resolve();
  assert.ok(revealed && !cin.active && cin.wipeState === null);
});

test('a held cover never stays: it reveals by itself if nobody asks', async () => {
  const game = makeGame(), cin = createCinema(game);
  let cleared = false;
  const w = cin.wipe('paper', 1, { hold: true });
  w.then(() => { cleared = true; });
  run(cin, 0.6);
  assert.ok(cin.covered);
  run(cin, 3.5);
  await Promise.resolve();
  assert.ok(cleared && !cin.active);
});

test('a plain wipe covers, calls onCovered once, then clears', async () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game);
  let at = -1, t = 0;
  const w = cin.wipe('paper', 1.2, { onCovered: () => { at = t; } });
  let coveredP = false; w.covered.then(() => { coveredP = true; });
  for (let i = 0; i < 90; i++) { t += DT; cin.update(DT); await Promise.resolve(); }
  assert.ok(coveredP && at > 0.45 && at < 0.65, 'covered at ' + at);
  assert.ok(!cin.active);
});

test('back from the game: the flip lands on the screen, pullOut returns to the chair', async () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game);
  flip(game, 'office');
  cin.update(DT);
  const cam = camOf(game), m = game.office.monitor, s = game.office.seat;
  assert.ok(cin.drivesCamera && cam.position.z - m.z < 0.4, 'at the screen');
  let back = false;
  cin.pullOut(1.2).then(() => { back = true; });
  run(cin, 1.3);
  await Promise.resolve();
  assert.ok(back && near(cam.position.z, s.z) && near(cam.rotation.y, s.yaw) && near(cam.fov, CONFIG.render.fov));
});

test('back from the game the screen fills the view exactly, at the plain field of view', () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game);
  flip(game, 'office');
  cin.update(DT);
  const cam = camOf(game), fov = CONFIG.render.fov;
  const want = monitorView(game.office.monitor, { fov, aspect: 1.6, fill: 1, toward: cin.view });
  assert.ok(near(cam.fov, fov), 'no narrowed view to widen again on the way back: ' + cam.fov);
  assert.ok(near(cam.position.x, want.x) && near(cam.position.y, want.y) && near(cam.position.z, want.z), 'edge for edge');
  assert.ok(near(cam.rotation.y, want.yaw) && near(cam.rotation.x, want.pitch));
});

test('leanPush: still at both ends, most of it late, never more than all of it', () => {
  assert.equal(leanPush(0), 0);
  assert.ok(leanPush(1) < 1e-12);
  const peak = Math.pow(0.5, 1 / LEAN.late);
  assert.ok(near(leanPush(peak), 1), 'all of it at ' + peak.toFixed(2));
  assert.ok(peak > 0.6 && peak < 0.85, 'late in the move');
  for (let k = 0; k <= 1; k += 0.01) assert.ok(leanPush(k) >= 0 && leanPush(k) <= 1 + 1e-12);
  // the slope is nothing at the start and at the end: no jolt as the push starts or as it settles
  const e = 1e-4;
  assert.ok(leanPush(e) / e < 1e-3 && leanPush(1 - e) / e < 1e-2);
});

test('leanBack: from the screen into the chair, the chair pushed back past its rest and settling, no zoom, no jump', async () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game);
  flip(game, 'office');
  cin.update(DT);
  const cam = camOf(game), s = game.office.seat, fov0 = cam.fov;
  let back = false, t = 0, past = 0, step = 0, first = -1, last = 0, dv = 0, prevV = 0;
  const frames = [];
  cin.leanBack(1.8).then(() => { back = true; });
  let prev = { ...cam.position };
  while (!back && t < 3) {
    cin.update(DT); t += DT;
    await Promise.resolve();
    const p = cam.position, d = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    if (first < 0) first = d;
    last = d;
    step = Math.max(step, d);
    dv = Math.max(dv, Math.abs(d - prevV)); prevV = d;
    past = Math.max(past, p.z - s.z);                // behind the chair's rest view (the screen is at -z)
    frames.push(cam.fov);
    prev = { x: p.x, y: p.y, z: p.z };
  }
  assert.ok(back && t > 1.75 && t < 1.85, 'about 1.8 s: ' + t.toFixed(2));
  assert.ok(near(cam.position.x, s.x) && near(cam.position.y, s.y) && near(cam.position.z, s.z), 'in the chair');
  assert.ok(near(cam.rotation.y, s.yaw) && near(cam.rotation.x, s.pitch), 'at the rest view');
  assert.ok(frames.every(f => near(f, fov0)) && near(fov0, CONFIG.render.fov), 'the field of view never changes');
  assert.ok(past > 0.03 && past < 0.07, 'pushed back ' + past.toFixed(3) + ' m past the rest view, then settled');
  assert.ok(step < 0.02, 'no frame moves more than 2 cm: ' + step.toFixed(4));
  assert.ok(first < 1e-3 && last < 1e-3, 'still as it starts and as it settles: ' + first.toFixed(5) + ' ' + last.toFixed(5));
  assert.ok(dv < 0.001, 'no jolt from one frame to the next: ' + dv.toFixed(5));
  assert.ok(!cin.active);
  run(cin, 2);
  assert.ok(near(cam.position.z, s.z), 'no pull out by itself after it');
});

test('seat() in the chair already at its rest view is no move: nothing waits on the camera', async () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game);
  flip(game, 'office');
  cin.leanBack(1.8);
  run(cin, 2);
  assert.ok(!cin.active);
  let ok = false;
  cin.seat().then(() => { ok = true; });
  assert.ok(!cin.active, 'not a move');
  await Promise.resolve();
  assert.ok(ok);
  // turned away from the rest view (a drag), it glides back as ever
  cin.view.yaw += 0.3;
  cin.seat(null, 0.5);
  assert.ok(cin.active);
  run(cin, 0.6);
  assert.ok(near(camOf(game).rotation.y, game.office.seat.yaw));
});

test('leanBack in the game layer, or with nothing to lean back from, settles at once', async () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game);
  let ok = false;
  cin.leanBack(1.8).then(() => { ok = true; });
  await Promise.resolve();
  assert.ok(ok && !cin.active);
});

test('a flip to the office with no pullOut pulls out by itself', () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game);
  flip(game, 'office');
  run(cin, 3.5);
  assert.ok(near(camOf(game).position.z, game.office.seat.z));
});

test('in the game layer a scripted look turns the player itself', async () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game), p = game.localPlayer;
  let ok = false;
  cin.look(-1, 0.2, 0.5).then(() => { ok = true; });
  assert.ok(!cin.drivesCamera && cin.active);
  run(cin, 0.6);
  await Promise.resolve();
  assert.ok(ok && near(p.yaw, -1) && near(p.pitch, 0.2));
});

test('the ending: the story puts you on the chair\'s spot, you stand up and walk from there', async () => {
  const game = makeGame({ layer: 'game' }), cin = createCinema(game), p = game.localPlayer;
  const spot = { x: 118.5, y: 31, z: 92.5, yaw: 1.2 };          // behind the meadow desk, as story.js puts you
  p.body.pos.x = spot.x; p.body.pos.y = spot.y; p.body.pos.z = spot.z; p.yaw = spot.yaw; p.pitch = 0;
  let up = false;
  cin.stand(1.4).then(() => { up = true; });
  assert.ok(cin.drivesCamera, 'sitting there as the view arrives');
  cin.update(DT);
  assert.ok(near(camOf(game).position.y, spot.y + SEATED_EYE, 0.05));
  run(cin, 0.7);
  assert.ok(camOf(game).position.y > spot.y + SEATED_EYE + 0.15, 'rising');
  run(cin, 0.8);
  await Promise.resolve();
  assert.ok(up && !cin.drivesCamera, 'the controller has the body again');
  assert.ok(near(p.body.pos.y, spot.y, 1e-6), 'on the meadow: ' + p.body.pos.y);
  assert.ok(Math.hypot(p.body.pos.x - spot.x, p.body.pos.z - spot.z) < 0.4, 'a small step back from the desk');
  assert.ok(near(p.yaw, spot.yaw, 1e-6) && Math.abs(p.pitch) < 0.12);
});

test('paused: moves wait', () => {
  const game = makeGame(), cin = createCinema(game);
  cin.update(DT);
  cin.look(1, 0, 0.5);
  game.mode = 'paused';
  run(cin, 1);
  assert.ok(cin.active && near(camOf(game).rotation.y, 0));
  game.mode = 'play';
  run(cin, 0.6);
  assert.ok(!cin.active && near(camOf(game).rotation.y, 1));
});

test('without an office the chair falls back to the island spawn', () => {
  const game = makeGame(); game.office = null; game.world = { spawn: { x: 128.5, y: 40, z: 120.5, yaw: 0.5 } };
  const cin = createCinema(game);
  cin.update(DT);
  assert.ok(near(camOf(game).position.x, 128.5) && near(camOf(game).position.y, 40 + SEATED_EYE));
  let ok = false;
  cin.dollyIntoMonitor(0.5).then(() => { ok = true; });
  run(cin, 1);
  return Promise.resolve().then(() => Promise.resolve()).then(() => assert.ok(ok));
});

test('the ending without a cut: after the peel the flip keeps the chair, and standing lands on the meadow', async () => {
  const game = makeGame(), cin = createCinema(game), p = game.localPlayer;
  // the office stands in island coordinates: its floor is the meadow's ground (y 31 here, stone below)
  game.office.seat = { x: 120.5, y: 31 + SEATED_EYE, z: 90.5, yaw: 0.4, pitch: -0.05 };
  game.office.state = { peel: 1, placed: true };
  game.world = { get: (x, y) => (y < 31 ? 3 : 0) };
  const cin2 = createCinema(game);
  cin2.update(DT);
  const before = camAtOf(game);
  // the story flips to the game and puts the player somewhere else; the chair view stays
  p.body.pos.x = 118; p.body.pos.y = 31; p.body.pos.z = 92;
  flip(game, 'game');
  cin2.update(DT);
  assert.ok(cin2.drivesCamera, 'still in the chair');
  assert.deepEqual(camAtOf(game), before, 'no cut');
  let up = false;
  cin2.stand(1.2).then(() => { up = true; });
  run(cin2, 1.3);
  await Promise.resolve();
  assert.ok(up && !cin2.drivesCamera);
  assert.ok(near(p.body.pos.y, 31, 1e-6), 'feet on the meadow: ' + p.body.pos.y);
  assert.ok(Math.hypot(p.body.pos.x - 120.5, p.body.pos.z - 90.5) < 0.4, 'where the chair was');
  void cin;
});

test('the ending: up out of the chair, then out from behind the desk to the spot the story gives, no cut', async () => {
  const game = makeGame(), p = game.localPlayer;
  game.office.seat = { x: 120.5, y: 31 + SEATED_EYE, z: 90.5, yaw: 0, pitch: -0.05 };
  game.office.state = { peel: 1, placed: true };
  game.world = { get: (x, y) => (y < 31 ? 3 : 0) };
  const cin = createCinema(game);
  cin.update(DT);
  flip(game, 'game');
  cin.update(DT);
  const to = { x: 122.1, z: 90.5, yaw: 0.2 };
  let up = false, last = camAtOf(game), jump = 0, sideAtTop = null;
  const standY = 31 + CONFIG.player.eye;
  cin.stand(3.2, to).then(() => { up = true; });
  for (let i = 0, n = Math.round(3.3 / DT); i < n; i++) {
    cin.update(DT);
    const c = camAtOf(game);
    jump = Math.max(jump, Math.hypot(c[0] - last[0], c[1] - last[1], c[2] - last[2]));
    if (sideAtTop === null && c[1] >= standY - 0.03) sideAtTop = c[0] - 120.5;
    last = c;
  }
  await Promise.resolve();
  assert.ok(up && !cin.drivesCamera);
  assert.ok(jump < 0.05, 'no cut: the largest step in a frame was ' + jump.toFixed(3) + ' m');
  assert.ok(near(p.body.pos.x, to.x, 1e-6) && near(p.body.pos.z, to.z, 1e-6) && near(p.body.pos.y, 31, 1e-6), JSON.stringify(p.body.pos));
  assert.ok(near(p.yaw, 0.2, 1e-6), 'turned to the spot\'s yaw');
  assert.ok(sideAtTop < 0.9, 'up out of the chair before stepping out: ' + sideAtTop.toFixed(2));
});

test('the chair left in the meadow stands up by itself if the story never asks', () => {
  const game = makeGame(), p = game.localPlayer;
  game.office.state = { peel: 1, placed: true };
  game.world = { get: (x, y) => (y < 1 ? 3 : 0) };
  game.office.seat = { x: 6, y: 1 + SEATED_EYE, z: 7.2, yaw: 0, pitch: 0 };
  const cin = createCinema(game);
  cin.update(DT);
  flip(game, 'game');
  run(cin, 6.5);
  assert.ok(!cin.drivesCamera && near(p.body.pos.y, 1, 1e-6));
});
