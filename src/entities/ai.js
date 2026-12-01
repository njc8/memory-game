// Creature decisions. Pure JS: reads the world and a list of players, writes plain fields on the entity
// (moveX/moveZ/moveSpeed, faceYaw, lookAt, state) and returns actions for the manager to carry out
// ({attack: playerId, dir?}, {shoot: playerId} or {leap: velocity}). No pathfinding: steer toward a goal,
// try a few detour angles when the ground ahead is a wall, a drop of more than 3 or water deeper than 1.
// ({burst: true} is a blot going off.) Two numbers here are for the eye (view.js draws them): e.leap, 0..1
// while a spider crouches and 1 from the jump until it lands, and e.swell, 0..1 as a blot swells.
import { BLOCKS, WATER } from '../world/blocks.js';

const TAU = Math.PI * 2;
export const wrapAngle = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
// Yaw that faces the direction (dx, dz); forward is (-sin yaw, -cos yaw) like the player.
export const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
export const turnToward = (cur, goal, maxStep) => {
  const d = wrapAngle(goal - cur);
  return wrapAngle(cur + Math.max(-maxStep, Math.min(maxStep, d)));
};

const solidAt = (w, x, y, z) => BLOCKS[w.get(x, y, z)].solid;

// What lies one stride ahead of a body standing at (x, y, z) heading (dx, dz) (unit vector):
// 'ok', 'wall' (two blocks or more), 'drop' (more than 3 down) or 'water' (deeper than 1).
// Already swimming: water ahead is fine (so it can paddle back to the shore).
export function probeGround(world, x, y, z, dx, dz, reach, swimming = false) {
  const ax = Math.floor(x + dx * reach), az = Math.floor(z + dz * reach);
  const fy = Math.floor(y + 0.01);
  if (solidAt(world, ax, fy, az)) return solidAt(world, ax, fy + 1, az) || solidAt(world, ax, fy + 2, az) ? 'wall' : 'ok';
  let water = 0;
  for (let yy = fy; yy >= fy - 5; yy--) {
    const id = world.get(ax, yy, az);
    if (BLOCKS[id].solid) {
      if (water > 1 && !swimming) return 'water';
      return fy - (yy + 1) > 3 && water === 0 ? 'drop' : 'ok';
    }
    if (id === WATER) water++;
  }
  if (water > 1) return swimming ? 'ok' : 'water';
  return 'drop';
}

const DETOURS = [0, 0.7, -0.7, 1.4, -1.4];

// Ask to move along (dx, dz) at speed; tries detour angles if the way ahead is not 'ok'.
// Returns true when some direction worked. Sets e.moveX, e.moveZ, e.moveSpeed.
export function steer(e, world, dx, dz, speed, detours = true) {
  const l = Math.hypot(dx, dz);
  e.moveSpeed = 0;
  if (l < 1e-6 || speed <= 0) return true;
  dx /= l; dz /= l;
  const p = e.body.pos, reach = e.body.hw + 0.45, n = detours ? DETOURS.length : 1;
  for (let i = 0; i < n; i++) {
    const a = DETOURS[i], c = Math.cos(a), s = Math.sin(a);
    const rx = dx * c - dz * s, rz = dx * s + dz * c;
    if (probeGround(world, p.x, p.y, p.z, rx, rz, reach, e.body.inWater) === 'ok') {
      e.moveX = rx; e.moveZ = rz; e.moveSpeed = speed;
      return true;
    }
  }
  return false;
}

export function nearestPlayer(e, players, range) {
  const p = e.body.pos;
  let best = null, bd = range;
  for (const pl of players) {
    if (pl.dead) continue;
    const d = Math.hypot(pl.x - p.x, pl.y - p.y, pl.z - p.z);
    if (d <= bd) { bd = d; best = pl; }
  }
  return best ? { p: best, d: bd } : null;
}

export function setState(e, state, seconds) { e.state = state; e.stateT = seconds; }
const between = (rand, a, b) => a + (b - a) * rand();

function pickWanderGoal(e, rand, min = 3, max = 9) {
  const a = rand() * TAU, r = between(rand, min, max);
  e.goal = { x: e.body.pos.x - Math.sin(a) * r, z: e.body.pos.z - Math.cos(a) * r };
}

