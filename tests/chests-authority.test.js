// The rules of a chest (authority.chestTake, authority.chestPut): a shelf of item keys to share. Taking
// copies a key into your satchel and you remember it; leaving copies a key you carry onto the shelf.
// Nothing runs out, except from the chests the world filled (`once`), where a thing is there once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, GROUND } from './net-harness.mjs';
import { CHEST_SLACK } from '../src/core/authority.js';
import { CHEST_SLOTS } from '../src/world/world.js';
import { BLOCK, AIR } from '../src/world/blocks.js';
import { items } from '../src/items/items.js';

const CHEST = BLOCK.chest.id;

// A game with a chest two steps in front of the local player. Story rules: nothing is remembered yet.
function setup({ mode = 'story', items: shelf = null, once = false } = {}) {
  const g = makeGame({ mode });
  const me = g.localPlayer, p = me.body.pos;
  const at = { x: Math.floor(p.x), y: GROUND + 1, z: Math.floor(p.z) - 2 };
  g.world.set(at.x, at.y, at.z, CHEST);
  if (shelf) g.world.setChest(at.x, at.y, at.z, shelf, once);
  g.events.length = 0;
  const take = (key, who = 'local', c = at) => g.authority.chestTake(who, c.x, c.y, c.z, key);
  const put = (key, who = 'local', c = at) => g.authority.chestPut(who, c.x, c.y, c.z, key);
  // remember a thing and carry it, as harvesting it would
  const carry = (key, slot) => { me.unlocked.add(key); assert.equal(g.authority.setSlot('local', slot, key), true); };
  return { g, me, at, take, put, carry, shelfNow: () => g.world.chestAt(at.x, at.y, at.z) };
}

test('taking from a chest: you remember the thing, it lands in your satchel, and the chest keeps its copy', () => {
  const { g, me, at, take, shelfNow } = setup({ items: ['oak_planks', 'stone'] });
  assert.equal(me.unlocked.has('stone'), false);
  assert.equal(take('stone'), true);
  assert.equal(me.unlocked.has('stone'), true);
  assert.equal(me.inventory.get(0), 'stone', 'first empty hotbar slot');
  assert.deepEqual(shelfNow(), { items: ['oak_planks', 'stone'], once: false }, 'nothing runs out');
  assert.ok(g.saw('item:unlocked', e => e.id === 'local' && e.key === 'stone' && e.source === 'chest' && e.slot === 0));
  assert.equal(g.count('inventory:changed', e => e.id === 'local'), 1);
  assert.deepEqual(g.events.filter(([t]) => t === 'chest:taken').map(([, e]) => e), [{ ...at, key: 'stone', by: 'local' }]);
  assert.equal(g.saw('chest:changed'), false, 'the shelf did not change');

  assert.equal(take('stone'), true, 'again: still there to take');
  assert.equal(me.inventory.slots.filter(k => k === 'stone').length, 1, 'never twice in a satchel');
  assert.equal(g.count('chest:taken'), 2);
});

test('a taken thing comes to hand: from the satchel if you carry it, back again if you let it go', () => {
  const { g, me, take, carry } = setup({ items: ['stone', 'torch'] });
  carry('stone', 20);
  g.events.length = 0;
  assert.equal(take('stone'), true);
  assert.equal(me.inventory.held(), 'stone', 'it came out of the satchel into the hand');
  assert.equal(me.inventory.get(20), null);
  assert.equal(g.count('inventory:changed', e => e.id === 'local'), 1);
  assert.equal(g.saw('item:unlocked'), false, 'it was remembered already');
  assert.ok(g.saw('chest:taken', e => e.key === 'stone'));

  me.unlocked.add('torch');                           // remembered once, then let go
  g.events.length = 0;
  assert.equal(take('torch'), true);
  assert.equal(me.inventory.held(), 'torch', 'the hand was full: the next hotbar slot, and that one is selected');
  assert.equal(me.inventory.has('stone'), true);
  assert.equal(g.count('inventory:changed', e => e.id === 'local'), 1);
  assert.ok(g.saw('inventory:selected', e => e.id === 'local' && e.slot === me.inventory.selected));
  assert.equal(g.saw('item:unlocked'), false);

  g.events.length = 0;                                // already in the hotbar: only the selection moves
  assert.equal(take('stone'), true);
  assert.equal(me.inventory.held(), 'stone');
  assert.equal(g.saw('inventory:changed'), false);
});

