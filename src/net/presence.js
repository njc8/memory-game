// Presence: who else is here, where, and how far they got, over a relay peer room (docs/MULTIPLAYER.md
// "Peer rooms"). No host and no authority: every page sends its own small state to everyone in the room and
// keeps everyone else's. The parkour mode uses it to draw other climbers as ghosts (src/parkour/ghosts.js).
// Pure JS with a socket seam, so node tests drive it with a fake (tests/presence-*.test.js).
//
// createPresence({ url, room, name, now, connect, log }) -> presence
//   url      the relay's WebSocket URL (ws://host/relay), or null: no relay, nothing is ever sent or kept
//   room     the peer room ('PARKOUR')
//   name     shown over your ghost on the other pages (send() can change it)
//   now      a clock in milliseconds (performance.now in the page); every timer here runs on it from update()
//   connect  (fullUrl, {open, message(text), close()}) -> {send(text) -> bool, close()}: the socket seam
//   log      where the one quiet warning goes (console)
//
// presence.send(state)   your state {name, x, y, z, yaw, pitch, cp, done, best, time}: kept, and sent from
//                        update() at most every RATE ms while it changes, and every KEEP_ALIVE ms when it does not
// presence.update(dt)    every frame: sends, drops peers silent for TIMEOUT ms, reconnects with backoff
// presence.peers         Map<peer id, {id, name, x, y, z, yaw, pitch, cp, done, best, time, t, track}>
//                        t: when it was last heard (ms, on `now`); track: a puppet.js track of where it was
//                        (sample it with sampleTrack(track, now() / 1000, out) for smooth movement)
// presence.status        'off' (no relay) | 'connecting' | 'open' | 'waiting' (to reconnect) | 'closed'
// presence.close()       for good: the socket closes and nothing reconnects
//
// It never throws, and with no relay (url null) it costs a property read per frame.
import { createTrack, pushSample, cleanName } from '../entities/puppet.js';

export const RATE = 100;            // ms between two sends while you move (10 Hz)
export const KEEP_ALIVE = 2000;     // ms between two sends while you stand still
export const TIMEOUT = 5000;        // ms of silence after which a peer is gone
export const BACKOFF = [1000, 30000];   // ms before the first retry, and the most it grows to (doubling)
export const STEADY = 10000;        // ms a connection must stay open before the backoff starts again from the first
export const MAX_FRAME = 2048;      // bytes: a bigger state is not a climber's
export const MAX_PEERS = 64;        // a room never keeps more than this many others
const LIMIT = 4096;                 // |coordinate| beyond this is nonsense

const fin = v => typeof v === 'number' && Number.isFinite(v);
const r2 = v => Math.round(v * 100) / 100;
const r1 = v => Math.round(v * 10) / 10;
const TAU = Math.PI * 2;
const wrap = a => { a %= TAU; if (a > Math.PI) a -= TAU; else if (a <= -Math.PI) a += TAU; return a; };

// ------------------------------------------------------------------------------------------- the wire
// One state as a text body: short keys, two decimals. `t` is the sender's clock (ms) when it was sent, so
// the receiver can place the samples on a steady timeline whatever the network does to their arrival.
export function encodeState(s, t) {
  const o = {
    v: 1, n: cleanName(s.name) || '',
    x: r2(s.x), y: r2(s.y), z: r2(s.z), yw: r2(wrap(s.yaw || 0)), pt: r2(s.pitch || 0),
    cp: s.cp | 0, d: s.done ? 1 : 0,
  };
  if (fin(s.best) && s.best > 0) o.b = r1(s.best);
  if (s.done && fin(s.time) && s.time > 0) o.tm = r1(s.time);
  if (fin(t)) o.t = Math.round(t);
  return JSON.stringify(o);
}

// A body from someone else -> a clean state, or null when it is not one. Never trusts a field.
export function decodeState(text) {
  if (typeof text !== 'string' || text.length > MAX_FRAME) return null;
  let o;
  try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || typeof o !== 'object' || o.v !== 1) return null;
  if (![o.x, o.y, o.z].every(v => fin(v) && Math.abs(v) < LIMIT)) return null;
  const cp = fin(o.cp) ? Math.max(0, Math.min(99, Math.round(o.cp))) : 0;
  return {
    name: cleanName(o.n) || '',
    x: o.x, y: o.y, z: o.z,
    yaw: fin(o.yw) ? wrap(o.yw) : 0,
    pitch: fin(o.pt) ? Math.max(-1.6, Math.min(1.6, o.pt)) : 0,
    cp, done: o.d === 1 || o.d === true,
    best: fin(o.b) && o.b > 0 && o.b < 360000 ? o.b : null,
    time: fin(o.tm) && o.tm > 0 && o.tm < 360000 ? o.tm : null,
    t: fin(o.t) ? o.t : null,
  };
}

// The relay's peer-room framing (relay/server.js): a text frame "<route>\n<body>". We send on route '*'
// (everyone else in the room); we hear "<peer id>\n<body>" from a peer and "@\n<json>" for the relay's notices.
export const peerQuery = room => 'role=peer&room=' + encodeURIComponent(room);
export const frameOut = body => '*\n' + body;
export function frameIn(raw) {
  if (typeof raw !== 'string') return null;
  const nl = raw.indexOf('\n');
  if (nl <= 0) return null;
  const route = raw.slice(0, nl), body = raw.slice(nl + 1);
  if (route !== '@') return { from: route, body };
  let n = null;
  try { n = JSON.parse(body); } catch (e) { return null; }
  return n && typeof n === 'object' ? { notice: n } : null;
}

