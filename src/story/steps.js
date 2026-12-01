// The step line's rules (story mode v3, docs/STORY.md "Help that is always there"). Lane J.
// Pure JS (no DOM, no three.js, no world): the director (story.js, lane S) gathers a plain `facts` object
// every frame, asks currentStep() which sentence is on screen, and hands the answer to the story UI as
// state.stepLine. Node tests walk every chapter through it (tests/story-steps.test.js).
//
// A chapter's steps are data, in order: {id, text, keys} plus the rule that says when the step is behind
// you. currentStep() returns the FIRST step whose rule is not met, so the line always follows what is true
// now: close the chest without taking the torch and it asks you to open it again.
// A step marked `optional` is one that only shows when it is needed (chapter 3's `hold`: only when no block
// is in your hand); docs/STORY.md's chapter table leaves it out. A step with `alt` reads `alt.text` instead
// of its own sentence while `alt.when(facts)` holds (the same step, so the line slides without a tick).
//
// ---------------------------------------------------------------------------------------------------
// facts (every field optional; a missing one reads as "not yet", a missing count as "nothing to count")
//
//   has(key) -> boolean   the player remembers this item key (player.unlocked.has(key))
//   held          string | null   the item key in hand (inventory.held()), or null for an empty hand
//   holdsBlock    boolean         the thing in hand is a block that a click would place (items.blockOf(held) != null)
//   satchelOpen   boolean         the satchel is open on screen (not a chest)
//   nearTree      boolean         chapter 1: within reach of the tree the painted path leads to
//   built         boolean         chapter 3: a house-sized build of yours stands (triggers.js houseClusterBox:
//                                 15 placed blocks inside one 7 x 7 x 7 box, round where you have been placing)
//   chestOpen     boolean         the chapter's own chest is open on screen (3: the kid's old chest in the
//                                 yard, 5: the mine's)
//   torchTaken    boolean         chapter 3: the torch has left the kid's old chest (it is yours now)
//   torchPlaced   boolean         chapter 3: a torch or lantern you placed stands somewhere, not closed in yet
//   lit           boolean         chapter 3: a torch or lantern you placed is sheltered (triggers.js sheltered:
//                                 walls round it and a roof of yours over it); the chapter ends on it
//   swordHeld     boolean         chapter 4: a sword is in your hand
//   swordSeen     boolean         chapter 4: a sword has been in your hand this chapter (remembering it is not
//                                   enough: woodworking brings the sword back in chapter 2, long before the night)
//   tallies       [{type, n, of}] chapter 4: the four tallies (fight.js createTally().list())
//   fightDone     boolean         chapter 4: every tally is full
//   mineStage     'cave' | 'rubble' | 'torches' | 'chest'
//                                 chapter 5, how far the way has brought you: 'cave' still above ground on the
//                                 painted path; 'rubble' in the cave, at the mine's fallen doorway; 'torches'
//                                 through the doorway, where the kid's torches lead down the tunnel; 'chest' at
//                                 the end of it, by the chest
//   rubbleLeft    number          chapter 5: rubble blocks still in the doorway (0 once it is clear). The
//                                 rubble step goes by this alone, never by mineStage: only the rubble being
//                                 gone means the way in is open
//   diamondTaken  boolean         chapter 5: the diamond has left the mine's chest
//
// ---------------------------------------------------------------------------------------------------
// currentStep(chapter, facts) -> {id, text, keys, n, of, index, total} | null
//
//   id       the step's name inside its chapter ('trunk', 'build', ...), or 'scroll' (see below)
//   text     the sentence, exactly as docs/STORY.md has it (or the step's `alt` sentence while it holds). It
//            never carries a count: a count is n and of, so the sentence stays the same while the number
//            climbs (the UI ticks and slides only when the sentence changes). stepLine(step) weaves them:
//            "... fill it in (3 of 9)."
//   keys     the keycaps drawn before the sentence: 'W', 'E', 'click' (either button), 'left click', 'scroll'
//   n, of    how far a counting step is (no chapter counts one today), else null
//   index    which step of the chapter this is, from 0; total is how many the chapter has
//   null     every step is behind you (the chapter is ending), or there is no such chapter
//
// Breaking needs a tool or an empty hand (docs/STORY.md "Clicks"). When the step asks you to break
// something (the trunk, the rubble) and facts.holdsBlock is true, the step returned is the extra one,
// {id: 'scroll', text: 'Scroll to something that is not a block.', keys: ['scroll'], instead: <the step
// it stands in for>}, with that step's index, so the UI slides it in without ticking anything off.
import { LOGS } from './triggers.js';

export const PLANKS = ['oak_planks', 'birch_planks', 'pine_planks'];
export const MINE_STAGES = ['cave', 'rubble', 'torches', 'chest'];

