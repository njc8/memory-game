import test from 'node:test';
import assert from 'node:assert/strict';
import { createInteraction, chooseTarget, needsTierFor, raycastSketch, viewDirection } from '../src/player/interaction.js';
import { createAuthority } from '../src/core/authority.js';
import { items } from '../src/items/items.js';
import { createInventory } from '../src/items/inventory.js';
import { BLOCK, BLOCKS, AIR } from '../src/world/blocks.js';
import { CONFIG, configFor, parseLaunch } from '../src/config.js';
import { createMemories } from '../src/items/memories.js';
import { flatWorld, makeGame, run, DT } from './player-helpers.mjs';

// The player stands at (16.5, 10, 16.5) looking straight along -z at a wall of `wall` blocks at z = 14,
// so the target is (16, 11, 14) with the empty cell (16, 11, 15) in front of it.
// `config`: another launch's config (multiplayer's quick breaking); the default is story mode's.
function setup({ wall = 'dirt', held = null, unlocked = [], config = null } = {}) {
  const world = flatWorld();
  for (let x = 0; x < 32; x++) for (let y = 10; y <= 13; y++) world.setRaw(x, y, 14, BLOCK[wall].id);
  const game = makeGame(world);
  if (config) game.config = config;
  const p = game.localPlayer;
  p.inventory = createInventory();
  game.items = items;
  game.memories = { collect(pl, keys) { for (const k of keys) pl.unlocked.add(k); } };
  const fx = { calls: [] };
  for (const name of ['burst', 'setBreaking', 'popBlock', 'setHighlight']) fx[name] = (...a) => fx.calls.push([name, ...a.map(v => (v && typeof v === 'object' ? { ...v } : v))]);
  game.renderer.effects = fx;
  const swings = [];
  game.hand = { swing: () => swings.push(game.clock()) };
  game.entities = { raycast: () => null, damage: () => true, occupies: () => false };
  const notes = [];
  game.notes = { openEditor: (x, y, z) => notes.push([x, y, z]) };
  game.openOverlay = name => { notes.push(name); return true; };
  game.authority = createAuthority(game);
  for (const k of unlocked) p.unlocked.add(k);
  if (held) { p.unlocked.add(held); p.inventory.set(0, held); }
  const cam = game.renderer.camera;
  cam.position.set(16.5, 10 + CONFIG.player.eye, 16.5);
  cam.rotation.set(0, 0, 0);
  const it = createInteraction(game);
  return { game, world, p, fx, swings, notes, it, inp: game.input };
}
const holdLeft = s => { s.inp.click('left'); };
const breaks = s => s.fx.calls.filter(c => c[0] === 'popBlock' && c[5] === false);
const quiet = s => s.swings.length === 0 && !s.game.sounds.some(x => x.name === 'hit' || x.name === 'break') && !s.fx.calls.some(c => c[0] === 'setBreaking' && c[1]);
// One chest in the wall, in the crosshair, and (unless `open` is false) a game.openChest that keeps its calls.
function chestSetup({ open = true, ...opts } = {}) {
  const s = setup(opts);
  s.world.setRaw(16, 11, 14, BLOCK.chest.id);
  s.opened = [];
  if (open) s.game.openChest = (x, y, z) => { s.opened.push([x, y, z]); };
  return s;
}
const HOST = () => configFor(parseLaunch('?mode=host'));
// Story mode's sketched cells: game.sketch as lane S provides it. `fill` keeps its calls and, like the story,
// turns the cell into planks (unless `place` is false: then the cell stays sketched).
function sketchSetup(cells, { place = true, ...opts } = {}) {
  const s = setup(opts);
  const key = (x, y, z) => x + ',' + y + ',' + z;
  s.cells = new Set(cells.map(c => key(...c)));
  s.fills = [];
  s.game.sketch = {
    has: (x, y, z) => s.cells.has(key(x, y, z)),
    fill: (x, y, z, id) => {
      s.fills.push([x, y, z, id]);
      if (place) { s.cells.delete(key(x, y, z)); s.world.set(x, y, z, BLOCK.oak_planks.id, { by: id }); }
    },
  };
  return s;
}
const lastHighlight = s => s.fx.calls.filter(c => c[0] === 'setHighlight').at(-1)[1];

test('viewDirection matches the YXZ camera: yaw 0 looks along -z, pitch up looks up', () => {
  const d = viewDirection(0, 0);
  assert.ok(Math.abs(d.z + 1) < 1e-9 && Math.abs(d.x) < 1e-9);
  const u = viewDirection(Math.PI / 2, 0);
  assert.ok(Math.abs(u.y - 1) < 1e-9);
  const l = viewDirection(0, Math.PI / 2);
  assert.ok(Math.abs(l.x + 1) < 1e-9);
});

test('chooseTarget: entities first, never through a closer block, always through grass and flowers', () => {
  const e = { entity: { id: 'e1' }, dist: 2 };
  assert.equal(chooseTarget(e, { dist: 3 }), 'entity');
  assert.equal(chooseTarget(e, { dist: 1 }), 'block');
  assert.equal(chooseTarget(e, { dist: 1 }, BLOCK.cobblestone), 'block', 'a stone in front hides the sheep');
  assert.equal(chooseTarget(e, { dist: 1 }, BLOCK.tall_grass), 'entity', 'a tuft of grass in front does not');
  assert.equal(chooseTarget(e, { dist: 1 }, BLOCK.flower_red), 'entity');
  assert.equal(chooseTarget(null, { dist: 1 }, BLOCK.tall_grass), 'block', 'grass alone is still a target');
  assert.equal(chooseTarget(e, null), 'entity');
  assert.equal(chooseTarget(null, { dist: 3 }), 'block');
  assert.equal(chooseTarget(null, null), null);
});

