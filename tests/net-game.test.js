// Multiplayer end to end in node: a host page and client pages (real world, light, authority, items) talk
// through the real relay (relay/server.js) or the BroadcastChannel loopback. Each test starts a fresh room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRelay } from '../relay/server.js';
import { createNet } from '../src/net/net.js';
import { createSave } from '../src/core/save.js';
import { WAKE_PROTECTION } from '../src/core/authority.js';
import { BLOCK, AIR } from '../src/world/blocks.js';
import { items } from '../src/items/items.js';
import { makeGame, runLoop, until, sleep, installStorage, GROUND } from './net-harness.mjs';

const storage = installStorage();

async function session(kind = 'relay') {
  let relay = null, url = 'loopback';
  if (kind === 'relay') {
    relay = createRelay({ port: 0, host: '127.0.0.1', log: null, heartbeatMs: 60000 });
    await relay.listen();
    url = `ws://127.0.0.1:${relay.port}/relay`;
  }
  const games = [];
  const stop = runLoop(games);
  const s = {
    relay, url, games,
    async host(opts = {}) {
      const g = makeGame({ mode: 'host', name: opts.name || 'Ada' });
      if (opts.before) opts.before(g);
      games.push(g);
      g.net = createNet(g, { role: 'host', room: opts.room, relay: url });
      await g.net.ready;
      return g;
    },
    client(name, room) {
      const g = makeGame({ mode: 'join', name, room });
      games.push(g);
      g.net = createNet(g, { role: 'client', room, name, relay: url });
      return g;
    },
    async join(name, room) { const g = s.client(name, room); await g.net.ready; return g; },
    async end() {
      stop();
      for (const g of games) if (g.net) g.net.close();
      if (relay) await relay.close();
      await sleep(20);
    },
  };
  return s;
}

const front = (g, dz = -2) => { const p = g.localPlayer.body.pos; return { x: Math.floor(p.x), y: GROUND, z: Math.floor(p.z) + dz }; };
// Walk a client's body to a point at a believable pace (the host sends back jumps no one could make).
async function walkTo(g, to) {
  const p = g.localPlayer.body.pos;
  for (;;) {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.01) return;
    const step = Math.min(d, 0.4);
    p.x += dx / d * step; p.z += dz / d * step;
    await sleep(50);
  }
}
const sameWorld = (a, b) => a.world.data.length === b.world.data.length && a.world.data.every((v, i) => v === b.world.data[i]);

test('a client gets the host\'s world: edits, light, notes, time, players', async () => {
  const s = await session();
  try {
    const host = await s.host({
      before(g) {
        const c = front(g);
        g.authority.breakBlock('local', c.x, c.y, c.z);              // a hole
        g.authority.placeBlock('local', c.x + 2, c.y + 1, c.z, 'glowstone' in BLOCK ? 'glowstone' : 'torch');   // a light
        g.world.set(c.x - 2, c.y + 1, c.z, BLOCK.sign.id);
        g.world.notes.set((c.x - 2) + ',' + (c.y + 1) + ',' + c.z, { text: 'hello', by: 'Ada', at: 1 });
        g.time.t = 0.55; g.time.day = 3;
      },
    });
    assert.equal(host.net.status, 'open');
    assert.match(host.net.room, /^[A-Z]{4}$/);
    const sam = await s.join('Sam', host.net.room);
    assert.equal(sam.net.status, 'open');
    assert.ok(sameWorld(host, sam), 'same blocks');
    assert.deepEqual([...sam.world.edits.entries()].sort(), [...host.world.edits.entries()].sort());
    assert.ok(host.light.sky.every((v, i) => v === sam.light.sky[i]), 'same sky light');
    assert.ok(host.light.block.every((v, i) => v === sam.light.block[i]), 'same block light (the torch)');
    assert.ok(sam.renderer.remesh.keys >= sam.world.cx * sam.world.cz, 'every chunk remeshed');
    assert.deepEqual([...sam.world.notes.entries()], [...host.world.notes.entries()]);
    assert.ok(Math.abs(sam.time.t - host.time.t) < 0.01 && sam.time.day === 3);
    assert.equal(sam.net.id, 'c1');
    assert.equal(sam.localPlayer.name, 'Sam');
    await until(() => sam.net.players.length === 2 && host.net.players.length === 2);
    assert.deepEqual(sam.net.players.map(p => [p.id, p.name, p.me]), [['host', 'Ada', false], ['c1', 'Sam', true]]);
    assert.ok(host.saw('player:joined', e => e.name === 'Sam'));
    assert.equal(host.players.get('c1').name, 'Sam');
    assert.equal(host.players.get('c1').unlocked.size, items.ITEMS.length, 'creative: everything remembered');
  } finally { await s.end(); }
});

