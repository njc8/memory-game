// Spawning and despawning. Pure JS (no three.js): reads the world, the light grid, the time of day and
// the players, and calls entities.spawn / entities.remove.
//
// Animals: herds of 2-4 on grass under open sky (sky light >= 10), 20-46 blocks from a player and out of
// their view when possible, up to config.mobs.passiveCap within 48 blocks of a player. A few sheep are
// always placed in the spawn meadow at boot, and the first herds are laid down at once.
// Monsters: only while time.isNight(), up to config.mobs.hostileCap (half on the first night), 18-40
// blocks from a player on a solid block with two free cells above, block light <= 6, never within 12
// blocks of world.spawn (the cabin is safe) and never in water.
// Anything farther than config.mobs.despawnDistance from every player is removed, except puppets (the host
// decides), creatures someone named and the horde's monsters round its point.
//
// The horde (the story's fight): horde({types, alive, around: {x, z}, ring: [rmin, rmax], twoHits}) keeps
// `alive` monsters of those kinds alive around a point until horde(null); calling it again replaces the
// options (the story drops a kind when its tally is full). While a horde is set:
//  - it is the only thing that brings monsters: the ordinary night waits. It works at any time of day, with
//    no first-night half cap and no safe radius round the spawn;
//  - one monster appears every config.mobs.hordeEvery seconds while there are too few: in the ring, on the
//    surface where a monster can stand, behind every player's back when it can, never within
//    config.mobs.hordeClear blocks of a player and never where block light is above 6 (a lit room stays safe);
//  - its kind is the asked-for kind with the fewest out, so each kind keeps coming and none crowds the rest;
//  - every monster out belongs to it (e.horde), the ones already there when it is set included: with twoHits
//    their health is two hits of the wooden sword, and they do not dissolve in daylight (holds(e)). After
//    horde(null) they are ordinary monsters again, so the sun takes them;
//  - one that has wandered more than HORDE_STRAY beyond the ring, and is not within HORDE_REACH of a player
//    either, no longer counts, so the ring never stands empty because of monsters lost somewhere else.
import { BLOCKS, BLOCK, WATER } from '../world/blocks.js';
import { hitsWorld } from '../player/physics.js';
import { TYPES, ANIMAL_WEIGHTS, MONSTER_WEIGHTS } from './types.js';

export const ANIMAL_RANGE = 48;
export const SAFE_RADIUS = 12;
export const HORDE_STRAY = 8;
export const HORDE_REACH = 24;
export const TWO_HITS_WITH = 'wood_sword';
const HORDE_TRIES = 64;

export function chooseWeighted(table, r) {
  let total = 0;
  for (const [, w] of table) total += w;
  let x = r * total;
  for (const [key, w] of table) { x -= w; if (x < 0) return key; }
  return table[table.length - 1][0];
}

// A random point in the ring rmin..rmax around (cx, cz).
export function ringPoint(cx, cz, rmin, rmax, rand) {
  const a = rand() * Math.PI * 2, r = rmin + (rmax - rmin) * Math.sqrt(rand());
  return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r };
}

// True when (x, z) lies outside the player's horizontal view cone (about 60 degrees to each side).
export function outOfView(player, x, z) {
  const p = player.body.pos, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  return (dx * fx + dz * fz) / d < 0.5;
}

// Feet height for an animal standing on grass in column (x, z), or -1.
export function animalSpotY(world, light, x, z, T) {
  if (!world.inBounds(x, 0, z)) return -1;
  const top = world.topY(x, z);
  if (top < 0 || world.get(x, top, z) !== BLOCK.grass.id) return -1;
  const y = top + 1;
  if (y + 1 >= world.sy || world.get(x, y, z) === WATER) return -1;
  if (hitsWorld(world, x + 0.5, y, z + 0.5, T.hw, T.h)) return -1;
  if (light && light.getSky(x, y, z) < 10) return -1;
  return y;
}

const holdsMonster = id => { const b = BLOCKS[id]; return b.solid && b.sound !== 'leaf'; };

// Feet height for a night monster in column (x, z), or -1. Prefers floors near preferY (the surface when
// the player is outside, the cave they are in otherwise).
export function monsterSpotY(world, light, x, z, T, spawn, preferY, rand = Math.random) {
  if (!world.inBounds(x, 0, z)) return -1;
  if (spawn && Math.hypot(x + 0.5 - spawn.x, z + 0.5 - spawn.z) < SAFE_RADIUS) return -1;
  const top = Math.min(world.sy - 2, world.topY(x, z) + 1);
  let best = -1, bestD = Infinity;
  for (let y = top; y >= 1; y--) {
    if (!holdsMonster(world.get(x, y - 1, z))) continue;
    const a = world.get(x, y, z), b = world.get(x, y + 1, z);
    if (BLOCKS[a].solid || BLOCKS[b].solid || a === WATER || b === WATER) continue;
    if (light && light.getBlock(x, y, z) > 6) continue;
    if (hitsWorld(world, x + 0.5, y, z + 0.5, T.hw, T.h)) continue;
    const d = Math.abs(y - preferY) + rand() * 6;
    if (d < bestD) { bestD = d; best = y; }
  }
  return best;
}

