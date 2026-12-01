// The fight's numbers and its tally (src/story/fight.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIGHT, createTally } from '../src/story/fight.js';

const ME = 'local';

test('the fight: ten of each of four kinds, fourteen alive, in a ring round your house', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(FIGHT)), { each: 10, kinds: ['zombie', 'skeleton', 'spider', 'blot'], alive: 14, ring: [9, 20] });
  assert.ok(Object.isFrozen(FIGHT) && Object.isFrozen(FIGHT.kinds) && Object.isFrozen(FIGHT.ring), 'the numbers are one table, never changed in play');
});

test('a fresh tally: four empty tallies, every kind still wanted', () => {
  const t = createTally();
  assert.deepEqual(t.list(), [
    { type: 'zombie', n: 0, of: 10 }, { type: 'skeleton', n: 0, of: 10 }, { type: 'spider', n: 0, of: 10 }, { type: 'blot', n: 0, of: 10 },
  ]);
  assert.deepEqual(t.left(), ['zombie', 'skeleton', 'spider', 'blot']);
  assert.equal(t.done, false);
});

test('only a monster you beat yourself adds a stroke', () => {
  const t = createTally();
  assert.equal(t.count('zombie', ME, ME), true);
  assert.equal(t.count('blot', null, ME), false, 'a blot that burst by itself');
  assert.equal(t.count('blot', undefined, ME), false);
  assert.equal(t.count('skeleton', 'someone-else', ME), false, 'another player beat it');
  assert.equal(t.count('zombie', null, null), false, 'nobody is nobody');
  assert.equal(t.count('zombie', undefined, undefined), false);
  assert.equal(t.count('sheep', ME, ME), false, 'not a monster of the night');
  assert.equal(t.count('toString', ME, ME), false, 'nor a name that only looks like a key');
  assert.deepEqual(t.list().map(x => x.n), [1, 0, 0, 0]);
});

test('a full tally stops counting and its kind stops being wanted', () => {
  const t = createTally();
  for (let i = 0; i < 10; i++) assert.equal(t.count('spider', ME, ME), true, 'stroke ' + (i + 1));
  assert.equal(t.count('spider', ME, ME), false, 'the eleventh spider does not count');
  assert.deepEqual(t.list()[2], { type: 'spider', n: 10, of: 10 });
  assert.deepEqual(t.left(), ['zombie', 'skeleton', 'blot']);
  assert.equal(t.done, false);
});

test('done when all four are full, and not a stroke before', () => {
  const t = createTally();
  for (const k of FIGHT.kinds) for (let i = 0; i < 10; i++) {
    assert.equal(t.done, false);
    t.count(k, ME, ME);
  }
  assert.equal(t.done, true);
  assert.deepEqual(t.left(), []);
  assert.ok(t.list().every(x => x.n === 10 && x.of === 10));
});

test('the tally survives a save, and a fall in the night', () => {
  const a = createTally();
  for (let i = 0; i < 10; i++) a.count('zombie', ME, ME);
  for (let i = 0; i < 4; i++) a.count('blot', ME, ME);
  const saved = JSON.parse(JSON.stringify(a));
  assert.deepEqual(saved, { zombie: 10, skeleton: 0, spider: 0, blot: 4 });
  const b = createTally().fromJSON(saved);
  assert.deepEqual(b.list(), a.list());
  assert.deepEqual(b.left(), ['skeleton', 'spider', 'blot']);
  assert.equal(b.count('zombie', ME, ME), false, 'still full after the load');
  assert.equal(b.count('blot', ME, ME), true);
  assert.equal(b.list()[3].n, 5);
});

test('a broken save never breaks the tally', () => {
  const t = createTally();
  t.count('zombie', ME, ME);
  t.fromJSON({ zombie: 99, skeleton: -3, spider: 'seven', blot: 2.9, dragon: 5 });
  assert.deepEqual(t.list().map(x => x.n), [10, 0, 0, 2], 'clamped, floored, unknown kinds dropped');
  assert.deepEqual(Object.keys(t.toJSON()), ['zombie', 'skeleton', 'spider', 'blot']);
  for (const bad of [null, undefined, 7, 'x', []]) {
    t.fromJSON(bad);
    assert.deepEqual(t.list().map(x => x.n), [0, 0, 0, 0], 'fromJSON(' + JSON.stringify(bad) + ') starts over');
  }
});

test('the numbers can be tuned: other counts, other kinds', () => {
  const t = createTally({ each: 2, kinds: ['zombie', 'blot'] });
  assert.deepEqual(t.list(), [{ type: 'zombie', n: 0, of: 2 }, { type: 'blot', n: 0, of: 2 }]);
  assert.equal(t.count('spider', ME, ME), false, 'not one of this fight\'s kinds');
  t.count('zombie', ME, ME); t.count('zombie', ME, ME); t.count('blot', ME, ME);
  assert.deepEqual(t.left(), ['blot']);
  t.count('blot', ME, ME);
  assert.equal(t.done, true);
  // two tallies never share strokes
  const u = createTally();
  u.count('zombie', ME, ME);
  assert.equal(createTally().list()[0].n, 0);
});