test('with everything remembered (multiplayer) a taken thing still lands in the satchel', () => {
  const { me, take, shelfNow } = setup({ mode: 'host', items: ['diamond_block'] });
  assert.equal(me.unlocked.has('diamond_block'), true);
  assert.equal(me.inventory.has('diamond_block'), false);
  assert.equal(take('diamond_block'), true);
  assert.equal(me.inventory.get(0), 'diamond_block');
  assert.deepEqual(shelfNow().items, ['diamond_block']);
});

test('a full satchel still remembers what it cannot pack', () => {
  const { g, me, take } = setup({ items: ['torch'] });
  const keys = items.ITEMS.map(i => i.key).filter(k => k !== 'torch').slice(0, me.inventory.slots.length);
  keys.forEach((k, i) => { me.unlocked.add(k); me.inventory.set(i, k); });
  assert.equal(me.inventory.firstEmpty(), -1);
  assert.equal(take('torch'), true);
  assert.equal(me.unlocked.has('torch'), true);
  assert.equal(me.inventory.has('torch'), false);
  assert.ok(g.saw('chest:taken', e => e.key === 'torch'));
});

test('a chest the world filled gives each thing once', () => {
  const { g, me, at, take, shelfNow } = setup({ items: ['torch', 'diamond'], once: true });
  assert.equal(take('torch'), true);
  assert.deepEqual(shelfNow(), { items: ['diamond'], once: true });
  assert.equal(me.inventory.get(0), 'torch');
  const order = g.events.filter(([t]) => t.startsWith('chest:')).map(([t, e]) => [t, e]);
  assert.deepEqual(order, [['chest:changed', at], ['chest:taken', { ...at, key: 'torch', by: 'local' }]]);
  assert.equal(take('torch'), false, 'gone from the shelf');
  assert.equal(take('diamond'), true);
  assert.deepEqual(shelfNow(), { items: [], once: true }, 'empty, and still the world\'s chest');
  assert.equal(g.count('chest:taken'), 2);

  // even something you already carry leaves a `once` chest: it was there once
  const again = setup({ items: ['torch'], once: true });
  again.carry('torch', 3);
  assert.equal(again.take('torch'), true);
  assert.deepEqual(again.shelfNow().items, []);
  assert.equal(again.me.inventory.indexOf('torch'), 3);
});

test('chestTake refuses: no chest there, the key is not in it, out of reach, no such player, a fallen player', () => {
  const { g, me, at, take } = setup({ items: ['stone'] });
  const refused = fn => { const n = g.events.length; assert.equal(fn(), false); assert.equal(g.events.length, n, 'a refusal changes nothing and says nothing'); };

  refused(() => take('torch'));                                                   // not on the shelf
  refused(() => take(null));
  refused(() => take(7));
  refused(() => take('stone', 'ghost'));                                          // nobody
  refused(() => g.authority.chestTake('local', at.x + 1, at.y, at.z, 'stone'));   // air beside the chest
  refused(() => g.authority.chestTake('local', at.x, at.y - 1, at.z, 'stone'));   // the grass under it
  refused(() => g.authority.chestTake('local', at.x + 0.5, at.y, at.z, 'stone')); // not a cell
  refused(() => g.authority.chestTake('local', String(at.x), at.y, at.z, 'stone'));
  refused(() => g.authority.chestTake('local', at.x, at.y, at.z));

  // a block that is not a chest, even with a shelf left behind by a damaged save
  g.world.setRaw(at.x + 2, at.y, at.z, BLOCK.stone.id);
  g.world.setChest(at.x + 2, at.y, at.z, ['stone']);
  refused(() => g.authority.chestTake('local', at.x + 2, at.y, at.z, 'stone'));

  // a chest with nothing ever put in it, and a shelf holding a key that is no item
  g.world.setRaw(at.x - 1, at.y, at.z, CHEST);
  refused(() => g.authority.chestTake('local', at.x - 1, at.y, at.z, 'stone'));
  g.world.setChest(at.x - 1, at.y, at.z, ['not_an_item']);
  refused(() => g.authority.chestTake('local', at.x - 1, at.y, at.z, 'not_an_item'));

  me.dead = true;
  refused(() => take('stone'));
  me.dead = false;

  me.body.pos.z += 20;                                                            // walked away
  refused(() => take('stone'));
  assert.equal(me.unlocked.size, 0);
  assert.equal(me.inventory.firstEmpty(), 0);
});

