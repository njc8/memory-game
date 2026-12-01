// Presence through the real relay (relay/server.js) and the real transport (src/net/transport.js), with node's
// own WebSocket: three climbers in the PARKOUR peer room see each other, one leaves and is gone at once, the
// relay going away and coming back is survived, and a relay that is not there costs one quiet warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRelay } from '../relay/server.js';
import { createPresence } from '../src/net/presence.js';
import { sampleTrack } from '../src/entities/puppet.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(10); }
  return false;
}
const quiet = () => { const l = { warns: [] }; l.warn = m => l.warns.push(m); return l; };
// Tick every presence at 60 Hz in the background, like the game's frames.
function ticker(list) {
  const id = setInterval(() => { for (const p of list) p.update(1 / 60); }, 16);
  return () => clearInterval(id);
}
const climber = (name, x, o = {}) => ({ name, x, y: 30, z: 5, yaw: 0, pitch: 0, cp: 1, done: false, best: null, ...o });

test('three climbers in the peer room see each other, and a leaver is gone at once', { timeout: 20000 }, async () => {
  const relay = createRelay({ port: 0, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
  await relay.listen();
  const url = `ws://127.0.0.1:${relay.port}/relay`;
  const [ada, sam, kit] = ['Ada', 'Sam', 'Kit'].map(name => createPresence({ url, name, log: quiet() }));
  const all = [ada, sam, kit];
  const stop = ticker(all);
  try {
    assert.ok(await until(() => all.every(p => p.status === 'open')), 'all three joined: ' + all.map(p => p.status));
    ada.send(climber('Ada', 1)); sam.send(climber('Sam', 2)); kit.send(climber('Kit', 3, { done: true, time: 61.24, best: 61.2 }));
    assert.ok(await until(() => all.every(p => p.peers.size === 2)), 'each sees the other two: ' + all.map(p => p.peers.size));
    const seen = [...ada.peers.values()].map(p => p.name).sort();
    assert.deepEqual(seen, ['Kit', 'Sam']);
    const k = [...ada.peers.values()].find(p => p.name === 'Kit');
    assert.equal(k.done, true);
    assert.equal(k.time, 61.2);
    assert.ok(![...ada.peers.keys()].includes(ada.id), 'never yourself');
    // Sam runs: Ada's track of him moves along
    for (let i = 1; i <= 10; i++) { sam.send(climber('Sam', 2 + i * 0.4)); await sleep(100); }
    const s = [...ada.peers.values()].find(p => p.name === 'Sam');
    const out = {};
    assert.ok(await until(() => s.x > 5.9));
    assert.ok(sampleTrack(s.track, performance.now() / 1000, out) && out.x > 4.5, 'drawn a moment behind, moving: ' + out.x);
    // Kit closes the page: the others drop Kit on the relay's close notice, long before the 5 s timeout
    const t0 = Date.now();
    kit.close();
    assert.ok(await until(() => ada.peers.size === 1 && sam.peers.size === 1, 2000), 'gone: ' + ada.peers.size);
    assert.ok(Date.now() - t0 < 1500);
    // nobody sent more than about ten states a second
    assert.ok(sam.stats.sent < 30, 'sent ' + sam.stats.sent);
  } finally {
    stop();
    for (const p of all) p.close();
    await relay.close();
  }
});

test('the relay goes away and comes back: presence reconnects by itself', { timeout: 20000 }, async () => {
  let relay = createRelay({ port: 0, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
  await relay.listen();
  const port = relay.port, url = `ws://127.0.0.1:${port}/relay`;
  const a = createPresence({ url, name: 'Ada', log: quiet() }), b = createPresence({ url, name: 'Bo', log: quiet() });
  const stop = ticker([a, b]);
  try {
    a.send(climber('Ada', 1)); b.send(climber('Bo', 2));
    assert.ok(await until(() => a.peers.size === 1 && b.peers.size === 1));
    await relay.close();
    assert.ok(await until(() => a.status === 'waiting' && b.status === 'waiting'), 'noticed: ' + a.status);
    assert.equal(a.peers.size, 0);
    relay = createRelay({ port, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
    await relay.listen();
    assert.ok(await until(() => a.peers.size === 1 && b.peers.size === 1, 8000), 'together again: ' + a.status + ' ' + a.peers.size);
  } finally {
    stop(); a.close(); b.close();
    await relay.close();
  }
});

test('no relay listening: one quiet warning, no throw, nobody seen', { timeout: 10000 }, async () => {
  const relay = createRelay({ port: 0, host: '127.0.0.1', log: null });
  await relay.listen();
  const port = relay.port;
  await relay.close();                               // a port nothing listens on
  const log = quiet();
  const p = createPresence({ url: `ws://127.0.0.1:${port}/relay`, name: 'Ada', log });
  const stop = ticker([p]);
  try {
    p.send(climber('Ada', 1));
    assert.ok(await until(() => p.status === 'waiting'));
    await sleep(2500);                               // a retry or two
    assert.ok(p.stats.connects >= 2, 'it tries again: ' + p.stats.connects);
    assert.equal(log.warns.length, 1, log.warns.join(' | '));
    assert.equal(p.peers.size, 0);
  } finally { stop(); p.close(); }
});

test('over the loopback (pages of one origin, no server) two climbers see each other too', { timeout: 10000 }, async () => {
  const a = createPresence({ url: 'loopback', name: 'Ada', log: quiet() }), b = createPresence({ url: 'loopback', name: 'Bo', log: quiet() });
  const stop = ticker([a, b]);
  try {
    a.send(climber('Ada', 1)); b.send(climber('Bo', 2));
    assert.ok(await until(() => a.peers.size === 1 && b.peers.size === 1), a.status + ' ' + a.peers.size);
    assert.equal([...a.peers.values()][0].name, 'Bo');
    b.close();
    assert.ok(await until(() => a.peers.size === 0, 3000), 'Bo goes when Bo closes');
  } finally { stop(); a.close(); b.close(); }
});