test('chooseTarget: a sketched cell wins over the block behind it, but not over a creature in front', () => {
  const sketch = { dist: 2 }, near = { entity: { id: 'e1' }, dist: 1 }, far = { entity: { id: 'e1' }, dist: 2.5 };
  assert.equal(chooseTarget(null, { dist: 3 }, BLOCK.dirt, sketch), 'sketch');
  assert.equal(chooseTarget(null, null, null, sketch), 'sketch', 'against the open sky');
  assert.equal(chooseTarget(null, { dist: 1 }, BLOCK.tall_grass, sketch), 'sketch', 'grass in front does not hide it');
  assert.equal(chooseTarget(near, { dist: 3 }, BLOCK.dirt, sketch), 'entity', 'a creature in front is hit');
  assert.equal(chooseTarget(far, { dist: 3 }, BLOCK.dirt, sketch), 'sketch', 'a creature behind is not in the way');
  assert.equal(chooseTarget({ entity: { id: 'e1' }, dist: 1.5 }, { dist: 1 }, BLOCK.torch, sketch), 'block', 'as without a sketch: the torch hides the creature');
});

test('raycastSketch: the first sketched cell before any solid block, within reach', () => {
  const world = flatWorld();
  for (let x = 0; x < 32; x++) for (let y = 10; y <= 13; y++) world.setRaw(x, y, 14, BLOCK.dirt.id);
  const eye = { x: 16.5, y: 11.62, z: 16.5 }, north = { x: 0, y: 0, z: -1 };
  const of = (...cells) => { const set = new Set(cells.map(c => c.join(','))); return { has: (x, y, z) => set.has(x + ',' + y + ',' + z) }; };
  const hit = raycastSketch(world, of([16, 11, 15]), eye, north, 5.5);
  assert.deepEqual([hit.x, hit.y, hit.z], [16, 11, 15]);
  assert.ok(Math.abs(hit.dist - 0.5) < 1e-9, 'where the ray enters the cell: ' + hit.dist);
  assert.equal(raycastSketch(world, of([16, 11, 13]), eye, north, 5.5), null, 'behind the wall');
  assert.equal(raycastSketch(world, of([16, 11, 14]), eye, north, 5.5), null, 'a cell that holds a solid block is not sketched any more');
  assert.equal(raycastSketch(world, of([15, 11, 15]), eye, north, 5.5), null, 'beside the ray');
  assert.equal(raycastSketch(world, of([16, 11, 15]), eye, north, 0.4), null, 'out of reach');
  assert.equal(raycastSketch(world, of(), eye, north, 5.5), null);
  world.setRaw(16, 11, 15, BLOCK.tall_grass.id);
  assert.ok(raycastSketch(world, of([16, 11, 15]), eye, north, 5.5), 'grass growing in the cell does not fill it');
  world.setRaw(16, 11, 15, AIR); world.setRaw(16, 11, 16, BLOCK.torch.id);
  assert.deepEqual(raycastSketch(world, of([16, 11, 15]), eye, north, 5.5).x, 16, 'a torch in front does not stop the ray');
  // the cell the eye is in never counts, so the cells beyond it can be reached
  const both = raycastSketch(world, of([16, 11, 16], [16, 11, 15]), eye, north, 5.5);
  assert.deepEqual([both.x, both.y, both.z], [16, 11, 15]);
  assert.equal(raycastSketch(world, of([16, 11, 16]), eye, north, 5.5), null);
  const down = raycastSketch(world, of([16, 10, 16]), eye, { x: 0, y: -1, z: 0 }, 5.5);
  assert.deepEqual([down.x, down.y, down.z], [16, 10, 16], 'the cell at your feet does count');
});

test('needsTierFor: the tier a block needs when the held tool cannot harvest it', () => {
  assert.equal(needsTierFor(BLOCK.stone, null), 1);
  assert.equal(needsTierFor(BLOCK.stone, items.toolOf('wood_pickaxe')), 0);
  assert.equal(needsTierFor(BLOCK.iron_ore, items.toolOf('wood_pickaxe')), 2);
  assert.equal(needsTierFor(BLOCK.iron_ore, items.toolOf('gold_pickaxe')), 2, 'gold harvests only what wood can');
  assert.equal(needsTierFor(BLOCK.diamond_ore, items.toolOf('iron_pickaxe')), 0);
  assert.equal(needsTierFor(BLOCK.dirt, null), 0);
});

test('targeting: the block in front, its face and the cell to place into, with a highlight', () => {
  const s = setup();
  run(s.game, DT, { interaction: s.it });
  const t = s.it.target;
  assert.equal(t.kind, 'block');
  assert.deepEqual([t.x, t.y, t.z, t.px, t.py, t.pz], [16, 11, 14, 16, 11, 15]);
  assert.deepEqual(t.face, [0, 0, 1]);
  assert.equal(t.id, BLOCK.dirt.id);
  assert.deepEqual(s.fx.calls.find(c => c[0] === 'setHighlight').slice(1), [{ x: 16, y: 11, z: 14 }]);
  const before = s.fx.calls.length;
  run(s.game, 0.5, { interaction: s.it });
  assert.equal(s.fx.calls.length, before, 'the highlight is not re-sent every frame');
});

test('hold to break: dirt by hand takes 0.5 s, with cracks, ticks and swings, then is remembered', () => {
  const s = setup();
  holdLeft(s);
  run(s.game, 0.45, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), BLOCK.dirt.id, 'not yet');
  const cracks = s.fx.calls.filter(c => c[0] === 'setBreaking' && c[1]).map(c => c[1].progress);
  assert.ok(cracks.length > 20 && cracks.every((v, i) => i === 0 || v > cracks[i - 1]), 'progress grows');
  assert.ok(cracks.at(-1) > 0.85 && cracks.at(-1) < 1);
  run(s.game, 0.1, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), AIR);
  assert.equal(breaks(s).length, 1);
  assert.ok(s.fx.calls.some(c => c[0] === 'burst' && c[5] === 14));
  assert.ok(s.game.sounds.some(x => x.name === 'break' && x.opts.block === BLOCK.dirt.id));
  const hits = s.game.sounds.filter(x => x.name === 'hit').length;
  assert.ok(hits >= 2 && hits <= 3, hits + ' mining ticks');
  assert.ok(s.swings.length >= 2);
  assert.ok(s.p.unlocked.has('dirt'));
  assert.equal(s.fx.calls.at(-1)[0] === 'setBreaking' ? s.fx.calls.at(-1)[1] : null, null);
});