test('a client\'s break shows at once, reaches the host and the others, and is not echoed back', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    const c = front(sam);
    assert.equal(sam.authority.breakBlock('local', c.x, c.y, c.z), true);
    assert.equal(sam.world.get(c.x, c.y, c.z), AIR, 'predicted on the breaker\'s page');
    await until(() => host.world.get(c.x, c.y, c.z) === AIR && kim.world.get(c.x, c.y, c.z) === AIR);
    assert.ok(host.saw('block:broken', e => e.by === 'c1' && e.x === c.x));
    await until(() => kim.saw('block:broken', e => e.by === 'c1' && e.x === c.x));
    await sleep(80);
    assert.equal(sam.count('block:broken'), 1, 'only its own prediction, no echo');
    assert.ok(host.audio.played.some(([n]) => n === 'break'), 'the host hears someone else break a block');
    assert.ok(kim.audio.played.some(([n]) => n === 'break'));

    assert.equal(sam.authority.placeBlock('local', c.x, c.y, c.z, 'stone_bricks'), true);
    await until(() => kim.world.get(c.x, c.y, c.z) === BLOCK.stone_bricks.id && host.world.get(c.x, c.y, c.z) === BLOCK.stone_bricks.id);
    assert.ok(sameWorld(host, sam) && sameWorld(host, kim));
  } finally { await s.end(); }
});

test('the host refuses what it must and the client takes the host\'s word', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    // Sam thinks the cell where the host stands is free (Sam's page knows only Sam's body); the host does not.
    const hp = host.localPlayer.body.pos, at = { x: Math.floor(hp.x), y: Math.floor(hp.y), z: Math.floor(hp.z) };
    sam.localPlayer.body.pos.z = hp.z + 2;                       // stand two steps away, facing the host
    assert.equal(sam.authority.placeBlock('local', at.x, at.y, at.z, 'stone'), true);
    assert.equal(sam.world.get(at.x, at.y, at.z), BLOCK.stone.id, 'shown at once');
    await until(() => sam.world.get(at.x, at.y, at.z) === AIR, 3000, 'the correction');
    assert.equal(host.world.get(at.x, at.y, at.z), AIR);
    await until(() => sameWorld(host, sam));
  } finally { await s.end(); }
});

test('bodies stream both ways as player models, and an impossible jump is sent back', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    const b = sam.localPlayer.body.pos;
    b.x += 3; b.z += 1; sam.localPlayer.yaw = 1.25;
    await until(() => Math.abs(host.players.get('c1').body.pos.x - b.x) < 0.02);
    assert.ok(Math.abs(host.players.get('c1').yaw - 1.25) < 0.01);
    await until(() => host.entities.playerModel('c1') && Math.abs(host.entities.playerModel('c1').body.pos.x - b.x) < 0.02, 2000, 'the host draws Sam');
    await until(() => kim.entities.playerModel('c1') && Math.abs(kim.entities.playerModel('c1').body.pos.x - b.x) < 0.02, 2000, 'Kim draws Sam');
    assert.equal(kim.entities.playerModel('c1').name, 'Sam');
    await until(() => sam.entities.playerModel('host') && sam.entities.playerModel('c2'), 2000, 'Sam draws the host and Kim');
    assert.equal(sam.entities.playerModel('c1'), null, 'never itself');
    assert.equal(host.entities.snapshot().filter(e => e.type === 'player').length, 2);
    await sleep(150);
    assert.ok(sam.entities.list.every(e => e.type !== 'player' || e.playerId !== 'c1'), 'player models are not sent as creatures');

    const before = { ...host.players.get('c1').body.pos };
    b.x += 120;                                                   // across the world in one step
    await until(() => Math.abs(b.x - before.x) < 0.5, 3000, 'pulled back');
    assert.ok(Math.abs(host.players.get('c1').body.pos.x - before.x) < 0.5);
  } finally { await s.end(); }
});