test('a chest is used from as far as a block is placed, plus a little slack', () => {
  const { g, me, at, take } = setup({ items: ['stone'] });
  const reach = g.config.player.reach, eye = g.config.player.eye;
  const dy = at.y + 0.5 - (GROUND + 1 + eye);
  // stand so the eye is exactly `d` from the middle of the chest, straight along z
  const standAt = d => { me.body.pos.x = at.x + 0.5; me.body.pos.z = at.z + 0.5 + Math.sqrt(d * d - dy * dy); };
  assert.equal(CHEST_SLACK, 2);
  standAt(reach + 1.5);                       // where a block can still be placed
  assert.equal(take('stone'), true);
  standAt(reach + CHEST_SLACK - 0.01);
  assert.equal(take('stone'), true);
  standAt(reach + CHEST_SLACK + 0.01);
  assert.equal(take('stone'), false);
  me.unlocked.add('stone');
  assert.equal(g.authority.chestPut('local', at.x, at.y, at.z, 'stone'), false, 'the same rule for leaving');
});

test('leaving a copy: the shelf gains the key, you keep yours, and a shelf holds a key once', () => {
  const { g, me, at, put, carry, shelfNow } = setup();
  assert.equal(shelfNow(), null, 'a chest nobody used has no shelf yet');
  carry('oak_planks', 0);
  carry('torch', 12);
  g.events.length = 0;
  assert.equal(put('oak_planks'), true);
  assert.deepEqual(shelfNow(), { items: ['oak_planks'], once: false });
  assert.equal(me.inventory.get(0), 'oak_planks', 'a copy: yours stays');
  assert.deepEqual(g.events, [['chest:changed', at]]);
  assert.equal(put('torch'), true, 'from the satchel as well as the hotbar');
  assert.deepEqual(shelfNow().items, ['oak_planks', 'torch']);
  assert.equal(put('oak_planks'), false, 'already on the shelf');
  assert.equal(g.count('chest:changed'), 2);
});

test('chestPut refuses: no chest there, a key you do not carry, a full shelf, out of reach, a fallen player', () => {
  const { g, me, at, put, carry, shelfNow } = setup();
  carry('stone', 0);
  const refused = fn => { const n = g.events.length; assert.equal(fn(), false); assert.equal(g.events.length, n); };

  me.unlocked.add('torch');                                                      // remembered, but not carried
  refused(() => put('torch'));
  refused(() => put('not_an_item'));
  refused(() => put(null));
  refused(() => put(3));
  refused(() => put('stone', 'ghost'));
  refused(() => g.authority.chestPut('local', at.x + 1, at.y, at.z, 'stone'));   // no chest there
  refused(() => g.authority.chestPut('local', at.x, at.y + 0.5, at.z, 'stone'));
  assert.equal(g.world.chests.size, 0, 'a refusal never makes a shelf');

  const others = items.ITEMS.map(i => i.key).filter(k => k !== 'stone').slice(0, CHEST_SLOTS);
  g.world.setChest(at.x, at.y, at.z, others);
  refused(() => put('stone'));                                                    // full: 27 places
  assert.equal(shelfNow().items.length, CHEST_SLOTS);
  g.world.setChest(at.x, at.y, at.z, others.slice(1));
  assert.equal(put('stone'), true, 'one place free');
  assert.equal(shelfNow().items.length, CHEST_SLOTS);

  g.world.setChest(at.x, at.y, at.z, []);
  me.dead = true;
  refused(() => put('stone'));
  me.dead = false;
  me.body.pos.z += 20;
  refused(() => put('stone'));
});

