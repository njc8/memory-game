// Lane H: the office's memory map (src/render/officePaint.js): stamps that stay and stamps that fade, the
// held path, the torus the shader reads it as, and the margin and guard band round the room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOfficePaint, wetNoise } from '../src/render/officePaint.js';

// a room like lane R's: 20 x 14 blocks somewhere in the middle of the island
const ROOM = { x0: 118, z0: 121, x1: 138, z1: 135 };
const run = (m, seconds) => { let changed = false; for (let t = 0; t < seconds; t += 1 / 60) changed = m.update(1 / 60) || changed; return changed; };

test('the map covers the room, a block of margin and a guard band, at 4 texels a block', () => {
  const m = createOfficePaint(ROOM);
  assert.equal(m.texels, 4);
  assert.deepEqual(m.area, { x0: 117, z0: 120, x1: 139, z1: 136 });
  assert.deepEqual(m.period, { x: 24, z: 18 });
  assert.equal(m.width, 96); assert.equal(m.depth, 72);
  assert.equal(m.bytes.length, 96 * 72);
});

test('a kept stamp stays for good, a passing one fades away in a few seconds', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(122.5, 125.5, 1.5, 1, true);
  m.stamp(132.5, 130.5, 1.5, 1, false);
  assert.ok(m.at(122.5, 125.5) > 0.99 && m.at(132.5, 130.5) > 0.99);
  assert.ok(m.keptAt(122.5, 125.5) > 0.99); assert.equal(m.keptAt(132.5, 130.5), 0);
  assert.ok(run(m, 1), 'the bytes changed');
  assert.ok(m.at(132.5, 130.5) > 0.5 && m.at(132.5, 130.5) < 0.9, 'part faded after a second');
  run(m, 5);
  assert.ok(m.at(122.5, 125.5) > 0.99, 'kept');
  assert.equal(m.at(132.5, 130.5), 0, 'faded');
  assert.equal(m.fading, false);
  assert.equal(m.update(1 / 60), false, 'nothing left to upload');
});

test('a stamp has a soft edge and reaches about its radius, no further than the wet edge allows', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(128, 128, 2, 1, true);
  assert.ok(m.at(128.1, 128.1) > 0.99, 'full in the middle');
  let soft = 0, far = 0;
  for (let a = 0; a < 6.28; a += 0.2) {
    const v = m.at(128 + Math.cos(a) * 1.5, 128 + Math.sin(a) * 1.5);
    if (v > 0.02 && v < 0.98) soft++;
    if (m.at(128 + Math.cos(a) * 2.8, 128 + Math.sin(a) * 2.8) > 0) far++;
  }
  assert.ok(soft > 20, 'the ring three quarters of the way out is partly painted: ' + soft);
  assert.equal(far, 0, 'nothing well beyond the radius');
});

test('the edge is uneven: the same distance out is painted more in some directions than others', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(128, 128, 3, 1, true);
  const ring = [];
  for (let a = 0; a < 6.28; a += 0.1) ring.push(m.at(128 + Math.cos(a) * 2.2, 128 + Math.sin(a) * 2.2));
  assert.ok(Math.max(...ring) - Math.min(...ring) > 0.15, 'spread ' + (Math.max(...ring) - Math.min(...ring)).toFixed(2));
  for (let i = 0; i < 50; i++) { const n = wetNoise(i * 0.37, i * 0.91); assert.ok(n >= 0 && n <= 1); }
});

test('the bytes are the torus the shader reads: texel floor(x * 4) mod width, floor(z * 4) mod depth', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(120.6, 133.4, 0.8, 1, true);
  m.update(0);
  const tx = Math.floor(120.6 * 4) % m.width, tz = Math.floor(133.4 * 4) % m.depth;
  assert.ok(m.bytes[tz * m.width + tx] > 250, 'byte ' + m.bytes[tz * m.width + tx]);
  assert.equal(m.index(120.6, 133.4), tz * m.width + tx);
  // what the shader does: uv = xz / period, wrapped; texel = fract(uv) * size
  const u = (120.6 / m.period.x) % 1, v = (133.4 / m.period.z) % 1;
  assert.equal(Math.floor(u * m.width), tx); assert.equal(Math.floor(v * m.depth), tz);
});

test('paint stops at the margin, and the guard band keeps one period blank from the next', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(118.2, 128, 3, 1, true);                       // against the west wall
  assert.ok(m.at(117.3, 128) > 0.5, 'the margin (the wall\'s own block) takes paint');
  m.update(0);
  let painted = 0;
  for (let i = 0; i < m.bytes.length; i++) if (m.bytes[i]) painted++;
  assert.ok(painted > 100);
  // a point just outside the margin, and the same point one period away, read blank
  for (const x of [116.9, 116.1, 115.2, 139.1, 140.5]) {
    const tx = ((Math.floor(x * 4) % m.width) + m.width) % m.width, tz = Math.floor(128 * 4) % m.depth;
    assert.equal(m.bytes[tz * m.width + tx], 0, 'blank at x ' + x);
    assert.equal(m.at(x, 128), 0);
  }
});

test('a held path stays until it is let go, then fades; what was kept under it stays', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(125, 128, 0.8, 0.9, true);
  for (let x = 125; x <= 131; x += 0.3) m.hold(x, 128, 0.6, 0.95);
  run(m, 8);
  assert.ok(m.at(129, 128) > 0.9, 'held for as long as it is wanted');
  assert.ok(m.holding);
  m.release();
  assert.equal(m.holding, false);
  run(m, 1);
  assert.ok(m.at(129, 128) < 0.9 && m.at(129, 128) > 0.3, 'fading');
  run(m, 5);
  assert.equal(m.at(129, 128), 0, 'gone');
  assert.ok(m.at(125, 128) > 0.85, 'the kept stamp under it is still there');
});

test('clear() takes the room back to grey', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(128, 128, 2, 1, true); m.hold(130, 130, 1, 1); m.stamp(124, 124, 1, 1, false);
  m.clear();
  assert.ok(m.update(0), 'the cleared bytes are uploaded');
  assert.ok(m.bytes.every(b => b === 0));
  assert.equal(m.at(128, 128), 0); assert.equal(m.keptAt(128, 128), 0);
});

test('bad input paints nothing', () => {
  const m = createOfficePaint(ROOM);
  m.stamp(NaN, 128, 2, 1, true); m.stamp(128, 128, 0, 1, true); m.stamp(128, 128, 2, 0, true); m.stamp(128, 128, -1, 1, true);
  assert.equal(m.update(0), false);
});
