// Creative rules (config.creative, multiplayer) for the local player: flying, quick breaking,
// right click on creatures, PvP. The real controller, interaction, authority and world, as in the other
// player tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../src/player/controller.js';
import { createInteraction, breakTime } from '../src/player/interaction.js';
import { createAuthority } from '../src/core/authority.js';
import { items } from '../src/items/items.js';
import { createInventory } from '../src/items/inventory.js';
import { configFor, parseLaunch } from '../src/config.js';
import { BLOCK, AIR, WATER } from '../src/world/blocks.js';
import { flatWorld, makeGame, run, DT } from './player-helpers.mjs';

const HOST = () => configFor(parseLaunch('?mode=host'));
const flyer = ({ creative = true, world, at } = {}) => {
  const game = makeGame(world, at ? { at } : undefined);
  if (creative) game.config = HOST();
  const ctl = createController(game);
  run(game, 0.3, { controller: ctl });                       // settle on the floor at y = 10
  return { game, ctl, p: game.localPlayer, b: game.localPlayer.body, inp: game.input };
};
// Press Space, let go, press it again inside the tap window (and keep holding it).
function doubleSpace(s, gap = 0.08) {
  s.inp.tap('Space'); run(s.game, gap, { controller: s.ctl });
  s.inp.keys.Space = false; run(s.game, gap, { controller: s.ctl });
  s.inp.tap('Space');
}

test('flying: double-tap Space takes off, Space climbs, letting go hovers', () => {
  const s = flyer();
  doubleSpace(s);
  run(s.game, 1, { controller: s.ctl });
  assert.equal(s.ctl.flying, true);
  assert.equal(s.p.flying, true, 'the player object says so too');
  assert.ok(s.b.vel.y > 7 && s.b.vel.y <= 7.5 + 1e-6, 'climbs at about 7.5 m/s: ' + s.b.vel.y);
  const climbed = s.b.pos.y - 10;
  assert.ok(climbed > 6, 'climbed ' + climbed);
  s.inp.keys.Space = false; run(s.game, 0.6, { controller: s.ctl });
  const y0 = s.b.pos.y;
  run(s.game, 1, { controller: s.ctl });
  assert.ok(Math.abs(s.b.pos.y - y0) < 0.05, 'hovers without falling');
  assert.equal(s.b.onGround, false);
  assert.equal(s.game.sounds.filter(x => x.name === 'step').length, 0, 'no footsteps in the air');
});

test('flying: forward at 10.9 m/s, double-tap W for 21.6, Shift sinks and touching down ends the flight', () => {
  const s = flyer({ world: flatWorld({ size: 64 }), at: [32.5, 10, 62.5] });   // room for about 45 m of flight north
  doubleSpace(s); run(s.game, 0.5, { controller: s.ctl });
  s.inp.keys.Space = false;
  s.inp.keys.KeyW = true; run(s.game, 1, { controller: s.ctl });
  const v = Math.hypot(s.b.vel.x, s.b.vel.z);
  assert.ok(Math.abs(v - 10.9) < 0.2, 'flies at ' + v);
  s.inp.keys.KeyW = false; run(s.game, 0.08, { controller: s.ctl });
  s.inp.tap('KeyW'); run(s.game, 0.08, { controller: s.ctl });
  s.inp.keys.KeyW = false; run(s.game, 0.08, { controller: s.ctl });
  s.inp.tap('KeyW'); run(s.game, 1.2, { controller: s.ctl });
  assert.equal(s.p.sprinting, true);
  assert.ok(Math.abs(Math.hypot(s.b.vel.x, s.b.vel.z) - 21.6) < 0.4, 'sprint-flies at ' + Math.hypot(s.b.vel.x, s.b.vel.z));
  s.inp.keys.ShiftLeft = true; run(s.game, 0.3, { controller: s.ctl });
  assert.equal(s.p.sprinting, true, 'sinking does not end a sprint');
  assert.equal(s.p.sneaking, false, 'Shift sinks instead of crouching');
  assert.ok(s.b.vel.y < -6, 'sinks at about 7.5 m/s: ' + s.b.vel.y);
  s.inp.keys.KeyW = false;
  run(s.game, 2, { controller: s.ctl });
  assert.equal(s.ctl.flying, false, 'landed');
  assert.equal(s.b.pos.y, 10);
  assert.equal(s.b.onGround, true);
  s.inp.keys.ShiftLeft = false;
  s.inp.tap('Space'); run(s.game, 0.05, { controller: s.ctl });
  assert.ok(s.b.vel.y > 7, 'jumps normally again');
});

