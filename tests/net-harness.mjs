// A whole game object for node tests of the networking lane: the real world, light, time, authority,
// items, memories and inventory, with small stand-ins for the parts that need a browser (entities keep the
// lane V2 snapshot contract, the renderer only counts remeshing), and `session`: a host and clients talking
// through the real relay or the loopback. Not a test file itself.
import { Events } from '../src/core/events.js';
import { World } from '../src/world/world.js';
import { createTime } from '../src/core/time.js';
import { createAuthority } from '../src/core/authority.js';
import { createLight } from '../src/world/light.js';
import { items } from '../src/items/items.js';
import { createMemories } from '../src/items/memories.js';
import { createInventory } from '../src/items/inventory.js';
import { makeBody } from '../src/player/physics.js';
import { configFor, parseLaunch } from '../src/config.js';
import { BLOCK } from '../src/world/blocks.js';
import { createRelay } from '../relay/server.js';
import { createNet } from '../src/net/net.js';
import { generate } from '../src/world/gen.js';

export const SMALL_WORLD = { sx: 48, sy: 32, sz: 48, chunk: 16, sea: 4 };
export const GROUND = 10;                               // grass at y 10, so players stand at y 11

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function until(fn, ms = 4000, what = '') {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timed out waiting for ' + (what || fn.toString().slice(0, 120)));
    await sleep(5);
  }
}

// A flat test world: deep stone, stone, dirt, grass at GROUND, one tree. Same for every seed.
export function flatWorld(world) {
  for (let z = 0; z < world.sz; z++) for (let x = 0; x < world.sx; x++) {
    world.setRaw(x, 0, z, BLOCK.deep_stone.id);
    for (let y = 1; y < GROUND - 2; y++) world.setRaw(x, y, z, BLOCK.stone.id);
    for (let y = GROUND - 2; y < GROUND; y++) world.setRaw(x, y, z, BLOCK.dirt.id);
    world.setRaw(x, GROUND, z, BLOCK.grass.id);
  }
  for (let y = GROUND + 1; y <= GROUND + 4; y++) world.setRaw(30, y, 30, BLOCK.oak_log.id);
  world.recomputeTops();
  world.spawn = { x: world.sx / 2 + 0.5, y: GROUND + 1, z: world.sz / 2 + 0.5, yaw: 0 };
}

// Lane V2's entity contract, kept tiny: spawn, get, damage (sheep are shorn first, as in lane E), setName,
// snapshot, applySnapshot (keeps the host's ids), upsertPlayer, removePlayer.
export function fakeEntities(game) {
  const list = [], byId = new Map();
  let next = 1;
  const make = (id, type, x, y, z, extra = {}) => {
    const e = { id, type, body: { pos: { x, y, z }, hw: 0.42, h: type === 'player' ? 1.8 : 1.25 }, yaw: 0, health: 8, maxHealth: 8, state: 'idle', name: null, ...extra };
    list.push(e); byId.set(id, e);
    return e;
  };
  const drop = id => { const e = byId.get(id); if (!e) return; byId.delete(id); list.splice(list.indexOf(e), 1); game.bus.emit('entity:removed', { id, type: e.type }); };
  const api = {
    list, byId,
    get: id => byId.get(id) || null,
    spawn(type, x, y, z, opts = {}) { const e = make('e' + next++, type, x, y, z, opts); game.bus.emit('entity:spawned', { id: e.id, type }); return e; },
    remove: drop,
    update() {},
    occupies: () => false,
    raycast: () => null,
    damage(id, amount, { by, dir } = {}) {
      const e = byId.get(id);
      if (!e) return false;
      const p = e.body.pos;
      if (e.type === 'player') {
        if (e.playerId && game.players.has(e.playerId)) game.authority.damagePlayer(e.playerId, amount, { type: 'player', by, dir });
        return true;
      }
      if (e.type === 'sheep' && !e.shorn && by != null && game.players.get(by)) {
        e.shorn = 1;
        game.memories.collect(game.players.get(by), ['wool_white'], { source: 'mob' });
        game.bus.emit('entity:sheared', { id, type: e.type, by, keys: ['wool_white'], x: p.x, y: p.y, z: p.z });
        return true;
      }
      e.health -= amount;
      game.bus.emit('entity:hurt', { id, type: e.type, by, x: p.x, y: p.y, z: p.z });
      if (e.health <= 0) { game.bus.emit('entity:died', { id, type: e.type, by, x: p.x, y: p.y, z: p.z }); drop(id); }
      return true;
    },
    setName(id, name, by) {
      const e = byId.get(id);
      if (!e) return false;
      e.name = name || null;
      game.bus.emit('entity:named', { id, type: e.type, name: e.name, by });
      return true;
    },
    snapshot() {
      return list.map(e => ({ id: e.id, type: e.type, x: e.body.pos.x, y: e.body.pos.y, z: e.body.pos.z, yaw: e.yaw, health: e.health, state: e.state, name: e.name, playerId: e.playerId }));
    },
    applySnapshot(snap) {
      const seen = new Set();
      for (const s of snap) {
        seen.add(s.id);
        const e = byId.get(s.id) || make(s.id, s.type, s.x, s.y, s.z, { puppet: true });
        Object.assign(e.body.pos, { x: s.x, y: s.y, z: s.z });
        e.yaw = s.yaw; e.health = s.health; e.state = s.state; e.name = s.name || null;
      }
      for (const e of list.slice()) if (e.puppet && !seen.has(e.id)) drop(e.id);
      api.snapshots++;
    },
    snapshots: 0,
    upsertPlayer(playerId, d) {
      let e = list.find(x => x.type === 'player' && x.playerId === playerId);
      // Own id space: a client's models must never share an id with the host's creatures (snapshot ids).
      if (!e) e = make('player:' + playerId, 'player', d.x, d.y, d.z, { playerId });
      Object.assign(e.body.pos, { x: d.x, y: d.y, z: d.z });
      Object.assign(e, { yaw: d.yaw, pitch: d.pitch, name: d.name, held: d.held, health: d.health, dead: !!d.dead });
      return e;
    },
    removePlayer(playerId) {
      const e = list.find(x => x.type === 'player' && x.playerId === playerId);
      if (e) drop(e.id);
    },
    playerModel: playerId => list.find(x => x.type === 'player' && x.playerId === playerId) || null,
  };
  return api;
}

