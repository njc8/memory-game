// Multiplayer entity sync (src/entities/puppet.js, src/entities/sync.js) against a fake entity manager:
// interpolation, names, snapshots, mirroring the host's creatures, remote-player models.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES } from '../src/entities/types.js';
import { createTrack, pushSample, sampleTrack, delayOf, lerpAngle, cleanName, scarfFor, SCARVES, NAME_MAX, TELEPORT, MAX_EXTRAPOLATE } from '../src/entities/puppet.js';
import { snapshotOf, applyEntities, upsertPlayerIn, removePlayerIn, playerEntityId, playerIdOf } from '../src/entities/sync.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// ------------------------------------------------------------------ puppet track
test('a track is drawn in the past, interpolated between the samples around that moment', () => {
  const tr = createTrack();
  for (let i = 0; i <= 10; i++) pushSample(tr, i * 0.1, i, 20, 0, 0);
  const d = delayOf(tr);
  assert.ok(d > 0.1 && d < 0.25, 'about 1.5 gaps: ' + d);
  const out = {};
  assert.equal(sampleTrack(tr, 0.75 + d, out), true);
  assert.ok(near(out.x, 7.5, 1e-9), 'halfway between the samples at 0.7 and 0.8: ' + out.x);
  assert.equal(out.y, 20);
});

test('a late track coasts a little along its last step, then holds', () => {
  const tr = createTrack();
  for (let i = 0; i <= 5; i++) pushSample(tr, i * 0.1, i, 0, 0);
  const d = delayOf(tr), out = {};
  sampleTrack(tr, 0.5 + d + 0.05, out);
  assert.ok(near(out.x, 5.5, 1e-9), 'coasting at the last speed: ' + out.x);
  sampleTrack(tr, 0.5 + d + 3, out);
  assert.ok(near(out.x, 5 + MAX_EXTRAPOLATE * 10, 1e-9), 'then holds: ' + out.x);
});

test('a teleport jumps instead of sliding; yaw turns the short way', () => {
  const tr = createTrack();
  pushSample(tr, 0, 0, 0, 0, 3.0);
  pushSample(tr, 0.1, TELEPORT + 4, 0, 0, -3.0);
  const d = delayOf(tr), out = {};
  sampleTrack(tr, 0.02 + d, out);
  assert.equal(out.x, 0, 'still at the old place early in the gap');
  sampleTrack(tr, 0.08 + d, out);
  assert.equal(out.x, TELEPORT + 4, 'then at the new one, never in between');
  assert.ok(near(lerpAngle(3.0, -3.0, 0.5), Math.PI, 1e-9) || near(lerpAngle(3.0, -3.0, 0.5), -Math.PI, 1e-9), 'through pi, not through 0');
  assert.ok(near(lerpAngle(0.2, 0.6, 0.5), 0.4, 1e-9));
});

test('samples at the same moment replace the newest one; the track stays short', () => {
  const tr = createTrack();
  pushSample(tr, 1, 0, 0, 0);
  pushSample(tr, 1, 5, 0, 0);
  assert.equal(tr.s.length, 1);
  assert.equal(tr.s[0].x, 5);
  for (let i = 0; i < 40; i++) pushSample(tr, 2 + i * 0.1, i, 0, 0);
  assert.ok(tr.s.length <= 8);
  const out = {};
  assert.equal(sampleTrack(createTrack(), 0, out), false, 'an empty track has nowhere to be');
});

// ------------------------------------------------------------------ names and scarves
test('names are tidied: no control characters, single spaces, at most 24 characters, emoji kept whole', () => {
  assert.equal(cleanName('  Woolly\n  Mc\tWoolface  '), 'Woolly Mc Woolface');
  assert.equal(cleanName('a\u0000b​c'), 'abc');
  assert.equal(cleanName(null), '');
  assert.equal(cleanName('   '), '');
  assert.equal(cleanName(42), '42');
  assert.equal(Array.from(cleanName('x'.repeat(40))).length, NAME_MAX);
  const sheep = cleanName('🐑'.repeat(30));
  assert.equal(Array.from(sheep).length, NAME_MAX);
  assert.ok(!/[\ud800-\udbff]$/.test(sheep), 'no half emoji at the end');
});

test('a friend without a colour gets a stable scarf', () => {
  assert.equal(scarfFor('p3'), scarfFor('p3'));
  assert.ok(SCARVES.includes(scarfFor('anyone')));
  const seen = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(scarfFor));
  assert.ok(seen.size >= 3, 'friends do not all look alike');
});