test('keep holding: the next block starts after a short pause and breaks too', () => {
  const s = setup();
  holdLeft(s);
  run(s.game, 0.55, { interaction: s.it });
  assert.equal(breaks(s).length, 1);
  // Look a little up at the next block of the wall, still holding the button.
  s.game.renderer.camera.rotation.set(0.35, 0, 0);
  run(s.game, 0.1, { interaction: s.it });
  assert.equal(s.it.target.y, 12);
  assert.ok(!s.it.breaking || s.it.breaking.progress < 0.05, 'waits about 0.15 s before starting');
  run(s.game, 0.6, { interaction: s.it });
  assert.equal(breaks(s).length, 2);
});

test('changing target resets progress', () => {
  const s = setup();
  holdLeft(s);
  run(s.game, 0.3, { interaction: s.it });
  assert.ok(s.it.breaking.progress > 0.5);
  s.game.renderer.camera.rotation.set(0, 0.5, 0);       // look left: (15, 11, 14)
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target.x, 15);
  assert.ok(s.it.breaking.progress < 0.05);
  s.inp.buttons.left = false;
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.breaking, null);
  assert.equal(s.world.get(16, 11, 14), BLOCK.dirt.id);
});

test('tools and tiers: stone by hand is slow and not remembered; a wooden pickaxe harvests; gold is fastest', () => {
  const hand = setup({ wall: 'stone' });
  assert.equal(hand.it.target, null);
  run(hand.game, DT, { interaction: hand.it });
  assert.equal(hand.it.target.needsTier, 1);
  holdLeft(hand);
  run(hand.game, 5.9, { interaction: hand.it });
  assert.equal(hand.world.get(16, 11, 14), BLOCK.stone.id, 'bare hands take 6 s');
  run(hand.game, 0.2, { interaction: hand.it });
  assert.equal(hand.world.get(16, 11, 14), AIR);
  assert.ok(!hand.p.unlocked.has('stone'), 'not remembered without a pickaxe');

  const wood = setup({ wall: 'stone', held: 'wood_pickaxe' });
  holdLeft(wood);
  run(wood.game, 0.95, { interaction: wood.it });
  assert.equal(wood.world.get(16, 11, 14), BLOCK.stone.id);
  run(wood.game, 0.1, { interaction: wood.it });
  assert.equal(wood.world.get(16, 11, 14), AIR, 'a wooden pickaxe takes 1 s');
  assert.ok(wood.p.unlocked.has('cobblestone'));

  const gold = setup({ wall: 'stone', held: 'gold_pickaxe' });
  holdLeft(gold);
  run(gold.game, 0.2, { interaction: gold.it });
  assert.equal(gold.world.get(16, 11, 14), AIR, 'gold: 2 / 12 s');
});

test('instant blocks break on a single click', () => {
  const s = setup();
  s.world.setRaw(16, 10, 15, BLOCK.flower_red.id);
  s.game.renderer.camera.rotation.set(-0.9, 0, 0);
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target.id, BLOCK.flower_red.id);
  s.inp.clicks.add('left');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.world.get(16, 10, 15), AIR);
});

test('attack: a click on an entity in reach hits it, through the authority', () => {
  const s = setup();
  s.world.setRaw(16, 11, 14, AIR);                     // open the wall in front
  const hits = [];
  const sheep = { id: 'sheep-1', type: 'sheep' };
  s.game.entities = { raycast: (o, d, max) => (max === CONFIG.combat.reach ? { entity: sheep, dist: 2 } : null), damage: (id, n) => { hits.push([id, n]); return true; }, occupies: () => false };
  s.p.unlocked.add('wood_sword'); s.p.inventory.set(0, 'wood_sword');
  s.inp.click('left');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target.kind, 'entity');
  assert.deepEqual(hits, [['sheep-1', 4]]);
  assert.ok(s.game.sounds.some(x => x.name === 'swing'));
  assert.equal(s.swings.length, 1);
  run(s.game, 0.3, { interaction: s.it });               // holding does not keep attacking
  assert.equal(hits.length, 1);
});

test('place: right click puts the held block in front of the face; holding repeats every 0.22 s', () => {
  const s = setup({ held: 'oak_planks' });
  s.p.body.pos.z = 18.5; s.game.renderer.camera.position.z = 18.5;    // step back from the wall
  s.inp.click('right');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id);
  assert.ok(s.fx.calls.some(c => c[0] === 'popBlock' && c[5] === true));
  assert.ok(s.fx.calls.some(c => c[0] === 'burst' && c[5] === 6));
  assert.ok(s.game.sounds.some(x => x.name === 'place' && x.opts.y === 11 && x.opts.block === BLOCK.oak_planks.id));
  assert.equal(s.swings.length, 1);
  run(s.game, 0.18, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 16), AIR, 'not yet');
  run(s.game, 0.06, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 16), BLOCK.oak_planks.id, 'repeats at 0.22 s');
  run(s.game, 0.22, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 17), BLOCK.oak_planks.id);
  run(s.game, 0.5, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 18), AIR, 'never into the player');
  assert.equal(s.game.sounds.filter(x => x.name === 'place').length, 3);
});

// ---------------------------------------------------------------- clicks made for trackpads
test('a block in hand: a left press places it exactly as a right press does, repeat and all', () => {
  const trace = button => {
    const s = setup({ held: 'oak_planks' });
    s.p.body.pos.z = 18.5; s.game.renderer.camera.position.z = 18.5;    // step back from the wall
    s.inp.click(button);
    run(s.game, DT, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id, button + ': down at once');
    run(s.game, 0.18, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 16), AIR, button + ': not yet');
    run(s.game, 0.06, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 16), BLOCK.oak_planks.id, button + ': repeats at 0.22 s');
    run(s.game, 0.72, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 17), BLOCK.oak_planks.id);
    assert.equal(s.world.get(16, 11, 18), AIR, button + ': never into the player');
    s.inp.release(button);
    run(s.game, 0.3, { interaction: s.it });
    return { fx: s.fx.calls, sounds: s.game.sounds, swings: s.swings, wall: s.world.get(16, 11, 14) };
  };
  const left = trace('left'), right = trace('right');
  assert.deepEqual(left, right, 'the same blocks, pops, chips, sounds and swings at the same moments');
  assert.equal(left.sounds.filter(x => x.name === 'place').length, 3);
  assert.equal(left.swings.length, 3);
  assert.equal(left.wall, BLOCK.dirt.id);
});

