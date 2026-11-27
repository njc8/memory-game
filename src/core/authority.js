// The authority is the ONLY place that changes shared game state (blocks, health, unlocks, inventory,
// notes). Input and UI code ask it to do things; it validates, mutates and emits events.
// In single-player it runs locally. In multiplayer the host runs it and clients send these same calls
// as messages (see docs/MULTIPLAYER.md), so keep every method's arguments plain JSON-able values.
import { BLOCKS, AIR, WATER, breakInfo } from '../world/blocks.js';
import { hitsWorld } from '../player/physics.js';

export function createAuthority(game) {
  const { world, bus, config } = game;
  const P = config.player;
  const player = id => game.players.get(id);
  const heldKey = p => p.inventory.slots[p.inventory.selected] || null;

  function near(p, x, y, z, extra) {
    const e = p.body.pos;
    return Math.hypot(x + 0.5 - e.x, y + 0.5 - (e.y + P.eye), z + 0.5 - e.z) <= P.reach + extra;
  }

  const authority = {
    // A player finished breaking the block at x,y,z (the client timed it with breakInfo).
    breakBlock(playerId, x, y, z) {
      const p = player(playerId);
      if (!p || p.dead || !near(p, x, y, z, 1.5)) return false;
      const id = world.get(x, y, z), block = BLOCKS[id];
      if (!block || !block.breakable) return false;
      const tool = game.items.toolOf(heldKey(p));
      const { harvest } = breakInfo(block, tool);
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
      else if (block.tier > 0) bus.emit('hint', { playerId, key: 'needs-tool', blockId: id });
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

    // Melee hit from a player on an entity (mob or remote player).
    attackEntity(playerId, entityId) {
      const p = player(playerId);
      if (!p || p.dead) return false;
      const now = game.clock();
      if (now - (p.lastAttack || -9) < config.combat.attackCooldown) return false;
      p.lastAttack = now;
      const damage = game.items.damageOf(heldKey(p));
      const yaw = p.yaw;
      return game.entities.damage(entityId, damage, { by: playerId, dir: { x: -Math.sin(yaw), z: -Math.cos(yaw) } });
    },

    // Damage a player (mob hit, arrow, another player in PvP). Inventory is always kept on death.
    damagePlayer(playerId, amount, source = {}) {
      const p = player(playerId);
      if (!p || p.dead || amount <= 0) return false;
      p.health = Math.max(0, p.health - amount);
      p.lastHurt = game.clock();
      if (source.dir) { p.body.vel.x += source.dir.x * 5; p.body.vel.z += source.dir.z * 5; p.body.vel.y = Math.max(p.body.vel.y, 4); }
      bus.emit('player:damaged', { id: playerId, amount, source });
      if (p.health <= 0) { p.dead = true; bus.emit('player:died', { id: playerId, source }); }
      return true;
    },

    respawn(playerId) {
      const p = player(playerId);
      if (!p) return false;
      const s = world.spawn;
      p.body.pos.x = s.x; p.body.pos.y = s.y; p.body.pos.z = s.z;
      p.body.vel.x = p.body.vel.y = p.body.vel.z = 0;
      for (let i = 0; i < 40 && hitsWorld(world, s.x, p.body.pos.y, s.z, p.body.hw, p.body.h); i++) p.body.pos.y += 1;
      p.yaw = s.yaw; p.pitch = 0;
      p.health = p.maxHealth; p.dead = false; p.lastHurt = -99;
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
  };

  // A sign that disappears takes its words with it.
  bus.on('block:broken', e => {
    const key = e.x + ',' + e.y + ',' + e.z;
    if (world.notes.has(key)) { world.notes.delete(key); bus.emit('note:changed', { x: e.x, y: e.y, z: e.z, text: '', by: e.by }); }
  });

  return authority;
}
