// Chests in multiplayer, in node through the real relay: the welcome carries every chest, a client's take
// or leave goes to the host and comes back to everyone as a change (the way a sign's words do), and a
// shelf follows its block on every page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL } from '../src/net/protocol.js';
import { BLOCK, AIR } from '../src/world/blocks.js';
import { CHEST_SLOTS } from '../src/world/world.js';
import { items } from '../src/items/items.js';
import { session, front, walkTo, until, sleep, installStorage } from './net-harness.mjs';

installStorage();
const CHEST = BLOCK.chest.id;
const shelves = g => JSON.stringify(g.world.serializeChests().sort());
const cell = (c, dx = 0) => ({ x: c.x + dx, y: c.y + 1, z: c.z });
const at = (g, c) => g.world.chestAt(c.x, c.y, c.z);
const chestEvents = (g, type, c) => g.events.filter(([t, e]) => t === type && e.x === c.x && e.y === c.y && e.z === c.z).map(([, e]) => e);

test('the welcome carries every chest, the world\'s own ones marked', async () => {
  const s = await session();
  try {
    let a, b;
    const host = await s.host({
      before(g) {
        a = cell(front(g)); b = cell(front(g), 2);
        g.world.set(a.x, a.y, a.z, CHEST); g.world.set(b.x, b.y, b.z, CHEST);
        g.world.setChest(a.x, a.y, a.z, ['torch', 'diamond'], true);
        g.world.setChest(b.x, b.y, b.z, ['oak_planks']);
      },
    });
    const sam = await s.join('Sam', host.net.room);
    assert.equal(sam.world.get(a.x, a.y, a.z), CHEST);
    assert.deepEqual(at(sam, a), { items: ['torch', 'diamond'], once: true });
    assert.deepEqual(at(sam, b), { items: ['oak_planks'], once: false });
    assert.equal(shelves(sam), shelves(host));
    assert.notEqual(at(sam, a), at(host, a), 'its own copy');
  } finally { await s.end(); }
});

test('a client leaves a copy and another takes it: the host decides and everyone sees the same shelf', async () => {
  const s = await session();
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    const c = cell(front(host));
    assert.equal(host.authority.placeBlock('local', c.x, c.y, c.z, 'chest'), true);
    await until(() => sam.world.get(c.x, c.y, c.z) === CHEST && kim.world.get(c.x, c.y, c.z) === CHEST);

    // Sam leaves a copy of what it carries
    assert.equal(sam.authority.chestPut('local', c.x, c.y, c.z, 'gold_block'), false, 'not carried yet');
    sam.authority.setSlot('local', 2, 'gold_block');
    assert.equal(sam.authority.chestPut('local', c.x, c.y, c.z, 'gold_block'), true);
    assert.equal(at(sam, c), null, 'asked for, not assumed: the host has not answered yet');
    await until(() => at(host, c) && at(sam, c) && at(kim, c), 2000, 'the shelf on every page');
    for (const g of [host, sam, kim]) assert.deepEqual(at(g, c), { items: ['gold_block'], once: false });
    for (const g of [host, sam, kim]) assert.equal(chestEvents(g, 'chest:changed', c).length, 1, 'one change each');
    assert.equal(sam.localPlayer.inventory.get(2), 'gold_block', 'Sam keeps its own');
    assert.equal(sam.authority.chestPut('local', c.x, c.y, c.z, 'gold_block'), false, 'refused on Sam\'s own page: already there');

    // Kim takes it, and remembers it (as if Kim had never seen gold)
    host.players.get(kim.net.id).unlocked.delete('gold_block');
    kim.localPlayer.unlocked.delete('gold_block');
    assert.equal(kim.authority.chestTake('local', c.x, c.y, c.z, 'diamond'), false, 'refused on Kim\'s own page: not on the shelf');
    assert.equal(kim.authority.chestTake('local', c.x, c.y, c.z, 'gold_block'), true);
    await until(() => kim.localPlayer.inventory.has('gold_block'), 2000, 'it lands in Kim\'s satchel');
    await until(() => kim.localPlayer.unlocked.has('gold_block'));
    assert.ok(kim.saw('item:unlocked', e => e.id === 'local' && e.key === 'gold_block' && e.source === 'chest'));
    assert.equal(host.players.get(kim.net.id).inventory.get(0), 'gold_block');
    assert.deepEqual(chestEvents(kim, 'chest:taken', c), [{ ...c, key: 'gold_block', by: 'local' }]);
    await until(() => chestEvents(sam, 'chest:taken', c).length === 1);
    assert.deepEqual(chestEvents(sam, 'chest:taken', c), [{ ...c, key: 'gold_block', by: kim.net.id }]);
    assert.deepEqual(chestEvents(host, 'chest:taken', c), [{ ...c, key: 'gold_block', by: kim.net.id }]);
    await sleep(80);
    for (const g of [host, sam, kim]) {
      assert.deepEqual(at(g, c), { items: ['gold_block'], once: false }, 'nothing runs out');
      assert.equal(chestEvents(g, 'chest:changed', c).length, 1, 'a take from an ordinary chest changes no shelf');
    }
    assert.equal(sam.saw('item:unlocked'), false, 'only Kim hears about Kim\'s memories');

    // the host's own take is seen by the clients, named as the host's
    assert.equal(host.authority.chestTake('local', c.x, c.y, c.z, 'gold_block'), true);
    await until(() => sam.saw('chest:taken', e => e.by === 'host' && e.key === 'gold_block'));
  } finally { await s.end(); }
});