test('flying: double-tap Space again drops you; a slow double tap only jumps; story mode never flies', () => {
  const s = flyer();
  doubleSpace(s); run(s.game, 0.4, { controller: s.ctl });
  s.inp.keys.Space = false; run(s.game, 0.3, { controller: s.ctl });
  const high = s.b.pos.y;
  doubleSpace(s); s.inp.keys.Space = false;
  assert.equal(s.ctl.flying, true, 'not yet: the toggle happens on the next frame');
  run(s.game, 0.05, { controller: s.ctl });
  assert.equal(s.ctl.flying, false);
  run(s.game, 2, { controller: s.ctl });
  assert.ok(high > 11 && s.b.pos.y === 10, 'fell back to the floor from ' + high);

  const slow = flyer();
  doubleSpace(slow, 0.2);                                     // 0.4 s apart: two jumps
  run(slow.game, 1.5, { controller: slow.ctl, each: () => { slow.inp.keys.Space = false; } });
  assert.equal(slow.ctl.flying, false);
  assert.equal(slow.b.pos.y, 10);

  const story = flyer({ creative: false });
  doubleSpace(story);
  run(story.game, 1.5, { controller: story.ctl, each: () => { story.inp.keys.Space = false; } });
  assert.equal(story.ctl.flying, false);
  assert.equal(story.b.pos.y, 10);
});

test('flying stops at the ceiling above the world, on waking up, and when you lose the thread', () => {
  const s = flyer();
  doubleSpace(s); run(s.game, 6, { controller: s.ctl });
  const ceiling = s.game.world.sy + s.game.config.creative.flyCeiling;
  assert.ok(Math.abs(s.b.pos.y - ceiling) < 1e-6, 'held at ' + s.b.pos.y);
  s.game.bus.emit('player:respawned', { id: s.p.id });
  assert.equal(s.ctl.flying, false);
  assert.equal(s.p.flying, false);

  const d = flyer();
  doubleSpace(d); run(d.game, 0.5, { controller: d.ctl });
  d.p.dead = true; run(d.game, 0.05, { controller: d.ctl });
  assert.equal(d.ctl.flying, false);
});

test('flying through water does not swim', () => {
  const world = flatWorld();
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) for (let y = 10; y <= 14; y++) world.setRaw(x, y, z, WATER);
  const s = flyer({ world });
  doubleSpace(s); run(s.game, 0.3, { controller: s.ctl });
  s.inp.keys.Space = false;
  s.inp.keys.KeyW = true; run(s.game, 1, { controller: s.ctl });
  assert.equal(s.ctl.flying, true);
  assert.ok(Math.hypot(s.b.vel.x, s.b.vel.z) > 10, 'full flying speed in water');
});

