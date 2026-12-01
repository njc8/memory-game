// The shared world (server/world.js) as relay/server.js runs it: in node, no browser, no player of its own.
// Clients are node games with the real generated flat world, talking over the real relay's WebSockets.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileStorage, loadWorld } from '../server/node.js';
import { createRelay } from '../relay/server.js';
import { createNet } from '../src/net/net.js';
import { createSave } from '../src/core/save.js';
import { configFor, parseLaunch } from '../src/config.js';
import { BLOCK, BLOCKS, AIR } from '../src/world/blocks.js';
import { WORLD_ROOM } from '../src/net/protocol.js';
import { makeGame, runLoop, until, sleep, sameWorld } from './net-harness.mjs';

const { createWorld } = await loadWorld();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'memory-world-'));

// A relay, the shared world inside it, and node clients that join it by name.
async function shared({ dir = null, pvp = true, saveEvery = 30 } = {}) {
  const relay = createRelay({ port: 0, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
  await relay.listen();
  const url = `ws://127.0.0.1:${relay.port}/relay`;
  const world = createWorld({ relay: relay.local, storage: dir ? fileStorage(dir) : null, pvp, log: null, tickMs: 20, saveEvery });
  await world.ready;
  const games = [];
  const stop = runLoop(games);
  return {
    relay, url, world, games,
    async join(name) {
      const g = makeGame({ mode: 'join', name, generated: true });
      games.push(g);
      g.net = createNet(g, { role: 'client', room: WORLD_ROOM, name, relay: url });
      await g.net.ready;
      return g;
    },
    async end({ keepWorld = false } = {}) {
      stop();
      for (const g of games) g.net.close();
      if (!keepWorld) world.close();
      await relay.close();
      await sleep(20);
    },
  };
}

// A breakable ground cell two steps from a player, with air above it (the flat world's grass).
function groundBy(g) {
  const p = g.localPlayer.body.pos, w = g.world;
  for (let r = 2; r < 5; r++) for (const [dx, dz] of [[0, -r], [r, 0], [0, r], [-r, 0]]) {
    const x = Math.floor(p.x) + dx, z = Math.floor(p.z) + dz, y = w.topY(x, z);
    if (Math.abs(y + 1 - p.y) < 0.6 && BLOCKS[w.get(x, y, z)].breakable && BLOCKS[w.get(x, y, z)].solid && w.get(x, y + 1, z) === AIR) return { x, y, z };
  }
  return null;
}

test('the shared world boots in node with no browser, and two players join it by name, build and see each other', async () => {
  const s = await shared();
  try {
    const host = s.world.game;
    assert.equal(host.localPlayer, null, 'no player of its own');
    assert.equal(host.net.room, WORLD_ROOM);
    assert.equal(host.config.creative.pvp, true, 'fighting is on by default');
    const sam = await s.join('Sam'), kim = await s.join('Kim');
    assert.ok(sameWorld(host, sam) && sameWorld(sam, kim), 'both have the world exactly');
    assert.deepEqual(host.net.players.map(p => p.name), ['Sam', 'Kim']);
    await until(() => sam.entities.playerModel(kim.net.id) && kim.entities.playerModel(sam.net.id), 3000, 'each sees the other');

    const c = groundBy(sam);
    assert.ok(c, 'some ground to dig');
    assert.equal(sam.authority.breakBlock('local', c.x, c.y, c.z), true);
    const dug = sam.world.get(c.x, c.y, c.z);
    await until(() => host.world.get(c.x, c.y, c.z) === dug && kim.world.get(c.x, c.y, c.z) === dug, 3000, 'the dig reaches the world and Kim');
    sam.authority.setSlot('local', 0, 'bricks');
    assert.equal(sam.authority.placeBlock('local', c.x, c.y, c.z, 'bricks'), true);
    await until(() => kim.world.get(c.x, c.y, c.z) === BLOCK.bricks.id && host.world.get(c.x, c.y, c.z) === BLOCK.bricks.id, 3000, 'the brick reaches everyone');

    // The world goes on by itself while someone is in it: time and creatures, with no browser hosting.
    const t0 = host.time.t;
    await until(() => host.entities.list.some(e => e.type !== 'player'), 5000, 'creatures come round the players');
    await until(() => kim.entities.list.some(e => e.type !== 'player'), 3000, 'and Kim sees them');
    await until(() => host.time.t > t0, 2000, 'time runs');
  } finally { await s.end(); }
});

test('with nobody in it the world stands still; it saves as it goes, and when the last player leaves', async () => {
  const dir = tmpDir();
  const s = await shared({ dir, saveEvery: 0.3 });
  const load = () => createSave(configFor(parseLaunch('?mode=host'), { server: true }), fileStorage(dir)).load();
  try {
    const host = s.world.game;
    const t0 = host.time.t;
    await sleep(150);
    assert.equal(host.time.t, t0, 'nobody here: time waits');
    const sam = await s.join('Sam');
    await until(() => host.time.t > t0, 2000, 'someone here: time runs');
    sam.authority.setSlot('local', 4, 'lantern');
    await until(() => host.players.get(sam.net.id).inventory.slots[4] === 'lantern', 3000);
    await until(() => { const d = load(); return d && d.players && d.players.Sam && d.players.Sam.inventory.slots[4] === 'lantern'; }, 3000, 'saved while Sam plays');
    fs.rmSync(dir, { recursive: true, force: true });
    sam.net.close();
    await until(() => host.net.players.length === 0, 3000);
    const t1 = host.time.t;
    await sleep(150);
    assert.equal(host.time.t, t1, 'empty again: still');
    const back = load();
    assert.ok(back, 'written again when Sam left');
    assert.equal(back.players.Sam.inventory.slots[4], 'lantern');
  } finally { await s.end(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a new server on the same disk brings the world back: the builds, and each player\'s satchel by name', async () => {
  const dir = tmpDir();
  let cell = null;
  const a = await shared({ dir });
  try {
    const sam = await a.join('Sam');
    cell = groundBy(sam);
    sam.authority.setSlot('local', 0, 'gold_block');
    sam.authority.setSlot('local', 7, 'bookshelf');
    sam.authority.breakBlock('local', cell.x, cell.y, cell.z);
    sam.authority.placeBlock('local', cell.x, cell.y, cell.z, 'gold_block');
    await until(() => a.world.game.world.get(cell.x, cell.y, cell.z) === BLOCK.gold_block.id, 3000);
    await until(() => a.world.game.players.get(sam.net.id).inventory.slots[7] === 'bookshelf', 3000);
  } finally { await a.end(); }                                          // closes the world: it saves

  const b = await shared({ dir });
  try {
    assert.equal(b.world.game.world.get(cell.x, cell.y, cell.z), BLOCK.gold_block.id, 'the build came back');
    const sam = await b.join('Sam');
    assert.equal(sam.world.get(cell.x, cell.y, cell.z), BLOCK.gold_block.id, 'and reaches a player who joins');
    assert.equal(sam.localPlayer.inventory.slots[7], 'bookshelf', 'Sam keeps the satchel');
    const kim = await b.join('Kim');
    assert.notEqual(kim.localPlayer.inventory.slots[7], 'bookshelf', 'which is Sam\'s, not everyone\'s');
  } finally { await b.end(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('fighting is on by default, and the server can turn it off', async () => {
  for (const pvp of [false, true]) {
    const s = await shared({ pvp });
    try {
      assert.equal(s.world.game.config.creative.pvp, pvp);
    } finally { await s.end(); }
  }
});

test('node relay/server.js runs the world, writes it on SIGTERM, and says where everything is', async () => {
  const dir = tmpDir();
  const child = spawn(process.execPath, [path.join(ROOT, 'relay/server.js'), '--port', '0', '--host', '127.0.0.1', '--data', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  const exited = new Promise(r => child.on('exit', code => r(code)));
  const stop = runLoop([]);
  let sam = null;
  try {
    await until(() => /Memory Game on http:\/\/127\.0\.0\.1:(\d+)\//.test(out), 20000, 'the server says where it is');
    const port = Number(out.match(/Memory Game on http:\/\/127\.0\.0\.1:(\d+)\//)[1]);
    assert.match(out, /the shared world in room WORLD/);
    const health = await (await fetch(`http://127.0.0.1:${port}/relay/health`)).json();
    assert.deepEqual(health.world, { players: 0, creatures: 0, day: 1, t: 0.3 });
    sam = makeGame({ mode: 'join', name: 'Sam', generated: true });
    const loop = runLoop([sam]);
    sam.net = createNet(sam, { role: 'client', room: WORLD_ROOM, name: 'Sam', relay: `ws://127.0.0.1:${port}/relay` });
    await sam.net.ready;
    const c = groundBy(sam);
    sam.authority.setSlot('local', 0, 'stone_bricks');
    sam.authority.breakBlock('local', c.x, c.y, c.z);
    sam.authority.placeBlock('local', c.x, c.y, c.z, 'stone_bricks');
    await sleep(400);                                                  // the intents reach the server
    child.kill('SIGTERM');
    assert.equal(await exited, 0, 'a clean exit');
    loop();
    const back = createSave(configFor(parseLaunch('?mode=host'), { server: true }), fileStorage(dir)).load();
    const i = sam.world.index(c.x, c.y, c.z), at = [...back.edits.idx].indexOf(i);
    assert.ok(at >= 0 && back.edits.ids[at] === BLOCK.stone_bricks.id, 'the brick is in the save');
    assert.equal(back.players.Sam.inventory.slots[0], 'stone_bricks', 'and Sam, still playing, with the satchel');
  } finally {
    stop();
    if (sam && sam.net) sam.net.close();
    if (child.exitCode == null) child.kill('SIGKILL');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a page keeps trying while the server sleeps, and gets in by itself once it wakes', async () => {
  const probe = (await import('node:http')).createServer();
  await new Promise(r => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port;
  await new Promise(r => probe.close(r));
  const sam = makeGame({ mode: 'join', name: 'Sam', generated: true });
  const stop = runLoop([sam]);
  let settled = null, relay = null, world = null;
  try {
    sam.net = createNet(sam, { name: 'Sam', relay: `ws://127.0.0.1:${port}/relay`, keepTrying: true });
    assert.equal(sam.net.role, 'client');
    assert.equal(sam.net.room, WORLD_ROOM, 'a page goes to the shared world by default');
    sam.net.ready.then(() => { settled = 'in'; }, e => { settled = e.reason; });
    await sleep(2500);
    assert.equal(settled, null, 'no answer is not a failure: still trying');
    assert.notEqual(sam.net.status, 'error');
    assert.ok(sam.saw('net:status', e => e.error === 'unreachable'), 'it knows the server is not there');

    relay = createRelay({ port, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
    world = createWorld({ relay: relay.local, log: null, tickMs: 20 });
    await relay.listen();
    await until(() => settled === 'in', 10000, 'in, once the server wakes');
    assert.equal(sam.net.status, 'open');
    assert.ok(sameWorld(world.game, sam));

    // It drops (the server restarts): the page keeps playing and comes back by itself.
    world.close();
    await until(() => sam.net.status === 'reconnecting', 3000);
    world = createWorld({ relay: relay.local, log: null, tickMs: 20 });
    await until(() => sam.net.status === 'open', 10000, 'back after the restart');
  } finally {
    stop();
    sam.net.close();
    if (world) world.close();
    if (relay) await relay.close();
  }
});
