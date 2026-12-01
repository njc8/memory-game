// Jumps simulated with the game's real movement: src/player/controller.js driving src/player/physics.js
// over a real World, with the numbers in config.player. Shared by the parkour tests (pure node).
//
// A stone is a standing surface: {x0, z0, x1, z1} inclusive block cells and `top`, the height the feet
// stand at (the block under them is at top - 1).
//
// tryJump(world, from, to, opts) runs one attempt: the player stands at the back of `from`, faces the
// middle of `to`, walks (or sprints: W tapped twice) towards it, presses Space at frame `press`, keeps W
// down until the first landing, then lets go and settles. It says where the player ended up.
// jumpWindow(...) sweeps the press frame over the whole run-up and returns the frames that land on `to`
// and stay there: the width of that window is how forgiving the jump is.
import { createController } from '../src/player/controller.js';
import { makeBody } from '../src/player/physics.js';
import { CONFIG } from '../src/config.js';
import { Events } from '../src/core/events.js';

const P = CONFIG.player;

function fakeInput() {
  const edges = new Set();
  return {
    keys: {}, buttons: { left: false, right: false, middle: false }, wheel: 0, lookDelta: { x: 0, y: 0 },
    locked: true, enabled: true,
    pressed: c => edges.has(c), clicked: () => false,
    down(code) { if (!this.keys[code]) edges.add(code); this.keys[code] = true; },
    up(code) { this.keys[code] = false; },
    endFrame() { edges.clear(); this.lookDelta.x = this.lookDelta.y = 0; },
  };
}

const camera = () => ({
  fov: CONFIG.render.fov,
  position: { set() {} }, rotation: { order: 'YXZ', set() {} }, updateProjectionMatrix() {},
});

// A game object just big enough for the controller, with the local player standing at x, y, z.
export function simGame(world, { config = CONFIG } = {}) {
  const player = {
    id: 'local', name: 'You', body: makeBody({ halfWidth: P.halfWidth, height: P.height, stepUp: true }),
    yaw: 0, pitch: 0, health: 20, maxHealth: 20, dead: false, sprinting: false, sneaking: false, flying: false,
  };
  const game = {
    config, bus: new Events(), world, mode: 'play', settings: { sensitivity: 1 },
    players: new Map([[player.id, player]]), localPlayer: player, input: fakeInput(),
    renderer: { camera: camera() }, audio: { play() {} },
    authority: { respawn() { player.respawned = true; } },
  };
  game.controller = createController(game);
  return game;
}

export const centre = s => ({ x: (s.x0 + s.x1 + 1) / 2, z: (s.z0 + s.z1 + 1) / 2 });

// Is a body with its feet at `pos` standing on stone s (on its top, with part of its box over it)?
export function standsOn(s, pos, hw = P.halfWidth) {
  return Math.abs(pos.y - s.top) < 1e-3 && pos.x + hw > s.x0 && pos.x - hw < s.x1 + 1 && pos.z + hw > s.z0 && pos.z - hw < s.z1 + 1;
}

const over = (s, pos) => pos.x > s.x0 && pos.x < s.x1 + 1 && pos.z > s.z0 && pos.z < s.z1 + 1;

// The point on `from` to start a run-up: as far back from `to` as the body fits, on the line through
// both middles. Returns the start point and the heading (yaw) that faces the middle of `to`.
export function runUp(from, to, hw = P.halfWidth) {
  const a = centre(from), b = centre(to);
  let dx = b.x - a.x, dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  // how far the stone reaches backwards from its middle along -d, less the body's half width
  const reach = Math.min(dx ? ((from.x1 - from.x0 + 1) / 2) / Math.abs(dx) : Infinity, dz ? ((from.z1 - from.z0 + 1) / 2) / Math.abs(dz) : Infinity);
  const back = Math.max(0, reach - hw - 0.05);
  const x = a.x - dx * back, z = a.z - dz * back;
  return { x, z, yaw: Math.atan2(-(b.x - x), -(b.z - z)) };
}

