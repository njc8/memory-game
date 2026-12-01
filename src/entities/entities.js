// Lane E entry point: animals, night monsters, arrows and remote-player models.
// createEntities(game) -> { update(dt), list, raycast, damage, occupies, spawn, remove, get, stats,
//   interact, setName, horde, snapshot, applySnapshot, upsertPlayer, removePlayer }
// A second argument is for tests only: {view} stands in for view.js (which needs WebGL), so the whole manager
// runs in node (tests/entities-ai.test.js), and {rand} replaces Math.random.
//
// Phase 2 (lane V2):
//   - naming: interact(entityId, playerId) opens the name editor on a sheep (it stands still and looks at
//     you meanwhile); setName(id, name, by) keeps e.name and emits entity:named {id, type, name, by}.
//     Named creatures never despawn.
//   - puppets (e.puppet): moved by someone else, drawn interpolated (puppet.js), no AI, no physics, no
//     despawn. A client's applySnapshot(list) mirrors the host's creatures as puppets and turns its own
//     spawner off; upsertPlayer / removePlayer keep one model per remote player, entity id 'player:<id>'
//     everywhere (sync.js), so damage('player:<id>') hurts that player even where no model exists (the host).
//
// Phase 4 (lane E2): the spider and the blot (ai.js decides, this file carries it out). A blot's burst emits
// entity:burst {x, y, z} on the bus, on the host and, from the snapshot, on every client: the net does not
// need to replay it. horde(opts) is the story's fight (spawner.js).
//
// Entities are plain data (multiplayer will send {id, type, x, y, z, yaw, health, state} snapshots):
//   { id: 'e17', type, body (makeBody), yaw, health, maxHealth, state, stateT, target, mesh: null,
//     hurtTime, ...type fields (wool, shorn for sheep; name, scarf, playerId for players; vel, life for
//     arrows; leap for spiders; swell for blots), look (presentation numbers owned by view.js) }
// Every type draws through one instanced mesh in view.js, so entity.mesh stays null.
// Players are hurt only through game.authority.damagePlayer; items are remembered only through
// game.memories.collect(player, keys, {source: 'mob'}).
import { makeBody, moveBody } from '../player/physics.js';
import { raycastVoxels } from '../world/raycast.js';
import { BLOCKS, WATER } from '../world/blocks.js';
import { TYPES, SHEEP_COLOURS, WOOL_HEX, SHEAR_SECONDS } from './types.js';
import { think, startFlee, flinch, burstHits, yawTo, turnToward, rayBox, aimArrow } from './ai.js';
import { createSpawner } from './spawner.js';
import { createView } from './view.js';
import { palette } from '../render/shared.js';
import { sampleTrack, cleanName } from './puppet.js';
import { snapshotOf, applyEntities, upsertPlayerIn, removePlayerIn, playerIdOf } from './sync.js';

const FREEZE_DISTANCE = 64;
const NIGHT_GRADE = [0.42, 0.46, 0.66];         // multiplies the light tint at full night (the renderer also lifts exposure at night)
const NIGHT_GRADE_MONSTER = [0.86, 0.88, 1.0];
const CALL_RANGE = 32;
const solid = id => BLOCKS[id].solid;

