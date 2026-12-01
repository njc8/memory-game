// The step line's rules (src/story/steps.js): every chapter walked in order by changing the facts, the
// block-in-hand rule, the counts, and the sentences held against the chapter table in docs/STORY.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  STEPS, SCROLL, PLANKS, MINE_STAGES, stepsOf, currentStep, stepLine, countText, ringFor, satchelRingFor,
} from '../src/story/steps.js';

// facts with a set of remembered keys
const facts = (o = {}, remembered = []) => ({ has: k => remembered.includes(k), held: null, holdsBlock: false, ...o });
const idOf = (ch, f) => { const s = currentStep(ch, f); return s ? s.id : null; };
// the two long dashes the player never reads (by character code, so this file has none either)
const LONG_DASH = new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']');

// ---------------------------------------------------------------- the words

// The "Steps, shown one at a time" column of docs/STORY.md's chapter table, per chapter.
function tableSteps() {
  const md = fs.readFileSync(new URL('../docs/STORY.md', import.meta.url), 'utf8');
  const out = {};
  for (const line of md.split('\n')) {
    const m = /^\| ([1-5]) \|/.exec(line);
    if (!m) continue;
    const cols = line.split('|').map(c => c.trim());
    out[+m[1]] = cols[4].split(' / ');
  }
  return out;
}

test('the sentences are the chapter table of docs/STORY.md, word for word', () => {
  const table = tableSteps();
  for (let ch = 1; ch <= 5; ch++) {
    // PHASE 5: docs/STORY.md's chapter 3 row is the new one (your own house); lane house brings steps.js to it
    // and removes this line.
    if (ch === 3) continue;
    const mine = stepsOf(ch).map(s => {
      if (ch === 3 && s.id === 'sketch') return stepLine({ ...s, n: 3, of: 9 });
      if (ch === 4 && s.id === 'fight') return s.text.replace(/\.$/, ' (the four tallies).');
      return s.text;
    });
    assert.deepEqual(mine, table[ch], 'chapter ' + ch);
  }
});

test('every step is {id, text, keys}: one plain sentence, keycaps we can draw, no em dash', () => {
  const caps = new Set(['W', 'E', 'click', 'left click', 'scroll']);
  for (let ch = 1; ch <= 5; ch++) {
    const list = stepsOf(ch);
    assert.ok(list.length >= 2, 'chapter ' + ch + ' has steps');
    assert.equal(new Set(list.map(s => s.id)).size, list.length, 'ids are unique in chapter ' + ch);
    for (const s of list.concat([SCROLL])) {
      assert.match(s.text, /^[A-Z].*\.$/, s.text);
      assert.ok(!LONG_DASH.test(s.text), 'no long dash: ' + s.text);
      assert.ok(s.text.length <= 80, 'short enough for one line: ' + s.text);
      assert.ok(Array.isArray(s.keys) && s.keys.length >= 1 && s.keys.every(k => caps.has(k)), 'keys of ' + s.id);
    }
  }
  assert.equal(SCROLL.text, 'Scroll to something that is not a block.');
  assert.deepEqual([...SCROLL.keys], ['scroll']);
  assert.equal(STEPS[0], null);
  assert.equal(currentStep(0, facts()), null);
  assert.equal(currentStep(6, facts()), null, 'free play has no steps');
  assert.deepEqual(stepsOf(9), []);
});

test('what a step carries: its place in the chapter, a copy of its keys, no count unless it counts', () => {
  const s = currentStep(1, facts());
  assert.deepEqual(s, { id: 'walk', text: 'Walk to the tree.', keys: ['W'], n: null, of: null, index: 0, total: 2 });
  s.keys.push('X');
  assert.deepEqual(currentStep(1, facts()).keys, ['W'], 'the data is not shared');
  assert.equal(currentStep(1, undefined).id, 'walk', 'no facts at all: the first step');
  assert.equal(currentStep(3, {}).id, 'sketch', 'empty facts: the first step, nothing thrown');
});

// ---------------------------------------------------------------- chapter by chapter

test('chapter 1: walk to the tree, then hold left click on its trunk', () => {
  assert.equal(idOf(1, facts()), 'walk');
  assert.equal(idOf(1, facts({ nearTree: true })), 'trunk');
  assert.deepEqual(currentStep(1, facts({ nearTree: true })).keys, ['left click']);
  assert.equal(idOf(1, facts({ nearTree: false })), 'walk', 'step back from the tree and it asks you to walk again');
  assert.equal(idOf(1, facts({ nearTree: true }, ['birch_log'])), null, 'a log is remembered: the chapter is over');
  assert.equal(idOf(1, facts({}, ['pine_log'])), null, 'any log, wherever you stand');
});

