// The relay on its own: rooms, routing, binary frames, closing rules and static files, driven by plain
// WebSocket clients that speak the wire format directly (relay/server.js header).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRelay, isRoomCode, isPeerRoom, CLOSE, PEER_MAX, PEER_FRAME, PEER_BURST } from '../relay/server.js';
import { connect } from '../src/net/transport.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// A raw peer: records every frame as {route, body} (body: string or Uint8Array) and its close code.
function peer(url) {
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  const p = { ws, frames: [], closed: null };
  ws.onmessage = ev => {
    if (typeof ev.data === 'string') {
      const nl = ev.data.indexOf('\n');
      p.frames.push({ route: ev.data.slice(0, nl), body: ev.data.slice(nl + 1) });
    } else {
      const b = new Uint8Array(ev.data), n = b[0];
      p.frames.push({ route: String.fromCharCode(...b.subarray(1, 1 + n)), body: b.subarray(1 + n) });
    }
  };
  ws.onclose = ev => { p.closed = ev.code; };
  p.opened = new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  p.notices = () => p.frames.filter(f => f.route === '@').map(f => JSON.parse(f.body));
  p.data = () => p.frames.filter(f => f.route !== '@');
  p.sendText = (route, body) => ws.send(route + '\n' + body);
  p.sendBin = (route, bytes) => { const r = [...route].map(c => c.charCodeAt(0)); ws.send(new Uint8Array([r.length, ...r, ...bytes])); };
  return p;
}
async function until(fn, ms = 3000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting for ' + fn); await sleep(5); }
}

