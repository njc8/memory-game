// Tunables shared by every module. Change values here, not inside module code.
//
// The page's launch mode comes from the URL, so each mode boots its own world cleanly:
//   ?mode=story (default)                     the island, single player, survival rules
//   ?mode=multiplayer[&name=Sam]              the shared world: one flat creative world that everybody who
//                                             chooses Multiplayer plays in, hosted by the server (server/world.js);
//                                             the name otherwise comes from this browser (the title card asks once)
//   ?mode=parkour[&level=peak]                a parkour level, single player, a timed climb (docs/PHASE5.md);
//                                             the level is a key of src/parkour/levels.js (default the island)
//   optional &relay=wss://... (default: same origin /relay, or net.relay below on static hosting; 'loopback'
//   for same-page tests), read by multiplayer and parkour (its ghosts)
// Links from before the shared world, ?mode=host and ?mode=join&room=ABCD&name=Sam, open it too.
// CONFIG below is resolved once from that URL; node (no location) always gets story mode.
import { levelOf } from './parkour/levels.js';

const hasLocation = typeof location !== 'undefined';

export const MODES = ['story', 'multiplayer', 'parkour'];
// Old launch modes and the mode they open now: there is one shared world, so hosting and joining by code are gone.
export const OLD_MODES = { host: 'multiplayer', join: 'multiplayer' };
// The launch mode that shares a world over the net.
export const isMulti = mode => mode === 'multiplayer';

// URL query string -> { mode, name, relay, level }. Unknown modes fall back to story. A relay means something
// only to the modes that reach the server (multiplayer, and parkour for its ghosts and its leaderboard); a
// level only to parkour (an unknown one is the default level), and is null in every other mode.
export function parseLaunch(search = '') {
  const q = new URLSearchParams(search);
  const raw = String(q.get('mode') || '').trim().toLowerCase();
  const mode = MODES.includes(raw) ? raw : OLD_MODES[raw] || 'story';
  const text = k => { const v = String(q.get(k) || '').trim(); return v || null; };
  return { mode, name: text('name'), relay: mode === 'story' ? null : text('relay'), level: mode === 'parkour' ? levelOf(q.get('level')).key : null };
}

// Flying (src/player/controller.js reads these from config.creative): multiplayer always has them, and the
// parkour mode puts them in config.creative once the trophy gives you wings (src/parkour/parkour.js).
export function flyRules() {
  return {
    flyTapMs: 300,       // a second Space press within this toggles flying
    fly: 10.9,           // m/s flying, and while sprinting (double-tap W)
    flySprint: 21.6,
    flyRise: 7.5,        // m/s up with Space, down with Shift
    flyCeiling: 16,      // blocks above the top of the world
  };
}

// Multiplayer rules, the same on the server and on every page. config.creative is this object in multiplayer
// and null in story; in parkour it is null until the prize, then only flyRules().
function creativeRules() {
  return {
    seed: 20261207,      // every multiplayer world is the same flat world, so a client can build it before connecting
    rememberAll: true,   // every item is remembered at join
    breakTime: 0.12,     // seconds to break any breakable block (blocks that are already quicker stay quicker)
    ...flyRules(),
    pvp: false,          // players cannot hurt each other: strangers share the world. The server's to decide
                         // (relay/server.js --pvp); each page takes it from the welcome.
  };
}

// Parkour rules (docs/PHASE5.md "Lane parkour"): one player on a fixed course, no building, no hurt, no
// monsters, a fixed warm afternoon. null in every other mode. `level` is the level's key (src/parkour/levels.js).
function parkourRules(level) {
  const lv = levelOf(level);
  return {
    level: lv.key,       // which course (src/world/gen-parkour-levels.js builds it)
    seed: 20261224,      // the island's flowers and trees; the course itself never changes with it
    time: lv.time ?? 0.47,   // time of day (core/time.js), held there: a warm afternoon, or the fair's dusk
    bestKey: lv.bestKey, // localStorage: your best time on this level
    room: lv.room,       // the relay's peer room for this level's ghosts
    fall: 4,             // blocks below the current checkpoint's pad that count as a fall
    wipe: 0.5,           // seconds of the paper wipe that takes you back after a fall
    note: 2.4,           // seconds a "Checkpoint 3 of 7" note stays
    touch: 0.15,         // metres: how close the body must come to the trophy to touch it
  };
}

// The whole config for one launch. Pure, so tests can build any mode's config in node.
// server: this config runs the shared world's host (server/world.js) rather than a page, which is always a
// client of it.
export function configFor(launch = parseLaunch(''), { debug = false, server = false } = {}) {
  const multi = isMulti(launch.mode), parkour = launch.mode === 'parkour', client = multi && !server;
  return {
    launch,
    world: { sx: 256, sy: 80, sz: 256, chunk: 16, sea: 26 },
    player: {
      eye: 1.62, height: 1.8, halfWidth: 0.3,
      walk: 4.3, sprint: 6.2, sneak: 1.7, jump: 8.6, gravity: 26, sprintTapMs: 300,
      reach: 5.5, maxHealth: 20, regenDelay: 5, regenEvery: 3,
    },
    day: { length: 450, start: parkour ? parkourRules(launch.level).time : 0.3 },      // 5 min of day + 2.5 min of night; start = time-of-day fraction at a new world
    render: { pixelRatioMax: 1.25, viewChunks: 7, paint: [9, 23], sketch: [40, 88], fov: 70 },
    // Multiplayer has no night monsters; a page spawns nothing itself (its creatures come from the server).
    // hordeEvery: seconds between two monsters of a horde (the story's fight) while it is short of its number;
    // hordeClear: a horde monster never appears closer than this to a player.
    // Parkour has no monsters and no herds: only the few sheep the spawner always lays down by the start.
    mobs: { hostileCap: multi || parkour ? 0 : 10, passiveCap: client || parkour ? 0 : 24, despawnDistance: 80, hordeEvery: 0.3, hordeClear: 6 },
    combat: { attackCooldown: 0.4, reach: 3.5, knockback: 6 },
    // One save per world. A multiplayer page never saves: the shared world lives on the server, which keeps its own.
    // The story save is v4: phase 5 changes the island again (no old house by the yard: chapter 3 builds your
    // own) and the office stretches, so a phase 4 save (v3) is left alone rather than replayed onto a world it
    // no longer fits.
    // Parkour keeps no world at all (only its best time, parkour.bestKey).
    // The shared world's server keeps its own save (server/node.js puts it in a file).
    save: { key: server ? 'memory-game-world-v1' : multi || parkour ? null : 'memory-game-save-v4', autosaveSeconds: 30 },
    creative: multi ? creativeRules() : null,
    parkour: parkour ? parkourRules(launch.level) : null,
    // net.relay: the server a page on static hosting (GitHub Pages has no /relay) reaches when its URL names
    // none: the shared world on Render (render.yaml, service memory-game-world). A page served by
    // relay/server.js itself (npm run serve, or the Render URL) always keeps its own /relay.
    net: { relay: 'wss://memory-game-world.onrender.com/relay' },
    debug,
    server: !!server,
  };
}

export const CONFIG = configFor(parseLaunch(hasLocation ? location.search : ''), {
  debug: hasLocation && (new URLSearchParams(location.search).has('debug') || location.hash === '#debug'),
});