test('a block in hand: a two-second left hold breaks nothing, not even a flower', () => {
  const s = setup({ held: 'oak_planks' });
  holdLeft(s);
  run(s.game, 2, { interaction: s.it, each: () => assert.equal(s.it.breaking, null) });
  assert.equal(s.world.get(16, 11, 14), BLOCK.dirt.id, 'the wall stands (dirt by hand would be gone in 0.5 s)');
  assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id, 'the press placed the block instead');
  assert.equal(breaks(s).length, 0);
  assert.ok(!s.fx.calls.some(c => c[0] === 'setBreaking' && c[1]), 'no cracks');
  assert.ok(!s.game.sounds.some(x => x.name === 'hit' || x.name === 'break'), 'no mining sounds');

  const f = setup({ held: 'cobblestone' });
  f.world.setRaw(16, 10, 15, BLOCK.flower_red.id);
  f.game.renderer.camera.rotation.set(-0.9, 0, 0);
  f.inp.click('left');
  run(f.game, 0.5, { interaction: f.it });
  assert.equal(f.world.get(16, 10, 15), BLOCK.flower_red.id, 'a one-click block is safe too');
});

test('a tool, any other thing, or nothing in hand: left hold breaks, and never places', () => {
  for (const [held, seconds] of [[null, 0.5], ['stick', 0.5], ['wood_sword', 0.5], ['wood_shovel', 0.25]]) {
    const s = setup({ held });
    holdLeft(s);
    run(s.game, seconds - 0.05, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 14), BLOCK.dirt.id, held + ': not yet');
    run(s.game, 0.1, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 14), AIR, held + ': dirt is gone after ' + seconds + ' s');
    assert.equal(s.world.get(16, 11, 15), AIR, held + ': nothing placed');
    assert.ok(!s.fx.calls.some(c => c[0] === 'popBlock' && c[5] === true));
  }
});

test('a creature is hit by a left click with a block in hand, and nothing is placed', () => {
  const s = setup({ held: 'oak_planks' });
  const hits = [], asked = [];
  const sheep = { id: 'sheep-1', type: 'sheep' };
  // the sheep stands 1 m away, in front of the wall (1.5 m): a block could be placed against the wall behind it
  s.game.entities = { raycast: () => ({ entity: sheep, dist: 1 }), damage: (id, n) => { hits.push([id, n]); return true; }, occupies: () => false, interact: (...a) => asked.push(a) };
  s.inp.click('left');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target.kind, 'entity');
  assert.deepEqual(hits, [['sheep-1', 1]], 'a block hits like a bare hand');
  assert.ok(s.game.sounds.some(x => x.name === 'swing'));
  run(s.game, 1, { interaction: s.it });                 // still holding, the sheep still in the crosshair
  assert.equal(hits.length, 1, 'one hit per click');
  assert.deepEqual(asked, [], 'naming stays on the right button');
  assert.equal(s.world.get(16, 11, 15), AIR);
  assert.ok(!s.game.sounds.some(x => x.name === 'place'));
});

test('a gathered block passes over the empty hand, so one hold keeps breaking', () => {
  const s = setup();
  for (let x = 0; x < 32; x++) for (let y = 10; y <= 13; y++) s.world.setRaw(x, y, 13, BLOCK.dirt.id);   // a wall two thick
  s.game.memories = createMemories(s.game);              // the real thing: a gathered memory never lands in an empty hand
  holdLeft(s);
  run(s.game, 0.6, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), AIR, 'broken by hand');
  assert.equal(s.p.inventory.has('dirt'), true, 'and remembered');
  assert.equal(s.p.inventory.held(), null, 'but the hand is still empty');
  run(s.game, 2, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 13), AIR, 'so the same hold went on to the block behind');
});

test('a left press keeps its job: a block that comes to hand mid-hold is not put straight back', () => {
  const s = setup();
  for (let x = 0; x < 32; x++) for (let y = 10; y <= 13; y++) s.world.setRaw(x, y, 13, BLOCK.dirt.id);   // a wall two thick
  s.game.memories = createMemories(s.game);
  holdLeft(s);
  run(s.game, 0.6, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), AIR, 'broken by hand');
  s.p.inventory.toHand('dirt');                          // the hand changes to a block while the button is still down
  assert.equal(s.p.inventory.held(), 'dirt');
  run(s.game, 2, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), AIR, 'the same hold does not place it back');
  assert.equal(s.world.get(16, 11, 13), BLOCK.dirt.id, 'and breaks nothing more with a block in hand');
  assert.equal(s.it.breaking, null);
  s.inp.release('left'); run(s.game, DT, { interaction: s.it });
  s.inp.click('left'); run(s.game, DT, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), BLOCK.dirt.id, 'a new press places it');

  // the other way round: letting go of the block (Q) while placing does not start breaking
  s.inp.tap('KeyQ');
  run(s.game, 2, { interaction: s.it });
  assert.equal(s.p.inventory.held(), null);
  assert.equal(s.world.get(16, 11, 14), BLOCK.dirt.id);
  assert.equal(s.it.breaking, null);
  s.inp.release('left'); run(s.game, DT, { interaction: s.it });
  holdLeft(s); run(s.game, 0.6, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), AIR, 'a new press with an empty hand breaks');
});

test('a block in hand and nothing in the crosshair: a left click is still a swipe at the air', () => {
  const s = setup({ held: 'oak_planks' });
  s.game.renderer.camera.rotation.set(1.2, 0, 0);        // up at the sky
  s.inp.click('left');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target, null);
  assert.equal(s.swings.length, 1);
  assert.ok(s.game.sounds.some(x => x.name === 'swing'));
});

