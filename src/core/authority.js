// The authority is the ONLY place that changes shared game state (blocks, health, unlocks, inventory,
// notes, chests). Input and UI code ask it to do things; it validates, mutates and emits events.
// In single-player it runs locally. In multiplayer the host runs it and clients send these same calls
// as messages (see docs/MULTIPLAYER.md), so keep every method's arguments plain JSON-able values.
// On a multiplayer client, src/net/client.js puts a proxy with these same methods in game.authority.
import { BLOCKS, BLOCK, AIR, WATER, breakInfo } from '../world/blocks.js';
import { CHEST_SLOTS } from '../world/world.js';
import { hitsWorld } from '../player/physics.js';

export const NAME_MAX = 32;                 // longest name a creature can carry
export const WAKE_PROTECTION = 3;           // seconds a player who just woke up cannot be hurt in multiplayer
export const WAKE_RING = { radius: 3, spots: 12 };   // multiplayer: where players wake around the spawn
export const CHEST_SLACK = 2;               // a chest is used from as far as a block is placed, and this much more

// A small stable number for a name (FNV-1a), so the same name always picks the same wake spot.
function nameHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// Where a player wakes: the spawn, or with `ring` their own spot on a ring around it, chosen by name, so
// two players never wake inside each other's view and a client's own page agrees with the host on it. A
// spot is taken only on open ground near the spawn's height; otherwise the next one, else the spawn.
export function wakeSpot(world, p, ring) {
  const s = world.spawn;
  if (!ring) return { x: s.x, y: s.y, z: s.z };
  const { radius, spots } = WAKE_RING, h = nameHash(String(p.name || p.id || ''));
  for (let k = 0; k < spots; k++) {
    const a = (((h + k) % spots) / spots) * Math.PI * 2;
    const x = Math.floor(s.x + Math.cos(a) * radius), z = Math.floor(s.z + Math.sin(a) * radius);
    const top = world.topY(x, z), ground = BLOCKS[world.get(x, top, z)];
    if (top < 0 || Math.abs(top + 1 - s.y) > 2 || !ground.solid || world.get(x, top, z) === WATER) continue;
    if (BLOCKS[world.get(x, top + 1, z)].solid || BLOCKS[world.get(x, top + 2, z)].solid) continue;
    return { x: x + 0.5, y: top + 1, z: z + 0.5 };
  }
  return { x: s.x, y: s.y, z: s.z };
}

// The shove a hit gives a player. The host applies it to its own body; a client applies it to its own body
// when the host tells it that it was hit (its body is simulated where it is played).
export function knockback(p, dir) {
  if (!dir) return;
  p.body.vel.x += (dir.x || 0) * 5; p.body.vel.z += (dir.z || 0) * 5; p.body.vel.y = Math.max(p.body.vel.y, 4);
}

