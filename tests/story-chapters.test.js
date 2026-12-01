// The five chapter goals in node (src/story/triggers.js): a log remembered, a pickaxe in hand, a light
// inside a roofed space you built, alive at dawn, something that shines. Plus the chapter table's words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { BLOCK } from '../src/world/blocks.js';
import {
  sheltered, placedLights, createDawnWatch, rememberedLog, holdsPickaxe, foundShine, RULES,
} from '../src/story/triggers.js';
import * as TABLE from '../src/story/chapters.js';
import { STEPS } from '../src/story/steps.js';
import { FIGHT } from '../src/story/fight.js';
import { createTime } from '../src/core/time.js';
const { CHAPTERS, LAST_CHAPTER, FREE, STORY } = TABLE;

const G = 20;                                   // the grass is at y 20, feet stand at 21
const ID = k => BLOCK[k].id;
function meadow() {
  const world = new World({ sx: 48, sy: 40, sz: 48, chunk: 16, sea: 2 });
  for (let z = 0; z < 48; z++) for (let x = 0; x < 48; x++) for (let y = 0; y <= G; y++) world.setRaw(x, y, z, y === G ? ID('grass') : ID('stone'));
  world.recomputeTops();
  return world;
}
// placed by a player (recorded in world.edits) or generated (setRaw)
const put = (w, x, y, z, k) => w.set(x, y, z, ID(k), { by: 'local' });
const gen = (w, x, y, z, k) => w.setRaw(x, y, z, ID(k));

// A hut: outer walls x0..x1, z0..z1, `h` high from the grass, a roof on top, a doorway in the north wall.
function hut(w, { x0 = 10, z0 = 10, x1 = 14, z1 = 14, h = 2, roof = true, door = true, corners = true, by = put, block = 'oak_planks' } = {}) {
  for (let y = G + 1; y <= G + h; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1;
    const corner = (x === x0 || x === x1) && (z === z0 || z === z1);
    if (!edge || (!corners && corner)) continue;
    if (door && z === z0 && x === Math.floor((x0 + x1) / 2)) continue;
    by(w, x, y, z, block);
  }
  if (roof) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) by(w, x, G + h + 1, z, block);
}

test('a little hut you built, with a doorway and a torch inside, is a lit shelter', () => {
  const w = meadow();
  hut(w);
  put(w, 12, G + 1, 12, 'torch');
  const r = sheltered(w, 12, G + 1, 12);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(r.roof && r.cover >= RULES.shelter.cover && r.walls >= 7);
  // the torch in a corner of the room counts too, and so does a lantern
  put(w, 11, G + 1, 13, 'lantern');
  assert.ok(sheltered(w, 11, G + 1, 13).ok);
});

test('walls without corner blocks still close a room (no squeezing out diagonally)', () => {
  const w = meadow();
  hut(w, { corners: false });
  put(w, 12, G + 1, 12, 'torch');
  assert.ok(sheltered(w, 12, G + 1, 12).ok);
});

test('the smallest shelter: one cell, four walls two high, a roof, the torch inside', () => {
  const w = meadow();
  hut(w, { x0: 20, z0: 20, x1: 22, z1: 22, door: false, corners: false });
  put(w, 21, G + 1, 21, 'torch');
  assert.ok(sheltered(w, 21, G + 1, 21).ok);
});

test('no roof, no shelter', () => {
  const w = meadow();
  hut(w, { roof: false });
  put(w, 12, G + 1, 12, 'torch');
  const r = sheltered(w, 12, G + 1, 12);
  assert.equal(r.ok, false);
  assert.equal(r.roof, false);
});

test('a roof with no walls is not a shelter', () => {
  const w = meadow();
  for (let z = 11; z <= 13; z++) for (let x = 11; x <= 13; x++) put(w, x, G + 3, z, 'oak_planks');
  put(w, 11, G + 1, 11, 'oak_planks'); put(w, 11, G + 2, 11, 'oak_planks');     // one post
  put(w, 12, G + 1, 12, 'torch');
  const r = sheltered(w, 12, G + 1, 12);
  assert.equal(r.ok, false);
  assert.ok(r.roof && r.walls < RULES.shelter.walls, JSON.stringify(r));
});

