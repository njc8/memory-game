// Tunables shared by every module. Change values here, not inside module code.
//
// The page's launch mode comes from the URL, so each mode boots its own world cleanly:
//   ?mode=story (default)                     the island, single player, survival rules
//   ?mode=host                                a flat creative world that others can join
//   ?mode=join&room=ABCD&name=Sam             join a hosted world
//   optional &relay=wss://... (default: same origin /relay, or net.relay below on static hosting; 'loopback'
//   for same-page tests)
// CONFIG below is resolved once from that URL; node (no location) always gets story mode.
const hasLocation = typeof location !== 'undefined';

export const MODES = ['story', 'host', 'join'];

// URL query string -> { mode, room, name, relay }. Unknown modes fall back to story.
export function parseLaunch(search = '') {
  const q = new URLSearchParams(search);
  const raw = String(q.get('mode') || '').trim().toLowerCase();
  const mode = MODES.includes(raw) ? raw : 'story';
  const text = k => { const v = String(q.get(k) || '').trim(); return v || null; };
  const multi = mode !== 'story';
  return { mode, room: multi ? text('room') : null, name: text('name'), relay: multi ? text('relay') : null };
}

// Multiplayer (host and join) rules. config.creative is this object in multiplayer and null in story.
function creativeRules() {
  return {
    seed: 20261207,      // every multiplayer world is the same flat world, so a client can build it before connecting
    rememberAll: true,   // every item is remembered at join
    breakTime: 0.12,     // seconds to break any breakable block (blocks that are already quicker stay quicker)
    flyTapMs: 300,       // a second Space press within this toggles flying
    fly: 10.9,           // m/s flying, and while sprinting (double-tap W)
    flySprint: 21.6,
    flyRise: 7.5,        // m/s up with Space, down with Shift
    flyCeiling: 16,      // blocks above the top of the world
    pvp: true,
  };
}

// The whole config for one launch. Pure, so tests can build a host or join config in node.
export function configFor(launch = parseLaunch(''), { debug = false } = {}) {
  const multi = launch.mode !== 'story';
  return {
    launch,
    world: { sx: 256, sy: 80, sz: 256, chunk: 16, sea: 26 },
    player: {
      eye: 1.62, height: 1.8, halfWidth: 0.3,
      walk: 4.3, sprint: 6.2, sneak: 1.7, jump: 8.6, gravity: 26, sprintTapMs: 300,
      reach: 5.5, maxHealth: 20, regenDelay: 5, regenEvery: 3,
    },
    day: { length: 450, start: 0.3 },      // 5 min of day + 2.5 min of night; start = time-of-day fraction at a new world
    render: { pixelRatioMax: 1.25, viewChunks: 7, paint: [9, 23], sketch: [40, 88], fov: 70 },
    // Multiplayer has no night monsters; a client spawns nothing itself (its creatures come from the host).
    // hordeEvery: seconds between two monsters of a horde (the story's fight) while it is short of its number;
    // hordeClear: a horde monster never appears closer than this to a player.
    mobs: { hostileCap: multi ? 0 : 10, passiveCap: launch.mode === 'join' ? 0 : 24, despawnDistance: 80, hordeEvery: 0.3, hordeClear: 6 },
    combat: { attackCooldown: 0.4, reach: 3.5, knockback: 6 },
    // One save per world: the story island and the hosted world never overwrite each other. A client never saves.
    // The story save is v3: story mode v3 (phase 4) changes the island again (the ruined house, the rubble in
    // the mine's doorway, the chests) and the story, so a phase 3 save (v2) is left alone rather than replayed
    // onto a world it no longer fits.
    save: { key: launch.mode === 'host' ? 'memory-game-host-v1' : 'memory-game-save-v3', autosaveSeconds: 30 },
    creative: multi ? creativeRules() : null,
    // net.relay: the relay a page on static hosting (GitHub Pages has no /relay) uses when its URL names none,
    // e.g. 'wss://memory-relay.example.org/relay' (relay/server.js on a small VM). A page served by
    // relay/server.js always keeps its own /relay; null means always this server's /relay.
    net: { relay: null },
    debug,
  };
}

export const CONFIG = configFor(parseLaunch(hasLocation ? location.search : ''), {
  debug: hasLocation && (new URLSearchParams(location.search).has('debug') || location.hash === '#debug'),
});
