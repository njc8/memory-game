import test from 'node:test';
import assert from 'node:assert/strict';
import { createInteraction, chooseTarget, needsTierFor, viewDirection } from '../src/player/interaction.js';
import { createAuthority } from '../src/core/authority.js';
import { items } from '../src/items/items.js';
import { createInventory } from '../src/items/inventory.js';
import { BLOCK, BLOCKS, AIR } from '../src/world/blocks.js';
import { CONFIG } from '../src/config.js';
import { flatWorld, makeGame, run, DT } from './player-helpers.mjs';

// The player stands at (16.5, 10, 16.5) looking straight along -z at a wall of `wall` blocks at z = 14,
// so the target is (16, 11, 14) with the empty cell (16, 11, 15) in front of it.
function setup({ wall = 'dirt', held = null, unlocked = [] } = {}) {
  const world = flatWorld();
  for (let x = 0; x < 32; x++) for (let y = 10; y <= 13; y++) world.setRaw(x, y, 14, BLOCK[wall].id);
  const game = makeGame(world);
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
