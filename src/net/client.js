// A client's side of a multiplayer game. main.js builds the same flat world from the fixed seed
// (config.creative.seed) and creates game.net last; then this file:
//   - puts a proxy in game.authority. Each call becomes an intent to the host. Breaking, placing, crafting,
//     satchel moves, waking up and naming also run at once on this page through the real authority main.js
//     made, so the game feels instant; the host's answer (blocks, `you`) corrects anything it refused.
//     Words on signs and chests are the host's alone: asked for here, shown when the host says so.
//   - joins the room, and on the welcome bulk-loads the host's edits (applyEdits, light.computeAll, a full
//     remesh) and takes its notes and chests before net.ready resolves; block messages that arrive earlier
//     wait for it
//   - applies blocks through world.set (lighting and meshing follow), replays the host's events on this
//     page's bus with this player's id as 'local', shows other players with entities.upsertPlayer /
//     removePlayer and creatures with entities.applySnapshot
//   - streams its own body (15 Hz while moving), and reconnects by itself when the connection drops; with
//     keepTrying (the shared world) it never gives up on a connection that does not come or that drops,
//     since the server may be asleep and takes a while to wake; only a refusal (version, full, replaced) ends it
//   - takes the world's rules from the welcome (rules.pvp: whether players can hurt each other)
// Wire format: protocol.js.
import { PROTOCOL, HOST_ID, LOCAL_ID, RATE, PREDICTED, q2, q3, pack, unpack, localIds, decodeWelcome, isVec3 } from './protocol.js';
import { connect } from './transport.js';
import { remoteBlockFx } from './fx.js';
import { knockback } from '../core/authority.js';
import { BLOCKS } from '../world/blocks.js';
import { CHEST_SLOTS } from '../world/world.js';

const RETRY_MS = [500, 1000, 2000, 3000, 5000];
const FINAL = ['full', 'bad-request', 'version', 'replaced'];   // reasons a keepTrying client still stops for
const GIVE_UP_MS = 90000;          // a host reloading its page comes back within this
const TOKEN_KEY = 'memory-game-player';
const BULK = 512;                  // a resync with more changed cells than this relights the whole world at once