test('chapter 2: press E, click the planks, click the wooden pickaxe', () => {
  const log = ['oak_log'];
  assert.equal(idOf(2, facts({}, log)), 'satchel');
  assert.deepEqual(currentStep(2, facts({}, log)).keys, ['E']);
  assert.equal(idOf(2, facts({ satchelOpen: true }, log)), 'planks');
  assert.equal(idOf(2, facts({ satchelOpen: true }, [...log, 'oak_planks'])), 'pickaxe');
  assert.equal(idOf(2, facts({ satchelOpen: false }, [...log, 'oak_planks'])), 'satchel', 'closed the satchel half way: press E again');
  // crafted but not in hand yet: clicking it once more puts it there
  assert.equal(idOf(2, facts({ satchelOpen: true }, [...log, 'oak_planks', 'stick', 'wood_pickaxe'])), 'pickaxe');
  assert.equal(idOf(2, facts({ satchelOpen: true, held: 'wood_pickaxe' }, [...log, 'oak_planks'])), null);
  assert.equal(idOf(2, facts({ satchelOpen: false, held: 'wood_pickaxe' })), null, 'in your hand: done, satchel open or not');
  for (const p of PLANKS) assert.equal(idOf(2, facts({ satchelOpen: true }, [p])), 'pickaxe', p);
});

test('chapter 3: fill the sketch, open the chest, take the torch, put it inside', () => {
  const f = o => facts({ sketchTotal: 9, sketchLeft: 9, ...o });
  let s = currentStep(3, f());
  assert.deepEqual([s.id, s.n, s.of, s.index, s.total], ['sketch', 0, 9, 0, 4]);
  s = currentStep(3, f({ sketchLeft: 6 }));
  assert.deepEqual([s.id, s.n, s.of], ['sketch', 3, 9]);
  assert.equal(s.text, 'Click each sketched block to fill it in.', 'the sentence never carries the count');
  assert.equal(stepLine(s), 'Click each sketched block to fill it in (3 of 9).');
  assert.equal(idOf(3, f({ sketchLeft: 1 })), 'sketch');
  assert.equal(idOf(3, f({ sketchLeft: 0 })), 'chest');
  assert.equal(currentStep(3, f({ sketchLeft: 0 })).n, null, 'the chest step does not count');
  assert.equal(idOf(3, f({ sketchLeft: 0, chestOpen: true })), 'take');
  assert.equal(idOf(3, f({ sketchLeft: 0, chestOpen: false })), 'chest', 'closed it without the torch: open it again');
  assert.equal(idOf(3, f({ sketchLeft: 0, chestOpen: true, torchTaken: true })), 'place');
  assert.equal(idOf(3, f({ sketchLeft: 0, torchTaken: true })), 'place', 'chest closed again, torch in the satchel');
  assert.equal(idOf(3, f({ sketchLeft: 0, torchTaken: true, torchInside: true })), null);
});

test('chapter 3 out of order: the torch first, a filled block broken again', () => {
  const f = o => facts({ sketchTotal: 9, sketchLeft: 4, ...o });
  assert.equal(idOf(3, f({ torchTaken: true, torchInside: true })), 'sketch', 'the torch is in, the walls are not');
  assert.equal(idOf(3, f({ sketchLeft: 0, torchInside: true })), null, 'a lantern of your own inside counts without the chest');
  const back = currentStep(3, f({ sketchLeft: 1, torchTaken: true }));
  assert.deepEqual([back.id, back.n, back.of], ['sketch', 8, 9], 'one came out again');
  // counts never leave 0..of, and a sketch with no numbers still shows its sentence
  assert.deepEqual([currentStep(3, f({ sketchLeft: 12 })).n, currentStep(3, f({ sketchLeft: 12 })).of], [0, 9]);
  const bare = currentStep(3, facts());
  assert.deepEqual([bare.id, bare.n, bare.of], ['sketch', null, null]);
  assert.equal(stepLine(bare), 'Click each sketched block to fill it in.');
});