async function withRelay(fn) {
  const relay = createRelay({ port: 0, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
  await relay.listen();
  const base = `ws://127.0.0.1:${relay.port}/relay`;
  try { await fn(relay, base); } finally { await relay.close(); }
}

test('a host gets a room code and clients join it by code', () => withRelay(async (relay, base) => {
  const host = peer(base + '?role=host');
  await until(() => host.notices().some(n => n.t === 'room'));
  const room = host.notices().find(n => n.t === 'room').room;
  assert.ok(isRoomCode(room), 'four easy letters: ' + room);

  const a = peer(base + '?role=client&room=' + room.toLowerCase());     // codes are not case sensitive
  const b = peer(base + '?role=client&room=' + room);
  await until(() => a.notices().length && b.notices().length && host.notices().filter(n => n.t === 'open').length === 2);
  const ia = a.notices()[0], ib = b.notices()[0];
  assert.equal(ia.t, 'joined'); assert.equal(ia.room, room);
  assert.notEqual(ia.peer, ib.peer);
  assert.deepEqual(host.notices().filter(n => n.t === 'open').map(n => n.peer).sort(), [ia.peer, ib.peer].sort());
}));

test('frames route: one client, every client, all but one, and clients only reach the host', () => withRelay(async (relay, base) => {
  const host = peer(base + '?role=host');
  await until(() => host.notices().some(n => n.t === 'room'));
  const room = host.notices()[0].room;
  const a = peer(base + '?role=client&room=' + room), b = peer(base + '?role=client&room=' + room);
  await until(() => a.notices().length && b.notices().length);
  const A = a.notices()[0].peer, B = b.notices()[0].peer;

  host.sendText(A, '{"only":"a"}');
  host.sendText('*', '{"all":1}');
  host.sendText('*!' + A, '{"notA":1}');
  await until(() => a.data().length === 2 && b.data().length === 2);
  assert.deepEqual(a.data().map(f => [f.route, f.body]), [['h', '{"only":"a"}'], ['h', '{"all":1}']]);
  assert.deepEqual(b.data().map(f => [f.route, f.body]), [['h', '{"all":1}'], ['h', '{"notA":1}']]);

  a.sendText(B, 'hello');            // a client cannot address another client: it goes to the host
  await until(() => host.data().length === 1);
  assert.deepEqual(host.data()[0], { route: A, body: 'hello' });
  await sleep(30);
  assert.equal(b.data().length, 2);
}));

test('binary frames keep their bytes and their route', () => withRelay(async (relay, base) => {
  const host = peer(base + '?role=host');
  await until(() => host.notices().length);
  const a = peer(base + '?role=client&room=' + host.notices()[0].room);
  await until(() => a.notices().length);
  const bytes = Array.from({ length: 300 }, (_, i) => (i * 7) & 255);
  host.sendBin('*', bytes);
  await until(() => a.data().length === 1);
  assert.equal(a.data()[0].route, 'h');
  assert.deepEqual([...a.data()[0].body], bytes);
  a.sendBin('x', [1, 2, 3]);
  await until(() => host.data().length === 1);
  assert.equal(host.data()[0].route, a.notices()[0].peer);
  assert.deepEqual([...host.data()[0].body], [1, 2, 3]);
}));

test('a wrong code is refused, a host can ask for its old code back, and a taken code is not shared', () => withRelay(async (relay, base) => {
  const lost = peer(base + '?role=client&room=QQQQ');
  await until(() => lost.closed != null);
  assert.equal(lost.closed, CLOSE.noRoom);
  assert.deepEqual(lost.notices()[0], { t: 'error', reason: 'no-room' });

  const h1 = peer(base + '?role=host&room=NEST');
  await until(() => h1.notices().length);
  assert.equal(h1.notices()[0].room, 'NEST');
  const h2 = peer(base + '?role=host&room=NEST');
  await until(() => h2.notices().length);
  assert.notEqual(h2.notices()[0].room, 'NEST');

  // The same host coming back with its key takes the room back; its old socket and clients are closed.
  const k1 = peer(base + '?role=host&room=WREN&key=s3cret');
  await until(() => k1.notices().length);
  const kc = peer(base + '?role=client&room=WREN');
  await until(() => kc.notices().length);
  const wrong = peer(base + '?role=host&room=WREN&key=guess');
  await until(() => wrong.notices().length);
  assert.notEqual(wrong.notices()[0].room, 'WREN', 'a wrong key gets another code');
  const k2 = peer(base + '?role=host&room=WREN&key=s3cret');
  await until(() => k2.notices().length && k1.closed != null && kc.closed != null);
  assert.equal(k2.notices()[0].room, 'WREN');
  assert.equal(k1.closed, CLOSE.replaced);
  assert.equal(kc.closed, CLOSE.hostLeft);
  const kc2 = peer(base + '?role=client&room=WREN');
  await until(() => k2.notices().some(n => n.t === 'open'));
  assert.equal(kc2.notices()[0].t, 'joined');

  const bad = peer(base + '?role=spectator');
  await until(() => bad.closed != null);
  assert.equal(bad.closed, CLOSE.badRequest);
}));

test('when the host leaves its clients are told and closed; a kicked client is closed; the host hears who left', () => withRelay(async (relay, base) => {
  const host = peer(base + '?role=host');
  await until(() => host.notices().length);
  const room = host.notices()[0].room;
  const a = peer(base + '?role=client&room=' + room), b = peer(base + '?role=client&room=' + room);
  await until(() => a.notices().length && b.notices().length);

  host.sendText('@', JSON.stringify({ t: 'kick', peer: a.notices()[0].peer, reason: 'replaced' }));
  await until(() => a.closed != null);
  assert.equal(a.closed, CLOSE.kicked);
  await until(() => host.notices().some(n => n.t === 'close'));
  assert.equal(host.notices().find(n => n.t === 'close').peer, a.notices()[0].peer);

  host.ws.close();
  await until(() => b.closed != null);
  assert.equal(b.closed, CLOSE.hostLeft);
  assert.ok(b.notices().some(n => n.t === 'host-left'));
  await until(() => relay.rooms.size === 0);
}));

test('serves the game files, never dotfiles or files outside the root, and reports its health', () => withRelay(async (relay, base) => {
  const site = base.replace('ws:', 'http:').replace('/relay', '');
  const index = await fetch(site + '/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);
  assert.match(await index.text(), /<canvas id="game"/);
  const js = await fetch(site + '/src/main.js');
  assert.match(js.headers.get('content-type'), /javascript/);
  // Raw requests, so nothing normalises the path on the way out.
  const status = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: relay.port, path: p }, r => { r.resume(); res(r.statusCode); }).on('error', rej));
  for (const p of ['/.git/HEAD', '/.gitignore', '/node_modules/ws/package.json', '/..%2f..%2fetc%2fpasswd', '/src/..%2f..%2f..%2fetc%2fhosts', '/nope.js']) {
    const code = await status(p);
    assert.ok(code === 404 || code === 403, p + ' -> ' + code);
  }
  const health = await (await fetch(site + '/relay/health')).json();
  assert.deepEqual(health, { ok: true, rooms: 0, peers: 0, peerRooms: 0, inPeerRooms: 0, lan: [] }, 'lan: asked from this computer, bound to 127.0.0.1');
}));

