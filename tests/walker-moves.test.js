// Lane C: the office walker (src/office/walker.js) in node. A fake room, cinema, input and camera; the
// real bus, physics and blocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWalker, rayBox, pickThing, viewDir, keepInside, mayStandUp, standsYouUp, isTyping, fallbackRoom, besideSeat,
  EYE, WALK_SPEED, REACH, STEP_LENGTH, USE_EVERY, STAND_SECONDS, STAND_KEYS,
} from '../src/office/walker.js';
import { CONFIG } from '../src/config.js';
import { World } from '../src/world/world.js';
import { BLOCK } from '../src/world/blocks.js';
import { makeBody } from '../src/player/physics.js';
import { Events } from '../src/core/events.js';
import { fakeCamera, fakeInput } from './player-helpers.mjs';

const DT = 1 / 60;
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const STONE = BLOCK.stone.id;

// A room 10 by 8 blocks, 3 high, floor at y 30, in island coordinates: x 100..110, z 200..208.
const BOUNDS = { x0: 100, z0: 200, x1: 110, z1: 208, floorY: 30, ceilY: 33 };
const shell = (b = BOUNDS) => ({
  boxes: [],
  get: (x, y, z) => (x < b.x0 || x >= b.x1 || z < b.z0 || z >= b.z1 || y < b.floorY || y >= b.ceilY ? STONE : 0),
});
const box = (id, kind, x0, y0, z0, x1, y1, z1) => ({ id, kind, x0, y0, z0, x1, y1, z1 });

// The cinema as the walker sees it: rise() and settle() run for their seconds and hand the camera over.
function fakeCinema() {
  const cin = {
    view: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, calls: [], held: false,
    drivesCamera: true, move: null,
    get active() { return !!this.move || this.held; },
    rise(to, seconds) { this.calls.push(['rise', to, seconds]); this.move = { t: 0, dur: seconds, to, then: 'afoot' }; return Promise.resolve(); },
    settle(seconds) { this.calls.push(['settle', seconds]); this.drivesCamera = true; this.move = { t: 0, dur: seconds, to: this.rest, then: 'seated' }; return Promise.resolve(); },
    update(dt) {
      const m = this.move;
      if (!m) return;
      m.t += dt;
      if (m.t < m.dur) return;
      this.move = null;
      Object.assign(this.view, m.to);
      if (m.then === 'afoot') this.drivesCamera = false;
    },
  };
  return cin;
}

function makeGame({ things = [], ground = shell(), cinema = fakeCinema(), stand = { x: 105.5, y: 30, z: 205.5, yaw: 0 } } = {}) {
  const seat = { x: 104.5, y: 31.18, z: 205.5, yaw: 0, pitch: -0.03 };
  const game = {
    config: CONFIG, bus: new Events(), mode: 'play', layer: 'office', settings: { sensitivity: 1 },
    renderer: { camera: fakeCamera() },
    input: fakeInput(),
    office: { seat, bounds: BOUNDS, ground, things, stand },
    cinema,
    heard: [],
  };
  if (cinema && cinema.view) { cinema.rest = { ...seat }; Object.assign(cinema.view, seat); }
  for (const type of ['office:posture', 'office:use', 'office:step', 'office:target']) game.bus.on(type, e => game.heard.push([type, e]));
  game.walker = createWalker(game);
  return game;
}
const heard = (game, type) => game.heard.filter(h => h[0] === type).map(h => h[1]);
// main.js's frame, as far as the walker goes: the cinema, the walker, the end of the input's frame
function run(game, seconds, each) {
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    if (each) each(i);
    if (game.cinema && game.cinema.update) game.cinema.update(DT);
    game.walker.update(DT);
    game.input.endFrame();
  }
}
async function standing(opts) {
  const game = makeGame(opts);
  const up = game.walker.standUp();
  run(game, STAND_SECONDS + 0.1);
  await up;
  return game;
}
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

// ---------------------------------------------------------------- the pure parts
test('viewDir: the Player convention, yaw 0 looks down -z', () => {
  const f = viewDir(0, 0);
  assert.ok(near(f.x, 0) && near(f.y, 0) && near(f.z, -1));
  const l = viewDir(Math.PI / 2, 0);
  assert.ok(near(l.x, -1) && near(l.z, 0), 'yaw +90 degrees looks down -x');
  assert.ok(near(viewDir(0, Math.PI / 2).y, 1));
});