// The browser's socket, behind the seam. Binary frames are not ours: ignored.
export function wsConnect(url, on) {
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => on.open();
  ws.onmessage = ev => { if (typeof ev.data === 'string') on.message(ev.data); };
  ws.onerror = () => {};                               // a close always follows
  ws.onclose = () => on.close();
  return {
    send(text) { if (ws.readyState !== 1) return false; ws.send(text); return true; },
    close() { ws.onclose = null; try { ws.close(1000); } catch (e) { /* already closed */ } },
  };
}

// ------------------------------------------------------------------------------------------- presence
export function createPresence({ url = null, room = 'PARKOUR', name = '', now = () => performance.now(), connect = wsConnect, log = console } = {}) {
  const peers = new Map();
  const full = url ? url + (url.includes('?') ? '&' : '?') + peerQuery(room) : null;
  let status = full ? 'connecting' : 'off';
  let sock = null, gen = 0, me = null;
  let state = null, sentBody = '', sentAt = -Infinity;
  let retryAt = 0, wait = BACKOFF[0], openedAt = 0, warned = false;
  let myName = cleanName(name);
  const stats = { sent: 0, received: 0, dropped: 0, connects: 0 };

  const safe = fn => { try { return fn(); } catch (e) { warn('presence: ' + (e && e.message)); return undefined; } };
  function warn(msg) { if (warned || !log) return; warned = true; try { log.warn('[presence] ' + msg); } catch (e) { /* no console */ } }

  function open() {
    const my = ++gen;
    status = 'connecting';
    stats.connects++;
    // every callback checks it still belongs to the newest socket: a late close of an old one changes nothing
    sock = safe(() => connect(full, {
      open: () => { if (my === gen) { status = 'open'; openedAt = now(); sentBody = ''; } },
      message: text => { if (my === gen) safe(() => hear(text)); },
      close: () => { if (my === gen) lost(); },
    })) || null;
    if (!sock) lost();
  }

  function lost() {
    sock = null; gen++; me = null;
    if (status === 'closed') return;
    const t = now();
    if (status === 'open' && t - openedAt >= STEADY) wait = BACKOFF[0];      // it had been fine: start again gently
    if (status !== 'open' && stats.connects === 1) warn('no relay at ' + url + ': climbing alone for now, trying again in a while');
    status = 'waiting';
    retryAt = t + wait * (0.8 + Math.random() * 0.4);
    wait = Math.min(BACKOFF[1], wait * 2);
    peers.clear();                                     // they cannot be seen any more; they come back with their next state
  }

  function hear(raw) {
    const f = frameIn(raw);
    if (!f) return;
    if (f.notice) {
      const n = f.notice;
      if (n.t === 'joined' && typeof n.peer === 'string') me = n.peer;
      else if (n.t === 'close' && typeof n.peer === 'string') peers.delete(n.peer);
      else if (n.t === 'open') sentBody = '';         // someone new: tell them where we are at once
      return;
    }
    if (f.from === me) return;
    const s = decodeState(f.body);
    if (!s) { stats.dropped++; return; }
    stats.received++;
    const t = now();
    let p = peers.get(f.from);
    if (!p) {
      if (peers.size >= MAX_PEERS) { stats.dropped++; return; }
      p = { id: f.from, name: '', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, cp: 0, done: false, best: null, time: null, t, track: createTrack(), off: null, heard: t };
      peers.set(f.from, p);
    }
    // the sender's clock -> ours: the smallest (arrival - sent) seen is the delay of an unhurried frame; it
    // creeps up slowly (2 ms a second) so a drifting clock or a slower route is followed, never a hiccup
    let at = t;
    if (s.t != null) {
      const off = t - s.t;
      if (p.off == null || Math.abs(off - p.off) > 1000) { if (p.off != null) p.track = createTrack(); p.off = off; }
      else if (off < p.off) p.off = off;
      else p.off += Math.min(off - p.off, (t - p.heard) * 0.002);
      at = s.t + p.off;
    }
    p.heard = t;
    p.name = s.name; p.x = s.x; p.y = s.y; p.z = s.z; p.yaw = s.yaw; p.pitch = s.pitch;
    p.cp = s.cp; p.done = s.done; p.best = s.best; p.time = s.time; p.t = t;
    pushSample(p.track, at / 1000, s.x, s.y, s.z, s.yaw, s.pitch);
  }

  function update() {
    if (status === 'off' || status === 'closed') return;
    safe(() => {
      const t = now();
      if (status === 'waiting') { if (t >= retryAt) open(); return; }
      for (const [id, p] of peers) if (t - p.t > TIMEOUT) peers.delete(id);
      if (status !== 'open' || !state || !sock) return;
      const body = encodeState(state);
      if ((body !== sentBody && t - sentAt >= RATE) || t - sentAt >= KEEP_ALIVE) {
        const text = frameOut(encodeState(state, t));
        if (text.length <= MAX_FRAME && sock.send(text)) { sentBody = body; sentAt = t; stats.sent++; }
      }
    });
  }

  function send(s) {
    if (status === 'off' || !s) return;
    if (s.name != null) myName = cleanName(s.name);
    state = { ...s, name: myName };
  }

  function close() {
    if (status === 'closed') return;
    const s = sock;
    status = 'closed'; sock = null; gen++;
    peers.clear();
    if (s) safe(() => s.close());
  }

  if (full) open();

  return {
    peers, send, update, close, stats,
    get status() { return status; },
    get id() { return me; },
    get name() { return myName; },
    get url() { return full; },
  };
}
