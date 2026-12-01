// How frames travel. Two transports with one interface:
//   relay     a WebSocket to relay/server.js (or anything speaking its wire format: see its header)
//   loopback  a BroadcastChannel, so pages of the same origin (two tabs, or two iframes in one test page)
//             play together with no server at all
//
// connect({ relay, role, room, key }, on) -> { kind, send(to, data), kick(peer, reason), close() }
//   relay: a ws:// or wss:// URL, 'loopback', or an object with this same connect() (relay/server.js's
//   relay.local: the shared world hosting inside the relay's own process). role: 'host' | 'client' | 'peer'. room: wanted (host), joined
//   (client), or the peer room's name (peer: docs/MULTIPLAYER.md "Peer rooms", e.g. 'PARKOUR').
//   key (host): a secret kept by this browser; bringing it back takes the room back under the same code.
//   data: a string (text frame) or a Uint8Array (binary frame).
//   to (host): '*' every client, '*!c3' every client but c3, 'c3' one client. A client's frames always go to the host.
//   A peer's frames (text only, at most 2 KB) always go to every other peer in its room; pass '*'.
//   kick (host): close that client's connection; it ends with reason `reason` ('replaced', 'version').
//   on(type, info) is called with:
//     'room'    {room}          host: the room is open under this code
//     'joined'  {peer, room, peers}   client or peer: in the room, as this peer id; a peer also gets the ids
//                               of the peers already there
//     'open'    {peer}          host: a client arrived; peer: another peer arrived
//     'close'   {peer}          host: a client left; peer: another peer left
//     'message' {from, data}    from: a peer id (host and peer side) or 'h' (client side)
//     'closed'  {reason, code}  the transport is finished: 'no-room' | 'full' | 'bad-request' | 'replaced' |
//                               'host-left' | 'lost' | 'unreachable'. Never called after close(). A peer that
//                               loses its connection is not put back: connect again.
//                               A host is 'replaced' when the same host (same key) opened the room again.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';           // same alphabet as relay/server.js
export const isRoomCode = s => typeof s === 'string' && s.length === 4 && [...s].every(c => LETTERS.includes(c));
export const randomRoom = () => Array.from({ length: 4 }, () => LETTERS[(Math.random() * LETTERS.length) | 0]).join('');
const CLOSE_REASON = { 4001: 'replaced', 4002: 'host-left', 4003: 'full', 4005: 'replaced', 4400: 'bad-request', 4404: 'no-room' };

// Where the relay is, from the ?relay= value: null -> this page's own origin at /relay.
export function relayUrl(relay, loc = typeof location !== 'undefined' ? location : null) {
  const v = relay == null ? '' : String(relay).trim();
  if (v === 'loopback') return 'loopback';
  const secure = loc && loc.protocol === 'https:';
  let url;
  if (!v) {
    if (!loc || !loc.host) return null;
    url = (secure ? 'wss://' : 'ws://') + loc.host + '/relay';
  } else if (/^wss?:\/\//i.test(v)) url = v;
  else if (/^https?:\/\//i.test(v)) url = v.replace(/^http/i, 'ws');
  else url = (secure ? 'wss://' : 'ws://') + v;
  try {
    const u = new URL(url);
    if (u.pathname === '/' || u.pathname === '') u.pathname = '/relay';
    return u.toString();
  } catch (e) { return null; }
}

// The relay for a page whose URL names none (no &relay=): this server's own /relay when it has one
// (relay/server.js), else `fallback` (config.net.relay: where a page on static hosting such as GitHub
// Pages, which has no /relay, finds one), else this server's /relay anyway. ownRelay() resolves true when
// this server has a relay. Returns what to hand createNet as `relay` (null means this server's /relay).
export async function chooseRelay({ asked = null, fallback = null, ownRelay = async () => true } = {}) {
  if (asked) return asked;
  if (!fallback) return null;
  try { if (await ownRelay()) return null; } catch (e) { /* no relay here */ }
  return fallback;
}

// Does this page's own server carry the relay? relay/server.js marks everything it serves with the header
// X-Memory-Relay, so a HEAD of the page's own address (there on every host, so nothing ever 404s in the
// console) says it. Gives up after `ms`.
export async function hasOwnRelay(ms = 2000, loc = typeof location !== 'undefined' ? location : null) {
  if (typeof fetch !== 'function' || !loc || !/^https?:$/.test(loc.protocol)) return false;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctl) ctl.abort(); }, ms);
  try {
    const res = await fetch(loc.href, { method: 'HEAD', cache: 'no-store', signal: ctl ? ctl.signal : undefined });
    return !!res.headers.get('X-Memory-Relay');
  } catch (e) { return false; } finally { clearTimeout(timer); }
}

