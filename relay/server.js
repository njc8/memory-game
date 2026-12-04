// The Memory Game relay: one Node process that serves the game's static files and a WebSocket at /relay
// that forwards messages between a host and the clients in its room. It has no game logic, so it never
// needs updating when the game changes, and it runs the same on a laptop, on the LAN or on a small VM.
//
// From the command line it also runs the shared world (server/world.js), the one multiplayer world every
// page that chooses Multiplayer joins, in this same process: room 'WORLD' (see "A host in this process"), and
// the parkour leaderboard (server/board.js) at /relay/board, saved next to the world.
//
//   npm run serve                          http://0.0.0.0:8080, rooms at ws://<host>:8080/relay
//   node relay/server.js --port 8205 --host 127.0.0.1 [--root <dir>] [--data <dir>] [--no-pvp] [--no-world] [--quiet]
//   PORT=8080 HOST=0.0.0.0 DATA_DIR=<dir> PVP=off ALLOWED_ORIGINS=https://a.example,https://b.example node relay/server.js
// WebSockets are taken only from pages on this server, on localhost, on DEFAULT_ORIGINS, and on --origins
// (ALLOWED_ORIGINS, comma separated); a page anywhere else is refused with 403 (see originAllowed).
// --data (DATA_DIR) is where the world's save is written: every 30 s while anyone plays, when the last player
// leaves, and on SIGTERM / SIGINT (default <root>/.data, which is never served); the leaderboard is written
// there too, a moment after each new time and on SIGTERM / SIGINT. --no-pvp (PVP=off) stops players
// hurting each other in the shared world; fighting is on by default. --no-world: the relay
// alone, as before.
//
// Wire format (both directions, every frame). The route says where a frame goes or where it came from:
//   text frame    "<route>\n<body>"
//   binary frame  [route length: 1 byte][route: ASCII][body bytes]
// Connect as  /relay?role=host[&room=ABCD][&key=<secret>]
//         or  /relay?role=client&room=ABCD
//         or  /relay?role=peer&room=PARKOUR     (a peer room: see below)
// A host gets the code it asks for when it is free, or when it brings the key the room was opened with:
// that is the same host coming back (a reload, or a dropped socket the relay has not noticed yet), so the
// old socket is closed as replaced and the room starts again under the same code; its clients reconnect.
//
//   host -> relay     "*" every client, "*!c3" every client but c3, "c3" one client, "@" a relay command
//   relay -> host     "c3" from client c3, "@" a relay notice
//   client -> relay   any route; it always goes to the host
//   relay -> client   "h" from the host, "@" a relay notice
//
// Relay notices (JSON bodies on route "@"):
//   to the host     {t:'room', room}  {t:'open', peer}  {t:'close', peer}
//   to a client     {t:'joined', room, peer}  {t:'error', reason: 'no-room'|'full'|'bad-request'}  {t:'host-left'}
// Relay commands from the host: {t:'kick', peer, reason?} closes that client (code 4001).
// A host can also live in this process: relay.local.connect({role: 'host', room: 'WORLD'}, on) opens a room
// with exactly that name for a host that speaks src/net/transport.js's interface, with no socket (the shared
// world, server/world.js). Its clients connect and are routed exactly as a browser host's are.
// Close codes: 4001 kicked (replaced by a newer tab), 4002 the host left, 4003 room full, 4005 a host replaced
// by the same host on a new connection, 4400 bad request, 4404 no such room.
//
// Peer rooms (docs/MULTIPLAYER.md "Peer rooms"): every member is equal, nobody is host, and the relay runs no
// logic for them beyond passing frames on. A peer room has a name (1 to 24 of A-Z, 0-9, _ and -, not case
// sensitive; parkour's is PARKOUR), lives in its own namespace apart from host rooms, opens with its first
// peer and goes with its last.
//   peer -> relay     a text frame on any route; it goes to every other peer in the room
//   relay -> peer     "p3" from peer p3, "@" a relay notice
//   notices           {t:'joined', room, peer, peers: [ids already there]}  {t:'open', peer}  {t:'close', peer}
//                     {t:'error', reason: 'full'|'bad-request'}
// At most PEER_MAX peers in a room (close 4003 'full' after that). A binary frame, a frame over PEER_FRAME
// bytes, or one past a peer's share (PEER_RATE a second, PEER_BURST at once) is dropped without a word.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { boardHttp, BOARD_PATH } from '../server/board.js';

