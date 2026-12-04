// Jumps simulated with the game's real movement: src/player/controller.js driving src/player/physics.js
// over a real World, with the numbers in config.player. Shared by the parkour tests (pure node).
//
// A stone is a standing surface: {x0, z0, x1, z1} inclusive block cells and `top`, the height the feet
// stand at (the block under them is at top - 1). A stone may also be (src/world/parkour-kit.js):
//   box     {x0, x1, z0, z1} a standing area smaller than its cells, in world units (a post's top)
//   mover   the id of a moving part (src/parkour/movers.js) whose top it is: where it is depends on the clock
//   via     [{x, z}] points the move onto it curves through: round a wall (a neo), or by a bounce pad
//   wait    {mover, from, to} on this stone, wait until that mover's own time is in [from, to) before moving on
// rect(s, movers) is where a stone's standing area is now, whatever it is.
//
// The moving parts run here exactly as in a page: simGame(world, {movers}) makes the course's movers
// (createMoverSet) and puts their boxes in world.boxes; every frame they move first (carrying and pushing the
// body), then the controller moves the body, as main.js orders them.
//
// tryJump(world, from, to, opts) runs one attempt: the player stands at the back of `from`, faces the
// middle of `to` (or the first of its `via` points, turning toward each next one as it passes), walks (or
// sprints: W tapped twice) towards it, presses Space at frame `press`, keeps W down until it lands on `to`,
// then lets go and settles. It says where the player ended up.
// jumpWindow(...) sweeps the press frame over the whole run-up and returns the frames that land on `to`
// and stay there: the width of that window is how forgiving the jump is.
// segment(world, path, i, opts) runs the bot from stone i onto stone i + 1 from a given clock: the timed moves.
import { createController } from '../src/player/controller.js';
import { makeBody } from '../src/player/physics.js';
import { CONFIG } from '../src/config.js';
import { Events } from '../src/core/events.js';
import { createMoverSet, localTime, STAND } from '../src/parkour/movers.js';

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
// movers: the course's moving parts (course.movers), run from `clock`.
export function simGame(world, { config = CONFIG, movers = null, clock = 0 } = {}) {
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
  game.movers = createMoverSet(movers || [], { clock, world });
  world.boxes = game.movers.solids;
  game.controller = createController(game);
  return game;
}

// One frame: the moving parts first (they carry and push), then the player, as in a page.
export function tick(game, dt) {
  const b = game.localPlayer.body;
  if (game.movers.movers.length) game.movers.step(dt, [b]);
  game.controller.update(dt);
  game.input.endFrame();
}

// A stone's standing area now: {x0, x1, z0, z1, top} in world units.
export function rect(s, movers = null) {
  if (s.mover != null && movers) {
    const q = movers.boxOf(s.mover);
    if (q) return { x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1, top: q.y1 };
  }
  if (s.box) return { x0: s.box.x0, x1: s.box.x1, z0: s.box.z0, z1: s.box.z1, top: s.top };
  return { x0: s.x0, x1: s.x1 + 1, z0: s.z0, z1: s.z1 + 1, top: s.top };
}
export const centre = (s, movers = null) => { const r = rect(s, movers); return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }; };

// Is a body with its feet at `pos` standing on stone s (on its top, with part of its box over it)?
export function standsOn(s, pos, hw = P.halfWidth, movers = null) {
  const r = rect(s, movers), tol = s.mover != null ? STAND : 1e-3;
  return Math.abs(pos.y - r.top) < tol && pos.x + hw > r.x0 && pos.x - hw < r.x1 && pos.z + hw > r.z0 && pos.z - hw < r.z1;
}

const over = (s, pos, movers) => { const r = rect(s, movers); return pos.x > r.x0 && pos.x < r.x1 && pos.z > r.z0 && pos.z < r.z1; };
const yawTo = (pos, t) => Math.atan2(-(t.x - pos.x), -(t.z - pos.z));

// The point on `from` to start a run-up: as far back from `toward` (a stone, or a point) as the body fits, on
// the line through both middles. Returns the start point and the heading (yaw) that faces `toward`.
export function runUp(from, to, hw = P.halfWidth, movers = null) {
  const r = rect(from, movers), a = centre(from, movers), b = to && to.x != null && to.top === undefined && to.x0 === undefined ? to : centre(to, movers);
  let dx = b.x - a.x, dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  // how far the stone reaches backwards from its middle along -d, less the body's half width
  const reach = Math.min(dx ? ((r.x1 - r.x0) / 2) / Math.abs(dx) : Infinity, dz ? ((r.z1 - r.z0) / 2) / Math.abs(dz) : Infinity);
  const back = Math.max(0, reach - hw - 0.05);
  const x = a.x - dx * back, z = a.z - dz * back;
  return { x, z, yaw: Math.atan2(-(b.x - x), -(b.z - z)) };
}

