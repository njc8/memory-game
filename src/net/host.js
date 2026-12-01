// The host's side of a multiplayer game. The host's page runs the real world, time, authority and creatures
// exactly as single player does; this file lets other players into it:
//   - opens a room on the relay and accepts joins (a Player per joiner, made with game.makePlayer)
//   - sends each joiner the welcome: seed, time, notes, chests, players, creatures, its own state, and every edit
//   - runs clients' intents through the real game.authority, with the sender as the acting player
//   - mirrors every world change, the events everyone should see, players (15 Hz), creatures (10 Hz), time
//   - keeps each player's state by name, so someone who reloads keeps their satchel (saved with the world)
// Wire format: protocol.js. The host's own player, when it has one, is 'local' here and 'host' on the wire.
// The shared world (server/world.js) hosts with no player of its own: game.localPlayer is null there, and
// the room holds only the players who joined.
import { PROTOCOL, HOST_ID, LOCAL_ID, RATE, EVENTS, INTENTS, PREDICTED, PLAYER_NAME_MAX, q2, q3, pack, unpack, wireIds, encodeWelcome, okArg, isVec3 } from './protocol.js';
import { connect } from './transport.js';
import { remoteBlockFx } from './fx.js';
import { cleanName } from '../core/authority.js';
import { makeBody } from '../player/physics.js';

const MAX_SAVED = 200;                       // names remembered for returning players
const RETRY_MS = [1000, 2000, 4000, 8000, 10000];
const ROOM_KEY = 'memory-game-room';         // the last room code, asked for again so a printed code keeps working
const HOST_KEY = 'memory-game-host-key';     // this browser's secret: with it the relay gives the code back at once
const INTENT_BURST = 60, INTENT_RATE = 30;   // per player: a short burst, then this many per second
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

export const playerName = raw => cleanName(raw).slice(0, PLAYER_NAME_MAX).trim() || 'a friend';