// ---------------------------------------------------------------- breaking, creatures, PvP
// The player at (16.5, 10, 16.5) looks along -z at a wall of `wall` blocks at z = 14 (target (16, 11, 14)).
function facing({ wall = 'stone', creative = true, held = null } = {}) {
  const world = flatWorld();
  for (let x = 0; x < 32; x++) for (let y = 10; y <= 13; y++) world.setRaw(x, y, 14, BLOCK[wall].id);
  const game = makeGame(world);
  if (creative) game.config = HOST();
  const p = game.localPlayer;
  p.inventory = createInventory();
  game.items = items;
  game.memories = { collect(pl, keys) { for (const k of keys) pl.unlocked.add(k); } };
  game.renderer.effects = { burst() {}, setBreaking() {}, popBlock() {}, setHighlight() {} };
  game.entities = { raycast: () => null, damage: () => true, occupies: () => false };
  game.authority = createAuthority(game);
  if (held) { p.unlocked.add(held); p.inventory.set(0, held); }
  game.renderer.camera.position.set(16.5, 10 + game.config.player.eye, 16.5);
  game.renderer.camera.rotation.set(0, 0, 0);
  return { game, world, p, it: createInteraction(game), inp: game.input };
}
// Hold left from now on; returns the seconds until the target block is gone (or Infinity).
function secondsToBreak(s, max = 3) {
  s.inp.click('left');
  for (let i = 1; i <= Math.round(max / DT); i++) {
    run(s.game, DT, { interaction: s.it });
    if (s.world.get(16, 11, 14) === AIR) return i * DT;
  }
  return Infinity;
}

test('breakTime: creative caps every breakable block at 0.12 s, quicker blocks stay quicker, bedrock stays put', () => {
  const C = HOST().creative;
  assert.equal(breakTime(BLOCK.diamond_ore, null, C), 0.12);
  assert.equal(breakTime(BLOCK.stone, null, C), 0.12);
  assert.ok(breakTime(BLOCK.stone, null, null) > 1, 'survival stone by hand is slow');
  assert.ok(breakTime(BLOCK.flower_red, null, C) <= 0.05, 'flowers still go in one click');
  assert.equal(breakTime(BLOCK.deep_stone, null, C), Infinity);
});

test('creative: holding left breaks diamond ore by hand in about 0.12 s, with no needs-a-tool mark', () => {
  const s = facing({ wall: 'diamond_ore' });
  run(s.game, DT, { interaction: s.it });
  assert.equal(s.it.target.needsTier, 0);
  const t = secondsToBreak(s);
  assert.ok(t >= 0.11 && t <= 0.15, 'broke in ' + t);

  const story = facing({ wall: 'diamond_ore', creative: false });
  run(story.game, DT, { interaction: story.it });
  assert.equal(story.it.target.needsTier, 3, 'story still asks for an iron pickaxe');
  assert.equal(secondsToBreak(story, 1), Infinity);
});

test('right click on a creature calls entities.interact once, and places nothing behind it', () => {
  const s = facing({ held: 'dirt' });
  s.world.setRaw(16, 11, 14, AIR);
  const calls = [];
  const sheep = { id: 'sheep-7', type: 'sheep' };
  s.game.entities = { raycast: () => ({ entity: sheep, dist: 2 }), damage: () => true, occupies: () => false, interact: (...a) => calls.push(a) };
  s.inp.click('right');
  run(s.game, 0.6, { interaction: s.it });
  assert.deepEqual(calls, [['sheep-7', 'local']], 'once, with the player id; holding does not repeat');
  assert.equal(s.world.get(16, 11, 14), AIR);
  assert.equal(s.world.get(16, 11, 15), AIR);

  delete s.game.entities.interact;                          // the phase 1 stub has no interact
  s.inp.buttons.right = false; run(s.game, DT, { interaction: s.it });
  s.inp.click('right');
  assert.doesNotThrow(() => run(s.game, DT, { interaction: s.it }));
});

test('PvP: another player is hit only while config.creative.pvp is on', () => {
  for (const [mode, pvp, want] of [['host', true, 1], ['host', false, 0], ['story', null, 0]]) {
    const s = facing({ creative: mode === 'host' });
    if (pvp !== null) s.game.config.creative.pvp = pvp;          // the server's rule (off unless it says so)
    s.world.setRaw(16, 11, 14, AIR);
    const hits = [];
    const friend = { id: 'player-2', type: 'player' };
    s.game.entities = { raycast: () => ({ entity: friend, dist: 2 }), damage: id => { hits.push(id); return true; }, occupies: () => false };
    s.inp.click('left');
    run(s.game, DT, { interaction: s.it });
    assert.equal(hits.length, want, mode + ' pvp ' + pvp);
    assert.ok(s.game.sounds.some(x => x.name === 'swing'), 'the mitten still swings');
  }
});
