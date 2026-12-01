// Lane C: the input module (src/player/input.js) across the office's two postures, on a fake page.
// Seated the input is off and the pointer free; standing it is on and the pointer is the view's, by a real
// lock or, where there is none to be had (the smoke pages), by drag-look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../src/player/input.js';
import { Events } from '../src/core/events.js';

function target(extra = {}) {
  const listeners = {};
  return Object.assign({
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    fire(type, e = {}) { e.preventDefault = e.preventDefault || (() => {}); for (const fn of listeners[type] || []) fn(e); return e; },
  }, extra);
}
// A page with a canvas. `lock`: 'none' (no requestPointerLock, like a smoke page), 'grant' or 'refuse'.
function page(lock = 'none') {
  const win = target({ performance: { now: () => clock.ms }, setTimeout: (fn, ms) => { timers.push({ fn, at: clock.ms + ms }); return timers.length; }, clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = null; } });
  const clock = { ms: 10000 }, timers = [];
  const doc = target({ defaultView: win, pointerLockElement: null, hidden: false, exitPointerLock() { doc.pointerLockElement = null; doc.fire('pointerlockchange'); } });
  const canvas = target({ ownerDocument: doc, style: {} });
  if (lock !== 'none') canvas.requestPointerLock = () => {
    canvas.asked = (canvas.asked || 0) + 1;
    if (lock === 'grant') { doc.pointerLockElement = canvas; doc.fire('pointerlockchange'); return Promise.resolve(); }
    const p = Promise.reject(new Error('refused')); p.catch(() => {});
    return p;
  };
  const game = { bus: new Events(), locks: [] };
  game.bus.on('input:lock', e => game.locks.push(e));
  const input = createInput(game, canvas);
  const tick = ms => { clock.ms += ms; for (const t of timers) if (t.fn && t.at <= clock.ms) { const fn = t.fn; t.fn = null; fn(); } };
  return { win, doc, canvas, game, input, tick };
}
const micro = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

test('needsGesture: only a real pointer-lock request needs one', async () => {
  const smoke = page('none');
  assert.equal(smoke.input.needsGesture, false, 'no pointer lock to ask for: drag-look needs no gesture');
  const real = page('grant');
  assert.equal(real.input.needsGesture, true);
  real.input.enabled = true;
  real.input.requestLock();
  await micro();
  assert.ok(real.input.locked && !real.input.drag);
  assert.equal(real.input.needsGesture, false, 'already locked');
  real.input.releaseLock();
  assert.ok(!real.input.locked && real.input.needsGesture);
});

test('drag-look works standing in the office: off in the chair, on your feet a drag looks and a tap clicks', async () => {
  const { doc, canvas, game, input } = page('none');
  // in the chair: the input is off, the pointer is free
  assert.ok(!input.enabled && !input.locked);
  canvas.fire('mousedown', { button: 0, clientX: 400, clientY: 300 });
  doc.fire('mousemove', { clientX: 300, clientY: 300 });
  doc.fire('mouseup', { button: 0 });
  doc.fire('keydown', { code: 'KeyW', target: null });
  assert.ok(input.lookDelta.x === 0 && !input.clicked('left') && !input.keys.KeyW, 'nothing is read while seated');
  // standing up: main.js turns the input on and asks for the lock; with none to be had, drag mode is the lock
  input.enabled = true;
  input.requestLock();
  await micro();
  assert.ok(input.locked && input.drag);
  assert.deepEqual(game.locks, [{ locked: true, drag: true }]);
  assert.equal(canvas.style.cursor, 'grab');
  // a drag across the room looks
  canvas.fire('mousedown', { button: 0, clientX: 400, clientY: 300 });
  doc.fire('mousemove', { clientX: 340, clientY: 310 });
  assert.ok(input.lookDelta.x < -50 && input.lookDelta.y > 5, JSON.stringify(input.lookDelta));
  assert.equal(canvas.style.cursor, 'grabbing');
  doc.fire('mouseup', { button: 0 });
  assert.ok(!input.clicked('left'), 'a drag is not a click');
  input.endFrame();
  // a tap is a left click (use the thing under the crosshair)
  canvas.fire('mousedown', { button: 0, clientX: 400, clientY: 300 });
  doc.fire('mouseup', { button: 0 });
  assert.ok(input.clicked('left'));
  input.endFrame();
  // W A S D are read
  doc.fire('keydown', { code: 'KeyW', target: null });
  assert.ok(input.keys.KeyW && input.pressed('KeyW'));
  // sitting down: the input goes off and the lock is let go
  input.enabled = false;
  input.releaseLock();
  assert.ok(!input.locked && !input.keys.KeyW);
  assert.deepEqual(game.locks[1], { locked: false, drag: true });
  assert.equal(canvas.style.cursor, '', 'the cursor is the computer\'s again');
  // and up again
  input.enabled = true;
  input.requestLock();
  await micro();
  assert.ok(input.locked);
  // Esc on your feet lets go of the "lock" (main.js pauses on that)
  doc.fire('keydown', { code: 'Escape', target: null });
  assert.ok(!input.locked);
  assert.deepEqual(game.locks[game.locks.length - 1], { locked: false, drag: true });
});

test('a real lock comes with standing up and goes with sitting down; Esc on your feet loses it', async () => {
  const { doc, canvas, game, input } = page('grant');
  input.enabled = true;
  input.requestLock();
  await micro();
  assert.ok(input.locked && !input.drag && canvas.asked === 1);
  doc.fire('mousemove', { movementX: 12, movementY: -4 });
  assert.deepEqual({ ...input.lookDelta }, { x: 12, y: -4 });
  input.enabled = false;
  input.releaseLock();
  assert.ok(!input.locked && doc.pointerLockElement === null);
  assert.deepEqual(game.locks, [{ locked: true }, { locked: false }]);
  input.enabled = true;
  input.requestLock();
  await micro();
  assert.ok(input.locked && canvas.asked === 2);
  doc.exitPointerLock();                          // what Esc does in a browser
  assert.ok(!input.locked);
});