export function createEntities(game, opts = {}) {
  const { world, bus, config } = game;
  const list = [], byId = new Map();
  const rand = opts.rand || Math.random;
  const between = (a, b) => a + (b - a) * rand();
  const now = () => game.clock();
  const netNow = () => performance.now() / 1000;    // the puppet clock: snapshots arrive between frames
  let nextId = 1;
  // a client mirrors the host's creatures and never spawns its own
  let mirror = !!(game.net && game.net.role === 'client');

  const view = opts.view || createView(game);
  const sound = (name, x, y, z, extra) => { try { game.audio.play(name, { x, y, z, ...extra }); } catch (e) { /* audio is optional */ } };

  // ---------------------------------------------------------------- lifecycle
  // opts: yaw, wool (sheep), name, scarf, playerId (players), vel, shooter (arrows), id and puppet (sync.js)
  function spawn(type, x, y, z, opts = {}) {
    const T = TYPES[type];
    if (!T) return null;
    const id = opts.id != null ? String(opts.id) : 'e' + nextId++;
    if (byId.has(id)) return null;
    const body = makeBody({ halfWidth: T.hw, height: T.h, stepUp: T.kind !== 'projectile' });
    body.pos.x = x; body.pos.y = y; body.pos.z = z;
    const e = {
      id, type, body,
      yaw: opts.yaw ?? (rand() * 2 - 1) * Math.PI, pitch: 0,
      health: T.hp, maxHealth: T.hp,
      state: 'idle', stateT: rand() * 2, target: null, mesh: null,
      hurtTime: -9, moveX: 0, moveZ: 0, moveSpeed: 0, vx: 0, vz: 0, kx: 0, kz: 0,
      faceYaw: null, lookAt: null, jumpCool: 0, callIn: T.callEvery ? between(T.callEvery[0], T.callEvery[1]) : 0,
      dissolve: 0, dying: false, dieT: 0, gone: false, frozen: false,
      name: type === 'player' ? null : cleanName(opts.name) || null, puppet: !!opts.puppet, hidden: false,
    };
    if (type === 'sheep') {
      e.wool = opts.wool || (rand() < 1 / 6 ? SHEEP_COLOURS[Math.floor(rand() * SHEEP_COLOURS.length)] : 'wool_white');
      e.shorn = 0;
    }
    if (type === 'spider') e.leap = 0;        // 0..1 for the eye: crouching, then 1 from the jump until it lands (ai.js)
    if (type === 'blot') e.swell = 0;         // 0..1 for the eye: swelling, and at 1 it bursts (ai.js)
    if (type === 'player') {
      e.name = opts.name || 'a friend';
      e.scarf = opts.scarf || '#c4574a';
      e.playerId = opts.playerId || null;
    }
    if (type === 'arrow') {
      e.vel = { x: 0, y: 0, z: 0, ...(opts.vel || {}) };
      e.life = 0;
      e.shooter = opts.shooter || null;
      e.yaw = yawTo(e.vel.x, e.vel.z);
    }
    view.attach(e);
    e.look.ground = groundBelow(e);
    lightTint(e, e.look.light, 1);
    list.push(e);
    byId.set(e.id, e);
    bus.emit('entity:spawned', { id: e.id, type });
    return e;
  }

  function remove(id) {
    const e = byId.get(id);
    if (!e) return false;
    if (naming && naming.id === id) naming = null;
    byId.delete(id);
    const i = list.indexOf(e);
    if (i >= 0) list.splice(i, 1);
    bus.emit('entity:removed', { id, type: e.type });
    return true;
  }

  // ---------------------------------------------------------------- queries
  const targetable = e => !e.gone && !e.dying && !e.hidden && e.type !== 'arrow' && e.state !== 'dissolve';

  function raycast(origin, dir, maxDist) {
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const d = { x: dir.x / l, y: dir.y / l, z: dir.z / l };
    let best = null, bd = maxDist;
    for (const e of list) {
      if (!targetable(e)) continue;
      const b = e.body, p = b.pos;
      const t = rayBox(origin, d, p.x - b.hw, p.y, p.z - b.hw, p.x + b.hw, p.y + b.h, p.z + b.hw, bd);
      if (t >= 0 && t <= bd) { bd = t; best = e; }
    }
    return best ? { entity: best, dist: bd } : null;
  }

  function occupies(x, y, z) {
    for (const e of list) {
      if (!targetable(e)) continue;
      const b = e.body, p = b.pos;
      if (x + 1 > p.x - b.hw && x < p.x + b.hw && z + 1 > p.z - b.hw && z < p.z + b.hw && y + 1 > p.y && y < p.y + b.h) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- combat
  function hitDir(e, dir, attacker) {
    let x = dir && dir.x, z = dir && dir.z;
    if (!(Math.abs(x) + Math.abs(z) > 1e-6) && attacker) { x = e.body.pos.x - attacker.body.pos.x; z = e.body.pos.z - attacker.body.pos.z; }
    const l = Math.hypot(x || 0, z || 0);
    return l > 1e-6 ? { x: x / l, z: z / l } : { x: 0, z: 0 };
  }

  function knock(e, d, scale = 1) {
    const k = config.combat.knockback * scale;
    e.kx = d.x * k; e.kz = d.z * k;
    if (e.body.onGround || e.body.inWater) e.body.vel.y = 4.8 * Math.max(0.6, scale);
  }

  function shear(e, attacker, d) {
    e.shorn = SHEAR_SECONDS;
    const keys = e.wool === 'wool_white' ? ['wool_white'] : [e.wool, 'wool_white'];
    game.memories.collect(attacker, keys, { source: 'mob' });
    knock(e, d, 0.45);
    startFlee(e, attacker.body.pos.x, attacker.body.pos.z, 1.6);
    const p = e.body.pos;
    view.particles.tufts(p.x, p.y + 0.85, p.z, WOOL_HEX[e.wool] || '#f2eee6', 14);
    sound('mob:sheep', p.x, p.y + 1, p.z);
    bus.emit('entity:sheared', { id: e.id, type: e.type, by: attacker.id, keys, x: p.x, y: p.y, z: p.z });
  }

  // The torn-paper puff and the sound of a creature going (a death here, or one the host reported). A blot
  // that went off leaves no paper: the burst is its death, and view.js has already thrown its ink.
  function deathPuff(e) {
    const T = TYPES[e.type], p = e.body.pos, c = p.y + e.body.h * 0.5;
    sound('mob:die', p.x, c, p.z);
    if (e.burst) return;
    const colours = (T.scraps || ['#efe3cf']).concat(['#f5ebdb']);
    if (e.type === 'sheep' && !(e.shorn > 0)) colours.unshift(WOOL_HEX[e.wool]);
    view.particles.puff(p.x, c, p.z, colours, 24, e.body.hw * 2);
  }

  function die(e, by) {
    const T = TYPES[e.type], p = e.body.pos;
    e.dying = true; e.dieT = 0; e.health = 0; e.moveSpeed = 0;
    bus.emit('entity:died', { id: e.id, type: e.type, by, x: p.x, y: p.y, z: p.z });
    deathPuff(e);
    const attacker = by != null ? game.players.get(by) : null;
    if (T.loot && attacker) game.memories.collect(attacker, T.loot, { source: 'mob' });
  }

  const playerById = pid => game.players.get(pid) || [...game.players.values()].find(p => String(p.id) === String(pid)) || null;

  // PvP against a player nobody here has a model of (a client hitting the host): 'player:<id>' still works.
  function damageUnmodelled(id, amount, by, dir) {
    const pid = playerIdOf(id), target = pid != null ? playerById(pid) : null;
    if (!target || !(amount > 0) || (by != null && String(by) === String(target.id))) return false;
    const attacker = by != null ? playerById(by) : null;
    let x = dir && dir.x, z = dir && dir.z;
    if (!(Math.abs(x) + Math.abs(z) > 1e-6) && attacker) { x = target.body.pos.x - attacker.body.pos.x; z = target.body.pos.z - attacker.body.pos.z; }
    const l = Math.hypot(x || 0, z || 0);
    const p = target.body.pos;
    sound('mob:hurt', p.x, p.y + 1.1, p.z);
    game.authority.damagePlayer(target.id, amount, { type: 'player', by, dir: l > 1e-6 ? { x: x / l, z: z / l } : { x: 0, z: 0 } });
    return true;
  }

  function damage(id, amount, { by, dir } = {}) {
    const e = byId.get(id);
    if (!e) return damageUnmodelled(id, amount, by, dir);
    if (!targetable(e)) return false;
    if (e.type === 'player' && by != null && String(by) === String(e.playerId)) return false;   // not yourself
    const attacker = by != null ? game.players.get(by) || null : null;
    const d = hitDir(e, dir, attacker);
    const p = e.body.pos;
    if (e.type === 'sheep' && e.shorn <= 0 && attacker) { shear(e, attacker, d); return true; }
    if (!(amount > 0)) return false;
    e.hurtTime = now();
    knock(e, d);
    flinch(e);
    bus.emit('entity:hurt', { id: e.id, type: e.type, by, x: p.x, y: p.y, z: p.z });
    sound('mob:hurt', p.x, p.y + e.body.h * 0.6, p.z);
    if (e.type === 'player') {
      // A remote player's model: their health lives with their Player, changed only by the authority.
      const target = e.playerId != null ? playerById(e.playerId) : null;
      if (target) game.authority.damagePlayer(target.id, amount, { type: 'player', by, dir: d });
      return true;
    }
    e.health -= amount;
    const T = TYPES[e.type];
    if (T.kind === 'animal') {
      const from = attacker ? attacker.body.pos : { x: p.x - d.x, z: p.z - d.z };
      startFlee(e, from.x, from.z, between(3.5, 5));
    }
    if (e.health <= 0) die(e, by);
    return true;
  }

  // ---------------------------------------------------------------- per-frame helpers
  function playersView() {
    const out = [];
    for (const p of game.players.values()) {
      const b = p.body;
      out.push({ id: p.id, x: b.pos.x, y: b.pos.y, z: b.pos.z, eyeY: b.pos.y + config.player.eye, dead: !!p.dead, hw: b.hw, h: b.h });
    }
    return out;
  }

  // How far along the ray from o (unit direction u) the first of the world's boxes is, within max, or
  // Infinity. The boxes are the solid things that are not blocks: the desk left standing in the meadow.
  function boxAhead(o, u, max) {
    const boxes = world.boxes;
    let best = Infinity;
    if (boxes) for (const q of boxes) {
      const t = rayBox(o, u, q.x0, q.y0, q.z0, q.x1, q.y1, q.z1, max);
      if (t >= 0 && t < best) best = t;
    }
    return best;
  }

  // Nothing solid between the point a and (x, y, z): no block, and none of the world's boxes.
  function clearLine(a, x, y, z) {
    const dx = x - a.x, dy = y - a.y, dz = z - a.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return true;
    if (raycastVoxels(world, a, { x: dx, y: dy, z: dz }, d, solid)) return false;
    return boxAhead(a, { x: dx / d, y: dy / d, z: dz / d }, d) === Infinity;
  }

  function lineOfSight(e, pl) {
    const p = e.body.pos;
    return clearLine({ x: p.x, y: p.y + e.body.h * 0.85, z: p.z }, pl.x, pl.eyeY - 0.2, pl.z);
  }

  function groundBelow(e) {
    const p = e.body.pos, x = Math.floor(p.x), z = Math.floor(p.z);
    let y = Math.floor(p.y + 0.01);
    for (let k = 0; k < 6; k++, y--) {
      const id = world.get(x, y - 1, z);
      if (id === WATER) return y - 1 + 0.86;
      if (solid(id)) return y;
    }
    return p.y - 6;
  }

  // Brightness at the entity: the renderer's light when it has one, otherwise the light grid and time.
  function lightTint(e, out, k) {
    const p = e.body.pos, y = p.y + e.body.h * 0.6;
    let L;
    const r = game.renderer;
    if (r && typeof r.lightAt === 'function' && !r.isStub) L = r.lightAt(p.x, y, p.z);
    else {
      const x = Math.floor(p.x), yy = Math.floor(y), z = Math.floor(p.z);
      const sky = game.light.getSky(x, yy, z) / 15, blk = game.light.getBlock(x, yy, z) / 15;
      L = Math.max(sky * (1 - 0.62 * game.time.nightAmount()), blk * 0.95);
    }
    L = Math.max(0, Math.min(1, L));
    // Animals sink into the indigo night with the world; the pale nightmares stay pale.
    const monster = TYPES[e.type].kind === 'monster', n = palette.night;
    const t = monster ? 0.5 + 0.5 * L : 0.16 + 0.84 * L;
    const g = monster ? NIGHT_GRADE_MONSTER : NIGHT_GRADE;
    const cool = (1 - L) * 0.18;
    out[0] += (t * (1 - cool) * (1 + (g[0] - 1) * n) - out[0]) * k;
    out[1] += (t * (1 - cool * 0.6) * (1 + (g[1] - 1) * n) - out[1]) * k;
    out[2] += (t * (1 + (g[2] - 1) * n) - out[2]) * k;
  }

  function physics(e, T, dt) {
    const b = e.body;
    const sp = e.moveSpeed || 0;
    const k = 1 - Math.exp(-dt * 10);
    e.vx += ((sp ? e.moveX * sp : 0) - e.vx) * k;
    e.vz += ((sp ? e.moveZ * sp : 0) - e.vz) * k;
    const kd = Math.exp(-dt * 7);
    e.kx *= kd; e.kz *= kd;
    b.vel.x = e.vx + e.kx; b.vel.z = e.vz + e.kz;
    const goal = e.faceYaw != null ? e.faceYaw : sp > 0.05 ? yawTo(e.moveX, e.moveZ) : e.yaw;
    e.yaw = turnToward(e.yaw, goal, (T.turn || 5) * dt);
    if (b.inWater) b.vel.y = Math.min(b.vel.y + 24 * dt, 2.2);
    e.jumpCool -= dt;
    if (b.hitWall && b.onGround && sp > 0 && e.jumpCool <= 0) { b.vel.y = 7.4; e.jumpCool = 0.7; }
    if (b.hitWall && e.state === 'wander') e.stateT = Math.min(e.stateT, 0.4);
    moveBody(world, b, dt, { gravity: config.player.gravity });
    if (T.flutter && !b.onGround && !b.inWater && b.vel.y < -2.2) b.vel.y = -2.2;
    if (b.pos.y < -8) e.gone = true;
  }

  // Soft pushes so herds do not stack and creatures make room for players.
  function separate(dt, players) {
    const n = list.length;
    for (let i = 0; i < n; i++) {
      const a = list[i];
      if (!targetable(a) || a.frozen || a.puppet) continue;
      const pa = a.body.pos;
      for (let j = i + 1; j < n; j++) {
        const c = list[j];
        if (!targetable(c) || c.frozen || c.puppet) continue;
        const pc = c.body.pos, dx = pc.x - pa.x, dz = pc.z - pa.z, min = a.body.hw + c.body.hw;
        if (Math.abs(dx) >= min || Math.abs(dz) >= min || Math.abs(pc.y - pa.y) > 1.5) continue;
        const d = Math.hypot(dx, dz) || 1e-3, f = ((min - d) / min) * 14 * dt;
        a.kx -= (dx / d) * f; a.kz -= (dz / d) * f; c.kx += (dx / d) * f; c.kz += (dz / d) * f;
      }
      for (const p of players) {
        if (p.dead) continue;
        const dx = pa.x - p.x, dz = pa.z - p.z, min = a.body.hw + p.hw;
        if (Math.abs(dx) >= min || Math.abs(dz) >= min || pa.y > p.y + p.h || p.y > pa.y + a.body.h) continue;
        const d = Math.hypot(dx, dz) || 1e-3, f = ((min - d) / min) * 24 * dt;
        a.kx += (dx / d) * f; a.kz += (dz / d) * f;
      }
    }
  }

  function shoot(e, T, targetId) {
    const pl = game.players.get(targetId);
    if (!pl) return;
    const f = { x: -Math.sin(e.yaw), z: -Math.cos(e.yaw) };
    const from = { x: e.body.pos.x + f.x * 0.5, y: e.body.pos.y + 1.45, z: e.body.pos.z + f.z * 0.5 };
    const to = { x: pl.body.pos.x, y: pl.body.pos.y + 1.1, z: pl.body.pos.z };
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    const vel = aimArrow(from, to, T.arrowSpeed, TYPES.arrow.gravity, 0.05 + d * 0.005, rand);
    spawn('arrow', from.x, from.y, from.z, { vel, shooter: e.id });
    sound('arrow', from.x, from.y, from.z);
  }

  // dir: the way the blow was travelling (a spider's leap); without one the shove is straight away from e.
  function strike(e, T, targetId, dir) {
    const pl = game.players.get(targetId);
    if (!pl) return;
    const d = hitDir(pl, dir, e);
    game.authority.damagePlayer(pl.id, T.hit, { type: e.type, dir: d });
    sound('attack-hit', pl.body.pos.x, pl.body.pos.y + 1, pl.body.pos.z);
  }

  // A spider leaves the ground: the whole arc is in v, so nothing eases in (ai.js keeps moveX/moveZ/moveSpeed
  // equal to it until the spider lands).
  function launch(e, v) {
    e.vx = v.x; e.vz = v.z; e.kx = 0; e.kz = 0;
    e.body.vel.y = v.y;
    e.jumpCool = 0.7;
  }

  // A blot goes off: entity:burst {x, y, z} at the middle of its body (view.js splashes ink there), a blow
  // that falls off with distance and throws players back (but stops at a wall), and the colour blotted out
  // of the ground around it. Then it is gone, and since nobody beat it its death names no one. It never
  // touches a block.
  function burst(e, T, players) {
    e.swell = 1; e.burst = true;          // no paper puff for it (deathPuff), and the snapshot carries both to a client's mirror
    const at = splash(e, T);
    for (const h of burstHits(T, at, players, { x: -Math.sin(e.yaw), z: -Math.cos(e.yaw) }, pl => burstReaches(at, pl))) {
      game.authority.damagePlayer(h.id, h.amount, { type: e.type, dir: h.dir });
    }
    die(e, null);
  }
  // The blow and the shove travel only along a clear line from the burst to a player's body: to the eyes or
  // to the feet, either will do. A wall between keeps both out. (The ink and the erased colour are not asked.)
  function burstReaches(at, pl) {
    return clearLine(at, pl.x, pl.eyeY, pl.z) || clearLine(at, pl.x, pl.y + 0.1, pl.z);
  }
  // What a burst leaves on this screen (the host's own, or a client's copy of it): the event and the erased colour.
  function splash(e, T) {
    const p = e.body.pos, at = { x: p.x, y: p.y + e.body.h * 0.5, z: p.z };
    bus.emit('entity:burst', { x: at.x, y: at.y, z: at.z });
    const memory = game.renderer && game.renderer.memory;
    if (memory && typeof memory.erase === 'function') memory.erase(at.x, at.z, T.blotOut);
    return at;
  }

  function updateArrow(e, dt, players) {
    const T = TYPES.arrow, v = e.vel, p = e.body.pos;
    e.life += dt;
    if (e.life > T.life) { e.gone = true; return; }
    v.y -= T.gravity * dt;
    const sx = v.x * dt, sy = v.y * dt, sz = v.z * dt, len = Math.hypot(sx, sy, sz);
    if (len > 1e-6) {
      const u = { x: sx / len, y: sy / len, z: sz / len };
      const hit = raycastVoxels(world, p, u, len, solid);
      let tHit = Math.min(hit ? hit.dist : Infinity, boxAhead(p, u, len)), victim = null;      // a block, or the desk
      const stuck = tHit < Infinity;
      for (const pl of players) {
        if (pl.dead) continue;
        const t = rayBox(p, u, pl.x - pl.hw, pl.y, pl.z - pl.hw, pl.x + pl.hw, pl.y + pl.h, pl.z + pl.hw, len);
        if (t >= 0 && t < tHit) { tHit = t; victim = pl; }
      }
      if (victim || stuck) {
        const hx = p.x + u.x * tHit, hy = p.y + u.y * tHit, hz = p.z + u.z * tHit;
        if (victim) {
          const l = Math.hypot(v.x, v.z) || 1;
          game.authority.damagePlayer(victim.id, T.damage, { type: 'arrow', dir: { x: v.x / l, z: v.z / l } });
        } else {
          view.particles.dust(hx, hy - 0.05, hz, 0.08, 0.1, 5);
        }
        sound('arrow-hit', hx, hy, hz);
        e.gone = true;
        return;
      }
      p.x += sx; p.y += sy; p.z += sz;
    }
    e.yaw = yawTo(v.x, v.z);
    e.pitch = Math.atan2(v.y, Math.hypot(v.x, v.z));
    e.look.ground = groundBelow(e);
  }

  // Dawn: the nightmare stops, trembles and dissolves into ink dust over 2-4 s.
  function beginDissolve(e) {
    e.state = 'dissolve';
    e.dissolveT = 0;
    e.dissolveFor = between(2, 4);
    e.moveSpeed = 0; e.lookAt = null; e.faceYaw = null; e.target = null;
    if (e.type === 'spider') e.leap = 0;
    if (e.type === 'blot') e.swell = 0;
    const p = e.body.pos, call = TYPES[e.type].call;
    if (call) sound(call, p.x, p.y + 1.5, p.z, { volume: 0.5 });      // the blot goes as quietly as it came
  }
  function updateDissolve(e, dt) {
    e.dissolveT += dt;
    const f = Math.min(1, e.dissolveT / e.dissolveFor);
    e.dissolve = f < 0.18 ? 0.002 : (f - 0.18) / 0.82;      // a moment of trembling first
    e.moveSpeed = 0;
    const p = e.body.pos;
    if (f > 0.15) view.particles.dust(p.x, p.y, p.z, e.body.hw, e.body.h, Math.random() < dt * 40 ? 2 : 0);
    if (f >= 1) { view.particles.dust(p.x, p.y, p.z, e.body.hw, e.body.h, 14); e.gone = true; }
  }

  // ---------------------------------------------------------------- puppets
  const at = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  function updatePuppet(e, T, dt, tNet, players, local, lk) {
    if (e.track && sampleTrack(e.track, tNet, at)) {
      const p = e.body.pos;
      p.x = at.x; p.y = at.y; p.z = at.z;
      e.yaw = at.yaw; e.pitch = at.pitch;
    }
    e.look.ground = groundBelow(e);
    e.body.onGround = e.body.pos.y - e.look.ground < 0.15;   // the walk cycle reads it
    if (e.state === 'dissolve') {                            // the host's nightmare dissolving at dawn
      e.dissolveT = (e.dissolveT || 0) + dt;
      const f = Math.min(1, e.dissolveT / 3);
      e.dissolve = f < 0.18 ? 0.002 : Math.min(0.98, (f - 0.18) / 0.82);
    }
    let near = Infinity;
    for (const p of players) near = Math.min(near, Math.hypot(p.x - e.body.pos.x, p.z - e.body.pos.z));
    e.frozen = near > FREEZE_DISTANCE;
    lightTint(e, e.look.light, lk);
    if (T.call && !e.frozen && !e.dying) {
      e.callIn -= dt;
      if (e.callIn <= 0) {
        e.callIn = between(T.callEvery[0], T.callEvery[1]);
        if (local && Math.hypot(local.x - e.body.pos.x, local.z - e.body.pos.z) < CALL_RANGE) sound(T.call, e.body.pos.x, e.body.pos.y + e.body.h * 0.8, e.body.pos.z);
      }
    }
  }

  // Local feedback for what the host reports (sync.js calls these).
  const mgr = {
    list, spawn, remove,
    get: id => byId.get(id) || null,
    get localId() { return game.localPlayer ? game.localPlayer.id : null; },
    fx: {
      hurt(e) { e.hurtTime = now(); const p = e.body.pos; sound('mob:hurt', p.x, p.y + e.body.h * 0.6, p.z); },
      died(e) { deathPuff(e); },
      burst(e) { splash(e, TYPES[e.type]); },       // the host's blot went off: the blow itself comes through the authority
      sheared(e) { const p = e.body.pos; view.particles.tufts(p.x, p.y + 0.85, p.z, WOOL_HEX[e.wool] || '#f2eee6', 14); sound('mob:sheep', p.x, p.y + 1, p.z); },
      // The new name is already on e (from the snapshot). The net replays the host's own entity:named, with
      // its author, so announcing it again here would fire it twice on a client.
      named() {},
      down(e) { const p = e.body.pos; view.particles.puff(p.x, p.y + 0.9, p.z, TYPES.player.scraps.concat(['#f5ebdb', e.scarf || '#c4574a']), 24, 0.6); },
      up() {},
    },
  };

  // ---------------------------------------------------------------- naming
  // The sheep being named stands still and looks at whoever is naming it while the editor is open.
  let naming = null;     // { id, by, until }
  function calm(e, players) {
    if (!naming || naming.id !== e.id) return false;
    if (game.mode !== 'name' && now() > naming.until) { naming = null; return false; }
    e.moveSpeed = 0; e.state = 'idle'; e.stateT = 1.5;
    const pl = players.find(p => String(p.id) === String(naming.by));
    if (pl) { e.faceYaw = yawTo(pl.x - e.body.pos.x, pl.z - e.body.pos.z); e.lookAt = pl; }
    return true;
  }

  // Right click on a creature by the player at this screen. A sheep opens the name editor.
  function interact(entityId, playerId) {
    const e = byId.get(entityId);
    if (!e || !targetable(e) || e.type !== 'sheep') return false;
    const me = game.localPlayer;
    if (playerId != null && me && String(playerId) !== String(me.id)) return false;   // the editor opens only here
    const notes = game.notes;
    if (!notes || typeof notes.openNameEditor !== 'function' || typeof game.openOverlay !== 'function') return false;
    if (!game.openOverlay('name')) return false;
    notes.openNameEditor(e.id);
    naming = { id: e.id, by: me ? me.id : playerId, until: now() + 0.5 };
    const p = e.body.pos;
    sound(TYPES.sheep.call, p.x, p.y + 1, p.z);
    return true;
  }

  // Give a creature a name ('' or null takes it away). Remote-player models and arrows have none of their own.
  function setName(id, name, by = null) {
    const e = byId.get(id);
    if (!e || e.gone || e.dying || e.type === 'player' || e.type === 'arrow') return false;
    const clean = cleanName(name) || null;
    if (clean === (e.name || null)) return true;
    e.name = clean;
    bus.emit('entity:named', { id: e.id, type: e.type, name: clean, by });
    return true;
  }

  // ---------------------------------------------------------------- update
  const stats = { ms: 0, last: 0, count: 0, active: 0 };
  const ctx = { world, players: null, rand, dt: 0, los: lineOfSight, gravity: config.player.gravity };

  function update(dt) {
    const t0 = performance.now();
    const players = playersView();
    const night = game.time.isNight();
    const tNow = now(), tNet = netNow();
    const local = game.localPlayer && game.localPlayer.body.pos;
    const lk = 1 - Math.exp(-dt * 6);
    ctx.players = players; ctx.dt = dt;
    let active = 0;

    for (let i = 0; i < list.length; i++) {
      const e = list[i], T = TYPES[e.type];
      if (e.gone) continue;
      if (e.dying) { e.dieT += dt; if (e.dieT > 0.22) e.gone = true; continue; }
      if (e.puppet) { updatePuppet(e, T, dt, tNet, players, local, lk); if (!e.frozen) active++; continue; }
      if (e.type === 'arrow') { updateArrow(e, dt, players); continue; }

      // Nightmares end at dawn wherever they are, even out of reach of every player.
      if (T.kind === 'monster') {
        if (!night && e.state !== 'dissolve' && !spawner.holds(e)) beginDissolve(e);    // a horde keeps its own through the day
        if (e.state === 'dissolve') {
          e.frozen = false;
          if (!e.body.onGround) physics(e, T, dt);      // caught in the air (a spider mid-leap): it comes down as it goes
          updateDissolve(e, dt);
          lightTint(e, e.look.light, lk);
          continue;
        }
      }

      let near = Infinity;
      for (const p of players) near = Math.min(near, Math.hypot(p.x - e.body.pos.x, p.z - e.body.pos.z));
      e.frozen = near > FREEZE_DISTANCE;
      if (e.frozen) { lightTint(e, e.look.light, lk); continue; }     // still follows the light, so it is right when someone comes near
      active++;
      if (T.kind === 'player') { lightTint(e, e.look.light, lk); e.look.ground = groundBelow(e); continue; }

      if (e.type === 'sheep' && e.shorn > 0) e.shorn = Math.max(0, e.shorn - dt);
      const act = calm(e, players) ? null : think(e, T, ctx);
      if (act) {
        if (act.attack) strike(e, T, act.attack, act.dir);
        else if (act.shoot) shoot(e, T, act.shoot);
        else if (act.leap) launch(e, act.leap);
        else if (act.burst) { burst(e, T, players); continue; }
      }
      physics(e, T, dt);
      lightTint(e, e.look.light, lk);
      e.look.ground = groundBelow(e);

      if (T.call) {
        e.callIn -= dt;
        if (e.callIn <= 0) {
          e.callIn = between(T.callEvery[0], T.callEvery[1]);
          if (local && Math.hypot(local.x - e.body.pos.x, local.z - e.body.pos.z) < CALL_RANGE) sound(T.call, e.body.pos.x, e.body.pos.y + e.body.h * 0.8, e.body.pos.z);
        }
      }
    }

    separate(dt, players);
    for (let i = list.length - 1; i >= 0; i--) if (list[i].gone) remove(list[i].id);
    if (!mirror) spawner.update(dt);
    view.sync(list, dt, tNow);

    const ms = performance.now() - t0;
    stats.last = ms;
    stats.ms += (ms - stats.ms) * 0.05;
    stats.count = list.length;
    stats.active = active;
  }

  const api = {
    list, stats, view,
    update, raycast, damage, occupies, spawn, remove,
    get: id => byId.get(id) || null,
    interact, setName,
    // The story's fight: horde({types, alive, around: {x, z}, ring: [rmin, rmax], twoHits}) keeps that many
    // monsters of those kinds alive around a point until horde(null); call it again to change the options.
    // The rules are at the top of spawner.js. A client's creatures are the host's, so there it does nothing.
    horde: o => (mirror ? false : spawner.horde(o)),
    // host: the creatures as plain data, about 10 times a second
    snapshot: () => snapshotOf(list),
    // client: mirror the host's creatures (create, move, remove); this machine stops spawning its own
    applySnapshot(l) { mirror = true; return applyEntities(mgr, l, netNow()); },
    upsertPlayer: (id, s) => upsertPlayerIn(mgr, id, s, netNow()),
    removePlayer: id => removePlayerIn(mgr, id),
    get mirroring() { return mirror; },
  };
  const spawner = createSpawner(game, api, rand);
  api.spawner = spawner;

  if (!mirror) spawner.prefill();
  view.sync(list, 0, 0, false);
  return api;
}
