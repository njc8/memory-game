// Lane C: how the player's controls behave around the story's layers and camera moves, with the real
// controller and interaction on a real World (the lane P fixtures).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../src/player/controller.js';
import { createInteraction, rayDesk } from '../src/player/interaction.js';
import { createAuthority } from '../src/core/authority.js';
import { createInventory } from '../src/items/inventory.js';
import { items } from '../src/items/items.js';
import { createMemories } from '../src/items/memories.js';
import { flatWorld, makeGame, run } from './player-helpers.mjs';

function setup() {
  const game = makeGame(flatWorld({ size: 48 }), { at: [24.5, 10, 24.5] });
  game.items = items;
  game.localPlayer.inventory = createInventory();
  game.authority = createAuthority(game);
  game.memories = createMemories(game);
  return game;
}

test('controller hold: no keys or looks are taken, but the body still falls', () => {
  const game = setup(), ctl = createController(game), b = game.localPlayer.body;
  b.pos.y = 14;
  game.input.keys.KeyW = true; game.input.lookDelta.x = 300;
  run(game, 0.6, { each: () => { game.input.keys.KeyW = true; game.input.lookDelta.x = 300; }, controller: { update: dt => ctl.update(dt, { hold: true }) } });
  assert.ok(Math.abs(b.pos.z - 24.5) < 1e-6 && game.localPlayer.yaw === 0, 'did not walk or turn');
  assert.ok(b.onGround && Math.abs(b.pos.y - 10) < 1e-6, 'landed: ' + b.pos.y);
  run(game, 0.5, { controller: ctl, each: () => { game.input.keys.KeyW = true; } });
  assert.ok(b.pos.z < 23.5, 'walks again once released');
});

test('interaction stands down in the office and while the cinema holds the player', () => {
  const game = setup(), act = createInteraction(game), p = game.localPlayer;
  const cam = game.renderer.camera;
  cam.position.set(24.5, 11.62, 24.5); cam.rotation.set(-1.2, 0, 0);
  act.update(1 / 60);
  assert.equal(act.target && act.target.kind, 'block', 'aims at the floor');
  game.layer = 'office';
  game.input.buttons.left = true;
  for (let i = 0; i < 120; i++) act.update(1 / 60);
  assert.equal(act.target, null);
  assert.equal(game.world.get(24, 9, 23) || game.world.get(24, 9, 24), game.world.get(24, 9, 24), 'nothing broken');
  game.layer = 'game'; game.cinema = { active: true };
  for (let i = 0; i < 120; i++) act.update(1 / 60);
  assert.equal(act.target, null);
  game.cinema.active = false;
  act.update(1 / 60);
  assert.equal(act.target && act.target.kind, 'block');
  void p;
});

test('rayDesk: a box standing on the spot, turned with its yaw', () => {
  const spot = { x: 10, y: 5, z: 10, yaw: Math.PI / 2 };   // facing -x: 1.9 wide along z, 1.1 deep along x
  const t = rayDesk({ x: 13, y: 5.8, z: 10 }, { x: -1, y: 0, z: 0 }, spot, 10);
  assert.ok(Math.abs(t - 2.45) < 1e-6, 'enters at ' + t);
  assert.equal(rayDesk({ x: 13, y: 5.8, z: 11.2 }, { x: -1, y: 0, z: 0 }, spot, 10), null, 'beside it, along z');
  assert.ok(rayDesk({ x: 10, y: 5.8, z: 13 }, { x: 0, y: 0, z: -1 }, spot, 10) !== null, 'across its width');
  assert.equal(rayDesk({ x: 13, y: 7, z: 10 }, { x: -1, y: 0, z: 0 }, spot, 10), null, 'over it');
  assert.equal(rayDesk({ x: 13, y: 5.8, z: 10 }, { x: -1, y: 0, z: 0 }, spot, 2), null, 'out of reach');
});

test('after the ending a click on the meadow desk opens its computer, and never breaks it', () => {
  const game = setup(), act = createInteraction(game);
  const cam = game.renderer.camera;
  game.places = { meadowDesk: { x: 24.5, y: 10, z: 21.5, yaw: 0 } };
  let opened = 0;
  game.desktop = { openFree() { opened++; } };
  game.story = { state: { done: false } };
  cam.position.set(24.5, 11.62, 24.5); cam.rotation.set(-0.35, 0, 0);   // looking ahead and down at the desk
  act.update(1 / 60);
  assert.ok(!act.desk, 'before the ending the spot is only grass');
  game.story.state.done = true;
  game.input.click('left');
  act.update(1 / 60); game.input.endFrame();
  assert.ok(act.desk && opened === 1, 'left click opens it');
  game.input.buttons.left = true;
  for (let i = 0; i < 200; i++) act.update(1 / 60);
  assert.equal(opened, 1, 'holding does not open it again');
  assert.equal(act.breaking, null, 'and does not break what is under it');
  game.input.buttons.left = false;
  game.input.click('right');
  act.update(1 / 60); game.input.endFrame();
  assert.equal(opened, 2, 'right click opens it too');
  delete game.desktop.openFree;
  game.input.click('left');
  assert.doesNotThrow(() => act.update(1 / 60));
});

test('the desk click uses the office\'s own pieces once it stands in the meadow', () => {
  const game = setup(), act = createInteraction(game);
  const cam = game.renderer.camera;
  game.places = { meadowDesk: { x: 24.5, y: 10, z: 21.5, yaw: 0 } };
  game.story = { state: { done: true } };
  let opened = 0, asked = 0, placed = false;
  game.desktop = { openFree() { opened++; } };
  game.office = { hitMeadowDesk(o, d, max) { asked++; return placed && max > 1 ? { distance: 2, part: 'desk' } : null; } };
  cam.position.set(24.5, 11.62, 24.5); cam.rotation.set(-0.35, 0, 0);
  game.input.click('left'); act.update(1 / 60); game.input.endFrame();
  assert.ok(asked > 0 && opened === 0, 'not placed yet: no desk (even where the box would be)');
  placed = true;
  game.input.click('right'); act.update(1 / 60); game.input.endFrame();
  assert.ok(act.desk && opened === 1);
});
