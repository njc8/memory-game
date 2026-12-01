// The authority rules the networking lane owns: naming creatures, PvP through a player id, the creative
// break rule, wake-up protection and the shared knockback.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, GROUND } from './net-harness.mjs';
import { cleanName, NAME_MAX, WAKE_PROTECTION, WAKE_RING, knockback, wakeSpot } from '../src/core/authority.js';
import { BLOCK } from '../src/world/blocks.js';

function twoPlayers(mode = 'host') {
  const g = makeGame({ mode });
  if (g.config.creative) g.config.creative.pvp = true;      // the server's --pvp: off unless it says so
  const a = g.localPlayer, b = g.makePlayer('c1', 'Sam');
  g.players.set(b.id, b);
  g.authority.respawn(b.id);
  g.advance(WAKE_PROTECTION + 1);
  b.body.pos.z = a.body.pos.z - 2;          // two steps in front of the local player (yaw 0 faces -z)
  return { g, a, b };
}

test('nameEntity names a creature within reach, cleans the words and emits entity:named', () => {
  const g = makeGame({ mode: 'story' });
  const me = g.localPlayer, p = me.body.pos;
  const sheep = g.entities.spawn('sheep', p.x + 2, p.y, p.z);
  assert.equal(g.authority.nameEntity(me.id, sheep.id, '  Wool\tbert  '), true);
  assert.equal(sheep.name, 'Wool bert');
  assert.ok(g.saw('entity:named', e => e.id === sheep.id && e.name === 'Wool bert' && e.by === me.id));
  assert.equal(g.authority.nameEntity(me.id, sheep.id, 'x'.repeat(80)), true);
  assert.equal(sheep.name.length, NAME_MAX);
  assert.equal(g.authority.nameEntity(me.id, sheep.id, ''), true);
  assert.equal(sheep.name, null, 'empty words take the name away');

  const far = g.entities.spawn('sheep', p.x + 40, p.y, p.z);
  assert.equal(g.authority.nameEntity(me.id, far.id, 'Far'), false);
  assert.equal(g.authority.nameEntity(me.id, 'e999', 'Nobody'), false);
  assert.equal(g.authority.nameEntity('ghost', sheep.id, 'Who'), false);
  me.dead = true;
  assert.equal(g.authority.nameEntity(me.id, sheep.id, 'Late'), false);
});

test('nameEntity refuses quietly when the entities lane has no setName yet', () => {
  const g = makeGame({ mode: 'story' });
  const sheep = g.entities.spawn('sheep', g.localPlayer.body.pos.x + 1, GROUND + 1, g.localPlayer.body.pos.z);
  delete g.entities.setName;
  assert.equal(g.authority.nameEntity('local', sheep.id, 'Bo'), false);
});

test('cleanName keeps one line of plain words', () => {
  assert.equal(cleanName('  a\n\nb\u0000c  '), 'a b c');
  assert.equal(cleanName(null), '');
  assert.equal(cleanName(42), '42');
});

test('hitting a player by id hurts them, knocks them back and respects the cooldown and reach', () => {
  const { g, a, b } = twoPlayers();
  assert.equal(g.authority.attackEntity(a.id, b.id), true);
  assert.equal(b.health, b.maxHealth - 1);                   // bare hands: 1
  assert.ok(b.body.vel.z < -4, 'pushed away from the attacker');
  assert.ok(g.saw('player:damaged', e => e.id === b.id && e.source.type === 'player' && e.source.by === a.id));
  assert.equal(g.authority.attackEntity(a.id, b.id), false, 'cooldown');
  g.advance(1);
  b.body.pos.z = a.body.pos.z - 9;
  assert.equal(g.authority.attackEntity(a.id, b.id), false, 'out of reach');
  assert.equal(g.authority.attackEntity(a.id, a.id), false, 'not yourself');
});

test('PvP can be switched off, and a player who just woke up is protected for a moment', () => {
  const { g, a, b } = twoPlayers();
  g.config.creative.pvp = false;
  assert.equal(g.authority.attackEntity(a.id, b.id), false);
  assert.equal(g.authority.damagePlayer(b.id, 3, { type: 'player', by: a.id }), false);
  assert.equal(b.health, b.maxHealth);
  g.config.creative.pvp = true;

  g.authority.damagePlayer(b.id, 99, { type: 'player', by: a.id });
  assert.equal(b.dead, true);
  g.authority.respawn(b.id);
  b.body.pos.z = a.body.pos.z - 2;
  g.advance(1);
  assert.equal(g.authority.attackEntity(a.id, b.id), false, 'protected right after waking');
  g.advance(WAKE_PROTECTION);
  assert.equal(g.authority.attackEntity(a.id, b.id), true);
});

test('story mode keeps its rules: needs-tool hint, no harvest without the tool, no wake protection', () => {
  const g = makeGame({ mode: 'story' });
  const me = g.localPlayer, x = Math.floor(me.body.pos.x), z = Math.floor(me.body.pos.z) - 1;
  g.world.set(x, GROUND + 1, z, BLOCK.stone.id);
  assert.equal(g.authority.breakBlock(me.id, x, GROUND + 1, z), true);
  assert.ok(g.saw('block:broken', e => e.harvest === false));
  assert.ok(g.saw('hint', e => e.key === 'needs-tool'));
  assert.equal(me.unlocked.has('cobblestone'), false);
  g.authority.respawn(me.id);
  assert.equal(g.authority.damagePlayer(me.id, 2, { type: 'zombie' }), true, 'no protection outside multiplayer');
});

