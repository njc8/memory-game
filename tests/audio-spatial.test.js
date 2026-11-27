import test from 'node:test';
import assert from 'node:assert/strict';
import { spatialize, bearingPan, HEAR_RANGE, MUFFLE_FROM } from '../src/audio/spatial.js';

const L = { x: 0, y: 0, z: 0, yaw: 0 };   // facing -z, right hand is +x

test('a sound on your right pans right, on your left pans left', () => {
  assert.ok(spatialize(L, 5, 0, 0).pan > 0.5);
  assert.ok(spatialize(L, -5, 0, 0).pan < -0.5);
  assert.ok(Math.abs(spatialize(L, 0, 0, -5).pan) < 1e-9);
});

test('pan follows the camera yaw', () => {
  // Turn 90 degrees left (yaw +pi/2): now facing -x, so +z is on the left... and -z on the right.
  const turned = { ...L, yaw: Math.PI / 2 };
  assert.ok(spatialize(turned, 0, 0, -5).pan > 0.5);
  assert.ok(spatialize(turned, 0, 0, 5).pan < -0.5);
  assert.ok(spatialize(turned, -5, 0, 0).front > 0.99);
});

test('gain is full nearby, falls off smoothly and is silent past the range', () => {
  assert.equal(spatialize(L, 1, 0, 0).gain, 1);
  let prev = 2;
  for (let d = 2; d < HEAR_RANGE; d += 2) {
    const g = spatialize(L, d, 0, 0).gain;
    assert.ok(g < prev && g > 0, 'monotone at ' + d);
    prev = g;
  }
  assert.equal(spatialize(L, HEAR_RANGE + 0.1, 0, 0), null);
  assert.equal(spatialize(L, NaN, 0, 0), null);
});

test('muffled only beyond the muffle distance, more the farther', () => {
  assert.equal(spatialize(L, 0, 0, -(MUFFLE_FROM - 1)).cutoff, 20000);
  const a = spatialize(L, 0, 0, -(MUFFLE_FROM + 3)).cutoff, b = spatialize(L, 0, 0, -(HEAR_RANGE - 1)).cutoff;
  assert.ok(a < 20000 && b < a && b > 500);
});

test('sounds behind you are a little duller', () => {
  assert.ok(spatialize(L, 0, 0, 6).cutoff < spatialize(L, 0, 0, -6).cutoff);
});

test('very close sounds barely pan', () => {
  assert.ok(Math.abs(spatialize(L, 0.5, 0, 0).pan) < 0.2);
});

test('bearingPan matches the side of a direction', () => {
  assert.ok(bearingPan(L, 3, 0) > 0.5);
  assert.ok(bearingPan(L, -3, 0) < -0.5);
  assert.equal(bearingPan(L, 0, 0), 0);
});