export const RELAY_PATH = '/relay';
// Every response this server sends carries this header (its value: where the relay is), so a page can ask
// whether its own server has a relay with a HEAD of its own address, which never 404s anywhere (a probe of
// /relay/health would, on every static host: GitHub Pages, npm start).
export const RELAY_HEADER = 'X-Memory-Relay';
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';    // no I, L or O: easy to read aloud and to type
export const CLOSE = { kicked: 4001, hostLeft: 4002, full: 4003, replaced: 4005, badRequest: 4400, noRoom: 4404 };
// Pages on other sites that may open a WebSocket here (a browser always says where its page came from). A page
// served by this server itself, and any page on this computer (localhost), always may; so may a client that
// is not a browser (it sends no Origin). Add more with createRelay({ origins }) or ALLOWED_ORIGINS.
export const DEFAULT_ORIGINS = ['https://njc8.github.io'];
export const PEER_MAX = 64;         // peers in one peer room
export const PEER_FRAME = 2048;     // bytes: a bigger frame from a peer is dropped
export const PEER_RATE = 30;        // frames a second a peer may send on average ...
export const PEER_BURST = 60;       // ... and at most this many at once

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary',
};

export function isRoomCode(s) { return typeof s === 'string' && s.length === 4 && [...s].every(c => CODE_LETTERS.includes(c)); }
export function originAllowed(origin, host, origins = DEFAULT_ORIGINS) {
  if (!origin) return true;
  let u;
  try { u = new URL(origin); } catch (e) { return false; }
  if (host && u.host === String(host).toLowerCase()) return true;
  if (/^(localhost|127(\.\d+){3}|\[::1\])$/i.test(u.hostname)) return true;
  return origins.some(o => { try { return new URL(o).origin === u.origin; } catch (e) { return false; } });
}
export function isPeerRoom(s) { return typeof s === 'string' && /^[A-Z0-9_-]{1,24}$/.test(s); }

// Splits a frame into its route and body. Text: the route ends at the first newline. Binary: length-prefixed.
export function splitFrame(data, isBinary) {
  if (!isBinary) {
    const s = typeof data === 'string' ? data : data.toString('utf8');
    const nl = s.indexOf('\n');
    return nl < 0 ? null : { route: s.slice(0, nl), body: s.slice(nl + 1), binary: false };
  }
  const buf = Buffer.isBuffer(data) ? data : Buffer.concat(data);
  if (buf.length < 1 || buf.length < 1 + buf[0]) return null;
  return { route: buf.toString('latin1', 1, 1 + buf[0]), body: buf.subarray(1 + buf[0]), binary: true };
}

export function joinFrame(route, body, binary) {
  if (!binary) return route + '\n' + body;
  const head = Buffer.from(route, 'latin1');
  return Buffer.concat([Buffer.from([head.length]), head, body]);
}

// The addresses other computers on this network reach the server at: only when it listens on every interface.
export function lanAddresses(port, host = '0.0.0.0', ifaces = os.networkInterfaces()) {
  if (host !== '0.0.0.0' && host !== '::') return [];
  const out = [];
  for (const list of Object.values(ifaces || {})) {
    for (const n of list || []) if ((n.family === 'IPv4' || n.family === 4) && !n.internal) out.push(`http://${n.address}:${port}/`);
  }
  return out;
}
const fromThisComputer = req => /^(127\.|::1$|::ffff:127\.)/.test(String((req.socket && req.socket.remoteAddress) || ''));