// Idle / wander / graze cycle shared by animals and by monsters with no one to chase.
function amble(e, T, ctx, idleKind) {
  const { world, rand, dt } = ctx, p = e.body.pos;
  e.stateT -= dt;
  e.faceYaw = null;
  switch (e.state) {
    case 'wander': {
      const dx = e.goal.x - p.x, dz = e.goal.z - p.z;
      if (Math.hypot(dx, dz) < 0.6 || e.stateT <= 0 || !steer(e, world, dx, dz, T.speed, false)) {
        e.moveSpeed = 0; setState(e, 'idle', between(rand, 1.5, 5));
      }
      break;
    }
    case 'graze':
      e.moveSpeed = 0;
      if (e.stateT <= 0) setState(e, 'idle', between(rand, 1, 3));
      break;
    default: {
      e.moveSpeed = 0;
      if (e.state !== 'idle') setState(e, 'idle', between(rand, 0.5, 2));
      if (e.stateT <= 0) {
        const r = rand();
        if (r < 0.55) { pickWanderGoal(e, rand); setState(e, 'wander', 10); }
        else if (r < 0.85 && idleKind) setState(e, 'graze', between(rand, 2.5, 5.5));
        else setState(e, 'idle', between(rand, 2, 5));
      }
    }
  }
}

// Startle an animal away from a point (a hit, a shearing).
export function startFlee(e, fromX, fromZ, seconds) {
  e.fleeFrom = { x: fromX, z: fromZ };
  e.fleeTurn = 0;
  setState(e, 'flee', seconds);
}

function thinkAnimal(e, T, ctx) {
  const p = e.body.pos;
  if (e.state === 'flee') {
    e.stateT -= ctx.dt;
    e.faceYaw = null;
    e.lookAt = null;
    if (e.stateT <= 0) { e.moveSpeed = 0; setState(e, 'idle', between(ctx.rand, 1, 3)); return null; }
    let dx = p.x - e.fleeFrom.x, dz = p.z - e.fleeFrom.z;
    if (Math.hypot(dx, dz) < 1e-3) { dx = -Math.sin(e.yaw); dz = -Math.cos(e.yaw); }
    const wig = Math.sin(e.stateT * 2.3) * 0.45 + (e.fleeTurn || 0);
    const c = Math.cos(wig), s = Math.sin(wig);
    if (!steer(e, ctx.world, dx * c - dz * s, dx * s + dz * c, T.flee)) e.fleeTurn = (e.fleeTurn || 0) + 1.6;
    return null;
  }
  amble(e, T, ctx, T.idle);
  const near = nearestPlayer(e, ctx.players, 6);
  e.lookAt = near && e.state !== 'graze' ? near.p : null;
  return null;
}

function thinkZombie(e, T, ctx) {
  const p = e.body.pos;
  e.cool = Math.max(0, (e.cool || 0) - ctx.dt);
  const near = nearestPlayer(e, ctx.players, T.sense);
  if (!near) {
    if (e.state === 'chase') setState(e, 'idle', 1);
    e.target = null; e.lookAt = null;
    amble(e, T, ctx, null);
    return null;
  }
  const t = near.p, dx = t.x - p.x, dz = t.z - p.z, dh = Math.hypot(dx, dz);
  e.state = 'chase'; e.target = t.id; e.lookAt = t;
  e.faceYaw = yawTo(dx, dz);
  if (dh > 0.85) steer(e, ctx.world, dx, dz, T.chase);
  else e.moveSpeed = 0;
  if (dh <= T.reach && Math.abs(t.y - p.y) < 1.6 && e.cool <= 0) {
    e.cool = T.hitEvery;
    e.lunge = 1;
    return { attack: t.id };
  }
  return null;
}

// Sidestep round a target that lies along (dx, dz), swapping sides every few seconds or when the way is shut.
function circle(e, ctx, dx, dz, speed) {
  e.strafeT = (e.strafeT || 0) - ctx.dt;
  if (e.strafeT <= 0 || !e.strafe) { e.strafe = ctx.rand() < 0.5 ? -1 : 1; e.strafeT = between(ctx.rand, 2, 4); }
  if (!steer(e, ctx.world, -dz * e.strafe, dx * e.strafe, speed, false)) { e.strafe = -e.strafe; e.moveSpeed = 0; }
}

function thinkSkeleton(e, T, ctx) {
  const p = e.body.pos, { rand, dt } = ctx;
  e.cool = (e.cool == null ? 1.2 : e.cool) - dt;
  const near = nearestPlayer(e, ctx.players, T.sense);
  if (!near) {
    if (e.state === 'aim') setState(e, 'idle', 1);
    e.target = null; e.lookAt = null; e.aim = 0;
    e.cool = Math.max(e.cool, 0.8);
    amble(e, T, ctx, null);
    return null;
  }
  const t = near.p, dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
  e.state = 'aim'; e.target = t.id; e.lookAt = t;
  e.faceYaw = yawTo(dx, dz);
  const [lo, hi] = T.keep;
  if (d < lo) steer(e, ctx.world, -dx, -dz, T.chase);
  else if (d > hi) steer(e, ctx.world, dx, dz, T.chase);
  else circle(e, ctx, dx, dz, 0.9);
  e.aim = e.cool < 0.7 ? 1 : 0;
  if (e.cool <= 0) {
    if (ctx.los(e, t)) { e.cool = T.shootEvery * between(rand, 0.9, 1.1); return { shoot: t.id }; }
    e.cool = 0.25;
  }
  return null;
}