test('in multiplayer every break harvests and there is no needs-tool hint', () => {
  const g = makeGame({ mode: 'host' });
  const me = g.localPlayer, x = Math.floor(me.body.pos.x), z = Math.floor(me.body.pos.z) - 1;
  me.unlocked.clear();
  g.world.set(x, GROUND + 1, z, BLOCK.diamond_ore.id);
  assert.equal(g.authority.breakBlock(me.id, x, GROUND + 1, z), true);
  assert.ok(g.saw('block:broken', e => e.harvest === true));
  assert.equal(g.saw('hint'), false);
  assert.equal(me.unlocked.has('diamond'), true);
});

test('in multiplayer each player wakes on their own spot around the spawn, the same one every time', () => {
  const g = makeGame({ mode: 'host' });
  const s = g.world.spawn;
  const names = ['Ada', 'Sam', 'Kim', 'Lou', 'Mo', 'Noor'];
  const spots = names.map(n => { const p = g.makePlayer('x' + n, n); g.players.set(p.id, p); g.authority.respawn(p.id); return { ...p.body.pos }; });
  for (const at of spots) {
    assert.ok(Math.abs(Math.hypot(at.x - s.x, at.z - s.z) - WAKE_RING.radius) < 1, 'on the ring');
    assert.equal(at.y, GROUND + 1, 'standing on the ground');
  }
  assert.ok(new Set(spots.map(a => a.x + ',' + a.z)).size >= 4, 'spread out');
  const sam = g.players.get('xSam');
  sam.body.pos.x += 9;
  g.authority.respawn('xSam');
  assert.deepEqual({ ...sam.body.pos }, spots[1], 'the same spot again');
  assert.deepEqual(wakeSpot(g.world, { name: 'Sam' }, true), spots[1], 'what a client computes for itself');

  // A block on the spot is just ground a step up; a pillar too tall to stand on is passed over.
  const at = spots[1], bx = Math.floor(at.x), bz = Math.floor(at.z);
  g.world.set(bx, GROUND + 1, bz, BLOCK.stone.id);
  assert.deepEqual(wakeSpot(g.world, { name: 'Sam' }, true), { ...at, y: GROUND + 2 });
  for (let y = GROUND + 2; y <= GROUND + 3; y++) g.world.set(bx, y, bz, BLOCK.stone.id);
  const moved = wakeSpot(g.world, { name: 'Sam' }, true);
  assert.notDeepEqual([moved.x, moved.z], [at.x, at.z]);
  assert.equal(moved.y, GROUND + 1);
});

test('a host\'s own player wakes at the spawn; a page\'s own player in the shared world wakes on its ring spot', () => {
  const host = makeGame({ mode: 'host', name: 'Ada' }), s = host.world.spawn;
  assert.equal(host.config.server, true);
  host.localPlayer.body.pos.x += 5;
  host.authority.respawn('local');
  assert.deepEqual([host.localPlayer.body.pos.x, host.localPlayer.body.pos.z], [s.x, s.z]);
  const client = makeGame({ mode: 'join', name: 'Sam' });
  assert.equal(client.config.server, false);
  client.authority.respawn('local');
  const p = client.localPlayer.body.pos;
  assert.deepEqual({ ...p }, wakeSpot(client.world, { name: 'Sam' }, true));
  assert.ok(Math.hypot(p.x - s.x, p.z - s.z) > 2);
});

test('in story the player wakes exactly at the spawn', () => {
  const g = makeGame({ mode: 'story' });
  const s = g.world.spawn, p = g.localPlayer;
  p.body.pos.x += 5;
  g.authority.respawn(p.id);
  assert.deepEqual([p.body.pos.x, p.body.pos.z], [s.x, s.z]);
});

test('knockback pushes along the hit and lifts', () => {
  const p = { body: { vel: { x: 0, y: -3, z: 0 } } };
  knockback(p, { x: 1, z: 0 });
  assert.deepEqual(p.body.vel, { x: 5, y: 4, z: 0 });
  knockback(p, null);
  assert.deepEqual(p.body.vel, { x: 5, y: 4, z: 0 });
});

test('waking up takes the spawn\'s look: the story desk looks a little down, a spawn without a pitch looks level', () => {
  const g = makeGame({ mode: 'story' });
  const me = g.localPlayer;
  g.world.spawn = { ...g.world.spawn, yaw: 1.2, pitch: -0.3 };
  me.pitch = 0.9;
  g.authority.respawn(me.id);
  assert.equal(me.yaw, 1.2);
  assert.equal(me.pitch, -0.3);
  const { pitch, ...level } = g.world.spawn;
  g.world.spawn = level;
  me.pitch = 0.9;
  g.authority.respawn(me.id);
  assert.equal(me.pitch, 0);
});