test('a lean-to (one wall and a roof) is not a shelter', () => {
  const w = meadow();
  for (let x = 10; x <= 14; x++) for (let y = G + 1; y <= G + 2; y++) put(w, x, y, 14, 'oak_planks');
  for (let z = 10; z <= 14; z++) for (let x = 10; x <= 14; x++) put(w, x, G + 3, z, 'oak_planks');
  put(w, 12, G + 1, 12, 'torch');
  const r = sheltered(w, 12, G + 1, 12);
  assert.equal(r.ok, false);
  assert.ok(r.walls <= 3, JSON.stringify(r));
});

test('a house you did not build (the cabin) never counts, even with your torch inside', () => {
  const w = meadow();
  hut(w, { by: gen, block: 'cobblestone' });
  put(w, 12, G + 1, 12, 'torch');
  const r = sheltered(w, 12, G + 1, 12);
  assert.equal(r.ok, false);
  assert.equal(r.roof, false, 'the roof was not placed by a player');
});

test('a torch in a natural cave is not a shelter you built', () => {
  const w = meadow();
  for (let z = 8; z <= 16; z++) for (let x = 8; x <= 16; x++) for (let y = 14; y <= 16; y++) w.setRaw(x, y, z, 0);
  put(w, 12, 14, 12, 'torch');
  const r = sheltered(w, 12, 14, 12);
  assert.equal(r.ok, false);
  assert.equal(r.roof, false);
});

test('dug into a hill, with your own roof and front wall, is a shelter', () => {
  const w = meadow();
  // a hill of natural stone x 8..16, z 12..20 up to y 24, with a room dug out at x 11..13, z 12..14, y 21..22
  for (let z = 12; z <= 20; z++) for (let x = 8; x <= 16; x++) for (let y = G + 1; y <= G + 4; y++) w.setRaw(x, y, z, ID('stone'));
  for (let z = 12; z <= 14; z++) for (let x = 11; x <= 13; x++) for (let y = G + 1; y <= G + 3; y++) w.setRaw(x, y, z, 0);
  // the roof over the room and a front wall with a doorway, all placed
  for (let z = 11; z <= 14; z++) for (let x = 10; x <= 14; x++) put(w, x, G + 3, z, 'oak_planks');
  for (let x = 10; x <= 14; x++) for (let y = G + 1; y <= G + 2; y++) if (x !== 12) put(w, x, y, 11, 'oak_planks');
  put(w, 12, G + 1, 13, 'torch');
  const r = sheltered(w, 12, G + 1, 13);
  assert.ok(r.ok, JSON.stringify(r));
});

test('a torch on the roof or one you did not place does not count', () => {
  const w = meadow();
  hut(w);
  put(w, 12, G + 4, 12, 'torch');                           // on top of the roof (roof at G + 3)
  assert.equal(sheltered(w, 12, G + 4, 12).ok, false);
  gen(w, 12, G + 1, 12, 'torch');                           // generated torch (a world torch), not yours
  assert.equal(sheltered(w, 12, G + 1, 12).ok, false);
  assert.equal(sheltered(w, 13, G + 1, 13).ok, false, 'no light there at all');
});

test('placedLights finds the torches a player placed, and only those still standing', () => {
  const w = meadow();
  put(w, 5, G + 1, 5, 'torch');
  put(w, 7, G + 1, 7, 'lantern');
  gen(w, 9, G + 1, 9, 'torch');
  put(w, 30, G + 1, 30, 'torch'); w.set(30, G + 1, 30, 0, { by: 'local' });
  const at = placedLights(w).map(c => [c.x, c.y, c.z].join(',')).sort();
  assert.deepEqual(at, ['5,21,5', '7,21,7']);
});

test('dawn alive ends the night; losing the thread just before dawn ends it on waking', () => {
  const d = createDawnWatch();
  assert.equal(d.step({ t: 0.66, phase: 'dusk', alive: true }), false);
  assert.equal(d.step({ t: 0.8, phase: 'night', alive: true }), false);
  assert.equal(d.step({ t: 0.97, phase: 'dawn', alive: true }), true);
  const e = createDawnWatch();
  e.step({ t: 0.8, phase: 'night', alive: true });
  assert.equal(e.step({ t: 0.97, phase: 'dawn', alive: false }), false);
  assert.equal(e.step({ t: 0.05, phase: 'day', alive: true }), true, 'alive later that morning');
  const f = createDawnWatch();
  assert.equal(f.step({ t: 0.05, phase: 'day', alive: true }), false, 'a morning without a night is not dawn');
  f.fromJSON(e.toJSON());
  assert.equal(f.reachedDawn, true, 'a save keeps it');
});

