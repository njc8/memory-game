// The shared world: the one multiplayer world everybody who chooses Multiplayer plays in. It runs the game's
// own host (src/net/host.js) with no player and no screen of its own: the world, time, authority, items,
// memories and creatures exactly as a page would run them, with a stand-in for the creatures' drawing.
// relay/server.js starts it in its own process (through server/node.js); nothing here needs node, so a test
// page can run it too over the loopback (tests/e2e-modes.eval.js).
//
//   const w = createWorld({ relay, storage, pvp, log })
//   await w.ready              the room is open on the relay
//   w.game                     the game object (game.net is the host)
//   w.save()                   write the world now (also every `saveEvery` seconds while anyone is there,
//                              and when the last player leaves)
//   w.close()                  stop the clock, save, close the room
//   w.info()                   {players, creatures, day, t} for the relay's health check
//
// relay: what createNet takes (relay/server.js's relay.local in the server, 'loopback' on a test page).
// storage: getItem / setItem / removeItem where the save lives (server/node.js: a file), or null: no save.
// The world simulates only while someone is in it; with nobody there it stands still and costs nothing.
import { configFor, parseLaunch } from '../src/config.js';
import { Events } from '../src/core/events.js';
import { World } from '../src/world/world.js';
import { generate } from '../src/world/gen.js';
import { createLight } from '../src/world/light.js';
import { createTime } from '../src/core/time.js';
import { createAuthority } from '../src/core/authority.js';
import { createSave } from '../src/core/save.js';
import { items } from '../src/items/items.js';
import { createMemories } from '../src/items/memories.js';
import { createInventory } from '../src/items/inventory.js';
import { createEntities } from '../src/entities/entities.js';
import { makeBody } from '../src/player/physics.js';
import { createNet } from '../src/net/net.js';
import { WORLD_ROOM } from '../src/net/protocol.js';

export const STEP = 0.05;          // seconds: the simulation's step (20 Hz)

// The creatures' drawing, which needs WebGL, stood in for (as tests/entities-ai.test.js does).
const noView = () => ({
  attach(e) { e.look = { light: [1, 1, 1], ground: e.body.pos.y }; },
  particles: { puff() {}, tufts() {}, dust() {} },
  sync() {},
});

export function createWorld({ relay, storage = null, pvp = false, log = console.log, tickMs = 50, saveEvery = 30, launch = '?mode=multiplayer' } = {}) {
  const say = (...a) => { if (log) log('[world]', ...a); };
  const config = configFor(parseLaunch(launch), { server: true });
  config.creative.pvp = !!pvp;
  const bus = new Events();
  const save = storage ? createSave(config, storage) : { load: () => null, write: () => false, clear() {} };
  let saved = null;
  try { saved = save.load(); } catch (e) { say('could not read the save, starting a new world', e); }
  if (saved && saved.seed !== config.creative.seed) { say('the save grew from another seed; starting a new world'); saved = null; }
  const seed = config.creative.seed;
  let clock = 0;

  // ---- the world, as main.js builds a multiplayer one
  const t0 = Date.now();
  const world = new World(config.world, seed);
  const places = generate(world, seed, { mode: 'flat' }) || { spawn: world.spawn, notes: [] };
  for (const n of places.notes || []) world.notes.set(n.x + ',' + n.y + ',' + n.z, { text: n.text, by: n.by || 'a memory', at: 0, example: true });
  for (const c of places.chests || []) world.setChest(c.x, c.y, c.z, c.items, c.once);
  if (saved) {
    if (saved.edits) world.applyEdits(saved.edits);
    if (saved.notes) { world.notes.clear(); for (const [k, v] of saved.notes) world.notes.set(k, v); }
    if (saved.chests) world.applyChests(saved.chests);
  }
  const time = createTime(config.day);
  if (saved && saved.time) { time.t = saved.time.t; time.day = saved.time.day; }
  const light = createLight(world);
  light.computeAll();
  world.addListener((x, y, z, prev, id) => { light.onBlockChanged(x, y, z, prev, id); });

  const P = config.player;
  const game = {
    config, bus, seed, world, time, light, items, places, save, launch: config.launch,
    mode: 'play', layer: 'game', players: new Map(), localPlayer: null, renderer: null,
    audio: { play() {}, unlock() {} },
    clock: () => clock,
    createInventory,
    makePlayer: (id, name) => ({
      id, name,
      body: makeBody({ halfWidth: P.halfWidth, height: P.height, stepUp: true }),
      yaw: world.spawn.yaw || 0, pitch: 0,
      health: P.maxHealth, maxHealth: P.maxHealth, dead: false, lastHurt: -99, lastAttack: -9, lastRegen: 0,
      unlocked: new Set(items.ITEMS.map(it => it.key)), inventory: createInventory(),
      sprinting: false, sneaking: false, flying: false,
    }),
  };
  game.authority = createAuthority(game);
  game.memories = createMemories(game);
  game.entities = createEntities(game, { view: noView() });
  game.net = createNet(game, { role: 'host', room: WORLD_ROOM, relay });
  const net = game.net;
  say('ready in ' + (Date.now() - t0) + ' ms' + (saved ? ', from the save of ' + new Date(saved.savedAt).toISOString() : ', a new world') + '; fighting ' + (pvp ? 'on' : 'off'));

  // ---- the clock
  let dirty = false, sinceSave = 0, closed = false, failures = 0;
  const here = () => net.players.length;
  bus.on('player:joined', ({ name }) => { dirty = true; say(name + ' came in (' + here() + ' here)'); });
  bus.on('player:left', ({ name }) => {
    say(name + ' left (' + here() + ' here)');
    if (!here()) writeNow();                   // the last one out: keep what they made
  });

  function step(dt) {
    if (here()) {
      clock += dt;
      time.update(dt);
      game.entities.update(dt);
      dirty = true;
    }
    net.update(dt);
  }
  function tick(dt) {
    try {
      for (let n = Math.max(1, Math.ceil(dt / STEP - 1e-9)), i = 0; i < n; i++) step(dt / n);
    } catch (e) { if (failures++ < 8) console.error('[world] a step failed', e); }
    sinceSave += dt;
    if (sinceSave >= saveEvery) { sinceSave = 0; if (dirty) writeNow(); }
  }
  function writeNow() {
    if (!storage) return false;
    const ok = save.write(game);
    if (ok) dirty = false;
    else say('could not write the save');
    return ok;
  }

  let last = Date.now();
  const timer = tickMs > 0 ? setInterval(() => {
    const now = Date.now(), dt = Math.min(1, Math.max(0, (now - last) / 1000));
    last = now;
    tick(dt);
  }, tickMs) : 0;
  if (timer && timer.unref) timer.unref();

  return {
    game, ready: net.ready,
    tick,
    save: writeNow,
    info: () => ({ players: here(), creatures: game.entities.list.length, day: time.day, t: Math.round(time.t * 1000) / 1000 }),
    close() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      writeNow();
      net.close();
      say('closed');
    },
  };
}