// One attempt. opts: sprint, press (frame Space goes down; -1 never), dt, hold (frames Space stays down),
// settle (seconds after the landing), max (seconds in all).
export function tryJump(world, from, to, { sprint = false, press = 0, dt = 1 / 60, hold = 6, settle = 0.6, max = 4, start = null, brake = true } = {}) {
  const game = simGame(world), p = game.localPlayer, b = p.body, inp = game.input;
  const s = start || runUp(from, to);
  b.pos.x = s.x; b.pos.y = from.top; b.pos.z = s.z;
  p.yaw = s.yaw; p.pitch = 0;
  b.onGround = true;
  const frames = Math.round(max / dt);
  let airborne = false, landedAt = -1, firstLand = null, left = -1;
  for (let f = 0; f < frames; f++) {
    // W: once, or twice for a sprint (down 2 frames, up 3, down for good), from frame 0
    if (sprint) { if (f === 0 || f === 5) inp.down('KeyW'); else if (f === 2) inp.up('KeyW'); }
    else if (f === 0) inp.down('KeyW');
    if (f === press) inp.down('Space');
    if (f === press + hold) inp.up('Space');
    // let go of W on landing, or (brake) as soon as the body is over the target in the air, like a player
    // who sees where they will come down
    if (landedAt >= 0 && f === landedAt + 1) inp.up('KeyW');
    if (brake && airborne && f > press && over(to, b.pos)) inp.up('KeyW');
    game.controller.update(dt);
    inp.endFrame();
    if (!b.onGround) { if (!airborne && left < 0) left = f; airborne = true; }
    else if (airborne && landedAt < 0) { landedAt = f; firstLand = { x: b.pos.x, y: b.pos.y, z: b.pos.z }; }
    if (landedAt >= 0 && (f - landedAt) * dt >= settle) break;
    if (b.pos.y < Math.min(from.top, to.top) - 3) break;      // well below both: a fall
  }
  const pos = { x: b.pos.x, y: b.pos.y, z: b.pos.z };
  return {
    landed: landedAt >= 0, firstLand, pos, onGround: b.onGround,
    ok: landedAt >= 0 && standsOn(to, firstLand) && standsOn(to, pos) && b.onGround,
    leftAt: left, sprinting: p.sprinting,
  };
}

// Every press frame from the start of the run-up until the player would have walked off `from`: which of
// them land on `to` and stay. -> { frames: [ok press frames], first, last, seconds (the widest run of
// consecutive ok frames, in seconds), tried }
export function jumpWindow(world, from, to, { sprint = false, dt = 1 / 60, start = null, brake = true } = {}) {
  const walkOff = tryJump(world, from, to, { sprint, press: -1, dt, max: 3, start, brake });
  const lastFrame = walkOff.leftAt >= 0 ? walkOff.leftAt : Math.round(3 / dt);
  const ok = [];
  for (let f = 0; f <= lastFrame; f++) if (tryJump(world, from, to, { sprint, press: f, dt, start, brake }).ok) ok.push(f);
  let best = 0, run = 0;
  for (let i = 0; i < ok.length; i++) { run = i && ok[i] === ok[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }
  return { frames: ok, first: ok[0] ?? -1, last: ok[ok.length - 1] ?? -1, seconds: best * dt, tried: lastFrame + 1, walksOn: walkOff.ok };
}

// A walk: from the middle of `from`, W held toward the middle of `to` until the body stands over it, then
// let go. For steps, step-ups and the corner-to-corner cells of a diagonal beam.
export function tryWalk(world, from, to, { dt = 1 / 60, max = 4, crouch = false } = {}) {
  const game = simGame(world), p = game.localPlayer, b = p.body, inp = game.input;
  const a = centre(from), t = centre(to);
  b.pos.x = a.x; b.pos.y = from.top; b.pos.z = a.z; b.onGround = true;
  p.yaw = Math.atan2(-(t.x - a.x), -(t.z - a.z));
  inp.down('KeyW');
  if (crouch) inp.down('ShiftLeft');
  let over = -1;
  for (let f = 0; f < Math.round(max / dt); f++) {
    game.controller.update(dt);
    inp.endFrame();
    if (over < 0 && standsOn(to, b.pos) && Math.abs(b.pos.x - t.x) < 0.45 && Math.abs(b.pos.z - t.z) < 0.45) { over = f; inp.up('KeyW'); }
    if (over >= 0 && (f - over) * dt > 0.5) break;
    if (b.pos.y < Math.min(from.top, to.top) - 3) break;
  }
  return { ok: over >= 0 && standsOn(to, b.pos) && b.onGround, pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z } };
}