// Words for a creature's name: one line, no control characters, at most NAME_MAX characters.
export function cleanName(name) {
  return String(name == null ? '' : name).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

export function createAuthority(game) {
  const { world, bus, config } = game;
  const P = config.player;
  const player = id => game.players.get(id);
  const heldKey = p => p.inventory.slots[p.inventory.selected] || null;
  const creative = () => !!config.creative;                                  // multiplayer rules
  // A host's own player keeps the spawn (the view the world was made around); everyone who joins wakes on the
  // ring around it. On a page that plays the shared world its own player ('local' there too) is a joiner; the
  // server that hosts it (config.server) has no player of its own.
  const onRing = id => creative() && !(id === 'local' && config.server);
  const pvp = () => !config.creative || config.creative.pvp !== false;       // the host can switch it off

  function near(p, x, y, z, extra) {
    const e = p.body.pos;
    return Math.hypot(x + 0.5 - e.x, y + 0.5 - (e.y + P.eye), z + 0.5 - e.z) <= P.reach + extra;
  }

  const CHEST = BLOCK.chest.id;
  // May this player use the chest at x,y,z right now? There must be a chest block in that cell, within the
  // reach placing uses plus a little slack (its screen stays open while the player is shoved about).
  function canUseChest(p, x, y, z) {
    return !!p && !p.dead && Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z)
      && world.get(x, y, z) === CHEST && near(p, x, y, z, CHEST_SLACK);
  }

  const authority = {
    // A player finished breaking the block at x,y,z (the client timed it with breakInfo).
    breakBlock(playerId, x, y, z) {
      const p = player(playerId);
      if (!p || p.dead || !near(p, x, y, z, 1.5)) return false;
      const id = world.get(x, y, z), block = BLOCKS[id];
      if (!block || !block.breakable) return false;
      const tool = game.items.toolOf(heldKey(p));
      // In multiplayer every break harvests, whatever is in the hand.
      const harvest = creative() || breakInfo(block, tool).harvest;
      let fill = AIR;
      if (y <= world.sea) {
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
          if (world.get(x + dx, y + dy, z + dz) === WATER) { fill = WATER; break; }
        }
      }
      world.set(x, y, z, fill, { by: playerId });
      const above = world.get(x, y + 1, z), ab = BLOCKS[above];
      if (ab.render === 'cross' || ab.render === 'torch' || ab.render === 'lantern' || ab.render === 'sign') {
        world.set(x, y + 1, z, AIR, { by: playerId });
        bus.emit('block:broken', { x, y: y + 1, z, id: above, by: playerId, harvest: false });
      }
      bus.emit('block:broken', { x, y, z, id, by: playerId, harvest });
      if (harvest) game.memories.collect(p, block.drops, { source: 'block', blockId: id });
      else if (block.tier > 0 && !creative()) bus.emit('hint', { playerId, key: 'needs-tool', blockId: id });
      return true;
    },

    // Place the item `itemKey` (must be an unlocked block item) into the empty cell x,y,z.
    placeBlock(playerId, x, y, z, itemKey) {
      const p = player(playerId);
      if (!p || p.dead || !near(p, x, y, z, 1.5) || !world.inBounds(x, y, z)) return false;
      const blockId = game.items.blockOf(itemKey);
      if (blockId == null || !p.unlocked.has(itemKey)) return false;
      if (!BLOCKS[world.get(x, y, z)].replaceable) return false;
      const block = BLOCKS[blockId];
      if (block.render === 'cross' || block.render === 'torch') {
        if (!BLOCKS[world.get(x, y - 1, z)].solid) return false;     // needs ground to stand on
      }
      if (block.solid) {
        for (const other of game.players.values()) {
          const b = other.body; if (other.dead) continue;
          if (x + 1 > b.pos.x - b.hw && x < b.pos.x + b.hw && z + 1 > b.pos.z - b.hw && z < b.pos.z + b.hw && y + 1 > b.pos.y && y < b.pos.y + b.h) return false;
        }
        if (game.entities.occupies && game.entities.occupies(x, y, z)) return false;
      }
      world.set(x, y, z, blockId, { by: playerId });
      bus.emit('block:placed', { x, y, z, id: blockId, by: playerId });
      return true;
    },

    // Melee hit from a player on an entity (a creature or a remote player's model), or straight on another
    // player when `entityId` is a player id (a client hitting someone; see src/net/host.js).
    attackEntity(playerId, entityId) {
      const p = player(playerId);
      if (!p || p.dead) return false;
      const now = game.clock();
      if (now - (p.lastAttack || -9) < config.combat.attackCooldown) return false;
      const damage = game.items.damageOf(heldKey(p));
      const dir = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
      const target = entityId !== playerId ? player(entityId) : null;
      if (target) {
        if (target.dead || !pvp()) return false;
        const a = p.body.pos, b = target.body.pos;
        const reach = Math.hypot(b.x - a.x, b.y + target.body.h * 0.5 - (a.y + config.player.eye), b.z - a.z);
        if (reach > config.combat.reach + 2) return false;      // + 2: the target's position is a little old
        p.lastAttack = now;
        return authority.damagePlayer(target.id, damage, { type: 'player', by: playerId, dir });
      }
      p.lastAttack = now;
      return game.entities.damage(entityId, damage, { by: playerId, dir });
    },

    // Damage a player (mob hit, arrow, another player in PvP). Inventory is always kept on death.
    damagePlayer(playerId, amount, source = {}) {
      const p = player(playerId);
      if (!p || p.dead || amount <= 0) return false;
      if (source.type === 'player' && !pvp()) return false;
      if (creative() && game.clock() < (p.protectedUntil || 0)) return false;   // just woke up
      p.health = Math.max(0, p.health - amount);
      p.lastHurt = game.clock();
      knockback(p, source.dir);
      bus.emit('player:damaged', { id: playerId, amount, source });
      if (p.health <= 0) { p.dead = true; bus.emit('player:died', { id: playerId, source }); }
      return true;
    },

    // Give a living player back some health, never past their most (the story's heart for each monster beaten).
    heal(playerId, amount) {
      const p = player(playerId);
      if (!p || p.dead || !(amount > 0) || p.health >= p.maxHealth) return false;
      p.health = Math.min(p.maxHealth, p.health + amount);
      bus.emit('player:healed', { id: playerId, amount });
      return true;
    },

    respawn(playerId) {
      const p = player(playerId);
      if (!p) return false;
      const s = world.spawn, at = wakeSpot(world, p, onRing(playerId));
      p.body.pos.x = at.x; p.body.pos.y = at.y; p.body.pos.z = at.z;
      p.body.vel.x = p.body.vel.y = p.body.vel.z = 0;
      for (let i = 0; i < 40 && hitsWorld(world, at.x, p.body.pos.y, at.z, p.body.hw, p.body.h); i++) p.body.pos.y += 1;
      p.yaw = s.yaw; p.pitch = Number.isFinite(s.pitch) ? s.pitch : 0;     // the story's desk spawn looks down a little
      p.health = p.maxHealth; p.dead = false; p.lastHurt = -99;
      p.protectedUntil = game.clock() + WAKE_PROTECTION;
      bus.emit('player:respawned', { id: playerId });
      return true;
    },

    // One-click craft from the Remembered tab.
    craft(playerId, itemKey) {
      const p = player(playerId);
      return !!(p && game.memories.craft(p, itemKey));
    },

    // Inventory edits from the UI. itemKey null clears the slot. Only unlocked items may be placed.
    setSlot(playerId, slot, itemKey) {
      const p = player(playerId);
      if (!p || slot < 0 || slot >= p.inventory.slots.length) return false;
      if (itemKey && !p.unlocked.has(itemKey)) return false;
      p.inventory.set(slot, itemKey || null);
      bus.emit('inventory:changed', { id: playerId });
      return true;
    },

    selectSlot(playerId, slot) {
      const p = player(playerId);
      if (!p) return false;
      p.inventory.selected = ((slot % 9) + 9) % 9;
      bus.emit('inventory:selected', { id: playerId, slot: p.inventory.selected });
      return true;
    },

    // Give a creature a name (or take it away, with empty text). The naming card stays open while the
    // player types and creatures wander, so the reach here is generous.
    nameEntity(playerId, entityId, name) {
      const p = player(playerId), ents = game.entities;
      if (!p || p.dead || !ents || typeof ents.setName !== 'function' || typeof ents.get !== 'function') return false;
      const e = ents.get(entityId);
      if (!e || e.type === 'player' || e.dying || e.gone) return false;
      const a = p.body.pos, b = e.body ? e.body.pos : e;
      if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > config.player.reach + 12) return false;
      ents.setName(entityId, cleanName(name), playerId);
      return true;
    },

    // Write (or clear, with empty text) the words on a sign.
    writeNote(playerId, x, y, z, text) {
      const p = player(playerId);
      if (!p || BLOCKS[world.get(x, y, z)].key !== 'sign' || !near(p, x, y, z, 2)) return false;
      const key = x + ',' + y + ',' + z, clean = String(text || '').trim().slice(0, 140);
      if (clean) world.notes.set(key, { text: clean, by: p.name || playerId, at: Date.now() });
      else world.notes.delete(key);
      bus.emit('note:changed', { x, y, z, text: clean, by: playerId });
      return true;
    },

    // Take `itemKey` from the chest at x,y,z: the player remembers it and it lands in their satchel. Nothing
    // runs out, so the chest keeps its copy, unless the world filled that chest (`once`: the kid's torch,
    // the kid's diamond), where a taken thing is gone from the shelf.
    chestTake(playerId, x, y, z, itemKey) {
      const p = player(playerId);
      if (!canUseChest(p, x, y, z)) return false;
      const chest = world.chestAt(x, y, z), at = chest ? chest.items.indexOf(itemKey) : -1;
      if (at < 0 || !game.items.has(itemKey)) return false;
      game.memories.collect(p, [itemKey], { source: 'chest', hand: true });      // remembered, and to hand when it is new
      // Remembered before (let go, or carried elsewhere): it comes to hand all the same.
      const inv = p.inventory, slots = inv.slots.join('|'), sel = inv.selected;
      inv.toHand(itemKey);
      if (inv.slots.join('|') !== slots) bus.emit('inventory:changed', { id: playerId });
      if (inv.selected !== sel) bus.emit('inventory:selected', { id: playerId, slot: inv.selected });
      if (chest.once) { chest.items.splice(at, 1); bus.emit('chest:changed', { x, y, z }); }
      bus.emit('chest:taken', { x, y, z, key: itemKey, by: playerId });
      return true;
    },

    // Leave a copy of `itemKey` on the shelf of the chest at x,y,z for someone else. The player must carry
    // it (they keep theirs); the shelf takes it if it has room and does not hold one already.
    chestPut(playerId, x, y, z, itemKey) {
      const p = player(playerId);
      if (!canUseChest(p, x, y, z) || typeof itemKey !== 'string' || !p.inventory.has(itemKey)) return false;
      const chest = world.chestAt(x, y, z) || world.setChest(x, y, z, []);
      if (chest.items.includes(itemKey) || chest.items.length >= CHEST_SLOTS) return false;
      chest.items.push(itemKey);
      bus.emit('chest:changed', { x, y, z });
      return true;
    },
  };

  // A sign that disappears takes its words with it.
  bus.on('block:broken', e => {
    const key = e.x + ',' + e.y + ',' + e.z;
    if (world.notes.has(key)) { world.notes.delete(key); bus.emit('note:changed', { x: e.x, y: e.y, z: e.z, text: '', by: e.by }); }
  });

  // A chest that disappears takes its shelf with it, and a chest that appears starts empty, however the cell
  // changed: broken or placed through this authority, or on a client by the host's word.
  world.addListener((x, y, z, prev, id) => {
    if ((prev === CHEST) === (id === CHEST)) return;
    if (world.chests.delete(x + ',' + y + ',' + z)) bus.emit('chest:changed', { x, y, z });
  });

  return authority;
}