// health: () => object, merged into /relay/health (the shared world's own numbers).
// board: a parkour leaderboard (server/board.js createBoard), served at /relay/board to the pages this relay
// takes WebSockets from (relay.board can be set after creating the relay, as the command line does).
export function createRelay({ port = 8080, host = '0.0.0.0', root = path.resolve(HERE, '..'), maxClients = 40, maxRooms = 500,
  maxPayload = 16 * 1024 * 1024, heartbeatMs = 20000, maxPeerRooms = 200, health = null, board = null, origins = DEFAULT_ORIGINS, log = console.log } = {}) {
  root = path.resolve(root);
  const rooms = new Map();          // code -> { code, host: ws, peers: Map<peerId, ws>, next }
  const peerRooms = new Map();      // name -> { name, peers: Map<peerId, ws>, next }
  const say = (...a) => { if (log) log('[relay]', ...a); };

  // ------------------------------------------------------------------ static files
  function serveStatic(req, res) {
    res.setHeader(RELAY_HEADER, RELAY_PATH);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
    let url;
    try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end(); return; }
    if (url === RELAY_PATH + '/health') {
      let peers = 0, inPeerRooms = 0;
      for (const r of rooms.values()) peers += r.peers.size;
      for (const r of peerRooms.values()) inPeerRooms += r.peers.size;
      // `lan` goes only to a browser on this computer (the host's page, to tell friends where to go), so a
      // relay on a public machine never lists its private addresses to strangers.
      let more = {};
      try { more = (relay.health || health) ? (relay.health || health)() || {} : {}; } catch (e) { more = {}; }
      const board = relay.board && relay.board.info ? { board: relay.board.info() } : {};
      const body = JSON.stringify({ ok: true, rooms: rooms.size, peers, peerRooms: peerRooms.size, inPeerRooms, ...board, ...more, ...(fromThisComputer(req) ? { lan: lanAddresses(relay.port, host) } : {}) });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    // No dotfiles or dot-folders (.git, .claude, .env) and nothing outside the root.
    if (url.split('/').some(seg => seg.startsWith('.') || seg === 'node_modules')) { res.writeHead(404); res.end('not found'); return; }
    let file = path.resolve(root, '.' + url);
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.stat(file, (err, st) => {
      if (!err && st.isDirectory()) file = path.join(file, 'index.html');
      fs.readFile(file, (err2, buf) => {
        if (err2) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Length': buf.length });
        res.end(req.method === 'HEAD' ? undefined : buf);
      });
    });
  }

  // ------------------------------------------------------------------ rooms
  function newCode() {
    for (let i = 0; i < 1000; i++) {
      let c = '';
      for (let k = 0; k < 4; k++) c += CODE_LETTERS[(Math.random() * CODE_LETTERS.length) | 0];
      if (!rooms.has(c)) return c;
    }
    return null;
  }

  const notice = (ws, obj) => send(ws, '@', JSON.stringify(obj), false);
  function send(ws, route, body, binary) {
    if (!ws || ws.readyState !== 1) return;
    if (ws.bufferedAmount > 32 * 1024 * 1024) { ws.terminate(); return; }      // a reader that stopped reading
    ws.send(joinFrame(route, body, binary), { binary });
  }

  // A room's host is a socket (a browser that hosts) or a function in this process (the shared world,
  // server/world.js, through relay.local). Either way the room reaches it through tell (a notice) and
  // deliver (a client's frame), and what the host sends goes out through fromHost.
  function fromHost(room, route, body, binary) {
    if (route === '*' || route.startsWith('*!')) {
      const skip = route.length > 2 ? route.slice(2) : null;
      const out = joinFrame('h', body, binary);
      for (const [id, peer] of room.peers) {
        if (id === skip || peer.readyState !== 1) continue;
        if (peer.bufferedAmount > 32 * 1024 * 1024) { peer.terminate(); continue; }
        peer.send(out, { binary });
      }
      return;
    }
    send(room.peers.get(route), 'h', body, binary);
  }
  function kickFrom(room, peerId, reason) {
    const peer = room.peers.get(peerId);
    if (peer) peer.close(CLOSE.kicked, String(reason || 'kicked').slice(0, 60));
  }
  function closeRoom(room) {
    if (rooms.get(room.code) !== room) return;
    rooms.delete(room.code);
    for (const peer of room.peers.values()) { notice(peer, { t: 'host-left' }); peer.close(CLOSE.hostLeft, 'host-left'); }
    say('room', room.code, 'closed');
  }

  function openHost(ws, wanted, key) {
    const old = isRoomCode(wanted) ? rooms.get(wanted) : null;
    if (old && old.ws && key && old.key === key) {
      rooms.delete(wanted);
      for (const peer of old.peers.values()) { notice(peer, { t: 'host-left' }); peer.close(CLOSE.hostLeft, 'host-left'); }
      notice(old.ws, { t: 'error', reason: 'replaced' });
      old.ws.close(CLOSE.replaced, 'replaced');
      say('room', wanted, 'taken back by its host');
    }
    if (rooms.size >= maxRooms) { notice(ws, { t: 'error', reason: 'full' }); ws.close(CLOSE.full, 'full'); return; }
    const code = isRoomCode(wanted) && !rooms.has(wanted) ? wanted : newCode();
    if (!code) { notice(ws, { t: 'error', reason: 'full' }); ws.close(CLOSE.full, 'full'); return; }
    const room = {
      code, key: key || null, ws, peers: new Map(), next: 1, max: maxClients,
      tell: obj => notice(ws, obj),
      deliver: (from, body, binary) => send(ws, from, body, binary),
    };
    rooms.set(code, room);
    say('room', code, 'opened');
    notice(ws, { t: 'room', room: code });

    ws.on('message', (data, isBinary) => {
      const f = splitFrame(data, isBinary);
      if (!f) return;
      if (f.route === '@') {
        let cmd = null;
        try { cmd = JSON.parse(f.body); } catch (e) { return; }
        if (cmd && cmd.t === 'kick') kickFrom(room, cmd.peer, cmd.reason);
        return;
      }
      fromHost(room, f.route, f.body, f.binary);
    });
    ws.on('close', () => closeRoom(room));
  }

  // A host in this process (the shared world): connect({role: 'host', room}, on) speaks transport.js's
  // interface (src/net/transport.js) without a socket, so createNet takes `relay.local` as its relay. The
  // room is exactly the name asked for; a name that is not a four-letter code (the world's is 'WORLD') can
  // never be taken by a browser that hosts. `max` caps its clients (default: the relay's maxClients).
  function connectLocal({ role, room: wanted, max = maxClients } = {}, on) {
    const code = String(wanted || '').trim().toUpperCase();
    const dead = why => { setTimeout(() => on('closed', { reason: why, code: 0 }), 0); return { kind: 'local', send: () => false, kick() {}, close() {} }; };
    if (role !== 'host' || !code) return dead('bad-request');
    if (rooms.has(code)) return dead('full');
    let done = false;
    const room = {
      code, key: null, ws: null, peers: new Map(), next: 1, max,
      tell(n) {
        if (done) return;
        if (n.t === 'open' || n.t === 'close') on(n.t, { peer: n.peer });
      },
      deliver(from, body, binary) {
        if (!done) on('message', { from, data: binary ? new Uint8Array(body.buffer, body.byteOffset, body.length) : body });
      },
    };
    rooms.set(code, room);
    say('room', code, 'opened in this process');
    setTimeout(() => { if (!done) on('room', { room: code }); }, 0);
    return {
      kind: 'local',
      send(to, data) {
        if (done || rooms.get(code) !== room) return false;
        const binary = typeof data !== 'string';
        fromHost(room, String(to), binary ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : data, binary);
        return true;
      },
      kick(peer, why) { if (!done) kickFrom(room, peer, why); },
      close() { if (done) return; done = true; closeRoom(room); },
    };
  }

  function openClient(ws, code) {
    const room = rooms.get(code);
    if (!room) { notice(ws, { t: 'error', reason: 'no-room' }); ws.close(CLOSE.noRoom, 'no-room'); return; }
    if (room.peers.size >= room.max) { notice(ws, { t: 'error', reason: 'full' }); ws.close(CLOSE.full, 'full'); return; }
    const id = 'c' + room.next++;
    room.peers.set(id, ws);
    notice(ws, { t: 'joined', room: code, peer: id });
    room.tell({ t: 'open', peer: id });

    ws.on('message', (data, isBinary) => {
      const f = splitFrame(data, isBinary);
      if (f) room.deliver(id, f.body, f.binary);
    });
    ws.on('close', () => {
      if (room.peers.get(id) !== ws) return;
      room.peers.delete(id);
      if (rooms.get(code) === room) room.tell({ t: 'close', peer: id });
    });
  }

  // ------------------------------------------------------------------ peer rooms
  function openPeer(ws, name) {
    if (!isPeerRoom(name)) { notice(ws, { t: 'error', reason: 'bad-request' }); ws.close(CLOSE.badRequest, 'bad-request'); return; }
    let room = peerRooms.get(name);
    if (!room && peerRooms.size >= maxPeerRooms) { notice(ws, { t: 'error', reason: 'full' }); ws.close(CLOSE.full, 'full'); return; }
    if (room && room.peers.size >= PEER_MAX) { notice(ws, { t: 'error', reason: 'full' }); ws.close(CLOSE.full, 'full'); return; }
    if (!room) { room = { name, peers: new Map(), next: 1 }; peerRooms.set(name, room); say('peer room', name, 'opened'); }
    const id = 'p' + room.next++;
    notice(ws, { t: 'joined', room: name, peer: id, peers: [...room.peers.keys()] });
    for (const other of room.peers.values()) notice(other, { t: 'open', peer: id });
    room.peers.set(id, ws);
    let bucket = PEER_BURST, at = Date.now();

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const size = Buffer.isBuffer(data) ? data.length : Buffer.byteLength(String(data));
      if (size > PEER_FRAME) return;
      const t = Date.now();
      bucket = Math.min(PEER_BURST, bucket + (t - at) / 1000 * PEER_RATE); at = t;
      if (bucket < 1) return;
      bucket -= 1;
      const f = splitFrame(data, false);
      if (!f) return;
      const out = joinFrame(id, f.body, false);
      for (const [pid, other] of room.peers) {
        if (pid === id || other.readyState !== 1) continue;
        if (other.bufferedAmount > 1024 * 1024) { other.terminate(); continue; }      // a peer that stopped reading
        other.send(out);
      }
    });
    ws.on('close', () => {
      if (room.peers.get(id) !== ws) return;
      room.peers.delete(id);
      for (const other of room.peers.values()) notice(other, { t: 'close', peer: id });
      if (!room.peers.size && peerRooms.get(name) === room) { peerRooms.delete(name); say('peer room', name, 'closed'); }
    });
  }

  // ------------------------------------------------------------------ the leaderboard
  // /relay/board and below go to the board (made the first time it is asked for, so relay.board may be set late).
  let boardOf = null, boardFn = null;
  function serveBoard(req, res) {
    if (relay.board !== boardOf) {
      boardOf = relay.board;
      boardFn = boardOf ? boardHttp(boardOf, { allow: (o, h) => originAllowed(o, h, origins), relayHeader: [RELAY_HEADER, RELAY_PATH] }) : null;
    }
    if (!boardFn) { res.writeHead(404, { [RELAY_HEADER]: RELAY_PATH, 'Content-Type': 'application/json' }); res.end('{"ok":false,"error":"no-board"}'); return; }
    boardFn(req, res);
  }
  const isBoard = req => { try { const p = new URL(req.url, 'http://x').pathname; return p === BOARD_PATH || p === BOARD_PATH + '/'; } catch (e) { return false; } };

  // ------------------------------------------------------------------ server
  const server = http.createServer((req, res) => (isBoard(req) ? serveBoard(req, res) : serveStatic(req, res)));
  const wss = new WebSocketServer({ noServer: true, maxPayload, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch (e) { socket.destroy(); return; }
    if (url.pathname !== RELAY_PATH) { socket.destroy(); return; }
    if (!originAllowed(req.headers.origin, req.headers.host, origins)) {
      say('refused a page from', String(req.headers.origin).slice(0, 80));
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => {
      ws.isAlive = true;
      ws.on('pong', () => { ws.isAlive = true; });
      ws.on('error', () => {});
      const role = url.searchParams.get('role');
      const room = String(url.searchParams.get('room') || '').trim().toUpperCase();
      const key = String(url.searchParams.get('key') || '').slice(0, 64);
      if (role === 'host') openHost(ws, room, key);
      else if (role === 'client') openClient(ws, room);
      else if (role === 'peer') openPeer(ws, room);
      else { notice(ws, { t: 'error', reason: 'bad-request' }); ws.close(CLOSE.badRequest, 'bad-request'); }
    });
  });

  // Ping every socket; one that missed the last ping is gone (sleeping laptop, dropped Wi-Fi).
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch (e) { /* closing */ }
    }
  }, heartbeatMs);
  beat.unref();

  const relay = {
    server, wss, rooms, peerRooms, root,
    local: { connect: connectLocal },
    health: null,
    board,
    get port() { const a = server.address(); return a && typeof a === 'object' ? a.port : port; },
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => { server.off('error', reject); resolve(relay); });
      });
    },
    close() {
      clearInterval(beat);
      for (const ws of wss.clients) ws.terminate();
      return new Promise(resolve => { wss.close(() => server.close(() => resolve())); });
    },
  };
  return relay;
}