test('log, pickaxe in hand, something that shines', () => {
  const p = { unlocked: new Set(), inventory: { slots: [null, 'wood_pickaxe'], selected: 0, held() { return this.slots[this.selected] ?? null; } } };
  assert.equal(rememberedLog(p), false);
  p.unlocked.add('birch_log');
  assert.equal(rememberedLog(p), true);
  assert.equal(holdsPickaxe(p), false, 'carried is not in your hand');
  p.inventory.selected = 1;
  assert.equal(holdsPickaxe(p), true);
  p.inventory.slots[1] = 'wood_axe';
  assert.equal(holdsPickaxe(p), false);
  assert.equal(foundShine(p), false);
  p.unlocked.add('coal');
  assert.equal(foundShine(p), false, 'coal does not shine');
  p.unlocked.add('raw_iron');
  assert.equal(foundShine(p), true);
  assert.equal(foundShine({ unlocked: new Set(['diamond']) }), true);
  assert.equal(holdsPickaxe(null), false);
});

test('the chapter table matches docs/STORY.md, in plain words', () => {
  assert.equal(LAST_CHAPTER, 5);
  assert.equal(FREE, 6);
  assert.deepEqual(CHAPTERS.slice(1).map(c => c.goal), [
    'Punch a tree.', 'Make planks, then a wooden pickaxe.', 'Build a little house of your own before dark, and light it.',
    'Make it through the night.', 'Go down into the cave and find something that shines.',
  ]);
  assert.deepEqual(CHAPTERS.slice(1).map(c => c.thought), ['...huh.', 'I used to be good at this.', 'Mine.', 'I wasn\'t scared of this before.', '']);
  assert.deepEqual(CHAPTERS.slice(1).map(c => c.window), ['first', 'pages', 'spreadsheet', 'drips', 'final']);
  const words = [];
  for (const c of CHAPTERS.slice(1)) words.push(c.goal, c.thought);
  assert.equal(TABLE.NUDGES, undefined, 'the nudges are gone: the step line (src/story/steps.js) is always there instead');
  for (const s of words) {
    assert.ok(!s.includes('\u2014'), 'no em dash: ' + s);
    assert.ok(s.length <= 60, 'one short line: ' + s);
  }
});

test('the office waits on the work, never on a clock: every stretch asks for tasks and has no longest time', () => {
  // docs/PHASE5.md "Lane pace": 3, 2, 3, 3 and 2 tasks before each arrival
  assert.deepEqual(CHAPTERS.slice(1).map(c => c.office.work), [3, 2, 3, 3, 2]);
  const TIMEOUTS = ['max', 'seated', 'wait', 'wantAt', 'wantFrom', 'errandBy', 'errandFrom', 'breakAt', 'offerAt', 'min'];
  const KNOWN = ['work', 'first', 'then', 'reach', 'into', 'beat'];
  for (const c of CHAPTERS.slice(1)) {
    for (const k of TIMEOUTS) assert.equal(c.office[k], undefined, 'office ' + c.n + ' has no ' + k + ': nothing starts an arrival without the work');
    for (const k of Object.keys(c.office)) assert.ok(KNOWN.includes(k), 'office ' + c.n + ': a field the director reads (' + k + ')');
    assert.ok(Number.isInteger(c.office.work) && c.office.work >= 2 && c.office.work <= 3, 'two or three tasks');
    // exactly one way for the arrival to start
    assert.equal([c.office.reach, c.office.into, c.office.beat].filter(v => v != null).length, 1, 'office ' + c.n);
  }
  // stretch 1: the movement break, then the cooler
  assert.deepEqual(CHAPTERS[1].office, { work: 3, then: 'break', reach: 'cooler' });
  assert.equal(STORY.reach, 2, 'within 2 m of the cooler');
  // the staged task is asked for a moment after the last task, before lane D's own next one (1.3 s)
  assert.ok(STORY.wantAfter > 0 && STORY.wantAfter < 1.3);
  assert.equal(STORY.workPulse, 25, 'the work line breathes after 25 s without a finished task');
});