test('rayBox: where a ray enters a box, 0 from inside, -1 for a miss or beyond the reach', () => {
  const q = { x0: 2, y0: 0, z0: -1, x1: 3, y1: 2, z1: 1 };
  const o = { x: 0, y: 1, z: 0 };
  assert.ok(near(rayBox(o, { x: 1, y: 0, z: 0 }, q), 2));
  assert.equal(rayBox(o, { x: -1, y: 0, z: 0 }, q), -1, 'behind');
  assert.equal(rayBox(o, { x: 0, y: 0, z: 1 }, q), -1, 'parallel, beside it');
  assert.equal(rayBox(o, { x: 1, y: 0, z: 0 }, q, 1.5), -1, 'out of reach');
  assert.equal(rayBox({ x: 2.5, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, q), 0, 'from inside');
  const d = viewDir(-Math.PI / 2, 0.3);            // looking +x and up
  assert.ok(rayBox(o, d, q) > 2 && rayBox(o, d, q) < 2.2, 'through the side, below the top');
  assert.equal(rayBox(o, viewDir(-Math.PI / 2, 0.6), q), -1, 'over the top');
});

test('pickThing: the nearest thing the view ray meets, within 2.5 m, with the point hit', () => {
  const eye = { x: 0, y: 1.6, z: 0 }, ahead = viewDir(0, 0);
  const far = box('printer', 'printer', -0.5, 0, -3.2, 0.5, 2, -2.2);
  const close = box('desk-3', 'desk', -0.5, 0, -1.8, 0.5, 2, -1.2);
  const aside = box('plant', 'plant', 2, 0, -1.5, 3, 2, -0.5);
  const hit = pickThing(eye, ahead, [far, aside, close]);
  assert.equal(hit.thing, close, 'the nearer of the two in line');
  assert.ok(near(hit.distance, 1.2) && near(hit.z, -1.2) && near(hit.y, 1.6) && near(hit.x, 0));
  assert.equal(pickThing(eye, ahead, [far, aside]).thing, far, '2.2 m is within reach');
  assert.equal(pickThing(eye, ahead, [box('door', 'door', -0.5, 0, -4, 0.5, 2, -2.6)]), null, '2.6 m is not');
  assert.equal(REACH, 2.5);
  assert.equal(pickThing(eye, ahead, [aside]), null, 'beside the line');
  assert.equal(pickThing(eye, ahead, []), null);
  assert.equal(pickThing(eye, ahead, null), null);
});

test('keepInside: a body is put back within the bounds and onto the floor', () => {
  const b = makeBody({ halfWidth: 0.3, height: 1.8 });
  b.pos.x = 99; b.pos.y = 28; b.pos.z = 209; b.vel.x = -3; b.vel.z = 4; b.vel.y = -9;
  assert.equal(keepInside(b, BOUNDS), true);
  assert.ok(near(b.pos.x, 100.301) && near(b.pos.z, 207.699) && b.pos.y === 30, JSON.stringify(b.pos));
  assert.ok(b.vel.x === 0 && b.vel.z === 0 && b.vel.y === 0 && b.onGround);
  assert.equal(keepInside(b, BOUNDS), false, 'nothing to do once inside');
});

test('the stand-up rule: W, A, S, D or Space, seated, in play, nothing typed, no move running, not locked', () => {
  const ok = { code: 'KeyW', layer: 'office', mode: 'play', posture: 'seated' };
  for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']) assert.equal(mayStandUp({ ...ok, code }), true, code);
  assert.deepEqual(STAND_KEYS, ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']);
  for (const code of ['KeyE', 'ArrowUp', 'Enter', 'Escape', 'Digit0']) assert.equal(mayStandUp({ ...ok, code }), false, code);
  assert.equal(mayStandUp({ ...ok, posture: 'standing' }), false, 'already up');
  assert.equal(mayStandUp({ ...ok, typing: true }), false, 'a text field has focus');
  assert.equal(mayStandUp({ ...ok, moving: true }), false, 'a cinema move is running');
  assert.equal(mayStandUp({ ...ok, locked: true }), false, 'the story holds the chair');
  for (const mode of ['title', 'paused', 'resuming', 'boot', 'dead']) assert.equal(mayStandUp({ ...ok, mode }), false, mode);
  assert.equal(mayStandUp({ ...ok, layer: 'game' }), false, 'the island has its own W');
  assert.equal(mayStandUp({ ...ok, repeat: true }), false, 'a held key repeating');
  assert.equal(mayStandUp({ ...ok, shortcut: true }), false, 'Cmd+W closes the tab, it does not stand you up');
  assert.equal(mayStandUp(), false);
});

test('isTyping: inputs, textareas and contenteditable elements', () => {
  assert.equal(isTyping({ tagName: 'INPUT' }), true);
  assert.equal(isTyping({ tagName: 'textarea' }), true);
  assert.equal(isTyping({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTyping({ tagName: 'BUTTON' }), false);
  assert.equal(isTyping({ tagName: 'BODY', isContentEditable: false }), false);
  assert.equal(isTyping(null), false);
});

test('standsYouUp reads the rule\'s facts off the game, the key and the focused element', () => {
  const game = makeGame();
  const key = (code, more) => ({ code, repeat: false, metaKey: false, ctrlKey: false, altKey: false, ...more });
  assert.equal(standsYouUp(game, key('KeyW'), { tagName: 'BODY' }), true);
  assert.equal(standsYouUp(game, key('KeyW'), { tagName: 'INPUT' }), false);
  assert.equal(standsYouUp(game, key('KeyW', { metaKey: true }), null), false);
  game.walker.lock(true);
  assert.equal(standsYouUp(game, key('Space'), null), false, 'locked');
  game.walker.lock(false);
  game.cinema.held = true;
  assert.equal(standsYouUp(game, key('KeyD'), null), false, 'a move is running');
  game.cinema.held = false; game.mode = 'paused';
  assert.equal(standsYouUp(game, key('KeyD'), null), false);
  assert.equal(standsYouUp({ mode: 'play', layer: 'office' }, key('KeyW'), null), false, 'no walker');
});

// ---------------------------------------------------------------- the room, before lane R's fields
// Phase 3's office: a voxel world of its own and a placement into the island (a quarter turn, whole blocks).
function oldOffice(quarter = 0) {
  const w = new World({ sx: 12, sy: 8, sz: 12, chunk: 16, sea: 0 }, 1);
  const R = { x0: 2, x1: 9, y0: 1, y1: 4, z0: 2, z1: 7 };      // interior cells x 2..8, y 1..3, z 2..6
  for (let z = R.z0 - 1; z <= R.z1; z++) for (let x = R.x0 - 1; x <= R.x1; x++) {
    w.setRaw(x, R.y0 - 1, z, STONE); w.setRaw(x, R.y1, z, STONE);
    for (let y = R.y0; y < R.y1; y++) {
      const edge = x === R.x0 - 1 || x === R.x1 || z === R.z0 - 1 || z === R.z1;
      const window = z === R.z1 && y === 2 && x >= 4 && x < 7;     // a hole in the back wall, above the feet
      if (edge && !window) w.setRaw(x, y, z, STONE);
    }
  }
  const yaw = quarter * Math.PI / 2, c = Math.round(Math.cos(yaw)), sn = Math.round(Math.sin(yaw));
  const tx = 300 - (c * 5.5 + sn * 2.5) + 0.5, tz = 400 - (-sn * 5.5 + c * 2.5) + 0.5, ty = 40 - 1;
  const placement = {
    yaw,
    toWorld: (p, out = {}) => { const x = p.x, z = p.z; out.x = c * x + sn * z + tx; out.y = p.y + ty; out.z = -sn * x + c * z + tz; return out; },
    toLocal: (p, out = {}) => { const x = p.x - tx, z = p.z - tz; out.x = c * x - sn * z; out.y = p.y - ty; out.z = sn * x + c * z; return out; },
  };
  const s = placement.toWorld({ x: 5.5, y: 1 + 1.18, z: 3.5 });
  return { world: w, placement, seat: { x: s.x, y: s.y, z: s.z, yaw, pitch: -0.03 }, R };
}

test('fallbackRoom: bounds, ground and a place to stand from phase 3\'s office, at every quarter turn', () => {
  for (const quarter of [0, 1, 2, 3]) {
    const o = oldOffice(quarter), room = fallbackRoom(o), b = room.bounds;
    assert.ok(near(b.x1 - b.x0, quarter % 2 ? 5 : 7) && near(b.z1 - b.z0, quarter % 2 ? 7 : 5), 'the interior is 7 by 5: ' + JSON.stringify(b));
    assert.ok(b.floorY === 40 && b.ceilY === 43, 'floor and ceiling');
    assert.ok(o.seat.x > b.x0 && o.seat.x < b.x1 && o.seat.z > b.z0 && o.seat.z < b.z1, 'the chair is inside');
    assert.deepEqual(room.things, []);
    // the ground: open inside, solid shell, solid beyond the office's own blocks
    const cx = Math.floor(o.seat.x), cz = Math.floor(o.seat.z);
    assert.equal(room.ground.get(cx, 40, cz), 0);
    assert.equal(room.ground.get(cx, 41, cz), 0);
    assert.notEqual(room.ground.get(cx, 39, cz), 0, 'floor');
    assert.notEqual(room.ground.get(cx, 43, cz), 0, 'ceiling');
    assert.notEqual(room.ground.get(Math.floor(b.x0) - 1, 40, cz), 0, 'wall');
    assert.notEqual(room.ground.get(cx + 500, 40, cz), 0, 'nothing but wall far outside');
    // 0.7 m to the right of the chair, on the floor, facing the way the chair faces
    const st = room.stand, right = { x: Math.cos(o.seat.yaw), z: -Math.sin(o.seat.yaw) };
    assert.ok(near((st.x - o.seat.x) * right.x + (st.z - o.seat.z) * right.z, 0.7), 'to the side: ' + JSON.stringify(st));
    assert.ok(st.y === 40 && near(st.yaw, o.seat.yaw));
  }
  assert.equal(fallbackRoom({}), null);
  assert.equal(fallbackRoom(null), null);
});

test('besideSeat stays inside the bounds when the chair is against a wall', () => {
  const st = besideSeat({ x: 109.8, y: 31.18, z: 204, yaw: 0 }, BOUNDS);
  assert.ok(st.x <= BOUNDS.x1 - 0.35 && st.y === 30 && st.z === 204);
});

test('with only phase 3\'s office the walker stands up, walks, and stops at the old room\'s walls', async () => {
  const o = oldOffice(1);
  const game = makeGame();
  game.office = o;                       // no bounds, ground, things or stand
  game.cinema.rest = { ...o.seat }; Object.assign(game.cinema.view, o.seat);
  game.walker = createWalker(game);
  const up = game.walker.standUp();
  run(game, 0.9);
  await up;
  assert.equal(game.walker.posture, 'standing');
  const b = fallbackRoom(o).bounds;
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    game.walker.yaw = yaw;
    run(game, 4, () => { game.input.keys.KeyW = true; });
    const p = game.walker.pos;
    assert.ok(p.x >= b.x0 + 0.3 && p.x <= b.x1 - 0.3 && p.z >= b.z0 + 0.3 && p.z <= b.z1 - 0.3 && near(p.y, 40), 'inside after pushing at yaw ' + yaw + ': ' + JSON.stringify(p));
  }
});

// ---------------------------------------------------------------- getting up and sitting down
test('standing up: posture and its event at once, the cinema lifts the view, then walking begins', async () => {
  const game = makeGame(), w = game.walker;
  run(game, 0.1);
  assert.equal(w.posture, 'seated');
  assert.ok(near(w.eye.x, 104.5) && near(w.eye.y, 31.18) && near(w.pos.y, 30), 'in the chair: ' + JSON.stringify([w.eye, w.pos]));
  let up = false;
  w.standUp().then(() => { up = true; });
  assert.equal(w.posture, 'standing', 'at once: the keydown is the gesture the pointer lock needs');
  assert.deepEqual(heard(game, 'office:posture'), [{ posture: 'standing' }]);
  const [name, to, seconds] = game.cinema.calls[0];
  assert.equal(name, 'rise');
  assert.ok(near(to.x, 105.5) && near(to.y, 30 + EYE) && near(to.z, 205.5) && to.yaw === 0 && to.pitch === 0 && seconds === STAND_SECONDS, JSON.stringify(to));
  assert.equal(EYE, 1.62);
  // while the view rises nothing walks, and the camera is the cinema's
  const cam = game.renderer.camera;
  cam.position.set(1, 2, 3);
  run(game, 0.3, () => { game.input.keys.KeyW = true; });
  await flush();
  assert.ok(!up && near(w.pos.z, 205.5) && cam.position.x === 1, 'still rising');
  game.input.keys.KeyW = false;
  run(game, 0.5);
  await flush();
  assert.ok(up, 'resolves once on your feet');
  assert.ok(near(cam.position.x, 105.5) && near(cam.position.y, 30 + EYE) && near(cam.position.z, 205.5), 'the walker places the camera at the eye');
  assert.ok(cam.rotation.order === 'YXZ' && near(cam.rotation.y, 0) && near(cam.rotation.x, 0) && cam.rotation.z === 0);
  assert.deepEqual(heard(game, 'office:posture'), [{ posture: 'standing' }], 'one event');
  await w.standUp();
  assert.equal(game.cinema.calls.length, 1, 'standing up again is nothing');
});

test('walking: W A S D at an office pace, the mouse looks, no jump, no sprint', async () => {
  const game = await standing(), w = game.walker, cam = game.renderer.camera;
  run(game, 2, () => { game.input.keys.KeyW = true; });
  assert.ok(205.5 - w.pos.z > 3.9 && 205.5 - w.pos.z < 4.4, 'about 2.2 m/s forward: ' + (205.5 - w.pos.z).toFixed(2) + ' m in 2 s');
  assert.ok(near(w.pos.x, 105.5) && near(w.pos.y, 30), 'straight and level');
  assert.equal(WALK_SPEED, 2.2);
  // a double tap of W and Space change nothing
  game.input.keys.KeyW = false;
  run(game, 0.5);
  const z0 = w.pos.z;
  game.input.tap('KeyW'); run(game, 0.05); game.input.keys.KeyW = false; run(game, 0.05);
  game.input.tap('KeyW'); game.input.tap('Space');
  run(game, 1, () => { game.input.keys.KeyW = true; game.input.keys.Space = true; });
  assert.ok(z0 - w.pos.z < 2.3 && near(w.pos.y, 30), 'no sprint, no jump: ' + (z0 - w.pos.z).toFixed(2));
  game.input.keys.KeyW = false; game.input.keys.Space = false;
  // the mouse turns the view like the island's (0.0022 rad a pixel), clamped up and down
  run(game, 0.3);
  const yaw0 = w.yaw;
  game.input.lookDelta.x = 100; game.input.lookDelta.y = -50;
  run(game, DT);
  assert.ok(near(w.yaw, yaw0 - 0.22) && near(w.pitch, 0.11), 'look: ' + w.yaw + ', ' + w.pitch);
  assert.ok(near(cam.rotation.y, w.yaw) && near(cam.rotation.x, w.pitch));
  game.settings.sensitivity = 2;
  game.input.lookDelta.x = -100;
  run(game, DT);
  assert.ok(near(w.yaw, yaw0 - 0.22 + 0.44), 'the sensitivity setting');
  for (let i = 0; i < 20; i++) { game.input.lookDelta.y = -900; run(game, DT); }
  assert.ok(near(w.pitch, 1.55));
  // strafing follows the view
  w.yaw = 0; w.pitch = 0;
  const x0 = w.pos.x;
  run(game, 1, () => { game.input.keys.KeyD = true; });
  assert.ok(w.pos.x - x0 > 1.7, 'D walks right');
});

test('walking against furniture: a box stops you, and you slide along it', async () => {
  const ground = shell();
  ground.boxes = [{ x0: 104, y0: 30, z0: 202, x1: 107, y1: 30.76, z1: 203 }];     // a desk across the way
  const game = await standing({ ground }), w = game.walker;
  run(game, 3, () => { game.input.keys.KeyW = true; });
  assert.ok(near(w.pos.z, 203.3, 0.01), 'stopped at the desk\'s edge, half a body away: ' + w.pos.z);
  assert.ok(near(w.pos.y, 30), 'and never climbed onto it');
  w.yaw = 0.6;                                   // forward and to the left, into the desk
  const x0 = w.pos.x;
  run(game, 1, () => { game.input.keys.KeyW = true; });
  assert.ok(w.pos.x < x0 - 0.8 && near(w.pos.z, 203.3, 0.01), 'slides along it: ' + JSON.stringify(w.pos));
  // round the end of the desk and on to the front wall
  run(game, 3, () => { game.input.keys.KeyA = true; });
  game.input.keys.KeyA = false;
  w.yaw = 0;
  run(game, 3, () => { game.input.keys.KeyW = true; });
  assert.ok(near(w.pos.z, 200.3, 0.01), 'the wall: ' + w.pos.z);
});

test('you can never leave the bounds: two seconds pushing at each wall, even when the ground says the way is clear', async () => {
  for (const [what, ground] of [['a walled room', shell()], ['no walls and no floor at all', { boxes: [], get: () => 0 }]]) {
    const game = await standing({ ground }), w = game.walker, m = 0.3;
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, -3 * Math.PI / 4]) {
      w.yaw = yaw;
      run(game, 6, () => { game.input.keys.KeyW = true; });        // across the room, then two seconds and more at the wall
      const p = w.pos;
      assert.ok(p.x >= BOUNDS.x0 + m && p.x <= BOUNDS.x1 - m && p.z >= BOUNDS.z0 + m && p.z <= BOUNDS.z1 - m, what + ', yaw ' + yaw.toFixed(2) + ': ' + JSON.stringify(p));
      assert.ok(near(p.y, BOUNDS.floorY), what + ': on the floor, ' + p.y);
      assert.ok(near(w.eye.x, p.x) && near(w.eye.z, p.z) && Math.abs(w.eye.y - (p.y + EYE)) < 0.03, 'the eye is over the feet');
    }
    // at a wall: hard against it
    w.yaw = 0;
    run(game, 6, () => { game.input.keys.KeyW = true; });
    assert.ok(w.pos.z < BOUNDS.z0 + m + 0.01, what + ': against the front wall, ' + w.pos.z);
  }
});

test('footsteps: one office:step every 0.55 m walked, none while pushing at a wall', async () => {
  const game = await standing(), w = game.walker;
  w.yaw = -Math.PI / 2;                           // +x: 4.2 m to the wall
  const x0 = w.pos.x;
  run(game, 1.5, () => { game.input.keys.KeyW = true; });
  const walkedM = w.pos.x - x0, steps = heard(game, 'office:step');
  assert.equal(steps.length, Math.floor(walkedM / STEP_LENGTH), steps.length + ' steps in ' + walkedM.toFixed(2) + ' m');
  assert.ok(steps.length >= 4);
  for (let i = 1; i < steps.length; i++) {
    const d = Math.hypot(steps[i].x - steps[i - 1].x, steps[i].z - steps[i - 1].z);
    assert.ok(Math.abs(d - STEP_LENGTH) < 0.05, 'spacing ' + d.toFixed(3));
  }
  assert.ok(steps.every(s => s.y === 30 && Number.isFinite(s.x) && Number.isFinite(s.z)), 'at the feet');
  assert.equal(STEP_LENGTH, 0.55);
  run(game, 3, () => { game.input.keys.KeyW = true; });     // reach the wall
  const atWall = heard(game, 'office:step').length;
  run(game, 2, () => { game.input.keys.KeyW = true; });
  assert.equal(heard(game, 'office:step').length, atWall, 'walking on the spot makes no steps');
});

// ---------------------------------------------------------------- the crosshair
const COOLER = box('cooler', 'cooler', 105.2, 30, 203, 105.8, 31.8, 203.5);      // tall enough to meet a level look
const CHAIR = box('chair', 'chair', 104.2, 30, 205.3, 104.8, 31, 205.9);
const DOOR = box('door', 'door', 109.9, 30, 203, 110, 32.2, 204);

test('the target is the thing under the crosshair within reach, and office:target says when it changes', async () => {
  const game = await standing({ things: [COOLER, CHAIR, DOOR] }), w = game.walker;
  run(game, 0.1);
  assert.equal(w.target, COOLER, '2 m ahead');
  assert.deepEqual(heard(game, 'office:target'), [{ id: 'cooler', kind: 'cooler' }]);
  run(game, 0.5);
  assert.equal(heard(game, 'office:target').length, 1, 'only when it changes');
  w.yaw = Math.PI;
  run(game, 0.1);
  assert.equal(w.target, null);
  assert.deepEqual(heard(game, 'office:target')[1], { id: null });
  w.yaw = Math.PI / 2; w.pitch = -0.9;            // down and to the left: the chair beside you
  run(game, 0.1);
  assert.equal(w.target, CHAIR);
  w.yaw = -Math.PI / 2; w.pitch = 0;              // the door is 4.4 m away
  run(game, 0.1);
  assert.equal(w.target, null, 'out of reach');
});

test('a left click uses the thing under the crosshair: office:use with the point hit, at most one every 0.4 s', async () => {
  const game = await standing({ things: [COOLER, CHAIR] }), w = game.walker;
  run(game, 0.5);
  game.input.click('left');
  run(game, DT);
  const uses = heard(game, 'office:use');
  assert.equal(uses.length, 1);
  assert.ok(uses[0].id === 'cooler' && uses[0].kind === 'cooler' && near(uses[0].x, 105.5) && near(uses[0].z, 203.5) && Math.abs(uses[0].y - (30 + EYE)) < 0.03, JSON.stringify(uses[0]));
  // clicks in a hurry: one use every 0.4 s
  for (let i = 0; i < 12; i++) { game.input.click('left'); run(game, 0.1); }
  assert.equal(heard(game, 'office:use').length, 1 + 2, 'twelve clicks, 0.1 s apart: the fifth and the ninth are uses');
  assert.equal(USE_EVERY, 0.4);
  // nothing under the crosshair: nothing used
  w.yaw = Math.PI;
  run(game, 0.5);
  const n = heard(game, 'office:use').length;
  game.input.click('left');
  run(game, DT);
  assert.equal(heard(game, 'office:use').length, n);
  assert.equal(game.walker.posture, 'standing');
});

test('a left click on your chair sits you down: no office:use, the cinema settles the view, then seated', async () => {
  const game = await standing({ things: [COOLER, CHAIR] }), w = game.walker;
  w.yaw = Math.PI / 2; w.pitch = -0.9;
  run(game, 0.1);
  game.input.click('left');
  run(game, DT);
  assert.equal(heard(game, 'office:use').length, 0, 'the chair is not used, it is sat in');
  assert.deepEqual(game.cinema.calls[1], ['settle', STAND_SECONDS]);
  assert.equal(w.posture, 'standing', 'until you are in the chair');
  assert.equal(w.target, null);
  run(game, 0.3, () => { game.input.keys.KeyW = true; });
  assert.ok(near(w.pos.z, 205.5), 'no walking on the way down');
  run(game, 0.5);
  assert.equal(w.posture, 'seated');
  assert.deepEqual(heard(game, 'office:posture'), [{ posture: 'standing' }, { posture: 'seated' }]);
  assert.ok(near(w.pos.x, 104.5) && near(w.pos.z, 205.5) && near(w.eye.y, 31.18), 'in the chair again');
  // and the walker leaves the camera alone
  const cam = game.renderer.camera;
  cam.position.set(7, 7, 7);
  run(game, 0.2, () => { game.input.keys.KeyW = true; });
  assert.equal(cam.position.x, 7);
});

test('sitDown() and standUp() from the story: Promises that settle, in any state', async () => {
  const game = makeGame(), w = game.walker;
  await w.sitDown();                              // already seated
  let order = [];
  w.standUp().then(() => order.push('up'));
  w.sitDown().then(() => order.push('down'));     // asked for on the way up: it finishes getting up first
  run(game, 0.8);
  await flush();
  assert.deepEqual(order, ['up']);
  assert.equal(game.cinema.calls[1][0], 'settle');
  w.standUp().then(() => order.push('up again'));   // asked for on the way down
  run(game, 0.8);
  await flush();
  assert.deepEqual(order, ['up', 'down']);
  run(game, 0.8);
  await flush();
  assert.deepEqual(order, ['up', 'down', 'up again']);
  assert.equal(w.posture, 'standing');
  // locked or not, the story's calls go through
  w.lock(true);
  let sat = false;
  w.sitDown().then(() => { sat = true; });
  run(game, 0.8);
  await flush();
  assert.ok(sat && w.posture === 'seated');
});

// ---------------------------------------------------------------- held still
test('lock: on your feet you cannot walk or use things, but you can still look', async () => {
  const game = await standing({ things: [COOLER] }), w = game.walker;
  run(game, 0.2);
  assert.equal(w.target, COOLER);
  w.lock(true);
  assert.equal(w.locked, true);
  const z0 = w.pos.z;
  game.input.click('left');
  run(game, 1, () => { game.input.keys.KeyW = true; });
  assert.ok(near(w.pos.z, z0, 0.02), 'no walking');
  assert.equal(heard(game, 'office:use').length, 0, 'no using');
  assert.equal(w.target, null, 'nothing to use while held');
  game.input.lookDelta.x = 100;
  run(game, DT);
  assert.ok(near(w.yaw, -0.22), 'the mouse still looks');
  w.lock(false);
  run(game, 0.5, () => { game.input.keys.KeyW = true; });
  assert.ok(w.pos.z < z0 - 0.5, 'walks again');
});

test('while a cinema move runs, or the game is not in play, you do not walk, look or use', async () => {
  const game = await standing({ things: [COOLER] }), w = game.walker, cam = game.renderer.camera;
  run(game, 0.2);
  game.cinema.held = true;                        // a scripted look, a wipe
  const z0 = w.pos.z;
  game.input.click('left'); game.input.lookDelta.x = 200;
  run(game, DT);
  run(game, 1, () => { game.input.keys.KeyW = true; });
  assert.ok(near(w.pos.z, z0, 0.02) && w.yaw === 0 && heard(game, 'office:use').length === 0);
  // the scripted look turns the walker's own angles, and the walker shows them
  w.yaw = 1.1; w.pitch = 0.2;
  run(game, DT);
  assert.ok(near(cam.rotation.y, 1.1) && near(cam.rotation.x, 0.2), 'the camera follows a look the cinema made');
  game.cinema.held = false;
  game.mode = 'paused';
  const at = { ...w.pos };
  game.input.lookDelta.x = 200;
  run(game, 1, () => { game.input.keys.KeyW = true; });
  assert.deepEqual({ ...w.pos }, at, 'paused: nothing moves');
  assert.ok(near(w.yaw, 1.1));
  assert.equal(w.posture, 'standing', 'still on your feet when play comes back');
});

// ---------------------------------------------------------------- the cinema, the story and the layer
test('when the cinema takes the view back by itself (the story seats you, the dive), the walker follows it into the chair', async () => {
  const game = await standing(), w = game.walker;
  run(game, 0.5, () => { game.input.keys.KeyW = true; });
  game.cinema.drivesCamera = true; game.cinema.held = true;       // a dive from across the room: settle, dolly, the paint held
  run(game, 0.5, () => { game.input.keys.KeyW = true; });
  assert.equal(w.posture, 'standing', 'on the way: not yet seated');
  const z = w.pos.z;
  run(game, 0.5, () => { game.input.keys.KeyW = true; });
  assert.ok(near(w.pos.z, z), 'and not walking');
  game.cinema.held = false;
  run(game, DT);
  assert.equal(w.posture, 'seated');
  assert.deepEqual(heard(game, 'office:posture').pop(), { posture: 'seated' });
});

test('a layer flip puts you back in the chair, and every Promise settles', async () => {
  const game = makeGame(), w = game.walker;
  let up = false;
  w.standUp().then(() => { up = true; });
  run(game, 0.2);
  game.layer = 'game'; game.bus.emit('layer', { layer: 'game', prev: 'office' });
  await flush();
  assert.ok(up && w.posture === 'seated');
  assert.deepEqual(heard(game, 'office:posture'), [{ posture: 'standing' }, { posture: 'seated' }]);
  await w.standUp();
  assert.equal(w.posture, 'seated', 'there is no standing up in the island');
  w.update(DT);
});

test('no office, no room or no cinema: standing up is a no-op or instant, never a throw', async () => {
  const none = makeGame(); none.office = null; none.walker = createWalker(none);
  await none.walker.standUp();
  assert.equal(none.walker.posture, 'seated');
  none.walker.update(DT);
  const stub = makeGame(); stub.office = { isStub: true, seat: null, bounds: null, ground: null, things: [], stand: null };
  stub.walker = createWalker(stub);
  await stub.walker.standUp();
  assert.equal(stub.walker.posture, 'seated');
  // a cinema with no rise or settle (main.js's no-op one): up and down at once
  const game = makeGame({ cinema: { active: false, drivesCamera: false } }), w = game.walker;
  const up = w.standUp();
  run(game, DT);
  await up;
  assert.equal(w.posture, 'standing');
  assert.ok(near(game.renderer.camera.position.y, 30 + EYE));
  const down = w.sitDown();
  run(game, DT);
  await down;
  assert.equal(w.posture, 'seated');
});

test('walker.update is cheap', async () => {
  const things = [];
  for (let i = 0; i < 30; i++) things.push(box('desk-' + i, 'desk', 101 + (i % 6) * 1.4, 30, 201 + Math.floor(i / 6), 102 + (i % 6) * 1.4, 30.76, 201.8 + Math.floor(i / 6)));
  const game = await standing({ things }), w = game.walker;
  const t0 = performance.now();
  for (let i = 0; i < 6000; i++) { game.input.keys.KeyW = true; game.input.lookDelta.x = 3; w.update(DT); game.input.endFrame(); }
  const each = (performance.now() - t0) / 6000;
  assert.ok(each < 0.1, 'walker.update: ' + (each * 1000).toFixed(1) + ' us a frame');
});
