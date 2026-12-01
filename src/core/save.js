// Persistence in localStorage, or in any storage with the same getItem / setItem / removeItem (the shared
// world's server keeps its save in a file: server/node.js). The world is regenerated from its seed and the
// saved edits are replayed on top, so a save stays small. Each mode has its own key (config.save.key); a
// null key saves nothing. Besides the world and the local player (when there is one: the shared world's
// host has none) a save holds:
//   chests    what every chest holds, world.serializeChests(); main.js gives it back to world.applyChests
//             (after generation has filled the world's own chests, so a taken torch stays taken)
//   story     story progress, game.story.toJSON() (story mode); main.js gives it back to game.story.fromJSON
//   players   on a multiplayer host, every other player's state by name (game.net.playerStates()), so a
//             classmate who comes back keeps their satchel; src/net/host.js reads it back
// A multiplayer client never saves, loads or clears anything: its world belongs to the host.
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = str => { const s = atob(str), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };

export function createSave(config, storage = null) {
  const key = config.save.key;
  const client = !!(config.launch && config.launch.mode === 'join');
  const off = client || !key;
  const store = () => storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  return {
    load() {
      if (off) return null;
      try {
        const raw = store().getItem(key);
        if (!raw) return null;
        const d = JSON.parse(raw);
        if (!d || d.v !== 1) return null;
        if (d.edits) d.edits = { idx: new Uint32Array(unb64(d.edits.idx).buffer), ids: unb64(d.edits.ids) };
        if (d.memory) d.memory = unb64(d.memory);
        if (!Array.isArray(d.chests)) delete d.chests;
        return d;
      } catch (e) { console.warn('[save] could not read the save', e); return null; }
    },

    write(game) {
      if (off || (game.net && game.net.role === 'client')) return false;
      try {
        const p = game.localPlayer, { idx, ids } = game.world.serializeEdits();
        const memory = game.renderer && game.renderer.memory;
        const mem = memory && memory.toBytes ? memory.toBytes() : null;
        const data = {
          v: 1, seed: game.seed, savedAt: Date.now(),
          time: { t: game.time.t, day: game.time.day },
          edits: { idx: b64(new Uint8Array(idx.buffer)), ids: b64(ids) },
          notes: [...game.world.notes.entries()],
          chests: game.world.serializeChests(),
          player: p ? {
            pos: [p.body.pos.x, p.body.pos.y, p.body.pos.z], yaw: p.yaw, pitch: p.pitch,
            health: p.health, unlocked: [...p.unlocked], inventory: p.inventory.toJSON(),
          } : null,
          memory: mem ? b64(mem) : null,
        };
        if (game.story && typeof game.story.toJSON === 'function') data.story = game.story.toJSON();
        if (game.net && game.net.role === 'host' && typeof game.net.playerStates === 'function') data.players = game.net.playerStates();
        store().setItem(key, JSON.stringify(data));
        return true;
      } catch (e) { console.warn('[save] could not write the save', e); return false; }
    },

    clear() { if (off) return; try { store().removeItem(key); } catch (e) { /* ignore */ } },
  };
}
