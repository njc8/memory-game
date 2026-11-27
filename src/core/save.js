// Single-player persistence in localStorage. The world is regenerated from its seed and the saved edits
// are replayed on top, so a save stays small. In multiplayer only the host saves (docs/MULTIPLAYER.md).
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = str => { const s = atob(str), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };

export function createSave(config) {
  const key = config.save.key;
  return {
    load() {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const d = JSON.parse(raw);
        if (!d || d.v !== 1) return null;
        if (d.edits) d.edits = { idx: new Uint32Array(unb64(d.edits.idx).buffer), ids: unb64(d.edits.ids) };
        if (d.memory) d.memory = unb64(d.memory);
        return d;
      } catch (e) { console.warn('[save] could not read the save', e); return null; }
    },

    write(game) {
      try {
        const p = game.localPlayer, { idx, ids } = game.world.serializeEdits();
        const mem = game.renderer.memory && game.renderer.memory.toBytes ? game.renderer.memory.toBytes() : null;
        const data = {
          v: 1, seed: game.seed, savedAt: Date.now(),
          time: { t: game.time.t, day: game.time.day },
          edits: { idx: b64(new Uint8Array(idx.buffer)), ids: b64(ids) },
          notes: [...game.world.notes.entries()],
          player: {
            pos: [p.body.pos.x, p.body.pos.y, p.body.pos.z], yaw: p.yaw, pitch: p.pitch,
            health: p.health, unlocked: [...p.unlocked], inventory: p.inventory.toJSON(),
          },
          memory: mem ? b64(mem) : null,
        };
        localStorage.setItem(key, JSON.stringify(data));
        return true;
      } catch (e) { console.warn('[save] could not write the save', e); return false; }
    },

    clear() { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };
}