// Where the body heads for on its way onto `to`: the next of its via points not yet passed, then `to` itself.
function steer(to, k, pos, movers, jump) {
  const via = to.via || [];
  while (k < via.length && Math.hypot(pos.x - via[k].x, pos.z - via[k].z) < 0.7) k++;
  return { k, aim: k < via.length ? via[k] : aimAt(to, pos, jump, movers) };
}

// One attempt. opts: sprint, press (frame Space goes down; -1 never), dt, hold (frames Space stays down),
// settle (seconds after the landing), max (seconds in all), movers (course.movers), clock (when it starts).
export function tryJump(world, from, to, { sprint = false, press = 0, dt = 1 / 60, hold = 6, settle = 0.6, max = 4, start = null, brake = true, movers = null, clock = 0 } = {}) {
  const game = simGame(world, { movers, clock }), set = game.movers, p = game.localPlayer, b = p.body, inp = game.input;
  const via = to.via || [];
  const s = start || runUp(from, via.length ? via[0] : to, P.halfWidth, set);
  b.pos.x = s.x; b.pos.y = rect(from, set).top; b.pos.z = s.z;
  p.yaw = s.yaw; p.pitch = 0;
  b.onGround = true;
  const frames = Math.round(max / dt);
  let airborne = false, landedAt = -1, firstLand = null, left = -1, k = 0, elsewhere = 0;
  for (let f = 0; f < frames; f++) {
    // W: once, or twice for a sprint (down 2 frames, up 3, down for good), from frame 0
    if (sprint) { if (f === 0 || f === 5) inp.down('KeyW'); else if (f === 2) inp.up('KeyW'); }
    else if (f === 0) inp.down('KeyW');
    if (f === press) inp.down('Space');
    if (f === press + hold) inp.up('Space');
    // a curved move turns toward each via point as it passes the one before
    if (via.length && f > 0) { const st = steer(to, k, b.pos, set, false); k = st.k; p.yaw = yawTo(b.pos, st.aim); }
    // let go of W on landing, or (brake) as soon as the body is over the target in the air, like a player
    // who sees where they will come down
    if (landedAt >= 0 && f === landedAt + 1) inp.up('KeyW');
    if (brake && airborne && f > press && k >= via.length && over(to, b.pos, set)) inp.up('KeyW');
    tick(game, dt);
    const onTo = b.onGround && standsOn(to, b.pos, b.hw, set);
    if (!b.onGround) { if (!airborne && left < 0) left = f; airborne = true; elsewhere = 0; }
    else if (airborne && landedAt < 0) {
      if (onTo || !via.length) { landedAt = f; firstLand = { x: b.pos.x, y: b.pos.y, z: b.pos.z }; }
      else if (++elsewhere * dt > 0.3) break;          // came down somewhere on the way and stayed there
    }
    if (landedAt >= 0 && (f - landedAt) * dt >= settle) break;
    if (b.pos.y < Math.min(rect(from, set).top, rect(to, set).top) - 3) break;      // well below both: a fall
  }
  const pos = { x: b.pos.x, y: b.pos.y, z: b.pos.z };
  return {
    landed: landedAt >= 0, firstLand, pos, onGround: b.onGround,
    ok: landedAt >= 0 && standsOn(to, firstLand, P.halfWidth, set) && standsOn(to, pos, P.halfWidth, set) && b.onGround,
    leftAt: left, sprinting: p.sprinting,
  };
}

