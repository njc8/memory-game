// The host with no player of its own: how the shared world (server/world.js) hosts. Two clients join a
// host whose game has no local player and no screen, and play together through the real relay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { session, until, front, walkTo, sameWorld, GROUND, installStorage } from './net-harness.mjs';
import { BLOCK, AIR } from '../src/world/blocks.js';

installStorage();

test('a host with no player of its own: the room holds only the players who joined', async () => {
  const s = await session();
  try {
    const host = await s.host({ player: false });
    assert.equal(host.localPlayer, null);
    assert.deepEqual(host.net.players, [], 'nobody is in the room yet');
    assert.equal(host.net.name, null);
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    assert.deepEqual(host.net.players.map(p => p.name), ['Sam', 'Kim']);
    await until(() => sam.net.players.length === 2 && kim.net.players.length === 2, 3000, 'everyone hears the list');
    assert.deepEqual(sam.net.players.map(p => [p.name, p.me, p.host]), [['Sam', true, false], ['Kim', false, false]], 'no host in the list');
    assert.ok(sameWorld(host, sam) && sameWorld(host, kim));
    await until(() => sam.entities.playerModel(kim.net.id) && kim.entities.playerModel(sam.net.id), 3000, 'each sees the other');
    assert.equal(sam.entities.playerModel('host'), null, 'and no model for a host');
  } finally { await s.end(); }
});

test('a host with no player of its own runs every intent: a build reaches everyone, a hit on "host" is nothing', async () => {
  const s = await session();
  try {
    const host = await s.host({ player: false });
    const sam = await s.join('Sam', host.net.room), kim = await s.join('Kim', host.net.room);
    const c = front(sam);
    assert.equal(sam.authority.breakBlock('local', c.x, c.y, c.z), true);
    await until(() => host.world.get(c.x, c.y, c.z) === AIR && kim.world.get(c.x, c.y, c.z) === AIR, 3000, 'the break travels');
    sam.authority.setSlot('local', 0, 'bricks');
    assert.equal(sam.authority.placeBlock('local', c.x, c.y, c.z, 'bricks'), true);
    await until(() => kim.world.get(c.x, c.y, c.z) === BLOCK.bricks.id, 3000, 'the brick travels');
    await walkTo(kim, { x: sam.localPlayer.body.pos.x + 1.5, z: sam.localPlayer.body.pos.z });
    const before = host.events.length;
    sam.net.authority.attackEntity('local', 'host');
    await new Promise(r => setTimeout(r, 120));
    assert.ok(!host.events.slice(before).some(([t]) => t === 'player:damaged'), 'there is no host to hit');
    assert.equal(sam.localPlayer.health, sam.localPlayer.maxHealth);
    const states = host.net.playerStates();
    assert.deepEqual(Object.keys(states).sort(), ['Kim', 'Sam'], 'the save keeps the players who joined');
    assert.equal(GROUND, c.y);
  } finally { await s.end(); }
});

test('a host inside the relay\'s own process, as the shared world hosts: clients come, play and go', async () => {
  const s = await session();
  try {
    const host = await s.host({ player: false, inProcess: true, room: 'WORLD' });
    assert.equal(host.net.room, 'WORLD');
    assert.equal(host.net.status, 'open');
    const sam = await s.join('Sam', 'WORLD'), kim = await s.join('Kim', 'world');
    assert.ok(sameWorld(host, sam) && sameWorld(host, kim), 'the welcome (a binary frame) came through');
    const c = front(kim);
    kim.authority.breakBlock('local', c.x, c.y, c.z);
    await until(() => sam.world.get(c.x, c.y, c.z) === AIR, 3000, 'the break reaches the other client');
    sam.net.close();
    await until(() => host.net.players.length === 1, 3000, 'the host hears Sam go');
    host.net.close();
    await until(() => kim.net.status === 'reconnecting', 3000, 'Kim notices the world is gone');
    assert.ok(!s.relay.rooms.has('WORLD'));
  } finally { await s.end(); }
});