export function startClient(game, net, { url, room, name, keepTrying = false }) {
  const { world, bus, config } = game;
  const me = game.localPlayer;
  const local = game.authority;    // the real authority: it runs this page's predictions
  const token = playerToken();
  let transport = null, closed = false, welcomed = false, inRoom = false;
  let myId = null, seq = 0, respawnSeq = 0, tp = 0;
  let lostAt = 0, retry = 0, retryTimer = 0;
  let stateTimer = 0, idleTimer = 0, lastState = '';
  let remote = new Set();          // wire ids of the other players shown as models
  const early = [];                // block messages that came before the welcome
  const pending = new Map();       // world index -> { prev, seq }: cells this page changed ahead of the host
  const warned = new Set();
  const warnOnce = (k, ...a) => { if (!warned.has(k)) { warned.add(k); console.warn(...a); } };

  // ---------------------------------------------------------------------------------------- the proxy
  const canAct = () => welcomed && inRoom && net.status === 'open';
  function intent(m, a) {
    seq++;
    if (m === 'respawn') respawnSeq = seq;
    if (transport) transport.send(HOST_ID, pack([{ t: 'intent', seq, m, a }]));
    return seq;
  }
  // The cells a break or place may change: the cell and the one above it (a flower or torch goes with it).
  function cellsAt(x, y, z) {
    const list = [];
    for (const dy of [0, 1]) if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && world.inBounds(x, y + dy, z)) {
      const i = world.index(x, y + dy, z);
      list.push([i, world.data[i]]);
    }
    return list;
  }

  const proxy = {};
  for (const m of PREDICTED) {
    proxy[m] = (pid, ...rest) => {
      if (pid !== me.id) return false;
      if (!canAct() && m !== 'respawn') return false;
      const cells = m === 'breakBlock' || m === 'placeBlock' ? cellsAt(rest[0], rest[1], rest[2]) : null;
      const fn = local && local[m];
      const ok = typeof fn === 'function' ? !!fn.call(local, pid, ...rest) : true;
      if (!ok || !canAct()) return ok;
      const s = intent(m, [pid, ...rest]);
      if (cells) {
        for (const [i, prev] of cells) {
          const had = pending.get(i);
          if (had) had.seq = s;
          else if (world.data[i] !== prev) pending.set(i, { prev, seq: s });
        }
      }
      return true;
    };
  }
  proxy.attackEntity = (pid, entityId) => {
    if (pid !== me.id || !canAct() || me.dead) return false;
    const now = game.clock();
    if (now - (me.lastAttack || -9) < config.combat.attackCooldown) return false;
    const e = game.entities && typeof game.entities.get === 'function' ? game.entities.get(entityId) : null;
    // Another player's model is hit by their player id; a creature by the host's id for it.
    const target = e && e.type === 'player' ? e.playerId : (e && (e.netId || e.remoteId)) || entityId;
    if (target == null || target === myId) return false;
    me.lastAttack = now;
    intent('attackEntity', [pid, target]);
    return true;
  };
  proxy.writeNote = (pid, x, y, z, text) => {
    if (pid !== me.id || !canAct() || BLOCKS[world.get(x, y, z)].key !== 'sign') return false;
    intent('writeNote', [pid, x, y, z, String(text == null ? '' : text).slice(0, 200)]);
    return true;
  };
  // Chests are the host's: a take or a leave is asked for, and comes back to everyone as chest:changed and
  // chest:taken (and to this player as `you`: the satchel). A click that cannot work is refused here at once.
  const chestHere = (pid, x, y, z) => pid === me.id && canAct() && !me.dead
    && Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && BLOCKS[world.get(x, y, z)].key === 'chest';
  proxy.chestTake = (pid, x, y, z, key) => {
    const chest = chestHere(pid, x, y, z) ? world.chestAt(x, y, z) : null;
    if (!chest || !chest.items.includes(key)) return false;
    intent('chestTake', [pid, x, y, z, key]);
    return true;
  };
  proxy.chestPut = (pid, x, y, z, key) => {
    if (!chestHere(pid, x, y, z) || !me.inventory.has(key)) return false;
    const chest = world.chestAt(x, y, z);
    if (chest && (chest.items.includes(key) || chest.items.length >= CHEST_SLOTS)) return false;
    intent('chestPut', [pid, x, y, z, key]);
    return true;
  };
  proxy.damagePlayer = () => false;          // only the host hurts players
  for (const k of Object.keys(local || {})) {
    if (typeof local[k] === 'function' && !proxy[k]) proxy[k] = () => { warnOnce(k, '[net] authority.' + k + ' does not reach the host yet'); return false; };
  }
  game.authority = proxy;
  net.authority = proxy;

  // ---------------------------------------------------------------------------------------- applying
  function setIndex(i, id) {
    const sx = world.sx, sz = world.sz;
    world.set(i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, id, { by: 'net' });
  }
  function setBlock(m) {
    if (![m.x, m.y, m.z, m.id].every(Number.isInteger) || !world.inBounds(m.x, m.y, m.z) || !BLOCKS[m.id]) return;
    world.set(m.x, m.y, m.z, m.id, { by: 'net' });
  }

  function remeshAll() {
    const r = game.renderer;
    if (!r) return;
    if (typeof r.remeshAll === 'function') { r.remeshAll(); return; }
    const keys = [];
    for (let cz = 0; cz < world.cz; cz++) for (let cx = 0; cx < world.cx; cx++) keys.push(world.chunkKey(cx, cz));
    if (typeof r.onBlockChanged === 'function') r.onBlockChanged(0, 0, 0, keys);
  }
  function bulkLoad(edits) {
    world.applyEdits(edits);
    try { game.light.computeAll(); } catch (e) { console.error('[net] relighting the world failed', e); }
    remeshAll();
  }
  // Back after a drop: undo what this page did that the host never confirmed, then take the host's cells.
  function resync(edits) {
    for (const [i, c] of pending) setIndex(i, c.prev);
    pending.clear();
    const { idx, ids } = edits;
    let diff = 0;
    for (let n = 0; n < idx.length; n++) if (world.data[idx[n]] !== ids[n]) diff++;
    if (diff > BULK) bulkLoad(edits);
    else for (let n = 0; n < idx.length; n++) if (world.data[idx[n]] !== ids[n]) setIndex(idx[n], ids[n]);
  }

  function applyNotes(list) {
    const before = new Set(world.notes.keys());
    world.notes.clear();
    for (const e of Array.isArray(list) ? list : []) if (Array.isArray(e) && typeof e[0] === 'string') world.notes.set(e[0], e[1]);
    for (const k of new Set([...before, ...world.notes.keys()])) {
      const [x, y, z] = k.split(',').map(Number), n = world.notes.get(k);
      bus.emit('note:changed', { x, y, z, text: n ? n.text : '', by: n ? n.by : null });
    }
  }

  // Every chest as the host has it (the welcome). Open chest screens hear about each one that may differ.
  function applyChests(list) {
    const before = new Set(world.chests.keys());
    world.applyChests(list);
    for (const k of new Set([...before, ...world.chests.keys()])) {
      const [x, y, z] = k.split(',').map(Number);
      bus.emit('chest:changed', { x, y, z });
    }
  }

  function applyTime(o) {
    if (!o) return;
    if (Number.isFinite(o.t)) game.time.t = o.t;
    if (Number.isFinite(o.day)) game.time.day = o.day;
    if (Number.isFinite(o.speed)) game.time.speed = o.speed;
  }

  function applyYou(o, force) {
    if (!o) return;
    if (isVec3(o.pos) && (force || o.tp > tp)) {
      const b = me.body;
      b.pos.x = o.pos[0]; b.pos.y = o.pos[1]; b.pos.z = o.pos[2];
      b.vel.x = b.vel.y = b.vel.z = 0;
      if (Number.isFinite(o.yaw)) me.yaw = o.yaw;
      if (Number.isFinite(o.pitch)) me.pitch = o.pitch;
    }
    if (Number.isFinite(o.tp)) tp = force ? o.tp : Math.max(tp, o.tp);
    const ack = Number(o.ack) || 0;
    for (const [i, c] of pending) if (c.seq <= ack) pending.delete(i);
    // While intents are still on their way the host's satchel is behind this page's; wait for the last answer.
    if (force || ack >= seq) {
      if (Array.isArray(o.unlocked)) { me.unlocked.clear(); for (const k of o.unlocked) me.unlocked.add(k); }
      if (o.inventory) {
        const slots = me.inventory.slots.join('|'), sel = me.inventory.selected;
        me.inventory.fromJSON(o.inventory);
        if (me.inventory.slots.join('|') !== slots) bus.emit('inventory:changed', { id: LOCAL_ID });
        if (me.inventory.selected !== sel) bus.emit('inventory:selected', { id: LOCAL_ID, slot: me.inventory.selected });
      }
    }
    if (force || ack >= respawnSeq) {
      if (Number.isFinite(o.maxHealth)) me.maxHealth = o.maxHealth;
      if (Number.isFinite(o.health)) me.health = o.health;
      if (typeof o.dead === 'boolean') me.dead = o.dead;
    }
  }

  function applyPlayers(list) {
    if (!Array.isArray(list)) return;
    const ents = game.entities, seen = new Set();
    const canShow = ents && typeof ents.upsertPlayer === 'function';
    if (!canShow) warnOnce('upsert', '[net] entities.upsertPlayer is missing: other players are not drawn');
    for (const s of list) {
      if (!s || typeof s.id !== 'string' || s.id === myId) continue;
      seen.add(s.id);
      if (canShow) ents.upsertPlayer(s.id, { name: s.name, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, held: s.held, health: s.health, dead: !!s.dead, sneaking: !!s.sneaking });
    }
    for (const id of remote) if (!seen.has(id) && ents && typeof ents.removePlayer === 'function') ents.removePlayer(id);
    remote = seen;
    net.players = list.filter(s => s && typeof s.id === 'string').map(s => ({ id: s.id, name: s.name, me: s.id === myId, host: s.id === HOST_ID }));
  }

  function applyEntities(list) {
    const ents = game.entities;
    if (!Array.isArray(list) || !ents) return;
    if (typeof ents.applySnapshot !== 'function') { warnOnce('snap', '[net] entities.applySnapshot is missing: creatures are not shown'); return; }
    ents.applySnapshot(list);
  }

  // A bus event from the host, replayed here as if it happened on this page.
  function replay(type, raw) {
    if (typeof type !== 'string' || !raw || typeof raw !== 'object') return;
    const p = localIds(raw, myId);
    if (type === 'note:changed') {
      const key = p.x + ',' + p.y + ',' + p.z;
      if (p.note && p.note.text) world.notes.set(key, p.note); else world.notes.delete(key);
      delete p.note;
    } else if (type === 'chest:changed') {
      if (![p.x, p.y, p.z].every(Number.isInteger)) return;
      if (p.chest && typeof p.chest === 'object') world.setChest(p.x, p.y, p.z, p.chest.items, p.chest.once);
      else world.chests.delete(p.x + ',' + p.y + ',' + p.z);
      delete p.chest;
    } else if (p.id === LOCAL_ID && type === 'player:damaged') {
      me.health = Math.max(0, me.health - (Number(p.amount) || 0));
      me.lastHurt = game.clock();
      knockback(me, p.source && p.source.dir);            // this page moves this body, so it takes the shove
    } else if (p.id === LOCAL_ID && type === 'player:died') { me.dead = true; me.health = 0; }
    else if (p.id === LOCAL_ID && type === 'player:respawned') { me.dead = false; me.health = me.maxHealth; }
    else if (type === 'player:healed' && p.id === LOCAL_ID && Number.isFinite(p.health)) me.health = p.health;
    else if (type === 'player:left') {
      remote.delete(p.id);
      if (game.entities && typeof game.entities.removePlayer === 'function') game.entities.removePlayer(p.id);
      net.players = net.players.filter(x => x.id !== p.id);
    } else if (type === 'player:joined') {
      if (!net.players.some(x => x.id === p.id)) net.players = [...net.players, { id: p.id, name: p.name, me: false, host: false }];
    } else if ((type === 'block:broken' || type === 'block:placed') && p.by !== LOCAL_ID) remoteBlockFx(game, p, type === 'block:placed');
    bus.emit(type, p);
  }

  function welcome(obj, edits) {
    if (!obj || obj.t !== 'welcome') return;
    if (obj.v !== PROTOCOL) { fail('version'); return; }
    if (obj.seed !== game.seed) { fail('world-mismatch'); return; }
    myId = obj.playerId;
    net.id = myId;
    if (obj.rules && typeof obj.rules.pvp === 'boolean' && config.creative) config.creative.pvp = obj.rules.pvp;
    net.room = obj.room || net.room;
    if (obj.name) { me.name = obj.name; net.name = obj.name; }
    if (!welcomed) bulkLoad(edits); else resync(edits);
    applyNotes(obj.notes);
    applyChests(obj.chests);
    applyTime(obj.time);
    applyYou(obj.you, true);
    seq = respawnSeq = 0;
    applyPlayers(obj.players);
    applyEntities(obj.entities);
    inRoom = true;
    for (const m of early.splice(0)) setBlock(m);
    const first = !welcomed;
    welcomed = true; lostAt = 0; retry = 0;
    net.setStatus('open');
    bus.emit('inventory:changed', { id: LOCAL_ID });
    bus.emit('inventory:selected', { id: LOCAL_ID, slot: me.inventory.selected });
    if (first) net.resolveReady(net);
  }

  function receive(data) {
    if (typeof data !== 'string') {
      const w = decodeWelcome(data);
      if (w) welcome(w.obj, w.edits);
      return;
    }
    for (const m of unpack(data)) {
      try {
        if (m.t === 'block') { if (inRoom) setBlock(m); else early.push(m); }
        else if (m.t === 'reject') fail(String(m.reason || 'version'));
        else if (!inRoom) continue;                        // the welcome carries newer copies of everything else
        else if (m.t === 'ev') replay(m.e, m.p);
        else if (m.t === 'you') applyYou(m, false);
        else if (m.t === 'players') applyPlayers(m.list);
        else if (m.t === 'entities') applyEntities(m.list);
        else if (m.t === 'time') applyTime(m);
      } catch (e) { console.warn('[net] a message from the host failed', m && m.t, e); }
    }
  }

  // ---------------------------------------------------------------------------------------- connection
  function open() {
    clearTimeout(retryTimer);
    if (closed) return;
    inRoom = false;
    early.length = 0;
    if (!welcomed) net.setStatus('connecting');
    const t = connect({ relay: url, role: 'client', room }, (type, info) => {
      if (closed || t !== transport) return;
      if (type === 'joined') {
        if (!welcomed) net.setStatus('joining');
        t.send(HOST_ID, pack([{ t: 'join', v: PROTOCOL, name, token }]));
      } else if (type === 'message') receive(info.data);
      else if (type === 'closed') dropped(info.reason);
    });
    transport = t;
  }

  function dropped(reason) {
    transport = null;
    inRoom = false;
    if (keepTrying) {
      if (FINAL.includes(reason)) { fail(reason); return; }
      retry++;
      net.setStatus(welcomed ? 'reconnecting' : 'connecting', reason);
      retryTimer = setTimeout(open, RETRY_MS[Math.min(retry, RETRY_MS.length) - 1]);
      return;
    }
    if (!welcomed) {
      // Not in yet: a wrong code or a full room is final; a network hiccup gets a few more tries.
      if (['no-room', 'full', 'bad-request', 'version', 'replaced'].includes(reason) || ++retry > 3) { fail(reason); return; }
    } else {
      if (['replaced', 'version', 'bad-request'].includes(reason)) { fail(reason); return; }
      if (!lostAt) { lostAt = Date.now(); retry = 0; }
      if (Date.now() - lostAt > GIVE_UP_MS) { fail(reason === 'no-room' ? 'host-left' : reason); return; }
      retry++;
    }
    net.setStatus('reconnecting', reason);
    retryTimer = setTimeout(open, RETRY_MS[Math.min(retry, RETRY_MS.length) - 1] || RETRY_MS[0]);
  }

  function fail(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(retryTimer);
    if (transport) transport.close();
    transport = null;
    inRoom = false;
    net.setStatus(welcomed ? 'closed' : 'error', reason);
    if (!welcomed) net.rejectReady(reason);
  }

  open();

  return {
    update(dt) {
      if (!inRoom || !transport) return;
      stateTimer += dt; idleTimer += dt;
      if (stateTimer < RATE.state) return;
      stateTimer = 0;
      const b = me.body;
      const s = { t: 'state', tp, p: [q2(b.pos.x), q2(b.pos.y), q2(b.pos.z)], v: [q2(b.vel.x), q2(b.vel.y), q2(b.vel.z)], yaw: q3(me.yaw), pitch: q3(me.pitch), sn: !!me.sneaking, sp: !!me.sprinting };
      const key = s.tp + '|' + s.p.join() + '|' + s.yaw + '|' + s.pitch + '|' + s.sn + s.sp;
      if (key === lastState && idleTimer < RATE.stateIdle) return;          // standing still: once a second
      lastState = key; idleTimer = 0;
      transport.send(HOST_ID, pack([s]));
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(retryTimer);
      if (transport) transport.close();
      transport = null;
      inRoom = false;
      const ents = game.entities;
      if (ents && typeof ents.removePlayer === 'function') for (const id of remote) ents.removePlayer(id);
      remote.clear();
      net.setStatus('closed');
      if (!welcomed) net.rejectReady('closed');
    },
    get pending() { return pending; },
  };
}

function playerToken() {
  const fresh = () => Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
  try {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t) { t = fresh(); localStorage.setItem(TOKEN_KEY, t); }
    return t;
  } catch (e) { return fresh(); }
}
