// save.js: story progress, the host's players by name, and a client that never touches a save.
// (What chests hold is saved too: tests/chests-save.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSave } from '../src/core/save.js';
import { makeGame, installStorage } from './net-harness.mjs';

const storage = installStorage();

test('story progress is saved under `story` and comes back from load', () => {
  storage.clear();
  const g = makeGame({ mode: 'story' });
  g.story = { toJSON: () => ({ phase: 'outside', items: { punch_tree: { done: true, at: 12 } }, ticks: 1 }) };
  const save = createSave(g.config);
  assert.equal(save.write(g), true);
  const back = save.load();
  assert.deepEqual(back.story, { phase: 'outside', items: { punch_tree: { done: true, at: 12 } }, ticks: 1 });
  assert.equal(back.players, undefined);
});

test('a save without a story (older saves, multiplayer) loads with no story field', () => {
  storage.clear();
  const g = makeGame({ mode: 'story' });
  const save = createSave(g.config);
  save.write(g);
  assert.equal(save.load().story, undefined);
});

test('a host saves every other player by name under its own key', () => {
  storage.clear();
  const g = makeGame({ mode: 'host' });
  g.net = { role: 'host', playerStates: () => ({ Sam: { unlocked: ['stone'], inventory: { slots: ['stone'], selected: 0 }, health: 20, pos: [1, 2, 3] } }) };
  const save = createSave(g.config);
  assert.equal(save.write(g), true);
  assert.equal(g.config.save.key, 'memory-game-host-v1');
  assert.deepEqual(save.load().players.Sam.pos, [1, 2, 3]);
  assert.equal(storage.getItem(makeGame({ mode: 'story' }).config.save.key), null, 'the story save is untouched');
});

test('a client never saves, loads or clears, even though its key is the story key', () => {
  storage.clear();
  const story = makeGame({ mode: 'story' });
  createSave(story.config).write(story);
  const before = storage.getItem(story.config.save.key);
  assert.ok(before, 'the story wrote its save');

  const g = makeGame({ mode: 'join', room: 'ABCD' });
  const save = createSave(g.config);
  assert.equal(save.write(g), false);
  assert.equal(save.load(), null);
  save.clear();
  assert.equal(g.config.save.key, story.config.save.key, 'a client shares the story\'s key');
  assert.equal(storage.getItem(story.config.save.key), before);
});

test('a save goes to the storage it is given, and a host with no player of its own saves no player', () => {
  storage.clear();
  const own = new Map();
  const box = { getItem: k => own.get(k) ?? null, setItem: (k, v) => own.set(k, v), removeItem: k => own.delete(k) };
  const g = makeGame({ mode: 'host', player: false });
  g.world.set(3, 11, 3, 1);
  g.net = { role: 'host', playerStates: () => ({ Kim: { unlocked: [], inventory: { slots: [], selected: 0 }, health: 20, pos: null } }) };
  const save = createSave(g.config, box);
  assert.equal(save.write(g), true);
  assert.equal(storage.getItem(g.config.save.key), null, 'nothing in localStorage');
  const back = save.load();
  assert.equal(back.player, null);
  assert.equal(back.memory, null, 'no renderer, no memory map');
  assert.deepEqual(Object.keys(back.players), ['Kim']);
  assert.equal(back.edits.idx.length, back.edits.ids.length);
  save.clear();
  assert.equal(own.size, 0);
});

test('a null key saves nothing', () => {
  const g = makeGame({ mode: 'host' });
  g.config.save.key = null;
  const save = createSave(g.config);
  assert.equal(save.write(g), false);
  assert.equal(save.load(), null);
});
