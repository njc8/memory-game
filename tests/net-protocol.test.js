// protocol.js and transport.js helpers: the binary welcome, id translation, frame bodies, relay URLs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWelcome, decodeWelcome, wireIds, localIds, pack, unpack, okArg } from '../src/net/protocol.js';
import { relayUrl, isRoomCode, randomRoom } from '../src/net/transport.js';

test('the welcome survives the trip with every edit, for any JSON length', () => {
  for (const extra of ['', 'a', 'ab', 'abc', 'é']) {
    const n = 5000, idx = new Uint32Array(n), ids = new Uint8Array(n);
    for (let i = 0; i < n; i++) { idx[i] = (i * 2654435761) >>> 0; ids[i] = i % 56; }
    const obj = { t: 'welcome', seed: 20261207, note: extra, players: [{ id: 'host', name: 'Ada' }] };
    const back = decodeWelcome(encodeWelcome(obj, { idx, ids }));
    assert.deepEqual(back.obj, obj);
    assert.deepEqual([...back.edits.idx], [...idx]);
    assert.deepEqual([...back.edits.ids], [...ids]);
  }
  const empty = decodeWelcome(encodeWelcome({ t: 'welcome' }, { idx: new Uint32Array(0), ids: new Uint8Array(0) }));
  assert.equal(empty.edits.idx.length, 0);
});

test('a damaged welcome is refused, not half-read', () => {
  const good = encodeWelcome({ t: 'welcome' }, { idx: new Uint32Array([1, 2]), ids: new Uint8Array([3, 4]) });
  assert.equal(decodeWelcome(good.subarray(0, good.length - 1)), null);
  assert.equal(decodeWelcome(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])), null);
  assert.equal(decodeWelcome(new Uint8Array(3)), null);
});

test('ids: the host\'s own player is host on the wire, and each client is local on its own page', () => {
  assert.deepEqual(wireIds({ id: 'local', by: 'local', source: { by: 'local', type: 'player' } }), { id: 'host', by: 'host', source: { by: 'host', type: 'player' } });
  assert.deepEqual(wireIds({ id: 'e5', by: 'c2' }), { id: 'e5', by: 'c2' });
  assert.deepEqual(localIds({ id: 'c2', playerId: 'c2', by: 'host', source: { by: 'c2' } }, 'c2'), { id: 'local', playerId: 'local', by: 'host', source: { by: 'local' } });
  const p = { id: 'c2' };
  localIds(p, 'c2');
  assert.equal(p.id, 'c2', 'the original payload is left alone');
});

test('frame bodies: malformed text is no messages, never an exception', () => {
  assert.deepEqual(unpack(pack([{ t: 'block', x: 1 }, { t: 'time', t2: 0.5 }])), [{ t: 'block', x: 1 }, { t: 'time', t2: 0.5 }]);
  assert.deepEqual(unpack('not json'), []);
  assert.deepEqual(unpack('{"t":"block"}'), []);
  assert.deepEqual(unpack('[1, null, {"x":1}, {"t":"you"}]'), [{ t: 'you' }]);
  assert.ok(okArg(3) && okArg('stone') && okArg(null) && okArg(true));
  assert.ok(!okArg(NaN) && !okArg({}) && !okArg([1]) && !okArg('x'.repeat(201)));
});

test('relay addresses: same origin by default, http becomes ws, a bare host gets /relay', () => {
  assert.equal(relayUrl(null, { protocol: 'https:', host: 'game.example' }), 'wss://game.example/relay');
  assert.equal(relayUrl(null, { protocol: 'http:', host: '127.0.0.1:8205' }), 'ws://127.0.0.1:8205/relay');
  assert.equal(relayUrl('https://memory.fly.dev'), 'wss://memory.fly.dev/relay');
  assert.equal(relayUrl('wss://memory.fly.dev/other'), 'wss://memory.fly.dev/other');
  assert.equal(relayUrl('192.168.1.20:8080', { protocol: 'http:', host: 'x' }), 'ws://192.168.1.20:8080/relay');
  assert.equal(relayUrl('loopback'), 'loopback');
  assert.equal(relayUrl(null, null), null);
});

test('room codes are four easy letters', () => {
  for (let i = 0; i < 200; i++) assert.ok(isRoomCode(randomRoom()));
  assert.ok(!isRoomCode('ABCO') && !isRoomCode('abcd') && !isRoomCode('ABC'));
});

test('the relay: the URL first, then this server\'s own, then the configured one for static hosting', async () => {
  const { chooseRelay } = await import('../src/net/transport.js');
  const yes = async () => true, no = async () => false, broken = async () => { throw new Error('offline'); };
  assert.equal(await chooseRelay({ asked: 'wss://vm.example/relay', fallback: 'wss://other/relay', ownRelay: no }), 'wss://vm.example/relay');
  assert.equal(await chooseRelay({ asked: null, fallback: null, ownRelay: no }), null, 'nothing configured: this server');
  assert.equal(await chooseRelay({ asked: null, fallback: 'wss://vm.example/relay', ownRelay: yes }), null, 'served by relay/server.js: keep its /relay');
  assert.equal(await chooseRelay({ asked: null, fallback: 'wss://vm.example/relay', ownRelay: no }), 'wss://vm.example/relay', 'GitHub Pages: the configured relay');
  assert.equal(await chooseRelay({ asked: null, fallback: 'wss://vm.example/relay', ownRelay: broken }), 'wss://vm.example/relay');
});

test('config: a page on static hosting reaches the shared world on Render', async () => {
  const { configFor, parseLaunch } = await import('../src/config.js');
  const fs = await import('node:fs');
  const relay = configFor(parseLaunch('?mode=multiplayer')).net.relay;
  assert.equal(relay, 'wss://memory-game-world.onrender.com/relay');
  const name = fs.readFileSync(new URL('../render.yaml', import.meta.url), 'utf8').match(/^\s*name:\s*(\S+)/m)[1];
  assert.equal(new URL(relay).host, name + '.onrender.com', 'the service render.yaml names');
  assert.equal(configFor(parseLaunch('?mode=parkour')).net.relay, relay, 'parkour\'s ghosts use it too');
});