test('chapter 4: make the sword, then the fight until every tally is full', () => {
  const part = [{ type: 'zombie', n: 10, of: 10 }, { type: 'skeleton', n: 3, of: 10 }, { type: 'spider', n: 0, of: 10 }, { type: 'blot', n: 10, of: 10 }];
  const full = part.map(t => ({ ...t, n: t.of }));
  assert.equal(idOf(4, facts({ tallies: part })), 'sword');
  assert.deepEqual(currentStep(4, facts()).keys, ['E']);
  assert.equal(idOf(4, facts({ tallies: part }, ['wood_sword'])), 'sword', 'remembered since chapter 2 is not in hand: the line still asks for it');
  assert.equal(idOf(4, facts({ tallies: part, swordSeen: true })), 'fight', 'once it has been in hand, scrolling away does not send the line back');
  assert.equal(idOf(4, facts({ tallies: part, swordHeld: true })), 'fight');
  assert.equal(currentStep(4, facts({ swordHeld: true, tallies: part })).n, null, 'the tallies count, not the line');
  assert.equal(idOf(4, facts({ swordHeld: true, holdsBlock: true })), 'fight', 'hitting a creature never needs an empty hand');
  assert.equal(idOf(4, facts({ swordHeld: true, tallies: part, fightDone: true })), null);
  assert.equal(idOf(4, facts({ swordHeld: true, tallies: full })), null, 'full tallies end it even without the flag');
  assert.equal(idOf(4, facts({ tallies: [], swordSeen: true })), 'fight', 'no tallies yet is not a finished fight');
});

test('chapter 5: the colour, the rubble in the doorway, the torches, the chest, what is inside', () => {
  assert.deepEqual(MINE_STAGES, ['cave', 'rubble', 'torches', 'chest']);
  assert.deepEqual(stepsOf(5).map(s => s.id), ['cave', 'rubble', 'torches', 'chest', 'take']);
  assert.equal(stepsOf(5)[1].text, 'The way in is blocked: hold your pickaxe, then hold left click on the rubble.');
  const f = o => facts({ mineStage: 'cave', rubbleLeft: 2, held: 'wood_pickaxe', ...o });
  // the way down, in order
  assert.equal(idOf(5, f()), 'cave');
  assert.equal(idOf(5, facts({ rubbleLeft: 2 })), 'cave', 'no stage yet: still on the way');
  assert.equal(idOf(5, f({ mineStage: 'rubble' })), 'rubble', 'at the doorway: the rubble comes before the torches');
  assert.equal(idOf(5, f({ mineStage: 'rubble', rubbleLeft: 1 })), 'rubble', 'one block left is still in the way');
  assert.equal(idOf(5, f({ mineStage: 'rubble', rubbleLeft: 0 })), 'torches', 'the way in is open: now the torches');
  assert.equal(idOf(5, f({ mineStage: 'torches', rubbleLeft: 0 })), 'torches', 'in the tunnel');
  assert.equal(idOf(5, f({ mineStage: 'chest', rubbleLeft: 0 })), 'chest', 'at the end of it');
  assert.equal(idOf(5, f({ mineStage: 'chest', rubbleLeft: 0, chestOpen: true })), 'take');
  assert.equal(idOf(5, f({ mineStage: 'chest', rubbleLeft: 0, chestOpen: false })), 'chest', 'closed it empty handed');
  assert.equal(idOf(5, f({ mineStage: 'chest', rubbleLeft: 0, chestOpen: true, diamondTaken: true })), null);
  assert.equal(idOf(5, f({ mineStage: 'cave', diamondTaken: true })), null, 'the diamond is yours: nothing left to say');
  // each step's place in the chapter
  assert.deepEqual(['cave', 'rubble', 'torches', 'chest'].map(m => currentStep(5, f({ mineStage: m, rubbleLeft: m === 'rubble' ? 2 : 0 })).index), [0, 1, 2, 3]);
  assert.deepEqual([currentStep(5, f({ mineStage: 'rubble' })).index, currentStep(5, f({ mineStage: 'rubble' })).total], [1, 5]);
  // only the rubble being gone opens the way in: a stage that says you are further along does not skip it
  assert.equal(idOf(5, f({ mineStage: 'torches', rubbleLeft: 2 })), 'rubble');
  assert.equal(idOf(5, f({ mineStage: 'chest', rubbleLeft: 2 })), 'rubble');
  assert.equal(idOf(5, facts({ mineStage: 'rubble', held: 'wood_pickaxe' })), 'rubble', 'no count of the rubble yet: it is still in the way');
  // walked back up to the daylight: the line follows where you are
  assert.equal(idOf(5, f({ mineStage: 'cave', rubbleLeft: 0 })), 'cave');
  // a resumed chapter with the doorway already clear goes straight from the cave to the torches
  assert.equal(idOf(5, f({ mineStage: 'rubble', rubbleLeft: 0 })), 'torches');
  // dug a way round the rubble and opened the chest anyway
  assert.equal(idOf(5, f({ mineStage: 'chest', rubbleLeft: 2, chestOpen: true })), 'take');
});

