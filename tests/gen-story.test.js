// Story mode (lane V1, phase 2): the paper block and the prologue in the cabin.
// Run with `node --test 'tests/*.test.js'`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, BLOCK, breakInfo } from '../src/world/blocks.js';
import { items } from '../src/items/items.js';

test('paper is block 55: a white stack, quick by hand, remembers nothing, never an item', () => {
  const p = BLOCKS[55];
  assert.equal(p, BLOCK.paper);
  assert.equal(p.name, 'Paper Stack');
  assert.equal(p.render, 'cube');
  assert.ok(p.opaque && p.solid && p.breakable);
  assert.equal(p.hardness, 0.2);
  assert.equal(p.tool, null);
  assert.deepEqual(p.drops, []);
  assert.equal(p.category, 'furniture');
  assert.deepEqual(breakInfo(p, null), { time: 0.2, harvest: true });
  assert.deepEqual(breakInfo(p, { type: 'pickaxe', tier: 4 }), { time: 0.2, harvest: true });
  // white: every channel of every face colour is light
  for (const face of ['top', 'side', 'bottom']) {
    const hex = p.colors[face];
    for (let k = 1; k < 7; k += 2) assert.ok(parseInt(hex.slice(k, k + 2), 16) >= 0xe0, face + ' ' + hex);
  }
  // the ids before it are untouched
  assert.equal(BLOCKS[54].key, 'sign');
  assert.equal(BLOCKS[53].key, 'deep_stone');
  assert.equal(items.get('paper'), null, 'paper is never an item');
});