test('a chest: a click of either button opens it, instead of placing or breaking', () => {
  // An empty hand could also break it, so the left click is told from a hold when the button is let go.
  const a = chestSetup();
  a.inp.click('left');
  run(a.game, 0.1, { interaction: a.it });
  assert.deepEqual(a.opened, [], 'not while the button is still down');
  a.inp.release('left');
  run(a.game, DT, { interaction: a.it });
  assert.deepEqual(a.opened, [[16, 11, 14]]);
  run(a.game, 0.5, { interaction: a.it });
  assert.equal(a.opened.length, 1, 'once');
  assert.ok(quiet(a), 'no swing, no tap, no cracks');
  assert.equal(a.world.get(16, 11, 14), BLOCK.chest.id);

  // drag mode reports a tap as a click with the button already up
  const tap = chestSetup();
  tap.inp.clicks.add('left');
  run(tap.game, 3 * DT, { interaction: tap.it });
  assert.deepEqual(tap.opened, [[16, 11, 14]]);

  const b = chestSetup();
  b.inp.click('right');
  run(b.game, DT, { interaction: b.it });
  assert.deepEqual(b.opened, [[16, 11, 14]], 'the right button opens it at once');
  run(b.game, 0.6, { interaction: b.it });
  assert.equal(b.opened.length, 1, 'holding does not open it again');

  // A block in the hand never breaks, so there the left button opens at once too; nothing is placed.
  for (const button of ['left', 'right']) {
    const c = chestSetup({ held: 'oak_planks' });
    c.inp.click(button);
    run(c.game, DT, { interaction: c.it });
    assert.deepEqual(c.opened, [[16, 11, 14]], button);
    run(c.game, 0.6, { interaction: c.it });
    assert.equal(c.opened.length, 1, button + ': holding does not open it again');
    assert.equal(c.world.get(16, 11, 15), AIR, button + ': nothing placed against it');
    assert.ok(!c.game.sounds.some(x => x.name === 'place'));
  }

  // The real game.openChest leaves play (an overlay), which clears the interaction in the middle of the call.
  for (const button of ['left', 'right']) {
    const d = chestSetup();
    d.game.openChest = () => { d.opened.push(1); d.game.bus.emit('mode', { mode: 'inventory', prev: 'play' }); };
    d.inp.click(button); run(d.game, DT, { interaction: d.it });
    d.inp.release(button);
    assert.doesNotThrow(() => run(d.game, DT, { interaction: d.it }));
    assert.equal(d.opened.length, 1, button);
    assert.equal(d.it.breaking, null);
  }
});

test('a chest: without game.openChest it is an ordinary block', () => {
  for (const button of ['left', 'right']) {
    const s = chestSetup({ open: false, held: 'oak_planks' });
    s.inp.click(button);
    run(s.game, DT, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id, button + ' places against it');
  }
  const b = chestSetup({ open: false });
  holdLeft(b);
  run(b.game, 0.1, { interaction: b.it });
  assert.ok(b.it.breaking && b.it.breaking.progress > 0.04, 'an empty hand starts on it at once');
  run(b.game, 1.45, { interaction: b.it });
  assert.equal(b.world.get(16, 11, 14), AIR, '1.5 s by hand, counted from the press');
});

test('a chest: Shift + click places against it, and Shift + hold breaks it like any block', () => {
  for (const button of ['left', 'right']) {
    const s = chestSetup({ held: 'oak_planks' });
    s.inp.keys.ShiftLeft = true;
    s.inp.click(button);
    run(s.game, DT, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id, 'Shift + ' + button);
    assert.deepEqual(s.opened, []);
  }
  const t = chestSetup({ held: 'wood_axe' });
  t.inp.keys.ShiftRight = true;
  holdLeft(t);
  run(t.game, 0.1, { interaction: t.it });
  assert.ok(t.it.breaking, 'no wait with Shift');
  t.inp.release('left');
  run(t.game, DT, { interaction: t.it });
  assert.deepEqual(t.opened, [], 'and letting go does not open it');
});

test('a chest: a short press with a tool does not start breaking, a long hold does', () => {
  const s = chestSetup({ held: 'wood_axe' });
  holdLeft(s);
  run(s.game, 0.25, { interaction: s.it, each: () => assert.equal(s.it.breaking, null) });
  assert.ok(quiet(s), 'the axe does not even tap it');
  s.inp.release('left');
  run(s.game, DT, { interaction: s.it });
  assert.deepEqual(s.opened, [[16, 11, 14]], 'a click opens');
  assert.equal(s.world.get(16, 11, 14), BLOCK.chest.id);

  const h = chestSetup({ held: 'wood_axe' });
  holdLeft(h);
  run(h.game, 0.3, { interaction: h.it });
  assert.equal(h.it.breaking, null, 'nothing for the first 0.3 s');
  run(h.game, 0.1, { interaction: h.it });
  assert.ok(h.it.breaking && h.it.breaking.progress > 0 && h.it.breaking.progress < 0.2, 'then it starts, from nothing');
  assert.ok(h.swings.length === 1 && h.game.sounds.some(x => x.name === 'hit'));
  run(h.game, 0.6, { interaction: h.it });
  assert.equal(h.world.get(16, 11, 14), BLOCK.chest.id, 'a wooden axe takes its usual 0.75 s from there');
  run(h.game, 0.15, { interaction: h.it });
  assert.equal(h.world.get(16, 11, 14), AIR, 'a hold breaks');
  h.inp.release('left');
  run(h.game, DT, { interaction: h.it });
  assert.deepEqual(h.opened, [], 'and never opens');

  // Multiplayer breaks any block in 0.12 s: without the wait, every click on a chest would break it.
  const c = chestSetup({ config: HOST() });
  holdLeft(c);
  run(c.game, 0.25, { interaction: c.it });
  assert.equal(c.world.get(16, 11, 14), BLOCK.chest.id);
  c.inp.release('left');
  run(c.game, DT, { interaction: c.it });
  assert.deepEqual(c.opened, [[16, 11, 14]]);
  const d = chestSetup({ config: HOST() });
  holdLeft(d);
  run(d.game, 0.5, { interaction: d.it });
  assert.equal(d.world.get(16, 11, 14), AIR, '0.3 s, then 0.12 s');
  d.inp.release('left');
  run(d.game, DT, { interaction: d.it });
  assert.deepEqual(d.opened, []);
});

