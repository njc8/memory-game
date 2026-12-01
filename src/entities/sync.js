// Multiplayer sync for the entity manager. Pure JS (node-tested against a fake manager); entities.js wires it.
//
// The host simulates every creature and sends snapshot() at ~10 Hz; a client feeds them to applySnapshot(),
// which mirrors the host's list as puppets (no AI, no physics, no despawn; drawn interpolated, puppet.js).
// Players travel separately (15 Hz `players` message): upsertPlayer / removePlayer keep one model per remote
// player, with the entity id 'player:<playerId>' on every machine, so a client's attackEntity intent names
// the same model on the host.
//
// mgr: { list, get(id), spawn(type, x, y, z, opts), remove(id), localId,
//        fx: { hurt(e), died(e), burst(e), sheared(e), named(e), down(e), up(e) } }   (each fx is optional)
import { TYPES } from './types.js';
import { createTrack, pushSample, cleanName, scarfFor } from './puppet.js';

export const PLAYER_PREFIX = 'player:';
export const playerEntityId = id => PLAYER_PREFIX + id;
export const playerIdOf = entityId => (typeof entityId === 'string' && entityId.startsWith(PLAYER_PREFIX) ? entityId.slice(PLAYER_PREFIX.length) : null);

const r2 = v => Math.round(v * 100) / 100;
const fin = v => typeof v === 'number' && Number.isFinite(v);
const unit = v => (fin(v) ? Math.max(0, Math.min(1, v)) : 0);
const call = (mgr, name, e) => { const f = mgr.fx && mgr.fx[name]; if (f) f(e); };

// The host's creatures as plain data: [{id, type, x, y, z, yaw, health, state, name}] plus wool and shorn
// for sheep, pitch for arrows, leap for spiders (0..1, the crouch and the jump) and swell for blots (0..1),
// with burst: true on a blot that went off, so a client splashes it too. Players are not in it (they have
// their own message).
export function snapshotOf(list) {
  const out = [];
  for (const e of list) {
    if (e.gone || e.type === 'player') continue;
    const p = e.body.pos;
    const s = {
      id: e.id, type: e.type, x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r2(e.yaw || 0),
      health: Math.round((e.health || 0) * 10) / 10, state: e.dying ? 'dying' : e.state, name: e.name || null,
    };
    if (e.type === 'sheep') { s.wool = e.wool; s.shorn = e.shorn > 0; }
    if (e.type === 'arrow') s.pitch = r2(e.pitch || 0);
    if (e.type === 'spider') s.leap = r2(unit(e.leap));
    if (e.type === 'blot') { s.swell = r2(unit(e.swell)); if (e.burst) s.burst = true; }
    out.push(s);
  }
  return out;
}

function asPuppet(e) {
  e.puppet = true;
  if (!e.track) e.track = createTrack();
  return e;
}

// The numbers a client only draws (view.js): how far a spider has crouched, how far a blot has swollen.
function pose(e, s) {
  if (e.type === 'spider') e.leap = unit(s.leap);
  else if (e.type === 'blot') e.swell = unit(s.swell);
}