// ---------------------------------------------------------------- the spider
const LEAP_CLIMB = 2.5;      // it will not leap at someone more than this far above or below it
const LEAP_SINK = 4;         // e.leap falls back at this rate once it has landed (a quarter of a second)

// The velocity that carries a body from `from` to `to` (feet positions) in one arc under gravity g, flown
// at about T.leapSpeed along the ground: never shorter than 0.3 s, so a short hop still has an arc, and a
// little longer uphill, so it comes down onto a ledge and not into its side. dt is the frame step of the
// physics that will fly it (it takes gravity off before it moves, which costs half a step of height).
export function leapVelocity(from, to, T, g, dt = 0) {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
  const t = Math.max(0.3, Math.hypot(dx, dz) / T.leapSpeed) + 0.1 * Math.max(0, dy);
  return { x: dx / t, y: dy / t + 0.5 * g * (t + dt), z: dz / t, t };
}

// Down from a leap: a hit if someone is within reach of where it landed, then a breath before the next one.
function landSpider(e, T, ctx) {
  const p = e.body.pos;
  e.state = 'chase'; e.moveSpeed = 0; e.leapCool = T.leapEvery;
  const near = nearestPlayer(e, ctx.players, T.reach + 2);
  if (!near || Math.hypot(near.p.x - p.x, near.p.z - p.z) > T.reach || Math.abs(near.p.y - p.y) >= 1.6) return null;
  return { attack: near.p.id, dir: { x: e.moveX, z: e.moveZ } };
}

function thinkSpider(e, T, ctx) {
  const p = e.body.pos, { dt } = ctx;
  e.leapCool = Math.max(0, (e.leapCool || 0) - dt);
  if (e.state === 'leap') {
    // in the air it only flies: the manager keeps the launch velocity (moveX, moveZ, moveSpeed) until it lands
    e.leapT += dt;
    e.leap = 1;
    return ((e.body.onGround || e.body.inWater) && e.leapT > 0.1) || e.leapT > 2.5 ? landSpider(e, T, ctx) : null;
  }
  const near = nearestPlayer(e, ctx.players, T.sense);
  if (!near) {
    if (e.state === 'chase' || e.state === 'crouch') setState(e, 'idle', 1);
    e.leap = Math.max(0, (e.leap || 0) - dt * LEAP_SINK);
    e.target = null; e.lookAt = null;
    amble(e, T, ctx, null);
    return null;
  }
  const t = near.p, dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz), dy = t.y - p.y;
  const [lo, hi] = T.leapFrom;
  e.target = t.id; e.lookAt = t;
  e.faceYaw = yawTo(dx, dz);
  if (e.state === 'crouch') {
    e.moveSpeed = 0;
    e.stateT -= dt;
    e.leap = Math.max(0, Math.min(1, 1 - e.stateT / T.crouch));
    if (e.stateT > 0) return null;
    // it springs at where you are standing now, if you are still there to spring at
    if (d <= hi + 2 && Math.abs(dy) <= LEAP_CLIMB && ctx.los(e, t)) {
      const v = leapVelocity(p, t, T, ctx.gravity ?? 26, dt), vh = Math.hypot(v.x, v.z);
      e.state = 'leap'; e.leapT = 0; e.leap = 1;
      e.moveX = vh > 1e-6 ? v.x / vh : 0; e.moveZ = vh > 1e-6 ? v.z / vh : 0; e.moveSpeed = vh;
      return { leap: v };
    }
  }
  e.state = 'chase';
  e.leap = Math.max(0, (e.leap || 0) - dt * LEAP_SINK);
  const ranged = d >= lo && d <= hi && Math.abs(dy) <= LEAP_CLIMB;
  if (ranged && e.leapCool <= 0 && e.body.onGround && ctx.los(e, t)) {
    setState(e, 'crouch', T.crouch);
    e.moveSpeed = 0;
    return null;
  }
  if (d < lo) { if (!steer(e, ctx.world, -dx, -dz, T.chase)) e.moveSpeed = 0; }     // too close to leap: make room
  else if (ranged && e.leapCool > 0) circle(e, ctx, dx, dz, T.chase * 0.6);        // getting its breath back
  else steer(e, ctx.world, dx, dz, T.chase);
  return null;
}

