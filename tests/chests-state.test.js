// What a chest holds (world.chests): a shelf of item keys, each at most once, 27 at most, with a `once`
// mark for the chests the world filled. The rules of taking and leaving are in chests-authority.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, CHEST_SLOTS } from '../src/world/world.js';
import { items } from '../src/items/items.js';

const tiny = () => new World({ sx: 16, sy: 16, sz: 16 });

test('a world starts with no chests, and a cell nobody filled has none', () => {
  const w = tiny();
  assert.ok(w.chests instanceof Map);
  assert.equal(w.chests.size, 0);
  assert.equal(w.chestAt(1, 2, 3), null);
  assert.deepEqual(w.serializeChests(), []);
});

test('setChest keeps item keys once each, in order, and the once mark', () => {
  const w = tiny();
  const c = w.setChest(4, 5, 6, ['torch', 'diamond', 'torch', '', 7, null, 'stick'], true);
  assert.deepEqual(c, { items: ['torch', 'diamond', 'stick'], once: true });
  assert.equal(w.chestAt(4, 5, 6), c);
  assert.equal(w.chests.get('4,5,6'), c);
  assert.deepEqual(w.setChest(1, 1, 1, ['stone']), { items: ['stone'], once: false }, 'an ordinary chest by default');
  assert.deepEqual(w.setChest(2, 2, 2, 'torch'), { items: [], once: false }, 'not a list: an empty shelf');
});

test('a shelf has 27 places and never more', () => {
  const w = tiny();
  const keys = items.ITEMS.map(i => i.key);
  assert.ok(keys.length > CHEST_SLOTS);
  assert.equal(CHEST_SLOTS, 27);
  const c = w.setChest(0, 0, 0, keys);
  assert.equal(c.items.length, 27);
  assert.deepEqual(c.items, keys.slice(0, 27));
});

test('chests survive the trip through JSON, and the copy is not the original', () => {
  const w = tiny();
  w.setChest(3, 9, 4, ['torch'], true);
  w.setChest(8, 2, 1, ['oak_planks', 'stone', 'glass']);
  w.setChest(5, 5, 5, []);
  const saved = JSON.parse(JSON.stringify(w.serializeChests()));
  assert.deepEqual(saved, [['3,9,4', { items: ['torch'], once: true }], ['8,2,1', { items: ['oak_planks', 'stone', 'glass'], once: false }], ['5,5,5', { items: [], once: false }]]);

  const back = tiny();
  back.setChest(1, 1, 1, ['wool_white']);            // what generation put there: a save replaces it
  back.applyChests(saved);
  assert.deepEqual(back.serializeChests(), saved);
  assert.equal(back.chestAt(1, 1, 1), null);

  w.serializeChests()[0][1].items.push('diamond');
  assert.deepEqual(w.chestAt(3, 9, 4).items, ['torch'], 'the saved form never reaches back into the world');
});

test('a damaged save cannot break the chests', () => {
  const w = tiny();
  w.applyChests([
    ['1,2,3', { items: ['torch', 'torch', 5, 'x'.repeat(65)], once: 1 }],
    ['not a cell', { items: ['stone'] }], ['1,2', { items: ['stone'] }], [7, { items: ['stone'] }],
    ['4,5,6', null], ['7,8,9', 'torch'], null, 'chest', ['2,2,2'],
    ['-1,0,3', { items: Array.from({ length: 40 }, (_, i) => 'k' + i) }],
  ]);
  assert.deepEqual([...w.chests.keys()], ['1,2,3', '-1,0,3']);
  assert.deepEqual(w.chestAt(1, 2, 3), { items: ['torch'], once: true });
  assert.equal(w.chestAt(-1, 0, 3).items.length, 27);
  for (const bad of [null, undefined, 'x', 3, {}]) { w.applyChests(bad); assert.equal(w.chests.size, 0); }
});
