// Colour level (src/render/colour.js): easing, clamping, and what a level does to the paint around you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createColourLevel, paintAround, EASE_SECONDS } from '../src/render/colour.js';

const run = (c, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 1 / 60) c.update(1 / 60); return c.value; };

test('defaults to full colour, so nothing changes until the story asks', () => {
  const c = createColourLevel();
  assert.equal(c.value, 1);
  assert.equal(run(c, 1), 1);
});

test('eases to a new level over two seconds, smoothly', () => {
  assert.equal(EASE_SECONDS, 2);
  const c = createColourLevel(0);
  c.set(1);
  assert.equal(c.value, 0, 'nothing jumps');
  const quarter = run(c, 0.5);
  assert.ok(quarter > 0.08 && quarter < 0.2, 'slow start (smoothstep at 1/4 is 0.156): ' + quarter);
  const half = run(c, 0.5);
  assert.ok(Math.abs(half - 0.5) < 0.03, 'halfway at 1 s: ' + half);
  assert.ok(run(c, 0.9) < 1, 'still easing at 1.9 s');
  assert.equal(run(c, 0.1), 1, 'there at 2 s');
});

test('a new target mid-ease starts from the current value, without a jump', () => {
  const c = createColourLevel(0);
  c.set(1);
  const mid = run(c, 1);
  c.set(0.25);
  assert.equal(c.value, mid);
  c.update(1 / 60);
  assert.ok(Math.abs(c.value - mid) < 0.01, 'continuous');
  assert.ok(Math.abs(run(c, 2) - 0.25) < 1e-9);
});

test('instant sets jump; values are clamped; junk is ignored', () => {
  const c = createColourLevel(1);
  c.set(0, true);
  assert.equal(c.value, 0);
  c.set(7, true);
  assert.equal(c.value, 1);
  c.set(-3, true);
  assert.equal(c.value, 0);
  assert.equal(c.set(NaN), false);
  assert.equal(c.set('nope'), false);
  assert.equal(c.target, 0);
  c.set('0.5', true);
  assert.equal(c.value, 0.5);
});

test('paint around you: none at 0, the normal paint at 1, growing in between', () => {
  assert.deepEqual(paintAround(0), { strength: 0, radius: 0.3 });
  assert.deepEqual(paintAround(1), { strength: 1, radius: 1 });
  let prev = paintAround(0);
  for (let k = 1; k <= 12; k++) {
    const p = paintAround(k / 12);
    assert.ok(p.strength > prev.strength && p.radius > prev.radius, 'grows with every tick');
    prev = p;
  }
  assert.ok(paintAround(1 / 12).strength > 1 / 12, 'the first tick already shows');
  const out = {};
  assert.equal(paintAround(0.5, out), out, 'writes into out (no per-frame garbage)');
});