// Every press frame from the start of the run-up until the player would have walked off `from`: which of
// them land on `to` and stay. -> { frames: [ok press frames], first, last, seconds (the widest run of
// consecutive ok frames, in seconds), tried }
export function jumpWindow(world, from, to, { sprint = false, dt = 1 / 60, start = null, brake = true, movers = null, clock = 0 } = {}) {
  const walkOff = tryJump(world, from, to, { sprint, press: -1, dt, max: 3, start, brake, movers, clock });
  const lastFrame = walkOff.leftAt >= 0 ? walkOff.leftAt : Math.round(3 / dt);
  const ok = [];
  for (let f = 0; f <= lastFrame; f++) if (tryJump(world, from, to, { sprint, press: f, dt, start, brake, movers, clock }).ok) ok.push(f);
  let best = 0, run = 0;
  for (let i = 0; i < ok.length; i++) { run = i && ok[i] === ok[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }
  return { frames: ok, first: ok[0] ?? -1, last: ok[ok.length - 1] ?? -1, seconds: best * dt, tried: lastFrame + 1, walksOn: walkOff.ok };
}

// A walk: from the middle of `from`, W held toward the middle of `to` until the body stands over it, then
// let go. For steps, step-ups and the corner-to-corner cells of a diagonal beam.
export function tryWalk(world, from, to, { dt = 1 / 60, max = 4, crouch = false, movers = null, clock = 0 } = {}) {
  const game = simGame(world, { movers, clock }), set = game.movers, p = game.localPlayer, b = p.body, inp = game.input;
  const a = centre(from, set), t = centre(to, set);
  b.pos.x = a.x; b.pos.y = rect(from, set).top; b.pos.z = a.z; b.onGround = true;
  p.yaw = Math.atan2(-(t.x - a.x), -(t.z - a.z));
  inp.down('KeyW');
  if (crouch) inp.down('ShiftLeft');
  let done = -1;
  for (let f = 0; f < Math.round(max / dt); f++) {
    tick(game, dt);
    const c = centre(to, set);
    if (done < 0 && standsOn(to, b.pos, b.hw, set) && Math.abs(b.pos.x - c.x) < 0.45 && Math.abs(b.pos.z - c.z) < 0.45) { done = f; inp.up('KeyW'); }
    if (done >= 0 && (f - done) * dt > 0.5) break;
    if (b.pos.y < Math.min(rect(from, set).top, rect(to, set).top) - 3) break;
  }
  return { ok: done >= 0 && standsOn(to, b.pos, b.hw, set) && b.onGround, pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z } };
}

// Up the water tower: start on the tube's floor at the side away from `to`, hold W toward `to` and Space,
// and see whether you climb out onto it. -> { ok, seconds }
export function trySwim(world, tube, to, { dt = 1 / 60, max = 12, movers = null } = {}) {
  const game = simGame(world, { movers }), set = game.movers, p = game.localPlayer, b = p.body, inp = game.input;
  const t = centre(to, set), c = centre(tube, set);
  const dx = Math.sign(t.x - c.x), dz = Math.sign(t.z - c.z);
  b.pos.x = c.x - dx * 0.6; b.pos.y = tube.top; b.pos.z = c.z - dz * 0.6; b.onGround = true;
  p.yaw = Math.atan2(-(t.x - b.pos.x), -(t.z - b.pos.z));
  inp.down('KeyW'); inp.down('Space');
  for (let f = 0; f < Math.round(max / dt); f++) {
    tick(game, dt);
    if (b.onGround && standsOn(to, b.pos, b.hw, set)) return { ok: true, seconds: f * dt };
  }
  return { ok: false, seconds: max, pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z } };
}

// Where a player aims on stone s from pos: the middle of the nearest cell (a walk onto a long beam goes to
// its near end), or for a jump that cell and one more toward the stone's middle. A post's top or a moving
// part's: its middle.
export function aimAt(s, pos, jump, movers = null) {
  if (s.box || s.mover != null) return centre(s, movers);
  const cx = Math.min(s.x1, Math.max(s.x0, Math.floor(pos.x))), cz = Math.min(s.z1, Math.max(s.z0, Math.floor(pos.z)));
  const m = centre(s);
  let x = cx + 0.5, z = cz + 0.5;
  if (jump) { x += Math.max(-1, Math.min(1, m.x - x)); z += Math.max(-1, Math.min(1, m.z - z)); }
  return { x, z };
}

// Is a mover's own time u inside [from, to) (a window that may wrap past the end of its period)?
export function inWindow(u, w, period) {
  const a = ((w.from % period) + period) % period, b = ((w.to % period) + period) % period;
  return a <= b ? u >= a && u < b : u >= a || u < b;
}
export const windowWidth = (w, period) => { const d = w.to - w.from; return d >= 0 ? d : d + period; };