const has = (f, key) => typeof f.has === 'function' && !!f.has(key);
const any = (f, keys) => keys.some(k => has(f, k));
const holdsPickaxe = f => typeof f.held === 'string' && f.held.endsWith('_pickaxe');
const torchYours = f => !!f.torchTaken || !!f.torchPlaced || !!f.lit;
const talliesFull = f => Array.isArray(f.tallies) && f.tallies.length > 0 && f.tallies.every(t => t && t.n >= t.of);
const fightOver = f => !!f.fightDone || talliesFull(f);
const stage = f => Math.max(0, MINE_STAGES.indexOf(f.mineStage));
const none = v => Number.isFinite(v) && v <= 0;          // a count that has reached nothing (a missing one has not)
const built = f => !!f.built || !!f.lit;

// The extra step: a block is in hand and the next thing to do is break something.
export const SCROLL = Object.freeze({ id: 'scroll', text: 'Scroll to something that is not a block.', keys: Object.freeze(['scroll']) });

// [chapter] -> its steps in order. `met(facts)`: the step is behind you. `breaks`: it asks you to break a
// block. `count(facts)` -> [n, of] for a step that counts.
export const STEPS = [
  null,
  [
    { id: 'walk', text: 'Walk to the tree.', keys: ['W'], met: f => !!f.nearTree || any(f, LOGS) },
    { id: 'trunk', text: 'Hold left click on its trunk.', keys: ['left click'], breaks: true, met: f => any(f, LOGS) },
  ],
  [
    { id: 'satchel', text: 'Press E.', keys: ['E'], met: f => !!f.satchelOpen || holdsPickaxe(f) },
    { id: 'planks', text: 'Click the planks.', keys: ['click'], met: f => any(f, PLANKS) || holdsPickaxe(f) },
    { id: 'pickaxe', text: 'Click the wooden pickaxe.', keys: ['click'], met: holdsPickaxe },
  ],
  [
    // only when no block is in your hand, and only until your house stands
    { id: 'hold', text: 'Press E, then click the planks.', keys: ['E'], optional: true, met: f => !!f.holdsBlock || built(f) },
    { id: 'build', text: 'Hold left click to place blocks: four walls and a roof.', keys: ['left click'], met: built },
    { id: 'chest', text: 'The old chest in the yard has a torch: click it.', keys: ['click'], met: f => !!f.chestOpen || torchYours(f) },
    { id: 'take', text: 'Take the torch.', keys: ['click'], met: torchYours },
    {
      id: 'place', text: 'Put the torch inside your house.', keys: ['left click'], met: f => !!f.lit,
      alt: { when: f => !!f.torchPlaced, text: 'Close it in: walls all round the torch, and a roof over it.' },
    },
  ],
  [
    { id: 'sword', text: 'Press E, then click the wooden sword.', keys: ['E'], met: f => !!f.swordSeen || !!f.swordHeld || fightOver(f) },
    { id: 'fight', text: 'Hold the sword and left click the monsters.', keys: ['left click'], met: fightOver },
  ],
  [
    { id: 'cave', text: 'Follow the red line to the cave.', keys: ['W'], met: f => stage(f) >= 1 || !!f.diamondTaken },
    {
      // The rubble fills the mine's doorway, which you reach before the tunnel's torches. Decided by the
      // rubble itself, never by how far along you seem to be: only its being gone means the way in is open.
      id: 'rubble', text: 'The way in is blocked: hold your pickaxe, then hold left click on the rubble.', keys: ['left click'], breaks: true,
      met: f => none(f.rubbleLeft) || !!f.chestOpen || !!f.diamondTaken,
    },
    { id: 'torches', text: 'Follow the old torches down.', keys: ['W'], met: f => stage(f) >= 3 || !!f.chestOpen || !!f.diamondTaken },
    { id: 'chest', text: 'Open the old chest: click it.', keys: ['click'], met: f => !!f.chestOpen || !!f.diamondTaken },
    { id: 'take', text: 'Take what is inside.', keys: ['click'], met: f => !!f.diamondTaken },
  ],
];

// A chapter's steps as plain data, in order: [{id, text, keys}], with `optional: true` on a step that only
// shows when it is needed and `alt` (its other sentence) on one that has one.
export function stepsOf(chapter) {
  const list = STEPS[chapter];
  return list ? list.map(s => ({ id: s.id, text: s.text, keys: s.keys.slice(), ...(s.optional ? { optional: true } : {}), ...(s.alt ? { alt: s.alt.text } : {}) })) : [];
}

export function currentStep(chapter, facts) {
  const list = STEPS[chapter];
  if (!list) return null;
  const f = facts || {};
  for (let index = 0; index < list.length; index++) {
    const s = list[index];
    if (s.met(f)) continue;
    const total = list.length;
    if (s.breaks && f.holdsBlock) return { id: SCROLL.id, text: SCROLL.text, keys: SCROLL.keys.slice(), n: null, of: null, index, total, instead: s.id };
    const c = s.count ? s.count(f) : null;
    const text = s.alt && s.alt.when(f) ? s.alt.text : s.text;
    return { id: s.id, text, keys: s.keys.slice(), n: c ? c[0] : null, of: c ? c[1] : null, index, total };
  }
  return null;
}