test('stretch 2 is two tasks, then "Print the report.": the printer starts when you get there', () => {
  assert.deepEqual(CHAPTERS[2].office, { work: 2, then: 'print', reach: 'printer' });
  assert.equal(STORY.printer.pages, 8);
});

test('nothing waits long: Play pulls you in after 15 s, the last close button blooms by itself after 10', () => {
  assert.equal(STORY.autoPlay, 15);
  assert.equal(STORY.refuseWait, 10);
  assert.equal(STORY.dolly, 1.2, 'the dive is fast');
  assert.ok(STORY.autoPlayAlone < STORY.autoPlay);
});

test('stretches 3 to 5: print and shred first, then the spreadsheet; three tasks, then Sync; two, then the morning', () => {
  assert.deepEqual(CHAPTERS[3].office, { first: 'print', work: 3, then: 'sheet', into: 4 });
  assert.deepEqual(CHAPTERS[4].office, { work: 3, then: 'sync', into: 3 });
  assert.deepEqual(CHAPTERS[5].office, { work: 2, beat: 1.5 });
  // the staged tasks are asked for by name (they are not in lane D's round any more)
  for (const n of [3, 4]) assert.ok(['sheet', 'sync'].includes(CHAPTERS[n].office.then));
  assert.ok(CHAPTERS[3].office.into > CHAPTERS[4].office.into, 'the cells take a moment longer than the bar');
  assert.ok(CHAPTERS[5].office.beat < 3, 'the morning comes a short beat after the last task');
});

test('a step may drag on for 25 s before its line breathes, longer for the steps that are long by nature', () => {
  const A = STORY.stepAllow;
  assert.equal(A.default, 25);
  for (const key of Object.keys(A)) {
    if (key === 'default') continue;
    const [ch, id] = key.split(':');
    assert.ok(STEPS[ch] && STEPS[ch].some(st => st.id === id), key + ' names a step of src/story/steps.js');
    assert.ok(A[key] > A.default && A[key] <= 90, key);
  }
  assert.ok(STORY.treeNear < STORY.treeFar, 'slack at the tree, so the line does not flicker');
});

test('the fight\'s night: dusk falls to deep night, holds with the moon near its height, and dawn comes in about 12 s', () => {
  const c = CHAPTERS[4].time, T = createTime({ length: 450, start: c.t });
  assert.equal(T.phase(c.t), 'dusk', 'it starts just before sunset');
  assert.equal(T.phase(c.hold), 'night');
  assert.ok(T.nightAmount(c.hold) === 1 && T.isNight(c.hold), 'deep night where it holds');
  assert.ok(T.sunDirection({}, c.hold).y > 0.9 * T.sunDirection({}, 5 / 6).y, 'the moon near the top of its arc');
  assert.equal(T.phase(c.dawn), 'dawn');
  assert.ok(c.t < c.hold && c.hold < c.dawn);
  assert.ok(c.fall >= 15 && c.fall <= 40, 'time to make the sword before it is dark');
  assert.equal(c.rise, 12);
  assert.equal(STORY.fightLate, 25, 'the horde comes after 25 s, sword or no sword');
  assert.ok(STORY.fightLate >= c.fall, 'never before it is dark');
  assert.equal(STORY.houseCall, 24);
  assert.ok(STORY.houseCall > FIGHT.ring[1], 'the path back shows only beyond where the horde appears');
});

test('the old house and the mine: the small numbers of chapters 3 and 5', () => {
  assert.equal(STORY.fillSplash, 1.2);
  assert.equal(STORY.placeRing, 0.6);
  assert.ok(STORY.mineNear > STORY.chestNear && STORY.mineLevel > 0 && STORY.mineLevel < STORY.mineNear);
  // chapter 3 still holds at golden hour, and chapter 5 is the next morning
  assert.ok(CHAPTERS[3].time.holdAt < 0.62 && CHAPTERS[5].time.nextDay === true && CHAPTERS[5].time.t < 0.2);
});