export function connect({ relay, role, room, key }, on) {
  if (relay && typeof relay === 'object' && typeof relay.connect === 'function') return relay.connect({ role, room, key }, on);
  if (relay === 'loopback') return role === 'peer' ? loopbackPeer(room, on) : loopback(role, room, key, on);
  return websocket(relay, role, room, key, on);
}

// ------------------------------------------------------------------------------------------- relay
function websocket(url, role, room, key, on) {
  const q = 'role=' + role + (room ? '&room=' + encodeURIComponent(room) : '') + (key && role === 'host' ? '&key=' + encodeURIComponent(key) : '');
  let ws, done = false, opened = false, reason = null;
  const finish = (why, code) => { if (done) return; done = true; on('closed', { reason: why, code }); };
  try { ws = new WebSocket(url + (url.includes('?') ? '&' : '?') + q); }
  catch (e) { setTimeout(() => finish('unreachable', 0), 0); return { kind: 'relay', send: () => false, kick() {}, close() { done = true; } }; }
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => { opened = true; };
  ws.onmessage = ev => {
    if (done) return;
    let route, body;
    if (typeof ev.data === 'string') {
      const nl = ev.data.indexOf('\n');
      if (nl < 0) return;
      route = ev.data.slice(0, nl); body = ev.data.slice(nl + 1);
    } else {
      const b = new Uint8Array(ev.data), n = b[0];
      route = String.fromCharCode.apply(null, b.subarray(1, 1 + n)); body = b.subarray(1 + n);
    }
    if (route !== '@') { on('message', { from: route, data: body }); return; }
    let n;
    try { n = JSON.parse(body); } catch (e) { return; }
    if (n.t === 'room') on('room', { room: n.room });
    else if (n.t === 'joined') on('joined', { peer: n.peer, room: n.room, ...(Array.isArray(n.peers) ? { peers: n.peers } : {}) });
    else if (n.t === 'open') on('open', { peer: n.peer });
    else if (n.t === 'close') on('close', { peer: n.peer });
    else if (n.t === 'error') reason = n.reason;
    else if (n.t === 'host-left') reason = 'host-left';
  };
  ws.onerror = () => {};                                   // a close event always follows
  ws.onclose = ev => finish(reason || (ev.code === 4001 && ev.reason) || CLOSE_REASON[ev.code] || (opened ? 'lost' : 'unreachable'), ev.code);
  return {
    kind: 'relay',
    send(to, data) {
      if (done || ws.readyState !== 1) return false;
      if (role === 'peer' && typeof data !== 'string') return false;          // a peer room carries text only
      if (typeof data === 'string') ws.send(to + '\n' + data);
      else {
        const frame = new Uint8Array(1 + to.length + data.length);
        frame[0] = to.length;
        for (let i = 0; i < to.length; i++) frame[1 + i] = to.charCodeAt(i);
        frame.set(data, 1 + to.length);
        ws.send(frame);
      }
      return true;
    },
    kick(peer, why) { if (!done && ws.readyState === 1) ws.send('@\n' + JSON.stringify({ t: 'kick', peer, reason: why })); },
    close() { done = true; try { ws.close(1000); } catch (e) { /* already closed */ } },
  };
}

// ------------------------------------------------------------------------------------------- loopback
// Every page on the channel hears every post; `room` and `to` say who it is for. The host pings once a
// second; a page silent for 5 s is gone. Two hosts asking for the same code: the newer one takes another.
const CHANNEL = 'memory-game-loopback';
const ALIVE_MS = 5000;