test('PvP: a client hits the host, the host hits back, the client is shoved, falls and wakes up', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    host.advance(WAKE_PROTECTION + 1);
    await until(() => sam.entities.playerModel('host') && host.entities.playerModel('c1'));
    const hostModel = sam.entities.playerModel('host');
    assert.equal(sam.authority.attackEntity('local', hostModel.id), true);
    await until(() => host.localPlayer.health === host.localPlayer.maxHealth - 1, 2000, 'the host is hurt');
    assert.ok(host.saw('player:damaged', e => e.id === 'local' && e.source.by === 'c1'));
    await until(() => sam.saw('player:damaged', e => e.id === 'host' && e.source.by === 'local'), 2000, 'Sam sees whom it hit');

    host.advance(1);
    const vz = sam.localPlayer.body.vel.z;
    assert.equal(host.authority.attackEntity('local', host.entities.playerModel('c1').id), true);
    await until(() => sam.saw('player:damaged', e => e.id === 'local'), 2000, 'Sam feels it');
    assert.equal(sam.localPlayer.health, 19);
    assert.notEqual(sam.localPlayer.body.vel.z, vz, 'shoved');
    assert.equal(host.players.get('c1').health, 19);

    host.authority.damagePlayer('c1', 99, { type: 'player', by: 'local' });
    await until(() => sam.saw('player:died', e => e.id === 'local'), 2000, 'Sam loses the thread');
    assert.equal(sam.localPlayer.dead, true);
    sam.localPlayer.body.pos.x += 5;
    assert.equal(sam.authority.respawn('local'), true);
    assert.equal(sam.localPlayer.dead, false, 'wakes at once on its own page');
    assert.equal(sam.localPlayer.health, 20);
    await until(() => host.players.get('c1').dead === false && host.players.get('c1').health === 20);
    await sleep(150);
    assert.equal(sam.count('player:respawned', e => e.id === 'local'), 1, 'its own wake-up, no echo from the host');
    assert.equal(sam.localPlayer.dead, false);
    const woke = { ...sam.localPlayer.body.pos };
    assert.ok(Math.hypot(woke.x - host.world.spawn.x, woke.z - host.world.spawn.z) > 2, 'on Sam\'s own spot, not on top of the host');
    await until(() => Math.hypot(host.players.get('c1').body.pos.x - woke.x, host.players.get('c1').body.pos.z - woke.z) < 0.05, 2000, 'the host agrees where Sam woke');
    await sleep(150);
    assert.ok(Math.hypot(sam.localPlayer.body.pos.x - woke.x, sam.localPlayer.body.pos.z - woke.z) < 0.05, 'and Sam was never moved after waking');
  } finally { await s.end(); }
});

test('PvP off: nobody is hurt', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    host.advance(WAKE_PROTECTION + 1);
    host.config.creative.pvp = false;
    await until(() => sam.entities.playerModel('host'));
    sam.authority.attackEntity('local', sam.entities.playerModel('host').id);
    await sleep(150);
    assert.equal(host.localPlayer.health, host.localPlayer.maxHealth);
  } finally { await s.end(); }
});

test('creatures: snapshots reach clients, a client shears a sheep and remembers the wool, naming travels', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sp = host.localPlayer.body.pos;
    const sheep = host.entities.spawn('sheep', sp.x + 2, sp.y, sp.z);
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    assert.ok(sam.entities.get(sheep.id), 'in the welcome');
    host.players.get('c1').unlocked.delete('wool_white');           // so remembering it is news
    sam.localPlayer.unlocked.delete('wool_white');
    await sleep(100);
    assert.equal(sam.authority.attackEntity('local', sheep.id), true);
    await until(() => sam.saw('item:unlocked', e => e.id === 'local' && e.key === 'wool_white'), 2000, 'Sam is told it remembers wool');
    await until(() => sam.localPlayer.unlocked.has('wool_white'));
    assert.equal(kim.saw('item:unlocked'), false, 'only Sam hears about Sam\'s memories');
    await until(() => kim.saw('entity:sheared', e => e.id === sheep.id && e.by === 'c1'));

    sam.advance(1);
    assert.equal(sam.authority.nameEntity('local', sheep.id, 'Woolbert'), true);
    assert.equal(sam.entities.get(sheep.id).name, 'Woolbert', 'named at once on Sam\'s page');
    await until(() => sheep.name === 'Woolbert');
    await until(() => kim.entities.get(sheep.id) && kim.entities.get(sheep.id).name === 'Woolbert');
    assert.ok(kim.saw('entity:named', e => e.id === sheep.id && e.by === 'c1'));
    await sleep(100);
    assert.equal(sam.count('entity:named'), 1, 'no echo for the namer');

    host.entities.remove(sheep.id);
    await until(() => !kim.entities.get(sheep.id), 2000, 'gone on clients too');
  } finally { await s.end(); }
});