test('a chest: the click has to end on the chest it began on', () => {
  const off = chestSetup();
  holdLeft(off);
  run(off.game, 0.1, { interaction: off.it });
  off.game.renderer.camera.rotation.set(0, 0.5, 0);      // slide off to the dirt beside it: (15, 11, 14)
  run(off.game, 0.05, { interaction: off.it });
  assert.equal(off.it.target.id, BLOCK.dirt.id);
  off.inp.release('left');
  run(off.game, DT, { interaction: off.it });
  assert.deepEqual(off.opened, []);

  const on = chestSetup();
  on.game.renderer.camera.rotation.set(0, 0.5, 0);
  holdLeft(on);
  run(on.game, 0.1, { interaction: on.it });
  on.game.renderer.camera.rotation.set(0, 0, 0);         // slide onto the chest and let go
  run(on.game, 0.05, { interaction: on.it });
  assert.equal(on.it.target.id, BLOCK.chest.id);
  on.inp.release('left');
  run(on.game, DT, { interaction: on.it });
  assert.deepEqual(on.opened, [], 'a press that began on the dirt is not a click on the chest');
});

test('sketched cells: one in front of a wall is the target, outlined like a block; one behind a wall is not', () => {
  const s = sketchSetup([[16, 11, 15]]);
  run(s.game, DT, { interaction: s.it });
  const t = s.it.target;
  assert.equal(t.kind, 'sketch');
  assert.deepEqual([t.x, t.y, t.z], [16, 11, 15]);
  assert.ok(Math.abs(t.dist - 0.5) < 1e-9);
  assert.deepEqual(lastHighlight(s), { x: 16, y: 11, z: 15 });
  const before = s.fx.calls.length;
  run(s.game, 0.5, { interaction: s.it });
  assert.equal(s.fx.calls.length, before, 'the highlight is not re-sent every frame');
  assert.equal(s.it.target, t, 'and the target object is kept while it does not change');

  const behind = sketchSetup([[16, 11, 13]]);
  run(behind.game, DT, { interaction: behind.it });
  assert.equal(behind.it.target.kind, 'block');
  assert.deepEqual([behind.it.target.x, behind.it.target.y, behind.it.target.z], [16, 11, 14], 'the wall, as always');
  behind.inp.click('left');
  run(behind.game, 0.6, { interaction: behind.it });
  assert.deepEqual(behind.fills, []);
  assert.equal(behind.world.get(16, 11, 14), AIR, 'and the wall breaks as always');
  run(behind.game, 0.3, { interaction: behind.it });
  assert.equal(behind.it.target.kind, 'sketch', 'with the wall gone the cell behind it can be reached');

  const none = sketchSetup([[16, 11, 15]]);
  none.game.sketch = null;
  run(none.game, DT, { interaction: none.it });
  assert.equal(none.it.target.kind, 'block', 'no sketch, no sketched cells');
});

test('sketched cells: a press of either button fills the cell once, and does nothing else', () => {
  for (const button of ['left', 'right']) {
    for (const held of [null, 'wood_axe', 'cobblestone']) {
      const s = sketchSetup([[16, 11, 15]], { held });
      s.inp.click(button);
      run(s.game, DT, { interaction: s.it });
      assert.deepEqual(s.fills, [[16, 11, 15, 'local']], button + ' with ' + held);
      assert.equal(s.swings.length, 1, 'the hand swings at it');
      // Still holding: the cell is planks now, in the crosshair, and the wall stands behind it.
      run(s.game, 2.5, { interaction: s.it });
      assert.equal(s.it.target.kind, 'block');
      assert.equal(s.fills.length, 1, 'no repeat while held');
      assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id, 'the same hold does not break what it filled');
      assert.equal(s.world.get(16, 11, 16), AIR, 'or build onto it');
      assert.equal(s.it.breaking, null);
      assert.equal(s.swings.length, 1);
      assert.deepEqual(s.game.sounds, [], 'no tap, no swipe, no placing: the story makes the fill\'s own sound');
      assert.ok(!s.fx.calls.some(c => c[0] === 'popBlock' || c[0] === 'burst' || (c[0] === 'setBreaking' && c[1])));
      // Let go and press again: the button is its ordinary self.
      s.inp.release(button);
      run(s.game, DT, { interaction: s.it });
      s.inp.click(button);
      run(s.game, 2, { interaction: s.it });
      if (button === 'left' && held !== 'cobblestone') assert.equal(s.world.get(16, 11, 15), AIR, 'a new hold breaks it');
      else assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id);
    }
  }
});

test('sketched cells: at most one fill every 0.15 s, however the buttons are pressed', () => {
  const s = sketchSetup([[16, 11, 15]], { place: false });   // the cell stays sketched, so it can be clicked again
  s.inp.click('left'); s.inp.click('right');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.fills.length, 1, 'both buttons in one frame are one fill');
  s.inp.release('left'); s.inp.release('right');
  run(s.game, 0.08, { interaction: s.it });
  s.inp.click('left');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.fills.length, 1, 'a second press 0.1 s later is too soon');
  run(s.game, 0.5, { interaction: s.it });
  assert.equal(s.fills.length, 1, 'and holding it does not fill later');
  s.inp.release('left');
  run(s.game, DT, { interaction: s.it });
  s.inp.click('right');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.fills.length, 2);
  assert.equal(s.it.target.kind, 'sketch');
  assert.equal(s.it.breaking, null);
  assert.equal(s.game.sounds.length, 0, 'none of those presses did anything else');
});

test('sketched cells: a held button that slides onto one does not fill it, and breaks nothing through it', () => {
  const s = sketchSetup([[15, 11, 15]]);
  holdLeft(s);                                           // on the wall, straight ahead
  run(s.game, 0.2, { interaction: s.it });
  assert.ok(s.it.breaking);
  s.game.renderer.camera.rotation.set(0, 0.5, 0);        // the ray now crosses the sketched cell (15, 11, 15)
  run(s.game, 1, { interaction: s.it });
  assert.equal(s.it.target.kind, 'sketch');
  assert.deepEqual(s.fills, []);
  assert.equal(s.it.breaking, null);
  assert.equal(s.world.get(15, 11, 14), BLOCK.dirt.id, 'the wall behind the outline is out of reach of the hold');
});

