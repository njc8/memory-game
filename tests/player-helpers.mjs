// Shared fixtures for the lane P tests: a small real World, a fake camera and input, and a game object
// shaped like the one main.js builds. Pure node, no DOM, no three.js.
import { World } from '../src/world/world.js';
import { CONFIG } from '../src/config.js';
import { BLOCK } from '../src/world/blocks.js';
import { makeBody } from '../src/player/physics.js';
import { Events } from '../src/core/events.js';

export const DT = 1 / 60;

// 32 x 24 x 32 world, stone up to y = 9 (so standing height is y = 10), sea at 4 (no water).
export function flatWorld({ size = 32, top = 9 } = {}) {
  const w = new World({ sx: size, sy: 24, sz: size, chunk: 16, sea: 4 });
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) for (let y = 0; y <= top; y++) w.setRaw(x, y, z, BLOCK.stone.id);
  w.recomputeTops();
  return w;
}

export function fakeCamera() {
  return {
    fov: CONFIG.render.fov,
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { order: 'YXZ', x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    updateProjectionMatrix() { this.projections = (this.projections || 0) + 1; },
  };
}

export function fakeInput() {
  const edges = new Set(), clicks = new Set();
  return {
    keys: {}, buttons: { left: false, right: false, middle: false }, wheel: 0, lookDelta: { x: 0, y: 0 },
    locked: true, enabled: true, edges, clicks,
    pressed: c => edges.has(c), clicked: b => clicks.has(b),
    tap(code) { this.keys[code] = true; edges.add(code); },
    click(b) { this.buttons[b] = true; clicks.add(b); },
    release(b) { this.buttons[b] = false; },
    endFrame() { edges.clear(); clicks.clear(); this.wheel = 0; this.lookDelta.x = this.lookDelta.y = 0; },
  };
}

export function makeGame(world = flatWorld(), { at = [16.5, 10, 16.5] } = {}) {
  const P = CONFIG.player;
  const bus = new Events();
  const sounds = [];
  const player = {
    id: 'local', name: 'You', body: makeBody({ halfWidth: P.halfWidth, height: P.height }),
    yaw: 0, pitch: 0, health: 20, maxHealth: 20, dead: false, lastHurt: -99, lastAttack: -9,
    unlocked: new Set(), inventory: null, sprinting: false, sneaking: false,
  };
  player.body.pos.x = at[0]; player.body.pos.y = at[1]; player.body.pos.z = at[2];
  let clock = 0;
  const game = {
    config: CONFIG, bus, world, mode: 'play', seed: 1, settings: { sensitivity: 1 },
    clock: () => clock, tick(dt) { clock += dt; },
    players: new Map([[player.id, player]]), localPlayer: player,
    input: fakeInput(),
    renderer: { camera: fakeCamera() },
    audio: { play: (name, opts) => sounds.push({ name, opts }) },
    sounds,
  };
  return game;
}

// Run `seconds` of play frames, like main.js: controller, then (optionally) interaction, then endFrame.
export function run(game, seconds, { controller, interaction, each } = {}) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    game.tick(DT);
    if (each) each(i);
    if (controller) controller.update(DT);
    if (interaction) interaction.update(DT);
    game.input.endFrame();
  }
}