test('words on a sign travel with their author', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    const c = front(sam, -2);
    sam.authority.placeBlock('local', c.x, c.y + 1, c.z, 'sign');
    await until(() => host.world.get(c.x, c.y + 1, c.z) === BLOCK.sign.id);
    assert.equal(sam.authority.writeNote('local', c.x, c.y + 1, c.z, 'meet at the pond'), true);
    const key = c.x + ',' + (c.y + 1) + ',' + c.z;
    await until(() => host.world.notes.get(key) && kim.world.notes.get(key) && sam.world.notes.get(key));
    assert.equal(kim.world.notes.get(key).text, 'meet at the pond');
    assert.equal(kim.world.notes.get(key).by, 'Sam');
    assert.ok(kim.saw('note:changed', e => e.text === 'meet at the pond' && e.by === 'c1'));
    assert.ok(sam.saw('note:changed', e => e.text === 'meet at the pond' && e.by === 'local'));

    await walkTo(kim, sam.localPlayer.body.pos);                           // Kim walks over to the sign
    await until(() => Math.abs(host.players.get(kim.net.id).body.pos.z - sam.localPlayer.body.pos.z) < 0.05);
    assert.equal(kim.authority.breakBlock('local', c.x, c.y + 1, c.z), true);   // the sign goes, its words with it
    await until(() => !host.world.notes.has(key) && !sam.world.notes.has(key) && !kim.world.notes.has(key));
  } finally { await s.end(); }
});

test('the satchel: moves are instant, a burst of hotbar picks never snaps back, the host agrees', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    assert.equal(sam.authority.setSlot('local', 0, 'diamond_block'), true);
    assert.equal(sam.localPlayer.inventory.slots[0], 'diamond_block');
    for (let i = 1; i <= 8; i++) sam.authority.selectSlot('local', i);
    await until(() => host.players.get('c1').inventory.selected === 8 && host.players.get('c1').inventory.slots[0] === 'diamond_block');
    await sleep(150);
    const picks = sam.events.filter(([t, p]) => t === 'inventory:selected' && p.id === 'local').map(([, p]) => p.slot);
    assert.deepEqual(picks.slice(-8), [1, 2, 3, 4, 5, 6, 7, 8], 'each pick once, in order, nothing from the host');
    assert.equal(sam.localPlayer.inventory.selected, 8);
    // The host changes Sam's satchel itself (as a sheep's wool would): Sam's page follows.
    host.authority.setSlot('c1', 3, 'glass');
    await until(() => sam.localPlayer.inventory.slots[3] === 'glass');
    assert.ok(sam.saw('inventory:changed', e => e.id === 'local'));
  } finally { await s.end(); }
});

test('coming back under the same name keeps the satchel; the same name from someone else gets a number', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    sam.authority.setSlot('local', 0, 'gold_block');
    await until(() => host.players.get('c1').inventory.slots[0] === 'gold_block');
    sam.localPlayer.body.pos.x += 4;
    await until(() => Math.abs(host.players.get('c1').body.pos.x - sam.localPlayer.body.pos.x) < 0.05);
    sam.net.close();
    await until(() => !host.players.has('c1'));
    assert.ok(host.saw('player:left', e => e.name === 'Sam'));
    assert.equal(host.net.playerStates().Sam.inventory.slots[0], 'gold_block');

    const again = await s.join('Sam', host.net.room);
    assert.equal(again.localPlayer.inventory.slots[0], 'gold_block');
    assert.ok(Math.abs(again.localPlayer.body.pos.x - sam.localPlayer.body.pos.x) < 0.05, 'where Sam left off');

    // The same person in a second tab (same token) takes over; someone else called Sam does not.
    const tab2 = await s.join('Sam', host.net.room);
    await until(() => again.net.status === 'closed');
    assert.equal(again.net.error, 'replaced');
    assert.equal(tab2.localPlayer.name, 'Sam');
    storage.setItem('memory-game-player', 'another-person');
    const other = await s.join('Sam', host.net.room);
    assert.equal(other.localPlayer.name, 'Sam 2');
    assert.equal(tab2.net.status, 'open');
  } finally { await s.end(); }
});