test('breaking a chest takes its shelf with it; a chest put down starts empty', () => {
  const { g, me, at, shelfNow } = setup({ items: ['torch', 'stone'], once: true });
  assert.equal(g.authority.breakBlock('local', at.x, at.y, at.z), true);
  assert.equal(g.world.get(at.x, at.y, at.z), AIR);
  assert.equal(shelfNow(), null);
  assert.equal(g.world.chests.size, 0);
  assert.ok(g.saw('chest:changed', e => e.x === at.x && e.y === at.y && e.z === at.z));
  assert.equal(g.authority.chestTake('local', at.x, at.y, at.z, 'torch'), false);
  assert.equal(me.unlocked.has('chest'), true, 'breaking it remembers the chest itself, as before');

  g.events.length = 0;
  assert.equal(g.authority.placeBlock('local', at.x, at.y, at.z, 'chest'), true);
  assert.equal(shelfNow(), null, 'no shelf yet: an empty, ordinary chest');
  assert.equal(g.saw('chest:changed'), false);
  assert.equal(g.authority.chestTake('local', at.x, at.y, at.z, 'torch'), false);
  me.unlocked.add('stone'); me.inventory.set(4, 'stone');
  assert.equal(g.authority.chestPut('local', at.x, at.y, at.z, 'stone'), true);
  assert.deepEqual(shelfNow(), { items: ['stone'], once: false }, 'not the world\'s chest any more');
});

test('the shelf follows the block however the cell changes', () => {
  const { g, at, shelfNow } = setup({ items: ['torch'] });
  // the host's word on a client arrives as a plain world.set
  g.world.set(at.x, at.y, at.z, AIR, { by: 'net' });
  assert.equal(shelfNow(), null);
  assert.equal(g.count('chest:changed'), 1);
  // a shelf left where no chest is (a damaged save) does not come alive under a new chest
  g.world.setChest(at.x, at.y, at.z, ['diamond'], true);
  g.world.set(at.x, at.y, at.z, CHEST, { by: 'net' });
  assert.equal(shelfNow(), null);
  assert.equal(g.count('chest:changed'), 2);
  // one kind of block replacing another leaves every other chest alone
  g.world.setChest(at.x, at.y, at.z, ['stone']);
  g.world.set(at.x + 1, at.y, at.z, BLOCK.stone.id);
  g.world.set(at.x + 1, at.y, at.z, AIR);
  assert.deepEqual(shelfNow().items, ['stone']);
  assert.equal(g.count('chest:changed'), 2);
});

test('two players share one shelf: what one leaves the other can take', () => {
  const { g, at, put, take, carry, shelfNow } = setup({ mode: 'host' });
  const sam = g.makePlayer('c1', 'Sam');
  g.players.set(sam.id, sam);
  g.authority.respawn(sam.id);
  sam.body.pos.x = at.x + 0.5; sam.body.pos.z = at.z + 2.5;
  carry('gold_block', 0);
  assert.equal(put('gold_block'), true);
  assert.equal(take('gold_block', 'c1'), true);
  assert.equal(sam.inventory.get(0), 'gold_block');
  assert.ok(g.saw('chest:taken', e => e.by === 'c1' && e.key === 'gold_block'));
  assert.ok(g.saw('inventory:changed', e => e.id === 'c1'));
  assert.deepEqual(shelfNow().items, ['gold_block'], 'still there for the next one');
});