// ------------------------------------------------------------------ fake manager
function fakeMgr(localId = null) {
  const list = [], by = new Map(), events = [];
  let n = 1;
  const mgr = {
    list, localId, events,
    get: id => by.get(id) || null,
    spawn(type, x, y, z, o = {}) {
      if (!TYPES[type]) return null;
      const e = { id: o.id || 'e' + n++, type, body: { pos: { x, y, z } }, yaw: o.yaw ?? 0, health: TYPES[type].hp, state: 'idle', puppet: !!o.puppet, name: o.name ?? null };
      if (type === 'sheep') { e.wool = o.wool || 'wool_white'; e.shorn = 0; }
      if (type === 'player') { e.playerId = o.playerId; e.scarf = o.scarf; }
      list.push(e); by.set(e.id, e);
      return e;
    },
    remove(id) { const e = by.get(id); if (!e) return false; by.delete(id); list.splice(list.indexOf(e), 1); return true; },
    fx: {},
  };
  for (const k of ['hurt', 'died', 'burst', 'sheared', 'named', 'down', 'up']) mgr.fx[k] = e => events.push([k, e.id]);
  return mgr;
}

// ------------------------------------------------------------------ snapshots
test('snapshot: the host creatures as plain rounded data, players left out', () => {
  const host = fakeMgr();
  const s = host.spawn('sheep', 10.123456, 31, 20.987654, { wool: 'wool_red' });
  s.shorn = 40; s.name = 'Dolly'; s.yaw = 1.23456; s.state = 'graze';
  const c = host.spawn('cow', 1, 2, 3);
  c.dying = true;
  const a = host.spawn('arrow', 0, 40, 0);
  a.pitch = -0.3333;
  host.spawn('player', 5, 5, 5, { playerId: 'p2' });
  const snap = snapshotOf(host.list);
  assert.equal(snap.length, 3);
  assert.deepEqual(snap[0], { id: s.id, type: 'sheep', x: 10.12, y: 31, z: 20.99, yaw: 1.23, health: 8, state: 'graze', name: 'Dolly', wool: 'wool_red', shorn: true });
  assert.equal(snap[1].state, 'dying');
  assert.equal(snap[1].name, null);
  assert.equal(snap[2].pitch, -0.33);
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(snap)));
});

test('snapshot: the four night kinds survive the round trip, with a spider\'s leap and a blot\'s swell', () => {
  const host = fakeMgr();
  const z = host.spawn('zombie', 1, 30, 1), k = host.spawn('skeleton', 2, 30, 2);
  const sp = host.spawn('spider', 3.456, 30, 3), b = host.spawn('blot', 4, 30.5, 4.321);
  Object.assign(sp, { leap: 0.6349, state: 'crouch', yaw: 0.5 });
  Object.assign(b, { swell: 0.5051, state: 'swell', health: 4 });
  const snap = JSON.parse(JSON.stringify(snapshotOf(host.list)));
  assert.deepEqual(snap.map(s => s.type), ['zombie', 'skeleton', 'spider', 'blot']);
  assert.deepEqual(snap[2], { id: sp.id, type: 'spider', x: 3.46, y: 30, z: 3, yaw: 0.5, health: 10, state: 'crouch', name: null, leap: 0.63 });
  assert.deepEqual(snap[3], { id: b.id, type: 'blot', x: 4, y: 30.5, z: 4.32, yaw: 0, health: 4, state: 'swell', name: null, swell: 0.51 });
  assert.ok(!('leap' in snap[0]) && !('swell' in snap[0]) && !('leap' in snap[3]) && !('swell' in snap[2]), 'each kind carries only its own number');
  // a client mirrors them
  const client = fakeMgr('me');
  assert.deepEqual(applyEntities(client, snap, 1.0), { created: 4, removed: 0 });
  const csp = client.get(sp.id), cb = client.get(b.id);
  assert.ok(csp.puppet && cb.puppet && client.get(z.id).type === 'zombie' && client.get(k.id).type === 'skeleton');
  assert.deepEqual([csp.type, csp.leap, csp.state, csp.health], ['spider', 0.63, 'crouch', 10]);
  assert.deepEqual([cb.type, cb.swell, cb.state, cb.health], ['blot', 0.51, 'swell', 4]);
  assert.deepEqual(snapshotOf(client.list), snap, 'and what the client holds is what the host sent');
  // the next snapshot moves the numbers; junk never reaches the eye
  sp.leap = 1; sp.state = 'leap'; b.swell = 0.9;
  applyEntities(client, JSON.parse(JSON.stringify(snapshotOf(host.list))), 1.1);
  assert.deepEqual([csp.leap, csp.state, cb.swell], [1, 'leap', 0.9]);
  applyEntities(client, snap.map(s => ({ ...s, leap: 'high', swell: 7 })), 1.2);
  assert.deepEqual([csp.leap, cb.swell], [0, 1]);
  assert.equal(client.events.filter(([name]) => name !== 'hurt').length, 0);
});