test('the host\'s save keeps everyone\'s satchel by name, and a client never saves', async () => {
  const s = await session();
  try {
    const host = await s.host();
    host.save = createSave(host.config);
    const sam = await s.join('Sam', host.net.room);
    sam.authority.setSlot('local', 5, 'bookshelf');
    await until(() => host.players.get('c1').inventory.slots[5] === 'bookshelf');
    assert.equal(host.save.write(host), true);
    const raw = JSON.parse(storage.getItem(host.config.save.key));
    assert.equal(raw.players.Sam.inventory.slots[5], 'bookshelf');

    sam.save = createSave(sam.config);
    assert.equal(sam.save.write(sam), false);
    assert.equal(sam.save.load(), null);
    const story = storage.getItem(sam.config.save.key);
    sam.save.clear();
    assert.equal(storage.getItem(sam.config.save.key), story, 'a client never clears the story save');

    // The host's page reloads: a new host reads the save and Sam gets the bookshelf back.
    const room = host.net.room;
    host.net.close();
    const host2 = await s.host({ room, before(g) { g.save = createSave(g.config); } });
    assert.equal(host2.net.room, room, 'the same code again');
    await until(() => sam.net.status === 'open' && host2.players.has(sam.net.id), 8000, 'Sam comes back by itself');
    assert.equal(host2.players.get(sam.net.id).inventory.slots[5], 'bookshelf');
  } finally { await s.end(); }
});

test('when the host comes back the client catches up on what changed while it was away', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const room = host.net.room;
    const sam = await s.join('Sam', room);
    host.net.close();
    await until(() => sam.net.status === 'reconnecting');
    assert.equal(sam.authority.breakBlock('local', 1, GROUND, 1), false, 'no building while away');
    const host2 = await s.host({ room, before(g) { g.world.set(5, GROUND + 1, 5, BLOCK.bricks.id); } });
    await until(() => sam.net.status === 'open', 8000);
    assert.equal(sam.world.get(5, GROUND + 1, 5), BLOCK.bricks.id);
    assert.ok(sameWorld(host2, sam));
  } finally { await s.end(); }
});

test('a wrong code says so, and so does a relay that is not there', async () => {
  const s = await session();
  try {
    const lost = s.client('Sam', 'QQQQ');
    await assert.rejects(lost.net.ready, e => e.reason === 'no-room');
    assert.equal(lost.net.status, 'error');
    assert.match(lost.net.message, /code/);
    const g = makeGame({ mode: 'join', name: 'Sam', room: 'ABCD' });
    g.net = createNet(g, { role: 'client', room: 'ABCD', name: 'Sam', relay: 'ws://127.0.0.1:9/relay' });
    await assert.rejects(g.net.ready, e => e.reason === 'unreachable');
  } finally { await s.end(); }
});

test('a client on another version is turned away', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const ws = new WebSocket(`${s.url}?role=client&room=${host.net.room}`);
    const got = [];
    let code = null;
    ws.onmessage = ev => got.push(ev.data);
    ws.onclose = ev => { code = ev.code; };
    await until(() => got.length);
    ws.send('h\n' + JSON.stringify([{ t: 'join', v: 99, name: 'Old' }]));
    await until(() => code != null);
    assert.ok(got.some(f => f.includes('"reject"') && f.includes('version')));
    assert.equal(host.players.size, 1);
  } finally { await s.end(); }
});

test('the host heals remote players over time, as it heals itself', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    host.advance(WAKE_PROTECTION + 1);
    host.authority.damagePlayer('c1', 4, { type: 'player', by: 'local' });
    await until(() => sam.localPlayer.health === 16);
    host.advance(host.config.player.regenDelay + host.config.player.regenEvery + 0.5);
    await until(() => sam.localPlayer.health === 17, 2000);
    assert.ok(sam.saw('player:healed', e => e.id === 'local'));
  } finally { await s.end(); }
});

test('two pages of one browser play through the loopback with no server', async () => {
  const s = await session('loopback');
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    assert.ok(sameWorld(host, sam));
    const c = front(sam);
    sam.authority.breakBlock('local', c.x, c.y, c.z);
    await until(() => host.world.get(c.x, c.y, c.z) === AIR);
    sam.localPlayer.body.pos.x += 2;
    await until(() => Math.abs(host.players.get(sam.net.id).body.pos.x - sam.localPlayer.body.pos.x) < 0.05);
    assert.ok(host.entities.playerModel(sam.net.id));
    sam.net.close();
    await until(() => host.players.size === 1, 3000, 'the host sees Sam go');
  } finally { await s.end(); }
});