// Mirror the host's creatures. Anything simulated here goes (a client never runs creatures of its own), new
// ids become puppets, known ones get a new sample, missing ones are removed. Player models are left alone.
export function applyEntities(mgr, list, now) {
  let created = 0, removed = 0;
  for (let i = mgr.list.length - 1; i >= 0; i--) {
    const e = mgr.list[i];
    if (!e.puppet && mgr.remove(e.id)) removed++;
  }
  const seen = new Set();
  for (const s of list || []) {
    if (!s || s.id == null || !TYPES[s.type] || s.type === 'player' || !fin(s.x) || !fin(s.y) || !fin(s.z)) continue;
    seen.add(s.id);
    let e = mgr.get(s.id);
    if (e && e.type !== s.type) { mgr.remove(e.id); removed++; e = null; }
    const yaw = fin(s.yaw) ? s.yaw : 0, pitch = fin(s.pitch) ? s.pitch : 0;
    const name = cleanName(s.name) || null;
    if (!e) {
      if (s.state === 'dying') continue;           // it died before we ever saw it
      e = mgr.spawn(s.type, s.x, s.y, s.z, { id: s.id, puppet: true, yaw, wool: s.wool, name });
      if (!e) continue;
      asPuppet(e);
      created++;
      if (fin(s.health)) e.health = s.health;
      if (s.state) e.state = s.state;
      if (e.type === 'sheep') e.shorn = s.shorn ? 1 : 0;
      e.name = name;
      e.pitch = pitch;
      pose(e, s);
      pushSample(e.track, now, s.x, s.y, s.z, yaw, pitch);
      continue;
    }
    asPuppet(e);
    pushSample(e.track, now, s.x, s.y, s.z, yaw, pitch);
    pose(e, s);
    if (s.state === 'dying') {
      if (!e.dying) {
        e.dying = true; e.dieT = 0; e.health = 0;
        if (s.burst) { e.burst = true; call(mgr, 'burst', e); }     // marked, so its death here throws ink and no paper
        call(mgr, 'died', e);
      }
      continue;
    }
    if (fin(s.health)) {
      if (s.health < e.health - 0.01) call(mgr, 'hurt', e);
      e.health = s.health;
    }
    if (s.state) e.state = s.state;
    if (e.type === 'sheep') {
      if (s.wool) e.wool = s.wool;
      const shorn = !!s.shorn;
      if (shorn && !(e.shorn > 0)) call(mgr, 'sheared', e);
      e.shorn = shorn ? 1 : 0;
    }
    if (name !== (e.name || null)) { e.name = name; call(mgr, 'named', e); }
  }
  for (let i = mgr.list.length - 1; i >= 0; i--) {
    const e = mgr.list[i];
    if (e.puppet && e.type !== 'player' && !seen.has(e.id) && mgr.remove(e.id)) removed++;
  }
  return { created, removed };
}

// One remote player's model: created on first sight, moved by samples, hidden while they are down (health 0)
// or dead) and shown again when they wake. Never a model of the player at this screen. s: {name, x, y, z, yaw,
// pitch, held, health, dead, sneaking} (pos: [x, y, z] or {x, y, z} also works; colour or scarf picks the scarf).
export function upsertPlayerIn(mgr, id, s = {}, now = 0) {
  if (id == null || id === '' || (mgr.localId != null && String(id) === String(mgr.localId))) return null;
  const eid = playerEntityId(id);
  const p = s.pos;
  const x = fin(s.x) ? s.x : Array.isArray(p) ? p[0] : p && p.x;
  const y = fin(s.y) ? s.y : Array.isArray(p) ? p[1] : p && p.y;
  const z = fin(s.z) ? s.z : Array.isArray(p) ? p[2] : p && p.z;
  const placed = fin(x) && fin(y) && fin(z);
  let e = mgr.get(eid), fresh = false;
  if (e && (e.type !== 'player' || !e.puppet)) { mgr.remove(eid); e = null; }
  const scarf = s.colour || s.scarf || null;
  if (!e) {
    if (!placed) return null;
    // The scarf follows the name, not the connection, so someone who reloads keeps their colour.
    const name = cleanName(s.name);
    e = mgr.spawn('player', x, y, z, { id: eid, puppet: true, name: name || 'a friend', playerId: id, scarf: scarf || scarfFor(name || id), yaw: fin(s.yaw) ? s.yaw : 0 });
    if (!e) return null;
    asPuppet(e);
    fresh = true;
  }
  if (fin(s.health) || typeof s.dead === 'boolean') {
    const down = s.dead === true || (fin(s.health) && s.health <= 0);
    if (!fresh && !down && fin(s.health) && s.health < e.health - 0.01) call(mgr, 'hurt', e);
    if (down && !e.hidden) { e.hidden = true; if (!fresh) call(mgr, 'down', e); }
    else if (!down && e.hidden) { e.hidden = false; e.track = createTrack(); call(mgr, 'up', e); }   // wakes where they respawned
    if (fin(s.health)) e.health = s.health;
  }
  if ('sneaking' in s) e.sneaking = !!s.sneaking;
  if (placed) pushSample(e.track, now, x, y, z, fin(s.yaw) ? s.yaw : e.yaw || 0, fin(s.pitch) ? s.pitch : 0);
  if (s.name != null) e.name = cleanName(s.name) || e.name || 'a friend';
  if (scarf) e.scarf = scarf;
  if ('held' in s) e.held = s.held ?? null;
  return e;
}

export function removePlayerIn(mgr, id) {
  return id == null ? false : !!mgr.remove(playerEntityId(id));
}