export function startHost(game, net, { url, room, name }) {
  const { world, bus, config } = game;
  const me = game.localPlayer || null;
  if (me) me.name = name ? playerName(name) : (me.name && me.name !== 'You' ? me.name : 'Host');
  net.name = me ? me.name : null;
  net.id = HOST_ID;

  const peers = new Map();                   // peer id -> { id, name, token, player, seq, tp, dirty, sendPos, sendUnlocked, lastStateAt, bucket, bucketAt }
  const saved = new Map();                   // player name -> state of a player who is not here now
  const out = [];                            // route, message, route, message, ...
  const offs = [];
  let transport = null, retry = 0, retryTimer = 0, closed = false, opened = false;
  let origin = null;                         // the client whose predicted intent is running: its own events are not echoed
  const timers = { players: 0, entities: 0, time: 0 };

  try {
    const s = game.save && game.save.load ? game.save.load() : null;
    if (s && s.players && typeof s.players === 'object') for (const [n, st] of Object.entries(s.players)) if (st && typeof st === 'object') saved.set(n, st);
  } catch (e) { console.warn('[net] could not read saved players', e); }

  // ------------------------------------------------------------------------------------------ sending
  const queue = (route, msg) => { out.push(route, msg); };
  function flush() {
    for (const rec of peers.values()) if (rec.dirty) { rec.dirty = false; queue(rec.id, you(rec)); }
    if (!out.length) return;
    if (transport && opened) {
      for (let i = 0; i < out.length;) {
        const route = out[i], batch = [];
        while (i < out.length && out[i] === route) { batch.push(out[i + 1]); i += 2; }
        transport.send(route, pack(batch));
      }
    }
    out.length = 0;
  }

  const held = p => p.inventory.slots[p.inventory.selected] || null;
  function you(rec, full = false) {
    const p = rec.player;
    const o = { t: 'you', ack: rec.seq, tp: rec.tp, health: p.health, maxHealth: p.maxHealth, dead: !!p.dead, inventory: p.inventory.toJSON() };
    if (full || rec.sendUnlocked) { o.unlocked = [...p.unlocked]; rec.sendUnlocked = false; }
    if (full || rec.sendPos) { const b = p.body.pos; o.pos = [b.x, b.y, b.z]; o.yaw = p.yaw; o.pitch = p.pitch; rec.sendPos = false; }
    return o;
  }

  const entry = (id, p) => {
    const b = p.body.pos;
    return { id, name: p.name, x: q2(b.x), y: q2(b.y), z: q2(b.z), yaw: q3(p.yaw), pitch: q3(p.pitch), held: held(p), health: p.health, dead: !!p.dead, sneaking: !!p.sneaking };
  };
  const playersList = () => [...(me ? [entry(HOST_ID, me)] : []), ...[...peers.values()].map(r => entry(r.id, r.player))];

  function entityList() {
    const ents = game.entities;
    if (!ents) return [];
    const raw = typeof ents.snapshot === 'function' ? ents.snapshot()
      : (ents.list || []).map(e => ({ id: e.id, type: e.type, x: e.body.pos.x, y: e.body.pos.y, z: e.body.pos.z, yaw: e.yaw, health: e.health, state: e.state, name: e.name || null }));
    const list = [];
    for (const s of raw) {
      if (!s || s.type === 'player') continue;           // players travel in their own message
      list.push({ ...s, x: q2(s.x), y: q2(s.y), z: q2(s.z), yaw: q3(s.yaw || 0) });
    }
    return list;
  }

  function upsertModels() {
    const ents = game.entities;
    if (!ents || typeof ents.upsertPlayer !== 'function') return;
    for (const rec of peers.values()) {
      const p = rec.player, b = p.body.pos;
      ents.upsertPlayer(rec.id, { name: p.name, x: b.x, y: b.y, z: b.z, yaw: p.yaw, pitch: p.pitch, held: held(p), health: p.health, dead: !!p.dead, sneaking: !!p.sneaking });
    }
  }

  function refreshPlayers() {
    net.players = [...(me ? [{ id: HOST_ID, name: me.name, me: true, host: true }] : []), ...[...peers.values()].map(r => ({ id: r.id, name: r.name, me: false, host: false }))];
  }

  // ------------------------------------------------------------------------------------------ mirroring
  // What a chest holds as it is right now (a copy: messages are packed later), or null where there is none.
  const shelfOf = (x, y, z) => { const c = world.chestAt(x, y, z); return c ? { items: c.items.slice(), once: !!c.once } : null; };
  offs.push(world.addListener((x, y, z, prev, id) => { if (peers.size) queue('*', { t: 'block', x, y, z, id }); }));

  for (const type of EVENTS.all) {
    offs.push(bus.on(type, p => {
      if (!peers.size || !p) return;
      let payload = wireIds(p);
      if (type === 'note:changed') payload.note = world.notes.get(p.x + ',' + p.y + ',' + p.z) || null;
      if (type === 'chest:changed') payload.chest = shelfOf(p.x, p.y, p.z);
      queue(origin ? '*!' + origin : '*', { t: 'ev', e: type, p: payload });
    }));
  }
  for (const [type, field] of Object.entries(EVENTS.own)) {
    offs.push(bus.on(type, p => {
      const rec = p && peers.get(p[field]);
      if (!rec) return;
      rec.dirty = true;
      if (type === 'item:unlocked') rec.sendUnlocked = true;
      if (origin !== rec.id) queue(rec.id, { t: 'ev', e: type, p: wireIds(p) });
    }));
  }
  const touch = p => { const rec = p && peers.get(p.id); if (rec) rec.dirty = true; };
  for (const type of ['inventory:changed', 'inventory:selected', 'player:damaged', 'player:died']) offs.push(bus.on(type, touch));
  // The authority moved a player (waking up): that client must take the new position, and its older reports are void.
  offs.push(bus.on('player:respawned', p => { const rec = p && peers.get(p.id); if (rec) { rec.dirty = true; rec.sendPos = true; rec.tp++; } }));
  // Someone else's block: their pop, chips and sound on this page too (a host with a screen).
  if (game.renderer) {
    offs.push(bus.on('block:broken', e => { if (e && e.by !== LOCAL_ID) remoteBlockFx(game, e, false); }));
    offs.push(bus.on('block:placed', e => { if (e && e.by !== LOCAL_ID) remoteBlockFx(game, e, true); }));
  }

  // ------------------------------------------------------------------------------------------ players
  function makePlayer(id, pname) {
    let p = null;
    if (typeof game.makePlayer === 'function') { try { p = game.makePlayer(id, pname); } catch (e) { console.error('[net] game.makePlayer failed', e); } }
    if (!p) {
      const P = config.player;
      p = {
        body: makeBody({ halfWidth: P.halfWidth, height: P.height, stepUp: true }), yaw: 0, pitch: 0,
        health: P.maxHealth, maxHealth: P.maxHealth, dead: false, lastHurt: -99, lastAttack: -9, lastRegen: 0,
        unlocked: new Set(), inventory: game.createInventory(), sprinting: false, sneaking: false,
      };
      if (config.creative && config.creative.rememberAll && game.items && game.items.ITEMS) for (const it of game.items.ITEMS) p.unlocked.add(it.key);
    }
    p.id = id; p.name = pname; p.remote = true;
    return p;
  }

  const inside = v => v[0] >= 0 && v[0] <= world.sx && v[2] >= 0 && v[2] <= world.sz && v[1] > -8 && v[1] < world.sy + 64;
  function restore(p, st) {
    if (!st) return;
    const known = k => typeof k === 'string' && (!game.items || !game.items.has || game.items.has(k));
    if (Array.isArray(st.unlocked)) for (const k of st.unlocked) if (known(k)) p.unlocked.add(k);
    if (st.inventory) p.inventory.fromJSON(st.inventory);
    if (st.health > 0) p.health = Math.min(p.maxHealth, st.health);
    if (isVec3(st.pos) && inside(st.pos)) {
      p.body.pos.x = st.pos[0]; p.body.pos.y = st.pos[1]; p.body.pos.z = st.pos[2];
      p.yaw = Number(st.yaw) || 0; p.pitch = Number(st.pitch) || 0;
    }
  }
  function stateOf(p) {
    const b = p.body.pos;
    return {
      unlocked: [...p.unlocked], inventory: p.inventory.toJSON(),
      health: p.dead ? p.maxHealth : p.health, pos: p.dead ? null : [b.x, b.y, b.z], yaw: p.yaw, pitch: p.pitch, seen: Date.now(),
    };
  }

  const nameTaken = n => (!!me && n === me.name) || [...peers.values()].some(r => r.name === n);
  function freeName(n) {
    for (let i = 2; ; i++) { const c = n.slice(0, PLAYER_NAME_MAX - 3).trim() + ' ' + i; if (!nameTaken(c)) return c; }
  }

  function join(peer, m) {
    if (m.v !== PROTOCOL) { transport.send(peer, pack([{ t: 'reject', reason: 'version' }])); transport.kick(peer, 'version'); return; }
    let pname = playerName(m.name);
    const token = typeof m.token === 'string' ? m.token.slice(0, 64) : '';
    const same = [...peers.values()].find(r => r.name === pname);
    if (same && token && same.token === token) { leave(same.id, 'replaced'); transport.kick(same.id, 'replaced'); }   // the same person from a new tab
    else if (nameTaken(pname)) pname = freeName(pname);

    const p = makePlayer(peer, pname);
    game.players.set(peer, p);
    const rec = { id: peer, name: pname, token, player: p, seq: 0, tp: 1, dirty: false, sendPos: false, sendUnlocked: false, lastStateAt: now(), bucket: INTENT_BURST, bucketAt: now() };
    peers.set(peer, rec);
    origin = peer;
    try { game.authority.respawn(peer); } finally { origin = null; }      // at the spawn, with the waking moment's protection
    restore(p, saved.get(pname));
    saved.delete(pname);
    rec.tp = 1; rec.sendPos = false; rec.dirty = false;
    flush();                                 // older news first; the client holds it until the welcome is in
    const welcome = {
      t: 'welcome', v: PROTOCOL, playerId: peer, name: pname, room: net.room, seed: game.seed, mode: 'flat',
      rules: { pvp: !config.creative || config.creative.pvp !== false },
      time: { t: game.time.t, day: game.time.day, speed: game.time.speed ?? 1 },
      notes: [...world.notes.entries()], chests: world.serializeChests(),
      players: playersList(), entities: entityList(), you: you(rec, true),
    };
    transport.send(peer, encodeWelcome(welcome, world.serializeEdits()));
    upsertModels();
    queue('*!' + peer, { t: 'ev', e: 'player:joined', p: { id: peer, name: pname } });
    refreshPlayers();
    bus.emit('player:joined', { id: peer, name: pname });
  }

  function leave(id, why) {
    const rec = peers.get(id);
    if (!rec) return;
    peers.delete(id);
    saved.set(rec.name, stateOf(rec.player));
    if (saved.size > MAX_SAVED) {
      const oldest = [...saved.entries()].sort((a, b) => (a[1].seen || 0) - (b[1].seen || 0))[0];
      if (oldest) saved.delete(oldest[0]);
    }
    game.players.delete(id);
    if (game.entities && typeof game.entities.removePlayer === 'function') game.entities.removePlayer(id);
    queue('*', { t: 'ev', e: 'player:left', p: { id, name: rec.name } });
    refreshPlayers();
    bus.emit('player:left', { id, name: rec.name, reason: why });
  }

  // ------------------------------------------------------------------------------------------ receiving
  function spend(rec) {
    const t = now();
    rec.bucket = Math.min(INTENT_BURST, rec.bucket + (t - rec.bucketAt) * INTENT_RATE);
    rec.bucketAt = t;
    if (rec.bucket < 1) return false;
    rec.bucket -= 1;
    return true;
  }

  function intent(rec, m) {
    if (!INTENTS.includes(m.m) || !Array.isArray(m.a) || m.a.length < 1 || m.a.length > 6 || !m.a.every(okArg)) return;
    if (!spend(rec)) return;
    if (Number.isFinite(m.seq)) rec.seq = Math.max(rec.seq, m.seq);
    rec.dirty = true;                        // every intent is answered with a `you`, which carries the ack
    const fn = game.authority && game.authority[m.m];
    if (typeof fn !== 'function') return;
    const args = m.a.slice();
    args[0] = rec.id;                        // a client only ever acts as itself
    if (m.m === 'attackEntity') {
      if (args[1] === LOCAL_ID) return;
      if (args[1] === HOST_ID) { if (!me) return; args[1] = LOCAL_ID; }
    }
    origin = PREDICTED.includes(m.m) ? rec.id : null;
    let ok = false;
    try { ok = !!fn.apply(game.authority, args); }
    catch (e) { console.warn('[net] ' + m.m + ' from ' + rec.name + ' failed', e); }
    finally { origin = null; }
    // The client already showed this change; tell it how the cells really are, and what the chest there
    // still holds (the client's page dropped the shelf with the block).
    if (!ok && (m.m === 'breakBlock' || m.m === 'placeBlock')) {
      const [, x, y, z] = args;
      if ([x, y, z].every(Number.isInteger)) {
        for (const dy of [0, 1]) if (world.inBounds(x, y + dy, z)) queue(rec.id, { t: 'block', x, y: y + dy, z, id: world.get(x, y + dy, z) });
        const chest = shelfOf(x, y, z);
        if (chest) queue(rec.id, { t: 'ev', e: 'chest:changed', p: { x, y, z, chest } });
      }
    }
  }

  // The client moves its own body. The host keeps it inside the world and refuses jumps no one could make.
  function state(rec, m) {
    if (!isVec3(m.p) || (Number(m.tp) | 0) < rec.tp) return;     // sent before the host last moved this player
    const p = rec.player, b = p.body, t = now();
    const el = Math.min(2, Math.max(0.05, t - rec.lastStateAt));
    const [x, y, z] = m.p;
    if (Math.hypot(x - b.pos.x, z - b.pos.z) > 32 * el + 4 || Math.abs(y - b.pos.y) > 72 * el + 6) {
      rec.tp++; rec.sendPos = true; rec.dirty = true;               // back to where the host last saw them
      return;
    }
    b.pos.x = Math.min(world.sx, Math.max(0, x));
    b.pos.y = Math.min(world.sy + 64, Math.max(-32, y));
    b.pos.z = Math.min(world.sz, Math.max(0, z));
    if (isVec3(m.v)) { b.vel.x = m.v[0]; b.vel.y = m.v[1]; b.vel.z = m.v[2]; }
    if (Number.isFinite(m.yaw)) p.yaw = m.yaw;
    if (Number.isFinite(m.pitch)) p.pitch = Math.max(-1.6, Math.min(1.6, m.pitch));
    p.sneaking = !!m.sn; p.sprinting = !!m.sp;
    rec.lastStateAt = t;
  }

  function receive(from, data) {
    if (typeof data !== 'string') return;                          // clients only send text
    for (const m of unpack(data)) {
      try {
        const rec = peers.get(from);
        if (m.t === 'join') { if (!rec) join(from, m); }
        else if (rec && m.t === 'intent') intent(rec, m);
        else if (rec && m.t === 'state') state(rec, m);
      } catch (e) { console.warn('[net] a message from ' + from + ' failed', e); }
    }
    flush();                                 // answer at once, even if this tab's frames are throttled
  }

  // ------------------------------------------------------------------------------------------ the room
  function storedRoom() { try { return localStorage.getItem(ROOM_KEY); } catch (e) { return null; } }
  function storeRoom(code) { try { localStorage.setItem(ROOM_KEY, code); } catch (e) { /* no storage */ } }
  const hostKey = (() => {
    const fresh = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
    try { let k = localStorage.getItem(HOST_KEY); if (!k) { k = fresh; localStorage.setItem(HOST_KEY, k); } return k; } catch (e) { return fresh; }
  })();

  function open() {
    clearTimeout(retryTimer);
    if (closed) return;
    const t = connect({ relay: url, role: 'host', room: net.room || room || storedRoom(), key: hostKey }, (type, info) => {
      if (closed || t !== transport) return;
      if (type === 'room') {
        opened = true; retry = 0;
        net.room = info.room;
        storeRoom(info.room);
        refreshPlayers();
        net.setStatus('open');
        net.resolveReady(net);
      } else if (type === 'close') { leave(info.peer, 'left'); flush(); }
      else if (type === 'message') receive(info.from, info.data);
      else if (type === 'closed') lost(info.reason);
    });
    transport = t;
  }

  function lost(reason) {
    opened = false;
    transport = null;
    for (const id of [...peers.keys()]) leave(id, 'lost');
    out.length = 0;
    if (reason === 'replaced') {                // this memory was opened again from another tab: let it be
      closed = true;
      for (const off of offs) off();
      net.setStatus('closed', 'replaced');
      return;
    }
    net.setStatus('reconnecting', reason);
    retryTimer = setTimeout(open, RETRY_MS[Math.min(retry++, RETRY_MS.length - 1)]);
  }

  function regen() {
    const P = config.player, c = game.clock();
    for (const rec of peers.values()) {
      const p = rec.player;
      if (p.dead || p.health >= p.maxHealth || c - p.lastHurt <= P.regenDelay || c - (p.lastRegen || 0) <= P.regenEvery) continue;
      p.health = Math.min(p.maxHealth, p.health + 1); p.lastRegen = c;
      bus.emit('player:healed', { id: p.id, health: p.health });
    }
  }

  open();
  refreshPlayers();

  return {
    update(dt) {
      if (!opened || !peers.size) { out.length = 0; return; }
      regen();
      if ((timers.players += dt) >= RATE.players) { timers.players = 0; queue('*', { t: 'players', list: playersList() }); upsertModels(); }
      if ((timers.entities += dt) >= RATE.entities) { timers.entities = 0; queue('*', { t: 'entities', list: entityList() }); }
      if ((timers.time += dt) >= RATE.time) { timers.time = 0; queue('*', { t: 'time', t: game.time.t, day: game.time.day, speed: game.time.speed ?? 1 }); }
      flush();
    },
    close() {
      if (closed) return;
      for (const id of [...peers.keys()]) leave(id, 'closed');
      closed = true;
      clearTimeout(retryTimer);
      for (const off of offs) off();
      if (transport) transport.close();
      transport = null;
      net.setStatus('closed');
    },
    // Every player's state by name, for the host's save (save.js); the host's own player is saved as usual.
    playerStates() {
      const o = {};
      for (const [n, st] of saved) o[n] = st;
      for (const rec of peers.values()) o[rec.name] = stateOf(rec.player);
      return o;
    },
    get peers() { return peers; },
  };
}