// The sentence as it is read, with a counting step's count before the full stop:
// "Fill them in (3 of 9)."
export function countText(n, of) {
  return Number.isFinite(n) && Number.isFinite(of) && of > 0 ? '(' + n + ' of ' + of + ')' : '';
}
export function stepLine(step) {
  if (!step || !step.text) return '';
  const c = countText(step.n, step.of);
  if (!c) return step.text;
  const m = /^(.*?)([.!?]?)$/.exec(step.text);
  return m[1] + ' ' + c + m[2];
}

// ---------------------------------------------------------------------------------------------------
// Where the crayon goes for a step. Pure conveniences for the director: where the ring really goes is
// its call (it knows the world), these only say which thing each step is about.
//
// ringFor(chapter, step, at) -> state.ring ({x, y, z, kind, r}) or null. `step` is what currentStep()
// returned (the extra 'scroll' step keeps the ring on the thing it wants broken). `at` holds what the
// director has found, each part optional:
//   tree     {x, y, z}    the trunk block the painted path leads to (chapter 1)
//   chest    {x, y, z}    the chapter's chest block (3: the kid's old chest in the yard, 5: the mine's)
//   build    {x, y, z}    the middle of your house, in metres (chapter 3: where the torch goes;
//                         triggers.js placedCentre)
//   cave     {x, y, z}    the cell of the walk at the mouth of the right cave, where the way goes in (chapter 5):
//                         ringed big, and never smaller than `min` px, so it reads from across the meadow;
//                         `sight`: only while you could see it (not over the hill or the wall in front of it)
//   rubble   [{x, y, z}]  the rubble blocks still there (chapter 5)
//   from     {x, y, z}    where the player is, to pick the nearest of several
// kind 'block' and 'cell' rings take a cell's whole-number corner; a 'point' ring takes metres.
export function ringFor(chapter, step, at) {
  if (!step || !at) return null;
  const id = step.instead || step.id;
  const cell = (c, kind) => (c && [c.x, c.y, c.z].every(Number.isFinite) ? { x: c.x, y: c.y, z: c.z, kind, r: 0 } : null);
  const nearest = list => {
    if (!Array.isArray(list) || !list.length) return null;
    const p = at.from;
    if (!p) return list[0];
    let best = null, bd = Infinity;
    for (const c of list) {
      const d = (c.x + 0.5 - p.x) ** 2 + (c.y + 0.5 - p.y) ** 2 + (c.z + 0.5 - p.z) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };
  if (chapter === 1 && (id === 'walk' || id === 'trunk')) return cell(at.tree, 'block');
  // chapter 3: nothing for the building (it is your house and your spot)
  if (chapter === 3) {
    if (id === 'chest' || id === 'take') return cell(at.chest, 'block');
    if (id === 'place' && at.build && [at.build.x, at.build.y, at.build.z].every(Number.isFinite)) {
      return { x: at.build.x, y: at.build.y, z: at.build.z, kind: 'point', r: 0.6 };
    }
  }
  if (chapter === 5) {
    if (id === 'cave' && at.cave) return { x: at.cave.x + 0.5, y: at.cave.y + CAVE_RING.lift, z: at.cave.z + 0.5, kind: 'point', r: CAVE_RING.r, min: CAVE_RING.min, sight: true };
    if (id === 'rubble') return cell(nearest(at.rubble), 'block');
    if (id === 'chest') return cell(at.chest, 'block');
  }
  return null;
}

// The cave's mouth is ringed this big (metres, about head height over the walk) and never under `min` px.
export const CAVE_RING = Object.freeze({ r: 2.2, lift: 1.1, min: 34 });

// The steps that send you somewhere along a walk. While one of them is current, the walk the painted path
// follows is also drawn on the ground as a crayon trail (src/ui/story-trail.js): to the tree, to the old
// chest, to the mine's doorway (from there the old torches lead). Chapter 4's way back to your house is the
// director's own: it is drawn whenever the night calls you home, whatever the step.
export const TRAIL_STEPS = Object.freeze({ 1: Object.freeze(['walk']), 3: Object.freeze(['chest']), 5: Object.freeze(['cave']) });
export const trailFor = (chapter, id) => !!TRAIL_STEPS[chapter] && TRAIL_STEPS[chapter].includes(id);

// The thing to circle on the satchel or chest screen for a step (state.satchelRing), or null.
export function satchelRingFor(chapter, step, facts) {
  if (!step) return null;
  const f = facts || {};
  if (chapter === 2 && step.id === 'planks') {
    const log = LOGS.find(k => has(f, k));
    return log ? log.replace(/_log$/, '_planks') : PLANKS[0];
  }
  // the planks you remember (oak when you remember none)
  if (chapter === 3 && step.id === 'hold') return PLANKS.find(k => has(f, k)) || PLANKS[0];
  if (chapter === 2 && step.id === 'pickaxe') return 'wood_pickaxe';
  if (chapter === 3 && step.id === 'take') return 'torch';
  if (chapter === 4 && step.id === 'sword') return 'wood_sword';
  if (chapter === 5 && step.id === 'take') return 'diamond';
  return null;
}
