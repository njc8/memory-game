// The game's messages between host and clients (docs/MULTIPLAYER.md, "Protocol"). Pure: no DOM, no
// sockets, safe in node. The transport (transport.js) carries frames; this file says what is inside them.
//
// A text frame's body is a JSON array of messages, each {t, ...}. The one binary frame is the welcome.
//
// client -> host
//   {t:'join', v, name, token}                  once, right after the relay says the client is in the room
//   {t:'intent', seq, m, a}                     an authority call: method name and its arguments (INTENTS below)
//   {t:'state', tp, p:[x,y,z], v:[x,y,z], yaw, pitch, sn, sp}   the client's own body, up to 15 Hz
// host -> client
//   welcome (binary, see encodeWelcome)        seed, mode, rules {pvp}, time, notes, chests, players, entities,
//                                               you + the edits
//   {t:'reject', reason}                        the join was refused ('version')
//   {t:'block', x, y, z, id}                    a cell changed on the host
//   {t:'ev', e, p}                              a bus event the client should replay (EVENTS below); note:changed
//                                               carries the sign's `note`, chest:changed the chest's `chest`
//   {t:'you', ack, tp, health, maxHealth, dead, inventory, unlocked?, pos?, yaw?, pitch?}   only to that player
//   {t:'players', list:[{id, name, x, y, z, yaw, pitch, held, health, dead, sneaking}]}     15 Hz
//   {t:'entities', list:[entity snapshot]}       10 Hz
//   {t:'time', t, day, speed}                    every 5 s
//
// Player ids on the wire: the host's own player is 'host', a client is its relay peer id ('c3'). Each side
// keeps its own player as 'local' in game.players, so ids are translated at the edges (wireIds, localIds).

// The version a join and a welcome carry. A page on another version is turned away in plain words
// ('version') instead of half working. 2: chests (the welcome's `chests`, chestTake / chestPut, chest:*).
export const PROTOCOL = 2;
export const HOST_ID = 'host';
export const LOCAL_ID = 'local';
// The shared world's room on the relay (server/world.js hosts it). Not a four-letter code, so no browser
// that hosts can ever be given it.
export const WORLD_ROOM = 'WORLD';

// Seconds between periodic messages.
export const RATE = { players: 1 / 15, entities: 1 / 10, time: 5, state: 1 / 15, stateIdle: 1 };

// Bus events the host replays on clients. 'all' go to everyone; 'own' only to the player named by the field.
export const EVENTS = {
  all: ['block:broken', 'block:placed', 'note:changed', 'chest:changed', 'chest:taken', 'player:damaged', 'player:died',
    'player:respawned', 'entity:hurt', 'entity:died', 'entity:sheared', 'entity:named'],
  own: { 'item:unlocked': 'id', 'memory:group': 'id', 'hint': 'playerId', 'player:healed': 'id' },
};

// Authority methods a client may ask for (damagePlayer is the host's alone), and the ones the client also
// runs on its own page at once so the game feels instant (client.js); the host never echoes their events
// back to the client that predicted them.
export const INTENTS = ['breakBlock', 'placeBlock', 'attackEntity', 'respawn', 'craft', 'setSlot', 'selectSlot', 'writeNote', 'nameEntity', 'chestTake', 'chestPut'];
export const PREDICTED = ['breakBlock', 'placeBlock', 'respawn', 'craft', 'setSlot', 'selectSlot', 'nameEntity'];

export const PLAYER_NAME_MAX = 20;

export const q2 = v => Math.round(v * 100) / 100;
export const q3 = v => Math.round(v * 1000) / 1000;

// A frame body: messages in, JSON out; JSON in, messages out (anything malformed becomes no messages).
export const pack = msgs => JSON.stringify(msgs);
export function unpack(text) {
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v.filter(m => m && typeof m === 'object' && typeof m.t === 'string') : [];
  } catch (e) { return []; }
}

const ID_FIELDS = ['id', 'by', 'playerId'];
function mapIds(payload, from, to) {
  if (!payload || typeof payload !== 'object') return payload;
  const out = { ...payload };
  for (const k of ID_FIELDS) if (out[k] === from) out[k] = to;
  if (out.source && typeof out.source === 'object' && out.source.by === from) out.source = { ...out.source, by: to };
  return out;
}
// Host side: its own 'local' player is 'host' to everyone else.
export const wireIds = payload => mapIds(payload, LOCAL_ID, HOST_ID);
// Client side: its own wire id is 'local' on its page.
export const localIds = (payload, myId) => mapIds(payload, myId, LOCAL_ID);

// ---------------------------------------------------------------------------------------------- welcome
// Binary layout, little-endian:
//   'MGW1' | u32 json byte length | json (UTF-8) | zero padding to a multiple of 4 | u32 n | idx u32 x n | ids u8 x n
// The JSON part describes itself (and carries PROTOCOL as `v`), so new fields such as `chests` need no new layout.
const MAGIC = [0x4d, 0x47, 0x57, 0x31];

export function encodeWelcome(obj, { idx, ids }) {
  const json = new TextEncoder().encode(JSON.stringify(obj));
  const n = idx.length;
  const head = 8 + json.length, pad = (4 - (head % 4)) % 4;
  const size = head + pad + 4 + n * 4 + n;
  const out = new Uint8Array(size), dv = new DataView(out.buffer);
  out.set(MAGIC, 0);
  dv.setUint32(4, json.length, true);
  out.set(json, 8);
  let o = head + pad;
  dv.setUint32(o, n, true); o += 4;
  for (let i = 0; i < n; i++, o += 4) dv.setUint32(o, idx[i], true);
  out.set(ids.subarray ? ids.subarray(0, n) : ids, o);
  return out;
}

export function decodeWelcome(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 12 || MAGIC.some((v, i) => b[i] !== v)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const jl = dv.getUint32(4, true);
  if (8 + jl > b.length) return null;
  let obj;
  try { obj = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + jl))); } catch (e) { return null; }
  const head = 8 + jl;
  let o = head + ((4 - (head % 4)) % 4);
  if (o + 4 > b.length) return null;
  const n = dv.getUint32(o, true); o += 4;
  if (o + n * 5 > b.length) return null;
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++, o += 4) idx[i] = dv.getUint32(o, true);
  const ids = b.slice(o, o + n);
  return { obj, edits: { idx, ids } };
}

// ---------------------------------------------------------------------------------------------- checks
// An intent argument the host will pass on: plain small values only.
export const okArg = a => a === null || typeof a === 'boolean' || (typeof a === 'number' && Number.isFinite(a)) || (typeof a === 'string' && a.length <= 200);
export const isVec3 = v => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n));
