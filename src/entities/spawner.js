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
// decides) and creatures someone named.
import { BLOCKS, BLOCK, WATER } from '../world/blocks.js';
import { hitsWorld } from '../player/physics.js';
import { TYPES, ANIMAL_WEIGHTS, MONSTER_WEIGHTS } from './types.js';

export const ANIMAL_RANGE = 48;
export const SAFE_RADIUS = 12;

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

  return {
    spawnHerd,
    spawnMonster,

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
        hostileTimer = 0.7;
        if (game.time.isNight()) {
          let count = 0;
          for (const e of entities.list) if (isActiveMonster(e)) count++;
          if (count < hostileCapFor(config, game.time)) spawnMonster(players[Math.floor(rand() * players.length)]);
        }
      }

      despawnTimer -= dt;
      if (despawnTimer <= 0) {
        despawnTimer = 1;
        const all = [...game.players.values()];
        for (let i = entities.list.length - 1; i >= 0; i--) {
          const e = entities.list[i];
          if (kindOf(e) === 'player' || e.puppet || e.name) continue;     // puppets belong to the host; a named friend stays
          if (distToPlayers(e.body.pos.x, e.body.pos.z, all) > M.despawnDistance) entities.remove(e.id);
        }
      }
    },
  };
}