test('a thing from one of the world\'s chests is there once, for everyone', async () => {
  const s = await session();
  try {
    let c;
    const host = await s.host({ before(g) { c = cell(front(g)); g.world.set(c.x, c.y, c.z, CHEST); g.world.setChest(c.x, c.y, c.z, ['torch', 'diamond'], true); } });
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    assert.equal(sam.authority.chestTake('local', c.x, c.y, c.z, 'torch'), true);
    assert.equal(kim.authority.chestTake('local', c.x, c.y, c.z, 'torch'), true, 'both ask before either hears back');
    await until(() => [host, sam, kim].every(g => at(g, c).items.join() === 'diamond'), 2000, 'the torch is gone on every page');
    await sleep(120);
    assert.equal(chestEvents(host, 'chest:taken', c).length, 1, 'only the first one got it');
    assert.deepEqual(chestEvents(host, 'chest:taken', c)[0], { ...c, key: 'torch', by: sam.net.id });
    assert.ok(sam.localPlayer.inventory.has('torch'));
    assert.equal(kim.localPlayer.inventory.has('torch'), false);
    for (const g of [host, sam, kim]) assert.deepEqual(at(g, c), { items: ['diamond'], once: true });
  } finally { await s.end(); }
});

test('breaking a chest takes its shelf away on every page, whoever breaks it', async () => {
  const s = await session();
  try {
    let a, b;
    const host = await s.host({
      before(g) {
        a = cell(front(g)); b = cell(front(g), 2);
        for (const c of [a, b]) { g.world.set(c.x, c.y, c.z, CHEST); g.world.setChest(c.x, c.y, c.z, ['stone', 'glass']); }
      },
    });
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    assert.equal(sam.authority.breakBlock('local', a.x, a.y, a.z), true);
    assert.equal(at(sam, a), null, 'gone at once on the breaker\'s page');
    await until(() => !at(host, a) && !at(kim, a) && kim.world.get(a.x, a.y, a.z) === AIR, 2000, 'gone for the host and for Kim');
    assert.ok(chestEvents(kim, 'chest:changed', a).length >= 1, 'an open chest screen on Kim\'s page would hear it');
    assert.equal(kim.authority.chestTake('local', a.x, a.y, a.z, 'stone'), false);

    assert.equal(host.authority.breakBlock('local', b.x, b.y, b.z), true);
    await until(() => !at(sam, b) && !at(kim, b), 2000, 'the host\'s break too');
    for (const g of [host, sam, kim]) assert.equal(g.world.chests.size, 0);

    // a new chest in the same place starts empty for everyone
    assert.equal(kim.authority.placeBlock('local', a.x, a.y, a.z, 'chest'), true);
    await until(() => host.world.get(a.x, a.y, a.z) === CHEST && sam.world.get(a.x, a.y, a.z) === CHEST);
    await sleep(60);
    for (const g of [host, sam, kim]) assert.equal(at(g, a), null);
  } finally { await s.end(); }
});