// Feet height for one of the horde at the surface of column (x, z), or -1: the highest floor that holds a
// monster (the ground under a tree, not its leaves), dry, with room for the body, and never where block light
// is above 6. It does not look further down: a cave under the ring is no way into the fight.
export function surfaceSpotY(world, light, x, z, T) {
  if (!world.inBounds(x, 0, z)) return -1;
  for (let y = Math.min(world.sy - 2, world.topY(x, z) + 1); y >= 1; y--) {
    if (!holdsMonster(world.get(x, y - 1, z))) continue;
    const a = world.get(x, y, z), b = world.get(x, y + 1, z);
    if (BLOCKS[a].solid || BLOCKS[b].solid || a === WATER || b === WATER) return -1;
    if (light && light.getBlock(x, y, z) > 6) return -1;
    return hitsWorld(world, x + 0.5, y, z + 0.5, T.hw, T.h) ? -1 : y;
  }
  return -1;
}

export function hostileCapFor(config, time) {
  const cap = config.mobs.hostileCap;
  return time.day <= 1 ? Math.ceil(cap / 2) : cap;
}

export function createSpawner(game, entities, rand = Math.random) {
  const { world, config } = game;
  const M = config.mobs;
  let passiveTimer = 0.5, hostileTimer = 1, despawnTimer = 1;

  const livePlayers = () => [...game.players.values()].filter(p => !p.dead);
  const kindOf = e => TYPES[e.type].kind;
  const isActiveMonster = e => kindOf(e) === 'monster' && e.state !== 'dissolve' && !e.dying;

  function distToPlayers(x, z, players) {
    let d = Infinity;
    for (const p of players) d = Math.min(d, Math.hypot(p.body.pos.x - x, p.body.pos.z - z));
    return d;
  }

  function spawnHerd(player, { rmin = 20, rmax = 46, anyView = false, type = null } = {}) {
    const p = player.body.pos;
    for (let attempt = 0; attempt < 14; attempt++) {
      const kind = type || chooseWeighted(ANIMAL_WEIGHTS, rand());
      const T = TYPES[kind];
      const c = ringPoint(p.x, p.z, rmin, rmax, rand);
      if (!anyView && attempt < 9 && !outOfView(player, c.x, c.z)) continue;
      const cx = Math.floor(c.x), cz = Math.floor(c.z);
      const y = animalSpotY(world, game.light, cx, cz, T);
      if (y < 0) continue;
      const herd = [entities.spawn(kind, cx + 0.5, y, cz + 0.5)];
      const n = 2 + Math.floor(rand() * 3);
      for (let tries = 0; herd.length < n && tries < 16; tries++) {
        const hx = cx + Math.round((rand() - 0.5) * 6), hz = cz + Math.round((rand() - 0.5) * 6);
        const hy = animalSpotY(world, game.light, hx, hz, T);
        if (hy >= 0 && Math.abs(hy - y) <= 3) herd.push(entities.spawn(kind, hx + 0.5, hy, hz + 0.5));
      }
      return herd;
    }
    return null;
  }

  function spawnMonster(player) {
    const p = player.body.pos;
    for (let attempt = 0; attempt < 10; attempt++) {
      const kind = chooseWeighted(MONSTER_WEIGHTS, rand());
      const c = ringPoint(p.x, p.z, 18, 40, rand);
      const cx = Math.floor(c.x), cz = Math.floor(c.z);
      const y = monsterSpotY(world, game.light, cx, cz, TYPES[kind], world.spawn, p.y, rand);
      if (y < 0) continue;
      return entities.spawn(kind, cx + 0.5, y, cz + 0.5);
    }
    return null;
  }

  // ---------------------------------------------------------------- the horde
  let horde = null;       // { types, alive, x, z, rmin, rmax, hp } while one is set

  // Still part of the fight: round the horde's point, or near enough to a player to be after them.
  function withHorde(e, players) {
    if (!horde || !e.horde) return false;
    const p = e.body.pos;
    return Math.hypot(p.x - horde.x, p.z - horde.z) <= horde.rmax + HORDE_STRAY || distToPlayers(p.x, p.z, players) <= HORDE_REACH;
  }

  function enlist(e, fresh) {
    e.horde = true;
    if (!horde.hp) return;
    if (fresh) { e.health = e.maxHealth = horde.hp; return; }
    e.health = Math.min(e.health, horde.hp); e.maxHealth = Math.min(e.maxHealth, horde.hp);
  }

  function setHorde(opts) {
    if (opts == null) { horde = null; return false; }
    const { types, alive, around, ring, twoHits } = opts;
    const num = Number.isFinite;
    if (!Array.isArray(types) || !num(alive) || !around || !num(around.x) || !num(around.z) || !Array.isArray(ring) || !num(ring[0]) || !num(ring[1])) {
      throw new TypeError('entities.horde needs {types: [...], alive, around: {x, z}, ring: [rmin, rmax]} or null');
    }
    const sword = twoHits && game.items && typeof game.items.damageOf === 'function' ? game.items.damageOf(TWO_HITS_WITH) : 0;
    const wasOn = !!horde;
    horde = {
      types: [...new Set(types)].filter(t => TYPES[t] && TYPES[t].kind === 'monster'),
      alive: Math.max(0, Math.floor(alive)), x: around.x, z: around.z,
      rmin: Math.max(0, Math.min(ring[0], ring[1])), rmax: Math.max(ring[0], ring[1]),
      hp: sword > 0 ? sword * 2 : 0,
    };
    for (const e of entities.list) if (isActiveMonster(e) && !e.puppet) enlist(e, false);
    if (!wasOn) hostileTimer = Math.min(hostileTimer, M.hordeEvery);
    return true;
  }

  // One step of the horde: if there are too few, one more of the kind that is rarest just now.
  function hordeStep(players) {
    const H = horde, counts = new Map(H.types.map(t => [t, 0]));
    let alive = 0;
    for (const e of entities.list) {
      if (!isActiveMonster(e) || !withHorde(e, players)) continue;
      alive++;
      if (counts.has(e.type)) counts.set(e.type, counts.get(e.type) + 1);
    }
    if (alive >= H.alive || !H.types.length) return null;
    let kind = null, least = Infinity, ties = 0;
    for (const t of H.types) {
      const n = counts.get(t);
      if (n < least) { least = n; kind = t; ties = 1; }
      else if (n === least && rand() < 1 / ++ties) kind = t;       // level kinds: any of them, evenly
    }
    // Most tries insist on a spot nobody is looking at; only the last few settle for one in view.
    const T = TYPES[kind];
    for (let attempt = 0; attempt < HORDE_TRIES; attempt++) {
      const c = ringPoint(H.x, H.z, H.rmin, H.rmax, rand);
      const cx = Math.floor(c.x), cz = Math.floor(c.z), x = cx + 0.5, z = cz + 0.5, d = Math.hypot(x - H.x, z - H.z);
      if (d < H.rmin || d > H.rmax) continue;                      // the middle of the cell must be in the ring too
      if (distToPlayers(x, z, players) < M.hordeClear) continue;
      if (attempt < HORDE_TRIES - 16 && players.some(p => !outOfView(p, x, z))) continue;
      const y = surfaceSpotY(world, game.light, cx, cz, T);
      if (y < 0) continue;
      const e = entities.spawn(kind, x, y, z);
      if (!e) continue;
      enlist(e, true);
      return e;
    }
    return null;
  }

  return {
    spawnHerd,
    spawnMonster,
    horde: setHorde,
    // True while a horde is set and this monster is one of its own: the manager keeps it out of the dawn.
    holds: e => !!horde && !!e.horde,

    // At boot: a few sheep in the spawn meadow, then herds around the player so the land feels lived in.
    prefill() {
      const player = game.localPlayer;
      if (!player) return;
      const s = world.spawn, T = TYPES.sheep;
      let placed = 0;
      for (let tries = 0; placed < 4 && tries < 160; tries++) {
        const c = ringPoint(s.x, s.z, 4, 13, rand);
        const x = Math.floor(c.x), z = Math.floor(c.z);
        const y = animalSpotY(world, null, x, z, T);
        if (y >= 0) { entities.spawn('sheep', x + 0.5, y, z + 0.5, { meadow: true }); placed++; }
      }
      const target = Math.floor(M.passiveCap * 0.6);
      for (let i = 0; i < 12 && entities.list.filter(e => kindOf(e) === 'animal').length < target; i++) {
        spawnHerd(player, { rmin: 14, rmax: 44, anyView: true });
      }
    },

    update(dt) {
      const players = livePlayers();
      if (!players.length) return;

      passiveTimer -= dt;
      if (passiveTimer <= 0) {
        passiveTimer = 0.6;
        let near = 0;
        for (const e of entities.list) {
          if (kindOf(e) === 'animal' && !e.dying && distToPlayers(e.body.pos.x, e.body.pos.z, players) <= ANIMAL_RANGE) near++;
        }
        if (near + 2 <= M.passiveCap) spawnHerd(players[Math.floor(rand() * players.length)]);
      }

      hostileTimer -= dt;
      if (hostileTimer <= 0) {
        if (horde) {
          hostileTimer = M.hordeEvery;
          hordeStep(players);
        } else {
          hostileTimer = 0.7;
          if (game.time.isNight()) {
            let count = 0;
            for (const e of entities.list) if (isActiveMonster(e)) count++;
            if (count < hostileCapFor(config, game.time)) spawnMonster(players[Math.floor(rand() * players.length)]);
          }
        }
      }

      despawnTimer -= dt;
      if (despawnTimer <= 0) {
        despawnTimer = 1;
        const all = [...game.players.values()];
        for (let i = entities.list.length - 1; i >= 0; i--) {
          const e = entities.list[i];
          if (kindOf(e) === 'player' || e.puppet || e.name) continue;     // puppets belong to the host; a named friend stays
          if (withHorde(e, all)) continue;                                // the horde waits round its point for someone to come back
          if (distToPlayers(e.body.pos.x, e.body.pos.z, all) > M.despawnDistance) entities.remove(e.id);
        }
      }
    },
  };
}