function loopback(role, room, key, on) {
  if (typeof BroadcastChannel === 'undefined') { setTimeout(() => on('closed', { reason: 'unreachable', code: 0 }), 0); return { kind: 'loopback', send: () => false, kick() {}, close() {} }; }
  const ch = new BroadcastChannel(CHANNEL);
  const inst = Math.random().toString(36).slice(2, 10);
  const me = role === 'host' ? 'host' : 'c' + inst.slice(0, 6);
  // A host asking for a name gets it (a code, or the shared world's 'WORLD'); asking for none gets a code.
  let code = role === 'host' ? (room ? String(room).toUpperCase() : randomRoom()) : String(room || '').toUpperCase();
  let done = false, joined = false, opened = false, wait = 0, lastHost = Date.now();
  const peers = new Map();                                 // host: peer id -> last heard (ms)
  const post = m => { if (!done) ch.postMessage({ ...m, room: code, from: me, inst }); };
  const stop = () => {
    if (done) return false;
    post(role === 'host' ? { kind: 'host-left' } : { kind: 'bye', to: 'host' });
    done = true; clearInterval(timer); clearTimeout(wait); ch.close();
    return true;
  };
  const finish = why => { if (stop()) on('closed', { reason: why, code: 0 }); };

  ch.onmessage = ev => {
    const m = ev.data;
    if (done || !m || m.room !== code) return;
    if (role === 'host') {
      if (m.from === 'host') {
        if (m.kind === 'claim' && m.inst !== inst && opened) {
          if (key && m.key === key) finish('replaced');             // this host again, from a newer page
          else post({ kind: 'taken', to: m.inst });
        }
        else if (m.kind === 'taken' && m.to === inst && !opened) { code = randomRoom(); claim(); }
        return;
      }
      if (!opened) return;
      peers.set(m.from, Date.now());
      if (m.kind === 'hello') { post({ kind: 'joined', to: m.from }); on('open', { peer: m.from }); }
      else if (m.kind === 'data') on('message', { from: m.from, data: m.data });
      else if (m.kind === 'bye') { peers.delete(m.from); on('close', { peer: m.from }); }
      return;
    }
    if (m.from !== 'host') return;
    lastHost = Date.now();
    if (m.kind === 'joined' && m.to === me && !joined) { joined = true; clearTimeout(wait); on('joined', { peer: me, room: code }); }
    else if (m.kind === 'ping') post({ kind: 'pong', to: 'host' });
    else if (m.kind === 'host-left') finish('host-left');
    else if (m.kind === 'kick' && m.to === me) finish(m.reason || 'replaced');
    else if (m.kind === 'data' && joined && (m.to === me || m.to === '*' || (m.to.startsWith('*!') && m.to.slice(2) !== me))) on('message', { from: 'h', data: m.data });
  };

  function claim() {
    post({ kind: 'claim', key: key || null });
    clearTimeout(wait);
    wait = setTimeout(() => { opened = true; on('room', { room: code }); }, 120);
  }
  const timer = setInterval(() => {
    if (role === 'host') {
      if (!opened) return;
      post({ kind: 'ping' });
      const now = Date.now();
      for (const [id, t] of peers) if (now - t > ALIVE_MS) { peers.delete(id); on('close', { peer: id }); }
    } else if (joined && Date.now() - lastHost > ALIVE_MS) finish('lost');
  }, 1000);

  if (role === 'host') claim();
  else {
    post({ kind: 'hello', to: 'host' });
    wait = setTimeout(() => { if (!joined) finish('no-room'); }, 1500);
  }

  return {
    kind: 'loopback',
    send(to, data) {
      if (done || (role === 'client' && !joined) || (role === 'host' && !opened)) return false;
      post({ kind: 'data', to: role === 'host' ? to : 'host', data });
      return true;
    },
    kick(peer, why) {
      if (done || role !== 'host' || !peers.has(peer)) return;
      post({ kind: 'kick', to: peer, reason: why });
      peers.delete(peer);
      setTimeout(() => { if (!done) on('close', { peer }); }, 0);
    },
    close() { stop(); },
  };
}

// A peer room on the loopback: every page with the same room name hears every other. Each says hello when
// it arrives (the others answer, so it learns who is there), pings once a second, and one silent for 5 s is
// gone. Frames over 2 KB are dropped, as the relay drops them.
const PEER_FRAME = 2048;
function loopbackPeer(room, on) {
  if (typeof BroadcastChannel === 'undefined') { setTimeout(() => on('closed', { reason: 'unreachable', code: 0 }), 0); return { kind: 'loopback', send: () => false, kick() {}, close() {} }; }
  const ch = new BroadcastChannel(CHANNEL + ':peer');
  const name = String(room || '').toUpperCase();
  const me = 'p' + Math.random().toString(36).slice(2, 8);
  const others = new Map();                                // peer id -> last heard (ms)
  let done = false, joined = false;
  const post = m => { if (!done) ch.postMessage({ ...m, room: name, from: me }); };
  const hear = id => { const fresh = !others.has(id); others.set(id, Date.now()); if (fresh && joined) on('open', { peer: id }); };
  ch.onmessage = ev => {
    const m = ev.data;
    if (done || !m || m.room !== name || m.from === me) return;
    if (m.kind === 'bye') { if (others.delete(m.from) && joined) on('close', { peer: m.from }); return; }
    hear(m.from);
    if (m.kind === 'hello') post({ kind: 'here', to: m.from });
    else if (m.kind === 'data' && joined) on('message', { from: m.from, data: m.data });
  };
  const timer = setInterval(() => {
    post({ kind: 'ping' });
    const now = Date.now();
    for (const [id, t] of others) if (now - t > ALIVE_MS) { others.delete(id); if (joined) on('close', { peer: id }); }
  }, 1000);
  post({ kind: 'hello' });
  const wait = setTimeout(() => { if (done) return; joined = true; on('joined', { peer: me, room: name, peers: [...others.keys()] }); }, 120);
  return {
    kind: 'loopback',
    send(to, data) {
      if (done || !joined || typeof data !== 'string' || data.length > PEER_FRAME) return false;
      post({ kind: 'data', data });
      return true;
    },
    kick() {},
    close() { if (done) return; post({ kind: 'bye' }); done = true; clearInterval(timer); clearTimeout(wait); ch.close(); },
  };
}