// ---------------------------------------------------------------- the blot
function thinkBlot(e, T, ctx) {
  const p = e.body.pos, { dt } = ctx;
  const near = nearestPlayer(e, ctx.players, T.sense);
  if (!near) {
    if (e.state === 'chase' || e.state === 'swell') setState(e, 'idle', 1);
    e.swell = Math.max(0, (e.swell || 0) - dt / T.sinkFor);
    e.target = null; e.lookAt = null;
    amble(e, T, ctx, null);
    return null;
  }
  const t = near.p, dx = t.x - p.x, dz = t.z - p.z;
  e.target = t.id; e.lookAt = t;
  e.faceYaw = yawTo(dx, dz);
  // It starts to swell within T.fuse and then stays rooted, still swelling, until you are more than T.calm
  // away. Either way it needs a clear line to you: behind a wall it cannot start, and one that loses sight of
  // you sinks back and comes looking (a house with its walls whole is a refuge).
  if (near.d <= (e.state === 'swell' ? T.calm : T.fuse) && ctx.los(e, t)) {
    e.state = 'swell';
    e.moveSpeed = 0;
    e.swell = Math.min(1, (e.swell || 0) + dt / T.swellFor);
    return e.swell >= 1 ? { burst: true } : null;
  }
  e.state = 'chase';
  e.swell = Math.max(0, (e.swell || 0) - dt / T.sinkFor);
  steer(e, ctx.world, dx, dz, T.chase);
  return null;
}

// A hit landed on a creature: a swelling blot loses its swell and has to start again.
export function flinch(e) {
  if (e.type !== 'blot') return;
  e.swell = 0;
  if (e.state === 'swell') e.state = 'chase';
}

// Who a burst at `at` {x, y, z} reaches -> [{id, amount, dir: {x, z}}]. The blow is T.burst at the centre and
// falls in a straight line to nothing at T.burstRadius, in whole points (health is counted in whole points
// everywhere, and the hearts draw them). Distance is to the nearest point of a body's upright middle line, so
// someone standing beside it is as close as their feet are. dir points away from the burst and is longer
// than 1 (up to T.burstPush at the centre): the authority's shove grows with its length. `ahead` {x, z} is
// the way to throw someone who is standing right on it. `clear(player)` says whether the burst has a clear
// line to that player; someone it has none to is not reached at all, however close (the manager looks along
// the blocks; with no `clear` nothing is in the way).
export function burstHits(T, at, players, ahead = { x: 0, z: 0 }, clear = null) {
  const out = [];
  for (const pl of players) {
    if (pl.dead) continue;
    const dx = pl.x - at.x, dz = pl.z - at.z, dh = Math.hypot(dx, dz);
    const ny = Math.max(pl.y, Math.min(pl.y + (pl.h || 1.8), at.y));
    const f = 1 - Math.hypot(dh, ny - at.y) / T.burstRadius, amount = Math.round(T.burst * f);
    if (!(amount > 0) || (clear && !clear(pl))) continue;
    const k = 1 + (T.burstPush - 1) * f, away = dh > 1e-3 ? { x: dx / dh, z: dz / dh } : ahead;
    out.push({ id: pl.id, amount, dir: { x: away.x * k, z: away.z * k } });
  }
  return out;
}

// One decision step. ctx: { world, players: [{id, x, y, z, eyeY, dead}], rand, dt, los(e, player), gravity }.
export function think(e, T, ctx) {
  if (T.kind === 'animal') return thinkAnimal(e, T, ctx);
  if (e.type === 'zombie') return thinkZombie(e, T, ctx);
  if (e.type === 'skeleton') return thinkSkeleton(e, T, ctx);
  if (e.type === 'spider') return thinkSpider(e, T, ctx);
  if (e.type === 'blot') return thinkBlot(e, T, ctx);
  e.moveSpeed = 0;
  return null;
}

// Velocity for a ballistic shot from `from` to `to` with horizontal speed vh under gravity g,
// with an aim error in radians (yaw and pitch jitter). Returns {x, y, z}.
export function aimArrow(from, to, vh, g, err = 0, rand = Math.random) {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
  const d = Math.max(0.5, Math.hypot(dx, dz)), t = d / vh;
  const yaw = Math.atan2(dz, dx) + (rand() - 0.5) * 2 * err;
  const vy = dy / t + 0.5 * g * t + (rand() - 0.5) * 2 * err * vh;
  return { x: Math.cos(yaw) * vh, y: vy, z: Math.sin(yaw) * vh };
}

// Ray (origin o, unit dir d) against an axis-aligned box; distance to entry or -1.
export function rayBox(o, d, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
  let t0 = 0, t1 = maxDist;
  const lo = [minX, minY, minZ], hi = [maxX, maxY, maxZ], O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(D[a]) < 1e-9) { if (O[a] < lo[a] || O[a] > hi[a]) return -1; continue; }
    let ta = (lo[a] - O[a]) / D[a], tb = (hi[a] - O[a]) / D[a];
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return -1;
  }
  return t0;
}