test('sketched cells: a creature in front is hit instead; grass never hides a cell', () => {
  const s = sketchSetup([[16, 11, 15]], { held: 'wood_sword' });
  const hits = [];
  const blot = { id: 'blot-1', type: 'blot' };
  let dist = 0.3;                                        // between the eye and the cell (0.5 m away)
  s.game.entities = { raycast: () => ({ entity: blot, dist }), damage: (id, n) => { hits.push([id, n]); return true; }, occupies: () => false };
  s.inp.click('left');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target.kind, 'entity');
  assert.deepEqual(hits, [['blot-1', 4]]);
  assert.deepEqual(s.fills, []);
  s.inp.release('left');
  dist = 1.2;                                            // now it stands behind the cell
  run(s.game, 0.5, { interaction: s.it });
  assert.equal(s.it.target.kind, 'sketch');
  s.inp.click('left');
  run(s.game, DT, { interaction: s.it });
  assert.equal(hits.length, 1, 'the click goes to the cell');
  assert.equal(s.fills.length, 1);

  const g = sketchSetup([[16, 11, 15]]);
  g.world.setRaw(16, 11, 15, BLOCK.tall_grass.id);       // grass grew in the gap
  run(g.game, DT, { interaction: g.it });
  assert.equal(g.it.target.kind, 'sketch');
  g.inp.click('left');
  run(g.game, DT, { interaction: g.it });
  assert.equal(g.fills.length, 1, 'the click fills the cell instead of plucking the grass');
});

test('sketched cells: a sketch that throws is reported once and ignored, and the game plays on', () => {
  const s = sketchSetup([[16, 11, 15]]);
  s.game.sketch = { has() { throw new Error('boom'); }, fill() { throw new Error('boom'); } };
  const errors = [], was = console.error;
  console.error = (...a) => errors.push(a);
  try {
    run(s.game, 0.2, { interaction: s.it });
    assert.equal(s.it.target.kind, 'block');
    assert.equal(errors.length, 1);
    s.game.sketch = { has: (x, y, z) => x === 16 && y === 11 && z === 15, fill() { throw new Error('boom'); } };
    s.inp.click('left');
    assert.doesNotThrow(() => run(s.game, 0.2, { interaction: s.it }));
    assert.equal(errors.length, 2);
    assert.equal(s.it.breaking, null);
  } finally { console.error = was; }
});

test('only on the sketch: a placement anywhere the sketch does not allow is refused, with no swing, no sound and no block', () => {
  for (const button of ['left', 'right']) {
    const s = sketchSetup([[16, 11, 20]], { held: 'oak_planks' });    // a sketched cell well behind you
    const asked = [], refused = [];
    s.game.sketch.only = true;
    s.game.sketch.allows = (x, y, z, key) => { asked.push([x, y, z, key]); return false; };
    s.game.sketch.refused = (x, y, z, key) => refused.push([x, y, z, key]);
    s.inp.click(button);
    run(s.game, DT, { interaction: s.it });
    assert.equal(s.world.get(16, 11, 15), AIR, button + ': nothing goes against the wall');
    assert.deepEqual(asked, [[16, 11, 15, 'oak_planks']], 'asked about the cell the block would go in, with the held thing');
    assert.deepEqual(refused, [[16, 11, 15, 'oak_planks']]);
    assert.equal(s.swings.length, 0, 'the hand does not swing a placement');
    assert.deepEqual(s.game.sounds, []);
    assert.ok(!s.fx.calls.some(c => c[0] === 'popBlock' || c[0] === 'burst'));
    // held: asked again at the placing repeat, never placed
    run(s.game, 0.5, { interaction: s.it });
    assert.equal(refused.length, 3, 'once per repeat (0.22 s)');
    assert.equal(s.world.get(16, 11, 15), AIR);
    assert.equal(s.it.breaking, null, 'and a block in hand still breaks nothing');
  }
  // the cells it allows take the block as ever (the torch inside the house)
  const t = sketchSetup([[16, 11, 20]], { held: 'torch' });
  t.game.renderer.camera.rotation.set(-0.9, 0, 0);       // down at the ground in front
  t.game.sketch.only = true;
  t.game.sketch.allows = (x, y, z, key) => key === 'torch' && z === 15;
  t.inp.click('right');
  run(t.game, DT, { interaction: t.it });
  assert.equal(t.world.get(16, 10, 15), BLOCK.torch.id);
  assert.equal(t.swings.length, 1);
  // a sketch with only and no allows allows nothing; without only, everything places as it always has
  const u = sketchSetup([[16, 11, 20]], { held: 'oak_planks' });
  u.game.sketch.only = true;
  u.inp.click('right');
  run(u.game, DT, { interaction: u.it });
  assert.equal(u.world.get(16, 11, 15), AIR);
  const v = sketchSetup([[16, 11, 20]], { held: 'oak_planks' });
  v.game.sketch.allows = () => false;
  v.inp.click('right');
  run(v.game, DT, { interaction: v.it });
  assert.equal(v.world.get(16, 11, 15), BLOCK.oak_planks.id, 'allows is read only while only is set');
});

test('only on the sketch: breaking, filling, chests and creatures are as ever', () => {
  // an empty hand breaks the wall
  const s = sketchSetup([[16, 11, 20]]);
  s.game.sketch.only = true; s.game.sketch.allows = () => false;
  holdLeft(s);
  run(s.game, 1, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 14), AIR, 'broken');
  // a sketched cell in front is filled by the sketch, whatever is in hand
  const f = sketchSetup([[16, 11, 15]], { held: 'cobblestone' });
  f.game.sketch.only = true; f.game.sketch.allows = () => false;
  f.inp.click('left');
  run(f.game, DT, { interaction: f.it });
  assert.deepEqual(f.fills, [[16, 11, 15, 'local']]);
  // a chest still opens with a block in hand
  const c = chestSetup({ held: 'oak_planks' });
  c.game.sketch = { has: () => false, fill() {}, only: true, allows: () => false };
  c.inp.click('right');
  run(c.game, DT, { interaction: c.it });
  assert.deepEqual(c.opened, [[16, 11, 14]]);
  // a sketch whose allows throws is reported once and lets the block go down
  const e = sketchSetup([[16, 11, 20]], { held: 'oak_planks' });
  e.game.sketch.only = true; e.game.sketch.allows = () => { throw new Error('boom'); };
  const errors = [], was = console.error;
  console.error = (...a) => errors.push(a);
  try {
    e.inp.click('right');
    run(e.game, 0.5, { interaction: e.it });
  } finally { console.error = was; }
  assert.equal(e.world.get(16, 11, 15), BLOCK.oak_planks.id);
  assert.equal(errors.length, 1);
});