test('snapshot: a blot that went off tells the client to splash; one that was beaten only dies', () => {
  const host = fakeMgr(), client = fakeMgr('me');
  const went = host.spawn('blot', 1, 30, 1), beaten = host.spawn('blot', 5, 30, 5);
  went.swell = 0.8;
  applyEntities(client, snapshotOf(host.list), 0);
  Object.assign(went, { swell: 1, burst: true, dying: true, health: 0 });
  Object.assign(beaten, { swell: 0, dying: true, health: 0 });
  const snap = snapshotOf(host.list);
  assert.deepEqual([snap[0].state, snap[0].swell, snap[0].burst], ['dying', 1, true]);
  assert.ok(snap[1].state === 'dying' && !('burst' in snap[1]));
  applyEntities(client, snap, 0.1);
  applyEntities(client, snap, 0.2);                        // the same news twice is still one burst
  assert.deepEqual(client.events, [['burst', went.id], ['died', went.id], ['died', beaten.id]]);
  assert.equal(client.get(went.id).swell, 1, 'drawn full as it goes');
  assert.equal(client.get(went.id).burst, true, 'and marked as burst, so the client knows which death this was');
  assert.ok(!client.get(beaten.id).burst);
});

// ------------------------------------------------------------------ applying snapshots
test('applySnapshot mirrors the host: creates puppets, drops local creatures, removes what is gone', () => {
  const client = fakeMgr('me');
  const local = client.spawn('pig', 0, 30, 0);             // spawned here before the first snapshot
  const r1 = applyEntities(client, [
    { id: 'e1', type: 'sheep', x: 1, y: 30, z: 1, yaw: 0.5, health: 8, state: 'graze', name: null, wool: 'wool_blue', shorn: false },
    { id: 'e2', type: 'cow', x: 4, y: 30, z: 4, yaw: 0, health: 10, state: 'idle', name: null },
    { id: 'e9', type: 'dragon', x: 0, y: 0, z: 0 },
    { id: 'e8', type: 'player', x: 0, y: 0, z: 0 },
  ], 1.0);
  assert.ok(!client.list.includes(local), 'the local pig is gone (even though it had the id e1 the host uses)');
  assert.deepEqual(r1, { created: 2, removed: 1 });
  const sheep = client.get('e1');
  assert.ok(sheep.puppet && sheep.track && sheep.track.s.length === 1);
  assert.equal(sheep.wool, 'wool_blue');
  assert.equal(sheep.state, 'graze');
  assert.equal(client.events.length, 0, 'nothing happened to anyone yet');
  const r2 = applyEntities(client, [{ id: 'e1', type: 'sheep', x: 1.5, y: 30, z: 1, yaw: 0.6, health: 8, state: 'wander', name: null, wool: 'wool_blue', shorn: false }], 1.1);
  assert.deepEqual(r2, { created: 0, removed: 1 });
  assert.equal(client.get('e2'), null);
  assert.equal(client.get('e1'), sheep, 'the same puppet, moved');
  assert.equal(sheep.track.s.length, 2);
  assert.equal(sheep.state, 'wander');
});

test('applySnapshot turns host changes into local feedback: hurt, shorn, named, died', () => {
  const client = fakeMgr('me');
  const base = { id: 'e1', type: 'sheep', x: 1, y: 30, z: 1, yaw: 0, health: 8, state: 'idle', name: null, wool: 'wool_white', shorn: false };
  applyEntities(client, [base], 0);
  applyEntities(client, [{ ...base, shorn: true }], 0.1);
  applyEntities(client, [{ ...base, shorn: true, health: 6 }], 0.2);
  applyEntities(client, [{ ...base, shorn: true, health: 6, name: '  Shaun ' }], 0.3);
  applyEntities(client, [{ ...base, shorn: true, health: 0, name: 'Shaun', state: 'dying' }], 0.4);
  assert.deepEqual(client.events, [['sheared', 'e1'], ['hurt', 'e1'], ['named', 'e1'], ['died', 'e1']]);
  const e = client.get('e1');
  assert.equal(e.name, 'Shaun');
  assert.ok(e.dying);
  // the death animation removes it locally; a late 'dying' snapshot must not bring it back
  client.remove('e1');
  applyEntities(client, [{ ...base, health: 0, state: 'dying' }], 0.5);
  assert.equal(client.get('e1'), null);
});