test('a page can tell whether its own server carries the relay, by a HEAD of its own address that never 404s', async () => {
  const { hasOwnRelay } = await import('../src/net/transport.js');
  await withRelay(async (relay, base) => {
    const href = base.replace(/^ws/, 'http').replace('/relay', '') + '/?mode=parkour';
    assert.equal(await hasOwnRelay(2000, { protocol: 'http:', href }), true, 'relay/server.js marks what it serves');
    for (const p of ['/', '/src/main.js', '/nope.js', '/relay/health']) {
      const r = await fetch(href.replace(/\/\?.*$/, '') + p, { method: 'HEAD' });
      assert.equal(r.headers.get('x-memory-relay'), '/relay', p + ' carries the mark');
    }
  });
  // A static host (GitHub Pages, npm start's python server): the page itself is there (200), unmarked.
  const asked = [];
  const plain = http.createServer((req, res) => { asked.push([req.method, req.url]); res.writeHead(req.url.startsWith('/game/') ? 200 : 404); res.end(); });
  await new Promise(r => plain.listen(0, '127.0.0.1', r));
  try {
    const href = 'http://127.0.0.1:' + plain.address().port + '/game/?mode=multiplayer';
    assert.equal(await hasOwnRelay(2000, { protocol: 'http:', href }), false, 'a static host has none');
    assert.deepEqual(asked, [['HEAD', '/game/?mode=multiplayer']], 'it asked only for its own page, which is there');
  } finally { plain.close(); }
  assert.equal(await hasOwnRelay(2000, { protocol: 'file:', href: 'file:///x/index.html' }), false);
});

test('the relay knows its network addresses only when it listens on every interface', async () => {
  const { lanAddresses } = await import('../relay/server.js');
  const ifaces = { lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }], en0: [{ family: 'IPv6', address: 'fe80::1', internal: false }, { family: 'IPv4', address: '192.168.1.20', internal: false }] };
  assert.deepEqual(lanAddresses(8080, '0.0.0.0', ifaces), ['http://192.168.1.20:8080/']);
  assert.deepEqual(lanAddresses(8080, '127.0.0.1', ifaces), []);
  await withRelay(async (relay, base) => {
    const health = await (await fetch(base.replace(/^ws/, 'http') + '/health')).json();
    assert.equal(health.ok, true);
    assert.deepEqual(health.lan, [], 'asked from this computer: the list (empty when bound to 127.0.0.1)');
  });
});

// ------------------------------------------------------------------------------------------- peer rooms
test('peer rooms: everyone is equal, learns who is there, and hears who comes and goes', () => withRelay(async (relay, base) => {
  const a = peer(base + '?role=peer&room=parkour');                // names are not case sensitive
  await until(() => a.notices().length);
  assert.deepEqual(a.notices()[0], { t: 'joined', room: 'PARKOUR', peer: 'p1', peers: [] });
  const b = peer(base + '?role=peer&room=PARKOUR');
  await until(() => b.notices().length && a.notices().length === 2);
  assert.deepEqual(b.notices()[0], { t: 'joined', room: 'PARKOUR', peer: 'p2', peers: ['p1'] });
  assert.deepEqual(a.notices()[1], { t: 'open', peer: 'p2' });
  const c = peer(base + '?role=peer&room=PARKOUR');
  await until(() => c.notices().length && b.notices().length === 2);
  assert.deepEqual(c.notices()[0].peers, ['p1', 'p2']);
  const health = await (await fetch(base.replace(/^ws/, 'http') + '/health')).json();
  assert.equal(health.peerRooms, 1); assert.equal(health.inPeerRooms, 3); assert.equal(health.rooms, 0, 'a peer room is not a host room');
  b.ws.close();
  await until(() => a.notices().some(n => n.t === 'close') && c.notices().some(n => n.t === 'close'));
  assert.deepEqual(a.notices().at(-1), { t: 'close', peer: 'p2' });
  a.ws.close(); c.ws.close();
  await until(() => relay.peerRooms.size === 0, 3000);
}));