// ---------------------------------------------------------------------- command line
function cliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2), v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    out[k] = v;
  }
  return out;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const a = cliArgs(process.argv.slice(2));
  const port = Number(a.port || process.env.PORT || 8080);
  const host = String(a.host || process.env.HOST || '0.0.0.0');
  const root = a.root ? path.resolve(String(a.root)) : path.resolve(HERE, '..');
  const dir = path.resolve(String(a.data || process.env.DATA_DIR || path.join(root, '.data')));
  // fighting is on unless the command line or PVP says off
  const pvp = !a['no-pvp'] && !/^(0|off|false|no)$/i.test(String(process.env.PVP || ''));
  const log = a.quiet ? null : console.log;
  const more = String(a.origins || process.env.ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
  const relay = createRelay({ port, host, root, log, origins: [...DEFAULT_ORIGINS, ...more] });
  let world = null, board = null;
  try {
    const [{ createBoard }, { fileStorage }] = await Promise.all([import('../server/board.js'), import('../server/node.js')]);
    board = relay.board = createBoard({ storage: fileStorage(dir), log });
    if (!a['no-world']) {
      const { startWorld } = await import('../server/node.js');
      world = await startWorld({ relay, dir, pvp, log });
      relay.health = () => ({ world: world.info() });
      if (log) log('[world] saves to ' + dir);
    }
    await relay.listen();
    const p = relay.port;
    console.log(`Memory Game on http://${host === '0.0.0.0' ? 'localhost' : host}:${p}/  (relay at ${RELAY_PATH}${world ? ', the shared world in room WORLD' : ''}, the leaderboard at ${BOARD_PATH})`);
    for (const url of lanAddresses(p, host)) console.log(`  on this network: ${url}`);
  } catch (e) { console.error('[relay] could not start:', e.message); process.exit(1); }
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    try { if (world) world.close(); } catch (e) { console.error('[world] could not close cleanly', e); }
    try { if (board) board.close(); } catch (e) { console.error('[board] could not close cleanly', e); }
    relay.close().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