// localStorage for node: a Map behind the Storage methods save.js uses.
export function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear(), get size() { return m.size; } };
}
// Puts a fresh memoryStorage in globalThis.localStorage (node's own needs a flag) and returns it.
export function installStorage() {
  const s = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: s, configurable: true, writable: true });
  return s;
}

// mode: 'story' | 'host' (the host's side, as server/world.js) | 'join' (a page in the shared world). Both of
// the last two are multiplayer. Returns a game in 'play' with a local player at spawn, like main.js
// leaves it before it creates game.net (lane M2 creates the net last). player: false leaves out the local
// player (and the renderer), as the shared world's host has none (server/world.js). generated: the real
// flat world at its real size (generate, as main.js and server/world.js build it), for clients of the
// shared world; otherwise a small hand-made one.
export function makeGame({ mode = 'host', name = mode === 'host' ? 'Ada' : 'Sam', room = null, relay = null, world: size = SMALL_WORLD, player = true, generated = false } = {}) {
  const q = mode === 'story' ? '' : '?mode=' + mode + (room ? '&room=' + room : '') + (name ? '&name=' + name : '') + (relay ? '&relay=' + encodeURIComponent(relay) : '');
  const config = configFor(parseLaunch(q), { server: mode === 'host' });      // a host is the server's side; a join, a page
  if (!generated) config.world = { ...size };
  const bus = new Events();
  let clock = 0;
  const seed = config.creative ? config.creative.seed : 1;
  const game = { config, bus, seed, mode: 'play', players: new Map(), localPlayer: null, clock: () => clock };
  game.advance = dt => { clock += dt; };
  game.world = new World(config.world, seed);
  if (generated) {
    const places = generate(game.world, seed, { mode: 'flat' });
    for (const n of (places && places.notes) || []) game.world.notes.set(n.x + ',' + n.y + ',' + n.z, { text: n.text, by: n.by || 'a memory', at: 0, example: true });
    for (const c of (places && places.chests) || []) game.world.setChest(c.x, c.y, c.z, c.items, c.once);
  } else flatWorld(game.world);
  game.time = createTime(config.day);
  game.light = createLight(game.world);
  game.light.computeAll();
  game.items = items;
  game.createInventory = createInventory;
  game.makePlayer = (id, pname) => {
    const P = config.player;
    const p = {
      id, name: pname, body: makeBody({ halfWidth: P.halfWidth, height: P.height, stepUp: true }),
      yaw: 0, pitch: 0, health: P.maxHealth, maxHealth: P.maxHealth, dead: false, lastHurt: -99, lastAttack: -9, lastRegen: 0,
      unlocked: new Set(), inventory: createInventory(), sprinting: false, sneaking: false,
    };
    if (config.creative && config.creative.rememberAll) for (const it of items.ITEMS) p.unlocked.add(it.key);
    return p;
  };
  const remesh = { calls: 0, keys: 0 };
  game.renderer = {
    remesh,
    onBlockChanged(x, y, z, keys) { remesh.calls++; remesh.keys += keys ? keys.length : 0; },
    effects: { burst() {}, popBlock() {}, setBreaking() {}, setHighlight() {} },
    memory: { stamp() {}, toBytes: () => null, fromBytes() {} },
  };
  game.world.addListener((x, y, z, prev, id) => { const keys = game.light.onBlockChanged(x, y, z, prev, id) || []; if (game.renderer) game.renderer.onBlockChanged(x, y, z, keys); });
  game.audio = { played: [], play(n, o) { this.played.push([n, o]); }, unlock() {} };
  game.authority = createAuthority(game);
  game.memories = createMemories(game);
  game.entities = fakeEntities(game);
  if (player) {
    const me = game.makePlayer('local', name || 'You');
    game.players.set(me.id, me);
    game.localPlayer = me;
    game.authority.respawn(me.id);
  } else game.renderer = null;
  // Record every event, for assertions.
  game.events = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (type, payload) => { game.events.push([type, payload]); emit(type, payload); };
  game.saw = (type, pred = () => true) => game.events.some(([t, p]) => t === type && pred(p));
  game.count = (type, pred = () => true) => game.events.filter(([t, p]) => t === type && pred(p)).length;
  return game;
}