test('applySnapshot leaves remote-player models alone and replaces an id that changed type', () => {
  const client = fakeMgr('me');
  upsertPlayerIn(client, 'p2', { name: 'Sam', x: 0, y: 30, z: 0, yaw: 0, pitch: 0, health: 20 }, 0);
  applyEntities(client, [{ id: 'e1', type: 'pig', x: 1, y: 30, z: 1, health: 10, state: 'idle' }], 0);
  applyEntities(client, [{ id: 'e1', type: 'cow', x: 1, y: 30, z: 1, health: 10, state: 'idle' }], 0.1);
  assert.equal(client.get('e1').type, 'cow');
  assert.ok(client.get(playerEntityId('p2')), 'the player model survives every snapshot');
  applyEntities(client, [], 0.2);
  assert.ok(client.get(playerEntityId('p2')));
  assert.equal(client.list.length, 1);
});

// ------------------------------------------------------------------ remote players
test('upsertPlayer: one model per friend, same entity id on every machine, never yourself', () => {
  const m = fakeMgr('me');
  assert.equal(upsertPlayerIn(m, 'me', { x: 0, y: 0, z: 0 }, 0), null, 'no model of the local player');
  assert.equal(upsertPlayerIn(m, 'p2', { name: 'Sam' }, 0), null, 'a first sighting needs a position');
  const e = upsertPlayerIn(m, 'p2', { name: ' Sam ', x: 3, y: 30, z: 4, yaw: 1, pitch: 0.2, held: 'oak_planks', health: 20 }, 0);
  assert.equal(e.id, 'player:p2');
  assert.equal(playerIdOf(e.id), 'p2');
  assert.equal(playerIdOf('e12'), null);
  assert.equal(e.playerId, 'p2');
  assert.equal(e.name, 'Sam');
  assert.equal(e.held, 'oak_planks');
  assert.ok(SCARVES.includes(e.scarf));
  assert.equal(e.scarf, scarfFor('Sam'), 'the scarf follows the name');
  const back = upsertPlayerIn(m, 'p7', { name: 'Sam', x: 3, y: 30, z: 4 }, 0);
  assert.equal(back.scarf, e.scarf, 'so Sam keeps it after a reload under a new connection id');
  removePlayerIn(m, 'p7');
  assert.equal(upsertPlayerIn(m, 'p2', { x: 3.5, y: 30, z: 4, pos: null, colour: '#123456' }, 0.07), e, 'updated in place');
  assert.equal(e.scarf, '#123456');
  assert.equal(e.track.s.length, 2);
  upsertPlayerIn(m, 'p3', { name: 'Ana', pos: [9, 30, 9], health: 20 }, 0);
  assert.equal(m.get('player:p3').body.pos.x, 9, 'pos as an array works too');
  assert.equal(removePlayerIn(m, 'p3'), true);
  assert.equal(removePlayerIn(m, 'p3'), false);
  assert.equal(m.list.length, 1);
});

test('upsertPlayer: hurt flashes, down hides the model, waking shows it where they respawned', () => {
  const m = fakeMgr('me');
  const e = upsertPlayerIn(m, 'p2', { name: 'Sam', x: 0, y: 30, z: 0, health: 20 }, 0);
  upsertPlayerIn(m, 'p2', { x: 0, y: 30, z: 0, health: 14 }, 0.1);
  upsertPlayerIn(m, 'p2', { x: 0, y: 30, z: 0, health: 0 }, 0.2);
  assert.equal(e.hidden, true);
  upsertPlayerIn(m, 'p2', { x: 50, y: 30, z: 50, health: 20 }, 0.3);
  assert.equal(e.hidden, false);
  assert.deepEqual(m.events, [['hurt', 'player:p2'], ['down', 'player:p2'], ['up', 'player:p2']]);
  assert.equal(e.track.s.length, 1, 'a fresh track: no slide from where they fell');
  assert.equal(e.track.s[0].x, 50);
});

test('upsertPlayer: the dead flag alone hides the model too', () => {
  const m = fakeMgr('me');
  const e = upsertPlayerIn(m, 'p2', { name: 'Sam', x: 0, y: 30, z: 0, health: 20, sneaking: true }, 0);
  assert.equal(e.sneaking, true);
  upsertPlayerIn(m, 'p2', { x: 0, y: 30, z: 0, dead: true }, 0.1);
  assert.equal(e.hidden, true);
  assert.equal(e.health, 20, 'health untouched when not sent');
  upsertPlayerIn(m, 'p2', { x: 0, y: 30, z: 0, dead: false, health: 20 }, 0.2);
  assert.equal(e.hidden, false);
});
