// Memory map tests: painting in around the player, fading back to the remembered floor, stamps, saving.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK } from '../src/world/blocks.js';
import { createMemoryMap } from '../src/render/memoryMap.js';

function flatWorld() {
  const w = new World({ sx: 64, sy: 32, sz: 64, chunk: 16, sea: 4 });
  for (let z = 0; z < 64; z++) for (let x = 0; x < 64; x++) for (let y = 0; y <= 10; y++) w.setRaw(x, y, z, BLOCK.stone.id);
  w.recomputeTops();
  return w;
}
const run = (m, seconds, pos) => { for (let t = 0; t < seconds; t += 1 / 60) m.update(1 / 60, pos); };

test('the ground around the player paints in, then fades back to 62% of what it was', () => {
  const m = createMemoryMap(flatWorld());
  const pos = { x: 32.5, y: 11, z: 32.5 };
  run(m, 1.5, pos);
  assert.ok(m.at(32, 32) > 0.99, 'under the player fully painted');
  assert.ok(m.at(32 + 5, 32) > 0.1 && m.at(32 + 5, 32) < 0.9, 'soft edge');
  assert.equal(m.at(32 + 9, 32), 0, 'nothing beyond 7 blocks');
  run(m, 30, null);
  assert.ok(Math.abs(m.at(32, 32) - 0.62) < 0.01, 'settles on the remembered floor');
});

test('nothing paints while flying high above the ground', () => {
  const m = createMemoryMap(flatWorld());
  run(m, 1, { x: 20.5, y: 30, z: 20.5 });
  assert.equal(m.at(20, 20), 0);
});

test('stamps: permanent ones stay, others fade away', () => {
  const m = createMemoryMap(flatWorld());
  m.stamp(10.5, 10.5, 2.6, 1, true);
  m.stamp(40.5, 40.5, 2.6, 1, false);
  assert.ok(m.at(10, 10) > 0.99 && m.at(40, 40) > 0.99);
  run(m, 40, null);
  assert.ok(m.at(10, 10) > 0.99, 'permanent');
  assert.equal(m.at(40, 40), 0, 'faded');
});

test('update reports when the bytes changed (every third frame while something moves)', () => {
  const m = createMemoryMap(flatWorld());
  m.stamp(10.5, 10.5, 3, 1, false);
  let changed = 0;
  for (let i = 0; i < 6; i++) if (m.update(1 / 60, null)) changed++;
  assert.equal(changed, 2);
  assert.ok(m.bytes[10 * 64 + 10] > 240);
});

test('toBytes / fromBytes round-trip the permanent memory', () => {
  const a = createMemoryMap(flatWorld());
  a.stamp(12.5, 30.5, 4.5, 0.7, true);
  const bytes = a.toBytes();
  assert.equal(bytes.length, 64 * 64);
  const b = createMemoryMap(flatWorld());
  assert.equal(b.fromBytes(bytes), true);
  assert.ok(Math.abs(b.at(12, 30) - 0.7) < 0.01);
  assert.equal(b.fromBytes(new Uint8Array(5)), false, 'wrong size is ignored');
});

test('colour level: at strength 0 walking paints nothing, but stamps still do', () => {
  const m = createMemoryMap(flatWorld());
  for (let t = 0; t < 2; t += 1 / 60) m.update(1 / 60, { x: 32.5, y: 11, z: 32.5 }, true, 0, 0.3);
  assert.equal(m.at(32, 32), 0, 'no trail');
  m.stamp(20.5, 20.5, 2.6, 1, true);
  assert.ok(m.at(20, 20) > 0.99, 'the stamp paints');
});

test('colour level: a weaker, smaller trail at a low level', () => {
  const m = createMemoryMap(flatWorld());
  for (let t = 0; t < 2; t += 1 / 60) m.update(1 / 60, { x: 32.5, y: 11, z: 32.5 }, true, 0.4, 0.5);
  assert.ok(Math.abs(m.at(32, 32) - 0.4) < 0.01, 'capped at the strength: ' + m.at(32, 32));
  assert.equal(m.at(32 + 4, 32), 0, 'radius 3.5 instead of 7');
  run(m, 30, null);
  assert.ok(Math.abs(m.at(32, 32) - 0.4 * 0.62) < 0.01, 'remembered at 62% of that');
});