// Runs net.update for every game in `games` (an array that may grow) at ~60 Hz until stopped.
export function runLoop(games, dt = 1 / 60) {
  const timer = setInterval(() => {
    for (const g of games) {
      if (!g) continue;
      g.advance(dt);
      g.time.update(dt);
      if (g.net) g.net.update(dt);
    }
  }, dt * 1000);
  return () => clearInterval(timer);
}

// A fresh room for one test: a host page and client pages (real world, light, authority, items) that talk
// through the real relay (relay/server.js on a free port) or, with kind 'loopback', the BroadcastChannel
// transport. Always `await s.end()` in a finally.
export async function session(kind = 'relay') {
  let relay = null, url = 'loopback';
  if (kind === 'relay') {
    relay = createRelay({ port: 0, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
    await relay.listen();
    url = `ws://127.0.0.1:${relay.port}/relay`;
  }
  const games = [];
  const stop = runLoop(games);
  const s = {
    relay, url, games,
    async host(opts = {}) {
      const g = makeGame({ mode: 'host', name: opts.name || 'Ada', player: opts.player !== false });
      if (opts.before) opts.before(g);
      games.push(g);
      // inProcess: hosted inside the relay's own process (relay.local), as the shared world is
      g.net = createNet(g, { role: 'host', room: opts.room, relay: opts.inProcess && relay ? relay.local : url });
      await g.net.ready;
      return g;
    },
    client(name, room, opts = {}) {
      const g = makeGame({ mode: 'join', name, room, generated: !!opts.generated });
      games.push(g);
      g.net = createNet(g, { role: 'client', room, name, relay: url });
      return g;
    },
    async join(name, room, opts) { const g = s.client(name, room, opts); await g.net.ready; return g; },
    async end() {
      stop();
      for (const g of games) if (g.net) g.net.close();
      if (relay) await relay.close();
      await sleep(20);
    },
  };
  return s;
}

// The ground cell `dz` steps in front of a game's own player (yaw 0 faces -z).
export const front = (g, dz = -2) => { const p = g.localPlayer.body.pos; return { x: Math.floor(p.x), y: GROUND, z: Math.floor(p.z) + dz }; };
// Walk a client's body to a point at a believable pace (the host sends back jumps no one could make).
export async function walkTo(g, to) {
  const p = g.localPlayer.body.pos;
  for (;;) {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.01) return;
    const step = Math.min(d, 0.4);
    p.x += dx / d * step; p.z += dz / d * step;
    await sleep(50);
  }
}
export const sameWorld = (a, b) => a.world.data.length === b.world.data.length && a.world.data.every((v, i) => v === b.world.data[i]);