test('peer rooms: a text frame goes to every other peer tagged with its sender; binary and oversize frames are dropped', () => withRelay(async (relay, base) => {
  const ps = [0, 1, 2].map(() => peer(base + '?role=peer&room=PARKOUR'));
  await until(() => ps.every(p => p.notices().length) && ps[0].notices().length === 3);
  const id = p => p.notices()[0].peer;
  ps[0].sendText('*', '{"x":1}');
  ps[1].sendText('p1', '{"y":2}');                                // the route is not an address: it still goes to all
  ps[0].sendBin('*', [1, 2, 3]);
  ps[2].sendText('*', 'z'.repeat(PEER_FRAME));                    // the route and newline make it over 2 KB
  ps[2].sendText('*', 'small');
  await until(() => ps[0].data().length === 2 && ps[1].data().length === 2 && ps[2].data().length === 2);
  await sleep(40);
  assert.deepEqual(ps[0].data().map(f => [f.route, f.body]), [[id(ps[1]), '{"y":2}'], [id(ps[2]), 'small']]);
  assert.deepEqual(ps[1].data().map(f => [f.route, f.body]), [[id(ps[0]), '{"x":1}'], [id(ps[2]), 'small']]);
  assert.deepEqual(ps[2].data().map(f => [f.route, f.body]), [[id(ps[0]), '{"x":1}'], [id(ps[1]), '{"y":2}']]);
  assert.ok(ps.every(p => p.data().every(f => typeof f.body === 'string')), 'no binary frame got through');
}));

test('peer rooms: a flood is cut to its share, a full room and a bad name are refused, rooms keep apart', () => withRelay(async (relay, base) => {
  const a = peer(base + '?role=peer&room=FLOOD'), b = peer(base + '?role=peer&room=FLOOD');
  await until(() => a.notices().length && b.notices().length);
  for (let i = 0; i < 300; i++) a.sendText('*', String(i));
  await sleep(300);
  const got = b.data().length;
  assert.ok(got >= PEER_BURST && got < PEER_BURST + 30, 'a burst and then the rate: ' + got);

  const bad = peer(base + '?role=peer&room=' + encodeURIComponent('no spaces!'));
  await until(() => bad.closed != null);
  assert.equal(bad.closed, CLOSE.badRequest);
  assert.ok(isPeerRoom('PARKOUR') && isPeerRoom('A-1_B') && !isPeerRoom('') && !isPeerRoom('X'.repeat(25)) && !isPeerRoom('parkour'));

  // A peer room and a host room with the same letters are different rooms.
  const host = peer(base + '?role=host&room=NEST');
  await until(() => host.notices().length);
  const p = peer(base + '?role=peer&room=NEST');
  await until(() => p.notices().length);
  assert.deepEqual(p.notices()[0].peers, []);
  p.sendText('*', 'hello');
  await sleep(40);
  assert.equal(host.data().length, 0, 'the host never hears a peer');

  const many = [];
  for (let i = 0; i < PEER_MAX; i++) many.push(peer(base + '?role=peer&room=CROWD'));
  await until(() => many.every(m => m.notices().length), 5000);
  const late = peer(base + '?role=peer&room=CROWD');
  await until(() => late.closed != null);
  assert.equal(late.closed, CLOSE.full);
  assert.deepEqual(late.notices()[0], { t: 'error', reason: 'full' });
}));

test('peer rooms through transport.connect: the relay and the loopback say the same things', async () => {
  const run = async relayAt => {
    const seen = { a: [], b: [] };
    const a = connect({ relay: relayAt, role: 'peer', room: 'PARKOUR' }, (t, i) => seen.a.push([t, i]));
    await until(() => seen.a.some(([t]) => t === 'joined'));
    const b = connect({ relay: relayAt, role: 'peer', room: 'PARKOUR' }, (t, i) => seen.b.push([t, i]));
    await until(() => seen.b.some(([t]) => t === 'joined') && seen.a.some(([t]) => t === 'open'));
    const ja = seen.a.find(([t]) => t === 'joined')[1], jb = seen.b.find(([t]) => t === 'joined')[1];
    assert.deepEqual(jb.peers, [ja.peer], 'b learns a is there');
    assert.equal(seen.a.find(([t]) => t === 'open')[1].peer, jb.peer, 'a hears b arrive');
    assert.equal(b.send('*', '{"ghost":1}'), true);
    assert.equal(b.send('*', new Uint8Array([1])), false, 'text only');
    await until(() => seen.a.some(([t]) => t === 'message'));
    assert.deepEqual(seen.a.find(([t]) => t === 'message')[1], { from: jb.peer, data: '{"ghost":1}' });
    b.close();
    await until(() => seen.a.some(([t, i]) => t === 'close' && i.peer === jb.peer), 7000);
    a.close();
    assert.ok(!seen.b.some(([t]) => t === 'closed'), 'close() is never reported back');
  };
  await withRelay(async (relay, base) => { await run(base); });
  await run('loopback');
});

