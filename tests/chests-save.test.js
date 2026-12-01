// Chests are saved with the world and read back (src/core/save.js). main.js restores them the way these
// tests do: generation fills the world's own chests first, then world.applyChests(saved.chests) replaces
// them, so a torch that was taken stays taken and a chest that was broken stays gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSave } from '../src/core/save.js';
import { BLOCK } from '../src/world/blocks.js';
import { makeGame, installStorage, GROUND } from './net-harness.mjs';

const storage = installStorage();
const CHEST = BLOCK.chest.id;

// A story game with the kid's chest (the torch, there once) and a chest of the player's own, both in reach.
function withChests() {
  const g = makeGame({ mode: 'story' });
  const p = g.localPlayer.body.pos, x = Math.floor(p.x), z = Math.floor(p.z);
  const kid = { x: x + 1, y: GROUND + 1, z: z - 1 }, own = { x: x - 1, y: GROUND + 1, z: z - 1 };
  const generate = world => { world.setRaw(kid.x, kid.y, kid.z, CHEST); world.setChest(kid.x, kid.y, kid.z, ['torch'], true); };
  generate(g.world);
  return { g, kid, own, generate };
}

// What main.js does on boot with a save: generate, replay the edits, then the saved chests.
function reload(saved, generate) {
  const g = makeGame({ mode: 'story' });
  generate(g.world);
  if (saved.edits) g.world.applyEdits(saved.edits);
  if (saved.chests) g.world.applyChests(saved.chests);
  return g;
}

test('what every chest holds is written with the world and comes back from load', () => {
  storage.clear();
  const { g, kid, own, generate } = withChests();
  assert.equal(g.authority.placeBlock('local', own.x, own.y, own.z, 'chest'), false, 'the chest is not remembered yet');
  g.localPlayer.unlocked.add('chest').add('oak_planks');
  assert.equal(g.authority.placeBlock('local', own.x, own.y, own.z, 'chest'), true);
  g.authority.setSlot('local', 0, 'oak_planks');
  assert.equal(g.authority.chestPut('local', own.x, own.y, own.z, 'oak_planks'), true);

  const save = createSave(g.config);
  assert.equal(save.write(g), true);
  const saved = save.load();
  assert.deepEqual(saved.chests, [
    [kid.x + ',' + kid.y + ',' + kid.z, { items: ['torch'], once: true }],
    [own.x + ',' + own.y + ',' + own.z, { items: ['oak_planks'], once: false }],
  ]);

  const back = reload(saved, generate);
  assert.equal(back.world.get(own.x, own.y, own.z), CHEST, 'the placed chest is an edit');
  assert.deepEqual(back.world.serializeChests(), g.world.serializeChests());
});

test('a torch taken from the kid\'s chest stays taken after a reload, and a broken chest stays gone', () => {
  storage.clear();
  const { g, kid, generate } = withChests();
  assert.equal(g.authority.chestTake('local', kid.x, kid.y, kid.z, 'torch'), true);
  const save = createSave(g.config);
  save.write(g);
  let back = reload(save.load(), generate);
  assert.deepEqual(back.world.chestAt(kid.x, kid.y, kid.z), { items: [], once: true }, 'generation put the torch back; the save took it out again');

  assert.equal(g.authority.breakBlock('local', kid.x, kid.y, kid.z), true);
  save.write(g);
  back = reload(save.load(), generate);
  assert.notEqual(back.world.get(kid.x, kid.y, kid.z), CHEST);
  assert.equal(back.world.chests.size, 0);
});

test('a save from before chests has no chests field, so the world keeps the ones it generated', () => {
  storage.clear();
  const { g, kid, generate } = withChests();
  const save = createSave(g.config);
  save.write(g);
  const raw = JSON.parse(storage.getItem(g.config.save.key));
  delete raw.chests;
  storage.setItem(g.config.save.key, JSON.stringify(raw));
  const saved = save.load();
  assert.equal(saved.chests, undefined);
  assert.deepEqual(reload(saved, generate).world.chestAt(kid.x, kid.y, kid.z), { items: ['torch'], once: true });

  raw.chests = 'not a list';
  storage.setItem(g.config.save.key, JSON.stringify(raw));
  assert.equal(save.load().chests, undefined, 'a damaged field is dropped, not handed on');
});