// Up the water tower: start on the tube's floor at the side away from `to`, hold W toward `to` and Space,
// and see whether you climb out onto it. -> { ok, seconds }
export function trySwim(world, tube, to, { dt = 1 / 60, max = 12 } = {}) {
  const game = simGame(world), p = game.localPlayer, b = p.body, inp = game.input;
  const t = centre(to), c = centre(tube);
  const dx = Math.sign(t.x - c.x), dz = Math.sign(t.z - c.z);
  b.pos.x = c.x - dx * 0.6; b.pos.y = tube.top; b.pos.z = c.z - dz * 0.6; b.onGround = true;
  p.yaw = Math.atan2(-(t.x - b.pos.x), -(t.z - b.pos.z));
  inp.down('KeyW'); inp.down('Space');
  for (let f = 0; f < Math.round(max / dt); f++) {
    game.controller.update(dt);
    inp.endFrame();
    if (b.onGround && standsOn(to, b.pos)) return { ok: true, seconds: f * dt };
  }
  return { ok: false, seconds: max, pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z } };
}

// Where a player aims on stone s from pos: the middle of the nearest cell (a walk onto a long beam goes to
// its near end), or for a jump that cell and one more toward the stone's middle.
export function aimAt(s, pos, jump) {
  const cx = Math.min(s.x1, Math.max(s.x0, Math.floor(pos.x))), cz = Math.min(s.z1, Math.max(s.z0, Math.floor(pos.z)));
  const m = centre(s);
  let x = cx + 0.5, z = cz + 0.5;
  if (jump) { x += Math.max(-1, Math.min(1, m.x - x)); z += Math.max(-1, Math.min(1, m.z - z)); }
  return { x, z };
}

// A practised climb: one body through the whole path without stopping, the way someone who knows the course
// plays it. Each frame it faces the middle of the next stone and holds W (tapped twice first for a sprint
// jump); it jumps on the last frame before it would step off the stone it is on, lets go of W once it is over
// a small target, and swims the tower holding W and Space. -> { ok, seconds, failedAt, falls }
export function climb(world, path, { dt = 1 / 60, limit = 400 } = {}) {
  const game = simGame(world), p = game.localPlayer, b = p.body, inp = game.input;
  const a0 = centre(path[0]);
  b.pos.x = a0.x; b.pos.y = path[0].top; b.pos.z = a0.z; b.onGround = true;
  let i = 1, f = 0, phase = 'go', since = 0;
  const frames = Math.round(limit / dt);
  for (; f < frames && i < path.length; f++) {
    const from = path[i - 1], to = path[i], t = aimAt(to, b.pos, to.move !== 'walk');
    p.yaw = Math.atan2(-(t.x - b.pos.x), -(t.z - b.pos.z));
    since++;
    if (phase === 'go') {
      inp.up('Space');
      if (to.move === 'swim') { inp.down('KeyW'); inp.down('Space'); }
      else if (to.move === 'sprint' && !p.sprinting) {
        // W down, up, down: two frames each, inside the tap window
        if (since % 6 < 2) inp.down('KeyW'); else if (since % 6 < 4) inp.up('KeyW'); else inp.down('KeyW');
      } else inp.down('KeyW');
      // about to leave the stone: jump now (not for walks and the swim)
      if ((to.move === 'jump' || to.move === 'sprint') && b.onGround && (to.move !== 'sprint' || p.sprinting)) {
        const nx = b.pos.x + b.vel.x * dt * 2, nz = b.pos.z + b.vel.z * dt * 2;
        if (!standsOn(from, { x: nx, y: b.pos.y, z: nz }) || standsOn(to, { x: nx, y: to.top, z: nz })) { inp.down('Space'); phase = 'air'; since = 0; }
      }
    } else if (since > 6) inp.up('Space');
    const small = Math.min(to.x1 - to.x0, to.z1 - to.z0) < 2;
    if (phase === 'air' && small && over(to, b.pos)) inp.up('KeyW');
    game.controller.update(dt);
    inp.endFrame();
    const here = standsOn(to, b.pos) && b.onGround;
    if (here && (phase === 'air' ? since > 2 : true)) {
      if (to.move === 'walk' || to.move === 'swim' || phase === 'air' || standsOn(to, b.pos)) { i++; phase = 'go'; since = 0; inp.up('Space'); }
    }
    if (b.pos.y < Math.min(from.top, to.top) - 3 || (since > 4 / dt)) return { ok: false, seconds: f * dt, failedAt: i };
  }
  return { ok: i >= path.length, seconds: f * dt, failedAt: i < path.length ? i : -1 };
}