test('the host refuses what it must: out of reach, a full shelf, a break it did not allow', async () => {
  const s = await session();
  try {
    let c;
    const host = await s.host({ before(g) { c = cell(front(g)); g.world.set(c.x, c.y, c.z, CHEST); g.world.setChest(c.x, c.y, c.z, ['stone'], false); } });
    const sam = await s.join('Sam', host.net.room);
    const samOnHost = host.players.get(sam.net.id);
    sam.authority.setSlot('local', 0, 'glass');
    await until(() => samOnHost.inventory.get(0) === 'glass');

    // Sam walks off, out of reach. Sam's page does not judge reach for a chest: it asks, and the host says no
    // by changing nothing.
    const p = sam.localPlayer.body.pos;
    await walkTo(sam, { x: c.x + 0.5, z: c.z + 0.5 + 9 });
    await until(() => Math.hypot(samOnHost.body.pos.x - p.x, samOnHost.body.pos.z - p.z) < 0.05, 3000, 'the host sees Sam walk off');
    assert.equal(sam.authority.chestPut('local', c.x, c.y, c.z, 'glass'), true, 'asked');
    assert.equal(sam.authority.chestTake('local', c.x, c.y, c.z, 'stone'), true, 'asked');
    await sleep(150);
    assert.deepEqual(at(host, c).items, ['stone']);
    assert.deepEqual(at(sam, c).items, ['stone']);
    assert.equal(host.saw('chest:taken'), false);
    assert.equal(sam.localPlayer.inventory.has('stone'), false);

    // a full shelf is refused on the client's own page
    const full = items.ITEMS.map(i => i.key).filter(k => k !== 'glass').slice(0, CHEST_SLOTS);
    host.world.setChest(c.x, c.y, c.z, full);
    host.bus.emit('chest:changed', c);
    await until(() => at(sam, c).items.length === CHEST_SLOTS);
    assert.equal(sam.authority.chestPut('local', c.x, c.y, c.z, 'glass'), false);

    // Sam steps into reach and breaks the chest before the host has heard the step: the host says no, and
    // Sam's page gets the block back, shelf and all
    p.z -= 3;
    assert.equal(sam.authority.breakBlock('local', c.x, c.y, c.z), true, 'in reach on Sam\'s own page');
    assert.equal(sam.world.get(c.x, c.y, c.z), AIR);
    assert.equal(at(sam, c), null);
    await until(() => sam.world.get(c.x, c.y, c.z) === CHEST && at(sam, c), 3000, 'the correction');
    assert.deepEqual(at(sam, c), at(host, c));
    assert.equal(at(sam, c).items.length, CHEST_SLOTS);
    assert.equal(host.world.get(c.x, c.y, c.z), CHEST);
  } finally { await s.end(); }
});

test('when the host comes back the client takes its chests again', async () => {
  const s = await session();
  try {
    let c;
    const fill = keys => g => { c = cell(front(g)); g.world.set(c.x, c.y, c.z, CHEST); g.world.setChest(c.x, c.y, c.z, keys); };
    const host = await s.host({ before: fill(['stone']) });
    const room = host.net.room;
    const sam = await s.join('Sam', room);
    assert.deepEqual(at(sam, c).items, ['stone']);
    host.net.close();
    await until(() => sam.net.status === 'reconnecting');
    assert.equal(sam.authority.chestTake('local', c.x, c.y, c.z, 'stone'), false, 'no chests while the host is away');
    sam.events.length = 0;
    const host2 = await s.host({ room, before: fill(['glass', 'bricks']) });
    await until(() => sam.net.status === 'open', 8000);
    assert.deepEqual(at(sam, c).items, ['glass', 'bricks']);
    assert.equal(shelves(sam), shelves(host2));
    assert.ok(chestEvents(sam, 'chest:changed', c).length >= 1, 'an open chest screen redraws');
  } finally { await s.end(); }
});

test('a page from before chests is turned away in plain words', async () => {
  const s = await session();
  try {
    assert.equal(PROTOCOL, 2);
    const host = await s.host();
    const ws = new WebSocket(`${s.url}?role=client&room=${host.net.room}`);
    const got = [];
    let code = null;
    ws.onmessage = ev => got.push(ev.data);
    ws.onclose = ev => { code = ev.code; };
    await until(() => got.length);
    ws.send('h\n' + JSON.stringify([{ t: 'join', v: 1, name: 'Old' }]));
    await until(() => code != null);
    assert.ok(got.some(f => typeof f === 'string' && f.includes('"reject"') && f.includes('version')));
    assert.equal(host.players.size, 1);
  } finally { await s.end(); }
});

test('chests travel through the loopback too', async () => {
  const s = await session('loopback');
  try {
    const host = await s.host();
    const sam = await s.join('Sam', host.net.room);
    const c = cell(front(host));
    host.authority.placeBlock('local', c.x, c.y, c.z, 'chest');
    host.authority.setSlot('local', 0, 'bookshelf');
    assert.equal(host.authority.chestPut('local', c.x, c.y, c.z, 'bookshelf'), true);
    await until(() => at(sam, c) && at(sam, c).items.join() === 'bookshelf');
    assert.equal(sam.authority.chestTake('local', c.x, c.y, c.z, 'bookshelf'), true);
    await until(() => sam.localPlayer.inventory.has('bookshelf'));
  } finally { await s.end(); }
});