test('place: tall grass gives way; non-block items place nothing', () => {
  const s = setup({ held: 'cobblestone' });
  s.world.setRaw(16, 10, 15, BLOCK.tall_grass.id);
  s.game.renderer.camera.rotation.set(-0.9, 0, 0);
  s.inp.click('right');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.world.get(16, 10, 15), BLOCK.cobblestone.id);
  const t = setup({ held: 'stick' });
  t.inp.click('right');
  run(t.game, DT, { interaction: t.it });
  assert.equal(t.world.get(16, 11, 15), AIR);
});

test('signs: right click writes on one, Shift + right click places; lanterns are just blocks', () => {
  const s = setup({ wall: 'sign', held: 'oak_planks' });
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target.kind, 'block');
  assert.equal(s.it.target.id, BLOCK.sign.id);
  s.inp.click('right');
  run(s.game, DT, { interaction: s.it });
  assert.deepEqual(s.notes, ['note', [16, 11, 14]]);
  assert.equal(s.world.get(16, 11, 15), AIR);
  run(s.game, 0.5, { interaction: s.it });               // holding right does not reopen it or place
  assert.equal(s.notes.length, 2);
  assert.equal(s.world.get(16, 11, 15), AIR);

  const t = setup({ wall: 'sign', held: 'oak_planks' });
  t.inp.keys.ShiftLeft = true;
  t.inp.click('right');
  run(t.game, DT, { interaction: t.it });
  assert.deepEqual(t.notes, []);
  assert.equal(t.world.get(16, 11, 15), BLOCK.oak_planks.id);

  const l = setup({ wall: 'lantern', held: 'oak_planks' });
  l.inp.click('right');
  run(l.game, DT, { interaction: l.it });
  assert.deepEqual(l.notes, [], 'no special interaction on a lantern');
  assert.equal(l.world.get(16, 11, 15), BLOCK.oak_planks.id);
});

test('signs: writing stays on the right button; a left press with a block in hand places against the sign', () => {
  const s = setup({ wall: 'sign', held: 'oak_planks' });
  s.inp.click('left');
  run(s.game, DT, { interaction: s.it });
  assert.deepEqual(s.notes, [], 'the editor does not open');
  assert.equal(s.world.get(16, 11, 15), BLOCK.oak_planks.id);
  assert.equal(s.world.get(16, 11, 14), BLOCK.sign.id);

  const e = setup({ wall: 'sign' });                       // an empty hand still breaks a sign (1 s by hand)
  holdLeft(e);
  run(e.game, 1.1, { interaction: e.it });
  assert.equal(e.world.get(16, 11, 14), AIR);
  assert.deepEqual(e.notes, []);
});

test('placing a sign opens the editor for it right away', () => {
  const s = setup({ held: 'sign' });
  s.inp.click('right');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.world.get(16, 11, 15), BLOCK.sign.id);
  assert.deepEqual(s.notes, ['note', [16, 11, 15]]);
});

test('pick block: selects it in the hotbar, swaps it out of the satchel, ignores what is not remembered', () => {
  const s = setup();
  run(s.game, DT, { interaction: s.it });
  s.inp.click('middle');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.p.inventory.slots[0], null, 'dirt is not remembered yet');
  s.p.unlocked.add('dirt'); s.p.unlocked.add('stone');
  s.p.inventory.set(4, 'dirt');
  s.inp.click('middle');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.p.inventory.selected, 4);
  s.p.inventory.set(4, null); s.p.inventory.set(20, 'dirt'); s.p.inventory.set(4, 'stone');
  s.inp.click('middle');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.p.inventory.slots[4], 'dirt');
  assert.equal(s.p.inventory.slots[20], 'stone', 'swapped, never duplicated');
  assert.equal(s.p.inventory.slots.filter(k => k === 'dirt').length, 1);
  s.p.inventory.set(20, null); s.p.inventory.set(4, null); s.p.inventory.selected = 2;
  s.inp.click('middle');
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.p.inventory.slots[2], 'dirt', 'goes into the selected slot');
});

test('hotbar: number keys, the wheel and Q', () => {
  const s = setup({ held: 'dirt' });
  const sel = [];
  s.game.bus.on('inventory:selected', e => sel.push(e.slot));
  s.inp.tap('Digit3'); run(s.game, DT, { interaction: s.it });
  s.inp.wheel = 1; run(s.game, DT, { interaction: s.it });
  s.inp.wheel = -5; run(s.game, DT, { interaction: s.it });
  assert.deepEqual(sel, [2, 3, 7]);
  s.inp.tap('Digit1'); run(s.game, DT, { interaction: s.it });
  s.inp.tap('KeyQ'); run(s.game, DT, { interaction: s.it });
  assert.equal(s.p.inventory.slots[0], null);
  assert.ok(s.p.unlocked.has('dirt'), 'it stays remembered');
});

test('leaving play clears the cracks, the highlight and the target', () => {
  const s = setup();
  holdLeft(s);
  run(s.game, 0.2, { interaction: s.it });
  s.game.bus.emit('mode', { mode: 'inventory', prev: 'play' });
  assert.equal(s.it.target, null);
  assert.equal(s.it.breaking, null);
  const last = name => s.fx.calls.filter(c => c[0] === name).at(-1);
  assert.equal(last('setBreaking')[1], null);
  assert.equal(last('setHighlight')[1], null);
  assert.equal(BLOCKS[s.world.get(16, 11, 14)].key, 'dirt');
});
