import test from 'node:test';
import assert from 'node:assert/strict';
import { createWheelStepper } from '../src/player/input.js';

test('wheel: one step per mouse notch, whatever the units', () => {
  const step = createWheelStepper();
  assert.equal(step(100, 0, 0), 1);      // Chrome on Windows: 100 px per notch
  assert.equal(step(100, 0, 30), 1);     // fast spin: still one per notch
  assert.equal(step(-3, 1, 60), -1);     // Firefox: 3 lines
  assert.equal(step(0, 0, 90), 0);
});

test('wheel: a slow small notch (Chrome on a Mac, about 4 px) still counts once', () => {
  const step = createWheelStepper();
  assert.equal(step(4, 0, 0), 1);
  assert.equal(step(4, 0, 400), 1);
  assert.equal(step(-4, 0, 800), -1);
});

test('wheel: a trackpad stream steps at a steady pace instead of every event', () => {
  const step = createWheelStepper();
  let steps = 0;
  for (let i = 0; i < 60; i++) steps += step(5, 0, i * 16);   // 300 px over one second
  assert.ok(steps >= 5 && steps <= 7, steps + ' steps');
  // Reversing direction starts fresh, at once.
  assert.equal(step(-5, 0, 61 * 16), -1);
});