// ---------------------------------------------------------------- the block-in-hand rule

test('a block in hand and something to break: scroll to something that is not a block', () => {
  const trunk = currentStep(1, facts({ nearTree: true, held: 'dirt', holdsBlock: true }));
  assert.deepEqual(trunk, { id: 'scroll', text: 'Scroll to something that is not a block.', keys: ['scroll'], n: null, of: null, index: 1, total: 2, instead: 'trunk' });
  assert.equal(idOf(1, facts({ nearTree: true, held: null, holdsBlock: false })), 'trunk', 'an empty hand breaks');
  assert.equal(idOf(1, facts({ nearTree: true, held: 'stick', holdsBlock: false })), 'trunk', 'so does anything that is not a block');
  assert.equal(idOf(1, facts({ nearTree: false, holdsBlock: true })), 'walk', 'walking there first: no need to scroll yet');

  const rubble = currentStep(5, facts({ mineStage: 'rubble', rubbleLeft: 2, held: 'torch', holdsBlock: true }));
  assert.deepEqual([rubble.id, rubble.instead, rubble.index, rubble.total], ['scroll', 'rubble', 1, 5]);
  assert.equal(idOf(5, facts({ mineStage: 'rubble', rubbleLeft: 2, held: 'wood_pickaxe' })), 'rubble');
  assert.equal(idOf(5, facts({ mineStage: 'rubble', rubbleLeft: 0, holdsBlock: true })), 'torches', 'nothing left to break');
});

test('steps that do not break never ask you to scroll', () => {
  const block = { held: 'oak_planks', holdsBlock: true };
  assert.equal(idOf(2, facts({ ...block })), 'satchel');
  assert.equal(idOf(2, facts({ ...block, satchelOpen: true })), 'planks');
  assert.equal(idOf(3, facts({ ...block, sketchTotal: 9, sketchLeft: 5 })), 'sketch', 'a block in hand is what fills a sketched cell');
  assert.equal(idOf(3, facts({ ...block, sketchLeft: 0 })), 'chest');
  assert.equal(idOf(3, facts({ held: 'torch', holdsBlock: true, sketchLeft: 0, torchTaken: true })), 'place');
  assert.equal(idOf(5, facts({ ...block, mineStage: 'cave', rubbleLeft: 2 })), 'cave');
  assert.equal(idOf(5, facts({ ...block, mineStage: 'torches', rubbleLeft: 0 })), 'torches');
  assert.equal(idOf(5, facts({ ...block, mineStage: 'chest', rubbleLeft: 0 })), 'chest', 'a chest opens whatever you hold');
});

// ---------------------------------------------------------------- the count in the sentence

test('the count goes before the full stop, and only when there is one', () => {
  assert.equal(countText(3, 9), '(3 of 9)');
  assert.equal(countText(0, 9), '(0 of 9)');
  assert.equal(countText(null, null), '');
  assert.equal(countText(2, 0), '');
  assert.equal(stepLine({ text: 'Press E.', n: null, of: null }), 'Press E.');
  assert.equal(stepLine({ text: 'Press E.' }), 'Press E.');
  assert.equal(stepLine({ text: 'Fill them in.', n: 9, of: 9 }), 'Fill them in (9 of 9).');
  assert.equal(stepLine({ text: 'No stop', n: 1, of: 2 }), 'No stop (1 of 2)');
  assert.equal(stepLine(null), '');
});

// ---------------------------------------------------------------- where the crayon goes

