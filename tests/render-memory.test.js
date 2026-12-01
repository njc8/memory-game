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

test('erase: a soft-edged disc goes back to pencil, permanent stamps included, and stays gone', () => {
  // two maps painted alike; one has a disc erased
  const paint = () => { const m = createMemoryMap(flatWorld()); m.stamp(30.5, 30.5, 14, 1, true); m.stamp(30.5, 30.5, 4, 1, false); for (let k = 0; k < 3; k++) m.update(1 / 60, null); return m; };
  const m = paint(), ref = paint();
  assert.ok(m.at(30, 30) > 0.99 && m.bytes[30 * 64 + 30] > 250);
  assert.equal(m.erase(30.5, 30.5, 5), true);
  assert.equal(m.at(30, 30), 0, 'the middle is pencil');
  assert.equal(m.at(32, 30), 0, 'and everything inside 45% of the radius');
  const edge = m.at(34, 30);
  assert.ok(edge > 0.05 && edge < ref.at(34, 30) * 0.9, 'a soft edge: ' + edge + ' against ' + ref.at(34, 30));
  assert.equal(m.at(36, 30), ref.at(36, 30), 'untouched beyond the radius');
  assert.ok(m.at(36, 30) > 0.9);
  assert.equal(m.bytes[30 * 64 + 30], 0, 'the bytes are ready to upload at once');
  assert.equal(m.toBytes()[30 * 64 + 30], 0, 'the permanent memory went too');
  assert.ok(ref.toBytes()[30 * 64 + 30] > 250);
  run(m, 40, null);
  assert.equal(m.at(30, 30), 0, 'nothing fades back in');
  assert.ok(m.at(36, 30) > 0.9, 'the rest is still remembered');
  // walking there paints it again, as anywhere
  run(m, 1.5, { x: 30.5, y: 11, z: 30.5 });
  assert.ok(m.at(30, 30) > 0.99);
});

test('erase: nothing to erase, a bad radius or a disc off the map changes nothing', () => {
  const m = createMemoryMap(flatWorld());
  assert.equal(m.erase(30.5, 30.5, 5), false, 'blank already');
  m.stamp(10.5, 10.5, 3, 1, true);
  assert.equal(m.erase(10.5, 10.5, 0), false); assert.equal(m.erase(NaN, 10.5, 4), false); assert.equal(m.erase(-40, -40, 5), false);
  assert.ok(m.at(10, 10) > 0.99);
  assert.equal(m.erase(0.5, 0.5, 40), true, 'a disc over the map\'s corner is clipped to the map');
  assert.equal(m.at(10, 10), 0);
});