// A practised climb: one body through the whole path without stopping, the way someone who knows the course
// plays it. Each frame it faces the middle of the next stone (or its next via point) and holds W (tapped twice
// first for a sprint jump); it jumps on the last frame before it would step off the stone it is on, lets go
// of W once it is over a small target, and swims the tower holding W and Space. On a stone with a `wait` it
// stands still until the mover's time comes round. -> { ok, seconds, failedAt, waited }
// opts: dt, limit (seconds), movers (course.movers), clock (the movers' clock at the start), from / to (the
// part of the path to climb: start standing on stone `from`, done on stone `to`).
export function climb(world, path, { dt = 1 / 60, limit = 400, movers = null, clock = 0, from = 0, to = path.length - 1 } = {}) {
  const game = simGame(world, { movers, clock }), set = game.movers, p = game.localPlayer, b = p.body, inp = game.input;
  const a0 = centre(path[from], set);
  b.pos.x = a0.x; b.pos.y = rect(path[from], set).top; b.pos.z = a0.z; b.onGround = true;
  let i = from + 1, f = 0, phase = 'go', since = 0, k = 0, waited = 0;
  const frames = Math.round(limit / dt);
  const ready = s => {
    if (!s.wait) return true;
    const m = set.get(s.wait.mover);
    return !m || inWindow(localTime(m, set.clock), s.wait, m.period);
  };
  for (; f < frames && i <= to; f++) {
    const from = path[i - 1], dest = path[i];
    // a wait: nothing pressed until the moment comes (riding along if it is a moving part)
    if (phase === 'go' && since === 0 && !ready(from)) {
      inp.up('KeyW'); inp.up('Space');
      tick(game, dt);
      waited += dt;
      if (b.pos.y < rect(from, set).top - 3) return { ok: false, seconds: f * dt, failedAt: i, waited };
      continue;
    }
    const st = steer(dest, k, b.pos, set, dest.move !== 'walk');
    k = st.k;
    const t = st.aim;
    p.yaw = Math.atan2(-(t.x - b.pos.x), -(t.z - b.pos.z));
    since++;
    if (phase === 'go') {
      inp.up('Space');
      if (dest.move === 'swim') { inp.down('KeyW'); inp.down('Space'); }
      else if (dest.move === 'sprint' && !p.sprinting) {
        // W down, up, down: two frames each, inside the tap window
        if (since % 6 < 2) inp.down('KeyW'); else if (since % 6 < 4) inp.up('KeyW'); else inp.down('KeyW');
      } else inp.down('KeyW');
      // about to leave the stone: jump now (not for walks and the swim)
      if ((dest.move === 'jump' || dest.move === 'sprint') && b.onGround && (dest.move !== 'sprint' || p.sprinting)) {
        const nx = b.pos.x + b.vel.x * dt * 2, nz = b.pos.z + b.vel.z * dt * 2;
        if (!standsOn(from, { x: nx, y: b.pos.y, z: nz }, P.halfWidth, set) || standsOn(dest, { x: nx, y: rect(dest, set).top, z: nz }, P.halfWidth, set)) { inp.down('Space'); phase = 'air'; since = 0; }
      }
    } else if (since > 6) inp.up('Space');
    const r = rect(dest, set), small = Math.min(r.x1 - r.x0, r.z1 - r.z0) < 3;
    if (phase === 'air' && small && k >= (dest.via || []).length && over(dest, b.pos, set)) inp.up('KeyW');
    tick(game, dt);
    const here = standsOn(dest, b.pos, b.hw, set) && b.onGround;
    if (here && (phase === 'air' ? since > 2 : true)) { i++; phase = 'go'; since = 0; k = 0; inp.up('Space'); }
    if (b.pos.y < Math.min(rect(from, set).top, rect(dest, set).top) - 3 || (since > 4 / dt)) return { ok: false, seconds: f * dt, failedAt: i, waited };
  }
  return { ok: i > to, seconds: f * dt, failedAt: i <= to ? i : -1, waited };
}

// One timed move: the bot standing on stone i (at its middle) when the clock reads `clock`, onto stone i + 1.
export function segment(world, path, i, { dt = 1 / 60, movers = null, clock = 0, limit = 30 } = {}) {
  const { wait, ...s } = path[i];
  const p = path.slice();
  p[i] = s;                                             // start the move at once: the clock is the test's to choose
  return climb(world, p, { dt, movers, clock, from: i, to: i + 1, limit });
}
