// The relay on its own: rooms, routing, binary frames, closing rules and static files, driven by plain
// WebSocket clients that speak the wire format directly (relay/server.js header).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRelay, isRoomCode, CLOSE } from '../relay/server.js';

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
  assert.deepEqual(health, { ok: true, rooms: 0, peers: 0, lan: [] }, 'lan: asked from this computer, bound to 127.0.0.1');
}));

test('a page can tell whether its own server carries the relay', async () => {
  const { hasOwnRelay } = await import('../src/net/transport.js');
  await withRelay(async (relay, base) => {
    const href = base.replace(/^ws/, 'http') + '/';
    assert.equal(await hasOwnRelay(2000, { protocol: 'http:', href }), true, 'relay/server.js answers its health check');
  });
  const plain = http.createServer((req, res) => { res.writeHead(404); res.end('not found'); });
  await new Promise(r => plain.listen(0, '127.0.0.1', r));
  try {
    const href = 'http://127.0.0.1:' + plain.address().port + '/game/';
    assert.equal(await hasOwnRelay(2000, { protocol: 'http:', href }), false, 'a static host (GitHub Pages) has none');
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