// ------------------------------------------------------------------------------------------- a host in this process
test('a host in the relay\'s own process: its room has the exact name, clients route to it and back', () => withRelay(async (relay, base) => {
  const heard = [];
  const t = relay.local.connect({ role: 'host', room: 'world', max: 2 }, (type, info) => heard.push([type, info]));
  await until(() => heard.some(([k]) => k === 'room'));
  assert.deepEqual(heard[0], ['room', { room: 'WORLD' }]);
  const a = peer(base + '?role=client&room=WORLD'), b = peer(base + '?role=client&room=world');
  await until(() => a.notices().length && b.notices().length && heard.filter(([k]) => k === 'open').length === 2);
  const A = a.notices()[0].peer, B = b.notices()[0].peer;
  const late = peer(base + '?role=client&room=WORLD');
  await until(() => late.closed != null);
  assert.equal(late.closed, CLOSE.full, 'its own cap');

  a.sendText('h', '[{"t":"join"}]');
  await until(() => heard.some(([k]) => k === 'message'));
  assert.deepEqual(heard.find(([k]) => k === 'message')[1], { from: A, data: '[{"t":"join"}]' });
  t.send('*!' + A, '{"to":"not a"}');
  t.send(A, new Uint8Array([7, 8, 9]));
  await until(() => a.data().length === 1 && b.data().length === 1);
  assert.deepEqual([...a.data()[0].body], [7, 8, 9]);
  assert.deepEqual([b.data()[0].route, b.data()[0].body], ['h', '{"to":"not a"}']);

  // A browser asking to host under that name gets a code of its own; the name is not a code.
  const h = peer(base + '?role=host&room=WORLD');
  await until(() => h.notices().length);
  assert.notEqual(h.notices()[0].room, 'WORLD');

  t.kick(B, 'replaced');
  await until(() => b.closed != null && heard.some(([k, i]) => k === 'close' && i.peer === B));
  assert.equal(b.closed, CLOSE.kicked);
  t.close();
  await until(() => a.closed != null);
  assert.equal(a.closed, CLOSE.hostLeft);
  assert.ok(!relay.rooms.has('WORLD'));
  assert.ok(!heard.some(([k]) => k === 'closed'), 'close() is never reported back');
}));

// ------------------------------------------------------------------------------------------- origins
test('only pages from allowed sites may open a socket: this server, localhost, GitHub Pages, and what is configured', async () => {
  const { originAllowed, DEFAULT_ORIGINS } = await import('../relay/server.js');
  assert.ok(originAllowed(undefined, 'x.onrender.com'), 'not a browser: no Origin');
  assert.ok(originAllowed('https://memory-game-world.onrender.com', 'memory-game-world.onrender.com'), 'a page this server served');
  assert.ok(originAllowed('http://192.168.1.20:8080', '192.168.1.20:8080'), 'a page from this laptop on the LAN');
  assert.ok(originAllowed('http://localhost:8000', 'memory-game-world.onrender.com'), 'a page on this computer');
  assert.ok(originAllowed('http://127.0.0.1:8149', 'memory-game-world.onrender.com'));
  assert.ok(originAllowed('https://njc8.github.io', 'memory-game-world.onrender.com'), 'GitHub Pages');
  assert.deepEqual(DEFAULT_ORIGINS, ['https://njc8.github.io']);
  assert.ok(!originAllowed('https://evil.example', 'memory-game-world.onrender.com'));
  assert.ok(!originAllowed('https://njc8.github.io.evil.example', 'memory-game-world.onrender.com'));
  assert.ok(!originAllowed('null', 'memory-game-world.onrender.com'), 'a sandboxed page');
  assert.ok(originAllowed('https://friend.example', 'h', ['https://friend.example']));

  const { WebSocket: WS } = await import('ws');
  const relay = createRelay({ port: 0, host: '127.0.0.1', log: null, heartbeatMs: 60000, origins: ['https://friend.example'] });
  await relay.listen();
  try {
    const url = `ws://127.0.0.1:${relay.port}/relay?role=peer&room=PARKOUR`;
    const tryOrigin = origin => new Promise(res => {
      const ws = new WS(url, origin ? { origin } : {});
      ws.on('open', () => { ws.close(); res('open'); });
      ws.on('unexpected-response', (req, r) => res(r.statusCode));
      ws.on('error', () => res('error'));
    });
    assert.equal(await tryOrigin('https://friend.example'), 'open');
    assert.equal(await tryOrigin(null), 'open');
    assert.equal(await tryOrigin(`http://127.0.0.1:${relay.port}`), 'open');
    assert.equal(await tryOrigin('https://evil.example'), 403);
  } finally { await relay.close(); }
});