test('ringFor: the trunk, the nearest sketched cell, the chest, inside the house, the cave, the rubble', () => {
  const at = {
    tree: { x: 40, y: 31, z: 52 }, chest: { x: 60, y: 30, z: 61 },
    sketch: [{ x: 58, y: 31, z: 58 }, { x: 62, y: 33, z: 60 }], rubble: [{ x: 90, y: 20, z: 90 }, { x: 90, y: 21, z: 90 }],
    inside: { x0: 59, y0: 30, z0: 59, x1: 61, y1: 32, z1: 61 }, cave: { x: 80, y: 28, z: 85 },
    from: { x: 62.5, y: 31, z: 60.5 },
  };
  const step = (ch, f) => currentStep(ch, facts(f));
  assert.deepEqual(ringFor(1, step(1, {}), at), { x: 40, y: 31, z: 52, kind: 'block', r: 0 });
  assert.deepEqual(ringFor(1, step(1, { nearTree: true }), at), { x: 40, y: 31, z: 52, kind: 'block', r: 0 });
  assert.deepEqual(ringFor(1, step(1, { nearTree: true, holdsBlock: true }), at), { x: 40, y: 31, z: 52, kind: 'block', r: 0 }, 'the scroll step keeps the ring on the trunk');
  assert.equal(ringFor(2, step(2, {}), at), null, 'the satchel steps have no place in the world');
  assert.deepEqual(ringFor(3, step(3, { sketchLeft: 2, sketchTotal: 9 }), at), { x: 62, y: 33, z: 60, kind: 'cell', r: 0 }, 'the nearest empty cell');
  assert.deepEqual(ringFor(3, step(3, { sketchLeft: 2 }), { ...at, from: null }), { x: 58, y: 31, z: 58, kind: 'cell', r: 0 }, 'no player place: the first');
  assert.deepEqual(ringFor(3, step(3, { sketchLeft: 0 }), at), { x: 60, y: 30, z: 61, kind: 'block', r: 0 });
  assert.equal(ringFor(3, step(3, { sketchLeft: 0, chestOpen: true }), at), null, 'the chest screen is up');
  assert.deepEqual(ringFor(3, step(3, { sketchLeft: 0, torchTaken: true }), at), { x: 60.5, y: 30.6, z: 60.5, kind: 'point', r: 1.1 });
  assert.equal(ringFor(4, step(4, { swordHeld: true }), at), null);
  assert.deepEqual(ringFor(5, step(5, { rubbleLeft: 2 }), at), { x: 80.5, y: 29, z: 85.5, kind: 'point', r: 1.6 });
  assert.equal(ringFor(5, step(5, { mineStage: 'rubble', rubbleLeft: 2 }), { ...at, from: { x: 90.5, y: 21.2, z: 88 } }).y, 21);
  assert.deepEqual(ringFor(5, step(5, { mineStage: 'rubble', rubbleLeft: 2, holdsBlock: true }), { ...at, from: null }), { x: 90, y: 20, z: 90, kind: 'block', r: 0 }, 'the scroll step keeps the ring on the rubble');
  assert.equal(ringFor(5, step(5, { mineStage: 'torches', rubbleLeft: 0 }), at), null, 'the torches are the guide');
  assert.deepEqual(ringFor(5, step(5, { mineStage: 'chest', rubbleLeft: 0 }), at), { x: 60, y: 30, z: 61, kind: 'block', r: 0 });
  assert.equal(ringFor(1, null, at), null);
  assert.equal(ringFor(1, step(1, {}), null), null);
  assert.equal(ringFor(1, step(1, {}), {}), null, 'no tree found: no ring');
  assert.equal(ringFor(3, step(3, { sketchLeft: 2 }), { sketch: [] }), null);
});

test('satchelRingFor: the planks of the wood you have, the pickaxe, the sword, the torch, the diamond', () => {
  const step = (ch, f, r) => currentStep(ch, facts(f, r));
  assert.equal(satchelRingFor(2, step(2, {}), facts()), null, 'press E first');
  assert.equal(satchelRingFor(2, step(2, { satchelOpen: true }, ['birch_log']), facts({}, ['birch_log'])), 'birch_planks');
  assert.equal(satchelRingFor(2, step(2, { satchelOpen: true }), facts()), 'oak_planks');
  assert.equal(satchelRingFor(2, step(2, { satchelOpen: true }, ['oak_planks']), facts()), 'wood_pickaxe');
  assert.equal(satchelRingFor(3, step(3, { sketchLeft: 0, chestOpen: true }), facts()), 'torch');
  assert.equal(satchelRingFor(3, step(3, { sketchLeft: 0 }), facts()), null);
  assert.equal(satchelRingFor(4, step(4, {}), facts()), 'wood_sword');
  assert.equal(satchelRingFor(4, step(4, { swordHeld: true }), facts()), null);
  assert.equal(satchelRingFor(5, step(5, { mineStage: 'chest', rubbleLeft: 0, chestOpen: true }), facts()), 'diamond');
  assert.equal(satchelRingFor(5, null, facts()), null);
});
